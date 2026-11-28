// Builds the signed requests used by `npm run payment:simulate`.
// The contract matches the mock payment adapter: HMAC-SHA256 over the raw
// body, sent as `X-Signature: sha256=<hex>`.
import { createHmac, randomUUID } from "node:crypto";

export const FIXTURES = [
  "valid",
  "tampered",
  "mismatch",
  "wrong-currency",
  "duplicate"
];

export function sign(rawBody, secret) {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

/** Whole rupees plus paisa, without floating point. */
function addRupees(amount, rupees) {
  const [whole, fraction = "00"] = amount.split(".");
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  const next = minor + BigInt(rupees) * 100n;
  const value = next < 0n ? 0n : next;
  return `${value / 100n}.${String(value % 100n).padStart(2, "0")}`;
}

/**
 * Returns the requests to send and what each should produce, so the output of
 * the simulator can state expected versus actual.
 */
export function buildRequests(fixture, orderNumber, total, secret) {
  if (!FIXTURES.includes(fixture)) {
    throw new Error(
      `Unknown fixture "${fixture}". Use one of: ${FIXTURES.join(", ")}`
    );
  }
  const base = {
    event_id: `sim_${randomUUID()}`,
    order_number: orderNumber,
    amount: total,
    currency: "PKR"
  };
  const signed = (body) => {
    const raw = JSON.stringify(body);
    return { raw, signature: sign(raw, secret) };
  };
  switch (fixture) {
    case "valid":
      return [{ ...signed(base), expect: "200 APPLIED (order becomes PAID)" }];
    case "tampered": {
      const original = signed({ ...base, amount: "1.00" });
      return [
        {
          raw: JSON.stringify(base),
          signature: original.signature,
          expect: "401 INVALID_SIGNATURE (nothing stored)"
        }
      ];
    }
    case "mismatch":
      return [
        {
          ...signed({ ...base, amount: addRupees(total, -1) }),
          expect: "200 REJECTED AMOUNT_MISMATCH (order stays unpaid)"
        }
      ];
    case "wrong-currency":
      return [
        {
          ...signed({ ...base, currency: "USD" }),
          expect: "200 REJECTED CURRENCY_MISMATCH (order stays unpaid)"
        }
      ];
    case "duplicate": {
      const request = signed(base);
      return [
        { ...request, expect: "200 APPLIED (first delivery)" },
        { ...request, expect: "200 APPLIED (replayed, nothing applied twice)" }
      ];
    }
  }
}
