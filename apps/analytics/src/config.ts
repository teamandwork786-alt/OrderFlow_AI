import { z } from "zod";

const EnvironmentSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  ANALYTICS_PORT: z.coerce.number().int().min(1).max(65535).default(4100),
  // The read-only role: it can select from the four reporting views and
  // nothing else (migration 0014_reporting_views).
  DATABASE_URL_READONLY: z.url(),
  INTERNAL_SERVICE_SECRET: z.string().min(32)
});

export type AnalyticsConfig = z.infer<typeof EnvironmentSchema>;

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env
): AnalyticsConfig {
  const parsed = EnvironmentSchema.safeParse(environment);
  if (!parsed.success) {
    throw new Error(
      `Invalid analytics configuration: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`
    );
  }
  return parsed.data;
}
