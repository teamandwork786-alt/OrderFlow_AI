import { Prisma } from "@prisma/client";
import type { StorefrontProduct } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { getDeliveryCharge } from "../settings/index.js";
import { heldProductIds } from "../stock/index.js";
import { imagePath } from "./admin.js";

export {
  addProductImages,
  createProduct,
  listAdminProducts,
  updateProduct,
  updateProductImage
} from "./admin.js";
export {
  IMAGE_FILE_PATTERN,
  CONTENT_TYPE_BY_EXTENSION,
  parseImageUpload,
  productsUploadDir,
  uploadedFiles
} from "./images.js";

export interface LockedProduct {
  id: string;
  sku: string;
  title: string;
  pricePkr: Prisma.Decimal;
  availability: string;
}

export async function listStorefrontProducts(): Promise<{
  items: StorefrontProduct[];
  deliveryCharge: string;
}> {
  return prisma.$transaction(async (transaction) => {
    const rows = await transaction.product.findMany({
      where: { availability: { not: "HIDDEN" } },
      orderBy: [{ category: "asc" }, { title: "asc" }],
      include: {
        images: {
          where: { isActive: true },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, fileName: true }
        }
      }
    });
    const deliveryCharge = (await getDeliveryCharge(transaction)).toFixed(2);
    const held = await heldProductIds(
      transaction,
      rows.map((row) => row.id)
    );
    const items = rows.map((row) => ({
      id: row.id,
      sku: row.sku,
      title: row.title,
      description: row.description,
      category: row.category,
      finish: row.finish,
      dimensions_cm: row.dimensionsCm,
      dimensions_in: row.dimensionsIn,
      badge: row.badge,
      price: row.pricePkr.toFixed(2),
      availability:
        row.availability === "AVAILABLE"
          ? ("AVAILABLE" as const)
          : ("OUT_OF_STOCK" as const),
      is_held: held.has(row.id),
      images: row.images.map((image) => ({
        id: image.id,
        path: imagePath(image.fileName)
      }))
    }));
    return { items, deliveryCharge };
  });
}

/** Reads products with a shared row lock so a concurrent report cannot race. */
export async function lockProductsForShare(
  transaction: Prisma.TransactionClient,
  productIds: readonly string[]
): Promise<LockedProduct[]> {
  if (productIds.length === 0) return [];
  const rows = await transaction.$queryRaw<
    Array<{
      id: string;
      sku: string;
      title: string;
      price_pkr: Prisma.Decimal;
      availability: string;
    }>
  >`SELECT id, sku, title, price_pkr, availability
      FROM products
     WHERE id IN (${Prisma.join(productIds.map((id) => Prisma.sql`${id}::uuid`))})
       FOR SHARE`;
  return rows.map((row) => ({
    id: row.id,
    sku: row.sku,
    title: row.title,
    pricePkr: new Prisma.Decimal(row.price_pkr),
    availability: row.availability
  }));
}
