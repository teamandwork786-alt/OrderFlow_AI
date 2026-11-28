import { describe, expect, it, vi } from "vitest";
import type { OfflineSyncResult, StaffOrder } from "@orderflow/shared";
import {
  ConnectivityMonitor,
  FAILURES_BEFORE_OFFLINE,
  PING_INTERVAL_MS,
  PING_TIMEOUT_MS
} from "../../src/model/connectivity.js";
import { createMemoryStore } from "../../src/model/kv-store.js";
import {
  CACHE_MAX_AGE_MS,
  CACHE_MAX_ORDERS,
  OfflineCache,
  sanitizeOrder,
  type CachedUser
} from "../../src/model/offline-cache.js";
import {
  OfflineQueue,
  applyActionLocally,
  checklistAction,
  dispatchAction
} from "../../src/model/offline-queue.js";
import {
  OFFLINE_ALERT,
  OFFLINE_OVERRIDE_BANNER,
  syncQueue,
  type SendBatch
} from "../../src/model/offline-sync.js";

const USER = "11111111-1111-4111-8111-111111111111";

function order(overrides: Partial<StaffOrder> = {}): StaffOrder {
  const id = overrides.id ?? crypto.randomUUID();
  return {
    id,
    order_number: "OF-000001",
    source: "MANUAL",
    customer_name: "Test Customer",
    payment_status: "PAID",
    payment_method: "CASH",
    lifecycle_status: "PAID",
    completed_steps: 0,
    tracking_number: null,
    attention_reasons: [],
    total_pkr: "500.00",
    created_at: "2026-11-01T10:00:00.000Z",
    payment_verified_at: "2026-11-01T10:05:00.000Z",
    checklist_epoch: 0,
    exception_notes: [],
    payment_reference: "REF-SECRET",
    payment_events: [],
    external_reference: null,
    order_version: 2,
    recipient_phone: "+923001234567",
    delivery_address: "House 1, Street 2, Lahore",
    note: null,
    subtotal_pkr: "500.00",
    delivery_charge_pkr: "0.00",
    dispatched_at: null,
    delivered_at: null,
    items: [],
    checklist: [1, 2, 3, 4, 5].map((step_number) => ({
      step_number,
      is_completed: false,
      completed_at: null,
      completed_by_name: null
    })),
    ...overrides
  } as StaffOrder;
}

function user(permissions: string[] = []): CachedUser {
  return {
    id: USER,
    name: "Test Staff",
    roles: ["staff_full"],
    permissions,
    allowed_checklist_steps: [1, 2, 3, 4, 5],
    flags: {
      admin_can_perform_staff_tasks: false,
      allow_offline_dispatch_override: false
    },
    landing_path: "/orders"
  };
}

describe("2C-W01 offline queue", () => {
  it("keeps first-in first-out order, even for items queued in the same millisecond", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    const target = order();
    const items = [1, 2, 3, 4].map((step) =>
      checklistAction(USER, target, step, "complete")
    );
    for (const item of items) await queue.enqueue(item);
    expect((await queue.list()).map((item) => item.request_id)).toEqual(
      items.map((item) => item.request_id)
    );
    expect(await queue.count()).toBe(4);
  });

  it("queues a request id once, removes by request id and clears", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    const target = order();
    const first = checklistAction(USER, target, 1, "complete");
    await queue.enqueue(first);
    await queue.enqueue(first);
    expect(await queue.count()).toBe(1);
    const second = dispatchAction(USER, target, {
      tracking_number: "TRK-123456"
    });
    await queue.enqueue(second);
    await queue.remove([first.request_id]);
    expect((await queue.list()).map((item) => item.type)).toEqual(["DISPATCH"]);
    await queue.clear();
    expect(await queue.count()).toBe(0);
  });

  it("holds only the allowed item types and no phone, address or email", async () => {
    const target = order();
    const item = dispatchAction(USER, target, {
      tracking_number: "TRK-123456",
      courier_name: "TCS"
    });
    expect(["CHECKLIST_COMPLETE", "CHECKLIST_UNDO", "DISPATCH"]).toContain(
      item.type
    );
    const text = JSON.stringify(item);
    expect(text).not.toMatch(/923001234567|House 1|@/);
    expect(item.checklist_epoch).toBe(target.checklist_epoch);
    expect(item.payload).toEqual({
      tracking_number: "TRK-123456",
      courier_name: "TCS"
    });
  });
});

