import { createHash, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";

/**
 * Compares two secrets in constant time. Both sides are hashed first, so the
 * comparison always works on 32 bytes whatever the lengths are.
 */
export function secretsMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Refuses any request without the right `X-Internal-Secret` header (401). */
export function requireInternalSecret(expected: string) {
  return (request: Request, response: Response, next: NextFunction): void => {
    const provided = request.header("x-internal-secret");
    if (typeof provided !== "string" || !secretsMatch(provided, expected)) {
      response.status(401).json({
        error: {
          code: "UNAUTHENTICATED",
          message: "A valid internal service secret is required."
        }
      });
      return;
    }
    next();
  };
}
