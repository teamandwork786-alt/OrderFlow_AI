import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type { AdminProduct, ProductImage } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  processImage,
  removeImageFiles,
  writeImageFile,
  type ImageType,
  type ProcessedImage
} from "./images.js";

interface Actor {
  id: string;
}

const MAX_ACTIVE_IMAGES = 10;

const imageSelect = {
  id: true,
  fileName: true,
  contentType: true,
  byteSize: true,
  sortOrder: true,
  isActive: true
} satisfies Prisma.ProductImageSelect;

const productSelect = {
  id: true,
  sku: true,
  title: true,
  description: true,
  category: true,
  finish: true,
  dimensionsCm: true,
  dimensionsIn: true,
  badge: true,
  pricePkr: true,
  availability: true,
  createdAt: true,
  updatedAt: true,
  images: {
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: imageSelect
  }
} satisfies Prisma.ProductSelect;

type ImageRow = Prisma.ProductImageGetPayload<{ select: typeof imageSelect }>;
type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

export function imagePath(fileName: string): string {
  return `/uploads/products/${fileName}`;
}

function toImage(row: ImageRow): ProductImage {
  return {
    id: row.id,
    path: imagePath(row.fileName),
    content_type: row.contentType as ImageType,
    byte_size: row.byteSize,
    sort_order: row.sortOrder,
    is_active: row.isActive
  };
}

function toProduct(row: ProductRow): AdminProduct {
  return {
    id: row.id,
    sku: row.sku,
    title: row.title,
    description: row.description,
    category: row.category,
    finish: row.finish,
    dimensions_cm: row.dimensionsCm,
    dimensions_in: row.dimensionsIn,
    badge: row.badge,
    price_pkr: row.pricePkr.toFixed(2),
    availability: row.availability as AdminProduct["availability"],
    images: row.images.map(toImage),
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString()
  };
}

export async function listAdminProducts(
  page: number,
  pageSize: number
): Promise<{ items: AdminProduct[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.product.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: productSelect
    }),
    prisma.product.count()
  ]);
  return { items: rows.map(toProduct), total };
}

export interface NewProduct {
  title: string;
  description: string;
  price_pkr: string;
  availability: string;
  category: string;
  finish: string;
  dimensions_cm: string;
  dimensions_in: string;
  badge: string | null;
}

