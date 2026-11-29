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
import { getOfflineDispatchOverride } from "../settings/index.js";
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
  checklist_epoch: number;
  has_pending_address_request: boolean;
}

/**
 * A dispatch replayed from the offline queue (PRD FR-07). The stale
 * `expected_version` is ignored and the order is validated by state and by the
 * checklist epoch the device saw. The row is flagged `is_offline`; the device
 * time is kept only as `client_occurred_at`.
 */
export interface OfflineDispatchOptions {
  /** The caller's roles now; only Owner and Admin may queue a dispatch. */
  roles: readonly string[];
  checklistEpoch: number;
  clientOccurredAt: Date;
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
 * a 404 like an unknown id; an open address change request refuses it with
 * ADDRESS_REQUEST_PENDING.
 *
 * With `offline` set (the sync endpoint only) the caller must be Owner or
 * Admin now and the Owner override must be on now, both read inside the
 * transaction; otherwise OFFLINE_DISPATCH_NOT_AUTHORIZED.
 */
export async function dispatchOrder(
  actor: StaffActor,
  orderId: string,
  body: DispatchBody,
  correlationId: string,
  offline?: OfflineDispatchOptions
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
    expected_version: offline ? null : body.expected_version,
    checklist_epoch: offline ? offline.checklistEpoch : null,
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

    if (offline) {
      const mayQueue =
        offline.roles.includes("owner") || offline.roles.includes("admin");
      if (!mayQueue || !(await getOfflineDispatchOverride(transaction))) {
        throw new DomainError(
          "OFFLINE_DISPATCH_NOT_AUTHORIZED",
          "An offline dispatch needs the Owner override and an Owner or Admin account.",
          403
        );
      }
    }

    const locked = await transaction.$queryRaw<LockedOrder[]>(Prisma.sql`
      SELECT o.id, o.order_number, o.lifecycle_status, o.order_version,
             o.checklist_epoch, o.has_pending_address_request
        FROM orders o
       WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor, { includeHeld: true })}
       FOR UPDATE OF o`);
    const order = locked[0];
    if (!order) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
    if (order.has_pending_address_request) {
      throw new DomainError(
        "ADDRESS_REQUEST_PENDING",
        "On hold: the customer asked to change the address. An Owner or Admin must decide it first.",
        409
      );
    }
    if (offline && order.checklist_epoch !== offline.checklistEpoch) {
      throw new DomainError(
        "CHECKLIST_RESET",
        "The checklist was reset. Reload the order and start again.",
        409
      );
    }
    if (!offline && order.order_version !== body.expected_version) {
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
        dispatchedBy: actor.id,
        ...(offline
          ? { isOffline: true, clientOccurredAt: offline.clientOccurredAt }
          : {})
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
  const detail = await getStaffOrder(actor, orderId, {
    includeHeld: true
  });
  if (!detail) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  return detail;
}
