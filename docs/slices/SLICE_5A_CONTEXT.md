# Slice 5A: Refund applications

Plan: `plan.md` section 4 (Slice 5A). Migration: `0013_refunds`. Depends on: 4B.
Mode: HITL (refund rules). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

Staff record a refund application for a paid order that was dispatched, delivered or cancelled. An Owner or Admin reviews it. After an approval the Owner or Admin may record, once, that the business repaid the customer outside OrderFlow. OrderFlow only keeps these records. It never moves money, never changes the order and has no `REFUNDED` status.

Every refund screen carries the fixed label: "Manual refund application tracking. No payment is issued by OrderFlow."

## Database (`0013_refunds`)

| Object | Rule |
|---|---|
| `refund_applications` | One row per application: number `RF-000001` style, order, the order's customer (may be empty for a manual order), submitting user, reason (1 to 200), optional note (500), status, reviewer-typed amounts, review fields, paid-outside fields |
| `refund_application_items` | The requested lines, written with the application and never changed: order line, title, SKU, quantity and unit price (a snapshot) |
| Status CHECK and graph | `SUBMITTED`, `UNDER_REVIEW`, `APPROVED_MANUALLY`, `DECLINED`, `CLOSED`. Allowed moves: `SUBMITTED` to `UNDER_REVIEW`, `APPROVED_MANUALLY` or `DECLINED`; `UNDER_REVIEW` to `APPROVED_MANUALLY` or `DECLINED`; `APPROVED_MANUALLY` or `DECLINED` to `CLOSED`. `CLOSED` is terminal. Enforced by a trigger |
| Review CHECKs | A submitted application has no reviewer; every later status names the reviewer and the time; a decline carries a note; typed amounts exist only for `APPROVED_MANUALLY` or `CLOSED` |
| One open per order | Unique index on the order while the status is `SUBMITTED` or `UNDER_REVIEW` |
| Eligibility trigger | On insert: the order must have a verified payment and be `DISPATCHED`, `DELIVERED` or `CANCELLED`, and the customer must be the order's customer |
| Amount limits (trigger) | Approved amount above zero and at most the order total; delivery-charge amount at most the order's delivery charge; both set once |
| Paid-outside fields | All four or none; amount above zero; reference not blank and not twelve or more digits (CHECK); trigger: only while `APPROVED_MANUALLY`, once, at most the order total, never in the same update as a status change |
| Line trigger | A line must belong to the application's order and ask for no more than the quantity ordered; one row per order line per application |
| Append-only | `refund_application_items` cannot be updated or deleted. `refund_applications` cannot be deleted or truncated |
| Grants | App role: SELECT and INSERT on both tables; UPDATE only on the review and paid-outside columns; USAGE on the number sequence. No DELETE or TRUNCATE. The read-only role gets nothing here (Slice 5B adds a reporting view) |

## Backend

| Route | Permission | Notes |
|---|---|---|
| `POST /api/v1/orders/:id/refund-applications` | `refund.apply` (all staff profiles, Admin, Owner) | `request_id`, `reason`, optional `note`, `lines` (order line id and quantity). Staff must be able to see the order (a cancelled order only if they worked on it) |
| `GET /api/v1/refund-applications` | `refund.read` | `view` open, decided or all; optional `order_id`; paged, newest first |
| `POST /api/v1/refund-applications/:id/review` | `refund.review` (Owner, Admin) | `decision`, optional `note`, typed `approved_amount_pkr` and `delivery_charge_pkr` with an approval only |
| `POST /api/v1/refund-applications/:id/paid-outside` | `refund.review` | `amount_pkr`, `reference` (at most 100, no card or account numbers). Once, only after `APPROVED_MANUALLY` |

- Module: `apps/api/src/modules/refunds/index.ts`. It reads orders and writes nowhere on them; a test checks the source for that, checks the payment adapter has no refund, payout or transfer method, and checks that exactly these four refund routes exist.
- Idempotency: every write takes a `request_id`; a repeat returns the stored application; the same id with different details is `IDEMPOTENCY_CONFLICT`.
- Error codes: `REFUND_NOT_ALLOWED`, `REFUND_APPLICATION_EXISTS`, `REFUND_LINE_INVALID`, `REFUND_INVALID_TRANSITION`, `REFUND_AMOUNT_INVALID`, `REFUND_NOT_APPROVED`, `REFUND_PAID_OUTSIDE_EXISTS`.
- Audit (ids and statuses only, never reasons, notes or references): `REFUND_SUBMITTED`, `REFUND_REVIEWED` (from and to status), `REFUND_PAID_OUTSIDE_RECORDED` (the amount, which is a number and not personal data).
- Order timeline: "Refund application submitted", the review step ("under review", "approved manually", "declined", "closed") and "Recorded as paid outside OrderFlow". No amounts. Shown to everyone who can open the order.
- Staff order detail: each item now carries its `id`, which an application refers to.

## Frontend

| Place | Notes |
|---|---|
| Order detail (everyone with `refund.read`) | For a paid order that is dispatched, delivered or cancelled: a **Refund applications** section with the fixed label, the applications already recorded on the order, and a form with a quantity box per line (capped at the quantity ordered), a required reason and an optional note. While an application is open no new form is offered |
| Refund Applications (`/refunds`) | Staff navigation entry (three of the four entries now exist; Reports comes in Slice 5B). Fixed label at the top. Filters Open, Declined and closed, All. Each card shows number, status, order, customer, totals, reason, lines, who submitted and reviewed, typed amounts and the paid-outside record |
| Owner and Admin actions | Start review; Approve manually (typed approved amount and delivery-charge amount, optional note, with a line saying OrderFlow issues no payment); Decline (note required); Record as paid outside OrderFlow (amount and reference, with client checks that match the server); Close application. Staff see the cards without buttons |
| Wording | Statuses read Submitted, Under review, Approved manually, Declined, Closed. No wording says a refund was issued; the word "Refunded" appears nowhere |
| Offline | Recording and reviewing are online only; the buttons are disabled with the standard note |
| Customers | Never see refund screens or text. A customer opening `/refunds` is sent to the no-access page |

## Scenarios owned

25 and 61.

## Tests

| ID | Covers |
|---|---|
| 5A-S01 to S06 | Eligibility trigger; CHECKs and one open application per order; status graph, set-once columns and amount limits; the paid-outside rules; line rules and append-only; grants, read-only role, migration recorded |
| 5A-A01 to A11 | Submit for dispatched, delivered and cancelled orders with the order unchanged and replay; ineligible orders and scope; roles and CSRF; validation; one open per order (also two at once); list views; review graph, amounts and replay; paid-outside rules including once, label and no status change; declined and concurrent cases; timeline and order line ids; no money-moving path |
| 5A-U01 to U03 | Request shapes, the account-number rule, form helpers and exact wording |
| 5A-E01 to E08 | Browser: a real order taken to delivered, staff record from the order, Owner review, approval with typed amounts, paid outside with refusals, close, second application declined, keyboard use, customers see nothing, 375, 768 and 1280 px |
