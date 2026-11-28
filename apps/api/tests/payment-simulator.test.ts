import { describe, expect, it } from "vitest";
import { signPayload } from "../src/integrations/payment/index.js";
// @ts-expect-error plain ESM script without type declarations
import {
  buildRequests,
  FIXTURES,
  sign
} from "../../../scripts/payment-fixtures.mjs";

interface Built {
  raw: string;
  signature: string;
  expect: string;
}
const build = buildRequests as (
  fixture: string,
  order: string,
  total: string,
  secret: string
) => Built[];

const secret = "s".repeat(40);

describe("Slice 1F payment simulator fixtures", () => {
  it("1F-U01 the simulator signs exactly like the mock adapter", () => {
    const raw = '{"a":1}';
    expect((sign as (r: string, s: string) => string)(raw, secret)).toBe(
      signPayload(raw, secret)
    );
  });

  it("1F-U02 each fixture builds the requests it promises", () => {
    expect(FIXTURES).toEqual([
      "valid",
      "tampered",
      "mismatch",
      "wrong-currency",
      "duplicate"
    ]);
    const valid = build("valid", "OF-000001", "1500.50", secret);
    expect(JSON.parse(valid[0]?.raw ?? "")).toMatchObject({
      order_number: "OF-000001",
      amount: "1500.50",
      currency: "PKR"
    });
    expect(valid[0]?.signature).toBe(signPayload(valid[0]?.raw ?? "", secret));

    const tampered = build("tampered", "OF-000001", "1500.50", secret)[0];
    expect(tampered?.signature).not.toBe(
      signPayload(tampered?.raw ?? "", secret)
    );

    const mismatch = build("mismatch", "OF-000001", "1500.50", secret)[0];
    expect(JSON.parse(mismatch?.raw ?? "").amount).toBe("1499.50");
    const tiny = build("mismatch", "OF-000001", "0.50", secret)[0];
    expect(JSON.parse(tiny?.raw ?? "").amount).toBe("0.00");

    const currency = build("wrong-currency", "OF-000001", "10.00", secret)[0];
    expect(JSON.parse(currency?.raw ?? "").currency).toBe("USD");

    const duplicate = build("duplicate", "OF-000001", "10.00", secret);
    expect(duplicate).toHaveLength(2);
    expect(duplicate[0]?.raw).toBe(duplicate[1]?.raw);
    expect(() => build("nope", "OF-000001", "10.00", secret)).toThrow(
      /Unknown fixture/
    );
  });
});
