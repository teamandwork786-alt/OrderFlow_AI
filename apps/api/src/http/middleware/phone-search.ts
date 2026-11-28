import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { config } from "../../config.js";
import { DomainError } from "../../modules/errors/domain-error.js";
import { requirePermission } from "./require-permission.js";

/**
 * Guards the phone search on GET /orders (FR-03, D-25). Only requests that
 * carry a `phone` value are affected: they need `order.address.read` and are
 * limited per signed-in user. The typed number is never logged; the request
 * logger records method and status only.
 */
export function phoneSearchGuard() {
  const needsPermission = requirePermission("order.address.read");
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: config.PHONE_SEARCH_LIMIT_PER_MINUTE,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (_request, response: Response) =>
      String(response.locals.authenticated?.actor.id ?? "anonymous"),
    handler: (_request, _response, next) => {
      next(
        new DomainError(
          "RATE_LIMITED",
          "Too many phone searches. Please try again shortly.",
          429
        )
      );
    }
  });
  return (request: Request, response: Response, next: NextFunction) => {
    if (typeof request.query.phone !== "string") {
      next();
      return;
    }
    void needsPermission(request, response, (error?: unknown) => {
      if (error) {
        next(error);
        return;
      }
      void limiter(request, response, next);
    });
  };
}
