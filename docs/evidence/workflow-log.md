# Slice 1A workflow log

Date: 2026-11-27
Branch: `slice/1A-sign-in`
Mode: HITL. The user approved the Slice 1A plan before implementation.
AI session link: No shareable session URL is available in this environment.

Implemented the identity-only workspace scaffold, migration and least-privilege grants, API authentication/RBAC/audit modules, mock OIDC account flows, sign-in and role-based landing pages, guarded demo seeding, and Slice 1A tests.

The test-first baseline was recorded before implementation. During implementation, runtime checks found and corrected the Prisma workspace schema path, app-role upsert permissions, mock OIDC interaction/consent handling, and post-sign-out navigation. Final test evidence is recorded in `test-evidence.md`.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Confirm the demo password before using the demo issuer.
- Confirm awareness that `docker compose down -v` removes the PostgreSQL data volume.

---

# Slice 1B workflow log

Date: 2026-11-27
Branch: `slice/1B-customer-order`
Mode: HITL. The user approved the Slice 1B plan (decisions D1 to D16) before implementation.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first: OpenAPI and shared schemas, `0002_orders` (products, orders, order lines, checklist rows, idempotency keys, set-once and lifecycle triggers, CHECKs) with the app-role grants in `docker/postgres/grants.sql`, the eight-product seed, the storefront, create-order, and own-orders endpoints, and the plain-CSS storefront (shop, quick view, bag drawer and page, checkout, my orders, order page).

Notable points:
- Concurrent duplicate requests are serialised with a transaction-scoped advisory lock on `(actor, request_id)` and then replay the stored result. This replaces the `INSERT ... ON CONFLICT DO NOTHING` wording in the plan; the behaviour (one order, same response) is the same and is tested (1B-A13).
- `UPDATE (updated_at)` on `products` is granted because PostgreSQL requires it for `SELECT ... FOR SHARE`.
- The client total is computed in BigInt minor units from live product prices; the delivery charge is not exposed by the API in 1B (it is `0.00`), so any difference would surface as `PRICE_CHANGED`.
- Failed attempts also count toward the per-user rate limit.
- The D1 column conflict is recorded in `docs/proposed-changes.md`; a rework item for the delivery charge is added to `plan.md` section 7.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Rebuild with `docker compose --env-file .env.example up --build` and walk through checkout once in a browser.
- Review the drafted product descriptions in `apps/api/scripts/seed.ts`.
- Record Gate 2 to 4 and the Accept decision in `plan.md` sections 9 and 10; merge.

## Slice 1B local run follow-up (2026-11-27)

Rebuilt the Slice 1B API, web, and mock OIDC containers after discovering the running stack still served the Slice 1A API (the storefront route returned 404). The current API then returned an empty product list. With the user's approval, ran the guarded seed against the configured Compose database; it completed and the storefront returned all eight products.

Verification after rebuild and seed: lint, typecheck, format check, 74 unit/integration tests, 17 SQL tests, and all 17 Playwright tests passed. API, mock OIDC, web, and PostgreSQL were healthy. The checkout walkthrough by a human and review of product descriptions are still pending. No slice acceptance or merge decision was made.


---

# Slice 1C workflow log

Date: 2026-11-28
Branch: `slice/1C-email-status-link` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first: OpenAPI and shared schemas, `0003_email_outbox` with grants, the `EmailAdapter` port and mock adapter, the single outbox insert inside the order transaction, after-commit delivery with `FAILED` marking and audit, `GET /admin/email-outbox`, the token status link with a per-IP limiter, `/track`, and the Admin & Health shell with the Email outbox section.

Notable points:
- The web app imports `@orderflow/shared` from its built `dist`; the first browser run failed until the shared package was rebuilt. `npm run typecheck` and `npm run build` already rebuild it.
- The staff navigation lists only pages that exist; each later slice adds its entry.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Read an outbox email by eye; confirm the wording.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 1D workflow log

Date: 2026-11-28
Branch: `slice/1D-catalogue-photos` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first: OpenAPI and shared schemas, `0004_product_images_settings` with grants, the image pipeline (`multer` memory storage, magic-byte check, `sharp` re-encode), product and image admin routes, settings routes, read-only upload serving, storefront photo and delivery-charge output, admin Products and Settings pages, and photos in the shop, quick view and bag.

