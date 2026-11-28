import { timingSafeEqual } from "node:crypto";
import type { TrackingStatus } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";

const TOKEN_PATTERN = /^[0-9a-f]{32}$/;
const ORDER_NUMBER_PATTERN = /^OF-[0-9]{6,}$/;
const ABSENT_TOKEN = Buffer.alloc(32, "0");

/**
 * Status-only read for the emailed tracking link (PRD FR-01). It returns no
 * name, address, phone, item or price. A malformed token, a wrong token and
 * an unknown order number are indistinguishable to the caller (null).
 */
export async function findStatusByToken(
  orderNumber: string,
  token: string
): Promise<TrackingStatus | null> {
  const wellFormed =
    ORDER_NUMBER_PATTERN.test(orderNumber) && TOKEN_PATTERN.test(token);
  const row = wellFormed
    ? await prisma.order.findUnique({
        where: { orderNumber },
        select: {
          orderNumber: true,
          publicToken: true,
          lifecycleStatus: true,
          createdAt: true,
          paymentVerifiedAt: true,
          dispatchedAt: true,
          deliveredAt: true
        }
      })
    : null;
  // Always run one constant-time comparison so unknown numbers cost the same.
  const stored = row ? Buffer.from(row.publicToken, "utf8") : ABSENT_TOKEN;
  const supplied = wellFormed ? Buffer.from(token, "utf8") : ABSENT_TOKEN;
  const matches =
    stored.length === supplied.length && timingSafeEqual(stored, supplied);
  if (!row || !wellFormed || !matches) return null;
  return {
    order_number: row.orderNumber,
    lifecycle_status: row.lifecycleStatus as TrackingStatus["lifecycle_status"],
    created_at: row.createdAt.toISOString(),
    payment_verified_at: row.paymentVerifiedAt?.toISOString() ?? null,
    dispatched_at: row.dispatchedAt?.toISOString() ?? null,
    delivered_at: row.deliveredAt?.toISOString() ?? null,
    // Tracking numbers are recorded by the dispatch slice (2B).
    tracking_number: null
  };
}
