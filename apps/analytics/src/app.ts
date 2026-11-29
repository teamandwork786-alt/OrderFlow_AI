import express, { type Application, type ErrorRequestHandler } from "express";
import {
  DispatchPerformanceQuerySchema,
  RefundApplicantsQuerySchema
} from "@orderflow/shared";
import { ZodError } from "zod";
import { requireInternalSecret } from "./auth.js";
import type { Queryable } from "./db.js";
import { logger } from "./logger.js";
import { dispatchPerformance } from "./reports/dispatch-performance.js";
import { refundApplicants } from "./reports/refund-applicants.js";

export interface AnalyticsAppOptions {
  db: Queryable;
  internalSecret: string;
}

/**
 * The analytics service. It has no CORS, sets no cookies and is not published
 * on a host port: only the API reaches it, with the internal secret. Reads
 * come from the reporting views through the read-only role.
 */
export function createAnalyticsApp(options: AnalyticsAppOptions): Application {
  const app = express();
  app.disable("x-powered-by");

  // Liveness only. It touches nothing and reveals nothing.
  app.get("/health", (_request, response) => {
    response.json({ status: "ok" });
  });

  const internal = express.Router();
  internal.use(requireInternalSecret(options.internalSecret));

  internal.get("/reports/dispatch-performance", async (request, response) => {
    const query = DispatchPerformanceQuerySchema.parse(request.query);
    response.json(await dispatchPerformance(options.db, query));
  });

  internal.get("/reports/refund-applicants", async (request, response) => {
    const query = RefundApplicantsQuerySchema.parse(request.query);
    response.json(await refundApplicants(options.db, query));
  });

  app.use("/internal", internal);

  app.use((_request, response) => {
    response
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route was not found." } });
  });

  const errorHandler: ErrorRequestHandler = (
    error,
    request,
    response,
    _next
  ) => {
    void _next;
    if (error instanceof ZodError) {
      response.status(400).json({
        error: {
          code: "VALIDATION_FAILED",
          message: "Request validation failed."
        }
      });
      return;
    }
    logger.error(
      {
        correlation_id: request.header("x-correlation-id") ?? "unknown",
        error_name: error instanceof Error ? error.name : "UnknownError"
      },
      "analytics request failed"
    );
    response.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "The report could not be built."
      }
    });
  };
  app.use(errorHandler);
  return app;
}
