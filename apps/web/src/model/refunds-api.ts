import {
  RefundApplicationSchema,
  RefundListSchema,
  type RefundApplication,
  type RefundList
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

export type RefundView = "open" | "decided" | "all";

export const REFUND_PAGE_SIZE = 20;

export async function fetchRefunds(input: {
  view: RefundView;
  page: number;
  orderId?: string | undefined;
}): Promise<RefundList> {
  const query = new URLSearchParams({
    view: input.view,
    page: String(input.page),
    page_size: String(REFUND_PAGE_SIZE)
  });
  if (input.orderId) query.set("order_id", input.orderId);
  const response = await fetch(
    `${apiBaseUrl}/api/v1/refund-applications?${query.toString()}`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return RefundListSchema.parse(await response.json());
}

export async function submitRefund(input: {
  requestId: string;
  orderId: string;
  reason: string;
  note: string;
  lines: Array<{ order_item_id: string; quantity: number }>;
}): Promise<RefundApplication> {
  const body: Record<string, unknown> = {
    request_id: input.requestId,
    reason: input.reason.trim(),
    lines: input.lines
  };
  if (input.note.trim()) body.note = input.note.trim();
  return RefundApplicationSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(input.orderId)}/refund-applications`,
      JSON.stringify(body),
      true
    )
  );
}

export async function reviewRefund(input: {
  requestId: string;
  id: string;
  decision: "UNDER_REVIEW" | "APPROVED_MANUALLY" | "DECLINED" | "CLOSED";
  note?: string | undefined;
  approvedAmount?: string | undefined;
  deliveryCharge?: string | undefined;
}): Promise<RefundApplication> {
  const body: Record<string, string> = {
    request_id: input.requestId,
    decision: input.decision
  };
  if (input.note?.trim()) body.note = input.note.trim();
  if (input.approvedAmount?.trim()) {
    body.approved_amount_pkr = input.approvedAmount.trim();
  }
  if (input.deliveryCharge?.trim()) {
    body.delivery_charge_pkr = input.deliveryCharge.trim();
  }
  return RefundApplicationSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/refund-applications/${encodeURIComponent(input.id)}/review`,
      JSON.stringify(body),
      true
    )
  );
}

export async function recordPaidOutside(input: {
  requestId: string;
  id: string;
  amount: string;
  reference: string;
}): Promise<RefundApplication> {
  return RefundApplicationSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/refund-applications/${encodeURIComponent(input.id)}/paid-outside`,
      JSON.stringify({
        request_id: input.requestId,
        amount_pkr: input.amount.trim(),
        reference: input.reference.trim()
      }),
      true
    )
  );
}
