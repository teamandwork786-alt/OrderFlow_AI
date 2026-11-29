import {
  QueueViewSchema,
  type OrderStage,
  type QueueView
} from "@orderflow/shared";

/** The five stage tabs, in workflow order ("completed" is Delivered). */
export const STAGE_VIEWS: readonly QueueView[] = [
  "to_pick",
  "picked",
  "inspected",
  "dispatched",
  "completed"
];

/** Owner and Admin only (they hold `payment.confirm`). */
export const OWNER_ADMIN_VIEWS: readonly QueueView[] = [
  "awaiting_payment",
  "cancelled"
];

/** Work not yet dispatched. A search from one of them spans all three. */
export const WORK_STAGE_VIEWS: readonly QueueView[] = [
  "to_pick",
  "picked",
  "inspected"
];

export const VIEW_STAGE: Partial<Record<QueueView, OrderStage>> = {
  to_pick: "to_pick",
  picked: "picked",
  inspected: "inspected",
  dispatched: "dispatched",
  completed: "delivered"
};

/**
 * The view shown for the `view` query value. To Pick is the default, the
 * former `pending` opens To Pick, and a view the user may not open falls back
 * to To Pick (the server refuses it too).
 */
export function resolveView(
  raw: string | null,
  canViewAll: boolean
): QueueView {
  const parsed = QueueViewSchema.safeParse(raw ?? "to_pick");
  const requested =
    parsed.success && parsed.data !== "pending" ? parsed.data : "to_pick";
  return OWNER_ADMIN_VIEWS.includes(requested) && !canViewAll
    ? "to_pick"
    : requested;
}
