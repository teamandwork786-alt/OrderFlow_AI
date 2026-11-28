import {
  EmailOutboxListSchema,
  TrackingStatusSchema,
  type EmailOutboxItem,
  type TrackingStatus
} from "@orderflow/shared";
import { apiBaseUrl, createApiError } from "./api-client.js";

export async function fetchEmailOutbox(page: number): Promise<{
  items: EmailOutboxItem[];
  total: number;
  page: number;
  page_size: number;
}> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/admin/email-outbox?page=${page}&page_size=20`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return EmailOutboxListSchema.parse(await response.json());
}

/** Public status link. Returns null when the link is not valid. */
export async function fetchTrackingStatus(
  orderNumber: string,
  token: string
): Promise<TrackingStatus | null> {
  const query = new URLSearchParams({ token });
  const response = await fetch(
    `${apiBaseUrl}/api/v1/storefront/orders/${encodeURIComponent(orderNumber)}?${query.toString()}`,
    { referrerPolicy: "no-referrer" }
  );
  if (response.status === 404) return null;
  if (!response.ok) throw await createApiError(response);
  return TrackingStatusSchema.parse(await response.json());
}
