import { Router, type Response } from "express";
import {
  CreateOrderBodySchema,
  ManualOrderBodySchema,
  StaffOrderQuerySchema,
  hasPermission
} from "@orderflow/shared";
import { createOrderRateLimiter } from "../middleware/order-rate-limit.js";
import { phoneSearchGuard } from "../middleware/phone-search.js";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  createManualOrder,
  createStorefrontOrder,
  getStaffOrder,
  listStaffOrders
} from "../../modules/orders/index.js";

function authenticated(response: Response) {
  const context = response.locals.authenticated;
  if (!context) {
    throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
  }
  return context;
}

export function createOrdersRouter(): Router {
  const router = Router();

  // Staff queue and search (Slice 1E). The scope is applied in the query.
  router.get(
    "/orders",
    requireSession,
    requirePermission("orders.read"),
    phoneSearchGuard(),
    async (request, response) => {
      const { actor } = authenticated(response);
      const query = StaffOrderQuerySchema.parse(request.query);
      response.json(await listStaffOrders(actor, query));
    }
  );

  router.get(
    "/orders/:id",
    requireSession,
    requirePermission("orders.read"),
    async (request, response) => {
      const { actor } = authenticated(response);
      const order = await getStaffOrder(actor, String(request.params.id));
      if (!order) {
        throw new DomainError("NOT_FOUND", "Order was not found.", 404);
      }
      response.json(order);
    }
  );

  // One create route: customers place storefront orders, staff with
  // `orders.create` enter manual ones.
  router.post(
    "/orders",
    requireSession,
    requireCsrf,
    (_request, response, next) => {
      const { actor } = authenticated(response);
      if (
        hasPermission(actor.permissions, "orders.create") ||
        hasPermission(actor.permissions, "customer.order.create")
      ) {
        next();
        return;
      }
      // Reuse the standard 403 and audit for anyone else.
      void requirePermission("customer.order.create")(_request, response, next);
    },
    createOrderRateLimiter(),
    async (request, response) => {
      const { actor } = authenticated(response);
      if (hasPermission(actor.permissions, "orders.create")) {
        const body = ManualOrderBodySchema.parse(request.body);
        const created = await createManualOrder(
          actor,
          body,
          response.locals.correlationId
        );
        response.status(201).json(created);
        return;
      }
      const body = CreateOrderBodySchema.parse(request.body);
      const order = await createStorefrontOrder(
        actor,
        body,
        response.locals.correlationId
      );
      response.status(201).json(order);
    }
  );
  return router;
}
