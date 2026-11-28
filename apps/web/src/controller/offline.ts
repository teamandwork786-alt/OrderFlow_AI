import { useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type { StaffOrder } from "@orderflow/shared";
import type { CurrentUser } from "../model/api-client.js";
import {
  connectivity,
  watchBrowserConnectivity
} from "../model/connectivity.js";
import { CACHE_MAX_ORDERS, offlineCache } from "../model/offline-cache.js";
import {
  applyActionLocally,
  checklistAction,
  dispatchAction,
  offlineQueue,
  type QueuedAction
} from "../model/offline-queue.js";
import {
  fetchStaffOrderOnline,
  fetchStaffOrdersOnline
} from "../model/orders-api.js";
import {
  sendBatch,
  syncQueue,
  type SendBatch,
  type SyncReport
} from "../model/offline-sync.js";

export interface OfflineSnapshot {
  online: boolean;
  queue: readonly QueuedAction[];
  syncing: boolean;
  syncedAt: string | null;
  report: SyncReport | null;
}

const CACHE_REFRESH_MS = 5 * 60 * 1000;
const PREFETCH_PARALLEL = 4;
const SIGN_OUT_NOTICE_KEY = "orderflow-signout-notice";

/**
 * One controller for the device's offline state. It watches the connection,
 * keeps the order cache fresh while online, queues checklist actions (and,
 * under the Owner override, a dispatch) while offline, and sends the queue
 * when the connection returns.
 */
class OfflineController {
  private snapshot: OfflineSnapshot = {
    online: true,
    queue: [],
    syncing: false,
    syncedAt: null,
    report: null
  };
  private readonly listeners = new Set<() => void>();
  private user: CurrentUser | null = null;
  private client: QueryClient | null = null;
  private cleanups: Array<() => void> = [];
  private refreshTimer: number | undefined;
  private send: SendBatch = sendBatch;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): OfflineSnapshot => this.snapshot;

  private update(change: Partial<OfflineSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Test seam: replaces the request that carries the queue. */
  useSender(send: SendBatch): void {
    this.send = send;
  }

  /** Starts watching for a signed-in staff user. Safe to call on every page. */
  attach(client: QueryClient, user: CurrentUser): void {
    this.client = client;
    const sameUser = this.user?.id === user.id;
    this.user = user;
    if (sameUser) return;
    this.stopWatching();
    this.update({ online: connectivity.isOnline() });
    this.cleanups.push(
      connectivity.subscribe(() => {
        const online = connectivity.isOnline();
        this.update({ online });
        if (online) void this.onReconnect();
      }),
      watchBrowserConnectivity()
    );
    connectivity.start();
    this.refreshTimer = window.setInterval(() => {
      if (connectivity.isOnline()) void this.refreshCache();
    }, CACHE_REFRESH_MS);
    void this.refreshQueue().then(async () => {
      await offlineCache().purgeIfExpired();
      if (connectivity.isOnline()) await this.onReconnect();
    });
  }

  private stopWatching(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
    if (this.refreshTimer !== undefined)
      window.clearInterval(this.refreshTimer);
    this.refreshTimer = undefined;
    connectivity.stop();
  }

  async refreshQueue(): Promise<void> {
    this.update({ queue: await offlineQueue().list() });
  }

  private async onReconnect(): Promise<void> {
    await this.sync();
    await this.refreshCache();
    await this.client?.invalidateQueries();
  }

  /** Sends the queue; a network failure keeps it for the next attempt. */
  async sync(): Promise<SyncReport | null> {
    if (!this.user || this.snapshot.syncing) return null;
    this.update({ syncing: true });
    try {
      const report = await syncQueue(offlineQueue(), this.user.id, this.send);
      if (report) {
        for (const id of report.reset_orders) {
          await offlineCache().dropOrder(id);
        }
        const hasIssues = report.rejected.length > 0;
        this.update({
          report: hasIssues
            ? {
                ...report,
                rejected: [
                  ...(this.snapshot.report?.rejected ?? []),
                  ...report.rejected
                ]
              }
            : this.snapshot.report
        });
        await this.client?.invalidateQueries();
      }
      return report;
    } catch {
      return null;
    } finally {
      await this.refreshQueue();
      this.update({ syncing: false });
    }
  }

  /**
   * Fills the cache with the orders the user can work on: the pending queue
   * first, then recently dispatched orders, up to the 200-order limit.
   */
  async refreshCache(): Promise<void> {
    const user = this.user;
    if (!user || !connectivity.isOnline()) return;
    try {
      await offlineCache().begin(user);
      const ids = await this.recentOrderIds();
      const wanted = ids;
      for (let start = 0; start < wanted.length; start += PREFETCH_PARALLEL) {
        await Promise.all(
          wanted.slice(start, start + PREFETCH_PARALLEL).map(async (id) => {
            const order = await fetchStaffOrderOnline(id);
            await offlineCache().saveOrder(order);
          })
        );
      }
      await offlineCache().markSynced();
      this.update({ syncedAt: (await offlineCache().syncedAt()) ?? null });
    } catch {
      // A failed refresh keeps the previous copy; the next timer tries again.
    }
  }

  /**
   * The ids to cache: the newest pending orders first (the pending list runs
   * oldest first, so its last pages are read first), then the most recently
   * dispatched ones, up to the 200-order limit.
   */
  private async recentOrderIds(): Promise<string[]> {
    const ids: string[] = [];
    const params = { reason: null, q: "", phone: "" } as const;
    const first = await fetchStaffOrdersOnline({
      ...params,
      view: "pending",
      page: 1
    });
    const pages = Math.max(1, Math.ceil(first.total / first.page_size));
    const wanted = Math.ceil(CACHE_MAX_ORDERS / first.page_size);
    for (let page = pages; page >= Math.max(1, pages - wanted + 1); page -= 1) {
      const result =
        page === 1
          ? first
          : await fetchStaffOrdersOnline({ ...params, view: "pending", page });
      ids.push(...[...result.items].reverse().map((row) => row.id));
    }
    for (
      let page = 1;
      ids.length < CACHE_MAX_ORDERS && page <= wanted;
      page += 1
    ) {
      const result = await fetchStaffOrdersOnline({
        ...params,
        view: "dispatched",
        page
      });
      ids.push(...result.items.map((row) => row.id));
      if (page * result.page_size >= result.total) break;
    }
    return [...new Set(ids)].slice(0, CACHE_MAX_ORDERS);
  }

  /** Queues a checklist action and shows its effect on the cached order. */
  async queueChecklist(
    order: StaffOrder,
    step: number,
    action: "complete" | "undo",
    requestId: string
  ): Promise<StaffOrder> {
    const user = this.requireUser();
    const item = {
      ...checklistAction(user.id, order, step, action),
      request_id: requestId
    };
    return this.queueAndApply(order, item, user);
  }

  async queueDispatch(
    order: StaffOrder,
    details: { tracking_number: string; courier_name?: string },
    requestId: string
  ): Promise<StaffOrder> {
    const user = this.requireUser();
    const item = {
      ...dispatchAction(user.id, order, details),
      request_id: requestId
    };
    return this.queueAndApply(order, item, user);
  }

  private async queueAndApply(
    order: StaffOrder,
    item: QueuedAction,
    user: CurrentUser
  ): Promise<StaffOrder> {
    await offlineQueue().enqueue(item);
    const updated = applyActionLocally(order, item, user.name);
    await offlineCache().saveOrder(updated);
    this.client?.setQueryData(["staff-order", order.id], updated);
    await this.refreshQueue();
    return updated;
  }

  private requireUser(): CurrentUser {
    if (!this.user) throw new Error("Sign in before queueing offline work.");
    return this.user;
  }

  dismissReport(): void {
    this.update({ report: null });
  }

  /**
   * Sign-out (FR-07): one last attempt to send the queue, then the queue and
   * the cache are wiped. Returns a notice for anything that could not be sent
   * or was refused, to show on the sign-in page.
   */
  async finishForSignOut(): Promise<string | null> {
    const lines: string[] = [];
    if (this.user && connectivity.isOnline()) await this.sync();
    for (const item of this.snapshot.report?.rejected ?? []) {
      lines.push(`${item.order_number || "An order"}: ${item.message}`);
    }
    const left = await offlineQueue().list();
    for (const item of left) {
      lines.push(`${item.order_number}: could not be sent and was discarded.`);
    }
    return lines.length > 0
      ? `Some offline actions were not applied. ${lines.join(" ")}`
      : null;
  }

  async wipe(): Promise<void> {
    this.stopWatching();
    this.user = null;
    await Promise.all([offlineQueue().clear(), offlineCache().clear()]);
    this.update({
      online: true,
      queue: [],
      syncing: false,
      syncedAt: null,
      report: null
    });
  }
}

export const offlineController = new OfflineController();

export function useOffline(): OfflineSnapshot {
  return useSyncExternalStore(
    offlineController.subscribe,
    offlineController.getSnapshot
  );
}

export function rememberSignOutNotice(notice: string | null): void {
  try {
    if (notice) sessionStorage.setItem(SIGN_OUT_NOTICE_KEY, notice);
  } catch {
    // Storage can be unavailable; the notice is a courtesy.
  }
}

export function peekSignOutNotice(): string | null {
  try {
    return sessionStorage.getItem(SIGN_OUT_NOTICE_KEY);
  } catch {
    return null;
  }
}

export function clearSignOutNotice(): void {
  try {
    sessionStorage.removeItem(SIGN_OUT_NOTICE_KEY);
  } catch {
    // Nothing to clear.
  }
}
