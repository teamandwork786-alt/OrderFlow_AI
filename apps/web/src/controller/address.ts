import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { StaffOrder } from "@orderflow/shared";
import {
  applyAddressChange,
  declineAddressChange,
  fetchAddressHistory,
  submitAddressRequest
} from "../model/address-api.js";

/** Codes that mean the order moved on: reload it and use a fresh request id. */
const STALE_CODES = new Set([
  "ORDER_VERSION_CONFLICT",
  "NO_OPEN_ADDRESS_REQUEST",
  "INVALID_LIFECYCLE"
]);

/**
 * One `request_id` per attempt, so a double click or a retry sends the same
 * id and the server files the request once. The id is replaced after success
 * and whenever the server says the request cannot be filed as it was.
 */
export function useAddressRequest(orderNumber: string) {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (proposedAddress: string) =>
      submitAddressRequest({
        requestId: requestId.current,
        orderNumber,
        proposedAddress
      }),
    onSuccess: async () => {
      requestId.current = crypto.randomUUID();
      await Promise.all([
        client.invalidateQueries({ queryKey: ["my-order", orderNumber] }),
        client.invalidateQueries({ queryKey: ["my-orders"] })
      ]);
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (code && code !== "IDEMPOTENCY_CONFLICT") {
        requestId.current = crypto.randomUUID();
        await client.invalidateQueries({ queryKey: ["my-order", orderNumber] });
      } else if (code === "IDEMPOTENCY_CONFLICT") {
        requestId.current = crypto.randomUUID();
      }
    }
  });
}

function useRefreshStaffOrder(orderId: string) {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["staff-order", orderId] }),
      client.invalidateQueries({ queryKey: ["staff-orders"] }),
      client.invalidateQueries({ queryKey: ["attention"] }),
      client.invalidateQueries({ queryKey: ["timeline", orderId] }),
      client.invalidateQueries({ queryKey: ["address-history", orderId] })
    ]);
  };
}

export function useApplyAddress(order: StaffOrder) {
  const client = useQueryClient();
  const refresh = useRefreshStaffOrder(order.id);
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (addressRequestId: string) =>
      applyAddressChange({
        requestId: requestId.current,
        orderId: order.id,
        addressRequestId,
        expectedVersion: order.order_version
      }),
    onSuccess: async (updated) => {
      requestId.current = crypto.randomUUID();
      client.setQueryData(["staff-order", order.id], updated);
      await refresh();
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (code && STALE_CODES.has(code)) {
        requestId.current = crypto.randomUUID();
        await refresh();
      }
    }
  });
}

export function useDeclineAddress(order: StaffOrder) {
  const client = useQueryClient();
  const refresh = useRefreshStaffOrder(order.id);
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (input: { addressRequestId: string; reason: string }) =>
      declineAddressChange({
        requestId: requestId.current,
        orderId: order.id,
        addressRequestId: input.addressRequestId,
        reason: input.reason
      }),
    onSuccess: async (updated) => {
      requestId.current = crypto.randomUUID();
      client.setQueryData(["staff-order", order.id], updated);
      await refresh();
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (code && STALE_CODES.has(code)) {
        requestId.current = crypto.randomUUID();
        await refresh();
      }
    }
  });
}

/** Earlier decisions on this order, for Owner and Admin. */
export function useAddressHistory(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["address-history", orderId],
    queryFn: () => fetchAddressHistory(orderId),
    enabled,
    retry: false
  });
}
