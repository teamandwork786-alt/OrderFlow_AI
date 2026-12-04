import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchTrackingStatus } from "../model/admin-api.js";

/**
 * The tracking link carries a secret token, so the page must not leak it in
 * a Referer header to anything it links to or loads (architecture 10.13).
 */
export function useNoReferrer(): void {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "referrer";
    meta.content = "no-referrer";
    document.head.append(meta);
    return () => meta.remove();
  }, []);
}

export function useTrackingStatus(orderNumber: string, token: string) {
  return useQuery({
    queryKey: ["tracking", orderNumber],
    queryFn: () => fetchTrackingStatus(orderNumber, token),
    enabled: orderNumber !== "" && token !== "",
    retry: false,
    staleTime: 15_000
  });
}
