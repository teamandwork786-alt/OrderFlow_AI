import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  AttentionReasonSchema,
  CancelOrderBodySchema
} from "@orderflow/shared";
import { ATTENTION_LABEL } from "../../src/view/needs-attention.js";

describe("Slice 4B cancellation request shape and Needs attention labels (FR-09, FR-03)", () => {
  it("4B-U01 a cancel needs a version and a reason of 1 to 200 characters, and nothing extra", () => {
    const base = {
      request_id: randomUUID(),
      expected_version: 3,
      reason: "  Customer asked to cancel by phone  "
    };
    const parsed = CancelOrderBodySchema.parse(base);
    expect(parsed.reason).toBe("Customer asked to cancel by phone");
    expect(
      CancelOrderBodySchema.safeParse({ ...base, reason: "x".repeat(200) })
        .success
    ).toBe(true);
    for (const bad of [
      { ...base, reason: "" },
      { ...base, reason: "   " },
      { ...base, reason: "x".repeat(201) },
      { ...base, expected_version: 0 },
      { ...base, request_id: "nope" },
      { request_id: base.request_id, expected_version: 3 },
      { ...base, refund: true }
    ]) {
      expect(CancelOrderBodySchema.safeParse(bad).success).toBe(false);
    }
  });

  it("4B-U02 every Needs attention group has a label, in the PRD order", () => {
    const reasons = AttentionReasonSchema.options;
    expect(reasons).toEqual([
      "PAYMENT_ISSUE",
      "OFFLINE_CONFLICT",
      "SLA_OVERDUE",
      "ADDRESS_CHANGE_REQUEST",
      "STOCK_ISSUE"
    ]);
    expect(Object.keys(ATTENTION_LABEL)).toEqual(reasons);
    for (const reason of reasons) {
      expect(ATTENTION_LABEL[reason].length).toBeGreaterThan(3);
    }
  });
});
