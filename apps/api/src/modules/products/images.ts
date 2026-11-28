import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { NextFunction, Request, Response } from "express";
import multer, { MulterError } from "multer";
import sharp from "sharp";
import { config } from "../../config.js";
import { DomainError } from "../errors/domain-error.js";

/**
 * Product photo handling (AGENTS 5.11, architecture 10.12). Only the
 * products module touches uploads. The declared type and the uploaded name
 * are ignored: the type comes from the first bytes, the name from a UUID.
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_FILES_PER_REQUEST = 5;
const MAX_INPUT_PIXELS = 50_000_000;

export type ImageType = "image/jpeg" | "image/png" | "image/webp";

const EXTENSIONS: Record<ImageType, "jpg" | "png" | "webp"> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
};

export const CONTENT_TYPE_BY_EXTENSION: Record<string, ImageType> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp"
};

export const IMAGE_FILE_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export function productsUploadDir(): string {
  return join(config.UPLOAD_DIR, "products");
}

export function detectImageType(bytes: Buffer): ImageType | null {
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("latin1") === "RIFF" &&
    bytes.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export interface ProcessedImage {
  fileName: string;
  contentType: ImageType;
  bytes: Buffer;
}

/** Decodes and re-encodes, which drops EXIF and location metadata. */
export async function processImage(upload: Buffer): Promise<ProcessedImage> {
  const contentType = detectImageType(upload);
  if (!contentType) throw unsupported();
  let bytes: Buffer;
  try {
    const pipeline = sharp(upload, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error"
    }).rotate();
    bytes =
      contentType === "image/jpeg"
        ? await pipeline.jpeg({ quality: 85 }).toBuffer()
        : contentType === "image/png"
          ? await pipeline.png().toBuffer()
          : await pipeline.webp({ quality: 85 }).toBuffer();
  } catch {
    throw unsupported();
  }
  if (bytes.length > MAX_IMAGE_BYTES) {
    throw new DomainError(
      "IMAGE_TOO_LARGE",
      "The image is larger than 5 MB.",
      413
    );
  }
  return {
    fileName: `${randomUUID()}.${EXTENSIONS[contentType]}`,
    contentType,
    bytes
  };
}

function unsupported(): DomainError {
  return new DomainError(
    "UNSUPPORTED_IMAGE_TYPE",
    "Only JPEG, PNG and WebP images are accepted.",
    415
  );
}

const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: MAX_FILES_PER_REQUEST,
    fields: 0
  }
}).array("images", MAX_FILES_PER_REQUEST);

/** Multipart parsing for the image route only; maps parser errors to codes. */
export function parseImageUpload(
  request: Request,
  response: Response,
  next: NextFunction
): void {
  parser(request, response, (error: unknown) => {
    if (!error) {
      next();
      return;
    }
    if (error instanceof MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        next(
          new DomainError(
            "IMAGE_TOO_LARGE",
            "The image is larger than 5 MB.",
            413
          )
        );
        return;
      }
      if (error.code === "LIMIT_FILE_COUNT") {
        next(
          new DomainError(
            "TOO_MANY_FILES",
            "Upload at most 5 photos at a time.",
            400
          )
        );
        return;
      }
    }
    next(
      new DomainError("VALIDATION_FAILED", "The upload could not be read.", 400)
    );
  });
}

export function uploadedFiles(request: Request): Buffer[] {
  const files = request.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "Choose at least one photo.",
      400
    );
  }
  return files.map((file) => file.buffer);
}

export async function writeImageFile(image: ProcessedImage): Promise<string> {
  await mkdir(productsUploadDir(), { recursive: true });
  await writeFile(join(productsUploadDir(), image.fileName), image.bytes, {
    flag: "wx"
  });
  return image.fileName;
}

/** Removes files written for an upload that did not commit. */
export async function removeImageFiles(
  fileNames: readonly string[]
): Promise<void> {
  await Promise.all(
    fileNames.map(async (name) => {
      try {
        await unlink(join(productsUploadDir(), name));
      } catch {
        // Nothing useful to do: the file may never have been written.
      }
    })
  );
}
