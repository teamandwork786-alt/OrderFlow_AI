import type { Request } from "express";
import type { AppConfig } from "../../config.js";

export type SignInPortalName = "customer" | "staff";

/**
 * True when the caller is a browser page load (it prefers HTML). Such a
 * caller reached a sign-in route by a redirect and would otherwise be left on
 * a raw JSON or text page; API clients keep the JSON error.
 */
export function wantsSignInPage(request: Request): boolean {
  return request.accepts(["json", "html"]) === "html";
}

/**
 * The web sign-in page for a failed sign-in: fixed path per portal on the
 * configured web origin, the error code, and the correlation id as reference.
 * Never an address taken from the request, so it cannot redirect elsewhere.
 */
export function signInPageUrl(
  config: Pick<AppConfig, "WEB_ORIGIN">,
  portal: SignInPortalName,
  code: string,
  correlationId: string,
  returnTo?: string
): string {
  const page = new URL(
    portal === "staff" ? "/admin/sign-in" : "/sign-in",
    config.WEB_ORIGIN
  );
  page.searchParams.set("sign_in_error", code);
  page.searchParams.set("ref", correlationId);
  if (portal === "customer" && returnTo && returnTo !== "/") {
    page.searchParams.set("return_to", returnTo);
  }
  return page.toString();
}
