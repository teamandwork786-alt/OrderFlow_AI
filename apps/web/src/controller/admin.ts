import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchEmailOutbox } from "../model/admin-api.js";

export function useEmailOutbox(page: number) {
  return useQuery({
    queryKey: ["email-outbox", page],
    queryFn: () => fetchEmailOutbox(page),
    placeholderData: keepPreviousData,
    retry: false
  });
}
