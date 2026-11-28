import {
  StaffOrderSchema,
  type DeliverBody,
  type DispatchBody,
  type StaffOrder
} from "@orderflow/shared";
import { sendWithCsrf } from "./api-client.js";

export async function dispatchOrder(
  orderId: string,
  body: DispatchBody
): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(orderId)}/dispatch`,
      JSON.stringify(body),
      true
    )
  );
}

export async function deliverOrder(
  orderId: string,
  body: DeliverBody
): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `/api/v1/orders/${encodeURIComponent(orderId)}/deliver`,
      JSON.stringify(body),
      true
    )
  );
}
