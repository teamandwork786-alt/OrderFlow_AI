import { createHash, randomBytes } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { OidcClaimsSchema } from "@orderflow/shared";
import { ZodError } from "zod";
import type { AppConfig } from "../../config.js";
import { DomainError } from "../errors/domain-error.js";
import { logger } from "../../observability/logger.js";

interface OidcMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
}

interface TokenResponse {
  id_token: string;
}

export type SignInPortal = "customer" | "staff";
export type SignInMode = "sign-in" | "sign-up";
export type SignInProvider = "google" | "apple";

export interface OidcLoginRequest {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
  portal: SignInPortal;
  mode?: SignInMode;
  provider?: SignInProvider;
}

export interface OidcPendingLogin extends OidcLoginRequest {
  expiresAt: number;
}

export class OidcIssuerAdapter {
  private metadataPromise: Promise<OidcMetadata> | undefined;
  private jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

  constructor(private readonly config: AppConfig) {}

  async createAuthorizationUrl(request: OidcLoginRequest): Promise<URL> {
    const metadata = await this.getMetadata();
    const url = rebaseEndpoint(
      metadata.authorization_endpoint,
      this.config.OIDC_ISSUER_URL
    );
    const params = new URLSearchParams({
      client_id: this.config.OIDC_CLIENT_ID,
      redirect_uri: this.config.OIDC_REDIRECT_URI,
      response_type: "code",
      prompt: "login",
      scope: this.config.OIDC_SCOPES,
      claims: JSON.stringify({
        id_token: {
          name: { essential: true },
          email: { essential: true }
        }
      }),
      state: request.state,
      nonce: request.nonce,
      code_challenge: createHash("sha256")
        .update(request.codeVerifier)
        .digest("base64url"),
      code_challenge_method: "S256",
      portal: request.portal
    });
    if (request.mode) params.set("mode", request.mode);
    if (request.provider) params.set("login_hint", request.provider);
    url.search = params.toString();
    return url;
  }

  async verifyAuthorizationCode(
    code: string,
    pending: OidcPendingLogin
  ): Promise<{
    subject: string;
    name: string;
    email: string;
  }> {
    let tokenClaimFields: string[] = [];
    try {
      const metadata = await this.getMetadata();
      const tokenEndpoint = rebaseEndpoint(
        metadata.token_endpoint,
        this.config.OIDC_INTERNAL_URL
      );
      const basicAuth = Buffer.from(
        `${this.config.OIDC_CLIENT_ID}:${this.config.OIDC_CLIENT_SECRET}`
      ).toString("base64");
      let response: Response;
      try {
        response = await fetch(tokenEndpoint, {
          method: "POST",
          headers: {
            authorization: `Basic ${basicAuth}`,
            "content-type": "application/x-www-form-urlencoded"
          },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            redirect_uri: this.config.OIDC_REDIRECT_URI,
            code_verifier: pending.codeVerifier
          }),
          signal: AbortSignal.timeout(5000)
        });
      } catch (error) {
        logger.warn(
          {
            reason: "token_endpoint_unreachable",
            error_name: error instanceof Error ? error.name : "UnknownError"
          },
          "OIDC code exchange failed"
        );
        throw unavailable("The identity provider is unavailable.");
      }
      if (!response.ok) {
        // invalid_client: OIDC_CLIENT_SECRET differs between API and issuer.
        // invalid_grant: the code expired or was already used.
        logger.warn(
          {
            reason: "token_endpoint_refused",
            status: response.status,
            oidc_error: await oauthErrorCode(response)
          },
          "OIDC code exchange failed"
        );
        throw new DomainError(
          "INVALID_ID_TOKEN",
          "The identity provider response could not be verified.",
          401
        );
      }

