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
 * - Staff profiles: paid orders and later. Never `PENDING_PAYMENT`; a
 *   cancelled order only when the actor completed a checklist step on it.
 *
 * Slice 4A adds the open-address-request exclusion to the staff branch.
 */
export function staffOrderScope(actor: StaffActor): Prisma.Sql {
  if (canViewAllOrders(actor.permissions)) {
    return Prisma.sql`TRUE`;
  }
  return Prisma.sql`(
    o.lifecycle_status <> 'PENDING_PAYMENT'
    AND (
      o.lifecycle_status <> 'CANCELLED'
      OR EXISTS (
        SELECT 1 FROM checklist_steps worked
         WHERE worked.order_id = o.id AND worked.completed_by = ${actor.id}::uuid
      )
    )
  )`;
}
