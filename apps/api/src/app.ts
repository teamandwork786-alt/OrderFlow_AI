import express, {
  type Application,
  type NextFunction,
  type Request,
  type Response
} from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { PermissionKeySchema } from "@orderflow/shared";
import { config } from "./config.js";
import { prisma } from "./db/prisma.js";
import { DomainError } from "./modules/errors/domain-error.js";
import { logger } from "./observability/logger.js";
import { correlationId } from "./http/middleware/correlation-id.js";
import { errorHandler } from "./http/middleware/error-handler.js";
import { requirePermission } from "./http/middleware/require-permission.js";
import { requireSession } from "./http/middleware/require-session.js";
import {
  signInPageUrl,
  wantsSignInPage
} from "./http/middleware/sign-in-redirect.js";
import { createAdminRouter } from "./http/routes/admin.js";
import { createAuthRouter } from "./http/routes/auth.js";
import { createMyOrdersRouter } from "./http/routes/my-orders.js";
import { createOrdersRouter } from "./http/routes/orders.js";
import {
  createPaymentsRouter,
  createPaymentWebhookRouter
} from "./http/routes/payments.js";
import { createPaymentAdapter } from "./integrations/payment/index.js";
import { createSettingsRouter } from "./http/routes/settings.js";
import { createUploadsRouter } from "./http/routes/uploads.js";
import { createReportsRouter } from "./http/routes/reports.js";
import { createRefundsRouter } from "./http/routes/refunds.js";
import { createStockRouter } from "./http/routes/stock.js";
import { createAddressRequestsRouter } from "./http/routes/address-requests.js";
import { createStorefrontRouter } from "./http/routes/storefront.js";

export interface AppOptions {
  /** Test seam: overrides PAYMENT_ADAPTER (an explicit undefined means none). */
  paymentAdapter?: "mock" | undefined;
}

export function createApp(options: AppOptions = {}): Application {
  const paymentAdapter = createPaymentAdapter({
    adapter:
      "paymentAdapter" in options
        ? options.paymentAdapter
        : config.PAYMENT_ADAPTER,
    secret: config.PAYMENT_WEBHOOK_SECRET
  });
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: config.WEB_ORIGIN, credentials: true }));
  app.use(cookieParser());
  app.use(correlationId);
  app.use((request, response, next) => {
    response.on("finish", () => {
      logger.info(
        {
          correlation_id: response.locals.correlationId,
          method: request.method,
          status: response.statusCode
        },
        "http request completed"
      );
    });
    next();
  });
  // The signed webhook reads the raw body, so it is mounted before the JSON parser.
  if (paymentAdapter) {
    app.use("/api/v1", createPaymentWebhookRouter(paymentAdapter));
  }
  app.use(express.json({ limit: "100kb" }));

  const healthLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-8",
    legacyHeaders: false
  });
  app.use("/health", healthLimiter);
  // Keep the callback's expected redirect separate from sign-in attempt limits.
  app.use("/api/v1/auth/oidc/sign-in", createOidcRateLimiter("sign-in"));
  app.use("/api/v1/auth/oidc/callback", createOidcRateLimiter("callback"));

  app.get("/health", async (_request, response) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      response.status(200).json({ status: "ok", database: "ok" });
    } catch {
      logger.error(
        { correlation_id: response.locals.correlationId },
        "health database check failed"
      );
      response
        .status(503)
        .json({ status: "degraded", database: "unavailable" });
    }
  });

  app.use("/api/v1", createAuthRouter({ config }));
  app.use("/api/v1", createStorefrontRouter());
  app.use("/api/v1", createOrdersRouter());
  app.use("/api/v1", createPaymentsRouter(paymentAdapter));
  app.use(
    "/api/v1",
    createAdminRouter({ paymentAdapter: paymentAdapter ? "mock" : undefined })
  );
  app.use("/api/v1", createStockRouter());
  app.use("/api/v1", createRefundsRouter());
  app.use("/api/v1", createReportsRouter());
  app.use("/api/v1", createAddressRequestsRouter());
  app.use("/api/v1", createSettingsRouter());
  app.use(createUploadsRouter());
  app.use("/api/v1", createMyOrdersRouter());

  if (config.NODE_ENV === "test") {
    app.get(
      "/api/v1/test/permissions/:permission",
      requireSession,
      (request: Request, response: Response, next: NextFunction) => {
        const permission = PermissionKeySchema.safeParse(
          request.params.permission
        );
        if (!permission.success) {
          next(new DomainError("NOT_FOUND", "Route was not found.", 404));
          return;
        }
        void requirePermission(permission.data)(request, response, next);
      },
      (_request, response) => {
        response.json({ authorized: true });
      }
    );
  }

  app.use((_request, _response, next) => {
    next(new DomainError("NOT_FOUND", "Route was not found.", 404));
  });
  app.use(errorHandler);
  return app;
}

function createOidcRateLimiter(stage: "sign-in" | "callback") {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.AUTH_RATE_LIMIT_PER_15_MIN,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    // A browser is sent back to its sign-in page with a message instead of a
    // bare "Too many requests" page; API clients get the usual JSON error.
    handler: (request, response) => {
      const correlationId: string = response.locals.correlationId;
      logger.warn(
        { correlation_id: correlationId, stage },
        "sign-in rate limit reached"
      );
      const code = "TOO_MANY_SIGN_IN_ATTEMPTS";
      if (wantsSignInPage(request)) {
        const portal = request.query.portal === "staff" ? "staff" : "customer";
        response.redirect(
          303,
          signInPageUrl(config, portal, code, correlationId)
        );
        return;
      }
      response.status(429).json({
        error: {
          code,
          message: "Too many sign-in attempts. Please try again later.",
          correlation_id: correlationId
        }
      });
    }
  });
}
