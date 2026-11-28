import {
  StaffOrderSchema,
  type ConfirmPaymentBody,
  type StaffOrder
} from "@orderflow/shared";
import { z } from "zod";
import { sendWithCsrf } from "./api-client.js";

const OutcomeSchema = z.object({
  status: z.enum(["APPLIED", "REJECTED"]),
  reason: z.string().nullable()
});

export async function confirmPayment(
  orderId: string,
  body: ConfirmPaymentBody
): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(orderId)}/confirm-payment`,
      JSON.stringify(body),
      true
    )
  );
}

export async function markEventReviewed(eventId: string): Promise<void> {
  await sendWithCsrf(
    "POST",
    `/api/v1/admin/payment-events/${encodeURIComponent(eventId)}/review`,
    JSON.stringify({}),
    true
  );
}

/** The demo gateway's "pay" action (exists only with PAYMENT_ADAPTER=mock). */
export async function payWithDemoGateway(orderNumber: string) {
  return OutcomeSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/mock-gateway/orders/${encodeURIComponent(orderNumber)}/pay`,
      JSON.stringify({}),
      true
    )
  );
}
