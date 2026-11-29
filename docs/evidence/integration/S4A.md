# S4A: Customer address change requests with Owner/Admin review

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T07:15:50+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S4A: Customer address change requests with Owner/Admin review |
| Linked requirements | FR-04 (customer address change requests, apply or decline, checklist reset) |
| PRD references | PRD FR-04; PRD section 12 scenarios 19, 38, 39, 40, 48 to 51, 53 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Ahmed) |
| Branch | `slice/4A-address-requests` |
| Main commit before | `bbce862` |
| Evidence skeleton commit | n/a |
| Implementation commit | `11252fe` |
| Fix commits | none |
| Branch evidence commit | `b2b32a9` |
| Merge commit | `d42c680` |
| Tag | `integrated-S4A` (annotated) |
| Migration | `0011_address_requests` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 4A | a customer reports a wrong address within 4 hours; the order disappears from staff work at once; Owner/Admin compare and apply (checklist reset, order back to `PAID`) or decline (progress kept). | PRESENT |
| Person and outcome | plan.md section 3 | Customer reports a wrong address; Owner/Admin apply or decline | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-04 (customer address change requests, apply or decline, checklist reset) | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 19, 38, 39, 40, 48, 49, 50, 51, 53. | PRESENT |
| Context document | `docs/slices/SLICE_4A_CONTEXT.md` (delivered) | A customer who typed a wrong address asks for a correction before the order is dispatched, within `address_change_window_hours` (default 4). While the request is open the order disappears from staff work. An Owner or Admin compares the two addresses and either applies the new one (checklist reset, order back to `PAID`) or declines with a reason (progress kept). | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL (reset rules)
- Slice context: Mode: HITL (reset rules). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S4A, `slice-manifest.txt` (43 lines for S4A), `S4A/docs/slices/SLICE_4A_CONTEXT.md`, `S4A/apps/api/prisma/migrations/0011_address_requests/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference; docs/architecture.md sections 8.3 and 8.5 (grant and trigger rules); diffs of the three earlier tests
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T07:05:35+05:00 | Started from main bbce862 (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D integrated-S1E integrated-S1F integrated-S2A integrated-S2B integrated-S2C integrated-S3  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base bbce862 |
| 2026-11-29T07:05:35+05:00 | Created branch slice/4A-address-requests from main bbce862 | Prompt 04 step 2 | git switch -c slice/4A-address-requests | created |
| 2026-11-29T07:05:36+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S4A; migration statements listed | 43 files; new=12; replace-unchanged=28; replace-with-local-change=3; local-change files: docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md  |
| 2026-11-29T07:05:36+05:00 | Applied S4A and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 43; manifest lines: 43; EXTRA (not in manifest): none; git diff --check: clean; package files: none |
| 2026-11-29T07:05:50+05:00 | Compared replaced trigger functions in 0011 | AGENTS 8.4 | trigger-compare.sh orders_guard_update 0008->0011 and dispatches_check_preconditions 0008->0011 | no condition removed (only the CREATE header became CREATE OR REPLACE); added address-change and open-request checks (stronger) |
| 2026-11-29T07:08:40+05:00 | Branch verification (verify-all.sh S4A-branch address-requests) | Gate 2 | lint, typecheck, format, build; disposable unit and SQL; guarded migrate and seed; npm run test:e2e -- address-requests | all exit 0; unit 244/244; SQL 80/80; orderflow_e2e at 0011; browser 1/1 |
| 2026-11-29T07:09:11+05:00 | Reviewed the three earlier tests adjusted by the delivery and the new column grants | Prompt 04: do not weaken tests or grants | git diff of catalogue.integration, checklist-notes (SQL) and payments-constraints (SQL) tests; grants.sql diff; architecture 8.3 and 8.5 | refusal assertions kept (now trigger messages); grants are column-level and needed by Apply; consistent with architecture |
| 2026-11-29T07:09:12+05:00 | Implementation commit 11252fe with the guide's exact message | Prompt 04 step 9 | git add -A (43 staged, all in the S4A manifest); git commit -F <message from DELIVERY_GUIDE.md> | 11252fe: feat(4A): customer address change requests with Owner/Admin review |
| 2026-11-29T07:09:12+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S4A bbce862 | 14 PASS, 0 FAIL/REVIEW |
| 2026-11-29T07:09:13+05:00 | Branch evidence commit b2b32a9 | Prompt 01 step 8 | gen-record.mjs S4A branch; logs copied; carried sections re-appended | b2b32a9 |
| 2026-11-29T07:09:13+05:00 | Merged into main: d42c680 | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/4A-address-requests -m 'merge: Slice 4A customer address change requests with Owner/Admin review into main' | merge d42c680, parents bbce862 b2b32a9, no conflicts, tree identical to branch tip b2b32a9 |
| 2026-11-29T07:15:49+05:00 | Annotated tag integrated-S4A on merge d42c680 | Prompt 04 step 10 | git tag -a integrated-S4A d42c680 | tag -> d42c680 |
| 2026-11-29T07:15:50+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S4A bbce862 | 14 PASS, 0 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T07:05:35+05:00 slice-tools.sh preview S4A (before apply, HEAD bbce862)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S3/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S3/docs/evidence/workflow-log.md)
LOCAL-CHANGE docs/proposed-changes.md (HEAD differs from last delivered copy S3/docs/proposed-changes.md)
preview S4A: 43 files; new=12; replace-unchanged=28; replace-with-local-change=3
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/app.ts apps/api/src/http/routes/my-orders.ts apps/api/src/modules/audit/index.ts apps/api/src/modules/checklist/index.ts apps/api/src/modules/customers/index.ts apps/api/src/modules/dispatch/index.ts apps/api/src/modules/lifecycle/index.ts apps/api/src/modules/orders/scope.ts apps/api/src/modules/orders/staff.ts apps/api/src/modules/settings/index.ts apps/api/tests/catalogue.integration.test.ts apps/api/tests/sql/checklist-notes.test.ts apps/api/tests/sql/payments-constraints.test.ts apps/web/src/controller/checklist.ts apps/web/src/controller/dispatch.ts apps/web/src/model/offline-sync.ts apps/web/src/view/app.tsx apps/web/src/view/my-orders-pages.tsx apps/web/src/view/order-detail-panel.tsx apps/web/src/view/storefront.css apps/web/src/view/styles.css docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md 
migration 0011_address_requests statements:
7:ALTER TABLE orders
10:CREATE TABLE address_change_requests (
38:CREATE UNIQUE INDEX address_change_requests_one_open
40:CREATE INDEX address_change_requests_order_idx
42:CREATE INDEX address_change_requests_status_created_idx
46:CREATE FUNCTION address_change_requests_guard() RETURNS trigger
63:CREATE TRIGGER address_change_requests_guard_update
66:CREATE TRIGGER address_change_requests_no_delete
69:CREATE TRIGGER address_change_requests_no_truncate
76:CREATE FUNCTION address_change_requests_check_insert() RETURNS trigger
103:CREATE TRIGGER address_change_requests_check_insert_trigger
110:CREATE FUNCTION address_change_requests_sync_flag() RETURNS trigger
113: UPDATE orders
122:CREATE TRIGGER address_change_requests_sync_flag_trigger
127:CREATE TABLE order_address_revisions (
136:CREATE INDEX order_address_revisions_order_idx
139:CREATE TRIGGER order_address_revisions_append_only
142:CREATE TRIGGER order_address_revisions_no_truncate
149:CREATE OR REPLACE FUNCTION orders_guard_update() RETURNS trigger
204:CREATE OR REPLACE FUNCTION dispatches_check_preconditions() RETURNS trigger
229:INSERT INTO system_settings (key, value)
2026-11-29T07:05:36+05:00 apply-slice.sh S4A .
applied S4A to .
2026-11-29T07:05:36+05:00 slice-tools.sh postapply S4A
postapply S4A: delivered files identical in working tree: yes
changed paths: 43; manifest lines: 43; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: clean
 31 files changed, 1440 insertions(+), 128 deletions(-)
package files changed: none
```

