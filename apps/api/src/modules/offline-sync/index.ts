import { Prisma } from "@prisma/client";
import type {
  OfflineConflict,
  OfflineQueueItem,
  OfflineSyncResult
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { changeChecklistStep } from "../checklist/index.js";
import { dispatchOrder } from "../dispatch/index.js";
import { DomainError } from "../errors/domain-error.js";
import { findStoredResult } from "../idempotency/index.js";

export interface SyncActor {
  id: string;
  roles: readonly string[];
  permissions: readonly string[];
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Offline sync (PRD FR-07). Items are processed one at a time, in order, each
 * through the same service function as its online endpoint, so every normal
 * rule applies. A rejected item does not stop the ones after it. Every
 * rejection is audited in its own transaction (type, order, code; no personal
 * data) and returned to the device.
 */
export async function processOfflineSync(
  actor: SyncActor,
  items: readonly OfflineQueueItem[],
  correlationId: string
): Promise<{ results: OfflineSyncResult[] }> {
  const results: OfflineSyncResult[] = [];
  for (const queued of items) {
    results.push(await processItem(actor, queued, correlationId));
  }
  return { results };
}

async function processItem(
  actor: SyncActor,
  queued: OfflineQueueItem,
  correlationId: string
): Promise<OfflineSyncResult> {
  const base = {
    request_id: queued.request_id,
    order_id: queued.order_id,
    type: queued.type
  };
  try {
    // A stored key means this request id was already applied for this actor.
    // The service still compares the payload, so a changed item is a conflict.
    const alreadyApplied = Boolean(
      await findStoredResult(prisma, actor.id, queued.request_id)
    );
    await applyItem(actor, queued, correlationId);
    return {
      ...base,
      status: alreadyApplied ? "ALREADY_APPLIED" : "APPLIED",
      code: null,
      message: null
    };
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    await prisma.$transaction((transaction) =>
      createAuditEvent(transaction, {
        eventType: "OFFLINE_ACTION_REJECTED",
        actorType: "USER",
        actorId: actor.id,
        details: {
          item_type: queued.type,
          order_id: queued.order_id,
          code: error.code
        },
        correlationId
      })
    );
    return {
      ...base,
      status: "REJECTED",
      code: error.code,
      message: error.message
    };
  }
}

async function applyItem(
  actor: SyncActor,
  queued: OfflineQueueItem,
  correlationId: string
): Promise<void> {
  if (queued.type === "DISPATCH") {
    await dispatchOrder(
      actor,
      queued.order_id,
      {
        request_id: queued.request_id,
        // Ignored for a queued item: the server validates by state and epoch.
        expected_version: 1,
        tracking_number: queued.payload.tracking_number,
        ...(queued.payload.courier_name !== undefined
          ? { courier_name: queued.payload.courier_name }
          : {})
      },
      correlationId,
      {
        roles: actor.roles,
        checklistEpoch: queued.checklist_epoch,
        clientOccurredAt: new Date(queued.client_occurred_at)
      }
    );
    return;
  }
  await changeChecklistStep(
    actor,
    queued.order_id,
    queued.payload.step,
    queued.type === "CHECKLIST_COMPLETE" ? "complete" : "undo",
    { request_id: queued.request_id, checklist_epoch: queued.checklist_epoch },
    correlationId
  );
}

interface ConflictRow {
  id: string;
  created_at: Date;
  item_type: OfflineConflict["item_type"];
  code: string;
  order_id: string;
  order_number: string | null;
  actor_name: string | null;
  reviewed_at: Date | null;
  reviewed_by_name: string | null;
}

/** Offline sync issues for Admin & Health, newest first. */
export async function listOfflineConflicts(
  status: "open" | "reviewed" | "all",
  page: number,
  pageSize: number
): Promise<{ items: OfflineConflict[]; total: number }> {
  const filter =
    status === "open"
      ? Prisma.sql`AND r.audit_event_id IS NULL`
      : status === "reviewed"
        ? Prisma.sql`AND r.audit_event_id IS NOT NULL`
        : Prisma.empty;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<ConflictRow[]>(Prisma.sql`
      SELECT a.id, a.created_at,
             a.details ->> 'item_type' AS item_type,
             a.details ->> 'code' AS code,
             a.details ->> 'order_id' AS order_id,
             o.order_number, u.name AS actor_name,
             r.reviewed_at, ru.name AS reviewed_by_name
        FROM audit_events a
        LEFT JOIN offline_conflict_reviews r ON r.audit_event_id = a.id
        LEFT JOIN users ru ON ru.id = r.reviewed_by
        LEFT JOIN users u ON u.id = a.actor_id
        LEFT JOIN orders o ON o.id::text = a.details ->> 'order_id'
       WHERE a.event_type = 'OFFLINE_ACTION_REJECTED' AND a.details ? 'order_id' ${filter}
       ORDER BY a.created_at DESC, a.id DESC
       LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
    prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total
        FROM audit_events a
        LEFT JOIN offline_conflict_reviews r ON r.audit_event_id = a.id
       WHERE a.event_type = 'OFFLINE_ACTION_REJECTED' AND a.details ? 'order_id' ${filter}`)
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      created_at: row.created_at.toISOString(),
      item_type: row.item_type,
      code: row.code,
      order_id: row.order_id,
      order_number: row.order_number,
      actor_name: row.actor_name,
      reviewed_at: row.reviewed_at?.toISOString() ?? null,
      reviewed_by_name: row.reviewed_by_name
    })),
    total: counted[0]?.total ?? 0
  };
}

