import { Prisma } from "@prisma/client";
import type {
  AddressChangeRequest,
  ApplyAddressChangeBody,
  CreateAddressChangeRequestBody,
  CustomerAddressRequest,
  DeclineAddressChangeBody
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import {
  toCustomerAddressRequest,
  type CustomerRequestRow
} from "../customers/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { bumpOrderVersion, revertToPaid } from "../lifecycle/index.js";
import { getStaffOrder, staffOrderScope } from "../orders/index.js";
import { getAddressChangeWindowHours } from "../settings/index.js";

/**
 * Customer address change requests (PRD FR-04, architecture 10.11).
 *
 * Every decision is made under the order's row lock, the same lock the
 * checklist and dispatch take, so a request and a checklist action or a
 * dispatch can never interleave. The delivery address and the checklist epoch
 * are written only here (on apply); the database refuses any other change to
 * the address. The pending flag on the order is derived by a trigger.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NOT_FOUND = () =>
  new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
const NOT_FOUND = () =>
  new DomainError("NOT_FOUND", "Address change request was not found.", 404);

interface Actor {
  id: string;
}

interface RequestRow {
  id: string;
  order_id: string;
  order_number: string;
  customer_name: string;
  lifecycle_status: AddressChangeRequest["lifecycle_status"];
  order_version: number;
  status: AddressChangeRequest["status"];
  current_address: string;
  proposed_address: string;
  previous_address: string | null;
  steps_done: number;
  requested_by_name: string;
  decision_reason: string | null;
  decided_by_name: string | null;
  created_at: Date;
  decided_at: Date | null;
}

const SELECT_REQUESTS = Prisma.sql`
  SELECT r.id, r.order_id, o.order_number, o.recipient_name AS customer_name,
         o.lifecycle_status, o.order_version, r.status,
         o.delivery_address AS current_address, r.proposed_address,
         rev.previous_address,
         (SELECT count(*)::int FROM checklist_steps c
           WHERE c.order_id = o.id AND c.is_completed) AS steps_done,
         ru.name AS requested_by_name, r.decision_reason,
         du.name AS decided_by_name, r.created_at, r.decided_at
    FROM address_change_requests r
    JOIN orders o ON o.id = r.order_id
    JOIN users ru ON ru.id = r.requested_by
    LEFT JOIN users du ON du.id = r.decided_by
    LEFT JOIN order_address_revisions rev ON rev.request_id = r.id`;

function toView(row: RequestRow): AddressChangeRequest {
  return {
    id: row.id,
    order_id: row.order_id,
    order_number: row.order_number,
    customer_name: row.customer_name,
    lifecycle_status: row.lifecycle_status,
    order_version: row.order_version,
    status: row.status,
    current_address: row.current_address,
    proposed_address: row.proposed_address,
    previous_address: row.previous_address,
    steps_done: row.steps_done,
    requested_by_name: row.requested_by_name,
    decision_reason: row.decision_reason,
    decided_by_name: row.decided_by_name,
    created_at: row.created_at.toISOString(),
    decided_at: row.decided_at?.toISOString() ?? null
  };
}

/**
 * File a request for one of the customer's own orders. 404 for an order that
 * is not theirs; the window is judged by the database clock.
 */
export async function createAddressChangeRequest(
  customer: Actor,
  body: CreateAddressChangeRequestBody,
  correlationId: string
): Promise<CustomerAddressRequest> {
  const payloadHash = hashPayload({
    order_number: body.order_number,
    proposed_address: body.proposed_address
  });
  return prisma.$transaction(async (transaction) => {
    await lockKey(transaction, customer.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      customer.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) {
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "This request id was already used with different details.",
          409
        );
      }
      return stored.responseBody as unknown as CustomerAddressRequest;
    }

    const hours = await getAddressChangeWindowHours(transaction);
    const locked = await transaction.$queryRaw<
      Array<{
        id: string;
        order_number: string;
        lifecycle_status: string;
        delivery_address: string;
        in_window: boolean;
        has_open: boolean;
      }>
    >`SELECT o.id, o.order_number, o.lifecycle_status, o.delivery_address,
             (now() < o.created_at + make_interval(hours => ${hours}::int)) AS in_window,
             o.has_pending_address_request AS has_open
        FROM orders o
       WHERE o.order_number = ${body.order_number}
         AND o.customer_user_id = ${customer.id}::uuid
         FOR UPDATE OF o`;
    const order = locked[0];
    if (!order) throw ORDER_NOT_FOUND();
    if (
      order.lifecycle_status !== "PENDING_PAYMENT" &&
      order.lifecycle_status !== "PAID" &&
      order.lifecycle_status !== "PREPARING"
    ) {
      throw new DomainError(
        "INVALID_LIFECYCLE",
        "An address change can no longer be requested for this order.",
        409
      );
    }
    if (order.has_open) {
      throw new DomainError(
        "ADDRESS_REQUEST_EXISTS",
        "You already have an address change request waiting for a decision on this order.",
        409
      );
    }
    if (!order.in_window) {
      throw new DomainError(
        "ADDRESS_REQUEST_WINDOW_CLOSED",
        `An address change can only be requested within ${hours} hours of placing the order.`,
        409
      );
    }
    if (order.delivery_address.trim() === body.proposed_address) {
      throw new DomainError(
        "ADDRESS_UNCHANGED",
        "That is the address already on the order.",
        422
      );
    }
    const created = await transaction.$queryRaw<Array<{ id: string }>>`
      INSERT INTO address_change_requests (order_id, requested_by, proposed_address)
      VALUES (${order.id}::uuid, ${customer.id}::uuid, ${body.proposed_address})
      RETURNING id`;
    const id = created[0]?.id;
    if (!id) throw new Error("Address change request was not created.");
    await createAuditEvent(transaction, {
      eventType: "ADDRESS_CHANGE_REQUESTED",
      actorType: "USER",
      actorId: customer.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        request_id: id
      },
      correlationId
    });
    const view = await readCustomerRequest(transaction, id);
    await storeResult(transaction, {
      actorId: customer.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 201,
      responseBody: view as unknown as Prisma.InputJsonValue
    });
    return view;
  });
}