Files in the delivery folder:

`README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0011_address_requests/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/app.ts`, `apps/api/src/http/routes/address-requests.ts`, `apps/api/src/http/routes/my-orders.ts`, `apps/api/src/modules/address-requests/index.ts`, `apps/api/src/modules/audit/index.ts`, `apps/api/src/modules/checklist/index.ts`, `apps/api/src/modules/customers/index.ts`, `apps/api/src/modules/dispatch/index.ts`, `apps/api/src/modules/lifecycle/index.ts`, `apps/api/src/modules/orders/scope.ts`, `apps/api/src/modules/orders/staff.ts`, `apps/api/src/modules/settings/index.ts`, `apps/api/tests/address-requests.integration.test.ts`, `apps/api/tests/catalogue.integration.test.ts`, `apps/api/tests/sql/address-requests.test.ts`, `apps/api/tests/sql/checklist-notes.test.ts`, `apps/api/tests/sql/payments-constraints.test.ts`, `apps/web/src/controller/address.ts`, `apps/web/src/controller/checklist.ts`, `apps/web/src/controller/dispatch.ts`, `apps/web/src/model/address-api.ts`, `apps/web/src/model/offline-sync.ts`, `apps/web/src/view/address-change-form.tsx`, `apps/web/src/view/address-request-section.tsx`, `apps/web/src/view/app.tsx`, `apps/web/src/view/my-orders-pages.tsx`, `apps/web/src/view/order-detail-panel.tsx`, `apps/web/src/view/storefront.css`, `apps/web/src/view/styles.css`, `apps/web/tests/e2e/address-requests.spec.ts`, `apps/web/tests/unit/address.test.ts`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_4A_CONTEXT.md`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 4A implemented by the AI agent and awaiting review: `0011_address_requests`, customer address change requests, staff hold, Owner and Admin apply or decline with checklist reset, `ADDRESS_CHANGE_REQUEST` group, `address_change_window_hours` setting; open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI ag
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    (none)
```

