import {
  StockRequestListSchema,
  StockRequestSchema,
  type StockRequest,
  type StockRequestList
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

/** Fixed customer wording (PRD FR-15). */
export const HELD_TEXT = "Checking availability, temporarily unavailable";
export const OUT_OF_STOCK_TEXT = "Out of stock";

export function availabilityText(product: {
  availability: string;
  is_held: boolean;
}): string | null {
  if (product.availability !== "AVAILABLE") return OUT_OF_STOCK_TEXT;
  return product.is_held ? HELD_TEXT : null;
}

export async function reportOutOfStock(input: {
  requestId: string;
  productId: string;
  orderId?: string | undefined;
  reason?: string | undefined;
}): Promise<StockRequest> {
  const body: Record<string, string> = { request_id: input.requestId };
  if (input.orderId) body.order_id = input.orderId;
  if (input.reason?.trim()) body.reason = input.reason.trim();
  return StockRequestSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/products/${encodeURIComponent(input.productId)}/out-of-stock-requests`,
      JSON.stringify(body),
      true
    )
  );
}

export async function fetchStockRequests(
  view: "pending" | "reviewed",
  page: number
): Promise<StockRequestList> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/admin/out-of-stock-requests?view=${view}&page=${page}&page_size=20`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return StockRequestListSchema.parse(await response.json());
}

export async function approveStockRequest(id: string): Promise<StockRequest> {
  return StockRequestSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/admin/out-of-stock-requests/${encodeURIComponent(id)}/approve`,
      "{}",
      true
    )
  );
}

export async function declineStockRequest(
  id: string,
  note: string
): Promise<StockRequest> {
  return StockRequestSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/admin/out-of-stock-requests/${encodeURIComponent(id)}/decline`,
      JSON.stringify({ note }),
      true
    )
  );
}
