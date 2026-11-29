import type { z } from "zod";
import type { OrderStatusSchema } from "./schemas.js";

type LifecycleStatus = z.infer<typeof OrderStatusSchema>;

/**
 * Work stages for the staff queue tabs. Derived on read from the lifecycle
 * status and the number of completed checklist steps (steps run strictly in
 * order, so the count says which steps are done). Steps 1 and 2 are picking,
 * steps 3 to 5 are inspection and packing. Every in-scope order that is paid
 * and not cancelled is in exactly one stage; the SQL in the API orders module
 * applies the same rule, and a test checks the two agree.
 */
export const ORDER_STAGES = [
  "to_pick",
  "picked",
  "inspected",
  "dispatched",
  "delivered"
] as const;

export type OrderStage = (typeof ORDER_STAGES)[number];

/** Steps 1 and 2 are the picking steps. */
export const PICKING_STEPS = 2;
export const TOTAL_STEPS = 5;

export function orderStage(
  status: LifecycleStatus,
  completedSteps: number
): OrderStage | null {
  switch (status) {
    case "PAID":
      return "to_pick";
    case "PREPARING":
      if (completedSteps >= TOTAL_STEPS) return "inspected";
      if (completedSteps >= PICKING_STEPS) return "picked";
      return "to_pick";
    case "DISPATCHED":
      return "dispatched";
    case "DELIVERED":
      return "delivered";
    default:
      return null;
  }
}
