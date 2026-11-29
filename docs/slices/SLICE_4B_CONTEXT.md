# Slice 4B: Cancellation and Needs attention

Plan: `plan.md` section 4 (Slice 4B). Migration: `0012_cancellation`. Depends on: 4A.
Mode: HITL (cancellation rules). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

An Owner or Admin cancels an order that has not been dispatched, with a reason. An open address change request on the order is closed in the same step. The five Needs attention groups show the right orders to the right roles, and a cancelled order leaves the groups that only cover live orders.

## Database (`0012_cancellation`)

| Object | Rule |
|---|---|
| `orders.cancellation_reason` | `varchar(200)`, null until cancelled |
| `orders.cancelled_at` | `timestamptz`, null until cancelled; set from the database clock |
| `orders_cancellation_fields` CHECK | `CANCELLED` always has both fields (reason not blank); every other status has neither |
| `orders_guard_update()` | Replaced: the 0011 rules plus "reason and time are set once". The lifecycle graph (already complete since 1B) is unchanged and still allows `CANCELLED` only from `PENDING_PAYMENT`, `PAID` and `PREPARING` and never leaves it |
| Backfill | Any order already `CANCELLED` (only hand-made test fixtures could be) gets `cancelled_at = created_at` and a stated placeholder reason so the CHECK holds. No earlier code could cancel an order |
| Grants | App role: `UPDATE (cancellation_reason, cancelled_at)` on `orders`. No other new grant; no DELETE or TRUNCATE |

## Backend

| Item | Where |
|---|---|
| `POST /api/v1/orders/:id/cancel` | `order.cancel` (Owner, Admin), CSRF, body `request_id`, `expected_version`, `reason` (1 to 200, trimmed) |
| Cancel workflow | `apps/api/src/modules/cancellation/index.ts` (new): idempotency, row lock, version check, lifecycle check, void the open request, `markCancelled`, audit, stored result |
| Lifecycle write | `markCancelled` in `lifecycle/index.ts` (the only module that writes lifecycle columns) |
| Void an open request | `voidOpenAddressRequest` in `address-requests/index.ts`: sets the request `VOID` with who and when; the 0011 sync trigger clears `has_pending_address_request`; audit `ADDRESS_CHANGE_VOIDED` (ids only) |
| Audit | `ORDER_CANCELLED` (order id, number, status it was cancelled from; never the reason) and `ADDRESS_CHANGE_VOIDED` |
| Staff order detail | `cancelled_at` and `cancellation_reason` (never in the customer view). Timeline shows "Cancelled" to everyone who can open the order and "Address change closed by the cancellation" to Owner and Admin |
| Cancelled view | Owner and Admin, newest cancellation first |

Behaviour worth knowing:
- Cancel takes the same order row lock as the checklist, dispatch and address workflows, so a cancel and any of them never interleave. If a step commits first the cancel is stale (409 `ORDER_VERSION_CONFLICT`); if the cancel commits first the step is refused.
- A held order (open address request) can be cancelled: Owner and Admin read every order, held or not.
- Cancelling moves no money. The payment method and reference stay on the order. Repayment is outside OrderFlow; a refund application is Slice 5A.
- Checklist progress is kept as history; the checklist is read-only afterwards.
- A payment event that arrives for a cancelled order is a payment issue until reviewed (1F behaviour, re-checked here).
- Staff see a cancelled order only if they completed a step on it, and only by opening it directly (there is no Cancelled list for staff).
- Customers see the status "Cancelled". The reason is never sent to them, and they cannot file an address request or pay a cancelled order.

## Needs attention (scenario 41)

All five groups were added by earlier slices as data. This slice checks them together:

| Group | Members | Visible to |
|---|---|---|
| `PAYMENT_ISSUE` | Unpaid order whose latest payment event was rejected; or an unreviewed event that arrived for an order that could not take payment (cancelled or already paid) | Owner, Admin |
| `OFFLINE_CONFLICT` | An unreviewed `OFFLINE_ACTION_REJECTED` | Owner, Admin |
| `SLA_OVERDUE` | `PAID`, no step done, waiting longer than `sla_unstarted_hours` | Everyone who can see the order |
| `ADDRESS_CHANGE_REQUEST` | `has_pending_address_request` | Owner, Admin |
| `STOCK_ISSUE` | `PAID` or `PREPARING` with an out-of-stock or held product | Owner, Admin |

The summary lists the groups in this order. Staff receive only `SLA_OVERDUE`; for every order they can see, `attention_reasons` shows only that group.

## Frontend

| Place | Notes |
|---|---|
| Order detail (Owner, Admin) | **Cancel order** opens a confirmation dialog (native `<dialog>`, so Escape closes it and focus returns to the button). It lists what cancelling does (closed for good; no money returned when the order was paid; an open address request is closed), asks for a **Reason (required)** with a 200-character counter, and enables **Cancel this order** only when a reason is typed. **Keep the order** closes it |
| Cancelled order | A "Cancelled" note with the date and the reason replaces the button. Staff who may open it see the note and a read-only checklist |
| Orders > Cancelled filter | Already present for Owner and Admin since 1E |
| Needs attention | One chip per visible group, with its count |

## Scenarios owned

15, 41 and 52.

## Tests

| ID | Covers |
|---|---|
| 4B-S01 to S04 | CHECK ties status, reason and time together; set-once reason and time and no way out of `CANCELLED`; cancel refused from dispatched and delivered; grants; cancel plus void in one transaction clears the flag; migration recorded |
| 4B-A01 to A08 | Cancel from each allowed status by Owner and Admin, nothing moves in the payment record, audit without the reason; roles, CSRF and validation; after dispatch and terminal; repeat and stale version; void of an open request with and without steps done, customer view; cancel versus checklist action (4 rounds); who sees a cancelled order; membership and visibility of all five groups, and cancelled orders leaving them |
| 4B-U01 to U02 | Cancel body shape; the five group labels in PRD order |
| 4B-E01 to E07 | Browser: dialog contents, Escape, keyboard confirm, reason shown, request closed, Cancelled filter, customer view, staff read-only view, five chips for Owner and one for staff, unpaid cancel, 375 and 768 px |
