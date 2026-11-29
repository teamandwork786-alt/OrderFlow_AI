import { Prisma } from "@prisma/client";
import { canViewAllOrders } from "@orderflow/shared";

export interface StaffActor {
  id: string;
  permissions: readonly string[];
}

/**
 * The single predicate behind every staff read of orders (AGENTS rule 13).
 * Callers alias the orders table as `o`. Authorization is part of the query,
 * so a search or a detail read can never return an order the actor may not
 * open.
 *
 * - Owner and Admin: every order.
 * - Staff profiles: paid orders and later. Never `PENDING_PAYMENT`, never an
 *   order with an open address change request (D-37), and a cancelled order
 *   only when the actor completed a checklist step on it.
 *
 * `includeHeld` is for the write paths that must answer a staff user who still
 * has the order open (checklist, dispatch, offline sync): they find the order,
 * then refuse it with ADDRESS_REQUEST_PENDING instead of a misleading 404.
 * Reads (queue, search, detail, timeline) never set it.
 */
export function staffOrderScope(
  actor: StaffActor,
  options: { includeHeld?: boolean } = {}
): Prisma.Sql {
  if (canViewAllOrders(actor.permissions)) {
    return Prisma.sql`TRUE`;
  }
  const held = options.includeHeld
    ? Prisma.sql`TRUE`
    : Prisma.sql`NOT o.has_pending_address_request`;
  return Prisma.sql`(
    o.lifecycle_status <> 'PENDING_PAYMENT'
    AND ${held}
    AND (
      o.lifecycle_status <> 'CANCELLED'
      OR EXISTS (
        SELECT 1 FROM checklist_steps worked
         WHERE worked.order_id = o.id AND worked.completed_by = ${actor.id}::uuid
      )
    )
  )`;
}
