import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { StaffOrder } from "@orderflow/shared";
import { cancelOrder } from "../model/cancel-api.js";

/** The order moved on: reload it and use a fresh request id. */
const STALE_CODES = new Set([
  "ORDER_VERSION_CONFLICT",
  "INVALID_LIFECYCLE",
  "IDEMPOTENCY_CONFLICT"
]);

/**
 * One `request_id` per attempt so a double click cancels once. The id is
 * replaced after success and whenever the server says the order moved on.
 */
export function useCancelOrder(order: StaffOrder) {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["staff-order", order.id] }),
      client.invalidateQueries({ queryKey: ["staff-orders"] }),
      client.invalidateQueries({ queryKey: ["attention"] }),
      client.invalidateQueries({ queryKey: ["timeline", order.id] }),
      client.invalidateQueries({ queryKey: ["address-history", order.id] })
    ]);
  };
  return useMutation({
    mutationFn: (reason: string) =>
      cancelOrder({
        requestId: requestId.current,
        orderId: order.id,
        expectedVersion: order.order_version,
        reason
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
