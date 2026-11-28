import { config } from "../../config.js";
import { MockPaymentAdapter } from "./mock-payment-adapter.js";
import type { PaymentAdapter } from "./payment-adapter.js";

export type { PaymentAdapter, PaymentEvent } from "./payment-adapter.js";
export {
  InvalidPayloadError,
  InvalidSignatureError
} from "./payment-adapter.js";
export { signPayload, SIGNATURE_HEADER } from "./mock-payment-adapter.js";

export interface PaymentSettings {
  adapter?: "mock" | undefined;
  secret?: string | undefined;
}

/** Null when no gateway is configured (PAYMENT_ADAPTER unset). */
export function createPaymentAdapter(
  settings: PaymentSettings
): PaymentAdapter | null {
  if (settings.adapter === "mock" && settings.secret) {
    return new MockPaymentAdapter(settings.secret);
  }
  return null;
}

const configured = createPaymentAdapter({
  adapter: config.PAYMENT_ADAPTER,
  secret: config.PAYMENT_WEBHOOK_SECRET
});

/** Where a customer pays, or null with no gateway configured. */
export function paymentCheckoutUrl(orderNumber: string): string | null {
  return configured ? configured.checkoutRedirect({ orderNumber }) : null;
}
