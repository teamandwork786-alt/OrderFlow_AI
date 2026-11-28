import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { PaymentMethod } from "@orderflow/shared";
import {
  confirmPayment,
  markEventReviewed,
  payWithDemoGateway
} from "../model/payments-api.js";

/**
 * One `request_id` per attempt: a double click or a retry of the same details
 * never confirms twice. The id is replaced after success or when the server
 * says the order changed.
 */
export function useConfirmPayment(orderId: string) {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["staff-order", orderId] }),
      client.invalidateQueries({ queryKey: ["staff-orders"] })
    ]);
  };
  return useMutation({
    mutationFn: (input: {
      expectedVersion: number;
      method: PaymentMethod;
      reference: string;
    }) =>
      confirmPayment(orderId, {
        request_id: requestId.current,
        expected_version: input.expectedVersion,
        payment_method: input.method,
        payment_reference: input.reference
      }),
    onSuccess: async () => {
      requestId.current = crypto.randomUUID();
      await refresh();
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (code === "ORDER_VERSION_CONFLICT" || code === "ORDER_NOT_PAYABLE") {
        requestId.current = crypto.randomUUID();
        await refresh();
      }
    }
  });
}

export function useReviewPaymentEvent(orderId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (eventId: string) => markEventReviewed(eventId),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["staff-order", orderId] }),
        client.invalidateQueries({ queryKey: ["staff-orders"] })
      ]);
    }
  });
}

export function useDemoGatewayPay(orderNumber: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => payWithDemoGateway(orderNumber),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["my-order", orderNumber] }),
        client.invalidateQueries({ queryKey: ["my-orders"] })
      ]);
    }
  });
}
