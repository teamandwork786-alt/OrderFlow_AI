import { Router } from "express";
import { z } from "zod";
import { createTrackingRateLimiter } from "../middleware/tracking-rate-limit.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import { listStorefrontProducts } from "../../modules/products/index.js";
import { findStatusByToken } from "../../modules/tracking/index.js";

const StatusQuerySchema = z.object({ token: z.string().max(100).optional() });

export function createStorefrontRouter(): Router {
  const router = Router();
  router.get("/storefront/products", async (_request, response) => {
    const { items, deliveryCharge } = await listStorefrontProducts();
    response.json({ items, delivery_charge_pkr: deliveryCharge });
  });
  router.get(
    "/storefront/orders/:orderNumber",
    createTrackingRateLimiter(),
    async (request, response) => {
      const query = StatusQuerySchema.safeParse(request.query);
      const token = query.success ? (query.data.token ?? "") : "";
      const status = await findStatusByToken(
        String(request.params.orderNumber),
        token
      );
      if (!status) {
        throw new DomainError("NOT_FOUND", "Order status was not found.", 404);
      }
      response.setHeader("Referrer-Policy", "no-referrer");
      response.setHeader("Cache-Control", "no-store");
      response.json(status);
    }
  );
  return router;
}
