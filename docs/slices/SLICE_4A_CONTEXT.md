# Slice 4A: Address change requests

Plan: `plan.md` section 4 (Slice 4A). Migration: `0011_address_requests`. Depends on: 3.
Mode: HITL (reset rules). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

A customer who typed a wrong address asks for a correction before the order is dispatched, within `address_change_window_hours` (default 4). While the request is open the order disappears from staff work. An Owner or Admin compares the two addresses and either applies the new one (checklist reset, order back to `PAID`) or declines with a reason (progress kept).

## Database (`0011_address_requests`)

| Object | Rule |
|---|---|
| `address_change_requests` | `id`, `order_id`, `requested_by`, `proposed_address` (500), `status` (`OPEN`, `APPLIED`, `DECLINED`, `VOID`), `decision_reason` (200), `decided_by`, `decided_at`, `created_at` |
| One open request per order | Partial unique index `address_change_requests_one_open` on `(order_id) WHERE status = 'OPEN'` |
| CHECKs | Non-blank address; status values; an open row has no decision fields; a decided row names who and when; a decline also carries a reason |
| Guard trigger | The proposed address and every other column except the decision columns never change; only an `OPEN` row can be decided; DELETE and TRUNCATE are refused for every role |
| Filing trigger | Refuses a request after `address_change_window_hours` (database clock) or for an order that is dispatched, delivered or cancelled |
| `orders.has_pending_address_request` | Derived by a SECURITY DEFINER trigger on the request table. The app role has no grant on it, and the orders guard refuses a direct write |
| `order_address_revisions` | Append-only, one row per applied request, keeps the previous address |
| `orders_guard_update()` | Replaced: the 0008 rules plus "delivery address changes only to the proposed address of an `OPEN` request, before dispatch" and the flag guard |
| `dispatches_check_preconditions()` | Replaced: also refuses a dispatch while an `OPEN` request exists |
| `address_change_window_hours` | Seeded `4` in `system_settings` |
| Grants | App role: `SELECT, INSERT` on both tables; `UPDATE (status, decision_reason, decided_by, decided_at)` on the requests; `UPDATE (delivery_address, checklist_epoch)` on `orders`. The read-only role has no access |

`VOID` is not set by this slice. It is reserved for Slice 4B, where cancelling an order closes its open request.

## Backend

| Item | Where |
|---|---|
| File, list, apply, decline | `apps/api/src/modules/address-requests/index.ts` |
| `POST /api/v1/my/address-change-requests` | `customer.address_request.create`, CSRF, `request_id`; own order or 404 `ORDER_NOT_FOUND` |
| `GET /api/v1/address-change-requests` | `order.address.update` (Owner, Admin); `status=OPEN` (default) or `ALL` |
| `GET /api/v1/orders/:id/address-change-requests` | `order.address.update`; one order's history |
| `POST /api/v1/orders/:id/address-change-requests/:requestId/apply` and `/decline` | `order.address.update`, CSRF; apply takes `expected_version`, decline a reason |
| Hold | `staffOrderScope` hides an order with an open request from every staff read; write paths (checklist, dispatch, offline sync) read it with `includeHeld` and refuse with 409 `ADDRESS_REQUEST_PENDING` |
| `ADDRESS_CHANGE_REQUEST` group | `orders/staff.ts`, Owner and Admin only; the Needs attention order now follows the PRD: payment issue, offline conflict, SLA overdue, address change, stock issue |
| `address_change_window_hours` | In `/settings` and `PATCH /settings/operations` (integer 1 to 72, reason required, audited) |
| Audit events | `ADDRESS_CHANGE_REQUESTED`, `ADDRESS_CHANGE_APPLIED`, `ADDRESS_CHANGE_DECLINED` (ids only, never an address or the reason) and `CHECKLIST_RESET` (steps done and the new epoch) |

Behaviour worth knowing:
- Filing locks the order row; every checklist action and dispatch locks the same row, so a request and an action never interleave. An action that commits first is kept and the request then sees its steps.
- Apply writes exactly the proposed address (never a staff-edited one), stores a revision with the previous address, and then: if steps were done, resets them, increases `checklist_epoch`, records `CHECKLIST_RESET`, and returns a `PREPARING` order to `PAID` through the lifecycle module; if no step was done it only bumps the order version. Offline items queued before the reset are rejected at sync as `CHECKLIST_RESET` (the 2C behaviour).
- Decline keeps the address, the steps and the order version, and releases the order back to the staff queue.
- Apply on an address equal to the current one is 422 `ADDRESS_UNCHANGED`. A stale `expected_version` is 409 `ORDER_VERSION_CONFLICT`. A request that is already decided is 409 `NO_OPEN_ADDRESS_REQUEST`.
- Staff who open a held order get 404 (same as any hidden order); the web shows "On hold" when a page already open meets the refusal.
- Customers see their latest request on their own order (proposed address, status, the decline reason) and whether they may ask again; nothing staff-only.

## Frontend

| Place | Notes |
|---|---|
| `/my-orders/:orderNumber` | "Wrong address?" card with **Report a wrong address**: a textarea (**Correct delivery address**) and **Send request**. After sending it shows the open request; the delivery address stays as it was. A decline shows the reason and lets the customer ask again |
| `/help/address-change` | Lists the customer's orders that can still be corrected and links to each |
| Order detail (Owner, Admin) | Side-by-side current and requested address, a warning that applying resets the done checklist steps, **Apply new address**, **Decline** (a reason is required before the button is enabled) and the earlier requests |
| Order detail (staff) | "On hold: the customer asked to change the address. An Owner or Admin must decide it first." when a refusal arrives |
| Offline queue | A queued item refused with `ADDRESS_REQUEST_PENDING` shows the same hold text |
| Needs attention | The "Address change" chip now carries a count (Owner and Admin) |

## Scenarios owned

19, 38, 39, 40, 48, 49, 50, 51 and 53.

## Tests

| ID | Covers |
|---|---|
| 4A-S01 to S08 | One open request per order; CHECK rules; immutable proposal and status graph; window and lifecycle at filing; the derived flag; address guard; dispatch refusal while open; append-only revisions, grants, setting and migration recorded |
| 4A-A01 to A14 | Filing, replay and the second-request refusal; ownership, roles, CSRF, validation; window and lifecycle; staff hold (list, search, detail, checklist, dispatch); apply with and without steps done; decline; one-open-request rules; dispatched order; offline queue after a reset; concurrency of a request and a checklist action; Owner and Admin lists; customer view; the setting |
| 4A-U01 to U03 | Address form rules and fixed wording |
| 4A-E01 to E06 | Browser: customer files a request, staff are held out, Owner finds it under Address change and reads both addresses with the warning, decline with a required reason, second request applied by keyboard (new address, checklist back to 0 of 5), `/help/address-change`, 375, 768 and 1280 px |
