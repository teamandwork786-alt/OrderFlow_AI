import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ApplyAddressChangeBodySchema,
  CreateAddressChangeRequestBodySchema,
  DeclineAddressChangeBodySchema
} from "@orderflow/shared";
import { rejectText } from "../../src/model/offline-sync.js";

describe("Slice 4A address change wording and request shapes (FR-04)", () => {
  it("4A-U01 a queued action refused because of an open request reads as an on-hold message", () => {
    const text = rejectText("ADDRESS_REQUEST_PENDING", "fallback");
    expect(text.startsWith("On hold")).toBe(true);
    expect(text).toContain("Owner or Admin");
    expect(rejectText("SOMETHING_NEW", "fallback")).toBe("fallback");
  });

  it("4A-U02 a customer request needs an order number and a real address, and nothing extra", () => {
    const base = {
      request_id: randomUUID(),
      order_number: "OF-100001",
      proposed_address: "  Flat 4B, Block 7, Clifton, Karachi  "
    };
    const parsed = CreateAddressChangeRequestBodySchema.parse(base);
    expect(parsed.proposed_address).toBe("Flat 4B, Block 7, Clifton, Karachi");
    for (const bad of [
      { ...base, proposed_address: "short" },
      { ...base, proposed_address: "   " },
      { ...base, proposed_address: "x".repeat(501) },
      { ...base, order_number: "100001" },
      { ...base, request_id: "nope" },
      { ...base, order_id: randomUUID() }
    ]) {
      expect(CreateAddressChangeRequestBodySchema.safeParse(bad).success).toBe(
        false
      );
    }
  });

  it("4A-U03 apply needs the order version and decline needs a reason", () => {
    const request_id = randomUUID();
    expect(
      ApplyAddressChangeBodySchema.safeParse({
        request_id,
        expected_version: 3
      }).success
    ).toBe(true);
    expect(
      ApplyAddressChangeBodySchema.safeParse({
        request_id,
        expected_version: 0
      }).success
    ).toBe(false);
    expect(ApplyAddressChangeBodySchema.safeParse({ request_id }).success).toBe(
      false
    );
    expect(
      DeclineAddressChangeBodySchema.safeParse({
        request_id,
        reason: "Matches the map"
      }).success
    ).toBe(true);
    for (const reason of ["", "   ", "x".repeat(201)]) {
      expect(
        DeclineAddressChangeBodySchema.safeParse({ request_id, reason }).success
      ).toBe(false);
    }
  });
});
