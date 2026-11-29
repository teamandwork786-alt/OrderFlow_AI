import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import pino from "pino";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fileAccountStore,
  memoryAccountStore,
  type AccountStore
} from "../src/account-store.js";
import { createPresetAccounts, type MockAccount } from "../src/accounts.js";
import { createMockOidcApp } from "../src/app.js";
import { loadMockOidcConfig } from "../src/config.js";
import { hashPassword } from "../src/password.js";

const DEMO_PASSWORD = "demo-password-for-tests";
const config = loadMockOidcConfig({
  NODE_ENV: "test",
  MOCK_OIDC_ISSUER_URL: "http://127.0.0.1:4999",
  MOCK_OIDC_DEMO_PASSWORD: DEMO_PASSWORD,
  OIDC_CLIENT_ID: "orderflow-test",
  OIDC_CLIENT_SECRET: "client-secret-for-tests",
  OIDC_REDIRECT_URI: "http://127.0.0.1:3999/api/v1/auth/oidc/callback",
  OIDC_COOKIE_SECRET: randomBytes(32).toString("base64url"),
  WEB_ORIGIN: "http://127.0.0.1:5999"
});
const REFERENCE = /Reference: [0-9a-f-]{36}/;

let demoHash = "";
let decoyHash = "";
const logLines: string[] = [];
const directories: string[] = [];

beforeAll(async () => {
  demoHash = await hashPassword(DEMO_PASSWORD);
  decoyHash = await hashPassword("decoy");
});
afterAll(async () => {
  for (const directory of directories) {
    await rm(directory, { recursive: true, force: true });
  }
});

function issuer(
  store: AccountStore = memoryAccountStore(),
  extra: MockAccount[] = []
) {
  const accounts = createPresetAccounts("demo-owner", demoHash);
  for (const account of extra) accounts.set(account.subject, account);
  const logger = pino(
    { level: "info" },
    new Writable({
      write(chunk: Buffer, _encoding, done) {
        logLines.push(chunk.toString());
        done();
      }
    })
  );
  const { app } = createMockOidcApp({
    config,
    accounts,
    store,
    logger,
    decoyHash
  });
  return { app, accounts };
}

function pathOf(location: string | undefined): string {
  if (!location) throw new Error("redirect without a location");
  const url = new URL(location, config.MOCK_OIDC_ISSUER_URL);
  return `${url.pathname}${url.search}`;
}

/** Starts an authorization request and returns the login page path. */
async function startSignIn(
  agent: ReturnType<typeof request.agent>,
  portal: "staff" | "customer",
  mode?: "sign-in" | "sign-up"
) {
  const verifier = randomBytes(32).toString("base64url");
  const response = await agent.get("/auth").query({
    client_id: config.OIDC_CLIENT_ID,
    redirect_uri: config.OIDC_REDIRECT_URI,
    response_type: "code",
    scope: "openid profile email",
    state: "state-value",
    nonce: "nonce-value",
    prompt: "login",
    // The API asks for these claims the same way (oidc-adapter.ts).
    claims: JSON.stringify({
      id_token: { name: { essential: true }, email: { essential: true } }
    }),
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
    portal,
    ...(mode ? { mode } : {})
  });
  expect(response.status).toBe(303);
  return { interaction: pathOf(response.headers.location), verifier };
}

/** Follows the issuer's redirects until it sends the browser to the API. */
async function followToCallback(
  agent: ReturnType<typeof request.agent>,
  first: request.Response
): Promise<URL> {
  let response = first;
  for (let hop = 0; hop < 8; hop += 1) {
    const location = response.headers.location;
    if (location?.startsWith(config.OIDC_REDIRECT_URI))
      return new URL(location);
    response = await agent.get(pathOf(location));
  }
  throw new Error("the issuer never redirected to the callback");
}

async function exchange(
  agent: ReturnType<typeof request.agent>,
  code: string,
  verifier: string
) {
  return agent
    .post("/token")
    .auth(config.OIDC_CLIENT_ID, config.OIDC_CLIENT_SECRET)
    .type("form")
    .send({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.OIDC_REDIRECT_URI,
      code_verifier: verifier
    });
}