/** Owner or Admin marks one rejected item as reviewed (an audit event). */
export async function reviewOfflineConflict(
  actor: { id: string },
  eventId: string,
  correlationId: string
): Promise<{ id: string; reviewed_at: string }> {
  if (!UUID_PATTERN.test(eventId)) {
    throw new DomainError(
      "NOT_FOUND",
      "Offline sync issue was not found.",
      404
    );
  }
  return prisma.$transaction(async (transaction) => {
    const rows = await transaction.$queryRaw<
      Array<{ id: string; order_id: string; reviewed: boolean }>
    >`SELECT a.id, a.details ->> 'order_id' AS order_id,
             EXISTS (SELECT 1 FROM offline_conflict_reviews r
                      WHERE r.audit_event_id = a.id) AS reviewed
        FROM audit_events a
       WHERE a.id = ${eventId}::uuid AND a.event_type = 'OFFLINE_ACTION_REJECTED'
         AND a.details ? 'order_id'`;
    const row = rows[0];
    if (!row) {
      throw new DomainError(
        "NOT_FOUND",
        "Offline sync issue was not found.",
        404
      );
    }
    if (row.reviewed) {
      throw new DomainError(
        "ALREADY_REVIEWED",
        "This offline sync issue was already reviewed.",
        409
      );
    }
    let review;
    try {
      review = await transaction.offlineConflictReview.create({
        data: { auditEventId: row.id, reviewedBy: actor.id }
      });
    } catch (error) {
      // Two reviewers at once: the primary key lets only one win.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new DomainError(
          "ALREADY_REVIEWED",
          "This offline sync issue was already reviewed.",
          409
        );
      }
      throw error;
    }
    await createAuditEvent(transaction, {
      eventType: "OFFLINE_CONFLICT_REVIEWED",
      actorType: "USER",
      actorId: actor.id,
      details: { rejected_event_id: row.id, order_id: row.order_id },
      correlationId
    });
    return { id: row.id, reviewed_at: review.reviewedAt.toISOString() };
  });
}

/** Health counter (FR-14): rejected offline items nobody has reviewed yet. */
export async function countUnreviewedOfflineIssues(): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT count(*)::int AS total
      FROM audit_events a
      LEFT JOIN offline_conflict_reviews r ON r.audit_event_id = a.id
     WHERE a.event_type = 'OFFLINE_ACTION_REJECTED' AND a.details ? 'order_id'
       AND r.audit_event_id IS NULL`;
  return rows[0]?.total ?? 0;
}
