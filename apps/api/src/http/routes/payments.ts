import { randomUUID } from "node:crypto";
import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { ConfirmPaymentBodySchema } from "@orderflow/shared";
import { config } from "../../config.js";
import { prisma } from "../../db/prisma.js";
import {
  InvalidPayloadError,
  InvalidSignatureError,
  SIGNATURE_HEADER,
  signPayload,
  type PaymentAdapter
} from "../../integrations/payment/index.js";
import { getOwnOrderByNumber } from "../../modules/customers/index.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  confirmPaymentManually,
  handlePaymentWebhook,
  reviewPaymentEvent
} from "../../modules/payments/index.js";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";

function authenticated(response: express.Response) {
  const context = response.locals.authenticated;
  if (!context) {
    throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
  }
  return context;
}

/**
 * The signed provider webhook. Mounted before `express.json` because the
 * signature covers the exact raw bytes. It exists only when an adapter is
 * configured (PAYMENT_ADAPTER=mock), so otherwise it answers 404.
 */
export function createPaymentWebhookRouter(adapter: PaymentAdapter): Router {
  const router = Router();
  // Only failed requests count (bad signature or malformed body).
  const failureLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.BAD_SIGNATURE_LIMIT_PER_MINUTE,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(new DomainError("RATE_LIMITED", "Too many failed requests.", 429));
    }
  });
  router.post(
    "/webhooks/payments",
    failureLimiter,
    express.raw({ type: () => true, limit: "20kb" }),
    async (request, response) => {
      const raw = Buffer.isBuffer(request.body)
        ? request.body
        : Buffer.alloc(0);
      let event;
      try {
        event = adapter.verifyAndParse(raw, request.headers);
      } catch (error) {
        if (error instanceof InvalidSignatureError) {
          throw new DomainError(
            "INVALID_SIGNATURE",
            "The signature is not valid.",
            401
          );
        }
        if (error instanceof InvalidPayloadError) {
          throw new DomainError(
            "VALIDATION_FAILED",
            "The payment payload is not valid.",
            400
          );
        }
        throw error;
      }
      response
        .status(200)
        .json(
          await handlePaymentWebhook(
            adapter.provider,
            event,
            response.locals.correlationId
          )
        );
    }
  );
  return router;
}

/**
 * Staff payment routes, plus the demo gateway's "pay" action. The demo action
 * builds a signed event and sends it through the same verification and
 * handler as the webhook. It is only mounted with an adapter (scenario 30).
 */
export function createPaymentsRouter(adapter: PaymentAdapter | null): Router {
  const router = Router();

  router.post(
    "/orders/:id/confirm-payment",
    requireSession,
    requirePermission("payment.confirm"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = ConfirmPaymentBodySchema.parse(request.body);
      response.json(
        await confirmPaymentManually(
          actor,
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/admin/payment-events/:id/review",
    requireSession,
    requirePermission("system.manage"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      response.json(
        await reviewPaymentEvent(
          actor,
          String(request.params.id),
          response.locals.correlationId
        )
      );
    }
  );

  if (adapter) {
    router.post(
      "/mock-gateway/orders/:orderNumber/pay",
      requireSession,
      requirePermission("customer.order.read_own"),
      requireCsrf,
      async (request, response) => {
        const { actor } = authenticated(response);
        const order = await prisma.$transaction((transaction) =>
          getOwnOrderByNumber(
            transaction,
            actor.id,
            String(request.params.orderNumber)
          )
        );
        if (!order) {
          throw new DomainError("ORDER_NOT_FOUND", "Order not found.", 404);
        }
        if (order.lifecycle_status !== "PENDING_PAYMENT") {
          throw new DomainError(
            "ORDER_NOT_PAYABLE",
            "This order is not awaiting payment.",
            409
          );
        }
        const raw = Buffer.from(
          JSON.stringify({
            event_id: `mock_${randomUUID()}`,
            order_number: order.order_number,
            amount: order.total_pkr,
            currency: "PKR"
          })
        );
        const event = adapter.verifyAndParse(raw, {
          [SIGNATURE_HEADER]: signPayload(
            raw,
            config.PAYMENT_WEBHOOK_SECRET ?? ""
          )
        });
        response.json(
          await handlePaymentWebhook(
            adapter.provider,
            event,
            response.locals.correlationId
          )
        );
      }
    );
  }
  return router;
}
