import { Router, type Response } from "express";
import {
  AddressChangeQuerySchema,
  ApplyAddressChangeBodySchema,
  DeclineAddressChangeBodySchema
} from "@orderflow/shared";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  applyAddressChangeRequest,
  declineAddressChangeRequest,
  listAddressChangeRequests,
  listOrderAddressChangeRequests
} from "../../modules/address-requests/index.js";

function authenticated(response: Response) {
  const context = response.locals.authenticated;
  if (!context) {
    throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
  }
  return context;
}

/** The Owner and Admin side of address change requests (PRD FR-04). */
export function createAddressRequestsRouter(): Router {
  const router = Router();

  router.get(
    "/address-change-requests",
    requireSession,
    requirePermission("order.address.update"),
    async (request, response) => {
      const query = AddressChangeQuerySchema.parse(request.query);
      const { items, total } = await listAddressChangeRequests(
        query.status,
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

  router.get(
    "/orders/:id/address-change-requests",
    requireSession,
    requirePermission("order.address.update"),
    async (request, response) => {
      const { actor } = authenticated(response);
      const items = await listOrderAddressChangeRequests(
        actor,
        String(request.params.id)
      );
      if (!items) {
        throw new DomainError("NOT_FOUND", "Order was not found.", 404);
      }
      response.json({ items });
    }
  );

  router.post(
    "/orders/:id/address-change-requests/:requestId/apply",
    requireSession,
    requireCsrf,
    requirePermission("order.address.update"),
    async (request, response) => {
      const body = ApplyAddressChangeBodySchema.parse(request.body);
      response.json(
        await applyAddressChangeRequest(
          authenticated(response).actor,
          String(request.params.id),
          String(request.params.requestId),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/orders/:id/address-change-requests/:requestId/decline",
    requireSession,
    requireCsrf,
    requirePermission("order.address.update"),
    async (request, response) => {
      const body = DeclineAddressChangeBodySchema.parse(request.body);
      response.json(
        await declineAddressChangeRequest(
          authenticated(response).actor,
          String(request.params.id),
          String(request.params.requestId),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  return router;
}