function claimsOf(idToken: string): Record<string, unknown> {
  const payload = idToken.split(".")[1] ?? "";
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

function logsSince(mark: number): string {
  return logLines.slice(mark).join("");
}

describe("mock OIDC issuer over HTTP", () => {
  it("SIGNIN-M01 a preset staff account signs in with the configured password; the code exchanges for an ID token with its subject and the nonce", async () => {
    const mark = logLines.length;
    const { app } = issuer();
    const agent = request.agent(app);
    const { interaction, verifier } = await startSignIn(agent, "staff");
    const page = await agent.get(interaction);
    expect(page.status).toBe(200);
    expect(page.text).toContain("OrderFlow Operations");

    const login = await agent
      .post(`${interaction}/login`)
      .type("form")
      .send({ email: "OWNER@example.com", password: DEMO_PASSWORD });
    const callback = await followToCallback(agent, login);
    expect(callback.searchParams.get("state")).toBe("state-value");
    const code = callback.searchParams.get("code") ?? "";
    const token = await exchange(agent, code, verifier);
    expect(token.status).toBe(200);
    expect(claimsOf(token.body.id_token)).toMatchObject({
      sub: "demo-owner",
      nonce: "nonce-value",
      email: "owner@example.com"
    });
    // A code is single-use: a replay is refused.
    expect((await exchange(agent, code, verifier)).status).toBe(400);

    const logs = logsSince(mark);
    expect(logs).toContain("mock OIDC sign-in accepted");
    expect(logs).not.toMatch(/owner@example\.com|OWNER@example/i);
    expect(logs).not.toContain(DEMO_PASSWORD);
    expect(logs).not.toContain(code);
  });

  it("SIGNIN-M02 wrong password, unknown email and wrong portal are refused alike for the user and logged by category only", async () => {
    const customer: MockAccount = {
      subject: "customer-2b5d2b9e-6f5a-4c1e-9d1b-7a2f3c4d5e6f",
      name: "Created Customer",
      email: "created@example.test",
      passwordHash: await hashPassword("created-password"),
      kind: "customer",
      preset: false
    };
    const { app } = issuer(memoryAccountStore(), [customer]);
    const cases = [
      {
        email: "picker@example.com",
        password: "not-it",
        refusal: "wrong_password"
      },
      {
        email: "nobody@example.com",
        password: DEMO_PASSWORD,
        refusal: "unknown_account"
      },
      {
        email: "created@example.test",
        password: "created-password",
        refusal: "not_allowed_in_portal"
      }
    ];
    for (const attempt of cases) {
      const mark = logLines.length;
      const agent = request.agent(app);
      const { interaction } = await startSignIn(agent, "staff");
      const response = await agent
        .post(`${interaction}/login`)
        .type("form")
        .send({ email: attempt.email, password: attempt.password });
      expect(response.status).toBe(401);
      expect(response.text).toContain("Sign-in failed.");
      expect(response.headers.location).toBeUndefined();
      const logs = logsSince(mark);
      expect(logs).toContain(`"refusal":"${attempt.refusal}"`);
      expect(logs).not.toContain(attempt.email);
      expect(logs).not.toContain(attempt.password);
    }
  });

  it("SIGNIN-M03 an unknown, expired or already used sign-in page answers 400 with a neutral page and a way back, not 500", async () => {
    const mark = logLines.length;
    const { app } = issuer();
    const agent = request.agent(app);
    for (const response of [
      await agent.get("/interaction/aaaaaaaaaaaaaaaaaaaaa"),
      await agent
        .post("/interaction/aaaaaaaaaaaaaaaaaaaaa/login")
        .type("form")
        .send({ email: "owner@example.com", password: DEMO_PASSWORD })
    ]) {
      expect(response.status).toBe(400);
      expect(response.text).toContain("This sign-in page has expired");
      expect(response.text).toContain(`href="${config.WEB_ORIGIN}"`);
      expect(response.text).toMatch(REFERENCE);
      expect(response.text).not.toMatch(/stack|Error:|at .*\.js/);
    }
    // Used once: after the issuer has resumed it, the page cannot sign in again.
    const { interaction } = await startSignIn(agent, "staff");
    const first = await agent
      .post(`${interaction}/login`)
      .type("form")
      .send({ email: "owner@example.com", password: DEMO_PASSWORD });
    await followToCallback(agent, first);
    const again = await agent
      .post(`${interaction}/login`)
      .type("form")
      .send({ email: "owner@example.com", password: DEMO_PASSWORD });
    expect(again.status).toBe(400);
    expect(again.text).toContain("This sign-in page has expired");
    expect(logsSince(mark)).toContain('"error_name":"SessionNotFound"');
  });

  it("SIGNIN-M04 a created customer account is saved, survives an issuer restart and signs in again with the chosen password", async () => {
    const directory = await mkdtemp(join(tmpdir(), "mock-oidc-app-"));
    directories.push(directory);
    const store = fileAccountStore(join(directory, "accounts.json"));
    const first = issuer(store);
    const agent = request.agent(first.app);
    const { interaction } = await startSignIn(agent, "customer", "sign-up");
    const created = await agent
      .post(`${interaction}/create-account`)
      .type("form")
      .send({
        name: "Restart Customer",
        email: "restart@example.test",
        password: "chosen-password"
      });
    const callback = await followToCallback(agent, created);
    expect(callback.searchParams.get("code")).toBeTruthy();

    // "Restart": a new issuer process that loads the same file.
    const stored = await fileAccountStore(
      join(directory, "accounts.json")
    ).load();
    expect(stored.map((account) => account.email)).toEqual([
      "restart@example.test"
    ]);
    const second = issuer(memoryAccountStore(), stored);
    const again = request.agent(second.app);
    const next = await startSignIn(again, "customer", "sign-in");
    const login = await again
      .post(`${next.interaction}/login`)
      .type("form")
      .send({ email: "restart@example.test", password: "chosen-password" });
    const token = await exchange(
      again,
      (await followToCallback(again, login)).searchParams.get("code") ?? "",
      next.verifier
    );
    expect(claimsOf(token.body.id_token).sub).toBe(stored[0]?.subject);

    // The same email cannot be registered twice, even after the restart.
    const duplicate = await startSignIn(again, "customer", "sign-up");
    const refused = await again
      .post(`${duplicate.interaction}/create-account`)
      .type("form")
      .send({
        name: "Someone Else",
        email: "restart@example.test",
        password: "other-password"
      });
    expect(refused.status).toBe(400);
  });

  it("SIGNIN-M05 an account that could not be saved is not created", async () => {
    const failing: AccountStore = {
      kind: "file",
      load: async () => [],
      save: async () => {
        throw new Error("disk full");
      }
    };
    const { app, accounts } = issuer(failing);
    const agent = request.agent(app);
    const { interaction } = await startSignIn(agent, "customer", "sign-up");
    const response = await agent
      .post(`${interaction}/create-account`)
      .type("form")
      .send({
        name: "Unsaved Customer",
        email: "unsaved@example.test",
        password: "unsaved-password"
      });
    expect(response.status).toBe(500);
    expect(response.text).toContain("Sign-in could not be completed");
    expect(response.text).not.toContain("disk full");
    expect(
      [...accounts.values()].some(
        (item) => item.email === "unsaved@example.test"
      )
    ).toBe(false);
  });

  it("SIGNIN-M06 a request with a redirect URI the issuer does not know gets a neutral page naming the setting to check", async () => {
    const { app } = issuer();
    const response = await request(app)
      .get("/auth")
      .query({
        client_id: config.OIDC_CLIENT_ID,
        redirect_uri: "http://127.0.0.1:3999/somewhere-else",
        response_type: "code",
        scope: "openid",
        code_challenge: "x".repeat(43),
        code_challenge_method: "S256"
      });
    expect(response.status).toBe(400);
    expect(response.text).toContain("Sign-in could not start");
    expect(response.text).toContain("OIDC_REDIRECT_URI");
    expect(response.text).toMatch(REFERENCE);
  });
});
