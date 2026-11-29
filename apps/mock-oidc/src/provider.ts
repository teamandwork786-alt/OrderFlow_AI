import { randomUUID } from "node:crypto";
import Provider from "oidc-provider";
import type { Logger } from "pino";
import type { MockAccount } from "./accounts.js";
import type { MockOidcConfig } from "./config.js";
import { renderNoticePage } from "./login-page.js";

const OAUTH_ERROR_CODE = /^[a-z_]{1,64}$/;

export function createProvider(
  config: MockOidcConfig,
  accounts: Map<string, MockAccount>,
  logger: Logger
): Provider {
  const provider = new Provider(config.MOCK_OIDC_ISSUER_URL, {
    clients: [
      {
        client_id: config.OIDC_CLIENT_ID,
        client_secret: config.OIDC_CLIENT_SECRET,
        grant_types: ["authorization_code"],
        response_types: ["code"],
        redirect_uris: [config.OIDC_REDIRECT_URI],
        token_endpoint_auth_method: "client_secret_basic"
      }
    ],
    extraParams: ["portal", "mode", "login_hint"],
    claims: {
      openid: ["sub"],
      profile: ["name"],
      email: ["email", "email_verified"]
    },
    features: {
      devInteractions: { enabled: false },
      claimsParameter: { enabled: true }
    },
    interactions: {
      url: (_context, interaction) => `/interaction/${interaction.uid}`
    },
    // The sign-in page lives exactly as long as the API waits for it.
    ttl: {
      Interaction: config.SIGN_IN_TIMEOUT_MINUTES * 60,
      AuthorizationCode: 60,
      Session: 8 * 60 * 60,
      Grant: 8 * 60 * 60,
      IdToken: 60 * 60,
      AccessToken: 60 * 60
    },
    findAccount: async (_context, subject) => {
      const account = accounts.get(subject);
      if (!account) return undefined;
      return {
        accountId: account.subject,
        async claims() {
          return {
            sub: account.subject,
            name: account.name,
            email: account.email,
            email_verified: true
          };
        }
      };
    },
    renderError: async (context, output) => {
      const reference = randomUUID();
      const oidcError = safeOAuthCode(output.error);
      logger.warn(
        { reference, oidc_error: oidcError, endpoint: "authorization" },
        "mock OIDC refused an authorization request"
      );
      context.type = "html";
      context.body = renderNoticePage({
        title: "Sign-in could not start",
        message:
          oidcError === "invalid_redirect_uri" || oidcError === "invalid_client"
            ? "The sign-in settings of OrderFlow and the demo identity provider do not match. Ask the person running this system to check OIDC_CLIENT_ID and OIDC_REDIRECT_URI."
            : "The sign-in request was not valid. Go back to OrderFlow and choose Sign in again.",
        reference,
        backUrl: config.WEB_ORIGIN
      });
    },
    pkce: { required: () => true },
    cookies: { keys: [config.OIDC_COOKIE_SECRET] }
  });

  // Token-endpoint failures (a client secret that differs from the API's, a
  // reused or expired code, a PKCE mismatch) are logged by code only.
  for (const event of ["grant.error", "server_error"] as const) {
    provider.on(event, (_context: unknown, error: unknown) => {
      const details = describeError(error);
      logger.warn(
        {
          event,
          error_name: details.name,
          oidc_error: details.oidcError,
          status: details.status
        },
        "mock OIDC token or server error"
      );
    });
  }
  return provider;
}

export function safeOAuthCode(value: unknown): string | undefined {
  return typeof value === "string" && OAUTH_ERROR_CODE.test(value)
    ? value
    : undefined;
}

/** Name, HTTP status and OAuth code of an error; no message or stack. */
export function describeError(error: unknown): {
  name: string;
  status: number;
  oidcError: string | undefined;
} {
  if (typeof error !== "object" || error === null) {
    return { name: "UnknownError", status: 500, oidcError: undefined };
  }
  const record = error as Record<string, unknown>;
  const status =
    typeof record.status === "number"
      ? record.status
      : typeof record.statusCode === "number"
        ? record.statusCode
        : 500;
  return {
    name: error instanceof Error ? error.name : "UnknownError",
    status,
    oidcError: safeOAuthCode(record.error)
  };
}
