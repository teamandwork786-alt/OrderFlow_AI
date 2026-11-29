import {
  ManualOrderCreatedSchema,
  ORDER_STAGES,
  StageCountsSchema,
  orderStage,
  type OrderStage,
  type StageCounts,
  StaffOrderListSchema,
  StaffOrderSchema,
  type ManualOrderCreated,
  type AttentionReason,
  type QueueView,
  type StaffOrder,
  type StaffOrderRow
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";
import { isNetworkError } from "./network.js";
import { offlineCache, toQueueRow } from "./offline-cache.js";

export interface QueueParams {
  view: QueueView;
  reason: AttentionReason | null;
  q: string;
  phone: string;
  page: number;
}

export interface QueuePage {
  items: StaffOrderRow[];
  total: number;
  page: number;
  page_size: number;
}

export const QUEUE_PAGE_SIZE = 25;

export async function fetchStaffOrdersOnline(
  params: QueueParams
): Promise<QueuePage> {
  const query = new URLSearchParams({
    view: params.view,
    page: String(params.page),
    page_size: String(QUEUE_PAGE_SIZE)
  });
  if (params.reason) query.set("reason", params.reason);
  if (params.q) query.set("q", params.q);
  // A typed phone number goes in the query string only because the API asks
  // for it there; the server never logs it.
  if (params.phone) query.set("phone", params.phone);
  const response = await fetch(`${apiBaseUrl}/api/v1/orders?${query}`, {
    credentials: "include"
  });
  if (!response.ok) throw await createApiError(response);
  return StaffOrderListSchema.parse(await response.json());
}

export async function fetchStaffOrderOnline(id: string): Promise<StaffOrder> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/orders/${encodeURIComponent(id)}`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return StaffOrderSchema.parse(await response.json());
}

export interface ManualOrderSubmission {
  request_id: string;
  expected_total: string;
  recipient_name: string;
  phone: string;
  email?: string;
  delivery_address: string;
  note?: string;
  external_reference?: string;
  items: Array<{ product_id: string; quantity: number }>;
}

export async function submitManualOrder(
  body: ManualOrderSubmission
): Promise<ManualOrderCreated> {
  return ManualOrderCreatedSchema.parse(
    await sendWithCsrf("POST", "/api/v1/orders", JSON.stringify(body), true)
  );
}

const OFFLINE_VIEWS: Partial<
  Record<QueueView, (order: StaffOrder) => boolean>
> = {
  pending: (order) =>
    order.lifecycle_status === "PAID" || order.lifecycle_status === "PREPARING",
  to_pick: (order) => stageOf(order) === "to_pick",
  picked: (order) => stageOf(order) === "picked",
  inspected: (order) => stageOf(order) === "inspected",
  dispatched: (order) => order.lifecycle_status === "DISPATCHED",
  completed: (order) => order.lifecycle_status === "DELIVERED"
};

function stageOf(order: StaffOrder): OrderStage | null {
  return orderStage(order.lifecycle_status, order.completed_steps);
}

/** Stage counts from the device's own copy (offline only). */
async function stageCountsFromCache(): Promise<StageCounts> {
  const counts = Object.fromEntries(
    ORDER_STAGES.map((stage) => [stage, 0])
  ) as StageCounts;
  for (const order of await offlineCache().listOrders()) {
    const stage = stageOf(order);
    if (stage) counts[stage] += 1;
  }
  return counts;
}

/** Orders in each work stage; with no connection, from the cached copy. */
export async function fetchStageCounts(): Promise<StageCounts> {
  try {
    const response = await fetch(`${apiBaseUrl}/api/v1/orders/stage-counts`, {
      credentials: "include"
    });
    if (!response.ok) throw await createApiError(response);
    return StageCountsSchema.parse(await response.json());
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    return stageCountsFromCache();
  }
}

/** The queue from the device's own copy: the views that offline work needs. */
async function queueFromCache(params: QueueParams): Promise<QueuePage> {
  if (params.phone) {
    throw Object.assign(new Error("Phone search is not available offline."), {
      code: "OFFLINE"
    });
  }
  const text = params.q.trim().toLowerCase();
  const inView = OFFLINE_VIEWS[params.view];
  const matches = (await offlineCache().listOrders()).filter((order) => {
    if (params.reason) return order.attention_reasons.includes(params.reason);
    if (!inView?.(order)) return false;
    return (
      !text ||
      order.order_number.toLowerCase().startsWith(text) ||
      order.customer_name.toLowerCase().includes(text)
    );
  });
  const key = (order: StaffOrder): string =>
    params.view === "dispatched"
      ? (order.dispatched_at ?? "")
      : params.view === "completed"
        ? (order.delivered_at ?? "")
        : (order.payment_verified_at ?? "");
  const oldestFirst = ["pending", "to_pick", "picked", "inspected"];
  matches.sort((left, right) =>
    oldestFirst.includes(params.view)
      ? key(left) < key(right)
        ? -1
        : 1
      : key(left) < key(right)
        ? 1
        : -1
  );
  const start = (params.page - 1) * QUEUE_PAGE_SIZE;
  return {
    items: matches.slice(start, start + QUEUE_PAGE_SIZE).map(toQueueRow),
    total: matches.length,
    page: params.page,
    page_size: QUEUE_PAGE_SIZE
  };
}

/** Online first; with no connection, the cached copy (FR-07). */
export async function fetchStaffOrders(
  params: QueueParams
): Promise<QueuePage> {
  try {
    return await fetchStaffOrdersOnline(params);
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    return queueFromCache(params);
  }
}

/** Online first (and remembered for offline); with no connection, the copy. */
export async function fetchStaffOrder(id: string): Promise<StaffOrder> {
  try {
    const order = await fetchStaffOrderOnline(id);
    await offlineCache()
      .saveOrder(order)
      .catch(() => undefined);
    return order;
  } catch (error) {
    if (!isNetworkError(error)) throw error;
    const cached = await offlineCache().getOrder(id);
    if (cached) return cached;
    throw error;
  }
}
