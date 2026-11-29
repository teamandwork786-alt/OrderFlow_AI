import {
  OfflineSyncResponseSchema,
  type OfflineQueueItem,
  type OfflineSyncResult
} from "@orderflow/shared";
import { sendWithCsrf } from "./api-client.js";
import type { OfflineQueue, QueuedAction } from "./offline-queue.js";

export const OFFLINE_ALERT =
  "Offline — No dispatch available at the moment. Hold parcel until internet is restored.";
export const OFFLINE_OVERRIDE_BANNER =
  "Offline dispatch override is ON. Queued dispatches are applied when the connection returns.";

export interface RejectedItem {
  request_id: string;
  order_id: string;
  order_number: string;
  type: OfflineQueueItem["type"];
  code: string;
  message: string;
}

/** What one synchronisation did. Shown to the user until they dismiss it. */
export interface SyncReport {
  applied: number;
  already_applied: number;
  rejected: RejectedItem[];
  /** Order ids whose cached copy is stale and must be reloaded. */
  touched_orders: string[];
  reset_orders: string[];
}

const MAX_BATCH = 100;

/** Plain words for the codes the server can return for a queued item. */
export const REJECT_TEXT: Record<string, string> = {
  CHECKLIST_RESET:
    "The checklist was reset after you queued this. The order has been reloaded.",
  STEP_NOT_PERMITTED: "Your profile cannot do this step.",
  STEP_OUT_OF_ORDER: "An earlier step was not done.",
  STEP_ALREADY_DONE: "That step was already done.",
  STEP_NOT_LATEST: "Only the latest step can be undone.",
  INVALID_LIFECYCLE: "The order can no longer be changed (cancelled or sent).",
  ALREADY_DISPATCHED: "The order was already dispatched elsewhere.",
  CHECKLIST_INCOMPLETE: "All five steps were not done.",
  OFFLINE_DISPATCH_NOT_AUTHORIZED:
    "Offline dispatch is not allowed: the Owner override is off or your role cannot do it.",
  NOT_FOUND: "The order could not be found.",
  IDEMPOTENCY_CONFLICT: "This action was already sent with different details.",
  ADDRESS_REQUEST_PENDING:
    "On hold: the customer asked to change the address. An Owner or Admin must decide it first.",
  INVALID_TRACKING: "The tracking number was not valid."
};

export function rejectText(code: string, fallback: string): string {
  return REJECT_TEXT[code] ?? fallback;
}

export type SendBatch = (
  items: OfflineQueueItem[]
) => Promise<OfflineSyncResult[]>;

/** The real request. Throws on a network failure or a non-200 answer. */
export const sendBatch: SendBatch = async (items) => {
  const payload = await sendWithCsrf(
    "POST",
    "/api/v1/offline-sync",
    JSON.stringify({ items }),
    true
  );
  return OfflineSyncResponseSchema.parse(payload).results;
};

function toWire(action: QueuedAction): OfflineQueueItem {
  // Only these fields go to the server; the rest is for this device.
  return {
    request_id: action.request_id,
    type: action.type,
    order_id: action.order_id,
    checklist_epoch: action.checklist_epoch,
    payload: action.payload,
    client_occurred_at: action.client_occurred_at
  } as OfflineQueueItem;
}

/**
 * Sends the queue in order and removes each item by its result: applied,
 * already applied and rejected items are all final. A network failure or a
 * server error leaves the queue untouched so the next attempt resends it
 * (a repeat of an applied request id is `ALREADY_APPLIED`). Items queued by a
 * different user are never sent under this user's session.
 */
export async function syncQueue(
  queue: OfflineQueue,
  userId: string,
  send: SendBatch
): Promise<SyncReport | null> {
  const all = await queue.list();
  if (all.length === 0) return null;
  const report: SyncReport = {
    applied: 0,
    already_applied: 0,
    rejected: [],
    touched_orders: [],
    reset_orders: []
  };
  const foreign = all.filter((action) => action.user_id !== userId);
  for (const action of foreign) {
    report.rejected.push({
      request_id: action.request_id,
      order_id: action.order_id,
      order_number: action.order_number,
      type: action.type,
      code: "DIFFERENT_USER",
      message: "This action was queued by another account and was discarded."
    });
  }
  await queue.remove(foreign.map((action) => action.request_id));

  const mine = all.filter((action) => action.user_id === userId);
  const touched = new Set<string>();
  for (let start = 0; start < mine.length; start += MAX_BATCH) {
    const batch = mine.slice(start, start + MAX_BATCH);
    let results: OfflineSyncResult[];
    try {
      results = await send(batch.map(toWire));
    } catch (error) {
      const status = (error as { status?: number }).status;
      // A 4xx other than 401 means the server will never take these items.
      if (
        status !== undefined &&
        status >= 400 &&
        status < 500 &&
        status !== 401
      ) {
        for (const action of batch) {
          report.rejected.push({
            request_id: action.request_id,
            order_id: action.order_id,
            order_number: action.order_number,
            type: action.type,
            code: status === 403 ? "FORBIDDEN" : "INVALID_ITEM",
            message: "The server refused this queued action."
          });
        }
        await queue.remove(batch.map((action) => action.request_id));
        continue;
      }
      throw error;
    }
    const byRequest = new Map(
      batch.map((action) => [action.request_id, action])
    );
    for (const result of results) {
      const action = byRequest.get(result.request_id);
      touched.add(result.order_id);
      if (result.status === "APPLIED") report.applied += 1;
      else if (result.status === "ALREADY_APPLIED") report.already_applied += 1;
      else {
        const code = result.code ?? "REJECTED";
        if (code === "CHECKLIST_RESET")
          report.reset_orders.push(result.order_id);
        report.rejected.push({
          request_id: result.request_id,
          order_id: result.order_id,
          order_number: action?.order_number ?? "",
          type: result.type,
          code,
          message: rejectText(
            code,
            result.message ?? "The action was not applied."
          )
        });
      }
    }
    await queue.remove(results.map((result) => result.request_id));
  }
  report.touched_orders = [...touched];
  return report;
}
