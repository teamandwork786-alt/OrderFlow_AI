import type { StaffOrderRow } from "@orderflow/shared";

/** Plain-language labels. Status is always shown as text, never colour alone. */
export const LIFECYCLE_LABEL: Record<
  StaffOrderRow["lifecycle_status"],
  string
> = {
  PENDING_PAYMENT: "Pending payment",
  PAID: "Paid",
  PREPARING: "Preparing",
  DISPATCHED: "Dispatched",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};

export const PAYMENT_LABEL: Record<StaffOrderRow["payment_status"], string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  VERIFIED: "Verified",
  PAYMENT_ISSUE: "Payment issue"
};

export function lifecyclePillClass(
  status: StaffOrderRow["lifecycle_status"]
): string {
  if (status === "CANCELLED") return "pill pill-bad";
  if (status === "DELIVERED") return "pill pill-ok";
  return "pill";
}

export function paymentPillClass(
  status: StaffOrderRow["payment_status"]
): string {
  if (status === "PAYMENT_ISSUE") return "pill pill-bad";
  if (status === "VERIFIED") return "pill pill-ok";
  return "pill";
}

export const CHECKLIST_STEPS = [
  "Confirm the order and customer details",
  "Verify every product and quantity",
  "Inspect product condition",
  "Pack the products securely",
  "Confirm the package is ready for dispatch"
] as const;
