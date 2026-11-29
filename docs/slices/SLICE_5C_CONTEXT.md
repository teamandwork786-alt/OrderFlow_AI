# Slice 5C: Users, roles and Admin & Health

Plan: `plan.md` section 4 (Slice 5C). Migration: `0015_role_revocation` (the plan says "none"; see `docs/proposed-changes.md`). Depends on: 5B.
Mode: AFK for the screens, HITL for the role rules. Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

The Owner and Admin give and take roles (all ten), and read one status panel: database state, payment, offline sync, address, stock and email figures, and the switches. Admin & Health now opens on that panel. The settings page, offline sync issues, stock requests, products and email outbox were built in earlier slices and stay as they are.

## Database (`0015_role_revocation`)

- `revoke_user_role(p_user_id uuid, p_role_id varchar) RETURNS boolean`, `SECURITY DEFINER`, `search_path = public, pg_temp`, owned by the owner role. It locks the user row, removes one `user_roles` pair and returns whether a row went. For `owner` it takes a transaction advisory lock and refuses (SQLSTATE 23514, constraint `user_roles_last_owner`) when the account is the only Owner.
- Why a function: the application role has `SELECT, INSERT` on `user_roles` and no `DELETE` (AGENTS: no `DELETE` or `TRUNCATE` for the app role). The function is the only way the app role can take a role away, and only one pair at a time. `GRANT EXECUTE` goes to `orderflow_app` in `docker/postgres/grants.sql`; `PUBLIC` and the read-only role cannot run it.
- Additive and forward-only. No table changes. The existing trigger that keeps customer and staff roles apart still runs on insert.

## Backend

| Route | Permission | Notes |
|---|---|---|
| `GET /api/v1/admin/health` | `system.manage` | Counts, times and switch states. `Cache-Control: no-store` |
| `GET /api/v1/admin/users?search=&role=&page=&page_size=` | `users.manage` | Name and email; the identity subject is never returned. Search treats `%` and `_` as plain text |
| `POST /api/v1/admin/users/{id}/roles` | `users.manage`, CSRF | Body `{request_id, role}` (strict) |
| `POST /api/v1/admin/users/{id}/roles/revoke` | `users.manage`, CSRF | Same body |

Role rules (all in `apps/api/src/modules/users/index.ts`, with the database as a second guard):
- Only an Owner grants or revokes `owner`: an Admin gets 403 `OWNER_ROLE_RESTRICTED`.
- Nobody changes their own roles: 409 `SELF_ROLE_CHANGE_NOT_ALLOWED`.
- A customer role and a staff role are never on one account: 409 `ROLE_COMBINATION_NOT_ALLOWED` (the trigger refuses the same).
- The last Owner keeps the role: 409 `LAST_OWNER` (the function refuses the same, for two requests racing).
- Revoking a role the account does not hold: 409 `ROLE_NOT_ASSIGNED`. Granting a role already held changes nothing and writes no audit event.
- Both writes are idempotent on `request_id` (same id and details replays; same id with different details is 409 `IDEMPOTENCY_CONFLICT`).
- Audit events `ROLE_ASSIGNED` and `ROLE_REVOKED` carry the acting user, the target user id and the role, nothing else.
- Revocation takes effect on the target's next request (the session loads the roles each time). An account left with no role is signed out; at its next sign-in it becomes a customer account like any new one.

Health counters, each read through the module that owns the data: last payment event time and rejected payment events in 24 hours (payments); rejected offline items with no review (offline sync); open address change requests (address requests); active stock holds and pending stock requests (stock requests); failed emails in 24 hours (email); the offline dispatch override and Admin staff mode (settings); payment and email adapter names; database state from `SELECT 1`.

## Frontend

- Admin & Health opens on **Health**: twelve figures with counts and the place to look when one is not zero; refreshes every minute; keeps the last figures if a refresh fails.
- **Users and roles** (tab shown to people with `users.manage`): search by name or email, role filter, pager, a pill per role, "Add role" with a choice limited to what is allowed, two-step removal ("Yes, remove it" or "Keep it"), a "You" marker. The screen hides what the server would refuse: no Owner role for an Admin, no change to your own account, no customer role next to a staff role. The server stays the authority and its message is shown if it refuses. Changes need a connection; offline the buttons are disabled with the usual note.

## Scenarios owned

None (plan). Scenario 32 (roles and the Owner rule) is exercised here.

## Tests

| ID | Covers |
|---|---|
| 5C-S01 to S07 (SQL) | App role cannot `DELETE` or `TRUNCATE` `user_roles`; the function removes one pair; the read-only role cannot run it; `SECURITY DEFINER`, owner and search path; the last Owner is refused; customer and staff exclusion still holds; migration recorded |
| 5C-A01 to A11 (API) | Who may call each route (401, 403, CSRF); list search, role filter, paging, no identity subject; grant with audit, replay and conflicting replay; revoke is immediate, signs out an account with no role; Admin cannot touch the Owner role, the Owner can; all ten roles assignable, customer and staff never combined; self change and bad input; last Owner; health access and shape; counters follow the data; audit details are identifiers only and the service source has no `DELETE` |
| 5C-U01 to U05 (web unit) | Roles offered per actor and account; combination rule; strict request body; health schema |
| 5C-E01 to E08 (browser) | Health panel with every counter; Owner adds and removes a role (including "Keep it"); no staff role offered to a customer account and no customer role to a staff account; no edits on your own row; Admin sees no Owner option and cannot remove the Owner role; other staff are sent away; 375, 768 and 1280 px; keyboard use |

## Human tasks

- Look at the Health panel and the Users and roles screen by hand on a desktop and a phone.
- Decide the proposed changes dated 2026-11-28 (Slice 5C section), above all the migration that the plan said was not needed.
- Docker only: migration 0015 was not run in containers.
