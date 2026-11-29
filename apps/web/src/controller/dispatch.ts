import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { StaffOrder } from "@orderflow/shared";
import { connectivity } from "../model/connectivity.js";
import { deliverOrder, dispatchOrder } from "../model/dispatch-api.js";
import { offlineController } from "./offline.js";

/** Codes that mean the order moved on: reload it and use a fresh request id. */
const STALE_CODES = new Set([
  "ORDER_VERSION_CONFLICT",
  "ALREADY_DISPATCHED",
  "INVALID_LIFECYCLE",
  "CHECKLIST_INCOMPLETE",
  "ADDRESS_REQUEST_PENDING"
]);

function useRefreshOrder(orderId: string) {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ["staff-order", orderId] }),
      client.invalidateQueries({ queryKey: ["staff-orders"] }),
      client.invalidateQueries({ queryKey: ["attention"] }),
      client.invalidateQueries({ queryKey: ["timeline", orderId] })
    ]);
  };
}

/**
 * One `request_id` per attempt, so a double click or a retry of the same
 * details never dispatches twice. The id is replaced after success or when
 * the server says the order changed.
 */
export function useDispatch(order: StaffOrder) {
  const client = useQueryClient();
  const refresh = useRefreshOrder(order.id);
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (input: { tracking: string; courier: string }) => {
      // Offline (Owner override only, decided by the screen) the dispatch is
      // queued; the server re-checks the role and the override at sync time.
      if (!connectivity.isOnline()) {
        return offlineController.queueDispatch(
          order,
          {
            tracking_number: input.tracking,
            ...(input.courier ? { courier_name: input.courier } : {})
          },
          requestId.current
        );
      }
      return dispatchOrder(order.id, {
        request_id: requestId.current,
        expected_version: order.order_version,
        tracking_number: input.tracking,
        ...(input.courier ? { courier_name: input.courier } : {})
      });
    },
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

export function useDeliver(order: StaffOrder) {
  const client = useQueryClient();
  const refresh = useRefreshOrder(order.id);
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (note: string) =>
      deliverOrder(order.id, {
        request_id: requestId.current,
        expected_version: order.order_version,
        ...(note ? { note } : {})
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