describe("2C-W02 local application of a queued checklist action", () => {
  it("completing step 1 moves a paid order to preparing and step 5 shows five of five", () => {
    let current = order();
    const now = new Date("2026-11-02T08:00:00Z");
    for (const step of [1, 2, 3, 4, 5]) {
      current = applyActionLocally(
        current,
        checklistAction(USER, current, step, "complete", now),
        "Test Staff",
        now
      );
      expect(current.completed_steps).toBe(step);
      expect(current.lifecycle_status).toBe("PREPARING");
    }
    expect(current.checklist.every((entry) => entry.is_completed)).toBe(true);
    expect(current.checklist[4]?.completed_by_name).toBe("Test Staff");
  });

  it("undoing step 1 returns the order to paid, and a queued dispatch changes nothing locally", () => {
    const now = new Date("2026-11-02T08:00:00Z");
    const done = applyActionLocally(
      order(),
      checklistAction(USER, order(), 1, "complete", now),
      "Test Staff",
      now
    );
    const undone = applyActionLocally(
      done,
      checklistAction(USER, done, 1, "undo", now),
      "Test Staff",
      now
    );
    expect(undone.lifecycle_status).toBe("PAID");
    expect(undone.completed_steps).toBe(0);
    const same = applyActionLocally(
      undone,
      dispatchAction(USER, undone, { tracking_number: "TRK-123456" }),
      "Test Staff"
    );
    expect(same).toEqual(undone);
  });
});

describe("2C-W03 offline cache", () => {
  it("never stores a phone number, and stores the address only with order.address.read", async () => {
    const plain = new OfflineCache(createMemoryStore());
    await plain.begin(user([]));
    const target = order();
    await plain.saveOrder(target);
    const stored = await plain.getOrder(target.id);
    expect(stored?.recipient_phone).toBeNull();
    expect(stored?.delivery_address).toBeNull();
    expect(stored?.payment_reference).toBeNull();

    const withAddress = new OfflineCache(createMemoryStore());
    await withAddress.begin(user(["order.address.read"]));
    await withAddress.saveOrder(target);
    const kept = await withAddress.getOrder(target.id);
    expect(kept?.recipient_phone).toBeNull();
    expect(kept?.delivery_address).toBe("House 1, Street 2, Lahore");
    expect(sanitizeOrder(target, false).delivery_address).toBeNull();
  });

  it("keeps only the 200 most recently created orders", async () => {
    const cache = new OfflineCache(createMemoryStore());
    await cache.begin(user());
    for (let index = 0; index < CACHE_MAX_ORDERS + 5; index += 1) {
      const created = new Date(Date.UTC(2026, 10, 1, 0, index)).toISOString();
      await cache.saveOrder(order({ created_at: created }));
    }
    const kept = await cache.listOrders();
    expect(kept).toHaveLength(CACHE_MAX_ORDERS);
    expect(kept[0]?.created_at).toBe(
      new Date(Date.UTC(2026, 10, 1, 0, CACHE_MAX_ORDERS + 4)).toISOString()
    );
    expect(kept.at(-1)?.created_at).toBe(
      new Date(Date.UTC(2026, 10, 1, 0, 5)).toISOString()
    );
  });

  it("is dropped after 12 hours and when a different user signs in", async () => {
    const cache = new OfflineCache(createMemoryStore());
    await cache.begin(user());
    const target = order();
    await cache.saveOrder(target);
    const synced = new Date("2026-11-02T00:00:00Z");
    await cache.markSynced(synced);
    expect(await cache.syncedAt()).toBe(synced.toISOString());
    const justInside = new Date(synced.getTime() + CACHE_MAX_AGE_MS - 1000);
    expect(await cache.getOrder(target.id, justInside)).toBeDefined();
    const outside = new Date(synced.getTime() + CACHE_MAX_AGE_MS + 1000);
    expect(await cache.getOrder(target.id, outside)).toBeUndefined();
    expect(await cache.meta()).toBeUndefined();

    await cache.begin(user());
    await cache.saveOrder(target);
    await cache.begin({
      ...user(),
      id: "22222222-2222-4222-8222-222222222222"
    });
    expect(await cache.getOrder(target.id)).toBeUndefined();
  });

  it("clear() removes the orders and the remembered user (sign-out)", async () => {
    const cache = new OfflineCache(createMemoryStore());
    await cache.begin(user());
    await cache.saveOrder(order());
    await cache.clear();
    expect(await cache.listOrders()).toEqual([]);
    expect(await cache.lastKnownUser()).toBeUndefined();
  });
});

