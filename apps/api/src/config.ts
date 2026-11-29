import { z } from "zod";

/** Values in `.env.example` start with this; they are not real secrets. */
export const PLACEHOLDER_PREFIX = "replace-";

const EnvironmentSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.url(),
    WEB_ORIGIN: z.url(),
    OIDC_ISSUER_URL: z.url(),
    OIDC_INTERNAL_URL: z.url(),
    OIDC_CLIENT_ID: z.string().min(1),
    OIDC_CLIENT_SECRET: z.string().min(1),
    OIDC_REDIRECT_URI: z.url(),
    OIDC_SCOPES: z.string().default("openid profile email"),
    SESSION_SECRET: z.string().min(32),
    // Two stacks on one host (Docker and a second local stack) share browser
    // cookies, which are scoped by host, not port. A distinct name per stack
    // keeps signing in to one from signing the browser out of the other.
    SESSION_COOKIE_NAME: z
      .string()
      .regex(/^[A-Za-z0-9_]{1,48}$/)
      .default("orderflow_session"),
    // How long a started sign-in may take. The mock issuer uses the same value.
    SIGN_IN_TIMEOUT_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
    SESSION_COOKIE_SECURE: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
    EMAIL_ADAPTER: z.enum(["mock"]).default("mock"),
    // Unset means no payment gateway: the mock routes do not exist (AGENTS).
    // Docker Compose passes an unset variable as an empty string.
    PAYMENT_ADAPTER: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.enum(["mock"]).optional()
    ),
    PAYMENT_WEBHOOK_SECRET: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional()
    ),
    BAD_SIGNATURE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(10),
    PUBLIC_BASE_URL: z.url().optional(),
    AUTH_RATE_LIMIT_PER_15_MIN: z.coerce.number().int().min(1).default(20),
    PHONE_SEARCH_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(30),
    TRACKING_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(30),
    ORDER_RATE_LIMIT_PER_HOUR: z.coerce.number().int().min(1).default(10),
    UPLOAD_DIR: z.string().min(1).default("uploads"),
    // Slice 5B: the analytics service, reached only from this API with the
    // internal secret. Unset means reports answer 503 (never an error page).
    ANALYTICS_URL: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.url().optional()
    ),
    INTERNAL_SERVICE_SECRET: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional()
    )
  })
  .superRefine((config, context) => {
    if (config.NODE_ENV === "production") {
      for (const key of placeholderSettings(config)) {
        context.addIssue({
          code: "custom",
          path: [key],
          message: "A placeholder from .env.example is not allowed here."
        });
      }
    }
    if (config.PAYMENT_ADAPTER === "mock" && !config.PAYMENT_WEBHOOK_SECRET) {
      context.addIssue({
        code: "custom",
        path: ["PAYMENT_WEBHOOK_SECRET"],
        message: "The mock payment adapter needs PAYMENT_WEBHOOK_SECRET."
      });
    }
    if (
      config.NODE_ENV === "production" &&
      (!config.SESSION_COOKIE_SECURE ||
        new URL(config.WEB_ORIGIN).protocol !== "https:" ||
        new URL(config.OIDC_ISSUER_URL).protocol !== "https:" ||
        new URL(config.OIDC_REDIRECT_URI).protocol !== "https:")
    ) {
      context.addIssue({
        code: "custom",
        path: ["SESSION_COOKIE_SECURE"],
        message: "Production authentication requires HTTPS and secure cookies."
      });
    }
  });

export type AppConfig = z.infer<typeof EnvironmentSchema>;

const SECRET_SETTINGS = [
  "SESSION_SECRET",
  "OIDC_CLIENT_SECRET",
  "PAYMENT_WEBHOOK_SECRET",
  "INTERNAL_SERVICE_SECRET"
] as const;

/** Names (never values) of secrets still on an `.env.example` placeholder. */
export function placeholderSettings(
  config: Partial<Record<(typeof SECRET_SETTINGS)[number], string | undefined>>
): string[] {
  return SECRET_SETTINGS.filter((key) =>
    config[key]?.startsWith(PLACEHOLDER_PREFIX)
  );
}

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env
): AppConfig {
  const parsed = EnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    throw new Error(
      `Invalid API configuration: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`).join("; ")}`
    );
  }
  return parsed.data;
}

export const config = loadConfig();
