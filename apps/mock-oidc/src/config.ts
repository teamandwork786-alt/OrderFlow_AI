import { z } from "zod";

/** Values in `.env.example` start with this; they are not real secrets. */
export const PLACEHOLDER_PREFIX = "replace-";

const EnvironmentSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    MOCK_OIDC_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    MOCK_OIDC_ISSUER_URL: z.url(),
    // The password of every preset demo account (PRD 2.4: demo credentials
    // are environment values, never source code).
    MOCK_OIDC_DEMO_PASSWORD: z.string().min(8).max(200),
    OIDC_CLIENT_ID: z.string().min(1),
    OIDC_CLIENT_SECRET: z.string().min(1),
    OIDC_REDIRECT_URI: z.url(),
    OIDC_COOKIE_SECRET: z.string().min(32),
    BOOTSTRAP_OWNER_SUBJECT: z.string().min(1).default("demo-owner"),
    // Where "Back to OrderFlow" links point after an expired sign-in page.
    WEB_ORIGIN: z.url(),
    // Must equal the API's value so the two sides expire a sign-in together.
    SIGN_IN_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    // A file path keeps created accounts across restarts and rebuilds. Unset
    // keeps them in memory only (lost on restart); a warning says so.
    MOCK_OIDC_ACCOUNT_STORE: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(1).optional()
    )
  })
  .superRefine((config, context) => {
    if (new URL(config.OIDC_REDIRECT_URI).origin === config.WEB_ORIGIN) {
      context.addIssue({
        code: "custom",
        path: ["OIDC_REDIRECT_URI"],
        message:
          "OIDC_REDIRECT_URI must be the API callback, not the web origin."
      });
    }
    if (config.NODE_ENV === "production") {
      for (const key of placeholderKeys(config)) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: "A placeholder from .env.example is not allowed here."
        });
      }
    }
  });

export type MockOidcConfig = z.infer<typeof EnvironmentSchema>;

const SECRET_KEYS = [
  "MOCK_OIDC_DEMO_PASSWORD",
  "OIDC_CLIENT_SECRET",
  "OIDC_COOKIE_SECRET"
] as const;

/** Names (never values) of settings still on an `.env.example` placeholder. */
export function placeholderKeys(
  config: Pick<MockOidcConfig, (typeof SECRET_KEYS)[number]>
): string[] {
  return SECRET_KEYS.filter((key) =>
    config[key].startsWith(PLACEHOLDER_PREFIX)
  );
}

/**
 * Parses the environment. A missing or invalid value stops the process with
 * the names of the settings at fault and the rule each broke, never a value.
 */
export function loadMockOidcConfig(
  environment: NodeJS.ProcessEnv = process.env
): MockOidcConfig {
  const parsed = EnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`
    );
    throw new Error(`Invalid mock OIDC configuration: ${problems.join("; ")}`);
  }
  return parsed.data;
}
