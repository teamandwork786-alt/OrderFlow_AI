import { Router, type Response } from "express";
import {
  AddNoteBodySchema,
  CancelOrderBodySchema,
  ChecklistActionBodySchema,
  CreateOrderBodySchema,
  DeliverBodySchema,
  DispatchBodySchema,
  ManualOrderBodySchema,
  StaffOrderQuerySchema,
  hasPermission,
  OfflineSyncBodySchema
} from "@orderflow/shared";
import { createOrderRateLimiter } from "../middleware/order-rate-limit.js";
import { phoneSearchGuard } from "../middleware/phone-search.js";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import { changeChecklistStep } from "../../modules/checklist/index.js";
import { cancelOrder } from "../../modules/cancellation/index.js";
import { deliverOrder } from "../../modules/delivery/index.js";
import { dispatchOrder } from "../../modules/dispatch/index.js";
import { processOfflineSync } from "../../modules/offline-sync/index.js";
import { addOrderNote } from "../../modules/notes/index.js";
import {
  createManualOrder,
  createStorefrontOrder,
  getAttentionSummary,
  getOrderTimeline,
  getStageCounts,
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

  // Registered before /orders/:id so "attention" is not read as an id.
  router.get(
    "/orders/attention",
    requireSession,
    requirePermission("orders.read"),
    async (_request, response) => {
      const { actor } = authenticated(response);
      response.json(await getAttentionSummary(actor));
    }
  );

  router.get(
    "/orders/stage-counts",
    requireSession,
    requirePermission("orders.read"),
    async (_request, response) => {
      const { actor } = authenticated(response);
      response.json(await getStageCounts(actor));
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

  router.get(
    "/orders/:id/timeline",
    requireSession,
    requirePermission("orders.read"),
    async (request, response) => {
      const { actor } = authenticated(response);
      const timeline = await getOrderTimeline(actor, String(request.params.id));
      if (!timeline) {
        throw new DomainError("NOT_FOUND", "Order was not found.", 404);
      }
      response.json(timeline);
    }
  );

  // Complete or undo one checklist step (Slice 2A). The step permission, the
  // order state and the epoch are decided by the service under the row lock.
  router.post(
    "/orders/:id/checklist/:step/:action",
    requireSession,
    requirePermission("orders.read"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const step = Number(request.params.step);
      const action = request.params.action;
      if (action !== "complete" && action !== "undo") {
        throw new DomainError("NOT_FOUND", "Route was not found.", 404);
      }
      const body = ChecklistActionBodySchema.parse(request.body);
      response.json(
        await changeChecklistStep(
          actor,
          String(request.params.id),
          step,
          action,
          body,
          response.locals.correlationId
        )
      );
    }
  );

  // Dispatch (FR-06) and delivery (FR-08). Everything is decided by the
  // service under the order row lock.
  router.post(
    "/orders/:id/dispatch",
    requireSession,
    requirePermission("dispatch.create"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = DispatchBodySchema.parse(request.body);
      response.json(
        await dispatchOrder(
          actor,
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  // Offline sync (FR-07). Each queued item goes through the same service as
  // its online endpoint, in its own transaction; a rejection is per item.
  router.post(
    "/offline-sync",
    requireSession,
    requirePermission("orders.read"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = OfflineSyncBodySchema.parse(request.body);
      response.json(
        await processOfflineSync(
          actor,
          body.items,
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/orders/:id/deliver",
    requireSession,
    requirePermission("delivery.confirm"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = DeliverBodySchema.parse(request.body);
      response.json(
        await deliverOrder(
          actor,
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  // Cancellation before dispatch (FR-09). Owner and Admin only.
  router.post(
    "/orders/:id/cancel",
    requireSession,
    requirePermission("order.cancel"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = CancelOrderBodySchema.parse(request.body);
      response.json(
        await cancelOrder(
          actor,
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/orders/:id/notes",
    requireSession,
    requirePermission("order.exception.record"),
    requireCsrf,
    async (request, response) => {
      const { actor } = authenticated(response);
      const body = AddNoteBodySchema.parse(request.body);
      response
        .status(201)
        .json(
          await addOrderNote(
            actor,
            String(request.params.id),
            body,
            response.locals.correlationId
          )
        );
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
