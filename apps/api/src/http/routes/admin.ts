import { Router } from "express";
import { z } from "zod";
import {
  AdminUserQuerySchema,
  OfflineConflictQuerySchema,
  RoleChangeBodySchema,
  CreateProductBodySchema,
  UpdateProductBodySchema,
  UpdateProductImageBodySchema
} from "@orderflow/shared";
import { getAdminHealth } from "../../modules/health/index.js";
import { grantRole, listUsers, revokeRole } from "../../modules/users/index.js";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import { listEmailOutbox } from "../../modules/email/index.js";
import {
  listOfflineConflicts,
  reviewOfflineConflict
} from "../../modules/offline-sync/index.js";
import {
  addProductImages,
  createProduct,
  listAdminProducts,
  parseImageUpload,
  updateProduct,
  updateProductImage,
  uploadedFiles
} from "../../modules/products/index.js";

const PagingSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});
const IdSchema = z.uuid();

function actorOf(response: {
  locals: { authenticated?: { actor: { id: string; roles: string[] } } };
}) {
  const context = response.locals.authenticated;
  if (!context) {
    throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
  }
  return context.actor;
}

/** Admin & Health routes. Each carries its own permission key. */
export function createAdminRouter(
  options: { paymentAdapter?: "mock" | undefined } = {}
): Router {
  const router = Router();

  // Status panel (FR-14): counts, times and switch states only.
  router.get(
    "/admin/health",
    requireSession,
    requirePermission("system.manage"),
    async (_request, response) => {
      response
        .setHeader("Cache-Control", "no-store")
        .json(await getAdminHealth({ paymentAdapter: options.paymentAdapter }));
    }
  );

  // Users and roles (PRD 2.3, 2.4). Names and emails are shown only to those
  // who hold `users.manage`, and are never written to a log.
  router.get(
    "/admin/users",
    requireSession,
    requirePermission("users.manage"),
    async (request, response) => {
      const query = AdminUserQuerySchema.parse(request.query);
      const { items, total } = await listUsers(query);
      response
        .setHeader("Cache-Control", "no-store")
        .json({ items, page: query.page, page_size: query.page_size, total });
    }
  );

  router.post(
    "/admin/users/:id/roles",
    requireSession,
    requireCsrf,
    requirePermission("users.manage"),
    async (request, response) => {
      const body = RoleChangeBodySchema.parse(request.body);
      response.json(
        await grantRole(
          actorOf(response),
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  router.post(
    "/admin/users/:id/roles/revoke",
    requireSession,
    requireCsrf,
    requirePermission("users.manage"),
    async (request, response) => {
      const body = RoleChangeBodySchema.parse(request.body);
      response.json(
        await revokeRole(
          actorOf(response),
          String(request.params.id),
          body,
          response.locals.correlationId
        )
      );
    }
  );

  router.get(
    "/admin/email-outbox",
    requireSession,
    requirePermission("system.manage"),
    async (request, response) => {
      const paging = PagingSchema.parse(request.query);
      const { items, total } = await listEmailOutbox(
        paging.page,
        paging.page_size
      );
      response.json({
        items,
        page: paging.page,
        page_size: paging.page_size,
        total
      });
    }
  );

  // Offline sync issues (FR-07): rejected queued actions awaiting review.
  router.get(
    "/admin/offline-conflicts",
    requireSession,
    requirePermission("system.manage"),
    async (request, response) => {
      const query = OfflineConflictQuerySchema.parse(request.query);
      const { items, total } = await listOfflineConflicts(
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

  router.post(
    "/admin/offline-conflicts/:id/review",
    requireSession,
    requireCsrf,
    requirePermission("system.manage"),
    async (request, response) => {
      response.json(
        await reviewOfflineConflict(
          actorOf(response),
          String(request.params.id),
          response.locals.correlationId
        )
      );
    }
  );

  router.get(
    "/admin/products",
    requireSession,
    requirePermission("products.manage"),
    async (request, response) => {
      const paging = PagingSchema.parse(request.query);
      const { items, total } = await listAdminProducts(
        paging.page,
        paging.page_size
      );
      response.json({
        items,
        page: paging.page,
        page_size: paging.page_size,
        total
      });
    }
  );

  router.post(
    "/admin/products",
    requireSession,
    requireCsrf,
    requirePermission("products.manage"),
    async (request, response) => {
      const body = CreateProductBodySchema.parse(request.body);
      const product = await createProduct(
        actorOf(response),
        body,
        response.locals.correlationId
      );
      response.status(201).json(product);
    }
  );

  router.patch(
    "/admin/products/:id",
    requireSession,
    requireCsrf,
    requirePermission("products.manage"),
    async (request, response) => {
      const id = parseId(request.params.id);
      const body = UpdateProductBodySchema.parse(request.body);
      const product = await updateProduct(
        actorOf(response),
        id,
        body,
        response.locals.correlationId
      );
      response.json(product);
    }
  );

  // Authentication, CSRF and permission run before the multipart parser so an
  // unauthorised caller's upload is never read.
  router.post(
    "/admin/products/:id/images",
    requireSession,
    requireCsrf,
    requirePermission("products.manage"),
    parseImageUpload,
    async (request, response) => {
      const id = parseId(request.params.id);
      const items = await addProductImages(
        actorOf(response),
        id,
        uploadedFiles(request),
        response.locals.correlationId
      );
      response.status(201).json({ items });
    }
  );

  router.patch(
    "/admin/products/:id/images/:imageId",
    requireSession,
    requireCsrf,
    requirePermission("products.manage"),
    async (request, response) => {
      const id = parseId(request.params.id);
      const imageId = parseId(request.params.imageId);
      const body = UpdateProductImageBodySchema.parse(request.body);
      const image = await updateProductImage(
        actorOf(response),
        id,
        imageId,
        body,
        response.locals.correlationId
      );
      response.json(image);
    }
  );

  return router;
}

function parseId(value: unknown): string {
  const parsed = IdSchema.safeParse(value);
  if (!parsed.success) {
    throw new DomainError("NOT_FOUND", "Route was not found.", 404);
  }
  return parsed.data;
}
