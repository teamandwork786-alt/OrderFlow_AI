import { describe, expect, it } from "vitest";
import { loadMockOidcConfig, placeholderKeys } from "../src/config.js";
import {
  hashPassword,
  isPasswordHash,
  verifyPassword
} from "../src/password.js";

const valid = {
  NODE_ENV: "development",
  MOCK_OIDC_ISSUER_URL: "http://localhost:4000",
  MOCK_OIDC_DEMO_PASSWORD: "a-demo-password",
  OIDC_CLIENT_ID: "orderflow-web",
  OIDC_CLIENT_SECRET: "client-secret-value",
  OIDC_REDIRECT_URI: "http://localhost:3000/api/v1/auth/oidc/callback",
  OIDC_COOKIE_SECRET: "c".repeat(32),
  WEB_ORIGIN: "http://localhost:5173"
};

describe("mock OIDC configuration", () => {
  it("SIGNIN-C01 accepts a complete development setup with the documented defaults", () => {
    const config = loadMockOidcConfig(valid);
    expect(config.SIGN_IN_TIMEOUT_MINUTES).toBe(10);
    expect(config.BOOTSTRAP_OWNER_SUBJECT).toBe("demo-owner");
    expect(config.MOCK_OIDC_ACCOUNT_STORE).toBeUndefined();
  });

  it("SIGNIN-C02 a missing or invalid setting stops startup and names the setting, never a value", () => {
    const { MOCK_OIDC_DEMO_PASSWORD: _password, ...missing } = valid;
    void _password;
    expect(() => loadMockOidcConfig(missing)).toThrow(
      /MOCK_OIDC_DEMO_PASSWORD/
    );
    const short = { ...valid, MOCK_OIDC_DEMO_PASSWORD: "short" };
    expect(() => loadMockOidcConfig(short)).toThrow(/MOCK_OIDC_DEMO_PASSWORD/);
    let message = "";
    try {
      loadMockOidcConfig({ ...short, OIDC_CLIENT_SECRET: "" });
    } catch (error) {
      message = error instanceof Error ? error.message : "";
    }
    expect(message).toContain("OIDC_CLIENT_SECRET");
    expect(message).toContain("MOCK_OIDC_DEMO_PASSWORD");
    expect(message).not.toContain("short");
    expect(message).not.toContain(valid.OIDC_COOKIE_SECRET);
    const noOrigin = { ...valid, WEB_ORIGIN: undefined };
    expect(() => loadMockOidcConfig(noOrigin)).toThrow(/WEB_ORIGIN/);
  });

  it("SIGNIN-C03 refuses a redirect URI that points at the web app instead of the API callback", () => {
    expect(() =>
      loadMockOidcConfig({
        ...valid,
        OIDC_REDIRECT_URI: "http://localhost:5173/callback"
      })
    ).toThrow(/OIDC_REDIRECT_URI/);
  });

  it("SIGNIN-C04 placeholder secrets: reported by name in development, refused in production", () => {
    const placeholder = {
      ...valid,
      MOCK_OIDC_DEMO_PASSWORD: "replace-with-a-demo-password",
      OIDC_COOKIE_SECRET: `replace-${"x".repeat(32)}`
    };
    expect(placeholderKeys(loadMockOidcConfig(placeholder))).toEqual([
      "MOCK_OIDC_DEMO_PASSWORD",
      "OIDC_COOKIE_SECRET"
    ]);
    expect(() =>
      loadMockOidcConfig({ ...placeholder, NODE_ENV: "production" })
    ).toThrow(/placeholder/);
  });
});

describe("mock OIDC password hashes", () => {
  it("SIGNIN-P01 a hash verifies only its own password and never contains it", async () => {
    const hash = await hashPassword("correct horse");
    expect(isPasswordHash(hash)).toBe(true);
    expect(hash).not.toContain("correct horse");
    expect(await verifyPassword("correct horse", hash)).toBe(true);
    expect(await verifyPassword("correct horse ", hash)).toBe(false);
    expect(await verifyPassword("", hash)).toBe(false);
    expect(await verifyPassword(undefined, hash)).toBe(false);
    expect(await hashPassword("correct horse")).not.toBe(hash);
  });

  it("SIGNIN-P02 a malformed stored hash never verifies", async () => {
    for (const stored of ["", "plain-text", "scrypt$1$1$1$x$y"]) {
      expect(await verifyPassword("anything", stored)).toBe(false);
    }
  });
});
