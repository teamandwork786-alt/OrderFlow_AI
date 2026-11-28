import { Prisma } from "@prisma/client";
import {
  canViewAllOrders,
  hasPermission,
  type QueueView,
  type StaffOrder,
  type StaffOrderQuery,
  type StaffOrderRow
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { DomainError } from "../errors/domain-error.js";
import { staffOrderScope, type StaffActor } from "./scope.js";

interface Row {
  id: string;
  order_number: string;
  source: "STOREFRONT" | "MANUAL";
  recipient_name: string;
  lifecycle_status: StaffOrderRow["lifecycle_status"];
  total_pkr: Prisma.Decimal;
  created_at: Date;
  payment_verified_at: Date | null;
  completed_steps: number;
  external_reference: string | null;
  order_version: number;
  recipient_phone: string;
  delivery_address: string;
  order_note: string | null;
  subtotal_pkr: Prisma.Decimal;
  delivery_charge_pkr: Prisma.Decimal;
  dispatched_at: Date | null;
  delivered_at: Date | null;
  payment_method: string | null;
  payment_reference: string | null;
  payment_issue: boolean;
}

/**
 * PAYMENT_ISSUE (PRD FR-02, scenario 54), computed for Owner and Admin only:
 * (a) an unpaid order whose latest payment event was rejected and not yet
 * reviewed, or (b) an unreviewed event that arrived for an order that could
 * not take a payment (cancelled or already paid).
 */
const PAYMENT_ISSUE_SQL = Prisma.sql`(
  COALESCE((
    SELECT e.status = 'REJECTED' AND e.reviewed_at IS NULL
      FROM payment_events e
     WHERE e.order_id = o.id AND o.lifecycle_status = 'PENDING_PAYMENT'
     ORDER BY e.received_at DESC, e.id DESC LIMIT 1
  ), FALSE)
  OR EXISTS (
    SELECT 1 FROM payment_events e
     WHERE e.order_id = o.id AND e.reason = 'ORDER_NOT_PAYABLE'
       AND e.reviewed_at IS NULL)
)`;

function columns(actor: StaffActor): Prisma.Sql {
  const issue = canViewAllOrders(actor.permissions)
    ? PAYMENT_ISSUE_SQL
    : Prisma.sql`FALSE`;
  return Prisma.sql`
  o.id, o.order_number, o.source, o.recipient_name, o.lifecycle_status,
  o.total_pkr, o.created_at, o.payment_verified_at, o.external_reference,
  o.order_version, o.recipient_phone, o.delivery_address, o.order_note,
  o.subtotal_pkr, o.delivery_charge_pkr, o.dispatched_at, o.delivered_at,
  o.payment_method, o.payment_reference,
  ${issue} AS payment_issue,
  (SELECT count(*)::int FROM checklist_steps c
    WHERE c.order_id = o.id AND c.is_completed) AS completed_steps`;
}

const VIEWS: Record<
  QueueView,
  { where: Prisma.Sql; order: Prisma.Sql; fullAccessOnly: boolean }
> = {
  pending: {
    where: Prisma.sql`o.lifecycle_status IN ('PAID', 'PREPARING')`,
    order: Prisma.sql`o.payment_verified_at ASC, o.order_number ASC`,
    fullAccessOnly: false
  },
  dispatched: {
    where: Prisma.sql`o.lifecycle_status = 'DISPATCHED'`,
    order: Prisma.sql`o.dispatched_at DESC, o.order_number DESC`,
    fullAccessOnly: false
  },
  completed: {
    where: Prisma.sql`o.lifecycle_status = 'DELIVERED'`,
    order: Prisma.sql`o.delivered_at DESC, o.order_number DESC`,
    fullAccessOnly: false
  },
  awaiting_payment: {
    where: Prisma.sql`o.lifecycle_status = 'PENDING_PAYMENT'`,
    order: Prisma.sql`o.created_at ASC, o.order_number ASC`,
    fullAccessOnly: true
  },
  cancelled: {
    where: Prisma.sql`o.lifecycle_status = 'CANCELLED'`,
    order: Prisma.sql`o.created_at DESC, o.order_number DESC`,
    fullAccessOnly: true
  }
};

/** LIKE wildcards in typed text are literal characters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** Digits only, the same rule as the generated `phone_normalized` column. */
export function normalizePhone(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function toRow(row: Row): StaffOrderRow {
  return {
    id: row.id,
    order_number: row.order_number,
    source: row.source,
    customer_name: row.recipient_name,
    payment_status: row.payment_issue
      ? "PAYMENT_ISSUE"
      : row.payment_verified_at
        ? "VERIFIED"
        : "AWAITING_PAYMENT",
    // A verified payment with no stored method came through the gateway.
    payment_method: row.payment_verified_at
      ? (row.payment_method ?? "GATEWAY")
      : null,
    lifecycle_status: row.lifecycle_status,
    completed_steps: row.completed_steps,
    // Tracking numbers arrive with Slice 2B; attention groups with Slice 4B.
    tracking_number: null,
    attention_reasons: [],
    total_pkr: row.total_pkr.toFixed(2),
    created_at: row.created_at.toISOString(),
    payment_verified_at: row.payment_verified_at?.toISOString() ?? null
  };
}

export async function listStaffOrders(
  actor: StaffActor,
  query: StaffOrderQuery
): Promise<{
  items: StaffOrderRow[];
  page: number;
  page_size: number;
  total: number;
}> {
  const view = VIEWS[query.view];
  if (view.fullAccessOnly && !canViewAllOrders(actor.permissions)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
      403
    );
  }
  const conditions: Prisma.Sql[] = [staffOrderScope(actor), view.where];
  if (query.q) {
    const text = escapeLike(query.q);
    conditions.push(
      Prisma.sql`(o.order_number ILIKE ${text + "%"} OR o.recipient_name ILIKE ${"%" + text + "%"})`
    );
  }
  if (query.phone !== undefined) {
    // The route has already checked order.address.read and the rate limit.
    conditions.push(
      Prisma.sql`o.phone_normalized = ${normalizePhone(query.phone)}`
    );
  }
  const where = Prisma.join(conditions, " AND ");
  const offset = (query.page - 1) * query.page_size;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<Row[]>(Prisma.sql`
      SELECT ${columns(actor)} FROM orders o
       WHERE ${where}
       ORDER BY ${view.order}
       LIMIT ${query.page_size} OFFSET ${offset}`),
    prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total FROM orders o WHERE ${where}`)
  ]);
  return {
    items: rows.map(toRow),
    page: query.page,
    page_size: query.page_size,
    total: counted[0]?.total ?? 0
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Null when the order does not exist or is outside the actor's scope. */
export async function getStaffOrder(
  actor: StaffActor,
  id: string
): Promise<StaffOrder | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT ${columns(actor)} FROM orders o
     WHERE o.id = ${id}::uuid AND ${staffOrderScope(actor)}`);
  const row = rows[0];
  if (!row) return null;
  const canViewAll = canViewAllOrders(actor.permissions);
  const [items, steps, events] = await Promise.all([
    prisma.orderItem.findMany({
      where: { orderId: row.id },
      orderBy: { productTitle: "asc" },
      select: {
        productTitle: true,
        productSku: true,
        quantity: true,
        unitPricePkr: true,
        lineTotalPkr: true
      }
    }),
    prisma.checklistStep.findMany({
      where: { orderId: row.id },
      orderBy: { stepNumber: "asc" },
      select: { stepNumber: true, isCompleted: true, completedAt: true }
    }),
    // Payment events are for Owner and Admin only.
    canViewAll
      ? prisma.paymentEvent.findMany({
          where: { orderId: row.id },
          orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
          take: 50
        })
      : Promise.resolve([])
  ]);
  const canReadAddress = hasPermission(actor.permissions, "order.address.read");
  return {
    ...toRow(row),
    payment_reference: canViewAll ? row.payment_reference : null,
    payment_events: events.map((event) => ({
      id: event.id,
      provider: event.provider,
      provider_event_id: event.providerEventId,
      amount_pkr: event.amount?.toFixed(2) ?? null,
      currency: event.currency,
      status: event.status as "APPLIED" | "REJECTED",
      reason: event.reason as StaffOrder["payment_events"][number]["reason"],
      received_at: event.receivedAt.toISOString(),
      reviewed_at: event.reviewedAt?.toISOString() ?? null
    })),
    external_reference: row.external_reference,
    order_version: row.order_version,
    recipient_phone: canReadAddress ? row.recipient_phone : null,
    delivery_address: canReadAddress ? row.delivery_address : null,
    note: row.order_note,
    subtotal_pkr: row.subtotal_pkr.toFixed(2),
    delivery_charge_pkr: row.delivery_charge_pkr.toFixed(2),
    dispatched_at: row.dispatched_at?.toISOString() ?? null,
    delivered_at: row.delivered_at?.toISOString() ?? null,
    items: items.map((item) => ({
      product_title: item.productTitle,
      product_sku: item.productSku,
      quantity: item.quantity,
      unit_price: item.unitPricePkr.toFixed(2),
      line_total: item.lineTotalPkr.toFixed(2)
    })),
    checklist: steps.map((step) => ({
      step_number: step.stepNumber,
      is_completed: step.isCompleted,
      completed_at: step.completedAt?.toISOString() ?? null
    }))
  };
}
