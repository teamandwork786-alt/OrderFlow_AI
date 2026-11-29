import { Prisma } from "@prisma/client";
import {
  PICKING_STEPS,
  TOTAL_STEPS,
  type OrderStage,
  type StageCounts
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { staffOrderScope, type StaffActor } from "./scope.js";

/** Completed checklist steps of order `o` (steps run strictly in order). */
const STEPS_DONE = Prisma.sql`(SELECT count(*) FROM checklist_steps c
  WHERE c.order_id = o.id AND c.is_completed)`;

/**
 * The work stage of order `o` as SQL. Same rule as `orderStage` in
 * packages/shared; a test checks they agree. Cancelled and unpaid orders are
 * in no stage.
 */
export const STAGE_WHERE: Record<OrderStage, Prisma.Sql> = {
  to_pick: Prisma.sql`(o.lifecycle_status = 'PAID'
    OR (o.lifecycle_status = 'PREPARING' AND ${STEPS_DONE} < ${PICKING_STEPS}))`,
  picked: Prisma.sql`(o.lifecycle_status = 'PREPARING'
    AND ${STEPS_DONE} >= ${PICKING_STEPS} AND ${STEPS_DONE} < ${TOTAL_STEPS})`,
  inspected: Prisma.sql`(o.lifecycle_status = 'PREPARING'
    AND ${STEPS_DONE} >= ${TOTAL_STEPS})`,
  dispatched: Prisma.sql`o.lifecycle_status = 'DISPATCHED'`,
  delivered: Prisma.sql`o.lifecycle_status = 'DELIVERED'`
};

/**
 * Orders in each stage, counted inside `staffOrderScope(actor)` so a staff
 * profile never counts an order it may not open.
 */
export async function getStageCounts(actor: StaffActor): Promise<StageCounts> {
  const rows = await prisma.$queryRaw<
    Array<{ stage: string | null; total: number }>
  >(Prisma.sql`
    SELECT CASE
             WHEN o.lifecycle_status = 'PAID' THEN 'to_pick'
             WHEN o.lifecycle_status = 'PREPARING' THEN
               CASE WHEN s.done >= ${TOTAL_STEPS} THEN 'inspected'
                    WHEN s.done >= ${PICKING_STEPS} THEN 'picked'
                    ELSE 'to_pick' END
             WHEN o.lifecycle_status = 'DISPATCHED' THEN 'dispatched'
             WHEN o.lifecycle_status = 'DELIVERED' THEN 'delivered'
           END AS stage,
           count(*)::int AS total
      FROM orders o
      LEFT JOIN LATERAL (
        SELECT count(*) AS done FROM checklist_steps c
         WHERE c.order_id = o.id AND c.is_completed) s ON TRUE
     WHERE ${staffOrderScope(actor)}
       AND o.lifecycle_status IN ('PAID', 'PREPARING', 'DISPATCHED', 'DELIVERED')
     GROUP BY 1`);
  const counts: StageCounts = {
    to_pick: 0,
    picked: 0,
    inspected: 0,
    dispatched: 0,
    delivered: 0
  };
  for (const row of rows) {
    if (row.stage && row.stage in counts) {
      counts[row.stage as OrderStage] = row.total;
    }
  }
  return counts;
}
