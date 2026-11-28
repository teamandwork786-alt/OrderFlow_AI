import { rateLimit } from "express-rate-limit";
import { config } from "../../config.js";
import { DomainError } from "../../modules/errors/domain-error.js";

/** The public tracking link is limited per IP, never per order or token. */
export function createTrackingRateLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: config.TRACKING_RATE_LIMIT_PER_MINUTE,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(
        new DomainError(
          "RATE_LIMITED",
          "Too many requests. Please try again shortly.",
          429
        )
      );
    }
  });
}