async function readCustomerRequest(
  transaction: Prisma.TransactionClient,
  id: string
): Promise<CustomerAddressRequest> {
  const rows = await transaction.$queryRaw<CustomerRequestRow[]>`
    SELECT status, proposed_address, decision_reason, created_at, decided_at
      FROM address_change_requests WHERE id = ${id}::uuid`;
  const row = rows[0];
  if (!row) throw NOT_FOUND();
  return toCustomerAddressRequest(row);
}

/** Owner and Admin: requests, open first and oldest first, or every one newest first. */
export async function listAddressChangeRequests(
  status: "OPEN" | "ALL",
  page: number,
  pageSize: number
): Promise<{ items: AddressChangeRequest[]; total: number }> {
  const where =
    status === "OPEN" ? Prisma.sql`r.status = 'OPEN'` : Prisma.sql`TRUE`;
  const order =
    status === "OPEN"
      ? Prisma.sql`r.created_at ASC, r.id ASC`
      : Prisma.sql`r.created_at DESC, r.id DESC`;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<RequestRow[]>(Prisma.sql`
      ${SELECT_REQUESTS} WHERE ${where} ORDER BY ${order}
       LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
    prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total FROM address_change_requests r WHERE ${where}`)
  ]);
  return { items: rows.map(toView), total: counted[0]?.total ?? 0 };
}

