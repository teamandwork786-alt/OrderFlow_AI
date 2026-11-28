import { Prisma } from "@prisma/client";
import type { AddNoteBody, ExceptionNote } from "@orderflow/shared";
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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Adds an append-only exception note (PRD FR-04). The caller holds
 * `order.exception.record`; the order must also be inside their scope.
 */
export async function addOrderNote(
  actor: StaffActor,
  orderId: string,
  body: AddNoteBody,
  correlationId: string
): Promise<ExceptionNote> {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({ order_id: orderId, body: body.body });
  return prisma.$transaction(async (transaction) => {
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
      return stored.responseBody as unknown as ExceptionNote;
    }
    const visible = await transaction.$queryRaw<
      Array<{ id: string }>
    >(Prisma.sql`
      SELECT o.id FROM orders o
       WHERE o.id = ${orderId}::uuid AND ${staffOrderScope(actor)}`);
    if (!visible[0]) {
      throw new DomainError("NOT_FOUND", "Order was not found.", 404);
    }
    const created = await transaction.orderNote.create({
      data: { orderId, authorId: actor.id, body: body.body },
      select: { id: true, body: true, createdAt: true }
    });
    const author = await transaction.user.findUnique({
      where: { id: actor.id },
      select: { name: true }
    });
    const note: ExceptionNote = {
      id: created.id,
      author_name: author?.name ?? "Staff",
      body: created.body,
      created_at: created.createdAt.toISOString()
    };
    await createAuditEvent(transaction, {
      eventType: "ORDER_NOTE_ADDED",
      actorType: "USER",
      actorId: actor.id,
      details: { order_id: orderId, note_id: created.id },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 201,
      responseBody: note as unknown as Prisma.InputJsonValue
    });
    return note;
  });
}
