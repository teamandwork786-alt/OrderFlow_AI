import { Router, type Response } from "express";
import {
  PaidOutsideBodySchema,
  RefundQuerySchema,
  ReviewRefundBodySchema,
  SubmitRefundBodySchema
} from "@orderflow/shared";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  listRefundApplications,
  recordPaidOutside,
  reviewRefundApplication,
  submitRefundApplication
} from "../../modules/refunds/index.js";

function authenticated(response: Response) {
  const context = response.locals.authenticated;
  if (!context) {
    throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
  }
  return context;
}

/**
 * Manual refund applications (PRD FR-11). There is no route that issues,
 * returns or moves money: these four only record and review.
 */
export function createRefundsRouter(): Router {
  const router = Router();

  router.post(
    "/orders/:id/refund-applications",
    requireSession,
    requireCsrf,
    requirePermission("refund.apply"),
    async (request, response) => {
      const body = SubmitRefundBodySchema.parse(request.body);
      response
        .status(201)
        .json(
          await submitRefundApplication(
            authenticated(response).actor,
            String(request.params.id),
            body,
            response.locals.correlationId
          )
        );
    }
  );

  router.get(
    "/refund-applications",
    requireSession,
    requirePermission("refund.read"),
    async (request, response) => {
      const query = RefundQuerySchema.parse(request.query);
      const { items, total } = await listRefundApplications(query);
      response.json({
        items,
        page: query.page,
        page_size: query.page_size,
        total
      });
    }
  );

  router.post(
    "/refund-applications/:id/review",
    requireSession,
    requireCsrf,
    requirePermission("refund.review"),
    async (request, response) => {
      const body = ReviewRefundBodySchema.parse(request.body);
      response.json(
        await reviewRefundApplication(
          authenticated(response).actor,
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/refund-applications/:id/paid-outside",
    requireSession,
    requireCsrf,
    requirePermission("refund.review"),
    async (request, response) => {
      const body = PaidOutsideBodySchema.parse(request.body);
      response.json(
        await recordPaidOutside(
          authenticated(response).actor,
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  return router;
}
