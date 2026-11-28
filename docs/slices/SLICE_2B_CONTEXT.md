# Slice 2B: Dispatch and delivery

Plan: `plan.md` section 4 (Slice 2B). Migration: `0008_dispatch`. Depends on: 2A.
Mode: HITL (dispatch). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

An authorized user dispatches a fully checked order once with a tracking number, and later marks it delivered. The customer sees the tracking number. A failed check never writes anything.

## Database (`0008_dispatch`)

| Object | Rule |
|---|---|
| `orders.tracking_number` | `varchar(30)`, null until dispatch, then `^[A-Za-z0-9-]{6,30}$`. Allowed only when `dispatched_at` is set. Set once (the guard trigger function was replaced with the same rules plus this column). Partial index for exact lookup |
| `dispatches` | `id`, `order_id` (unique, FK restrict), `tracking_number` (same format CHECK), `courier_name` (50), `dispatched_by` (FK users), `created_at`. Only succeeded dispatches exist, so the unique key is "one succeeded dispatch per order" |
| Precondition trigger | BEFORE INSERT on `dispatches`: the order must be `PREPARING` and all five `checklist_steps` complete. Slice 4A replaces the function to add the open address request check |
| Immutability | Row triggers refuse UPDATE and DELETE and a statement trigger refuses TRUNCATE, for every role including the owner role |
| Checklist lock | BEFORE UPDATE on `checklist_steps`: refused once the order is `DISPATCHED`, `DELIVERED` or `CANCELLED` |
| Grants | App role: `SELECT, INSERT` on `dispatches`; `UPDATE (dispatched_at, delivered_at, delivered_by, tracking_number)` on `orders`. The read-only role cannot read `dispatches` |

## Backend

| Item | Where |
|---|---|
| `lifecycle.markDispatched`, `lifecycle.markDelivered` (still the only writer of lifecycle columns) | `apps/api/src/modules/lifecycle/index.ts` |
| `dispatchOrder` | `apps/api/src/modules/dispatch/index.ts` |
| `deliverOrder` | `apps/api/src/modules/delivery/index.ts` |
| `POST /api/v1/orders/:id/dispatch` | `dispatch.create`, CSRF |
| `POST /api/v1/orders/:id/deliver` | `delivery.confirm`, CSRF |
| Tracking number search and display | `q` also matches a tracking number exactly (case-sensitive); the queue rows and detail carry `tracking_number`; the customer order view and the public status view carry it too |

Behaviour worth knowing:
- Dispatch checks, in order, under the order row lock: replay of the same `request_id`, scope (404), `expected_version` (409 `ORDER_VERSION_CONFLICT` with `current_version`), already dispatched (409 `ALREADY_DISPATCHED`), lifecycle `PREPARING` (409 `INVALID_LIFECYCLE`), five steps done (409 `CHECKLIST_INCOMPLETE`). The tracking number is trimmed and checked before the transaction starts (400 `INVALID_TRACKING`). Every refusal writes nothing.
- `dispatched_at` comes from the server clock. No external call is made, so no lock is held across I/O. There is no undo.
- Two simultaneous dispatches: the second sees a changed version and fails; exactly one dispatch row and one audit event exist.
- Delivery: a repeat on a `DELIVERED` order returns the existing result for any `request_id` and any `expected_version`, and writes nothing. The optional note (200 characters) is stored as an exception note by the actor.
- Audit events: `ORDER_DISPATCHED` (order id, order number, tracking number) and `ORDER_DELIVERED` (order id, order number). No address, phone or note text.
- The timeline shows "Dispatched, tracking X" and "Delivered".
- The checklist is locked after dispatch both in the service (409 `INVALID_LIFECYCLE`) and in the database.

## Frontend

| Place | Notes |
|---|---|
| Order detail > Dispatch | Appears when the order is `PREPARING`. Below five steps it says how many are done. With five steps and `dispatch.create`: tracking number (and optional courier) and **Dispatch order**, disabled until the number is valid. The click opens a modal dialog with the fixed PRD wording; focus starts on **Go back**, Escape closes it, **Confirm dispatch** sends it. Without the permission: "Ready for dispatch" |
| Order detail > Dispatch and delivery | After dispatch: tracking number, dispatched and delivered times, and (with `delivery.confirm`) a delivery form with an optional note and **Mark as delivered**. After delivery: "Delivery is permanent" |
| Queue | Dispatched and Completed views (already present) now fill; rows show "Tracking X"; search finds the exact tracking number |
| My order | Tracking number once dispatched |
| Status link page | Tracking number once dispatched (the page already showed it when present) |

## Scenarios owned

8, 9, 10, 11, 12, 13, 14 and 16.

## Tests

| ID | Covers |
|---|---|
| 2B-S01 | Tracking CHECK boundaries (5, 6, 30, 31 and punctuation) |
| 2B-S02, S03 | Dispatch precondition trigger (including the app role); one dispatch per order |
| 2B-S04 | Dispatches immutable even for the owner role; app role insert and read only; read-only role denied |
| 2B-S05, S06 | `orders.tracking_number` rules; every set-once column and the no-going-back rule (scenario 16) |
| 2B-S07 | Checklist locked after dispatch, delivery and cancellation in the database |
| 2B-S08 | Migration and index present |
| 2B-A01 to A08 | Dispatch: success and audit, every precondition failure writes nothing, permissions and scope, stale version, idempotency, two simultaneous dispatches, tracking boundaries, checklist locked |
| 2B-A09, A10 | Delivery: permanent and repeat-safe, preconditions, permissions, note limit |
| 2B-A11, A12 | Timeline, exact tracking search and views, customer My order and status link |
| 2B-E01 to E08 | Browser: customer pays, Full staff finish and cannot dispatch, dialog wording and keyboard, dispatch, locked checklist, tracking search, customer view, delivery with note, 375 / 768 / 1280 px |
