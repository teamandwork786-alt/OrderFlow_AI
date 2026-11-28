import { Prisma } from "@prisma/client";
import type { DeliverBody } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { markDelivered } from "../lifecycle/index.js";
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
 * Delivery confirmation (PRD FR-08). Online only, for a DISPATCHED order.
 * Delivery is permanent: a repeat, with any request id, returns the existing
 * result and writes nothing. The optional note is kept as an append-only
 * exception note; corrections are further notes.
 */
export async function deliverOrder(
  actor: StaffActor,
  orderId: string,
  body: DeliverBody,
  correlationId: string
) {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    order_id: orderId,
    expected_version: body.expected_version,
    note: body.note ?? null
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
    // Permanent: nothing more to do, and no version check for a repeat.
    if (order.lifecycle_status === "DELIVERED") return;
    if (order.order_version !== body.expected_version) {
      throw new DomainError(
        "ORDER_VERSION_CONFLICT",
        "The order changed. Reload it and try again.",
        409,
        { current_version: order.order_version }
      );
    }
    if (order.lifecycle_status !== "DISPATCHED") {
      throw new DomainError(
        "INVALID_LIFECYCLE",
        "Only a dispatched order can be marked as delivered.",
        409
      );
    }
    await markDelivered(transaction, order.id, actor.id);
    if (body.note) {
      await transaction.orderNote.create({
        data: { orderId: order.id, authorId: actor.id, body: body.note }
      });
    }
    await createAuditEvent(transaction, {
      eventType: "ORDER_DELIVERED",
      actorType: "USER",
      actorId: actor.id,
      details: { order_id: order.id, order_number: order.order_number },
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
