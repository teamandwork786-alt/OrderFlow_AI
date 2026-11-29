import {
  Router,
  type NextFunction,
  type Request,
  type Response
} from "express";
import { z } from "zod";
import { OidcCallbackQuerySchema, SignInQuerySchema } from "@orderflow/shared";
import type { AppConfig } from "../../config.js";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../../modules/audit/index.js";
import {
  OidcIssuerAdapter,
  createPendingLogin,
  type SignInPortal
} from "../../modules/auth/oidc-adapter.js";
import {
  sessionCookieOptions,
  sessionStore
} from "../../modules/auth/session.js";
import { logger } from "../../observability/logger.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import { provisionUserFromOidcClaims } from "../../modules/users/service.js";

// Unknown or missing values fall back to the customer portal.
const PortalSchema = z.enum(["customer", "staff"]).catch("customer");
const SignInModeSchema = z.enum(["sign-in", "sign-up"]).optional();
const SignInProviderSchema = z.enum(["google", "apple"]).optional();

/** Upper bound on sign-ins in progress; the oldest are dropped first. */
const MAX_PENDING_LOGINS = 10_000;
const IssuerErrorQuerySchema = z.object({
  error: z.string().regex(/^[a-z_]{1,64}$/)
});

/** OIDC sign-in start and callback (PRD 2.4): state, nonce and PKCE per attempt. */
export function createOidcSignInRouter({
  config
}: {
  config: AppConfig;
}): Router {
  const router = Router();
  const issuer = new OidcIssuerAdapter(config);
  const timeoutMs = config.SIGN_IN_TIMEOUT_MINUTES * 60 * 1000;
  const pendingLogins = new Map<
    string,
    ReturnType<typeof createPendingLogin>
  >();
  const authCookieOptions = {
    httpOnly: true,
    secure: config.SESSION_COOKIE_SECURE,
    sameSite: "lax" as const,
    path: "/"
  };
  // One cookie per sign-in attempt, so a second tab does not invalidate the
  // first. The name carries the stack's session cookie name, so two local
  // stacks on one host do not overwrite each other's attempts.
  const stateCookieName = (state: string) =>
    `${config.SESSION_COOKIE_NAME}_state_${state.slice(0, 12)}`;

  router.get("/auth/oidc/sign-in", async (request, response, next) => {
    const portal = PortalSchema.parse(request.query.portal);
    try {
      const query = SignInQuerySchema.safeParse(request.query);
      if (!query.success) throw validationFailed();
      const returnTo = normalizeReturnTo(query.data.return_to);
      const mode = SignInModeSchema.safeParse(request.query.mode);
      const provider = SignInProviderSchema.safeParse(request.query.provider);
      if (!mode.success || !provider.success) throw validationFailed();
      if (provider.data && request.query.portal !== "customer") {
        throw new DomainError(
          "INVALID_SIGN_IN_PROVIDER",
          "Identity-provider shortcuts are available only in the customer portal.",
          400
        );
      }
      prunePendingLogins();
      const pending = createPendingLogin(
        returnTo,
        portal,
        mode.data,
        provider.data,
        timeoutMs
      );
      const authorizationUrl = await issuer.createAuthorizationUrl(pending);
      pendingLogins.set(pending.state, pending);
      response.cookie(stateCookieName(pending.state), pending.state, {
        ...authCookieOptions,
        maxAge: timeoutMs
      });
      response.redirect(authorizationUrl.toString());
    } catch (error) {
      failSignIn(request, response, next, error, { portal });
    }
  });

  router.get("/auth/oidc/callback", async (request, response, next) => {
    const correlationId: string = response.locals.correlationId;
    const rawState =
      typeof request.query.state === "string" &&
      request.query.state.length <= 512
        ? request.query.state
        : undefined;
    const pending = rawState ? pendingLogins.get(rawState) : undefined;
    if (rawState) {
      // A state is good for one callback, whatever its outcome.
      pendingLogins.delete(rawState);
      response.clearCookie(stateCookieName(rawState), authCookieOptions);
    }
    const target = pending
      ? { portal: pending.portal, returnTo: pending.returnTo }
      : { portal: "customer" as const };

    const issuerError = IssuerErrorQuerySchema.safeParse(request.query);
    if (issuerError.success) {
      logger.warn(
        { correlation_id: correlationId, oidc_error: issuerError.data.error },
        "identity provider returned an error to the callback"
      );
      await auditSignInFailure("ISSUER_ERROR", correlationId);
      failSignIn(
        request,
        response,
        next,
        new DomainError(
          "OIDC_SIGN_IN_NOT_COMPLETED",
          "The identity provider did not complete the sign-in.",
          401
        ),
        target
      );
      return;
    }
    const query = OidcCallbackQuerySchema.safeParse(request.query);
    if (!query.success) {
      failSignIn(request, response, next, validationFailed(), target);
      return;
    }

    const cookieState: unknown =
      request.cookies?.[stateCookieName(query.data.state)];
    if (
      typeof cookieState !== "string" ||
      cookieState !== query.data.state ||
      !pending ||
      pending.expiresAt <= Date.now()
    ) {
      await auditSignInFailure("INVALID_STATE", correlationId);
      failSignIn(
        request,
        response,
        next,
        new DomainError(
          "INVALID_OIDC_STATE",
          "The sign-in response could not be verified.",
          401
        ),
        target
      );
      return;
    }

    try {
      const claims = await issuer.verifyAuthorizationCode(
        query.data.code,
        pending
      );
      const identity = await provisionUserFromOidcClaims(
        claims,
        prisma,
        correlationId
      );
      await prisma.$transaction((transaction) =>
        createAuditEvent(transaction, {
          eventType: "SIGN_IN_SUCCEEDED",
          actorType: "USER",
          actorId: identity.id,
          details: { user_id: identity.id },
          correlationId
        })
      );

      const session = sessionStore.create(identity.id, config.SESSION_SECRET);
      response.cookie(
        config.SESSION_COOKIE_NAME,
        session.sessionId,
        sessionCookieOptions(config)
      );
      response.redirect(
        new URL(pending.returnTo, config.WEB_ORIGIN).toString()
      );
    } catch (error) {
      if (error instanceof DomainError) {
        await auditSignInFailure(
          error.code === "OIDC_UNAVAILABLE"
            ? "ISSUER_ERROR"
            : "INVALID_ID_TOKEN",
          correlationId
        );
      }
      failSignIn(request, response, next, error, target);
    }
  });

  return router;

  function prunePendingLogins(): void {
    const now = Date.now();
    for (const [state, login] of pendingLogins) {
      if (login.expiresAt <= now) pendingLogins.delete(state);
    }
    while (pendingLogins.size >= MAX_PENDING_LOGINS) {
      const oldest = pendingLogins.keys().next().value;
      if (oldest === undefined) break;
      pendingLogins.delete(oldest);
    }
  }

  /**
   * A failed sign-in. API clients get the usual JSON error. A browser, which
   * arrived here by a redirect and would otherwise be left on a raw JSON page,
   * is sent back to its sign-in page with the error code and a reference
   * (the correlation id) that finds the server log line. No detail leaks.
   */
  function failSignIn(
    request: Request,
    response: Response,
    next: NextFunction,
    error: unknown,
    target: { portal: SignInPortal; returnTo?: string }
  ): void {
    const correlationId: string = response.locals.correlationId;
    const domainError = error instanceof DomainError ? error : undefined;
    if (domainError) {
      logger.warn(
        {
          correlation_id: correlationId,
          code: domainError.code,
          status: domainError.status,
          portal: target.portal
        },
        "sign-in failed"
      );
    } else {
      logger.error(
        {
          correlation_id: correlationId,
          error_name: error instanceof Error ? error.name : "UnknownError"
        },
        "sign-in failed unexpectedly"
      );
    }
    if (request.accepts(["json", "html"]) !== "html") {
      next(error);
      return;
    }
    const page = new URL(
      target.portal === "staff" ? "/admin/sign-in" : "/sign-in",
      config.WEB_ORIGIN
    );
    page.searchParams.set(
      "sign_in_error",
      domainError?.code ?? "INTERNAL_ERROR"
    );
    page.searchParams.set("ref", correlationId);
    if (
      target.portal === "customer" &&
      target.returnTo &&
      target.returnTo !== "/"
    ) {
      page.searchParams.set("return_to", target.returnTo);
    }
    response.redirect(303, page.toString());
  }

  async function auditSignInFailure(
    reason: "INVALID_STATE" | "INVALID_ID_TOKEN" | "ISSUER_ERROR",
    correlationId: string
  ): Promise<void> {
    await prisma.$transaction((transaction) =>
      createAuditEvent(transaction, {
        eventType: "SIGN_IN_FAILED",
        actorType: "SYSTEM",
        details: { reason },
        correlationId
      })
    );
  }
}

function validationFailed(): DomainError {
  return new DomainError(
    "VALIDATION_FAILED",
    "Request validation failed.",
    400
  );
}

function normalizeReturnTo(value: string | undefined): string {
  if (!value) return "/";
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    throw new DomainError(
      "INVALID_RETURN_TO",
      "The sign-in destination is invalid.",
      400
    );
  }
  const parsed = new URL(value, "http://orderflow.local");
  if (parsed.origin !== "http://orderflow.local") {
    throw new DomainError(
      "INVALID_RETURN_TO",
      "The sign-in destination is invalid.",
      400
    );
  }
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
