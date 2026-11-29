import type { Request, Response } from "express";
import type Provider from "oidc-provider";
import { z } from "zod";
import { parsePortal, type MockAccount, type Portal } from "./accounts.js";
import { renderLoginPage, type LoginMode } from "./login-page.js";

const LoginModeSchema = z.enum(["sign-in", "sign-up"]);

export async function finishConsent(
  provider: Provider,
  request: Request,
  response: Response,
  interaction: Awaited<ReturnType<Provider["interactionDetails"]>>
): Promise<void> {
  const accountId = interaction.session?.accountId;
  const clientId = interaction.params.client_id;
  if (!accountId || typeof clientId !== "string") {
    throw new Error("Consent interaction is missing its account or client.");
  }
  const grant = interaction.grantId
    ? await provider.Grant.find(interaction.grantId)
    : new provider.Grant({ accountId, clientId });
  if (!grant) throw new Error("Consent grant was not found.");
  const { missingOIDCScope, missingOIDCClaims } = interaction.prompt.details;
  if (Array.isArray(missingOIDCScope)) {
    grant.addOIDCScope(missingOIDCScope.join(" "));
  }
  if (Array.isArray(missingOIDCClaims)) {
    grant.addOIDCClaims(missingOIDCClaims as string[]);
  }
  const grantId = await grant.save();
  await provider.interactionFinished(request, response, {
    consent: { grantId }
  });
}

export async function finishLogin(
  provider: Provider,
  request: Request,
  response: Response,
  account: MockAccount
): Promise<void> {
  await provider.interactionFinished(
    request,
    response,
    { login: { accountId: account.subject } },
    { mergeWithLastSubmission: false }
  );
}

export async function loginContext(
  provider: Provider,
  request: Request,
  response: Response
): Promise<{ portal: Portal; mode?: LoginMode }> {
  const interaction = await provider.interactionDetails(request, response);
  const portal = parsePortal(interaction.params.portal);
  const mode = parseLoginMode(interaction.params.mode);
  return { portal, ...(mode ? { mode } : {}) };
}

export function sendLoginPage(
  request: Request,
  response: Response,
  portal: Portal,
  mode: LoginMode | undefined,
  error: string,
  status: number
): void {
  response
    .status(status)
    .type("html")
    .send(
      renderLoginPage({
        portal,
        interactionUrl: interactionPath(String(request.params.uid)),
        mode,
        error
      })
    );
}

export function otherPortal(portal: Portal): Portal {
  return portal === "staff" ? "customer" : "staff";
}

export function readText(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

export function parseLoginMode(value: unknown): LoginMode | undefined {
  const parsed = LoginModeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function interactionPath(uid: string): string {
  return `/interaction/${encodeURIComponent(uid)}`;
}
