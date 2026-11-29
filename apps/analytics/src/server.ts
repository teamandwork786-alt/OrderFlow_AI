import pg from "pg";
import { createAnalyticsApp } from "./app.js";
import { loadConfig } from "./config.js";
import { logger } from "./logger.js";

const config = loadConfig();
const pool = new pg.Pool({
  connectionString: config.DATABASE_URL_READONLY,
  max: 5
});
const app = createAnalyticsApp({
  db: pool,
  internalSecret: config.INTERNAL_SERVICE_SECRET
});
const server = app.listen(config.ANALYTICS_PORT, "0.0.0.0", () => {
  logger.info({ port: config.ANALYTICS_PORT }, "analytics listening");
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
  });
}
