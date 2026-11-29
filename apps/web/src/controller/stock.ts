import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient
} from "@tanstack/react-query";
import {
  approveStockRequest,
  declineStockRequest,
  fetchStockRequests,
  reportOutOfStock
} from "../model/stock-api.js";

/** A stock change touches the order lines, the queue groups and the storefront. */
async function refresh(client: QueryClient): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["stock-requests"] }),
    client.invalidateQueries({ queryKey: ["staff-order"] }),
    client.invalidateQueries({ queryKey: ["staff-orders"] }),
    client.invalidateQueries({ queryKey: ["attention"] }),
    client.invalidateQueries({ queryKey: ["admin-products"] }),
    client.invalidateQueries({ queryKey: ["products"] })
  ]);
}

export function useStockRequests(view: "pending" | "reviewed", page: number) {
  return useQuery({
    queryKey: ["stock-requests", view, page],
    queryFn: () => fetchStockRequests(view, page),
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useReportOutOfStock() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: reportOutOfStock,
    onSuccess: () => refresh(client)
  });
}

export function useApproveStockRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => approveStockRequest(id),
    onSuccess: () => refresh(client)
  });
}

export function useDeclineStockRequest() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { id: string; note: string }) =>
      declineStockRequest(input.id, input.note),
    onSuccess: () => refresh(client)
  });
}
