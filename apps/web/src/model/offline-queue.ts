import type { OfflineQueueItem, StaffOrder } from "@orderflow/shared";
import { createIdbStore, type KeyValueStore } from "./kv-store.js";

/** A queued action plus who queued it. Nothing here is personal data. */
export type QueuedAction = OfflineQueueItem & {
  user_id: string;
  queued_at: string;
  /** For messages to the user only; it is not sent to the server. */
  order_number: string;
};

/** The queue lives in its own IndexedDB store, never in the query cache. */
export const QUEUE_DATABASE = "orderflow-offline-queue";

let lastStamp = 0;

/**
 * Keys sort in queue order: a strictly increasing millisecond stamp, so two
 * items queued in the same millisecond, or after a clock step back, still
 * keep the order they were queued in.
 */
function nextKey(requestId: string): string {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return `${String(lastStamp).padStart(15, "0")}-${requestId}`;
}

export class OfflineQueue {
  constructor(private readonly store: KeyValueStore) {}

  /** Adds an item at the end. A request id that is already queued is kept once. */
  async enqueue(item: QueuedAction): Promise<void> {
    const existing = await this.entries();
    if (existing.some(([, queued]) => queued.request_id === item.request_id)) {
      return;
    }
    await this.store.set(nextKey(item.request_id), item);
  }

  private async entries(): Promise<Array<[string, QueuedAction]>> {
    const rows = await this.store.entries<QueuedAction>();
    return rows.sort(([left], [right]) => (left < right ? -1 : 1));
  }

  /** Items in the order they were queued (first in, first out). */
  async list(): Promise<QueuedAction[]> {
    return (await this.entries()).map(([, item]) => item);
  }

  async count(): Promise<number> {
    return (await this.store.entries()).length;
  }

  async remove(requestIds: readonly string[]): Promise<void> {
    const wanted = new Set(requestIds);
    for (const [key, item] of await this.entries()) {
      if (wanted.has(item.request_id)) await this.store.del(key);
    }
  }

  async clear(): Promise<void> {
    await this.store.clear();
  }
}

let shared: OfflineQueue | undefined;
export function offlineQueue(): OfflineQueue {
  return (shared ??= new OfflineQueue(createIdbStore(QUEUE_DATABASE, "queue")));
}

/** A queued checklist action for the order as this device last saw it. */
export function checklistAction(
  userId: string,
  order: Pick<StaffOrder, "id" | "order_number" | "checklist_epoch">,
  step: number,
  action: "complete" | "undo",
  now: Date = new Date()
): QueuedAction {
  return {
    request_id: crypto.randomUUID(),
    type: action === "complete" ? "CHECKLIST_COMPLETE" : "CHECKLIST_UNDO",
    order_id: order.id,
    checklist_epoch: order.checklist_epoch,
    payload: { step },
    client_occurred_at: now.toISOString(),
    user_id: userId,
    queued_at: now.toISOString(),
    order_number: order.order_number
  };
}

/** A queued dispatch. Only the Owner override allows one; the server decides. */
export function dispatchAction(
  userId: string,
  order: Pick<StaffOrder, "id" | "order_number" | "checklist_epoch">,
  details: { tracking_number: string; courier_name?: string },
  now: Date = new Date()
): QueuedAction {
  return {
    request_id: crypto.randomUUID(),
    type: "DISPATCH",
    order_id: order.id,
    checklist_epoch: order.checklist_epoch,
    payload: {
      tracking_number: details.tracking_number,
      ...(details.courier_name ? { courier_name: details.courier_name } : {})
    },
    client_occurred_at: now.toISOString(),
    user_id: userId,
    queued_at: now.toISOString(),
    order_number: order.order_number
  };
}

/**
 * Applies a queued action to the cached copy of the order so the device shows
 * what the user just did. The server re-checks everything at sync time.
 */
export function applyActionLocally(
  order: StaffOrder,
  action: QueuedAction,
  userName: string,
  now: Date = new Date()
): StaffOrder {
  if (action.type === "DISPATCH") return order;
  const step = action.payload.step;
  const complete = action.type === "CHECKLIST_COMPLETE";
  const checklist = order.checklist.map((entry) =>
    entry.step_number === step
      ? {
          ...entry,
          is_completed: complete,
          completed_at: complete ? now.toISOString() : null,
          completed_by_name: complete ? userName : null
        }
      : entry
  );
  const completed = checklist.filter((entry) => entry.is_completed).length;
  let lifecycle = order.lifecycle_status;
  if (step === 1 && complete && lifecycle === "PAID") lifecycle = "PREPARING";
  if (step === 1 && !complete && lifecycle === "PREPARING") lifecycle = "PAID";
  return {
    ...order,
    checklist,
    completed_steps: completed,
    lifecycle_status: lifecycle
  };
}