Notable points:
- Adding Products and Settings changed the Admin & Health landing page, which broke one 1C browser step; that step was updated.
- A 1B SQL test pinned the old "products are read only" grant. It was updated to the new contract and the change is listed in the evidence file.
- The sign-in rate limit became configurable after a full browser run exceeded 20 sign-ins.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Take a photo on a phone from Admin & Health; review product text.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 1E workflow log

Date: 2026-11-28
Branch: `slice/1E-staff-queue` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first: OpenAPI and shared schemas, `0005_order_search`, `staffOrderScope`, the queue and detail queries, the phone-search guard, one shared order-creation path with the manual branch, the queue and detail panes, and the manual order form.

Notable points:
- Order creation was refactored into one internal path used by both sources, so the storefront branch and the manual branch cannot drift. The 1B and 1D order tests passed unchanged.
- `PAYMENT_ISSUE`, payment method, tracking number and the Needs attention groups cannot exist yet; the row fields are present with empty values and are filled by 1F, 2B and 4B.
- Five gaps were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Use the queue and the manual order form by eye on a desktop and a phone.
- Decide the proposed changes dated 2026-11-28.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 1F workflow log

Date: 2026-11-28
Branch: `slice/1F-payments` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: root dev scripts (first commit), `0006_payments`, the payment port and mock adapter, the `lifecycle` module (the only writer of lifecycle columns), the payments module, the signed webhook, manual confirmation, the review route, `PAYMENT_ISSUE` in the queue and detail, the demo pay page, the payment simulator, OpenAPI and shared schemas, the web payment section and the browser spec.

