import {
  CustomerAddressRequestSchema,
  OrderAddressChangeRequestsSchema,
  StaffOrderSchema,
  type AddressChangeRequest,
  type CustomerAddressRequest,
  type StaffOrder
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

/** The customer reports a wrong address on their own order (FR-04). */
export async function submitAddressRequest(input: {
  requestId: string;
  orderNumber: string;
  proposedAddress: string;
}): Promise<CustomerAddressRequest> {
  return CustomerAddressRequestSchema.parse(
    await sendWithCsrf(
      "POST",
      "/api/v1/my/address-change-requests",
      JSON.stringify({
        request_id: input.requestId,
        order_number: input.orderNumber,
        proposed_address: input.proposedAddress.trim()
      }),
      true
    )
  );
}

function orderPath(orderId: string, requestId: string): string {
  return `/api/v1/orders/${encodeURIComponent(orderId)}/address-change-requests/${encodeURIComponent(requestId)}`;
}

export async function applyAddressChange(input: {
  requestId: string;
  orderId: string;
  addressRequestId: string;
  expectedVersion: number;
}): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `${orderPath(input.orderId, input.addressRequestId)}/apply`,
      JSON.stringify({
        request_id: input.requestId,
        expected_version: input.expectedVersion
      }),
      true
    )
  );
}

export async function declineAddressChange(input: {
  requestId: string;
  orderId: string;
  addressRequestId: string;
  reason: string;
}): Promise<StaffOrder> {
  return StaffOrderSchema.parse(
    await sendWithCsrf(
      "POST",
      `${orderPath(input.orderId, input.addressRequestId)}/decline`,
      JSON.stringify({
        request_id: input.requestId,
        reason: input.reason.trim()
      }),
      true
    )
  );
}

export async function fetchAddressHistory(
  orderId: string
): Promise<AddressChangeRequest[]> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/orders/${encodeURIComponent(orderId)}/address-change-requests`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return OrderAddressChangeRequestsSchema.parse(await response.json()).items;
}
