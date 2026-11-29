import { Router } from "express";
import { canPerformStep, landingPathForRoles } from "@orderflow/shared";
import type { AppConfig } from "../../config.js";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../../modules/audit/index.js";
import {
  csrfTokensMatch,
  sessionCookieOptions,
  sessionStore
} from "../../modules/auth/session.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import {
  getAdminStaffMode,
  getOfflineDispatchOverride
} from "../../modules/settings/index.js";
import { getUserIdentity } from "../../modules/users/service.js";
import { requireSession } from "../middleware/require-session.js";
import { createOidcSignInRouter } from "./oidc-sign-in.js";

interface AuthDependencies {
  config: AppConfig;
}

export function createAuthRouter({ config }: AuthDependencies): Router {
  const router = Router();
  router.use(createOidcSignInRouter({ config }));

  router.get("/auth/csrf", requireSession, (_request, response) => {
    const context = response.locals.authenticated;
    if (!context) {
      throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
    }
    response.json({ csrf_token: context.session.csrfToken });
  });

  router.post(
    "/auth/sign-out",
    requireSession,
    async (request, response, next) => {
      const context = response.locals.authenticated;
      if (!context) {
        next(new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401));
        return;
      }
      const csrfHeader = request.header("X-CSRF-Token");
      if (!csrfTokensMatch(context.session.csrfToken, csrfHeader)) {
        next(
          new DomainError(
            "CSRF_INVALID",
            "A valid CSRF token is required.",
            403
          )
        );
        return;
      }

      await prisma.$transaction(async (transaction) => {
        await createAuditEvent(transaction, {
          eventType: "SIGN_OUT",
          actorType: "USER",
          actorId: context.actor.id,
          details: { user_id: context.actor.id },
          correlationId: response.locals.correlationId
        });
      });
      const cookieValue: unknown =
        request.cookies?.[config.SESSION_COOKIE_NAME];
      if (typeof cookieValue === "string") sessionStore.delete(cookieValue);
      response.clearCookie(
        config.SESSION_COOKIE_NAME,
        sessionCookieOptions(config)
      );
      response.status(204).end();
    }
  );

  router.get("/me", requireSession, async (_request, response) => {
    const context = response.locals.authenticated;
    if (!context) {
      throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
    }
    const identity = await getUserIdentity(context.actor.id);
    if (!identity || identity.roles.length === 0) {
      throw new DomainError("UNAUTHENTICATED", "Sign-in is required.", 401);
    }

    const adminCanPerformStaffTasks = await getAdminStaffMode();
    const permissions = identity.permissions.filter(
      (permission) =>
        adminCanPerformStaffTasks ||
        !identity.roles.includes("admin") ||
        (permission !== "checklist.steps_1_2" &&
          permission !== "checklist.steps_3_5")
    );
    const allowedChecklistSteps = [1, 2, 3, 4, 5].filter((step) =>
      canPerformStep(identity.roles, step, adminCanPerformStaffTasks)
    );

    response.json({
      id: identity.id,
      name: identity.name,
      roles: identity.roles,
      permissions,
      allowed_checklist_steps: allowedChecklistSteps,
      flags: {
        admin_can_perform_staff_tasks: adminCanPerformStaffTasks,
        // Owner and Admin only. A stale true grants nothing: sync decides.
        allow_offline_dispatch_override:
          (identity.roles.includes("owner") ||
            identity.roles.includes("admin")) &&
          (await getOfflineDispatchOverride())
      },
      landing_path: landingPathForRoles(identity.roles)
    });
  });

  return router;
}
