import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import cookieParser from "cookie-parser";
import express, { type Application } from "express";
import { exportJWK, generateKeyPair, SignJWT, type KeyLike } from "jose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { loadConfig, type AppConfig } from "../src/config.js";
import { createTestApp } from "./support/runtime.js";

/**
 * The sign-in routes against a fake issuer that this test controls: it can
 * go down and come back, refuse a code, or sign a token with the wrong nonce.
 * Scenario ids SIGNIN-Rxx.
 */
const ISSUER = "https://issuer.example.test";
const UUID = /^[0-9a-f-]{36}$/;

let server: Server;
let signingKey: KeyLike;
let publicJwk: Record<string, unknown>;
let discoveryUp = true;
let tokenRefusal: string | undefined;
const codes = new Map<
  string,
  { subject: string; nonce: string; name: string }
>();
let config: AppConfig;
let app: Application;

beforeAll(async () => {
  const pair = await generateKeyPair("RS256");
  signingKey = pair.privateKey;
  publicJwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: "sign-in-flow",
    use: "sig",
    alg: "RS256"
  };
  server = createServer(async (incoming, outgoing) => {
    const json = (status: number, body: unknown) => {
      outgoing.writeHead(status, { "content-type": "application/json" });
      outgoing.end(JSON.stringify(body));
    };
    if (incoming.url === "/.well-known/openid-configuration") {
      if (!discoveryUp) return json(503, {});
      return json(200, {
        issuer: ISSUER,
        authorization_endpoint: `${ISSUER}/auth`,
        token_endpoint: `${ISSUER}/token`,
        jwks_uri: `${ISSUER}/jwks`
      });
    }
    if (incoming.url === "/jwks") return json(200, { keys: [publicJwk] });
    if (incoming.url === "/token" && incoming.method === "POST") {
      if (tokenRefusal) return json(401, { error: tokenRefusal });
      let body = "";
      for await (const chunk of incoming) body += chunk.toString();
      const code = new URLSearchParams(body).get("code") ?? "";
      const grant = codes.get(code);
      codes.delete(code);
      if (!grant) return json(400, { error: "invalid_grant" });
      const idToken = await new SignJWT({
        name: grant.name,
        email: "sign-in-flow@example.test",
        nonce: grant.nonce
      })
        .setProtectedHeader({ alg: "RS256", kid: "sign-in-flow" })
        .setIssuer(ISSUER)
        .setAudience("orderflow-sign-in-flow")
        .setSubject(grant.subject)
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(signingKey);
      return json(200, { id_token: idToken });
    }
    json(404, {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("no port");

  config = loadConfig({
    ...process.env,
    OIDC_ISSUER_URL: ISSUER,
    OIDC_INTERNAL_URL: `http://127.0.0.1:${address.port}`,
    OIDC_CLIENT_ID: "orderflow-sign-in-flow",
    WEB_ORIGIN: "http://localhost:5173"
  });
  const { createOidcSignInRouter } =
    await import("../src/http/routes/oidc-sign-in.js");
  const { correlationId } =
    await import("../src/http/middleware/correlation-id.js");
  const { errorHandler } =
    await import("../src/http/middleware/error-handler.js");
  app = express();
  app.use(cookieParser());
  app.use(correlationId);
  app.use("/api/v1", createOidcSignInRouter({ config }));
  app.use(errorHandler);
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

interface Started {
  state: string;
  nonce: string;
  cookie: string;
}

const BROWSER = "text/html,application/xhtml+xml,*/*;q=0.8";

async function start(portal: "staff" | "customer", returnTo = "/orders") {
  const response = await request(app)
    .get("/api/v1/auth/oidc/sign-in")
    .query({ portal, return_to: returnTo });
  expect(response.status).toBe(302);
  const location = new URL(response.headers.location ?? "");
  expect(location.origin).toBe(ISSUER);
  const state = location.searchParams.get("state") ?? "";
  const nonce = location.searchParams.get("nonce") ?? "";
  expect(location.searchParams.get("code_challenge_method")).toBe("S256");
  const setCookie = ([] as string[]).concat(
    response.headers["set-cookie"] ?? []
  );
  const stateCookie = setCookie.find((line) =>
    line.startsWith(`${config.SESSION_COOKIE_NAME}_state_`)
  );
  expect(stateCookie).toMatch(/HttpOnly/);
  expect(stateCookie).toMatch(/SameSite=Lax/);
  return {
    state,
    nonce,
    cookie: (stateCookie ?? "").split(";")[0] ?? ""
  } satisfies Started;
}

function issueCode(started: Started, subject: string, nonce = started.nonce) {
  const code = randomUUID();
  codes.set(code, { subject, nonce, name: "Sign-in Flow User" });
  return code;
}

function sessionCookieOf(response: request.Response): string | undefined {
  return ([] as string[])
    .concat(response.headers["set-cookie"] ?? [])
    .find(
      (line) =>
        line.startsWith(`${config.SESSION_COOKIE_NAME}=`) &&
        !line.includes("Expires=Thu, 01 Jan 1970")
    );
}

async function callback(started: Started, code: string, accept?: string) {
  const call = request(app)
    .get("/api/v1/auth/oidc/callback")
    .query({ code, state: started.state })
    .set("Cookie", started.cookie);
  return accept ? call.set("Accept", accept) : call;
}

/** The SIGN_IN_FAILED reason audited for one response (by correlation id). */
async function auditedFailure(
  response: request.Response
): Promise<string | undefined> {
  const { prisma } = await import("../src/db/prisma.js");
  const event = await prisma.auditEvent.findFirst({
    where: {
      eventType: "SIGN_IN_FAILED",
      correlationId: String(response.headers["x-correlation-id"])
    },
    select: { details: true }
  });
  return (event?.details as { reason?: string } | undefined)?.reason;
}

async function staffSubject(role: string): Promise<string> {
  const { prisma } = await import("../src/db/prisma.js");
  const subject = `sign-in-flow-${role}-${randomUUID()}`;
  await prisma.user.create({
    data: {
      oidcSubject: subject,
      name: "Sign-in flow staff",
      email: "staff-flow@example.test",
      userRoles: { create: { roleId: role } }
    }
  });
  return subject;
}

async function me(sessionCookie: string) {
  return request(await createTestApp())
    .get("/api/v1/me")
    .set("Cookie", sessionCookie.split(";")[0] ?? "");
}

describe("sign-in flow (SIGNIN-R)", () => {
  it("SIGNIN-R01 a seeded staff account completes the callback, gets an HttpOnly session and /me returns its role and /orders", async () => {
    for (const role of [
      "owner",
      "admin",
      "staff_picker_packer",
      "staff_inspector",
      "staff_full"
    ]) {
      const started = await start("staff");
      const response = await callback(
        started,
        issueCode(started, await staffSubject(role))
      );
      expect(response.status).toBe(302);
      expect(response.headers.location).toBe("http://localhost:5173/orders");
      const session = sessionCookieOf(response);
      expect(session).toMatch(/HttpOnly/);
      expect(session).toMatch(/SameSite=Lax/);
      const profile = await me(session ?? "");
      expect(profile.status).toBe(200);
      expect(profile.body.roles).toEqual([role]);
      expect(profile.body.landing_path).toBe("/orders");
    }
  });

  it("SIGNIN-R02 an unknown subject is provisioned as a customer only and lands on /shop", async () => {
    const started = await start("customer", "/checkout");
    const response = await callback(
      started,
      issueCode(started, `sign-in-flow-new-${randomUUID()}`)
    );
    expect(response.headers.location).toBe("http://localhost:5173/checkout");
    const profile = await me(sessionCookieOf(response) ?? "");
    expect(profile.body.roles).toEqual(["customer"]);
    expect(profile.body.landing_path).toBe("/shop");
  });

  it("SIGNIN-R03 two sign-ins started in one browser both complete (one state cookie per attempt)", async () => {
    const subject = await staffSubject("staff_full");
    const first = await start("staff");
    const second = await start("staff");
    expect(first.cookie.split("=")[0]).not.toBe(second.cookie.split("=")[0]);
    const both = `${first.cookie}; ${second.cookie}`;
    for (const attempt of [second, first]) {
      const response = await request(app)
        .get("/api/v1/auth/oidc/callback")
        .query({ code: issueCode(attempt, subject), state: attempt.state })
        .set("Cookie", both);
      expect(response.status).toBe(302);
      expect(sessionCookieOf(response)).toBeDefined();
    }
  });

  it("SIGNIN-R04 a state is good once: a replayed callback is refused and sets no session", async () => {
    const subject = await staffSubject("staff_full");
    const started = await start("staff");
    expect((await callback(started, issueCode(started, subject))).status).toBe(
      302
    );
    const replay = await callback(started, issueCode(started, subject));
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("INVALID_OIDC_STATE");
    expect(sessionCookieOf(replay)).toBeUndefined();
    expect(await auditedFailure(replay)).toBe("INVALID_STATE");
  });

  it("SIGNIN-R05 an expired sign-in is refused; a browser is sent back to its sign-in page with the code and a reference, an API client gets JSON", async () => {
    const subject = await staffSubject("staff_full");
    const realNow = Date.now();
    const late = realNow + (config.SIGN_IN_TIMEOUT_MINUTES * 60 + 1) * 1000;

    const staff = await start("staff");
    const spy = vi.spyOn(Date, "now").mockReturnValue(late);
    try {
      const browser = await callback(staff, issueCode(staff, subject), BROWSER);
      expect(browser.status).toBe(303);
      const target = new URL(browser.headers.location ?? "");
      expect(`${target.origin}${target.pathname}`).toBe(
        "http://localhost:5173/admin/sign-in"
      );
      expect(target.searchParams.get("sign_in_error")).toBe(
        "INVALID_OIDC_STATE"
      );
      expect(target.searchParams.get("ref")).toMatch(UUID);
      expect(sessionCookieOf(browser)).toBeUndefined();
    } finally {
      spy.mockRestore();
    }

    const customer = await start("customer", "/checkout");
    const again = vi.spyOn(Date, "now").mockReturnValue(late);
    try {
      const browser = await callback(
        customer,
        issueCode(customer, subject),
        BROWSER
      );
      const target = new URL(browser.headers.location ?? "");
      expect(target.pathname).toBe("/sign-in");
      expect(target.searchParams.get("return_to")).toBe("/checkout");
    } finally {
      again.mockRestore();
    }

    const api = await start("staff");
    const later = vi.spyOn(Date, "now").mockReturnValue(late);
    try {
      const response = await callback(api, issueCode(api, subject));
      expect(response.status).toBe(401);
      expect(Object.keys(response.body.error).sort()).toEqual([
        "code",
        "correlation_id",
        "message"
      ]);
      expect(response.body.error.code).toBe("INVALID_OIDC_STATE");
    } finally {
      later.mockRestore();
    }
  });

  it("SIGNIN-R06 a callback without this browser's state cookie is refused and audited", async () => {
    const started = await start("staff");
    const response = await request(app)
      .get("/api/v1/auth/oidc/callback")
      .query({ code: issueCode(started, "anyone"), state: started.state });
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_OIDC_STATE");
    expect(await auditedFailure(response)).toBe("INVALID_STATE");
  });

  it("SIGNIN-R07 an issuer error on the callback is audited and answered safely, not as a validation error", async () => {
    const started = await start("staff");
    const json = await request(app)
      .get("/api/v1/auth/oidc/callback")
      .query({ error: "access_denied", state: started.state })
      .set("Cookie", started.cookie);
    expect(json.status).toBe(401);
    expect(json.body.error.code).toBe("OIDC_SIGN_IN_NOT_COMPLETED");
    expect(await auditedFailure(json)).toBe("ISSUER_ERROR");

    const other = await start("staff");
    const browser = await request(app)
      .get("/api/v1/auth/oidc/callback")
      .query({ error: "login_required", state: other.state })
      .set("Cookie", other.cookie)
      .set("Accept", BROWSER);
    expect(browser.status).toBe(303);
    expect(new URL(browser.headers.location ?? "").pathname).toBe(
      "/admin/sign-in"
    );
  });

  it("SIGNIN-R08 an ID token with another nonce, or a code the issuer refuses, creates no session", async () => {
    const subject = await staffSubject("staff_full");
    const started = await start("staff");
    const wrongNonce = await callback(
      started,
      issueCode(started, subject, "another-nonce")
    );
    expect(wrongNonce.status).toBe(401);
    expect(wrongNonce.body.error.code).toBe("INVALID_ID_TOKEN");
    expect(sessionCookieOf(wrongNonce)).toBeUndefined();

    tokenRefusal = "invalid_client";
    try {
      const refusedStart = await start("staff");
      const refused = await callback(
        refusedStart,
        issueCode(refusedStart, subject)
      );
      expect(refused.status).toBe(401);
      expect(refused.body.error.code).toBe("INVALID_ID_TOKEN");
      expect(await auditedFailure(refused)).toBe("INVALID_ID_TOKEN");
    } finally {
      tokenRefusal = undefined;
    }
  });

  it("SIGNIN-R09 an issuer that was down at the first attempt works on the next one without restarting the API", async () => {
    // A fresh router, so its discovery document has never been fetched.
    const { createOidcSignInRouter } =
      await import("../src/http/routes/oidc-sign-in.js");
    const { correlationId } =
      await import("../src/http/middleware/correlation-id.js");
    const { errorHandler } =
      await import("../src/http/middleware/error-handler.js");
    const fresh = express();
    fresh.use(cookieParser());
    fresh.use(correlationId);
    fresh.use("/api/v1", createOidcSignInRouter({ config }));
    fresh.use(errorHandler);

    discoveryUp = false;
    try {
      const down = await request(fresh)
        .get("/api/v1/auth/oidc/sign-in")
        .query({ portal: "staff", return_to: "/orders" });
      expect(down.status).toBe(503);
      expect(down.body.error.code).toBe("OIDC_UNAVAILABLE");
      const browser = await request(fresh)
        .get("/api/v1/auth/oidc/sign-in")
        .query({ portal: "staff", return_to: "/orders" })
        .set("Accept", BROWSER);
      expect(browser.status).toBe(303);
      const target = new URL(browser.headers.location ?? "");
      expect(target.pathname).toBe("/admin/sign-in");
      expect(target.searchParams.get("sign_in_error")).toBe("OIDC_UNAVAILABLE");
    } finally {
      discoveryUp = true;
    }
    const up = await request(fresh)
      .get("/api/v1/auth/oidc/sign-in")
      .query({ portal: "staff", return_to: "/orders" });
    expect(up.status).toBe(302);
    expect(new URL(up.headers.location ?? "").origin).toBe(ISSUER);
  });
});

describe("sign-in rate limit (SIGNIN-L)", () => {
  it("SIGNIN-L01 past the limit an API client gets 429 TOO_MANY_SIGN_IN_ATTEMPTS and a browser is sent to its sign-in page", async () => {
    const { config: appConfig } = await import("../src/config.js");
    // A fresh app has a fresh limiter. An invalid return_to answers at once
    // without calling the issuer, and still counts as an attempt.
    const limited = await createTestApp();
    for (let i = 0; i < appConfig.AUTH_RATE_LIMIT_PER_15_MIN; i += 1) {
      const response = await request(limited)
        .get("/api/v1/auth/oidc/sign-in")
        .query({ portal: "staff", return_to: "//elsewhere" });
      expect(response.status).toBe(400);
    }
    const json = await request(limited)
      .get("/api/v1/auth/oidc/sign-in")
      .query({ portal: "staff", return_to: "/orders" });
    expect(json.status).toBe(429);
    expect(json.body.error.code).toBe("TOO_MANY_SIGN_IN_ATTEMPTS");
    expect(json.body.error.correlation_id).toMatch(UUID);
    const browser = await request(limited)
      .get("/api/v1/auth/oidc/sign-in")
      .query({ portal: "staff", return_to: "/orders" })
      .set("Accept", BROWSER);
    expect(browser.status).toBe(303);
    const target = new URL(browser.headers.location ?? "");
    expect(target.origin).toBe(new URL(appConfig.WEB_ORIGIN).origin);
    expect(target.pathname).toBe("/admin/sign-in");
    expect(target.searchParams.get("sign_in_error")).toBe(
      "TOO_MANY_SIGN_IN_ATTEMPTS"
    );
  });
});

describe("sign-in configuration (SIGNIN-K)", () => {
  const base = { ...process.env };

  it("SIGNIN-K01 defaults: the session cookie keeps its documented name and a sign-in may take ten minutes", () => {
    const parsed = loadConfig({
      ...base,
      SESSION_COOKIE_NAME: undefined,
      SIGN_IN_TIMEOUT_MINUTES: undefined
    });
    expect(parsed.SESSION_COOKIE_NAME).toBe("orderflow_session");
    expect(parsed.SIGN_IN_TIMEOUT_MINUTES).toBe(10);
    expect(
      loadConfig({ ...base, SESSION_COOKIE_NAME: "orderflow_session_iso" })
        .SESSION_COOKIE_NAME
    ).toBe("orderflow_session_iso");
  });

  it("SIGNIN-K02 invalid values stop startup naming the setting, never the value", () => {
    for (const bad of [
      { SESSION_COOKIE_NAME: "bad name;" },
      { SIGN_IN_TIMEOUT_MINUTES: "0" },
      { OIDC_ISSUER_URL: "not a url" },
      { SESSION_SECRET: "too-short" }
    ]) {
      let message = "";
      try {
        loadConfig({ ...base, ...bad });
      } catch (error) {
        message = error instanceof Error ? error.message : "";
      }
      const [key, value] = Object.entries(bad)[0] ?? ["", ""];
      expect(message).toContain(key);
      expect(message).not.toContain(value);
    }
  });

  it("SIGNIN-K04 Docker Compose gives the API and the mock issuer the same sign-in settings, and passes the env file's sign-in rate limit", async () => {
    const { execFileSync } = await import("node:child_process");
    const { readFile } = await import("node:fs/promises");
    const resolved = JSON.parse(
      execFileSync(
        "docker",
        ["compose", "--env-file", ".env.example", "config", "--format", "json"],
        { encoding: "utf8", env: { PATH: process.env.PATH ?? "" } }
      )
    ) as {
      services: Record<string, { environment: Record<string, string> }>;
      volumes: Record<string, unknown>;
    };
    const api = resolved.services.api?.environment ?? {};
    const issuer = resolved.services["mock-oidc"]?.environment ?? {};
    expect(issuer.MOCK_OIDC_ISSUER_URL).toBe(api.OIDC_ISSUER_URL);
    for (const key of [
      "OIDC_CLIENT_ID",
      "OIDC_CLIENT_SECRET",
      "OIDC_REDIRECT_URI",
      "WEB_ORIGIN",
      "SIGN_IN_TIMEOUT_MINUTES"
    ]) {
      expect(issuer[key], key).toBe(api[key]);
    }
    expect(issuer.MOCK_OIDC_ACCOUNT_STORE).toBe("/data/accounts.json");
    expect(Object.keys(resolved.volumes)).toContain("mock-oidc-data");
    const example = await readFile(".env.example", "utf8");
    const limit = /^AUTH_RATE_LIMIT_PER_15_MIN=(\d+)$/m.exec(example)?.[1];
    expect(limit).toBeDefined();
    expect(api.AUTH_RATE_LIMIT_PER_15_MIN).toBe(limit);
  });

  it("SIGNIN-K03 placeholder secrets are refused in production", () => {
    expect(() =>
      loadConfig({
        ...base,
        NODE_ENV: "production",
        SESSION_COOKIE_SECURE: "true",
        WEB_ORIGIN: "https://shop.example.test",
        OIDC_ISSUER_URL: "https://issuer.example.test",
        OIDC_REDIRECT_URI: "https://api.example.test/api/v1/auth/oidc/callback",
        SESSION_SECRET: `replace-${"x".repeat(32)}`
      })
    ).toThrow(/SESSION_SECRET: A placeholder/);
  });
});
