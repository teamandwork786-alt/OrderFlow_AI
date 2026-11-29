import { useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { StaffOrder } from "@orderflow/shared";
import { connectivity } from "../model/connectivity.js";
import { isNetworkError } from "../model/network.js";
import { offlineController } from "./offline.js";
import {
  addOrderNote,
  changeChecklistStep,
  fetchAttention,
  fetchTimeline
} from "../model/checklist-api.js";

/** Codes that mean the order moved on: reload it and use a fresh request id. */
const STALE_CODES = new Set([
  "CHECKLIST_RESET",
  "STEP_OUT_OF_ORDER",
  "STEP_ALREADY_DONE",
  "STEP_NOT_LATEST",
  "INVALID_LIFECYCLE",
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
 * One `request_id` per attempt: a double click or a retry sends the same id,
 * so the server applies the step once. The id is replaced after success or
 * when the server says the checklist changed under the user.
 */
export function useChecklistAction(order: StaffOrder) {
  const client = useQueryClient();
  const refresh = useRefreshOrder(order.id);
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: async (input: {
      step: number;
      action: "complete" | "undo";
    }) => {
      // Offline, the action joins the queue and shows on the cached order.
      // The same request id is used if a send failed half way, so a replay is
      // ALREADY_APPLIED and never applies twice.
      const queue = () =>
        offlineController.queueChecklist(
          order,
          input.step,
          input.action,
          requestId.current
        );
      if (!connectivity.isOnline()) return queue();
      try {
        return await changeChecklistStep(order.id, input.step, input.action, {
          request_id: requestId.current,
          checklist_epoch: order.checklist_epoch
        });
      } catch (error) {
        if (isNetworkError(error)) return queue();
        throw error;
      }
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

export function useAddNote(orderId: string) {
  const refresh = useRefreshOrder(orderId);
  const requestId = useRef(crypto.randomUUID());
  return useMutation({
    mutationFn: (body: string) =>
      addOrderNote(orderId, { request_id: requestId.current, body }),
    onSuccess: async () => {
      requestId.current = crypto.randomUUID();
      await refresh();
    }
  });
}

export function useTimeline(orderId: string) {
  return useQuery({
    queryKey: ["timeline", orderId],
    queryFn: () => fetchTimeline(orderId),
    retry: false
  });
}

export function useAttention() {
  return useQuery({
    queryKey: ["attention"],
    queryFn: fetchAttention,
    retry: false
  });
}
