# Slice 2C: Offline mode

Plan: `plan.md` section 4 (Slice 2C). Migration: `0009_offline`. Depends on: 2B.
Mode: HITL (override). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

Staff keep working on a phone or tablet when the internet drops. Cached orders stay readable, checklist actions wait on the device and are replayed in order when the connection returns. Dispatch is never available to staff offline. Owner and Admin may queue a dispatch offline only while the Owner has switched the override on, and the server decides again at sync time.

## Database (`0009_offline`)

| Object | Rule |
|---|---|
| `dispatches.is_offline` | `boolean NOT NULL DEFAULT false`. True for a dispatch applied from an offline queue |
| `dispatches.client_occurred_at` | `timestamptz`, the device time of the click. CHECK: only allowed when `is_offline`. The authoritative `dispatched_at` is always the server time |
| `system_settings` | New key `allow_offline_dispatch_override`, seeded `false`. The app role may change its value, not add or remove settings |
| `offline_conflict_reviews` | One row per reviewed rejected item (`audit_event_id` primary key, `reviewed_by`, `reviewed_at`). Insert-only; row triggers refuse UPDATE and DELETE and a statement trigger refuses TRUNCATE, for every role. The audit event itself stays immutable, so "reviewed" lives here |
| Index | Partial index on `audit_events (created_at)` for `OFFLINE_ACTION_REJECTED` |

## Backend

| Item | Where |
|---|---|
| `POST /api/v1/offline-sync` | `apps/api/src/modules/offline-sync/index.ts`, route in `http/routes/orders.ts`. Needs `orders.read`, CSRF. Each queued item runs in its own transaction through the same services as the online actions |
| `GET /api/v1/admin/offline-conflicts`, `POST /api/v1/admin/offline-conflicts/:id/review` | Owner and Admin. One review per item; the PK makes a second review a conflict |
| `PATCH /api/v1/settings/offline-dispatch-override` | `settings.owner` (Owner only), online, reason required, audited as `SETTING_CHANGED` |
| `OFFLINE_CONFLICT` Needs attention group | Owner and Admin only. Cleared when the order's rejected items are reviewed |
| `dispatch.dispatchOrder` | New offline options (roles, checklist epoch, device time) |
| Audit | `OFFLINE_ACTION_REJECTED` (type, order id, code; no personal data) and `OFFLINE_CONFLICT_REVIEWED` |

Behaviour worth knowing:
- Items are applied in queue order. A rejected item never blocks the items after it.
- A repeat of an already applied `request_id` returns `ALREADY_APPLIED` and writes nothing, including no new audit event.
- Checklist items are validated by state, not only by version: a stale `expected_version` is skipped as "already done" rather than failing the user; a `checklist_epoch` that differs from the order's current epoch is rejected as `CHECKLIST_RESET`.
- Step permissions are checked again at sync time (so Admin loses staff steps if the staff-mode switch was turned off meanwhile).
- DISPATCH is accepted only if the user is Owner or Admin now AND the override is on now; otherwise `OFFLINE_DISPATCH_NOT_AUTHORIZED`. A staff user, including one holding `cap_dispatch`, cannot dispatch from the queue even with a forged item.
- A queued dispatch is validated by state: dispatched elsewhere, incomplete, cancelled or reset orders are rejected and audited.
- The override flag is exposed through `/me` and `/settings` only to Owner and Admin; staff never see it as true.

## Frontend

| Place | Notes |
|---|---|
| Connectivity monitor | Pings `/health` every 15 seconds with a 3 second timeout; offline after 2 consecutive failures, or at once when the browser reports offline. A success resets the count |
| Banner | "You are offline" banner under the header, with a pending-actions note ("3 offline actions are waiting to be sent") and a sync report after a replay |
| Cache | Own IndexedDB database `orderflow-offline-cache`: the 200 most recently created orders, no phone, no email, address only with `order.address.read`; dropped after 12 hours, when another user signs in, and on sign-out. Refreshed at start, on reconnect and every 5 minutes |
| Queue | Own IndexedDB database `orderflow-offline-queue`, FIFO, only the allowed item types, wiped on sign-out. Never sends another user's items |
| Service worker | `vite-plugin-pwa`, app shell only (no API responses are cached) |
| Dispatch lock | Offline, the Dispatch button is disabled before it can be clicked and the alert is shown above it. The alert text is `Offline`, an em dash (U+2014), then `No dispatch available at the moment. Hold parcel until internet is restored.` (the em dash is written as an escape in the source) |
| Override (Owner) | Admin & Health > Settings, Owner only, online only, with a warning that the first device to synchronise wins, and a required reason |
| Override on | Owner and Admin see "Offline dispatch override is ON. Queued dispatches are applied when the connection returns." and the normal dispatch form; staff still see the alert |
| Admin & Health > Offline sync issues | Lists rejected items with order, action, code and time; **Mark as reviewed** once per item; a Reviewed list |
| Online-only features | Phone search and other online-only controls are disabled with a note while offline |

TanStack Query runs with `networkMode: "always"` so the cache fallback is reached when offline.

## Scenarios owned

20, 21, 22, 23, 24, 34, 42 and 43.

## Tests

| ID | Covers |
|---|---|
| 2C-S01 to S04 | Dispatch columns and device-time CHECK; override seeded off and setting rules; conflict reviews insert-only and immutable; migration recorded |
| 2C-A01 to A16 | Replay in order and idempotency; per-item transactions; epoch reset; step permissions at sync; no staff or cap_dispatch dispatch; Owner dispatch with override off rejected; Owner and Admin dispatch applied and flagged with override on; state validation; audit without personal data; validation and guards; Owner-only override with reason; flag visibility; OFFLINE_CONFLICT group; review once; timeline visibility |
| Web unit (20) | Queue order, de-duplication and allowed types; local checklist application; cache size, no phone or email, address rule, 12 hour and sign-in expiry, sign-out wipe; connectivity rules and PRD numbers; sync request shape, retry, reset and refusal handling |
| 2C-E01 to E10 | Browser with the network cut: cache and queue replay, no phone or email on device, exact alert above a disabled button, online-only limits, Owner-only override and warning, staff alert with override on, Owner offline dispatch applied at sync, stale item reported and reviewed by keyboard, sign-out wipe, 375 and 768 px |
