import { Router } from "express";
import {
  CONTENT_TYPE_BY_EXTENSION,
  IMAGE_FILE_PATTERN,
  productsUploadDir
} from "../../modules/products/index.js";
import { DomainError } from "../../modules/errors/domain-error.js";

/**
 * Read-only product photos. The path comes only from a name that matches the
 * server-generated pattern, so nothing else on disk can be reached.
 */
export function createUploadsRouter(): Router {
  const router = Router();
  router.get("/uploads/products/:fileName", (request, response, next) => {
    const name = String(request.params.fileName);
    const extension = name.split(".").pop() ?? "";
    const contentType = CONTENT_TYPE_BY_EXTENSION[extension];
    if (!IMAGE_FILE_PATTERN.test(name) || !contentType) {
      next(new DomainError("NOT_FOUND", "Route was not found.", 404));
      return;
    }
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    response.setHeader("Cache-Control", "public, max-age=86400, immutable");
    response.type(contentType);
    response.sendFile(
      name,
      { root: productsUploadDir(), dotfiles: "deny", index: false },
      (error) => {
        if (error) {
          response.removeHeader("Content-Type");
          next(new DomainError("NOT_FOUND", "Route was not found.", 404));
        }
      }
    );
  });
  return router;
}
