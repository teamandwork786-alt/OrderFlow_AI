import {
  AdminHealthSchema,
  AdminUserListSchema,
  AdminUserSchema,
  OWNER_ROLE,
  ROLE_KEYS,
  roleCombinationProblem,
  type AdminHealth,
  type AdminUser,
  type AdminUserList,
  type RoleKey
} from "@orderflow/shared";
import { apiBaseUrl, createApiError, sendWithCsrf } from "./api-client.js";

export const PAGE_SIZE = 20;

export async function fetchAdminHealth(): Promise<AdminHealth> {
  const response = await fetch(`${apiBaseUrl}/api/v1/admin/health`, {
    credentials: "include"
  });
  if (!response.ok) throw await createApiError(response);
  return AdminHealthSchema.parse(await response.json());
}

export async function fetchAdminUsers(input: {
  search: string;
  role: RoleKey | "";
  page: number;
}): Promise<AdminUserList> {
  const query = new URLSearchParams({
    page: String(input.page),
    page_size: String(PAGE_SIZE)
  });
  if (input.search.trim()) query.set("search", input.search.trim());
  if (input.role) query.set("role", input.role);
  const response = await fetch(
    `${apiBaseUrl}/api/v1/admin/users?${query.toString()}`,
    { credentials: "include" }
  );
  if (!response.ok) throw await createApiError(response);
  return AdminUserListSchema.parse(await response.json());
}

export async function changeUserRole(input: {
  action: "grant" | "revoke";
  userId: string;
  role: RoleKey;
  requestId: string;
}): Promise<AdminUser> {
  const path =
    input.action === "grant"
      ? `/api/v1/admin/users/${encodeURIComponent(input.userId)}/roles`
      : `/api/v1/admin/users/${encodeURIComponent(input.userId)}/roles/revoke`;
  return AdminUserSchema.parse(
    await sendWithCsrf(
      "POST",
      path,
      JSON.stringify({ request_id: input.requestId, role: input.role }),
      true
    )
  );
}

/**
 * The roles the signed-in person may add to an account: not ones it already
 * has, not Owner unless the person is an Owner, and never a combination of a
 * customer role with a staff role (the server refuses these too).
 */
export function grantableRoles(
  held: readonly string[],
  actorRoles: readonly string[]
): RoleKey[] {
  return ROLE_KEYS.filter(
    (role) =>
      !held.includes(role) &&
      (role !== OWNER_ROLE || actorRoles.includes(OWNER_ROLE)) &&
      roleCombinationProblem(held, role) === null
  );
}

/** Whether the person may remove this role from an account. */
export function canRevoke(
  role: string,
  actorRoles: readonly string[]
): boolean {
  return role !== OWNER_ROLE || actorRoles.includes(OWNER_ROLE);
}
