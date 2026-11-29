import { useRef, useState } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  fetchStageCounts,
  fetchStaffOrder,
  fetchStaffOrders,
  submitManualOrder,
  type ManualOrderSubmission,
  type QueueParams
} from "../model/orders-api.js";

export function useStaffOrders(params: QueueParams) {
  return useQuery({
    queryKey: ["staff-orders", params],
    queryFn: () => fetchStaffOrders(params),
    placeholderData: keepPreviousData,
    retry: false
  });
}

/**
 * Orders per work stage. The key sits under "staff-orders", so every action
 * that refreshes the queue (checklist, dispatch, delivery, cancel) refreshes
 * the counts too. It also refreshes every 30 seconds for other people's work.
 */
export function useStageCounts() {
  return useQuery({
    queryKey: ["staff-orders", "stage-counts"],
    queryFn: fetchStageCounts,
    refetchInterval: 30_000,
    retry: false
  });
}

export function useStaffOrder(id: string | undefined) {
  return useQuery({
    queryKey: ["staff-order", id],
    queryFn: () => fetchStaffOrder(id ?? ""),
    enabled: Boolean(id),
    retry: false
  });
}

/**
 * Creating a manual order keeps one `request_id` until the order is accepted
 * or the details change, so a double submit or a retry never creates two.
 */
export function useManualOrder() {
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const [created, setCreated] = useState<{
    id: string;
    order_number: string;
  } | null>(null);
  const mutation = useMutation({
    mutationFn: (body: Omit<ManualOrderSubmission, "request_id">) =>
      submitManualOrder({ ...body, request_id: requestId.current }),
    onSuccess: async (order) => {
      requestId.current = crypto.randomUUID();
      setCreated({ id: order.id, order_number: order.order_number });
      await client.invalidateQueries({ queryKey: ["staff-orders"] });
    },
    onError: (error) => {
      const code = (error as { code?: string }).code;
      if (code === "PRICE_CHANGED" || code === "PRODUCT_UNAVAILABLE") {
        requestId.current = crypto.randomUUID();
        void client.invalidateQueries({ queryKey: ["products"] });
      }
    }
  });
  return { ...mutation, created, clearCreated: () => setCreated(null) };
}