/** One order's request history, newest first. Null when the order is outside the actor's scope. */
export async function listOrderAddressChangeRequests(
  actor: { id: string; permissions: readonly string[] },
  orderId: string
): Promise<AddressChangeRequest[] | null> {
  if (!UUID_PATTERN.test(orderId)) return null;
  const visible = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT o.id FROM orders o WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor)}`);
  if (!visible[0]) return null;
  const rows = await prisma.$queryRaw<RequestRow[]>(Prisma.sql`
    ${SELECT_REQUESTS} WHERE r.order_id = ${orderId}::uuid
     ORDER BY r.created_at DESC, r.id DESC`);
  return rows.map(toView);
}

interface LockedOrder {
  id: string;
  order_number: string;
  lifecycle_status: string;
  order_version: number;
  delivery_address: string;
}

async function lockOrder(
  transaction: Prisma.TransactionClient,
  actor: { id: string; permissions: readonly string[] },
  orderId: string
): Promise<LockedOrder> {
  const locked = await transaction.$queryRaw<LockedOrder[]>(Prisma.sql`
    SELECT o.id, o.order_number, o.lifecycle_status, o.order_version, o.delivery_address
      FROM orders o
     WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor)}
     FOR UPDATE OF o`);
  const order = locked[0];
  if (!order) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  return order;
}

/** The request must belong to the order (else 404) and still be open (else 409). */
async function lockOpenRequest(
  transaction: Prisma.TransactionClient,
  orderId: string,
  requestId: string
): Promise<{ id: string; proposed_address: string }> {
  if (!UUID_PATTERN.test(requestId)) throw NOT_FOUND();
  const rows = await transaction.$queryRaw<
    Array<{ id: string; proposed_address: string; status: string }>
  >`SELECT id, proposed_address, status FROM address_change_requests
     WHERE id = ${requestId}::uuid AND order_id = ${orderId}::uuid
       FOR UPDATE`;
  const row = rows[0];
  if (!row) throw NOT_FOUND();
  if (row.status !== "OPEN") {
    throw new DomainError(
      "NO_OPEN_ADDRESS_REQUEST",
      "This address change request has already been decided.",
      409
    );
  }
  return row;
}

type StaffActor = { id: string; permissions: readonly string[] };

/**
 * Apply (PRD FR-04): the previous address goes to the revision history, the
 * order takes exactly the proposed address, and if any step was done the
 * checklist is reset, the epoch rises and a PREPARING order returns to PAID.
 */
export async function applyAddressChangeRequest(
  actor: StaffActor,
  orderId: string,
  requestId: string,
  body: ApplyAddressChangeBody,
  correlationId: string
) {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    action: "apply",
    order_id: orderId,
    address_request_id: requestId,
    expected_version: body.expected_version
  });
  await prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) {
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "This request id was already used with different details.",
          409
        );
      }
      return;
    }
    const order = await lockOrder(transaction, actor, orderId);
    if (order.order_version !== body.expected_version) {
      throw new DomainError(
        "ORDER_VERSION_CONFLICT",
        "The order changed. Reload it and try again.",
        409,
        { current_version: order.order_version }
      );
    }
    if (
      order.lifecycle_status !== "PENDING_PAYMENT" &&
      order.lifecycle_status !== "PAID" &&
      order.lifecycle_status !== "PREPARING"
    ) {
      throw new DomainError(
        "INVALID_LIFECYCLE",
        "The address can only be changed before dispatch.",
        409
      );
    }
    const request = await lockOpenRequest(transaction, order.id, requestId);

    const done = await transaction.$queryRaw<Array<{ step_number: number }>>`
      SELECT step_number FROM checklist_steps
       WHERE order_id = ${order.id}::uuid AND is_completed ORDER BY step_number`;
    await transaction.$executeRaw`
      INSERT INTO order_address_revisions (order_id, request_id, previous_address, changed_by)
      VALUES (${order.id}::uuid, ${request.id}::uuid, ${order.delivery_address}, ${actor.id}::uuid)`;
    // The request is still OPEN here, which is what the address guard checks.
    await transaction.$executeRaw`
      UPDATE orders SET delivery_address = ${request.proposed_address}
       WHERE id = ${order.id}::uuid`;
    if (done.length > 0) {
      await transaction.$executeRaw`
        UPDATE checklist_steps
           SET is_completed = false, completed_at = NULL, completed_by = NULL
         WHERE order_id = ${order.id}::uuid AND is_completed`;
      const raised = await transaction.$queryRaw<
        Array<{ checklist_epoch: number }>
      >`UPDATE orders SET checklist_epoch = checklist_epoch + 1
         WHERE id = ${order.id}::uuid RETURNING checklist_epoch`;
      await createAuditEvent(transaction, {
        eventType: "CHECKLIST_RESET",
        actorType: "USER",
        actorId: actor.id,
        details: {
          order_id: order.id,
          order_number: order.order_number,
          steps_done: done.map((row) => row.step_number),
          checklist_epoch: raised[0]?.checklist_epoch ?? 1
        },
        correlationId
      });
    }
    if (order.lifecycle_status === "PREPARING") {
      await revertToPaid(transaction, order.id);
    } else {
      await bumpOrderVersion(transaction, order.id);
    }
    await transaction.$executeRaw`
      UPDATE address_change_requests
         SET status = 'APPLIED', decided_by = ${actor.id}::uuid, decided_at = now()
       WHERE id = ${request.id}::uuid`;
    await createAuditEvent(transaction, {
      eventType: "ADDRESS_CHANGE_APPLIED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        request_id: request.id
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { order_id: order.id }
    });
  });
  const detail = await getStaffOrder(actor, orderId);
  if (!detail) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  return detail;
}

/** Decline: the request closes with a reason, progress is kept, the order returns to the queue. */
export async function declineAddressChangeRequest(
  actor: StaffActor,
  orderId: string,
  requestId: string,
  body: DeclineAddressChangeBody,
  correlationId: string
) {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    action: "decline",
    order_id: orderId,
    address_request_id: requestId,
    reason: body.reason
  });
  await prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) {
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "This request id was already used with different details.",
          409
        );
      }
      return;
    }
    const order = await lockOrder(transaction, actor, orderId);
    const request = await lockOpenRequest(transaction, order.id, requestId);
    await transaction.$executeRaw`
      UPDATE address_change_requests
         SET status = 'DECLINED', decided_by = ${actor.id}::uuid, decided_at = now(),
             decision_reason = ${body.reason}
       WHERE id = ${request.id}::uuid`;
    await createAuditEvent(transaction, {
      eventType: "ADDRESS_CHANGE_DECLINED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        request_id: request.id
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { order_id: order.id }
    });
  });
  const detail = await getStaffOrder(actor, orderId);
  if (!detail) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  return detail;
}

/**
 * Cancelling an order closes its open address request as VOID in the same
 * transaction (PRD FR-09). The sync trigger then clears the order's pending
 * flag. The caller holds the order row lock. Returns true when a request was
 * voided.
 */
export async function voidOpenAddressRequest(
  transaction: Prisma.TransactionClient,
  order: { id: string; order_number: string },
  actorId: string,
  correlationId: string
): Promise<boolean> {
  const voided = await transaction.$queryRaw<Array<{ id: string }>>`
    UPDATE address_change_requests
       SET status = 'VOID', decided_by = ${actorId}::uuid, decided_at = now()
     WHERE order_id = ${order.id}::uuid AND status = 'OPEN'
     RETURNING id`;
  const request = voided[0];
  if (!request) return false;
  await createAuditEvent(transaction, {
    eventType: "ADDRESS_CHANGE_VOIDED",
    actorType: "USER",
    actorId,
    details: {
      order_id: order.id,
      order_number: order.order_number,
      request_id: request.id
    },
    correlationId
  });
  return true;
}

/** Health counter (FR-14): address change requests still waiting for a decision. */
export async function countOpenAddressRequests(): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT count(*)::int AS total FROM address_change_requests WHERE status = 'OPEN'`;
  return rows[0]?.total ?? 0;
}