describe("2C-W04 connectivity monitor", () => {
  function monitor(options: {
    ping: () => Promise<boolean>;
    onLine?: () => boolean;
  }) {
    const timers: Array<() => void> = [];
    const result = new ConnectivityMonitor({
      ping: options.ping,
      navigatorOnline: options.onLine ?? (() => true),
      setInterval: (callback, ms) => {
        expect(ms).toBe(PING_INTERVAL_MS);
        timers.push(callback);
        return timers.length;
      },
      clearInterval: vi.fn()
    });
    return { result, timers };
  }

  it("uses the PRD numbers", () => {
    expect(PING_INTERVAL_MS).toBe(15_000);
    expect(PING_TIMEOUT_MS).toBe(3_000);
    expect(FAILURES_BEFORE_OFFLINE).toBe(2);
  });

  it("goes offline only after two consecutive failed pings, and one success resets the count", async () => {
    let reachable = true;
    const { result } = monitor({ ping: () => Promise.resolve(reachable) });
    await result.check();
    expect(result.isOnline()).toBe(true);
    reachable = false;
    await result.check();
    expect(result.isOnline()).toBe(true);
    reachable = true;
    await result.check();
    reachable = false;
    await result.check();
    expect(result.isOnline()).toBe(true);
    await result.check();
    expect(result.isOnline()).toBe(false);
    reachable = true;
    await result.check();
    expect(result.isOnline()).toBe(true);
  });

  it("treats a thrown ping (timeout, no route) as a failure", async () => {
    const { result } = monitor({
      ping: () => Promise.reject(new TypeError("fetch failed"))
    });
    await result.check();
    await result.check();
    expect(result.isOnline()).toBe(false);
  });

  it("goes offline at once when the browser reports offline, with no ping", async () => {
    const ping = vi.fn(() => Promise.resolve(true));
    const { result } = monitor({ ping, onLine: () => false });
    await result.check();
    expect(result.isOnline()).toBe(false);
    expect(ping).not.toHaveBeenCalled();
  });

  it("notifies subscribers on a change only, and start() pings on the timer", async () => {
    let reachable = false;
    const { result, timers } = monitor({
      ping: () => Promise.resolve(reachable)
    });
    const listener = vi.fn();
    result.subscribe(listener);
    result.start();
    result.start();
    expect(timers).toHaveLength(1);
    await result.check();
    await result.check();
    expect(listener).toHaveBeenCalledTimes(1);
    reachable = true;
    timers[0]?.();
    await vi.waitFor(() => expect(result.isOnline()).toBe(true));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("2C-W05 sync", () => {
  const result = (
    action: {
      request_id: string;
      order_id: string;
      type: OfflineSyncResult["type"];
    },
    status: OfflineSyncResult["status"],
    code: string | null = null
  ): OfflineSyncResult => ({
    request_id: action.request_id,
    order_id: action.order_id,
    type: action.type,
    status,
    code,
    message: code ? "server text" : null
  });

  it("sends in queue order without the client-only fields and removes every answered item", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    const target = order();
    const items = [
      checklistAction(USER, target, 1, "complete"),
      checklistAction(USER, target, 2, "complete"),
      checklistAction(USER, target, 3, "complete")
    ];
    for (const item of items) await queue.enqueue(item);
    const sent: string[][] = [];
    const send: SendBatch = (batch) => {
      sent.push(batch.map((item) => item.request_id));
      for (const item of batch) {
        expect(Object.keys(item).sort()).toEqual([
          "checklist_epoch",
          "client_occurred_at",
          "order_id",
          "payload",
          "request_id",
          "type"
        ]);
      }
      return Promise.resolve([
        result(batch[0] as never, "APPLIED"),
        result(batch[1] as never, "ALREADY_APPLIED"),
        result(batch[2] as never, "REJECTED", "STEP_NOT_PERMITTED")
      ]);
    };
    const report = await syncQueue(queue, USER, send);
    expect(sent).toEqual([items.map((item) => item.request_id)]);
    expect(report?.applied).toBe(1);
    expect(report?.already_applied).toBe(1);
    expect(report?.rejected).toHaveLength(1);
    expect(report?.rejected[0]).toMatchObject({
      code: "STEP_NOT_PERMITTED",
      order_number: "OF-000001",
      message: "Your profile cannot do this step."
    });
    expect(await queue.count()).toBe(0);
  });

  it("reports a reset checklist so the cached order is reloaded", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    const target = order();
    const item = checklistAction(USER, target, 1, "complete");
    await queue.enqueue(item);
    const report = await syncQueue(queue, USER, (batch) =>
      Promise.resolve([
        result(batch[0] as never, "REJECTED", "CHECKLIST_RESET")
      ])
    );
    expect(report?.reset_orders).toEqual([target.id]);
    expect(report?.touched_orders).toEqual([target.id]);
  });

  it("keeps the whole queue when the network or the server fails, so a retry resends it", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    const item = checklistAction(USER, order(), 1, "complete");
    await queue.enqueue(item);
    await expect(
      syncQueue(queue, USER, () =>
        Promise.reject(new TypeError("Failed to fetch"))
      )
    ).rejects.toThrow();
    await expect(
      syncQueue(queue, USER, () =>
        Promise.reject(Object.assign(new Error("x"), { status: 500 }))
      )
    ).rejects.toThrow();
    await expect(
      syncQueue(queue, USER, () =>
        Promise.reject(Object.assign(new Error("x"), { status: 401 }))
      )
    ).rejects.toThrow();
    expect(await queue.count()).toBe(1);
  });

  it("reports and discards items the server refuses outright (403, 400)", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    await queue.enqueue(checklistAction(USER, order(), 1, "complete"));
    const report = await syncQueue(queue, USER, () =>
      Promise.reject(Object.assign(new Error("no"), { status: 403 }))
    );
    expect(report?.rejected[0]?.code).toBe("FORBIDDEN");
    expect(await queue.count()).toBe(0);
  });

  it("never sends another user's queued items under this session", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    const other = "33333333-3333-4333-8333-333333333333";
    await queue.enqueue(checklistAction(other, order(), 1, "complete"));
    const send = vi.fn<SendBatch>();
    const report = await syncQueue(queue, USER, send);
    expect(send).not.toHaveBeenCalled();
    expect(report?.rejected[0]?.code).toBe("DIFFERENT_USER");
    expect(await queue.count()).toBe(0);
  });

  it("returns nothing for an empty queue and uses the exact PRD wording", async () => {
    const queue = new OfflineQueue(createMemoryStore());
    expect(await syncQueue(queue, USER, vi.fn())).toBeNull();
    expect(OFFLINE_ALERT).toBe(
      "Offline — No dispatch available at the moment. Hold parcel until internet is restored."
    );
    expect(OFFLINE_OVERRIDE_BANNER).toBe(
      "Offline dispatch override is ON. Queued dispatches are applied when the connection returns."
    );
  });
});
