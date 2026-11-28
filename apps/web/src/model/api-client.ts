import {
  ApiErrorSchema,
  CsrfTokenSchema,
  CurrentUserSchema
} from "@orderflow/shared";

import { apiBaseUrl } from "./config.js";
import { connectivity } from "./connectivity.js";
import { isNetworkError, offlineActionError } from "./network.js";
import { offlineCache } from "./offline-cache.js";

export interface CurrentUser {
  id: string;
  name: string;
  roles: string[];
  permissions: string[];
  allowed_checklist_steps: number[];
  flags: {
    admin_can_perform_staff_tasks: boolean;
    allow_offline_dispatch_override: boolean;
  };
  landing_path: "/shop" | "/orders";
}

export { apiBaseUrl };

export type SignInPortal = "customer" | "staff";
export type SignInMode = "sign-in" | "sign-up";
export type SignInProvider = "google" | "apple";

export function buildOidcSignInUrl(
  returnTo: string,
  portal: SignInPortal,
  mode?: SignInMode,
  provider?: SignInProvider
): string {
  const url = new URL("/api/v1/auth/oidc/sign-in", apiBaseUrl);
  url.searchParams.set("return_to", returnTo);
  url.searchParams.set("portal", portal);
  if (mode) url.searchParams.set("mode", mode);
  if (provider) url.searchParams.set("provider", provider);
  return url.toString();
}

/**
 * The signed-in user. Staff accounts are remembered on the device (name, roles,
 * permissions, flags; no phone or email) so the app can reopen offline. A
 * network failure falls back to that copy while it is under 12 hours old; an
 * API answer such as 401 never does.
 */
export async function getCurrentUser(): Promise<CurrentUser> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}/api/v1/me`, {
      credentials: "include"
    });
  } catch (error) {
    if (isNetworkError(error)) {
      const remembered = await offlineCache()
        .lastKnownUser()
        .catch(() => undefined);
      if (remembered) return remembered;
    }
    throw error;
  }
  if (!response.ok) throw await createApiError(response);
  const payload: unknown = await response.json();
  const user = CurrentUserSchema.parse(payload);
  if (user.permissions.includes("orders.read")) {
    await offlineCache()
      .begin(user)
      .catch(() => undefined);
  }
  return user;
}

export async function signOut(): Promise<void> {
  const csrfResponse = await fetch(`${apiBaseUrl}/api/v1/auth/csrf`, {
    credentials: "include"
  });
  if (!csrfResponse.ok) throw await createApiError(csrfResponse);
  const csrfPayload: unknown = await csrfResponse.json();
  const csrf = CsrfTokenSchema.parse(csrfPayload);
  const response = await fetch(`${apiBaseUrl}/api/v1/auth/sign-out`, {
    method: "POST",
    credentials: "include",
    headers: { "X-CSRF-Token": csrf.csrf_token }
  });
  if (!response.ok) throw await createApiError(response);
}

export async function createApiError(response: Response): Promise<Error> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return new Error("The server returned an invalid response.");
  }
  const parsed = ApiErrorSchema.safeParse(payload);
  const message = parsed.success
    ? parsed.data.error.message
    : "The request could not be completed.";
  return Object.assign(new Error(message), {
    status: response.status,
    code: parsed.success ? parsed.data.error.code : undefined,
    currentTotal: parsed.success ? parsed.data.error.current_total : undefined,
    productIds: parsed.success ? parsed.data.error.product_ids : undefined
  });
}

/**
 * Sends a state-changing request with the session's CSRF token. `json` is
 * false for multipart bodies, where the browser sets the content type.
 */
export async function sendWithCsrf(
  method: "POST" | "PATCH",
  path: string,
  body: BodyInit,
  json: boolean
): Promise<unknown> {
  // While offline no state-changing request is sent. Checklist actions use
  // the offline queue instead of this function.
  if (!connectivity.isOnline()) throw offlineActionError();
  const tokenResponse = await fetch(`${apiBaseUrl}/api/v1/auth/csrf`, {
    credentials: "include"
  });
  if (!tokenResponse.ok) throw await createApiError(tokenResponse);
  const { csrf_token } = CsrfTokenSchema.parse(await tokenResponse.json());
  const response = await fetch(`${apiBaseUrl}${path}`, {
    method,
    credentials: "include",
    headers: {
      "X-CSRF-Token": csrf_token,
      ...(json ? { "Content-Type": "application/json" } : {})
    },
    body
  });
  if (!response.ok) throw await createApiError(response);
  return response.json();
}
