import { Prisma } from "@prisma/client";
import { canPerformStep, type ChecklistActionBody } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { revertToPaid, startPreparing } from "../lifecycle/index.js";
import { getStaffOrder, staffOrderScope } from "../orders/index.js";
import { getAdminStaffMode } from "../settings/index.js";

export interface ChecklistActor {
  id: string;
  roles: readonly string[];
  permissions: readonly string[];
}

interface LockedOrder {
  id: string;
  order_number: string;
  lifecycle_status: string;
  checklist_epoch: number;
  has_pending_address_request: boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Complete or undo one checklist step (PRD FR-05). Everything is decided under
 * the order's row lock: permission for the step, lifecycle, the epoch the user
 * saw, step order, and (Slice 4A) an open address request. The lifecycle
 * columns are written only through the lifecycle module.
 */
export async function changeChecklistStep(
  actor: ChecklistActor,
  orderId: string,
  step: number,
  action: "complete" | "undo",
  body: ChecklistActionBody,
  correlationId: string
) {
  if (
    !UUID_PATTERN.test(orderId) ||
    !Number.isInteger(step) ||
    step < 1 ||
    step > 5
  ) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    order_id: orderId,
    step,
    action,
    checklist_epoch: body.checklist_epoch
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

    const adminMayWork = await getAdminStaffMode(transaction);
    if (!canPerformStep(actor.roles, step, adminMayWork)) {
      throw new DomainError(
        "STEP_NOT_PERMITTED",
        "Your profile cannot do this step.",
        403
      );
    }

    // The scope is part of the lock query: an order the actor may not see is a 404.
    const locked = await transaction.$queryRaw<LockedOrder[]>(Prisma.sql`
      SELECT o.id, o.order_number, o.lifecycle_status, o.checklist_epoch,
             o.has_pending_address_request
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
    if (
      order.lifecycle_status !== "PAID" &&
      order.lifecycle_status !== "PREPARING"
    ) {
      throw new DomainError(
        "INVALID_LIFECYCLE",
        "The checklist can only be changed while the order is paid or being prepared.",
        409
      );
    }
    if (order.checklist_epoch !== body.checklist_epoch) {
      throw new DomainError(
        "CHECKLIST_RESET",
        "The checklist was reset. Reload the order and start again.",
        409
      );
    }

    const rows = await transaction.checklistStep.findMany({
      where: { orderId: order.id },
      select: { stepNumber: true, isCompleted: true }
    });
    const done = new Set(
      rows.filter((row) => row.isCompleted).map((row) => row.stepNumber)
    );
    if (action === "complete") {
      if (done.has(step)) {
        throw new DomainError(
          "STEP_ALREADY_DONE",
          "This step is already done.",
          409
        );
      }
      for (let earlier = 1; earlier < step; earlier += 1) {
        if (!done.has(earlier)) {
          throw new DomainError(
            "STEP_OUT_OF_ORDER",
            `Complete step ${earlier} first.`,
            409
          );
        }
      }
      await transaction.checklistStep.update({
        where: { orderId_stepNumber: { orderId: order.id, stepNumber: step } },
        data: {
          isCompleted: true,
          completedAt: new Date(),
          completedBy: actor.id
        }
      });
      if (step === 1) await startPreparing(transaction, order.id);
    } else {
      const latest = done.size === 0 ? 0 : Math.max(...done);
      if (step !== latest) {
        throw new DomainError(
          "STEP_NOT_LATEST",
          "Only the most recently completed step can be undone.",
          409
        );
      }
      await transaction.checklistStep.update({
        where: { orderId_stepNumber: { orderId: order.id, stepNumber: step } },
        data: { isCompleted: false, completedAt: null, completedBy: null }
      });
      if (step === 1) await revertToPaid(transaction, order.id);
    }
    await createAuditEvent(transaction, {
      eventType:
        action === "complete"
          ? "CHECKLIST_STEP_COMPLETED"
          : "CHECKLIST_STEP_UNDONE",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        step_number: step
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
