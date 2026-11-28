# Slice 1F: Payment verification

Plan: `plan.md` section 4 (Slice 1F). Migration: `0006_payments`. Depends on: 1E.
Mode: HITL (payment). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

A customer pays through the demo gateway, or Owner or Admin confirms a payment received outside it, and the order becomes `PAID` exactly once. Wrong, repeated or forged payment events never pay an order, and every rejected event is visible to the Owner until reviewed.

## Database (`0006_payments`)

| Object | Rule |
|---|---|
| `payment_events` | One row per accepted-for-recording provider event. Unique `(provider, provider_event_id)`. `status` APPLIED or REJECTED. An applied event has an order and no reason; a rejected event has a reason (`AMOUNT_MISMATCH`, `CURRENCY_MISMATCH`, `ORDER_NOT_PAYABLE`, `UNKNOWN_ORDER`); only `UNKNOWN_ORDER` may have no order link. Currency is three capital letters, amount is not negative |
| Immutability | A trigger refuses any change except setting `reviewed_by` and `reviewed_at` together, once. No DELETE or TRUNCATE for any application role; the read-only role cannot read the table |
| `orders.payment_method`, `payment_reference`, `payment_confirmed_by` | Set together by a manual confirmation, or all empty for a gateway payment. They exist only once `payment_verified_at` is set. Method is one of BANK_TRANSFER, RAAST, MOBILE_WALLET, CASH. Set-once (the guard trigger function was replaced with the same rules plus these columns) |
| Grants | App role: `SELECT, INSERT` on `payment_events`, `UPDATE (reviewed_by, reviewed_at)` on it, and `UPDATE` of the lifecycle and payment columns on `orders` (only the `lifecycle` module writes them) |

## Backend

| Item | Where |
|---|---|
| Payment port and the mock adapter (HMAC-SHA256 over the raw body, constant-time compare) | `apps/api/src/integrations/payment/` |
| `lifecycle.markPaid`: the only writer of the lifecycle columns | `apps/api/src/modules/lifecycle/index.ts` |
| `handlePaymentWebhook`, `confirmPaymentManually`, `reviewPaymentEvent` | `apps/api/src/modules/payments/index.ts` |
| Routes | `apps/api/src/http/routes/payments.ts` |
| `POST /api/v1/webhooks/payments` | Raw body, mounted before `express.json`. Only with `PAYMENT_ADAPTER=mock` |
| `POST /api/v1/mock-gateway/orders/:orderNumber/pay` | Customer who owns the order, CSRF. Only with `PAYMENT_ADAPTER=mock` |
| `POST /api/v1/orders/:id/confirm-payment` | `payment.confirm`, CSRF, idempotent per `request_id`, stale-version check |
| `POST /api/v1/admin/payment-events/:id/review` | `system.manage`, CSRF, set once |
| `npm run payment:simulate -- --fixture <valid\|tampered\|mismatch\|wrong-currency\|duplicate> --order <OF-000001>` | `scripts/simulate-payment.mjs`; refuses unless `PAYMENT_ADAPTER=mock` |
| New settings | `PAYMENT_ADAPTER` (unset means no gateway), `PAYMENT_WEBHOOK_SECRET` (at least 32 characters; local demo value only), `BAD_SIGNATURE_LIMIT_PER_MINUTE` (default 10) |

Behaviour worth knowing:
- Order of checks for an event: duplicate (returns the stored result), unknown order, order not awaiting payment, currency, amount. The order row is locked first, so a webhook and a manual confirmation racing for one order cannot both pay it.
- A bad signature returns 401 and stores nothing. A correctly signed but malformed body returns 400 and stores nothing. Every other outcome, including a rejection, is stored and answered with 200 so a provider does not retry it.
- Failed webhook requests (bad signature or malformed body) are limited per address. Successful ones are not counted.
- `PAYMENT_ISSUE` is computed for Owner and Admin only: an unpaid order whose latest event was rejected and not reviewed, or any unreviewed event that arrived for an order that could not take a payment (cancelled or already paid). Reviewing an event clears it.
- Staff profiles see the payment method of a verified order. The reference and the event list are Owner and Admin only. A gateway payment shows as method `GATEWAY` (stored as no method).
- The manual reference is 1 to 100 characters; anything that looks like a card number (13 to 19 digits passing the Luhn check) is refused. Audit events never carry the reference.
- The customer order view gains `checkout_url` (`/pay/<orderNumber>` while unpaid and an adapter exists, otherwise null). It is not named `payment_url` because the 1B test forbids any `payment` field in the customer view.
- Checkout still ends on the My order page, which now shows a Pay now link.
- Root scripts `dev`, `dev:api`, `dev:oidc` and `dev:web` start the stack without Docker with the same env files as the other root scripts.

## Frontend

| Route or place | Notes |
|---|---|
| `/pay/:orderNumber` | Demo payment page, labelled as a demo. One button sends a signed event for the exact total |
| My order | Pay now link while the order awaits payment |
| Staff order detail | Payment section: method, reference (Owner and Admin), verification time, Confirm payment form (Owner and Admin, unpaid orders), payment events with Mark as reviewed |
| Queue rows | Payment status and method label (for example "Verified: Gateway") |
| Tables | Wide tables scroll inside their own box, so a 375 px screen never scrolls sideways |

## Scenarios owned

3, 4, 5, 30 and 54.

## Tests

| ID | Covers |
|---|---|
| 1F-S01 to S08 | Event uniqueness, status and reason rules, amount and currency form, one-time review, app role cannot change or delete events, payment columns all-or-none and set-once, app role limited to payment and lifecycle columns, migration applied |
| 1F-A01 to A09 | Webhook: valid event pays once, wrong signature, tampered body, wrong amount or currency, duplicate and simultaneous duplicate, unknown order, malformed payload, failure throttle |
| 1F-A10, A11 | `PAYMENT_ISSUE` for paid, cancelled and unpaid orders, Owner and Admin only, review is audited and set once |
| 1F-A12 to A17 | Manual confirmation: success and audit, idempotency, stale version and unpayable order, permission and CSRF, reference validation, race with the webhook |
| 1F-A18, A19 | Mock routes absent without the adapter; customer pays their own order, others cannot; Pay now link appears and goes away |
| 1F-A20 | A real checkout order stays hidden from staff until the webhook pays it |
| 1F-U01, U02 | The simulator signs like the adapter and builds each fixture |
| 1F-E01 to E06 | Browser: customer pays, staff and Owner views, manual confirmation with a refused card number, review of a payment issue, 375 px |
