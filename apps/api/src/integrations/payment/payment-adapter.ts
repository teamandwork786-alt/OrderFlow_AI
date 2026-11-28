/**
 * Port for the payment provider (architecture 10.2). Domain code depends on
 * this interface only; the concrete adapter is chosen from configuration.
 */
export interface PaymentEvent {
  providerEventId: string;
  orderNumber: string;
  /** Decimal string with at most two places, as sent by the provider. */
  amount: string;
  currency: string;
}

export interface PaymentAdapter {
  readonly provider: string;
  /**
   * Verifies the signature over the exact raw body, then parses it. Throws
   * InvalidSignatureError when the signature is missing or wrong (nothing is
   * stored), and InvalidPayloadError when a correctly signed body is malformed.
   */
  verifyAndParse(
    rawBody: Buffer,
    headers: Record<string, string | string[] | undefined>
  ): PaymentEvent;
  /** Where the customer pays; the mock adapter returns an in-app page. */
  checkoutRedirect(order: { orderNumber: string }): string;
}

export class InvalidSignatureError extends Error {
  constructor() {
    super("Payment signature is invalid.");
    this.name = "InvalidSignatureError";
  }
}

export class InvalidPayloadError extends Error {
  constructor() {
    super("Payment payload is invalid.");
    this.name = "InvalidPayloadError";
  }
}