- No .env.example change in this slice.

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S4A (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S4A (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S4A (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S4A (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  22 passed (22) / Tests  244 passed (244) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  11 passed (11) / Tests  80 passed (80) | Pass |
| S4A (branch) | Browser E2E | npm run test:e2e -- address-requests against the isolated stack | every test passes | 1 passed (23.7s)  traces=1 | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A01 | Negative | api/tests/address-requests.integration.test.ts: 4A-A01 a customer files a request for their own order; a second is refused; a repeat replays (scenario 38) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A02 | BVA | api/tests/address-requests.integration.test.ts: 4A-A02 ownership, roles, CSRF and validation (scenarios 31, 37) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A03 | Integration | api/tests/address-requests.integration.test.ts: 4A-A03 the window and the lifecycle decide who may file (scenario 48) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A04 | Security/Permission | api/tests/address-requests.integration.test.ts: 4A-A04 staff cannot see, search, open, check off or dispatch an order with an open request (scenarios 40, 49, 53) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A05 | Integration | api/tests/address-requests.integration.test.ts: 4A-A05 apply with steps done resets the checklist, returns PREPARING to PAID and uses exactly the proposed address (scenarios 38, 50) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A06 | Integration | api/tests/address-requests.integration.test.ts: 4A-A06 apply with no steps done keeps the epoch, still bumps the version, and works for Admin and on an unpaid order | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A07 | Integration | api/tests/address-requests.integration.test.ts: 4A-A07 decline needs a reason, keeps progress and the version, and lets the customer ask again (scenario 50) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A08 | Negative | api/tests/address-requests.integration.test.ts: 4A-A08 apply and decline refuse anything but one open request of that order (scenario 39) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A09 | Negative | api/tests/address-requests.integration.test.ts: 4A-A09 apply is refused for an order that has already been dispatched (before dispatch only) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A10 | Integration | api/tests/address-requests.integration.test.ts: 4A-A10 the offline queue is held and reset the same way (scenarios 40, 49, 51) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A11 | Negative | api/tests/address-requests.integration.test.ts: 4A-A11 a request and a checklist action never interleave (concurrency) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A12 | Integration | api/tests/address-requests.integration.test.ts: 4A-A12 the request lists and one order's history are for Owner and Admin only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A13 | Integration | api/tests/address-requests.integration.test.ts: 4A-A13 the customer sees the request state and nothing staff-only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A14 | Integration | api/tests/address-requests.integration.test.ts: 4A-A14 address_change_window_hours is a setting for Owner and Admin, validated and audited | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-U01 | Negative | web/tests/unit/address.test.ts: 4A-U01 a queued action refused because of an open request reads as an on-hold message | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-U02 | Integration | web/tests/unit/address.test.ts: 4A-U02 a customer request needs an order number and a real address, and nothing extra | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-U03 | Integration | web/tests/unit/address.test.ts: 4A-U03 apply needs the order version and decline needs a reason | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S01 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S01 only one OPEN request per order; a closed one does not block a new one (scenario 38) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S02 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S02 the CHECK rules: blank address, status values, decision fields agree | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S03 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S03 the proposed address never changes, only an OPEN request can be decided, and rows are never deleted | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S04 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S04 filing is refused after the window and for an order that is dispatched, delivered or cancelled (scenario 48) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S05 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S05 the pending flag follows the requests, leaves order_version alone, and cannot be written directly | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S06 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S06 the delivery address changes only to the proposed address of an open request, before dispatch (scenario 39) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S07 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S07 dispatch is refused while a request is OPEN and allowed again once it is decided (scenario 40) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S08 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S08 revisions are append-only, one per request; grants; setting and migration recorded | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-E01 | Browser E2E | web/tests/e2e/address-requests.spec.ts:80:1: 4A-E01 to E07 customer asks, staff are held out, Owner declines then applies | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0011)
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

- 0011 replaces orders_guard_update and dispatches_check_preconditions; trigger-compare.sh against 0008: no condition removed, address-change and open-request checks added (stronger).
- 0011 and grants.sql give orderflow_app column-level UPDATE on orders.delivery_address and orders.checklist_epoch (needed by the Apply path). Architecture 8.3 places the epoch protection in a trigger ('refuses any decrease') and 8.5 allows 'UPDATE where needed'; the guard trigger refuses every address change that is not the proposal of an open request. The three earlier tests the delivery adjusted (1F-S07, 2A-S03, a catalogue settings key) still assert that the forbidden writes are refused, now with the trigger message instead of 'permission denied'; 2A-S03 also asserts the app role may raise the epoch. The agent judges this consistent with architecture 8.3 and 8.5, not a weakening; team review PENDING.

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S4A-branch head=bbce862 branch=slice/4A-address-requests start=2026-11-29T07:05:50+05:00
lint exit=0 start=2026-11-29T07:05:50+05:00 end=2026-11-29T07:05:55+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T07:05:55+05:00 end=2026-11-29T07:06:14+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T07:06:14+05:00 end=2026-11-29T07:06:20+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T07:06:20+05:00 end=2026-11-29T07:06:40+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T07:06:40+05:00 end=2026-11-29T07:07:34+05:00 Test Files  22 passed (22) | Tests  244 passed (244) | dropped orderflow_t_20261129070640_2695400 
test:sql exit=0 start=2026-11-29T07:07:34+05:00 end=2026-11-29T07:08:00+05:00 Test Files  11 passed (11) | Tests  80 passed (80) | dropped orderflow_t_20261129070734_2697595 
e2e-migrate-seed exit=0 orderflow_e2e: 11 applied, last 0011_address_requests; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[address-requests] exit=0 start=2026-11-29T07:08:06+05:00 end=2026-11-29T07:08:31+05:00 1 passed (23.7s)  traces=1
end=2026-11-29T07:08:33+05:00 tree=43 changed paths
```

Main run summary (after the merge):

```text
label=S4A-main head=d42c680 branch=main start=2026-11-29T07:09:13+05:00
lint exit=0 start=2026-11-29T07:09:13+05:00 end=2026-11-29T07:09:18+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T07:09:18+05:00 end=2026-11-29T07:09:36+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T07:09:36+05:00 end=2026-11-29T07:09:42+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T07:09:42+05:00 end=2026-11-29T07:10:03+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T07:10:03+05:00 end=2026-11-29T07:11:00+05:00 Test Files  22 passed (22) | Tests  244 passed (244) | dropped orderflow_t_20261129071003_2703699 
test:sql exit=0 start=2026-11-29T07:11:00+05:00 end=2026-11-29T07:11:27+05:00 Test Files  11 passed (11) | Tests  80 passed (80) | dropped orderflow_t_20261129071100_2705911 
e2e-migrate-seed exit=0 orderflow_e2e: 11 applied, last 0011_address_requests; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[ALL](--workers=1) exit=0 start=2026-11-29T07:11:33+05:00 end=2026-11-29T07:15:39+05:00 1 skipped 28 passed (4.1m)  traces=29
end=2026-11-29T07:15:41+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S4A (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S4A (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S4A (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S4A (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  22 passed (22) / Tests  244 passed (244) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  11 passed (11) / Tests  80 passed (80) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | e2e[ALL](--workers=1) exit=0 start=2026-11-29T07:11:33+05:00 end=2026-11-29T07:15:39+05:00 1 skipped 28 passed (4.1m)  traces=29 | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A01 | Negative | api/tests/address-requests.integration.test.ts: 4A-A01 a customer files a request for their own order; a second is refused; a repeat replays (scenario 38) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A02 | BVA | api/tests/address-requests.integration.test.ts: 4A-A02 ownership, roles, CSRF and validation (scenarios 31, 37) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A03 | Integration | api/tests/address-requests.integration.test.ts: 4A-A03 the window and the lifecycle decide who may file (scenario 48) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A04 | Security/Permission | api/tests/address-requests.integration.test.ts: 4A-A04 staff cannot see, search, open, check off or dispatch an order with an open request (scenarios 40, 49, 53) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A05 | Integration | api/tests/address-requests.integration.test.ts: 4A-A05 apply with steps done resets the checklist, returns PREPARING to PAID and uses exactly the proposed address (scenarios 38, 50) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A06 | Integration | api/tests/address-requests.integration.test.ts: 4A-A06 apply with no steps done keeps the epoch, still bumps the version, and works for Admin and on an unpaid order | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A07 | Integration | api/tests/address-requests.integration.test.ts: 4A-A07 decline needs a reason, keeps progress and the version, and lets the customer ask again (scenario 50) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A08 | Negative | api/tests/address-requests.integration.test.ts: 4A-A08 apply and decline refuse anything but one open request of that order (scenario 39) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A09 | Negative | api/tests/address-requests.integration.test.ts: 4A-A09 apply is refused for an order that has already been dispatched (before dispatch only) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A10 | Integration | api/tests/address-requests.integration.test.ts: 4A-A10 the offline queue is held and reset the same way (scenarios 40, 49, 51) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A11 | Negative | api/tests/address-requests.integration.test.ts: 4A-A11 a request and a checklist action never interleave (concurrency) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A12 | Integration | api/tests/address-requests.integration.test.ts: 4A-A12 the request lists and one order's history are for Owner and Admin only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A13 | Integration | api/tests/address-requests.integration.test.ts: 4A-A13 the customer sees the request state and nothing staff-only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-A14 | Integration | api/tests/address-requests.integration.test.ts: 4A-A14 address_change_window_hours is a setting for Owner and Admin, validated and audited | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-U01 | Negative | web/tests/unit/address.test.ts: 4A-U01 a queued action refused because of an open request reads as an on-hold message | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-U02 | Integration | web/tests/unit/address.test.ts: 4A-U02 a customer request needs an order number and a real address, and nothing extra | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-U03 | Integration | web/tests/unit/address.test.ts: 4A-U03 apply needs the order version and decline needs a reason | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S01 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S01 only one OPEN request per order; a closed one does not block a new one (scenario 38) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S02 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S02 the CHECK rules: blank address, status values, decision fields agree | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S03 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S03 the proposed address never changes, only an OPEN request can be decided, and rows are never deleted | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S04 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S04 filing is refused after the window and for an order that is dispatched, delivered or cancelled (scenario 48) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S05 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S05 the pending flag follows the requests, leaves order_version alone, and cannot be written directly | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S06 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S06 the delivery address changes only to the proposed address of an open request, before dispatch (scenario 39) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S07 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S07 dispatch is refused while a request is OPEN and allowed again once it is decided (scenario 40) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-S08 | SQL contract | api/tests/sql/address-requests.test.ts: 4A-S08 revisions are append-only, one per request; grants; setting and migration recorded | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-04 (customer address change requests, apply or decline, checklist reset) 4A-E01 | Browser E2E | web/tests/e2e/address-requests.spec.ts:80:1: 4A-E01 to E07 customer asks, staff are held out, Owner declines then applies | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |

## J. Failures, iterations and corrections

No failure of the delivered slice occurred in this integration.

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/4A-address-requests -m "merge: Slice 4A customer address change requests with Owner/Admin review into main"`
- Merge commit: `d42c680` (2026-11-29T07:09:13+05:00), parents `bbce862 b2b32a9`
- Conflicts: none
- Tag: `integrated-S4A` (annotated) on the merge commit
- Branch frozen: tip `b2b32a9`; recorded tip at merge `b2b32a9`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `7cde4eab79dee35648343db3b17a5743a9b309b9`; retrieve with `git show integrated-S4A:plan.md`; snapshot `docs/plan-history/plan-after-S4A.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 4A gaps found while implementing address change requests
    | Two scopes for the same order | AGENTS 5.4 gives one staff order scope. Hiding a held order from staff needs the scope to exclude it, yet the checklist, dispatch and offline sync paths must still find it to refuse with `ADDRESS_REQUEST_PENDING`. Taken for now: `staffOrderScope(actor, { includeHeld
    | Held order detail for staff | A held order opened by staff is 404, like any hidden order; the web shows "On hold" when a page that was already open meets the refusal. The PRD says the order "disappears". Decision needed: confirm the wording of the hold message. |
    | Error codes | New codes: `ADDRESS_REQUEST_EXISTS` (409), `ADDRESS_REQUEST_WINDOW_CLOSED` (409), `NO_OPEN_ADDRESS_REQUEST` (409), `ADDRESS_UNCHANGED` (422), `INVALID_LIFECYCLE` (409) and `ADDRESS_REQUEST_PENDING` (409). `ORDER_VERSION_CONFLICT` and `IDEMPOTENCY_CONFLICT` already existed. Decision n
    | Idempotency on apply and decline | Both take a `request_id` in the body as well as the request id in the path, for repeat safety and to match the other mutations. Stock review (Slice 3) uses the request status instead. Decision needed: confirm one approach for all review actions. |
    | Needs attention order | The group order now follows the PRD (payment issue, offline conflict, SLA overdue, address change, stock issue). Earlier slices listed stock issue before SLA overdue. Decision needed: none, noted; flagged because it changes the order of chips and reasons shown to staff. |
    | Earlier tests changed | Three earlier tests changed because of legitimate 4A behaviour (reasons in `docs/evidence/test-evidence.md`). Decision needed: none, noted. |
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Check the review screen by hand with a real-looking Pakistani address, on a desktop and a phone (plan human task).
- Decide the open items in docs/proposed-changes.md (Slice 4A section, dated 2026-11-28), including the two scopes for held orders.
- Docker only: migrations 0010 and 0011 were not verified in containers.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation 11252fe, fixes none, merge d42c680
- Logs: `docs/evidence/integration/logs/S4A-branch/`, `docs/evidence/integration/logs/S4A-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S4A-branch/`, `~/orderflow-integration-work/e2e-artifacts/S4A-main/`
- Test ids: 4A-A01, 4A-A02, 4A-A03, 4A-A04, 4A-A05, 4A-A06, 4A-A07, 4A-A08, 4A-A09, 4A-A10, 4A-A11, 4A-A12, 4A-A13, 4A-A14, 4A-U01, 4A-U02, 4A-U03, 4A-S01, 4A-S02, 4A-S03, 4A-S04, 4A-S05, 4A-S06, 4A-S07, 4A-S08, 4A-E01

## Slice report

```text
Slice: S4A Customer address change requests with Owner/Admin review
Branch: slice/4A-address-requests (tip b2b32a9, frozen: yes)
Implementation commit: 11252fe
Fix commits: none
Merge commit: d42c680   Tag: integrated-S4A
Migration applied (orderflow_e2e and disposable test databases only): 0011_address_requests
Files applied: 43 (new=12, replace-unchanged=28, replace-with-local-change=3)
Local fixes re-applied: none
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 244 passed (244); SQL exit=0, 80 passed (80); browser e2e[address-requests] exit=0 1 passed (23.7s)  traces=1
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 244 passed (244); SQL exit=0, 80 passed (80); browser e2e[ALL](--workers=1) exit=0 1 skipped 28 passed (4.1m)  traces=29
Gates (agent checks): G1 items present; G2 see tables; G3 all PASS; G4 main re-run above. Human decision: PENDING.
Failures and fixes: none in the slice
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 4 (section N).
Current main: d42c680 (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
