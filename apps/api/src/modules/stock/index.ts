import { Prisma } from "@prisma/client";

/**
 * Stock-hold decisions live only in this module (AGENTS 5.14, PRD FR-15).
 * A hold is active only while a request is `PENDING` and `expires_at` is in
 * the future, judged by the database clock when reading. Nothing ever updates
 * a row on a timer: a lapsed request simply stops counting, and the next write
 * on it (a review or a new report) records `EXPIRED`.
 *
 * This module imports no other module, so order creation and the storefront
 * can ask it without a cycle. The report and review workflow is in
 * `stock-requests`.
 */

/** Held right now? */
export async function isHeld(
  transaction: Prisma.TransactionClient,
  productId: string
): Promise<boolean> {
  return (await heldProductIds(transaction, [productId])).has(productId);
}

/** The subset of the given products that is held right now. */
export async function heldProductIds(
  transaction: Prisma.TransactionClient,
  productIds: readonly string[]
): Promise<Set<string>> {
  if (productIds.length === 0) return new Set();
  const rows = await transaction.$queryRaw<Array<{ product_id: string }>>`
    SELECT DISTINCT product_id FROM product_stock_requests
     WHERE status = 'PENDING' AND expires_at > now()
       AND product_id IN (${Prisma.join(
         productIds.map((id) => Prisma.sql`${id}::uuid`)
       )})`;
  return new Set(rows.map((row) => row.product_id));
}

export type StockState = "OK" | "HELD" | "OUT_OF_STOCK";

/** The state of each product, for the lines of an order a staff member reads. */
export async function stockStates(
  transaction: Prisma.TransactionClient,
  productIds: readonly string[]
): Promise<Map<string, StockState>> {
  const states = new Map<string, StockState>();
  if (productIds.length === 0) return states;
  const held = await heldProductIds(transaction, productIds);
  const rows = await transaction.$queryRaw<
    Array<{ id: string; availability: string }>
  >`SELECT id, availability FROM products
     WHERE id IN (${Prisma.join(productIds.map((id) => Prisma.sql`${id}::uuid`))})`;
  for (const row of rows) {
    states.set(
      row.id,
      row.availability === "OUT_OF_STOCK"
        ? "OUT_OF_STOCK"
        : held.has(row.id)
          ? "HELD"
          : "OK"
    );
  }
  return states;
}

/**
 * STOCK_ISSUE (FR-03, scenario 58), Owner and Admin only: a paid or preparing
 * order that contains a product that is out of stock or held. It clears itself
 * when the product is back in stock and no hold is active. Callers alias the
 * orders table as `o`.
 */
export const STOCK_ISSUE_SQL = Prisma.sql`(
  o.lifecycle_status IN ('PAID', 'PREPARING')
  AND EXISTS (
    SELECT 1 FROM order_items oi
      JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = o.id
       AND (p.availability = 'OUT_OF_STOCK'
            OR EXISTS (
              SELECT 1 FROM product_stock_requests r
               WHERE r.product_id = p.id AND r.status = 'PENDING'
                 AND r.expires_at > now()))))`;
