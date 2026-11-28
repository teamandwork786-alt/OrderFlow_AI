import { Prisma } from "@prisma/client";
import { TRACKING_NUMBER_PATTERN, type DispatchBody } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { markDispatched } from "../lifecycle/index.js";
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
 * Safe dispatch (PRD FR-06): one transaction that locks the order and checks
 * the version, the lifecycle, all five checklist steps and the tracking
 * number before it records the dispatch, sets `dispatched_at` from the server
 * clock and moves the order to DISPATCHED. No external call is made, so no
 * lock is held across I/O. There is no undo.
 *
 * The caller holds `dispatch.create`. An order outside the caller's scope is
 * a 404 like an unknown id. Slice 4A adds the open address request check and
 * Slice 2C the offline variant.
 */
export async function dispatchOrder(
  actor: StaffActor,
  orderId: string,
  body: DispatchBody,
  correlationId: string
) {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const tracking = body.tracking_number.trim();
  if (!TRACKING_NUMBER_PATTERN.test(tracking)) {
    throw new DomainError(
      "INVALID_TRACKING",
      "The tracking number must be 6 to 30 letters, digits or hyphens.",
      400
    );
  }
  const payloadHash = hashPayload({
    order_id: orderId,
    expected_version: body.expected_version,
    tracking_number: tracking,
    courier_name: body.courier_name ?? null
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

    const locked = await transaction.$queryRaw<LockedOrder[]>(Prisma.sql`
      SELECT o.id, o.order_number, o.lifecycle_status, o.order_version
        FROM orders o
       WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor)}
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
      order.lifecycle_status === "DISPATCHED" ||
      order.lifecycle_status === "DELIVERED"
    ) {
      throw new DomainError(
        "ALREADY_DISPATCHED",
        "This order has already been dispatched.",
        409
      );
    }
    if (order.lifecycle_status !== "PREPARING") {
      throw new DomainError(
        "INVALID_LIFECYCLE",
        "Only an order that is being prepared can be dispatched.",
        409
      );
    }
    const completed = await transaction.checklistStep.count({
      where: { orderId: order.id, isCompleted: true }
    });
    if (completed !== 5) {
      throw new DomainError(
        "CHECKLIST_INCOMPLETE",
        "All five checklist steps must be done before dispatch.",
        409
      );
    }

    await transaction.dispatch.create({
      data: {
        orderId: order.id,
        trackingNumber: tracking,
        courierName: body.courier_name ?? null,
        dispatchedBy: actor.id
      }
    });
    await markDispatched(transaction, order.id, tracking);
    await createAuditEvent(transaction, {
      eventType: "ORDER_DISPATCHED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        tracking_number: tracking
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
