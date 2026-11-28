import { Router } from "express";
import { UpdateOperationsSettingsBodySchema } from "@orderflow/shared";
import { requireCsrf } from "../middleware/require-csrf.js";
import { requirePermission } from "../middleware/require-permission.js";
import { requireSession } from "../middleware/require-session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  getOperationsSettings,
  updateOperationsSettings
} from "../../modules/settings/index.js";

export function createSettingsRouter(): Router {
  const router = Router();
  router.get(
    "/settings",
    requireSession,
    requirePermission("system.manage"),
    async (_request, response) => {
      response.json(await getOperationsSettings());
    }
  );
  router.patch(
    "/settings/operations",
    requireSession,
    requireCsrf,
    requirePermission("system.manage"),
    async (request, response) => {
      const context = response.locals.authenticated;
      if (!context) {
        throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
      }
      const body = UpdateOperationsSettingsBodySchema.parse(request.body);
      response.json(
        await updateOperationsSettings(
          context.actor,
          body,
          response.locals.correlationId
        )
      );
    }
  );
  return router;
}
