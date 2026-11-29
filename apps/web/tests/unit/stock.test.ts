import { describe, expect, it } from "vitest";
import {
  HELD_TEXT,
  OUT_OF_STOCK_TEXT,
  availabilityText
} from "../../src/model/stock-api.js";

describe("Slice 3 storefront availability wording (FR-15)", () => {
  it("3-U01 uses the fixed PRD wording for a held product", () => {
    expect(HELD_TEXT).toBe("Checking availability, temporarily unavailable");
    expect(availabilityText({ availability: "AVAILABLE", is_held: true })).toBe(
      HELD_TEXT
    );
  });

  it("3-U02 says Out of stock for an out-of-stock product, held or not", () => {
    expect(OUT_OF_STOCK_TEXT).toBe("Out of stock");
    expect(
      availabilityText({ availability: "OUT_OF_STOCK", is_held: false })
    ).toBe(OUT_OF_STOCK_TEXT);
    expect(
      availabilityText({ availability: "OUT_OF_STOCK", is_held: true })
    ).toBe(OUT_OF_STOCK_TEXT);
  });

  it("3-U03 says nothing for an available product that is not held", () => {
    expect(
      availabilityText({ availability: "AVAILABLE", is_held: false })
    ).toBeNull();
  });
});
