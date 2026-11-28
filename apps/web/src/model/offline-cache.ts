import type { StaffOrder, StaffOrderRow } from "@orderflow/shared";
import { createIdbStore, type KeyValueStore } from "./kv-store.js";

export const CACHE_DATABASE = "orderflow-offline-cache";
/** PRD FR-07: the most recent 200 visible orders, dropped after 12 hours. */
export const CACHE_MAX_ORDERS = 200;
export const CACHE_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/** What the app needs to open again while offline. No phone and no email. */
export interface CachedUser {
  id: string;
  name: string;
  roles: string[];
  permissions: string[];
  allowed_checklist_steps: number[];
  flags: {
    admin_can_perform_staff_tasks: boolean;
    allow_offline_dispatch_override: boolean;
  };
  landing_path: "/shop" | "/orders";
}

interface CacheMeta {
  user_id: string;
  synced_at: string;
  user: CachedUser;
}

interface CachedOrder {
  order: StaffOrder;
  cached_at: string;
}

const META_KEY = "meta";
const ORDER_PREFIX = "order:";

/**
 * Removes what must never sit on a device: the phone number always, the
 * address unless the user holds `order.address.read`, and the payment details
 * that offline work does not need.
 */
export function sanitizeOrder(
  order: StaffOrder,
  canReadAddress: boolean
): StaffOrder {
  return {
    ...order,
    recipient_phone: null,
    delivery_address: canReadAddress ? order.delivery_address : null,
    payment_reference: null,
    payment_events: []
  };
}

export class OfflineCache {
  constructor(private readonly store: KeyValueStore) {}

  async meta(): Promise<CacheMeta | undefined> {
    return this.store.get<CacheMeta>(META_KEY);
  }

  /** Records who the cache belongs to; a different user starts from nothing. */
  async begin(user: CachedUser): Promise<void> {
    const meta = await this.meta();
    if (meta && meta.user_id !== user.id) await this.clear();
    await this.store.set(META_KEY, {
      user_id: user.id,
      synced_at: meta && meta.user_id === user.id ? meta.synced_at : "",
      user
    } satisfies CacheMeta);
  }

  async markSynced(now: Date = new Date()): Promise<void> {
    const meta = await this.meta();
    if (!meta) return;
    await this.store.set(META_KEY, {
      ...meta,
      synced_at: now.toISOString()
    } satisfies CacheMeta);
  }

  /** The signed-in user as last confirmed online; undefined when expired. */
  async lastKnownUser(now: Date = new Date()): Promise<CachedUser | undefined> {
    if (await this.purgeIfExpired(now)) return undefined;
    return (await this.meta())?.user;
  }

  async syncedAt(): Promise<string | undefined> {
    const stamp = (await this.meta())?.synced_at;
    return stamp || undefined;
  }

  /** Stores one order and keeps only the 200 most recently created. */
  async saveOrder(order: StaffOrder, now: Date = new Date()): Promise<void> {
    const meta = await this.meta();
    if (!meta) return;
    const canReadAddress = meta.user.permissions.includes("order.address.read");
    await this.store.set(`${ORDER_PREFIX}${order.id}`, {
      order: sanitizeOrder(order, canReadAddress),
      cached_at: now.toISOString()
    } satisfies CachedOrder);
    await this.enforceLimit();
  }

  private async cachedOrders(): Promise<Array<[string, CachedOrder]>> {
    return (await this.store.entries<CachedOrder>()).filter(([key]) =>
      key.startsWith(ORDER_PREFIX)
    );
  }

  private async enforceLimit(): Promise<void> {
    const all = await this.cachedOrders();
    if (all.length <= CACHE_MAX_ORDERS) return;
    const oldestFirst = all.sort(([, left], [, right]) =>
      left.order.created_at < right.order.created_at ? -1 : 1
    );
    for (const [key] of oldestFirst.slice(0, all.length - CACHE_MAX_ORDERS)) {
      await this.store.del(key);
    }
  }

  async getOrder(
    id: string,
    now: Date = new Date()
  ): Promise<StaffOrder | undefined> {
    if (await this.purgeIfExpired(now)) return undefined;
    return (await this.store.get<CachedOrder>(`${ORDER_PREFIX}${id}`))?.order;
  }

  async dropOrder(id: string): Promise<void> {
    await this.store.del(`${ORDER_PREFIX}${id}`);
  }

  /** Cached orders, newest first, for the offline queue view. */
  async listOrders(now: Date = new Date()): Promise<StaffOrder[]> {
    if (await this.purgeIfExpired(now)) return [];
    return (await this.cachedOrders())
      .map(([, cached]) => cached.order)
      .sort((left, right) => (left.created_at < right.created_at ? 1 : -1));
  }

  /** Drops everything once the last synchronisation is over 12 hours old. */
  async purgeIfExpired(now: Date = new Date()): Promise<boolean> {
    const meta = await this.meta();
    if (!meta || !meta.synced_at) return false;
    if (now.getTime() - Date.parse(meta.synced_at) > CACHE_MAX_AGE_MS) {
      await this.clear();
      return true;
    }
    return false;
  }

  async clear(): Promise<void> {
    await this.store.clear();
  }
}

let shared: OfflineCache | undefined;
export function offlineCache(): OfflineCache {
  return (shared ??= new OfflineCache(createIdbStore(CACHE_DATABASE, "cache")));
}

/** The queue list shows the same fields the server list returns. */
export function toQueueRow(order: StaffOrder): StaffOrderRow {
  return {
    id: order.id,
    order_number: order.order_number,
    source: order.source,
    customer_name: order.customer_name,
    payment_status: order.payment_status,
    payment_method: order.payment_method,
    lifecycle_status: order.lifecycle_status,
    completed_steps: order.completed_steps,
    tracking_number: order.tracking_number,
    attention_reasons: order.attention_reasons,
    total_pkr: order.total_pkr,
    created_at: order.created_at,
    payment_verified_at: order.payment_verified_at
  };
}
