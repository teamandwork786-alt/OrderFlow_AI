# Slice 1E: Staff queue and manual orders

Plan: `plan.md` section 4 (Slice 1E). Migration: `0005_order_search`. Depends on: 1B, 1C, 1D.
Mode: HITL. Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

Owner, Admin and staff open a queue of the orders they may see, search it, and read an order. Owner, Admin and Intake enter a manual (phone or WhatsApp) order. Staff never see unpaid orders.

## Database (`0005_order_search`)

| Object | Rule |
|---|---|
| `orders.external_reference` | Optional, at most 100 characters; only manual orders may have one (`orders_external_reference_source`) |
| `orders.phone_normalized` | Generated from `recipient_phone`, digits only; cannot be written |
| `orders_phone_normalized_idx` | Exact phone lookup |
| `orders_queue_idx` | `(lifecycle_status, payment_verified_at)` for the Pending order |
| `orders_number_prefix_idx` | Prefix search on the order number |
| Grants | No change. The app role still cannot UPDATE or DELETE orders; the read-only role still cannot read them |

## Backend

| Item | Where |
|---|---|
| `staffOrderScope(actor)`: the one predicate for every staff order read | `apps/api/src/modules/orders/scope.ts` |
| Queue list and detail queries (raw SQL, scope applied in the query) | `apps/api/src/modules/orders/staff.ts` |
| One order-creation path for both sources; `createManualOrder` | `apps/api/src/modules/orders/index.ts` |
| `GET /api/v1/orders`, `GET /api/v1/orders/:id`, and the staff branch of `POST /api/v1/orders` | `apps/api/src/http/routes/orders.ts` |
| Phone search guard: `order.address.read`, 30 per minute per user | `apps/api/src/http/middleware/phone-search.ts` |
| New setting | `PHONE_SEARCH_LIMIT_PER_MINUTE` (default 30) |

Behaviour worth knowing:
- Owner and Admin (holders of `payment.confirm`) see every order. Staff profiles see paid orders and later; a cancelled order only if they completed a checklist step on it.
- The Awaiting payment and Cancelled views are refused with 403 for staff, and the scope would return nothing for them anyway.
- `q` matches an order-number prefix or part of the customer name, case-insensitively, with wildcard characters treated as text. It never searches address or email. `phone` matches only the full normalized number.
- The typed phone number is never logged: the request logger records method, status and correlation id only.
- A detail read outside the scope, an unknown id and a malformed id all return the same 404.
- Row fields filled by later slices are `payment_method: null` (1F), `tracking_number: null` (2B) and `attention_reasons: []` (4B). Staff scope gains the open-address-request exclusion in 4A.
- A manual order has `source = MANUAL`, no customer account, an optional email and reference, and starts `PENDING_PAYMENT`. It stores a confirmation email only when an email was typed.
- Cases that need `PAID` orders use database fixtures until Slice 1F.

## Frontend

| Route | Notes |
|---|---|
| `/orders` | Left pane: view buttons (Pending, Dispatched, Completed; Awaiting payment and Cancelled for Owner and Admin), name and number search, phone search (with `order.address.read`), rows with payment and lifecycle status, "N of 5" and tracking, paging at 25 |
| `/orders/:id` | Right pane: customer, phone and address (with permission), items, totals, checklist state (read only) |
| `/orders/new` | New manual order form with live total; one `request_id` per attempt |
| Below 900 px | One pane at a time: the detail replaces the queue, with a Back to the queue link |

The queue and detail components are the ones Slice 2A extends.

## Scenarios owned

6, 45 and 67.

## Tests

| ID | Covers |
|---|---|
| 1E-S01 to S05 | Generated phone column, indexes, reference rules, no later rewrite, read-only role |
| 1E-A01 to A03 | Staff never see unpaid orders (list, search, detail); Awaiting payment and Cancelled are Owner and Admin only |
| 1E-A04 to A07 | Views, row fields, sort and paging, order-number and name search |
| 1E-A08 to A10 | Exact phone search, number never logged, 30 per minute per user |
| 1E-A11, A12 | Detail content and 404s; customers, anonymous and capability-only roles refused |
| 1E-A13 to A20 | Manual orders: roles, server pricing, idempotency, refusals, validation, optional email, visibility, customer branch unchanged |
| 1E-A21 | Queue API p95 with 100 active orders (NFR-02) |
| 1E-U01 | Phone guard refuses a caller without `order.address.read` |
| 1E-E01 to E06 | Browser: manual order, queue views, staff scope, phone search, keyboard, 375 px |
| 1E-E07 | Opt-in (`E2E_PERF=1`): first queue render with 100 active orders |

## Human tasks

- Use the queue and the manual order form by eye on a desktop and a phone.
- Decide the open items in `docs/proposed-changes.md` dated 2026-11-28.
- Record Gate 2 to 4 and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10.
