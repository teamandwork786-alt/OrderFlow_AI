# S1E: Staff queue, search and manual orders

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T02:16:40+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S1E: Staff queue, search and manual orders |
| Linked requirements | FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope |
| PRD references | PRD FR-03, TA Req 1 (search); PRD section 12 scenarios 6, 45, 67 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Ibrahim) |
| Branch | `slice/1E-staff-queue` |
| Main commit before | `2d9103a` |
| Evidence skeleton commit | n/a |
| Implementation commit | `7526755` |
| Fix commits | `deb5374` |
| Branch evidence commit | `4986a61` |
| Merge commit | `38d064c` |
| Tag | `integrated-S1E` (annotated) |
| Migration | `0005_order_search` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 1E | Admin/Owner/Intake create a manual order and find any order they may open; staff never see unpaid orders. | PRESENT |
| Person and outcome | plan.md section 3 | Admin/Owner/Intake create manual orders and find any order by number, name, tracking or exact phone | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 6, 45, 67. | PRESENT |
| Context document | `docs/slices/SLICE_1E_CONTEXT.md` (delivered) | Owner, Admin and staff open a queue of the orders they may see, search it, and read an order. Owner, Admin and Intake enter a manual (phone or WhatsApp) order. Staff never see unpaid orders. | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL (authorization)
- Slice context: Mode: HITL. Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S1E, `slice-manifest.txt` (36 lines for S1E), `S1E/docs/slices/SLICE_1E_CONTEXT.md`, `S1E/apps/api/prisma/migrations/0005_order_search/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T02:10:45+05:00 | Started from main 2d9103a (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base 2d9103a |
| 2026-11-29T02:10:45+05:00 | Created branch slice/1E-staff-queue from main 2d9103a | Prompt 04 step 2 | git switch -c slice/1E-staff-queue | created |
| 2026-11-29T02:10:45+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S1E; migration statements listed | 36 files; new=16; replace-unchanged=18; replace-with-local-change=2; local-change files: docs/evidence/test-evidence.md docs/evidence/workflow-log.md  |
| 2026-11-29T02:10:45+05:00 | Applied S1E and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 36; manifest lines: 36; EXTRA (not in manifest): none; git diff --check: clean; package files: none |
| 2026-11-29T02:11:40+05:00 | Branch verification: unit 1E-A11 FAIL (125/126); browser 1 skipped | Gate 2 | verify-all.sh S1E-branch orders-queue | lint/typecheck/format/build exit 0; unit 1 failed 125 passed; SQL 39/39; browser 1 passed, 1 skipped (1E-E07 opt-in performance test, skipped unless E2E_PERF=1) |
| 2026-11-29T02:12:51+05:00 | Reproduced 1E-A11 in isolation | Root-cause check | TEST_ARGS=apps/api/tests/staff-orders.integration.test.ts run-isolated-tests.sh test (fresh database, only this file) | Tests  1 failed / 20 passed (21) |
| 2026-11-29T02:12:58+05:00 | Implementation commit 7526755 with the guide's exact message | Prompt 04 step 9 | git add -A (36 staged, all in the S1E manifest); git commit -F <message from DELIVERY_GUIDE.md> | 7526755: feat(1E): staff queue, search and manual orders |
| 2026-11-29T02:13:38+05:00 | Fix commit deb5374: 1E-A11 creates its own product | Test fixture depended on rows from other files; fails on a fresh database | Edit apps/api/tests/staff-orders.integration.test.ts (productFixture, WHERE id = $2); prettier and eslint on the file; re-ran the file alone on a fresh database | file alone: 21 passed (21); commit deb5374 |
| 2026-11-29T02:14:45+05:00 | Branch verification repeated after the fix | Prompt 01 step 7: re-run the failing check and every check the fix could affect | verify-all.sh S1E-branch orders-queue | all exit 0; unit 126/126; SQL 39/39; browser 1 passed, 1 skipped (1E-E07 opt-in) |
| 2026-11-29T02:14:57+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S1E 2d9103a | 14 PASS, 0 FAIL/REVIEW |
| 2026-11-29T02:14:57+05:00 | Branch evidence commit 4986a61 | Prompt 01 step 8 | gen-record.mjs S1E branch; logs copied; carried sections re-appended | 4986a61 |
| 2026-11-29T02:14:57+05:00 | Merged into main: 38d064c | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/1E-staff-queue -m 'merge: Slice 1E staff queue, search and manual orders into main' | merge 38d064c, parents 2d9103a 4986a61, no conflicts, tree identical to branch tip 4986a61 |
| 2026-11-29T02:16:39+05:00 | Annotated tag integrated-S1E on merge 38d064c | Prompt 04 step 10 | git tag -a integrated-S1E 38d064c | tag -> 38d064c |
| 2026-11-29T02:16:39+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S1E 2d9103a | 14 PASS, 0 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T02:10:45+05:00 slice-tools.sh preview S1E (before apply, HEAD 2d9103a)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S1D/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S1D/docs/evidence/workflow-log.md)
preview S1E: 36 files; new=16; replace-unchanged=18; replace-with-local-change=2
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/config.ts apps/api/src/http/routes/orders.ts apps/api/src/modules/orders/index.ts apps/web/src/model/admin-api.ts apps/web/src/model/api-client.ts apps/web/src/view/app.tsx apps/web/src/view/landing-pages.tsx apps/web/src/view/styles.css apps/web/tests/e2e/identity.spec.ts docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md .env.example packages/shared/src/api-types.d.ts packages/shared/src/permissions.ts packages/shared/src/schemas.ts plan.md README.md 
migration 0005_order_search statements:
3:ALTER TABLE orders
10:ALTER TABLE orders
15:CREATE INDEX orders_phone_normalized_idx ON orders (phone_normalized);
18:CREATE INDEX orders_queue_idx ON orders (lifecycle_status, payment_verified_at);
21:CREATE INDEX orders_number_prefix_idx ON orders (order_number text_pattern_ops);
2026-11-29T02:10:45+05:00 apply-slice.sh S1E .
applied S1E to .
2026-11-29T02:10:45+05:00 slice-tools.sh postapply S1E
postapply S1E: delivered files identical in working tree: yes
changed paths: 36; manifest lines: 36; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: clean
 20 files changed, 1200 insertions(+), 157 deletions(-)
package files changed: none
```

