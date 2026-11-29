import { Prisma } from "@prisma/client";
import type { CancelOrderBody } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { voidOpenAddressRequest } from "../address-requests/index.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { markCancelled } from "../lifecycle/index.js";
import {
  getStaffOrder,
  staffOrderScope,
  type StaffActor
} from "../orders/index.js";

interface LockedOrder {
  id: string;
  order_number: string;
  lifecycle_status: string;
  order_version: number;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Cancel an order before dispatch (PRD FR-09, scenarios 15 and 52).
 * Allowed from PENDING_PAYMENT, PAID and PREPARING; CANCELLED is terminal and
 * a dispatched order is refused. An open address change request is closed as
 * VOID in the same transaction, which clears the order's pending flag.
 * Cancelling does not move money: a paid order is repaid outside OrderFlow and
 * may get a refund application (Slice 5A).
 */
export async function cancelOrder(
  actor: StaffActor,
  orderId: string,
  body: CancelOrderBody,
  correlationId: string
) {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    action: "cancel",
    order_id: orderId,
    expected_version: body.expected_version,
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

    // Owner and Admin see every order, a held one included, so the lock finds it.
    const locked = await transaction.$queryRaw<LockedOrder[]>(Prisma.sql`
      SELECT o.id, o.order_number, o.lifecycle_status, o.order_version
        FROM orders o
       WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor, { includeHeld: true })}
       FOR UPDATE OF o`);
    const order = locked[0];
    if (!order) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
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
        "Only an order that has not been dispatched can be cancelled.",
        409
      );
    }
    const fromStatus = order.lifecycle_status;
    await voidOpenAddressRequest(transaction, order, actor.id, correlationId);
    await markCancelled(transaction, order.id, body.reason);
    await createAuditEvent(transaction, {
      eventType: "ORDER_CANCELLED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        from_status: fromStatus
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
