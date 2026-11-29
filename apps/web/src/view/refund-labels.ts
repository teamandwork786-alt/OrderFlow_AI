import type { RefundStatus } from "@orderflow/shared";

/**
 * Plain words for each status. No status is ever worded as a completed refund:
 * OrderFlow does not issue payments.
 */
export const REFUND_STATUS_TEXT: Record<RefundStatus, string> = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  APPROVED_MANUALLY: "Approved manually",
  DECLINED: "Declined",
  CLOSED: "Closed"
};

export function refundStatusText(status: RefundStatus): string {
  return REFUND_STATUS_TEXT[status];
}

export function refundPillClass(status: RefundStatus): string {
  if (status === "DECLINED") return "pill pill-bad";
  if (status === "APPROVED_MANUALLY") return "pill pill-ok";
  return "pill pill-quiet";
}
