import {
  ManualOrderCreatedSchema,
  StaffOrderListSchema,
  StaffOrderSchema,
  type ManualOrderCreated,
  type AttentionReason,
  type QueueView,
  type StaffOrder,
  type StaffOrderRow
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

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

export async function fetchStaffOrders(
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

export async function fetchStaffOrder(id: string): Promise<StaffOrder> {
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
