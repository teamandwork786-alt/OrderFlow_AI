import { StaffOrderSchema, type StaffOrder } from "@orderflow/shared";
import { sendWithCsrf } from "./api-client.js";

/** Cancel an order before dispatch (FR-09). The reason is required. */
export async function cancelOrder(input: {
  requestId: string;
  orderId: string;
  expectedVersion: number;
  reason: string;
}): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(input.orderId)}/cancel`,
      JSON.stringify({
        request_id: input.requestId,
        expected_version: input.expectedVersion,
        reason: input.reason.trim()
      }),
      true
    )
  );
}
