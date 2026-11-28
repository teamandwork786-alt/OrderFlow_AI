# Slice 2A: Staff workspace and checklist

Plan: `plan.md` section 4 (Slice 2A). Migration: `0007_checklist_notes`. Depends on: 1F.
Mode: HITL (permissions). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

Staff open a paid order in the split pane and complete the checklist steps their profile allows. The Owner decides whether Admin accounts may also work the checklist. Staff can add append-only exception notes and read a timeline of what happened.

## Database (`0007_checklist_notes`)

| Object | Rule |
|---|---|
| `orders.checklist_epoch` | Integer, default 0, never negative. The guard trigger function was replaced (same rules as 0006) so the value can only increase. The app role has no UPDATE grant on it yet; the writer arrives with Slice 4A |
| `order_notes` | `id`, `order_id` (FK, restrict), `author_id` (FK to users), `body` (1 to 500 characters, not blank after trimming), `created_at`. Row triggers refuse UPDATE and DELETE even for the owner role; a statement trigger refuses TRUNCATE |
| `audit_events_order_id_idx` | Partial expression index on `details ->> 'order_id'` so the timeline reads one order quickly |
| `system_settings` | `admin_can_perform_staff_tasks` seeded as `false` |
| Grants | App role: `SELECT, INSERT` on `order_notes`; `UPDATE (is_completed, completed_at, completed_by)` on `checklist_steps`. The read-only role cannot read notes |

## Backend

| Item | Where |
|---|---|
| `lifecycle.startPreparing`, `lifecycle.revertToPaid` (still the only writer of lifecycle columns) | `apps/api/src/modules/lifecycle/index.ts` |
| `changeChecklistStep` | `apps/api/src/modules/checklist/index.ts` |
| `addOrderNote` | `apps/api/src/modules/notes/index.ts` |
| `getAttentionSummary`, `getOrderTimeline`, `SLA_OVERDUE`, `reason` filter, detail additions | `apps/api/src/modules/orders/staff.ts` |
| Admin staff mode (`getAdminStaffMode`, `setAdminStaffMode`) | `apps/api/src/modules/settings/index.ts` |
| `POST /api/v1/orders/:id/checklist/:step/:action` (`action` is `complete` or `undo`) | `orders.read`, CSRF, step permission checked in the service |
| `POST /api/v1/orders/:id/notes` | `order.exception.record`, CSRF, idempotent per `request_id`, 201 |
| `GET /api/v1/orders/:id/timeline` | `orders.read`, scoped like the detail |
| `GET /api/v1/orders/attention` | `orders.read`; only the groups the caller may see |
| `PATCH /api/v1/settings/admin-staff-mode` | `settings.owner` (Owner only), CSRF, reason 1 to 200 characters, audited |
| `GET /api/v1/orders?reason=...` | Needs attention filter; ignores `view` |

Behaviour worth knowing:
- Checklist order of checks, all under the order row lock: replay of the same `request_id`, step permission (`canPerformStep`, 403 `STEP_NOT_PERMITTED`), order in the caller's scope (404 otherwise), lifecycle `PAID` or `PREPARING` (409 `INVALID_LIFECYCLE`), epoch equals what the user saw (409 `CHECKLIST_RESET`), then step order. Complete: 409 `STEP_ALREADY_DONE` or `STEP_OUT_OF_ORDER`. Undo: 409 `STEP_NOT_LATEST`.
- Completing step 1 moves `PAID` to `PREPARING`; undoing step 1 moves it back. Each transition adds 1 to `order_version`.
- Picker/Packer may do steps 1 and 2, Inspector 3 to 5, Full staff and Owner all five. Admin may do all five only while Admin staff mode is on. Undo needs permission for that step.
- Admin staff mode is read from the setting on every request, so turning it off takes effect on the next call. `/me` reports `flags.admin_can_perform_staff_tasks` and `allowed_checklist_steps`.
- Audit events (strict allowlists, no personal data): `CHECKLIST_STEP_COMPLETED`, `CHECKLIST_STEP_UNDONE` (order id, order number, step) and `ORDER_NOTE_ADDED` (order id, note id; never the text).
- Needs attention groups are data. 2A defines `PAYMENT_ISSUE` (Owner and Admin only) and `SLA_OVERDUE` (everyone who can see the order: paid, no step done, waiting longer than `sla_unstarted_hours`). Later slices add `OFFLINE_CONFLICT`, `STOCK_ISSUE` and `ADDRESS_CHANGE_REQUEST`; a filter for a group that does not exist yet returns an empty list.
- The timeline holds order placed, payment verified (gateway or manual), checklist steps and notes. Payment problem events are shown to Owner and Admin only. It carries no customer contact details.

## Frontend

| Place | Notes |
|---|---|
| Order detail > Checklist | Progress bar and "N of 5", five numbered collapsible steps. Locked steps say "Complete step N first". Undo only on the latest step. A step the profile cannot do reads "Needs inspector" or "Needs picker or packer". "Ready for dispatch" at 5 of 5. Server errors reload the order and explain what changed |
| Order detail > Exception notes | Newest last, author and time, no edit or delete. The form shows only with `order.exception.record` |
| Order detail > Timeline | Oldest first |
| Queue | Needs attention chips (counts from the server, press to filter, press again to clear), a progress bar and "N of 5" on each row, badges for attention reasons |
| Admin & Health > Settings | Admin staff mode switch. Owner can change it with a reason; Admin sees the state and "Only the Owner can change this" |

Not changed: the staff navigation still has Orders and Admin & Health only. The final four entries are added by the slices that build Refund Applications (5A) and Reports (5B); see `docs/proposed-changes.md`.

## Scenarios owned

7, 18, 33, 44, 46, 63 and 64. Scenario 46's clause about orders with an open address request is completed by Slice 4A.

## Tests

| ID | Covers |
|---|---|
| 2A-S01 to S06 | `order_notes` append-only (owner role and TRUNCATE included) and body rules; `checklist_epoch` default and monotonic; app role limited to three checklist columns; staff-mode setting seeded off and not insertable or deletable by the app role; read-only role cannot read notes; audit index and migration present |
| 2A-A01 | Order, undo only the latest, lifecycle changes, error codes |
| 2A-A02 | Per-profile step permissions, undo permission |
| 2A-A03 | Admin staff mode: default off, Owner only, reason, CSRF, audit, `/me` flags |
| 2A-A04 | Lifecycle guards and scope (404 for staff outside scope) |
| 2A-A05, A06 | Epoch mismatch, idempotent replay and conflict, simultaneous completion |
| 2A-A07, A08 | Authentication, roles, CSRF, validation; detail additions |
| 2A-A09, A10 | Notes: create, roles, audit without text, limits, scope, idempotency |
| 2A-A11 | Timeline: kinds, order, no personal data, hidden payment problems, scope |
| 2A-A12, A13 | `SLA_OVERDUE`, `reason` filter, per-role attention counts |
| 2A-E01 to E07 | Browser: Owner prepares an order; Picker works steps 1 and 2 and sees step 3 read-only; notes and timeline; Inspector finishes by keyboard; Admin staff mode round trip; attention groups per profile; 375, 768 and 1280 px |
