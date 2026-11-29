import type { OrderStage, QueueView } from "@orderflow/shared";

export const VIEW_LABEL: Record<QueueView, string> = {
  pending: "All active",
  to_pick: "To Pick",
  picked: "Picked",
  inspected: "Inspected",
  dispatched: "Dispatched",
  completed: "Delivered",
  awaiting_payment: "Awaiting payment",
  cancelled: "Cancelled"
};

export const STAGE_LABEL: Record<OrderStage, string> = {
  to_pick: "To Pick",
  picked: "Picked",
  inspected: "Inspected",
  dispatched: "Dispatched",
  delivered: "Delivered"
};

/** What each stage means, shown under its name. */
export const STAGE_HINT: Record<OrderStage, string> = {
  to_pick: "Paid, picking not done",
  picked: "Picked, inspection to do",
  inspected: "Ready for dispatch",
  dispatched: "With the courier",
  delivered: "Received"
};
