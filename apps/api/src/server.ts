import { createApp } from "./app.js";
import { config, placeholderSettings } from "./config.js";
import { prisma } from "./db/prisma.js";
import { OidcIssuerAdapter } from "./modules/auth/oidc-adapter.js";
import { logger } from "./observability/logger.js";

const app = createApp();
const server = app.listen(config.API_PORT, "0.0.0.0", () => {
  logger.info(
    {
      port: config.API_PORT,
      web_origin: config.WEB_ORIGIN,
      oidc_issuer: config.OIDC_ISSUER_URL,
      oidc_internal_url: config.OIDC_INTERNAL_URL,
      oidc_redirect_uri: config.OIDC_REDIRECT_URI,
      session_cookie_name: config.SESSION_COOKIE_NAME,
      sign_in_timeout_minutes: config.SIGN_IN_TIMEOUT_MINUTES
    },
    "api listening"
  );
  const placeholders = placeholderSettings(config);
  if (placeholders.length > 0) {
    logger.warn(
      { settings: placeholders },
      "api is using .env.example placeholder secrets (development only)"
    );
  }
  // A startup look at the issuer: the result is only logged (the adapter logs
  // the reason). Sign-in itself retries, so a late issuer is not fatal.
  void new OidcIssuerAdapter(config)
    .checkIssuer()
    .then(() => logger.info("OIDC issuer reachable"))
    .catch(() =>
      logger.warn("OIDC issuer not reachable at startup; sign-in will retry")
    );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      void prisma.$disconnect().then(() => process.exit(0));
    });
  });
}
