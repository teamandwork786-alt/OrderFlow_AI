import {
  QueueViewSchema,
  type OrderStage,
  type QueueView
} from "@orderflow/shared";
import type { CurrentUser } from "./api-client.js";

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

type WorkProfile = Pick<
  CurrentUser,
  "roles" | "permissions" | "allowed_checklist_steps"
>;

function oversees(user: WorkProfile): boolean {
  return user.roles.includes("owner") || user.roles.includes("admin");
}

/**
 * The stage tabs holding orders whose next action this user may take: To
 * Pick needs step 1 or 2, Picked needs steps 3 to 5, Inspected needs
 * dispatch, Dispatched needs delivery. Owner and Admin oversee every stage,
 * so no tab is singled out for them.
 */
export function workViewsFor(user: WorkProfile): QueueView[] {
  if (oversees(user)) return [];
  const steps = user.allowed_checklist_steps;
  const views: QueueView[] = [];
  if (steps.includes(1) || steps.includes(2)) views.push("to_pick");
  if (steps.some((step) => step >= 3)) views.push("picked");
  if (user.permissions.includes("dispatch.create")) views.push("inspected");
  if (user.permissions.includes("delivery.confirm")) views.push("dispatched");
  return views;
}

/**
 * The tab Orders opens on: the first stage with this user's own work, so a
 * picker opens on To Pick, an inspector on Picked and dispatch-only staff on
 * Inspected. Owner, Admin and Full staff open on To Pick.
 */
export function defaultViewFor(user: WorkProfile): QueueView {
  return workViewsFor(user)[0] ?? "to_pick";
}

/**
 * The view shown for the `view` query value. With none, the user's default
 * tab; the former `pending` opens it too, and a view the user may not open
 * falls back to it (the server refuses it as well).
 */
export function resolveView(
  raw: string | null,
  canViewAll: boolean,
  fallback: QueueView = "to_pick"
): QueueView {
  if (raw === null) return fallback;
  const parsed = QueueViewSchema.safeParse(raw);
  const requested =
    parsed.success && parsed.data !== "pending" ? parsed.data : fallback;
  return OWNER_ADMIN_VIEWS.includes(requested) && !canViewAll
    ? fallback
    : requested;
}
