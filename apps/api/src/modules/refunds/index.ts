import { Prisma } from "@prisma/client";
import type {
  PaidOutsideBody,
  RefundApplication,
  RefundStatus,
  ReviewRefundBody,
  SubmitRefundBody
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { staffOrderScope, type StaffActor } from "../orders/index.js";

/**
 * Manual refund applications (PRD FR-11, scenarios 25 and 61).
 *
 * This module only records. It never moves money, never changes an order's
 * payment or lifecycle columns and never sets a REFUNDED status; the
 * `orders` table is read here and written nowhere. Every amount is typed in by
 * a person and checked against the order, never calculated.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ELIGIBLE_STATUSES = ["DISPATCHED", "DELIVERED", "CANCELLED"] as const;

/** Where each status may go next. Also enforced by a trigger. */
const NEXT: Record<RefundStatus, readonly RefundStatus[]> = {
  SUBMITTED: ["UNDER_REVIEW", "APPROVED_MANUALLY", "DECLINED"],
  UNDER_REVIEW: ["APPROVED_MANUALLY", "DECLINED"],
  APPROVED_MANUALLY: ["CLOSED"],
  DECLINED: ["CLOSED"],
  CLOSED: []
};

interface ApplicationRow {
  id: string;
  application_number: string;
  order_id: string;
  order_number: string;
  lifecycle_status: string;
  order_total: Prisma.Decimal;
  order_delivery_charge: Prisma.Decimal;
  customer_name: string;
  status: RefundStatus;
  reason: string;
  note: string | null;
  submitted_by_name: string;
  created_at: Date;
  reviewed_by_name: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
  delivery_charge_pkr: Prisma.Decimal | null;
  approved_amount_pkr: Prisma.Decimal | null;
  paid_outside_amount: Prisma.Decimal | null;
  paid_outside_reference: string | null;
  paid_outside_by_name: string | null;
  paid_outside_recorded_at: Date | null;
}

interface LineRow {
  application_id: string;
  order_item_id: string;
  product_title: string;
  product_sku: string;
  quantity: number;
  unit_price_pkr: Prisma.Decimal;
}

const SELECT_APPLICATIONS = Prisma.sql`
  SELECT r.id, r.application_number, r.order_id, o.order_number,
         o.lifecycle_status, o.total_pkr AS order_total,
         o.delivery_charge_pkr AS order_delivery_charge,
         o.recipient_name AS customer_name, r.status, r.reason, r.note,
         su.name AS submitted_by_name, r.created_at,
         vu.name AS reviewed_by_name, r.reviewed_at, r.review_note,
         r.delivery_charge_pkr, r.approved_amount_pkr,
         r.paid_outside_amount, r.paid_outside_reference,
         pu.name AS paid_outside_by_name, r.paid_outside_recorded_at
    FROM refund_applications r
    JOIN orders o ON o.id = r.order_id
    JOIN users su ON su.id = r.submitted_by
    LEFT JOIN users vu ON vu.id = r.reviewed_by
    LEFT JOIN users pu ON pu.id = r.paid_outside_recorded_by`;

function money(value: Prisma.Decimal | null): string | null {
  return value ? value.toFixed(2) : null;
}

function toView(row: ApplicationRow, lines: LineRow[]): RefundApplication {
  return {
    id: row.id,
    application_number: row.application_number,
    order: {
      id: row.order_id,
      order_number: row.order_number,
      lifecycle_status: row.lifecycle_status,
      total_pkr: row.order_total.toFixed(2),
      delivery_charge_pkr: row.order_delivery_charge.toFixed(2),
      customer_name: row.customer_name
    },
    status: row.status,
    reason: row.reason,
    note: row.note,
    lines: lines.map((line) => ({
      order_item_id: line.order_item_id,
      product_title: line.product_title,
      product_sku: line.product_sku,
      quantity: line.quantity,
      unit_price: line.unit_price_pkr.toFixed(2)
    })),
    submitted_by_name: row.submitted_by_name,
    created_at: row.created_at.toISOString(),
    reviewed_by_name: row.reviewed_by_name,
    reviewed_at: row.reviewed_at?.toISOString() ?? null,
    review_note: row.review_note,
    delivery_charge_pkr: money(row.delivery_charge_pkr),
    approved_amount_pkr: money(row.approved_amount_pkr),
    paid_outside:
      row.paid_outside_amount &&
      row.paid_outside_reference &&
      row.paid_outside_recorded_at
        ? {
            amount_pkr: row.paid_outside_amount.toFixed(2),
            reference: row.paid_outside_reference,
            recorded_by_name: row.paid_outside_by_name ?? "Unknown",
            recorded_at: row.paid_outside_recorded_at.toISOString()
          }
        : null
  };
}

async function loadViews(
  client: Prisma.TransactionClient | typeof prisma,
  rows: ApplicationRow[]
): Promise<RefundApplication[]> {
  if (rows.length === 0) return [];
  const lines = await client.$queryRaw<LineRow[]>(Prisma.sql`
    SELECT application_id, order_item_id, product_title, product_sku,
           quantity, unit_price_pkr
      FROM refund_application_items
     WHERE application_id IN (${Prisma.join(rows.map((row) => Prisma.sql`${row.id}::uuid`))})
     ORDER BY product_title, id`);
  return rows.map((row) =>
    toView(
      row,
      lines.filter((line) => line.application_id === row.id)
    )
  );
}

async function readView(
  client: Prisma.TransactionClient | typeof prisma,
  id: string
): Promise<RefundApplication> {
  const rows = await client.$queryRaw<ApplicationRow[]>(
    Prisma.sql`${SELECT_APPLICATIONS} WHERE r.id = ${id}::uuid`
  );
  const [view] = await loadViews(client, rows);
  if (!view) {
    throw new DomainError(
      "NOT_FOUND",
      "Refund application was not found.",
      404
    );
  }
  return view;
}

function replayConflict(): DomainError {
  return new DomainError(
    "IDEMPOTENCY_CONFLICT",
    "This request id was already used with different details.",
    409
  );
}

/** Record a refund application for a paid order that left the pre-dispatch path. */
export async function submitRefundApplication(
  actor: StaffActor,
  orderId: string,
  body: SubmitRefundBody,
  correlationId: string
): Promise<RefundApplication> {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    action: "refund-submit",
    order_id: orderId,
    reason: body.reason,
    note: body.note ?? null,
    lines: [...body.lines].sort((a, b) =>
      a.order_item_id < b.order_item_id ? -1 : 1
    )
  });
  return prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) throw replayConflict();
      const replayed = stored.responseBody as { application_id: string };
      return readView(transaction, replayed.application_id);
    }

    const found = await transaction.$queryRaw<
      Array<{
        id: string;
        order_number: string;
        lifecycle_status: string;
        payment_verified_at: Date | null;
        customer_user_id: string | null;
      }>
    >(Prisma.sql`
      SELECT o.id, o.order_number, o.lifecycle_status, o.payment_verified_at,
             o.customer_user_id
        FROM orders o
       WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor)}
       FOR UPDATE OF o`);
    const order = found[0];
    if (!order) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
    if (
      !order.payment_verified_at ||
      !(ELIGIBLE_STATUSES as readonly string[]).includes(order.lifecycle_status)
    ) {
      throw new DomainError(
        "REFUND_NOT_ALLOWED",
        "A refund application needs a paid order that was dispatched, delivered or cancelled.",
        409
      );
    }
    const open = await transaction.$queryRaw<
      Array<{ application_number: string }>
    >`
      SELECT application_number FROM refund_applications
       WHERE order_id = ${orderId}::uuid AND status IN ('SUBMITTED', 'UNDER_REVIEW')`;
    if (open[0]) {
      throw new DomainError(
        "REFUND_APPLICATION_EXISTS",
        "This order already has an open refund application.",
        409
      );
    }

    const items = await transaction.$queryRaw<
      Array<{
        id: string;
        product_title: string;
        product_sku: string;
        quantity: number;
        unit_price_pkr: Prisma.Decimal;
      }>
    >`SELECT id, product_title, product_sku, quantity, unit_price_pkr
        FROM order_items WHERE order_id = ${orderId}::uuid`;
    const byId = new Map(items.map((item) => [item.id, item]));
    for (const line of body.lines) {
      const item = byId.get(line.order_item_id);
      if (!item || line.quantity > item.quantity) {
        throw new DomainError(
          "REFUND_LINE_INVALID",
          "Each line must be on this order and ask for no more than was ordered.",
          400
        );
      }
    }

    const created = await transaction.$queryRaw<
      Array<{ id: string; application_number: string }>
    >`
      INSERT INTO refund_applications
             (order_id, customer_user_id, submitted_by, reason, note)
      VALUES (${orderId}::uuid, ${order.customer_user_id}::uuid,
              ${actor.id}::uuid, ${body.reason}, ${body.note ?? null}::text)
      RETURNING id, application_number`;
    const application = created[0];
    if (!application) {
      throw new DomainError("INTERNAL", "The application was not saved.", 500);
    }
    for (const line of body.lines) {
      const item = byId.get(line.order_item_id);
      if (!item) continue;
      await transaction.$executeRaw`
        INSERT INTO refund_application_items
               (application_id, order_item_id, product_title, product_sku,
                quantity, unit_price_pkr)
        VALUES (${application.id}::uuid, ${item.id}::uuid, ${item.product_title},
                ${item.product_sku}, ${line.quantity}, ${item.unit_price_pkr})`;
    }
    await createAuditEvent(transaction, {
      eventType: "REFUND_SUBMITTED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        application_id: application.id,
        application_number: application.application_number
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 201,
      responseBody: { application_id: application.id }
    });
    return readView(transaction, application.id);
  });
}

