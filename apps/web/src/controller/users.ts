import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  changeUserRole,
  fetchAdminHealth,
  fetchAdminUsers
} from "../model/users-api.js";
import type { RoleKey } from "@orderflow/shared";

/** The status panel refreshes by itself once a minute (FR-14). */
export const HEALTH_REFRESH_MS = 60_000;

export function useAdminHealth() {
  return useQuery({
    queryKey: ["admin-health"],
    queryFn: fetchAdminHealth,
    refetchInterval: HEALTH_REFRESH_MS,
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useAdminUsers(input: {
  search: string;
  role: RoleKey | "";
  page: number;
}) {
  return useQuery({
    queryKey: ["admin-users", input],
    queryFn: () => fetchAdminUsers(input),
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useChangeUserRole() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      action: "grant" | "revoke";
      userId: string;
      role: RoleKey;
    }) => changeUserRole({ ...input, requestId: crypto.randomUUID() }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["admin-users"] });
    }
  });
}