Files in the delivery folder:

`.env.example`, `README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0005_order_search/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/config.ts`, `apps/api/src/http/middleware/phone-search.ts`, `apps/api/src/http/routes/orders.ts`, `apps/api/src/modules/orders/index.ts`, `apps/api/src/modules/orders/scope.ts`, `apps/api/src/modules/orders/staff.ts`, `apps/api/tests/phone-search-guard.test.ts`, `apps/api/tests/sql/order-search.test.ts`, `apps/api/tests/staff-orders.integration.test.ts`, `apps/web/src/controller/orders.ts`, `apps/web/src/model/admin-api.ts`, `apps/web/src/model/api-client.ts`, `apps/web/src/model/orders-api.ts`, `apps/web/src/view/app.tsx`, `apps/web/src/view/landing-pages.tsx`, `apps/web/src/view/manual-order-form.tsx`, `apps/web/src/view/order-detail-panel.tsx`, `apps/web/src/view/order-labels.ts`, `apps/web/src/view/order-queue.tsx`, `apps/web/src/view/orders-page.tsx`, `apps/web/src/view/styles.css`, `apps/web/tests/e2e/identity.spec.ts`, `apps/web/tests/e2e/orders-queue.spec.ts`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_1E_CONTEXT.md`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/permissions.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 1E implemented by the AI agent and awaiting review: `0005_order_search`, staff queue and detail, phone search, manual orders; five open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    +# Slice 1E: phone searches per signed-in staff user per minute.
    +PHONE_SEARCH_LIMIT_PER_MINUTE=30
```

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S1E (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S1E (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S1E (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S1E (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  12 passed (12) / Tests  126 passed (126) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  5 passed (5) / Tests  39 passed (39) | Pass |
| S1E (branch) | Browser E2E | npm run test:e2e -- orders-queue against the isolated stack | every test passes | 1 skipped 1 passed (7.6s)  traces=2 | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A01 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A01 staff never receive an unpaid order, by list or by search (scenario 6) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A02 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A02 staff cannot ask for the Awaiting payment or Cancelled views | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A03 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A03 Owner and Admin see unpaid and cancelled orders in their own views | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A04 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A04 the default view is Pending and each view holds the right lifecycle states | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A05 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A05 each row carries the fields the queue shows | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A06 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A06 Pending is oldest payment first and paging reports the total (scenario 45 paging) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A07 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A07 search matches order number prefixes and names, case-insensitively, never address or email | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A08 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A08 phone search matches only the full normalized number (scenario 45) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A09 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A09 the typed phone number is never logged | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A10 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A10 phone search is limited to 30 per minute per user | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A11 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A11 order detail honours the scope and shows items, steps and the address with permission | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A12 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A12 customers, anonymous callers and capability-only roles cannot read the queue | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A13 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A13 Owner, Admin and Intake create a manual PENDING_PAYMENT order with source MANUAL (scenario 67) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A14 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A14 the server prices the order and a stale total gives PRICE_CHANGED | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A15 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A15 a repeated request_id returns the same order; a different payload conflicts | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A16 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A16 staff profiles and anonymous callers cannot create manual orders; CSRF is required | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A17 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A17 manual orders validate input like customer orders and refuse unavailable products | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A18 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A18 an email is optional: none gives no outbox row, one gives exactly one | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A19 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A19 a manual order is visible to Owner/Admin as Awaiting payment and hidden from staff until paid | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A20 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A20 the existing customer branch is unchanged | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A21 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A21 queue API p95 stays under 1 second with 100 active orders | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S01 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S01 phone_normalized is generated from the phone, digits only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S02 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S02 indexes serve phone lookup, the pending queue and order-number prefixes | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S03 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S03 external_reference is only for manual orders and at most 100 characters | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S04 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S04 the app role cannot rewrite the search columns afterwards | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S05 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S05 the read-only role still has no access to orders | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-E01 | Browser E2E | web/tests/e2e/orders-queue.spec.ts:49:1: 1E-E01 to E06 staff queue, manual order, search and scope | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-E07 | Browser E2E | web/tests/e2e/orders-queue.spec.ts:199:1: 1E-E07 initial queue render with 100 active orders is under 3 seconds (opt-in) | the behaviour named in the test holds (all assertions pass) | skipped in this run (branch) | NOT RUN (skipped) |
| FR-03 1E-A11 (first attempt) | Integration | api/tests/staff-orders.integration.test.ts: 1E-A11 order detail with items, steps and address, on a fresh disposable database | detail.items has 1 line (quantity 2, 250.00, 500.00) | items length 0 (fixture inserted no line: no product row) | Fail |
| FR-03 1E-A11 (after fix deb5374, file alone) | Regression | same test, file run alone on a fresh disposable database | detail.items has 1 line | 21 passed (21) in the file | Pass |
| NFR-02 1E-E07 | Browser E2E | 1E-E07 initial queue render with 100 active orders under 3 seconds (opt-in, E2E_PERF=1) | render under 3 s | NOT RUN: skipped by design unless E2E_PERF=1 (adds 100 synthetic orders); planned for Gate 5 | NOT RUN |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0005)
No destructive DDL/DML in new migrations                   PASS
No DELETE/TRUNCATE granted to orderflow_app                PASS
No .env or secret files committed                          PASS
Changed Markdown is ASCII                                  PASS
Modules use other modules only via index.ts (new)          PASS (total hits 0, none new)
http layer uses modules only via index.ts (new)            PASS (total hits 8, none new)
Audit events written only by audit module (new)            PASS (total hits 0, none new)
No float money handling (new)                              PASS (total hits 0, none new)
No out-of-scope terms, AGENTS 3.2 (new)                    PASS (total hits 0, none new)
No TODO/FIXME/console.log/ts-ignore in src (new)           PASS (total hits 0, none new)
```

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S1E-branch head=deb5374 branch=slice/1E-staff-queue start=2026-11-29T02:13:38+05:00
lint exit=0 start=2026-11-29T02:13:38+05:00 end=2026-11-29T02:13:40+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:13:40+05:00 end=2026-11-29T02:13:50+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:13:50+05:00 end=2026-11-29T02:13:53+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:13:53+05:00 end=2026-11-29T02:14:04+05:00 last="PASS built in 1.89s"
test exit=0 start=2026-11-29T02:14:04+05:00 end=2026-11-29T02:14:19+05:00 Test Files  12 passed (12) | Tests  126 passed (126) | dropped orderflow_t_20261129021404_2532688 
test:sql exit=0 start=2026-11-29T02:14:19+05:00 end=2026-11-29T02:14:32+05:00 Test Files  5 passed (5) | Tests  39 passed (39) | dropped orderflow_t_20261129021419_2533793 
e2e-migrate-seed exit=0 orderflow_e2e: 5 applied, last 0005_order_search; 2 guard passes
servers: oidc api web ready=1 after 2s
e2e[orders-queue] exit=0 start=2026-11-29T02:14:35+05:00 end=2026-11-29T02:14:44+05:00 1 skipped 1 passed (7.6s)  traces=2
end=2026-11-29T02:14:46+05:00 tree=0 changed paths
```

Main run summary (after the merge):

```text
label=S1E-main head=38d064c branch=main start=2026-11-29T02:14:57+05:00
lint exit=0 start=2026-11-29T02:14:57+05:00 end=2026-11-29T02:15:00+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:15:00+05:00 end=2026-11-29T02:15:11+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:15:11+05:00 end=2026-11-29T02:15:14+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:15:14+05:00 end=2026-11-29T02:15:27+05:00 last="PASS built in 2.25s"
test exit=0 start=2026-11-29T02:15:27+05:00 end=2026-11-29T02:15:44+05:00 Test Files  12 passed (12) | Tests  126 passed (126) | dropped orderflow_t_20261129021527_2537823 
test:sql exit=0 start=2026-11-29T02:15:44+05:00 end=2026-11-29T02:15:57+05:00 Test Files  5 passed (5) | Tests  39 passed (39) | dropped orderflow_t_20261129021544_2538924 
e2e-migrate-seed exit=0 orderflow_e2e: 5 applied, last 0005_order_search; 2 guard passes
servers: oidc api web ready=1 after 2s
e2e[ALL] exit=0 start=2026-11-29T02:16:00+05:00 end=2026-11-29T02:16:30+05:00 1 skipped 22 passed (28.6s)  traces=23
end=2026-11-29T02:16:32+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S1E (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S1E (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S1E (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S1E (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  12 passed (12) / Tests  126 passed (126) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  5 passed (5) / Tests  39 passed (39) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | 1 skipped 22 passed (28.6s)  traces=23 | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A01 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A01 staff never receive an unpaid order, by list or by search (scenario 6) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A02 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A02 staff cannot ask for the Awaiting payment or Cancelled views | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A03 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A03 Owner and Admin see unpaid and cancelled orders in their own views | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A04 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A04 the default view is Pending and each view holds the right lifecycle states | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A05 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A05 each row carries the fields the queue shows | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A06 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A06 Pending is oldest payment first and paging reports the total (scenario 45 paging) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A07 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A07 search matches order number prefixes and names, case-insensitively, never address or email | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A08 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A08 phone search matches only the full normalized number (scenario 45) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A09 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A09 the typed phone number is never logged | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A10 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A10 phone search is limited to 30 per minute per user | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A11 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A11 order detail honours the scope and shows items, steps and the address with permission | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A12 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A12 customers, anonymous callers and capability-only roles cannot read the queue | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A13 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A13 Owner, Admin and Intake create a manual PENDING_PAYMENT order with source MANUAL (scenario 67) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A14 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A14 the server prices the order and a stale total gives PRICE_CHANGED | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A15 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A15 a repeated request_id returns the same order; a different payload conflicts | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A16 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A16 staff profiles and anonymous callers cannot create manual orders; CSRF is required | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A17 | Negative | api/tests/staff-orders.integration.test.ts: 1E-A17 manual orders validate input like customer orders and refuse unavailable products | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A18 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A18 an email is optional: none gives no outbox row, one gives exactly one | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A19 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A19 a manual order is visible to Owner/Admin as Awaiting payment and hidden from staff until paid | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A20 | Security/Permission | api/tests/staff-orders.integration.test.ts: 1E-A20 the existing customer branch is unchanged | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-A21 | Integration | api/tests/staff-orders.integration.test.ts: 1E-A21 queue API p95 stays under 1 second with 100 active orders | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S01 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S01 phone_normalized is generated from the phone, digits only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S02 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S02 indexes serve phone lookup, the pending queue and order-number prefixes | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S03 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S03 external_reference is only for manual orders and at most 100 characters | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S04 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S04 the app role cannot rewrite the search columns afterwards | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-S05 | SQL contract | api/tests/sql/order-search.test.ts: 1E-S05 the read-only role still has no access to orders | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-E01 | Browser E2E | web/tests/e2e/orders-queue.spec.ts:49:1: 1E-E01 to E06 staff queue, manual order, search and scope | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-03 (staff queue and search), FR-01 manual orders, staffOrderScope 1E-E07 | Browser E2E | web/tests/e2e/orders-queue.spec.ts:199:1: 1E-E07 initial queue render with 100 active orders is under 3 seconds (opt-in) | the behaviour named in the test holds (all assertions pass) | skipped in this run (main) | NOT RUN (skipped) |

## J. Failures, iterations and corrections

### J.1 1E-A11 failed on a fresh test database (test fixture depended on other files' data)

- Symptom: npm test on the branch: 1 failed, 125 passed (126); 1E-A11 AssertionError: expected [] to have a length of 1 but got 0 at staff-orders.integration.test.ts:406 (detail.items).
- Evidence: logs/S1E-branch-attempt1/test.txt; reproduced alone on a fresh database: logs/S1E-branch/repro-1E-A11-before-fix.txt (1 failed, 20 passed).
- Root cause: The test inserted its order line with INSERT ... SELECT ... FROM products LIMIT 1. It assumed a product row already existed. On the shared orderflow_test used by the delivery, earlier runs had left products; on the disposable database used here (user decision 6) the products table can be empty when this file runs, because Vitest orders files from its results cache. The API endpoint behaved correctly.
- Why this fix: Smallest change that keeps every assertion: the test creates its own product with the existing productFixture('250.00') helper of the same file and selects that product by id.
- Alternatives rejected: (1) Seed products into every disposable database: rejected, it would hide the hidden dependency and test a different environment than a clean one. (2) Force a file order: rejected, fragile. (3) Run on the shared orderflow_test: not allowed (user decision 6). (4) Change the assertion: rejected, weakens the test.
- How verified: File alone on a fresh database: 21 passed (21) (logs/S1E-branch/repro-1E-A11-after-fix.txt); then the whole branch verification again (section G).
- Commit: deb5374

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/1E-staff-queue -m "merge: Slice 1E staff queue, search and manual orders into main"`
- Merge commit: `38d064c` (2026-11-29T02:14:57+05:00), parents `2d9103a 4986a61`
- Conflicts: none
- Tag: `integrated-S1E` (annotated) on the merge commit
- Branch frozen: tip `4986a61`; recorded tip at merge `4986a61`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `95b277801db9ba74d4a7e96d106febec91dfa2d9`; retrieve with `git show integrated-S1E:plan.md`; snapshot `docs/plan-history/plan-after-S1E.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 1E gaps found while implementing the staff queue
    | Tracking search before tracking exists | `plan.md` lists search by tracking number under Slice 1E, but `orders.tracking_number` is created by Slice 2B (dispatch). Taken for now: Slice 1E searches order number prefix, customer name and exact phone; the tracking clause is added in Slice 2B together 
    | Confirmation email for manual orders | PRD FR-01 requires an email only for customer orders and says the confirmation is sent after commit. It does not say whether a manual order with an optional email gets one. Taken for now: a manual order stores one `email_outbox` row only when staff typed an e
    | Response of the manual create | PRD FR-01 does not define the staff response body. Taken for now: `{ id, order_number, lifecycle_status, total_pkr }`, because a staff profile cannot read a `PENDING_PAYMENT` order back through the scoped queue. Decision needed: confirm. |
    | Order-created rate limit for staff | The 10 per hour per user limit applies to manual orders too. A busy Intake user on the phone may reach it. Decision needed: keep, or raise it for `orders.create` holders. |
    | Cancelled orders and staff scope | architecture 10.16 lets staff open a cancelled order "they already worked". Taken for now: a cancelled order is visible to a staff user who completed at least one checklist step on it, and to nobody else outside Owner and Admin. Decision needed: confirm this read
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Use the queue and the manual order form by eye on a desktop and a phone.
- Decide the open items in docs/proposed-changes.md dated 2026-11-28.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation 7526755, fixes deb5374, merge 38d064c
- Logs: `docs/evidence/integration/logs/S1E-branch/`, `docs/evidence/integration/logs/S1E-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S1E-branch/`, `~/orderflow-integration-work/e2e-artifacts/S1E-main/`
- Test ids: 1E-A01, 1E-A02, 1E-A03, 1E-A04, 1E-A05, 1E-A06, 1E-A07, 1E-A08, 1E-A09, 1E-A10, 1E-A11, 1E-A12, 1E-A13, 1E-A14, 1E-A15, 1E-A16, 1E-A17, 1E-A18, 1E-A19, 1E-A20, 1E-A21, 1E-S01, 1E-S02, 1E-S03, 1E-S04, 1E-S05, 1E-E01, 1E-E07

## Slice report

```text
Slice: S1E Staff queue, search and manual orders
Branch: slice/1E-staff-queue (tip 4986a61, frozen: yes)
Implementation commit: 7526755
Fix commits: deb5374
Merge commit: 38d064c   Tag: integrated-S1E
Migration applied (orderflow_e2e and disposable test databases only): 0005_order_search
Files applied: 36 (new=16, replace-unchanged=18, replace-with-local-change=2)
Local fixes re-applied: none
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 126 passed (126); SQL exit=0, 39 passed (39); browser e2e[orders-queue] exit=0 1 skipped 1 passed (7.6s)  traces=2
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 126 passed (126); SQL exit=0, 39 passed (39); browser e2e[ALL] exit=0 1 skipped 22 passed (28.6s)  traces=23
Gates (agent checks): G1 items present; G2 see tables; G3 all PASS; G4 main re-run above. Human decision: PENDING.
Failures and fixes: 1E-A11 failed on a fresh test database (test fixture depended on other files' data)
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 3 (section N).
Current main: 38d064c (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
