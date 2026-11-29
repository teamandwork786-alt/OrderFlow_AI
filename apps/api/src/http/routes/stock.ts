import { Router, type Response } from "express";
import {
  DeclineStockRequestBodySchema,
  ReportOutOfStockBodySchema,
  StockRequestQuerySchema
} from "@orderflow/shared";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  approveStockRequest,
  declineStockRequest,
  listStockRequests,
  reportOutOfStock
} from "../../modules/stock-requests/index.js";

function authenticated(response: Response) {
  const context = response.locals.authenticated;
  if (!context) {
    throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
  }
  return context;
}

/** Stock availability requests (PRD FR-15). */
export function createStockRouter(): Router {
  const router = Router();

  router.post(
    "/products/:id/out-of-stock-requests",
    requireSession,
    requireCsrf,
    requirePermission("product.stock.report"),
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = ReportOutOfStockBodySchema.parse(request.body);
      response
        .status(201)
        .json(
          await reportOutOfStock(
            actor,
            String(request.params.id),
            body,
            response.locals.correlationId
          )
        );
    }
  );

  router.get(
    "/admin/out-of-stock-requests",
    requireSession,
    requirePermission("product.stock.review"),
    async (request, response) => {
      const query = StockRequestQuerySchema.parse(request.query);
      const { items, total } = await listStockRequests(
        query.view,
        query.page,
        query.page_size
      );
      response.json({
        items,
        page: query.page,
        page_size: query.page_size,
        total
      });
    }
  );

  router.post(
    "/admin/out-of-stock-requests/:id/approve",
    requireSession,
    requireCsrf,
    requirePermission("product.stock.review"),
    async (request, response) => {
      response.json(
        await approveStockRequest(
          authenticated(response).actor,
          String(request.params.id),
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/admin/out-of-stock-requests/:id/decline",
    requireSession,
    requireCsrf,
    requirePermission("product.stock.review"),
    async (request, response) => {
      const body = DeclineStockRequestBodySchema.parse(request.body);
      response.json(
        await declineStockRequest(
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
