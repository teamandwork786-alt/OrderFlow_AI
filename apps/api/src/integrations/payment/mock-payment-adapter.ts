import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  InvalidPayloadError,
  InvalidSignatureError,
  type PaymentAdapter,
  type PaymentEvent
} from "./payment-adapter.js";

export const SIGNATURE_HEADER = "x-signature";

const PayloadSchema = z
  .object({
    event_id: z.string().regex(/^[A-Za-z0-9_.:-]{1,100}$/),
    order_number: z.string().regex(/^OF-[0-9]{6,}$/),
    amount: z.string().regex(/^[0-9]{1,10}(\.[0-9]{1,2})?$/),
    currency: z.string().regex(/^[A-Z]{3}$/)
  })
  .strict();

/** `sha256=<hex>` over the raw body. Shared by the mock routes and simulator. */
export function signPayload(rawBody: Buffer | string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

/**
 * Mock provider: the same contract a real gateway adapter would have (HMAC
 * over the raw body, constant-time compare), with an in-app checkout page.
 */
export class MockPaymentAdapter implements PaymentAdapter {
  readonly provider = "mock";

  constructor(private readonly secret: string) {}

  verifyAndParse(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>
  ): PaymentEvent {
    const header = headers[SIGNATURE_HEADER];
    const given = typeof header === "string" ? header : "";
    const expected = signPayload(rawBody, this.secret);
    const left = Buffer.from(given);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new InvalidSignatureError();
    }
    let json: unknown;
    try {
      json = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new InvalidPayloadError();
    }
    const parsed = PayloadSchema.safeParse(json);
    if (!parsed.success) throw new InvalidPayloadError();
    return {
      providerEventId: parsed.data.event_id,
      orderNumber: parsed.data.order_number,
      amount: parsed.data.amount,
      currency: parsed.data.currency
    };
  }

  checkoutRedirect(order: { orderNumber: string }): string {
    return `/pay/${order.orderNumber}`;
  }
}
