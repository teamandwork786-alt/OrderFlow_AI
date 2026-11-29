import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  PAID_OUTSIDE_LABEL,
  PaidOutsideBodySchema,
  REFUND_LABEL,
  RefundStatusSchema,
  ReviewRefundBodySchema,
  SubmitRefundBodySchema
} from "@orderflow/shared";
import {
  moneyProblem,
  referenceProblem
} from "../../src/controller/refunds.js";
import {
  REFUND_STATUS_TEXT,
  refundStatusText
} from "../../src/view/refund-labels.js";

describe("Slice 5A refund application request shapes and wording (FR-11)", () => {
  it("5A-U01 a submission needs a reason and 1 to 50 unique lines with positive quantities, and nothing extra", () => {
    const line = { order_item_id: randomUUID(), quantity: 1 };
    const base = {
      request_id: randomUUID(),
      reason: "  Cracked on arrival  ",
      lines: [line]
    };
    const parsed = SubmitRefundBodySchema.parse(base);
    expect(parsed.reason).toBe("Cracked on arrival");
    expect(parsed.note).toBeUndefined();
    for (const bad of [
      { ...base, reason: "   " },
      { ...base, reason: "x".repeat(201) },
      { ...base, lines: [] },
      { ...base, lines: [line, line] },
      { ...base, lines: [{ ...line, quantity: 0 }] },
      { ...base, lines: [{ ...line, quantity: 1.5 }] },
      { ...base, lines: [{ order_item_id: "nope", quantity: 1 }] },
      { ...base, status: "APPROVED_MANUALLY" },
      { ...base, request_id: "nope" }
    ]) {
      expect(SubmitRefundBodySchema.safeParse(bad).success).toBe(false);
    }
  });

  it("5A-U02 a review needs a note to decline, takes amounts only with an approval, and the reference refuses account numbers", () => {
    const request_id = randomUUID();
    expect(
      ReviewRefundBodySchema.safeParse({ request_id, decision: "UNDER_REVIEW" })
        .success
    ).toBe(true);
    expect(
      ReviewRefundBodySchema.safeParse({
        request_id,
        decision: "APPROVED_MANUALLY",
        approved_amount_pkr: "1500.50",
        delivery_charge_pkr: "100"
      }).success
    ).toBe(true);
    for (const bad of [
      { request_id, decision: "DECLINED" },
      { request_id, decision: "DECLINED", note: "   " },
      { request_id, decision: "CLOSED", approved_amount_pkr: "10" },
      {
        request_id,
        decision: "APPROVED_MANUALLY",
        approved_amount_pkr: "1.234"
      },
      { request_id, decision: "REFUNDED" },
      { request_id, decision: "UNDER_REVIEW", status: "CLOSED" }
    ]) {
      expect(ReviewRefundBodySchema.safeParse(bad).success).toBe(false);
    }
    const paid = {
      request_id,
      amount_pkr: "500.00",
      reference: "Cash at shop"
    };
    expect(PaidOutsideBodySchema.safeParse(paid).success).toBe(true);
    for (const reference of [
      "4111 1111 1111 1111",
      "PK36SCBL0000001123456702",
      "Paid 123456789012",
      "   ",
      "x".repeat(101)
    ]) {
      expect(
        PaidOutsideBodySchema.safeParse({ ...paid, reference }).success
      ).toBe(false);
    }
    // Short numbers such as a till slip are fine.
    expect(
      PaidOutsideBodySchema.safeParse({ ...paid, reference: "Slip 20241112" })
        .success
    ).toBe(true);
  });

  it("5A-U03 the form helpers agree with the server; the fixed wording is exact and no status reads as a completed refund", () => {
    expect(moneyProblem("", true)).toBeNull();
    expect(moneyProblem("", false)).toBe("Enter an amount.");
    expect(moneyProblem("1500", false)).toBeNull();
    expect(moneyProblem("1500.5", false)).toBeNull();
    expect(moneyProblem("1500.555", false)).not.toBeNull();
    expect(moneyProblem("-5", false)).not.toBeNull();
    expect(moneyProblem("1e3", false)).not.toBeNull();
    expect(referenceProblem("Cash at shop")).toBeNull();
    expect(referenceProblem("4111 1111 1111 1111")).toBe(
      "Do not enter a card or account number."
    );
    expect(referenceProblem("")).toBe("Enter a reference.");

    expect(REFUND_LABEL).toBe(
      "Manual refund application tracking. No payment is issued by OrderFlow."
    );
    expect(PAID_OUTSIDE_LABEL).toBe("Recorded as paid outside OrderFlow");
    for (const status of RefundStatusSchema.options) {
      expect(REFUND_STATUS_TEXT[status]).toBe(refundStatusText(status));
      expect(refundStatusText(status)).not.toMatch(/refunded|paid|issued/i);
    }
    expect(RefundStatusSchema.options).toEqual([
      "SUBMITTED",
      "UNDER_REVIEW",
      "APPROVED_MANUALLY",
      "DECLINED",
      "CLOSED"
    ]);
  });
});