Notable points:
- A signed duplicate, a wrong amount, a wrong currency and an event for an unpayable order are all stored, so the Owner can see them; only a bad signature or a malformed body is not.
- The order row is locked before it is checked, so a webhook and a manual confirmation racing for one order cannot both pay it (tested).
- The customer field for the pay link is `checkout_url`, because the 1B rule keeps any `payment` field out of the customer view.
- A drift-check command I ran for the Prisma schema failed on a missing shadow database and its error message printed the local sandbox database URL (a throwaway sandbox credential, not a real secret). I did not use that command again.
- Eight items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Pay on the demo page and confirm a payment by eye on a desktop and a phone; run `npm run payment:simulate` with each fixture.
- Decide the proposed changes dated 2026-11-28 (Slice 1F section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.



---

# Slice 2A workflow log

Date: 2026-11-28
Branch: `slice/2A-staff-workspace` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0007_checklist_notes`, step-level checklist service with the epoch check, notes, timeline, Needs attention counts and filter with `SLA_OVERDUE`, Admin staff mode, OpenAPI and shared schemas, the checklist, notes and timeline panels, queue progress bars and attention chips, the Owner switch in Settings, and the browser spec.

Notable points:
- The checklist decides everything under the order row lock, including scope: an order the caller may not see is a 404 even for a valid step.
- Step permissions follow PRD scenario 33 (Picker 1 and 2, Inspector 3 to 5). My first reading of the split was wrong in the browser spec and in one UI label; the API tests had it right and the code was corrected.
- The first full browser run found three older cases broken by label and text collisions in my new screens; I changed the screens, not the older tests.
- Six items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Try each staff profile by hand (Picker, Inspector, Full staff, Admin with the staff-mode switch on and off, Owner) on a desktop and a phone.
- Decide the proposed changes dated 2026-11-28 (Slice 2A section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 2B workflow log

Date: 2026-11-28
Branch: `slice/2B-dispatch-delivery` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0008_dispatch`, the dispatch and delivery services (one transaction, row lock, version, lifecycle, five steps, tracking format), tracking number search and display, the dispatch form and confirmation dialog, the delivery form, the customer and status views, OpenAPI and shared schemas, and the browser spec.

Notable points:
- Every refusal writes nothing, and the database repeats the key rules (precondition trigger, one dispatch per order, set-once columns, locked checklist), so a bug in the service cannot break them.
- I changed one earlier test (1B-A19) because the plan puts the tracking number into the customer view; the change and its reason are in the evidence file.
- The browser spec failed twice on my own selectors before it passed (wrong customer label, a link hidden in the split-pane layout).
- Eight items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Dispatch and deliver an order by hand on a desktop and a phone; read the dialog wording against the PRD.
- Decide the proposed changes dated 2026-11-28 (Slice 2B section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 2C workflow log

Date: 2026-11-28
Branch: `slice/2C-offline` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0009_offline`, the offline sync service (per-item transactions, state validation, epoch check, permission re-check, Owner and Admin dispatch only under the override), the Owner override setting, the rejected-item audit and review, the OFFLINE_CONFLICT group, the connectivity monitor, device cache, device queue, service worker, dispatch lock and alert, banners, the override control and the Offline sync issues page, OpenAPI and shared schemas, and the browser spec.

Notable points:
- The server never trusts the client: staff cannot dispatch from the queue even with a forged item, and the override is checked again at sync time.
- The cache holds no phone or email and is wiped on sign-out; the queue is its own IndexedDB store.
- The browser spec needed several fixes before it passed (see the evidence file); most were test-setup problems, one was a real defect found by the test (the cache fetched the oldest orders instead of the newest).
- Two of the four packages named in the plan were not needed and were removed again.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Try offline mode by hand on a phone or tablet in airplane mode; read the alert and banner wording against the PRD.
- Decide the proposed changes dated 2026-11-28 (Slice 2C section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 3 workflow log

Date: 2026-11-28
Branch: `slice/3-stock-requests` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0010_stock_requests`, the stock hold module (filled in; it was a stub that never held anything), the report and review workflow, `STOCK_ISSUE`, the `stock_hold_hours` setting, order line stock state, the report form, the Stock requests page, the storefront wording, OpenAPI and shared schemas, and the browser spec.

Notable points:
- Holds are decided only when reading, from the database clock. There is no job.
- Report and checkout serialize on the product row (`FOR UPDATE` against `FOR SHARE`).
- The workflow lives in a second module, `stock-requests`, so that `stock` stays a leaf that order creation and the storefront can import without a cycle; this is recorded in `docs/proposed-changes.md`.
- Free text (the reporter's reason and the reviewer's note) is kept out of the audit trail.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Report, hold, decline and approve a product by hand on a desktop and a phone; check the storefront wording against the PRD and decide the badge wording if it should differ.
- Decide the proposed changes dated 2026-11-28 (Slice 3 section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 4A workflow log

Date: 2026-11-28
Branch: `slice/4A-address-requests` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0011_address_requests`, the address-requests module and routes, the open-request exclusion in `staffOrderScope`, the `ADDRESS_REQUEST_PENDING` refusal in checklist, dispatch and offline sync, the `ADDRESS_CHANGE_REQUEST` group, the `address_change_window_hours` setting, the customer form and help page, the Owner and Admin review section, OpenAPI and shared schemas, and the browser spec.

Notable points:
- The held state is a derived flag maintained by a database trigger; the application role cannot write it, and the orders guard refuses direct writes.
- Staff reads exclude a held order; write paths look it up with `includeHeld` so they can give a precise refusal. A concurrency defect found by test 4A-A11 was fixed in product code.
- Apply writes only the proposed address, keeps the old one in an append-only revision, and resets the checklist (epoch up, `CHECKLIST_RESET` audited, `PREPARING` back to `PAID`) when steps were done.
- The Needs attention order was corrected to follow the PRD.
- Three earlier tests had to change because of legitimate 4A behaviour; the reasons are in the evidence file.
- The sandbox database was rebuilt once after the environment lost its data; this is recorded in the evidence file.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Check the review screen by hand with a real-looking Pakistani address, on a desktop and a phone.
- Decide the proposed changes dated 2026-11-28 (Slice 4A section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


---

# Slice 4B workflow log

Date: 2026-11-28
Branch: `slice/4B-cancellation` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0012_cancellation`, `markCancelled` in the lifecycle module, `voidOpenAddressRequest` in the address-requests module, the new cancellation module and `POST /orders/:id/cancel`, the cancelled fields on the staff order detail, the Cancel dialog and cancelled note, OpenAPI and shared schemas, and the browser spec.

Notable points:
- The lifecycle graph already allowed `CANCELLED` from three states since 1B; this slice adds the data (reason, time), a CHECK that ties them to the status, and the set-once guard.
- Cancel and the address workflow share the order row lock with checklist and dispatch, so none of them interleave; this is tested over four rounds.
- Eight earlier test files created `CANCELLED` fixtures with a bare status update and had to write the new fields as well. A leftover-data problem in 3-A09 (155 pending synthetic stock requests had built up in the shared test database) was found at the same time and fixed in the test.
- The first browser run failed because the spec tried to find a cancelled order in the staff queue; staff have no Cancelled list by design, so the spec now opens it by link. The second failure was a Tab count in the spec itself.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Cancel an unpaid and a paid order by hand on a desktop and a phone; read the dialog wording and decide it.
- Decide the proposed changes dated 2026-11-28 (Slice 4B section).
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.

# Slice 5A workflow log

Date: 2026-11-28
Branch: `slice/5A-refunds` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL and API cases: `0013_refunds` (two tables, status graph, set-once and amount triggers, account-number CHECK), the refunds module and four routes, the audit events and timeline labels, the order line id on the staff order detail, the Refund Applications screen, the order-level section and form, OpenAPI and shared schemas, and the browser spec.

Notable points:
- The module only reads orders. A test reads its source and the payment adapter source, and lists the refund routes, to show there is no money-moving path (scenario 25).
- The paid-outside record is guarded in three places that agree: the request schema and the form (no card or account numbers), the module (status, once, amount), and the database (CHECK and trigger).
- Closing an application keeps the reviewer's typed amounts and note; the update uses COALESCE so a later status change cannot clear them, and the set-once trigger would refuse it anyway.
- Two older tests broke on leftover data in the shared test database, not on this slice's code: `2C-A14` (more than one page of unreviewed offline rejections) and, in the full browser run before this slice, `1D-E05b` (the catalogue spec left a visible product behind because its cleanup step did not wait for the save). Both tests were fixed; reasons are in the evidence file.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Record an application from a delivered order and review it as Owner by hand, on a desktop and a phone; read the wording and the fixed label.
- Decide the proposed changes dated 2026-11-28 (Slice 5A section).
- Docker only: migration 0013 was not run in containers.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.

# Slice 5B workflow log

Date: 2026-11-28
Branch: `slice/5B-reports` (local sandbox; not pushed)
Mode: HITL slice. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL cases: `0014_reporting_views` (four security-barrier views, read-only grants), the new `apps/analytics` service (secret check, read-only pool, the two reports), the API reports module and two routes, shared schemas, OpenAPI, compose, env example and dev launcher wiring, the Reports screen with the fourth navigation entry, and the browser spec including the demo path (scenario 68).

Notable points:
- The report SQL lives only in `apps/analytics`. A test scans the API source to show it never names a reporting view and holds no SQL.
- The negative-duration rule cannot be reached with real rows because the orders table already forbids it. It is tested on temporary tables shaped like the views, in one owner session.
- The first run of the analytics tests failed on a Postgres parameter type error in the test fixture and on a source-scan regex that matched the word "truncated"; both were test defects and were fixed in the tests.
- A web unit test found a real defect: the client range check accepted 30 February because `Date.parse` rolls the date over. The check now compares the round trip, like the shared schema.
- The first browser run failed in the keyboard step because a native date input has three inner fields, so one Tab does not leave it. The step now tests the buttons and the form submit by keyboard.
- A 5A source-scan test broke because the new report route mentions refunds; it now allows that read-only file and checks it declares only GET routes.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Rehearse the demo path once by hand (desktop and phone) and read the report wording.
- Decide the proposed changes dated 2026-11-28 (Slice 5B section).
- Docker only: migration 0014 and the `analytics` compose service (no host port) were not run in containers.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.


# Slice 5C workflow log

Date: 2026-11-28
Branch: `slice/5C-admin-health` (local sandbox; not pushed)
Mode: AFK for the screens, HITL for the role rules. Implemented on the owner's explicit instruction to complete all remaining slices in one pass. No per-slice plan approval was recorded; none is claimed.
AI session link: https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU

Implemented, tests first for the SQL cases: `0015_role_revocation` (the `revoke_user_role` function with the last-Owner guard, and its grant), the users module (list, grant, revoke, idempotency, audit), the health module that gathers counters exposed by the modules that own them, four admin routes, shared schemas, OpenAPI, the Health landing and Users and roles screens, and a browser spec.

Notable points:
- The plan said 5C needs no migration, but the application role cannot delete from `user_roles`, so removing a role needs a controlled database function. This is recorded in `docs/proposed-changes.md` for a human decision; it was not hidden.
- The service and the database both enforce the last-Owner rule and the customer and staff rule; the tests check the database side alone (SQL) and the service side (API).
- Two defects were test defects: the first list test searched the JSON for the text "ur-", which also matched the test emails; the fixture emails were renamed. The first browser run looked for demo accounts by their sign-in address (`@example.com`) while the database stores `@example.test`; the spec now searches the stored address.
- The Admin & Health landing changed from Products to Health, so one earlier browser step (`1D-E01`) now clicks the Products tab first.
- Items were recorded in `docs/proposed-changes.md` for a human to decide; none was applied to the read-only documents.

Decision: awaiting the human's Accept, Revise, or Reject review. No acceptance or merge decision has been recorded.

Human follow-up:
- Look at the Health panel and the Users and roles screen by hand (desktop and phone).
- Decide the proposed changes dated 2026-11-28 (Slice 5C section).
- Docker only: migration 0015 was not run in containers.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.

---

## Local integration (agent)

Kept by the Claude Code agent during the local integration of the delivered slices into local `main` (2026-11-29). Every delivered slice replaces this file whole; the agent appends this section again after each apply. Everything above this section is the delivered text, unchanged. Delivered code and integration fixes are kept apart: an integration fix is always its own commit, listed here. Full records: `docs/evidence/integration/`.

| Slice | Delivered code applied | Integration fixes (commits) | Notes |
|---|---|---|---|
| S1C | unchanged, implementation commit `30e6889` | none | Agent tooling issue only (manifest check listing); no slice defect |
| S1D | delivered code unchanged, implementation commit `721e2e5` | none | DELIVERY_CHARGE_PKR moved to system_settings (0004); 1B-S10 and 1C-E01 updated by the delivery for the new contracts |
| S1E | delivered code unchanged, implementation commit `7526755` | `deb5374` fix(1E): test 1E-A11 creates its own product (fixture depended on other files' data; assertions unchanged) | 1E-E07 performance test is opt-in (E2E_PERF=1); five open items in proposed-changes.md |
| S1F | delivered code unchanged, implementation commit `9f7698b` | none | 0006 strengthens orders_guard_update; root dev scripts and payment:simulate added; open items in proposed-changes.md |
| S2A | delivered code unchanged, implementation commit `f14adfc` | none | 0007 strengthens orders_guard_update (epoch only increases); open items in proposed-changes.md |
| S2B | delivered code unchanged, implementation commit `3a5b1db` | `8bf6b73` fix(2B): dialog title uses the fixed PRD text 'Dispatch order #<number>?' (test assertion now exact) | 0008 adds tracking set-once to orders_guard_update; amends 1B-A19 (delivered) |
| S2C | delivered code unchanged, implementation commit `e6e7580` | `955e2f5` re-applies the 2B dispatch title fix; `395d61d` fix(2C): offline sync tests independent of other test data (assertions unchanged) | Issue B reviewed: FR-07 device rules met; package and folder deviations recorded in proposed-changes.md |
| S3 | delivered code unchanged, implementation commit `375f043` | none | Stock holds evaluated on read, no timers; stock and stock-requests module split listed by the delivery for decision |
| S4A | delivered code unchanged, implementation commit `11252fe` | none | 0011 strengthens two triggers; column grants for Apply (address, epoch) protected by triggers; 3 earlier tests adjusted by the delivery (refusals kept) |
| S4B | delivered code unchanged, implementation commit `46dd669` | `ca29d02` re-applies the 1E-A11 and 2C test-isolation fixes to the S4B copies | 0012 backfill UPDATE affected 0 rows here; listed for human approval |
| S5A | delivered code unchanged, implementation commit `6f3fa91` | `ea50eb1` re-applies the 2C offline test fix; `72ccaf3` fix(5A): refunds SQL test creates its own product | Refund labels exact; no REFUNDED status; no money movement |
| S5B | delivered code unchanged, implementation commit `a4a6d4f` | none | Analytics isolated (read-only role, views only, constant-time secret, no host port); demo path test 5B-E01..E07 |
| S5C | delivered code unchanged, implementation commit `90a20e7` | none (added test `f9e952a` 5C-S08) | Issue A reviewed: technically safe, decision on the 'no DELETE' exception PENDING |

## 2026-11-29: sign-in reliability (agent session)

- Request: diagnose and durably fix sign-in on both local stacks (HITL: authentication). Plan presented first; the user chose: created accounts kept across restarts, role default tab, branch merged into local main with a Docker rebuild; staff-account creation by the Owner deferred ("not now", Owner only), recorded as a proposed slice. No password policy was chosen, so the environment value was kept (safer option).
- Root causes and fixes: see `docs/proposed-changes.md` "Sign-in reliability"; evidence in `docs/evidence/test-evidence.md` "Sign-in reliability".
- Not done by the agent: no push, no `.env` or `.env.example` edit, no change to `e2e.env`, no seed or reset, no `plan.md` decision. The user's own `plan.md` edit was left uncommitted and untouched.