      const token = parseTokenResponse(await response.json());
      this.jwks ??= createRemoteJWKSet(
        rebaseEndpoint(metadata.jwks_uri, this.config.OIDC_INTERNAL_URL),
        {
          timeoutDuration: 5000
        }
      );
      const verified = await jwtVerify(token.id_token, this.jwks, {
        issuer: this.config.OIDC_ISSUER_URL,
        audience: this.config.OIDC_CLIENT_ID,
        algorithms: ["RS256"]
      });
      tokenClaimFields = Object.keys(verified.payload).sort();
      if (verified.payload.nonce !== pending.nonce) {
        throw new Error("ID token nonce mismatch");
      }
      const claims = OidcClaimsSchema.parse({
        subject: verified.payload.sub,
        name: verified.payload.name,
        email: verified.payload.email
      });
      return claims;
    } catch (error) {
      if (error instanceof DomainError) throw error;
      logger.warn(
        {
          error_name: error instanceof Error ? error.name : "UnknownError",
          invalid_claim_fields:
            error instanceof ZodError
              ? [...new Set(error.issues.map((issue) => issue.path.join(".")))]
              : undefined,
          token_claim_fields: tokenClaimFields
        },
        "OIDC identity response rejected"
      );
      throw new DomainError(
        "INVALID_ID_TOKEN",
        "The identity provider response could not be verified.",
        401
      );
    }
  }

  /**
   * Reads the issuer's discovery document now, for a startup check. The
   * result is logged by the caller; a failure never stops the API.
   */
  async checkIssuer(): Promise<void> {
    await this.getMetadata();
  }

  /**
   * The discovery document, fetched once and kept while it is good. A failed
   * fetch is not kept: the next sign-in tries again, so an issuer that was
   * restarting does not leave sign-in broken until the API restarts.
   */
  private getMetadata(): Promise<OidcMetadata> {
    this.metadataPromise ??= this.fetchMetadata().catch((error: unknown) => {
      this.metadataPromise = undefined;
      throw error;
    });
    return this.metadataPromise;
  }

  private async fetchMetadata(): Promise<OidcMetadata> {
    const discoveryUrl = new URL(
      "/.well-known/openid-configuration",
      this.config.OIDC_INTERNAL_URL
    );
    let response: Response;
    try {
      response = await fetch(discoveryUrl, {
        signal: AbortSignal.timeout(5000)
      });
    } catch (error) {
      logger.warn(
        {
          reason: "issuer_unreachable",
          issuer_internal_url: this.config.OIDC_INTERNAL_URL,
          error_name: error instanceof Error ? error.name : "UnknownError"
        },
        "OIDC discovery failed"
      );
      throw unavailable("The identity provider is unavailable.");
    }
    if (!response.ok) {
      logger.warn(
        {
          reason: "discovery_http_status",
          issuer_internal_url: this.config.OIDC_INTERNAL_URL,
          status: response.status
        },
        "OIDC discovery failed"
      );
      throw unavailable("The identity provider is unavailable.");
    }
    let metadata: OidcMetadata;
    try {
      metadata = parseMetadata(await response.json());
    } catch {
      logger.warn({ reason: "invalid_metadata" }, "OIDC discovery failed");
      throw unavailable("The identity provider configuration is invalid.");
    }
    if (metadata.issuer !== this.config.OIDC_ISSUER_URL) {
      // Both are public URLs; logging them shows which setting differs.
      logger.error(
        {
          reason: "issuer_mismatch",
          configured_issuer: this.config.OIDC_ISSUER_URL,
          reported_issuer: metadata.issuer
        },
        "OIDC discovery failed: OIDC_ISSUER_URL does not match the issuer"
      );
      throw unavailable("The identity provider configuration is invalid.");
    }
    return metadata;
  }
}

function unavailable(message: string): DomainError {
  return new DomainError("OIDC_UNAVAILABLE", message, 503);
}

/** The OAuth `error` code of a failed token response, if it has a safe one. */
async function oauthErrorCode(response: Response): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    const code =
      typeof body === "object" && body !== null
        ? (body as Record<string, unknown>).error
        : undefined;
    return typeof code === "string" && /^[a-z_]{1,64}$/.test(code)
      ? code
      : undefined;
  } catch {
    return undefined;
  }
}

function rebaseEndpoint(endpoint: string, internalOrigin: string): URL {
  const parsed = new URL(endpoint);
  return new URL(`${parsed.pathname}${parsed.search}`, internalOrigin);
}

export function createPendingLogin(
  returnTo: string,
  portal: SignInPortal = "customer",
  mode?: SignInMode,
  provider?: SignInProvider,
  timeoutMs = 10 * 60 * 1000
): OidcPendingLogin {
  return {
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    codeVerifier: randomBytes(32).toString("base64url"),
    returnTo,
    portal,
    ...(mode ? { mode } : {}),
    ...(provider ? { provider } : {}),
    expiresAt: Date.now() + timeoutMs
  };
}

function parseMetadata(value: unknown): OidcMetadata {
  if (typeof value !== "object" || value === null)
    throw new Error("Invalid OIDC metadata");
  const metadata = value as Record<string, unknown>;
  if (
    typeof metadata.issuer !== "string" ||
    typeof metadata.authorization_endpoint !== "string" ||
    typeof metadata.token_endpoint !== "string" ||
    typeof metadata.jwks_uri !== "string"
  ) {
    throw new Error("Invalid OIDC metadata");
  }
  return {
    issuer: metadata.issuer,
    authorization_endpoint: metadata.authorization_endpoint,
    token_endpoint: metadata.token_endpoint,
    jwks_uri: metadata.jwks_uri
  };
}

function parseTokenResponse(value: unknown): TokenResponse {
  if (typeof value !== "object" || value === null)
    throw new Error("Invalid token response");
  const token = (value as Record<string, unknown>).id_token;
  if (typeof token !== "string" || token.length === 0)
    throw new Error("Missing ID token");
  return { id_token: token };
}