/** The list for the Refund Applications screen (`refund.read`). */
export async function listRefundApplications(query: {
  view: "open" | "decided" | "all";
  order_id?: string | undefined;
  page: number;
  page_size: number;
}): Promise<{ items: RefundApplication[]; total: number }> {
  const conditions: Prisma.Sql[] = [];
  if (query.view === "open") {
    conditions.push(
      Prisma.sql`r.status IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED_MANUALLY')`
    );
  } else if (query.view === "decided") {
    conditions.push(Prisma.sql`r.status IN ('DECLINED', 'CLOSED')`);
  }
  if (query.order_id) {
    conditions.push(Prisma.sql`r.order_id = ${query.order_id}::uuid`);
  }
  const where =
    conditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
      : Prisma.empty;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<ApplicationRow[]>(Prisma.sql`
      ${SELECT_APPLICATIONS} ${where}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT ${query.page_size} OFFSET ${(query.page - 1) * query.page_size}`),
    prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total FROM refund_applications r ${where}`)
  ]);
  return {
    items: await loadViews(prisma, rows),
    total: counted[0]?.total ?? 0
  };
}

interface Locked {
  id: string;
  application_number: string;
  status: RefundStatus;
  order_id: string;
  order_number: string;
  order_total: Prisma.Decimal;
  order_delivery_charge: Prisma.Decimal;
  paid_outside_amount: Prisma.Decimal | null;
}

async function lockApplication(
  transaction: Prisma.TransactionClient,
  id: string
): Promise<Locked> {
  const rows = await transaction.$queryRaw<Locked[]>`
    SELECT r.id, r.application_number, r.status, r.order_id, o.order_number,
           o.total_pkr AS order_total,
           o.delivery_charge_pkr AS order_delivery_charge,
           r.paid_outside_amount
      FROM refund_applications r JOIN orders o ON o.id = r.order_id
     WHERE r.id = ${id}::uuid FOR UPDATE OF r`;
  const row = rows[0];
  if (!row) {
    throw new DomainError(
      "NOT_FOUND",
      "Refund application was not found.",
      404
    );
  }
  return row;
}

function parseAmount(text: string, label: string): Prisma.Decimal {
  const value = new Prisma.Decimal(text);
  if (value.decimalPlaces() > 2) {
    throw new DomainError(
      "REFUND_AMOUNT_INVALID",
      `${label} can have at most two decimals.`,
      400
    );
  }
  return value;
}

/** Move an application along its status graph (`refund.review`). */
export async function reviewRefundApplication(
  actor: { id: string },
  id: string,
  body: ReviewRefundBody,
  correlationId: string
): Promise<RefundApplication> {
  if (!UUID_PATTERN.test(id)) {
    throw new DomainError(
      "NOT_FOUND",
      "Refund application was not found.",
      404
    );
  }
  const payloadHash = hashPayload({
    action: "refund-review",
    id,
    decision: body.decision,
    note: body.note ?? null,
    approved_amount_pkr: body.approved_amount_pkr ?? null,
    delivery_charge_pkr: body.delivery_charge_pkr ?? null
  });
  return prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) throw replayConflict();
      return readView(transaction, id);
    }
    const locked = await lockApplication(transaction, id);
    if (!NEXT[locked.status].includes(body.decision)) {
      throw new DomainError(
        "REFUND_INVALID_TRANSITION",
        "This application cannot move to that status from where it is.",
        409
      );
    }
    const approved =
      body.approved_amount_pkr === undefined
        ? null
        : parseAmount(body.approved_amount_pkr, "The approved amount");
    const deliveryCharge =
      body.delivery_charge_pkr === undefined
        ? null
        : parseAmount(body.delivery_charge_pkr, "The delivery charge amount");
    if (approved && (approved.lte(0) || approved.gt(locked.order_total))) {
      throw new DomainError(
        "REFUND_AMOUNT_INVALID",
        "The approved amount must be above zero and at most the order total.",
        400
      );
    }
    if (deliveryCharge && deliveryCharge.gt(locked.order_delivery_charge)) {
      throw new DomainError(
        "REFUND_AMOUNT_INVALID",
        "The delivery charge amount cannot be more than the order's delivery charge.",
        400
      );
    }
    await transaction.$executeRaw`
      UPDATE refund_applications
         SET status = ${body.decision},
             reviewed_by = ${actor.id}::uuid,
             reviewed_at = now(),
             review_note = COALESCE(${body.note ?? null}::text, review_note),
             approved_amount_pkr = COALESCE(${approved}::numeric, approved_amount_pkr),
             delivery_charge_pkr = COALESCE(${deliveryCharge}::numeric, delivery_charge_pkr)
       WHERE id = ${id}::uuid`;
    await createAuditEvent(transaction, {
      eventType: "REFUND_REVIEWED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: locked.order_id,
        order_number: locked.order_number,
        application_id: locked.id,
        application_number: locked.application_number,
        from_status: locked.status as Exclude<RefundStatus, "CLOSED">,
        to_status: body.decision
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { application_id: id }
    });
    return readView(transaction, id);
  });
}

/**
 * Record, once, that the business repaid the customer outside OrderFlow
 * (D-26, scenario 61). Changes no status and moves no money.
 */
export async function recordPaidOutside(
  actor: { id: string },
  id: string,
  body: PaidOutsideBody,
  correlationId: string
): Promise<RefundApplication> {
  if (!UUID_PATTERN.test(id)) {
    throw new DomainError(
      "NOT_FOUND",
      "Refund application was not found.",
      404
    );
  }
  const payloadHash = hashPayload({
    action: "refund-paid-outside",
    id,
    amount_pkr: body.amount_pkr,
    reference: body.reference
  });
  return prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) throw replayConflict();
      return readView(transaction, id);
    }
    const locked = await lockApplication(transaction, id);
    if (locked.status !== "APPROVED_MANUALLY") {
      throw new DomainError(
        "REFUND_NOT_APPROVED",
        "Only an application that is approved manually can be marked as paid outside OrderFlow.",
        409
      );
    }
    if (locked.paid_outside_amount) {
      throw new DomainError(
        "REFUND_PAID_OUTSIDE_EXISTS",
        "A paid-outside record already exists for this application.",
        409
      );
    }
    const amount = parseAmount(body.amount_pkr, "The amount");
    if (amount.lte(0) || amount.gt(locked.order_total)) {
      throw new DomainError(
        "REFUND_AMOUNT_INVALID",
        "The amount must be above zero and at most the order total.",
        400
      );
    }
    await transaction.$executeRaw`
      UPDATE refund_applications
         SET paid_outside_amount = ${amount},
             paid_outside_reference = ${body.reference},
             paid_outside_recorded_by = ${actor.id}::uuid,
             paid_outside_recorded_at = now()
       WHERE id = ${id}::uuid`;
    await createAuditEvent(transaction, {
      eventType: "REFUND_PAID_OUTSIDE_RECORDED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: locked.order_id,
        order_number: locked.order_number,
        application_id: locked.id,
        application_number: locked.application_number,
        amount_pkr: amount.toFixed(2)
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { application_id: id }
    });
    return readView(transaction, id);
  });
}