function generateSku(): string {
  return `ADM-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export async function createProduct(
  actor: Actor,
  input: NewProduct,
  correlationId: string
): Promise<AdminProduct> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(async (transaction) => {
        const created = await transaction.product.create({
          data: {
            sku: generateSku(),
            title: input.title,
            description: input.description,
            category: input.category,
            finish: input.finish,
            dimensionsCm: input.dimensions_cm,
            dimensionsIn: input.dimensions_in,
            badge: input.badge,
            pricePkr: new Prisma.Decimal(input.price_pkr),
            availability: input.availability
          },
          select: productSelect
        });
        await createAuditEvent(transaction, {
          eventType: "PRODUCT_CREATED",
          actorType: "USER",
          actorId: actor.id,
          details: { product_id: created.id, sku: created.sku },
          correlationId
        });
        return toProduct(created);
      });
    } catch (error) {
      const duplicateSku =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002";
      if (!duplicateSku || attempt === 2) throw error;
    }
  }
  throw new Error("Product could not be created.");
}

export type ProductChanges = {
  [K in keyof NewProduct]?: NewProduct[K] | undefined;
};

export async function updateProduct(
  actor: Actor,
  productId: string,
  input: ProductChanges,
  correlationId: string
): Promise<AdminProduct> {
  const data: Prisma.ProductUpdateInput = { updatedAt: new Date() };
  const fields: string[] = [];
  const copy = <K extends keyof ProductChanges>(
    key: K,
    apply: (value: NonNullable<ProductChanges[K]> | null) => void
  ) => {
    if (input[key] !== undefined) {
      apply(input[key] as NonNullable<ProductChanges[K]> | null);
      fields.push(key);
    }
  };
  copy("title", (value) => (data.title = String(value)));
  copy("description", (value) => (data.description = String(value)));
  copy("category", (value) => (data.category = String(value)));
  copy("finish", (value) => (data.finish = String(value)));
  copy("dimensions_cm", (value) => (data.dimensionsCm = String(value)));
  copy("dimensions_in", (value) => (data.dimensionsIn = String(value)));
  copy(
    "badge",
    (value) => (data.badge = value === null ? null : String(value))
  );
  copy(
    "price_pkr",
    (value) => (data.pricePkr = new Prisma.Decimal(String(value)))
  );
  copy("availability", (value) => (data.availability = String(value)));

  return prisma.$transaction(async (transaction) => {
    const exists = await transaction.product.findUnique({
      where: { id: productId },
      select: { id: true }
    });
    if (!exists) throw notFound();
    const updated = await transaction.product.update({
      where: { id: productId },
      data,
      select: productSelect
    });
    await createAuditEvent(transaction, {
      eventType: "PRODUCT_UPDATED",
      actorType: "USER",
      actorId: actor.id,
      details: { product_id: productId, fields },
      correlationId
    });
    return toProduct(updated);
  });
}

function notFound(): DomainError {
  return new DomainError("NOT_FOUND", "Product was not found.", 404);
}

/**
 * Stores uploaded photos. Re-encoding happens before the transaction; inside
 * it the product row is locked so two uploads cannot both pass the count.
 * Files written for a transaction that does not commit are removed.
 */
export async function addProductImages(
  actor: Actor,
  productId: string,
  uploads: readonly Buffer[],
  correlationId: string
): Promise<ProductImage[]> {
  const processed: ProcessedImage[] = [];
  for (const upload of uploads) processed.push(await processImage(upload));
  const written: string[] = [];
  try {
    return await prisma.$transaction(async (transaction) => {
      const locked = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM products WHERE id = ${productId}::uuid FOR UPDATE`;
      if (locked.length === 0) throw notFound();
      const active = await transaction.productImage.count({
        where: { productId, isActive: true }
      });
      if (active + processed.length > MAX_ACTIVE_IMAGES) {
        throw new DomainError(
          "IMAGE_LIMIT_REACHED",
          "A product can have at most 10 active photos. Deactivate one first.",
          422
        );
      }
      const last = await transaction.productImage.aggregate({
        where: { productId },
        _max: { sortOrder: true }
      });
      let sortOrder = (last._max.sortOrder ?? -1) + 1;
      const stored: ProductImage[] = [];
      for (const image of processed) {
        await writeImageFile(image);
        written.push(image.fileName);
        const row = await transaction.productImage.create({
          data: {
            productId,
            fileName: image.fileName,
            contentType: image.contentType,
            byteSize: image.bytes.length,
            sortOrder: sortOrder++,
            createdBy: actor.id
          },
          select: imageSelect
        });
        await createAuditEvent(transaction, {
          eventType: "PRODUCT_IMAGE_ADDED",
          actorType: "USER",
          actorId: actor.id,
          details: {
            product_id: productId,
            image_id: row.id,
            byte_size: row.byteSize
          },
          correlationId
        });
        stored.push(toImage(row));
      }
      return stored;
    });
  } catch (error) {
    await removeImageFiles(written);
    throw mapImageError(error);
  }
}

export async function updateProductImage(
  actor: Actor,
  productId: string,
  imageId: string,
  input: { is_active?: boolean | undefined; sort_order?: number | undefined },
  correlationId: string
): Promise<ProductImage> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const found = await transaction.productImage.findFirst({
        where: { id: imageId, productId },
        select: { id: true }
      });
      if (!found) {
        throw new DomainError("NOT_FOUND", "Photo was not found.", 404);
      }
      const row = await transaction.productImage.update({
        where: { id: imageId },
        data: {
          ...(input.is_active === undefined
            ? {}
            : { isActive: input.is_active }),
          ...(input.sort_order === undefined
            ? {}
            : { sortOrder: input.sort_order })
        },
        select: imageSelect
      });
      await createAuditEvent(transaction, {
        eventType: "PRODUCT_IMAGE_UPDATED",
        actorType: "USER",
        actorId: actor.id,
        details: {
          product_id: productId,
          image_id: imageId,
          is_active: row.isActive,
          sort_order: row.sortOrder
        },
        correlationId
      });
      return toImage(row);
    });
  } catch (error) {
    throw mapImageError(error);
  }
}

/** The database trigger is the last line of defence for the 10 photo limit. */
function mapImageError(error: unknown): unknown {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError ||
    error instanceof Prisma.PrismaClientUnknownRequestError
  ) {
    if (String(error.message).includes("at most 10 active images")) {
      return new DomainError(
        "IMAGE_LIMIT_REACHED",
        "A product can have at most 10 active photos. Deactivate one first.",
        422
      );
    }
  }
  return error;
}
