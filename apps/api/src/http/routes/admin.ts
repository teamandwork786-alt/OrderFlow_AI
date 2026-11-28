import { Router } from "express";
import { z } from "zod";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { listEmailOutbox } from "../../modules/email/index.js";

const PagingSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

/** Admin & Health routes. Each carries its own permission key. */
export function createAdminRouter(): Router {
  const router = Router();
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
  return router;
}
