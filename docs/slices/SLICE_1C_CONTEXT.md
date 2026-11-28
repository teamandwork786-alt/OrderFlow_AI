# Slice 1C: Confirmation email and status link

Plan: `plan.md` section 4 (Slice 1C). Migration: `0003_email_outbox`. Depends on: 1B.
Mode: HITL. Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

After ordering, the customer gets a confirmation in the mock outbox and can open a status-only tracking link. Owner and Admin read the outbox in Admin & Health.

## Database (`0003_email_outbox`)

| Object | Rule |
|---|---|
| `email_outbox` | `id`, `order_id` (FK, unique), `to_address`, `subject`, `body_text`, `status` (`STORED` or `FAILED`), `error_code`, `created_at` |
| `email_outbox_order_id_key` | One email per order |
| `email_outbox_error_code_check` | `FAILED` requires an error code; `STORED` has none |
| `email_outbox_guard_update` trigger | Content columns are immutable; `FAILED` is final |
| Grants | App role: SELECT, INSERT, UPDATE (`status`, `error_code`) only. No DELETE or TRUNCATE. Read-only role: nothing |

## Backend

| Item | Where |
|---|---|
| `EmailAdapter` port and `MockEmailAdapter` | `apps/api/src/integrations/email/` |
| Template, the single insert, after-commit delivery, outbox list | `apps/api/src/modules/email/index.ts` |
| Order transaction calls `storeConfirmationEmail`; delivery runs after commit | `apps/api/src/modules/orders/index.ts` |
| Status-only read with constant-time token compare | `apps/api/src/modules/tracking/index.ts` |
| `GET /api/v1/admin/email-outbox` (`system.manage`) | `apps/api/src/http/routes/admin.ts` |
| `GET /api/v1/storefront/orders/:orderNumber?token=` | `apps/api/src/http/routes/storefront.ts` |
| Per-IP limiter (`TRACKING_RATE_LIMIT_PER_MINUTE`, default 30) | `apps/api/src/http/middleware/tracking-rate-limit.ts` |
| Audit event `ORDER_CONFIRMATION_EMAIL_FAILED` (allowlist: order id, order number, error code) | `apps/api/src/modules/audit/index.ts` |
| New settings | `EMAIL_ADAPTER` (only `mock`), `PUBLIC_BASE_URL` (defaults to `WEB_ORIGIN`), `TRACKING_RATE_LIMIT_PER_MINUTE` |

Behaviour worth knowing:
- The email body holds the recipient name, the order number and the tracking link only. It never holds an address, phone, note or price.
- A wrong token, a missing token, a malformed token and an unknown order number all return the same 404.
- A delivery failure marks the row `FAILED`, writes the audit event and never changes the order response. There is no automatic retry.
- `tracking_number` is always `null` in this slice; Slice 2B fills it.

## Frontend

| Route | Notes |
|---|---|
| `/track?order=&token=` | Public, no sign-in, `noindex`, `referrer: no-referrer`, status in text and colour |
| `/admin`, `/admin/email-outbox` | Admin & Health shell with one section; visible only with `system.manage` |
| Staff navigation | Lists only the entries whose pages exist (Orders, Admin & Health); later slices add Refund Applications and Reports |

## Scenarios owned

29 (tracking half; the order-creation half is 1B-A16) and 36.

## Tests

| ID | Covers |
|---|---|
| 1C-A01 to A04 | One stored email in the order transaction, no PII in the body, replay creates no second row, refused orders leave none |
| 1C-A05 | Delivery failure never fails the order, row becomes `FAILED`, audit has no PII |
| 1C-A06, A07 | Owner and Admin read the outbox; every other role gets 403; anonymous gets 401; paging |
| 1C-A08 to A10 | Status-only response, identical 404s, per-IP rate limit |
| 1C-A11 | Audit allowlist rejects extra keys |
| 1C-S01 to S07 | Unique, FK, CHECKs, column grants, no DELETE or TRUNCATE, read-only role denied, `FAILED` is final |
| 1C-E01 to E05 | Browser: Owner reads the email, visitor opens the link, same message for bad links, staff cannot see the outbox, 375 px width |

## Human tasks

- Read an outbox email by eye in Admin & Health.
- Confirm the email wording.
- Record Gate 2 to 4 and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10.
