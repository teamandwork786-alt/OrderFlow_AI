# S5A: Manual refund applications with Owner/Admin review and a paid-outside record

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T07:43:39+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S5A: Manual refund applications with Owner/Admin review and a paid-outside record |
| Linked requirements | FR-11 (manual refund applications, review, paid-outside record; no money moves) |
| PRD references | PRD FR-11; PRD section 12 scenarios 25, 61 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Ahmed) |
| Branch | `slice/5A-refunds` |
| Main commit before | `62e46d5` |
| Evidence skeleton commit | n/a |
| Implementation commit | `6f3fa91` |
| Fix commits | `ea50eb1`, `72ccaf3` |
| Branch evidence commit | `20ff288` |
| Merge commit | `75e8c4c` |
| Tag | `integrated-S5A` (annotated) |
| Migration | `0013_refunds` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 5A | staff submit refund applications, Owner/Admin review them, and may record that the refund was paid outside OrderFlow. | PRESENT |
| Person and outcome | plan.md section 3 | Staff submit, Owner/Admin review, optional paid-outside record | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-11 (manual refund applications, review, paid-outside record; no money moves) | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 25, 61. | PRESENT |
| Context document | `docs/slices/SLICE_5A_CONTEXT.md` (delivered) | Staff record a refund application for a paid order that was dispatched, delivered or cancelled. An Owner or Admin reviews it. After an approval the Owner or Admin may record, once, that the business repaid the customer outside OrderFlow. OrderFlow only keeps these records. It never moves money, never changes the order and has no `REFUNDED` status. | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL
- Slice context: Mode: HITL (refund rules). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S5A, `slice-manifest.txt` (31 lines for S5A), `S5A/docs/slices/SLICE_5A_CONTEXT.md`, `S5A/apps/api/prisma/migrations/0013_refunds/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T07:27:27+05:00 | Started from main 62e46d5 (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D integrated-S1E integrated-S1F integrated-S2A integrated-S2B integrated-S2C integrated-S3 integrated-S4A integrated-S4B  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base 62e46d5 |
| 2026-11-29T07:27:27+05:00 | Created branch slice/5A-refunds from main 62e46d5 | Prompt 04 step 2 | git switch -c slice/5A-refunds | created |
| 2026-11-29T07:27:27+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S5A; migration statements listed | 31 files; new=13; replace-unchanged=14; replace-with-local-change=4; local-change files: apps/api/tests/offline.integration.test.ts docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md  |
| 2026-11-29T07:27:28+05:00 | Applied S5A and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 31; manifest lines: 31; EXTRA (not in manifest): none; git diff --check: ISSUES; package files: none |
| 2026-11-29T07:27:40+05:00 | Implementation commit 6f3fa91 with the guide's exact message | Prompt 04 step 9 | git add -A (31 staged, all in the S5A manifest); git commit -F <message from DELIVERY_GUIDE.md> | 6f3fa91: feat(5A): manual refund applications with review and paid-outside record |
| 2026-11-29T07:27:41+05:00 | Re-applied local fix 395d61d to the S5A copy of offline.integration.test.ts: ea50eb1 | Prompt 01 step 3 | delivered code committed first; same edits with exact anchors; prettier | ea50eb1 |
| 2026-11-29T07:27:52+05:00 | Refund rule check (HITL area) | AGENTS 6 refunds | grep for the fixed labels, REFUNDED, payment adapter refund methods | REFUND_LABEL and PAID_OUTSIDE_LABEL exact in packages/shared/src/schemas.ts; REFUNDED only in tests that assert refusal; no refund/payout/transfer method in integrations/payment |
| 2026-11-29T07:30:40+05:00 | Branch verification attempt 1: SQL file refunds.test.ts failed at load ('Expected a value in the test data.') | Gate 2 | verify-all.sh S5A-branch refunds | unit 268/268; SQL 1 file failed, 84 passed (13 files); browser refunds 1/1 |
| 2026-11-29T07:31:59+05:00 | Root cause and fix commit 72ccaf3 | Prompt 01 step 7 | read refunds.test.ts lines 1-75: file-level SELECT id FROM products LIMIT 1; same class as 1E-A11; fix inserts its own product; prettier, eslint; file alone on a fresh database | 6 passed (6); commit 72ccaf3 |
| 2026-11-29T07:34:40+05:00 | Branch verification repeated after the fix | Prompt 01 step 7 | verify-all.sh S5A-branch refunds | all exit 0; unit 268/268; SQL 90/90; orderflow_e2e at 0013; browser 1/1 |
| 2026-11-29T07:35:21+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S5A 62e46d5 | 14 PASS, 0 FAIL/REVIEW |
| 2026-11-29T07:35:22+05:00 | Branch evidence commit 20ff288 | Prompt 01 step 8 | gen-record.mjs S5A branch; logs copied; carried sections re-appended | 20ff288 |
| 2026-11-29T07:35:22+05:00 | Merged into main: 75e8c4c | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/5A-refunds -m 'merge: Slice 5A manual refund applications with review and paid-outside record into main' | merge 75e8c4c, parents 62e46d5 20ff288, no conflicts, tree identical to branch tip 20ff288 |
| 2026-11-29T07:43:38+05:00 | Annotated tag integrated-S5A on merge 75e8c4c | Prompt 04 step 10 | git tag -a integrated-S5A 75e8c4c | tag -> 75e8c4c |
| 2026-11-29T07:43:39+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S5A 62e46d5 | 14 PASS, 0 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T07:27:27+05:00 slice-tools.sh preview S5A (before apply, HEAD 62e46d5)
LOCAL-CHANGE apps/api/tests/offline.integration.test.ts (HEAD differs from last delivered copy S4B/apps/api/tests/offline.integration.test.ts)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S4B/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S4B/docs/evidence/workflow-log.md)
LOCAL-CHANGE docs/proposed-changes.md (HEAD differs from last delivered copy S4B/docs/proposed-changes.md)
preview S5A: 31 files; new=13; replace-unchanged=14; replace-with-local-change=4
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/app.ts apps/api/src/modules/audit/index.ts apps/api/src/modules/orders/staff.ts apps/api/tests/offline.integration.test.ts apps/web/src/view/app.tsx apps/web/src/view/operations-nav.tsx apps/web/src/view/order-detail-panel.tsx apps/web/src/view/styles.css docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md 
migration 0013_refunds statements:
8:CREATE SEQUENCE refund_application_number_seq START WITH 1 INCREMENT BY 1;
10:CREATE TABLE refund_applications (
73:CREATE UNIQUE INDEX refund_applications_one_open
75:CREATE INDEX refund_applications_status_created_idx
77:CREATE INDEX refund_applications_order_idx ON refund_applications (order_id);
80:CREATE TABLE refund_application_items (
93:CREATE FUNCTION refund_applications_check_insert() RETURNS trigger
113:CREATE TRIGGER refund_applications_check_insert
118:CREATE FUNCTION refund_applications_guard() RETURNS trigger
184:CREATE TRIGGER refund_applications_guard_update
187:CREATE TRIGGER refund_applications_append_only
190:CREATE TRIGGER refund_applications_no_truncate
196:CREATE FUNCTION refund_application_items_check() RETURNS trigger
216:CREATE TRIGGER refund_application_items_check
219:CREATE TRIGGER refund_application_items_append_only
222:CREATE TRIGGER refund_application_items_no_truncate
2026-11-29T07:27:27+05:00 apply-slice.sh S5A .
applied S5A to .
2026-11-29T07:27:27+05:00 slice-tools.sh postapply S5A
postapply S5A: delivered files identical in working tree: yes
changed paths: 31; manifest lines: 31; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: ISSUES
docs/evidence/workflow-log.md:324: new blank line at EOF.
 18 files changed, 1072 insertions(+), 68 deletions(-)
package files changed: none
```

Files in the delivery folder:

`README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0013_refunds/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/app.ts`, `apps/api/src/http/routes/refunds.ts`, `apps/api/src/modules/audit/index.ts`, `apps/api/src/modules/orders/staff.ts`, `apps/api/src/modules/refunds/index.ts`, `apps/api/tests/offline.integration.test.ts`, `apps/api/tests/refunds.integration.test.ts`, `apps/api/tests/sql/refunds.test.ts`, `apps/web/src/controller/refunds.ts`, `apps/web/src/model/refunds-api.ts`, `apps/web/src/view/app.tsx`, `apps/web/src/view/operations-nav.tsx`, `apps/web/src/view/order-detail-panel.tsx`, `apps/web/src/view/refund-labels.ts`, `apps/web/src/view/refund-section.tsx`, `apps/web/src/view/refunds-page.tsx`, `apps/web/src/view/styles.css`, `apps/web/tests/e2e/refunds.spec.ts`, `apps/web/tests/unit/refunds.test.ts`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_5A_CONTEXT.md`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 5A implemented by the AI agent and awaiting review: `0013_refunds`, refund applications with the fixed label, review, manual approval with typed amounts, one-time paid-outside record, Refund Applications screen; open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    (none)
```

- No .env.example change in this slice.

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S5A (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S5A (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S5A (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S5A (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  26 passed (26) / Tests  268 passed (268) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  13 passed (13) / Tests  90 passed (90) | Pass |
| S5A (branch) | Browser E2E | npm run test:e2e -- refunds against the isolated stack | every test passes | 1 passed (30.5s)  traces=1 | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A01 | Negative | api/tests/refunds.integration.test.ts: 5A-A01 staff submit for a dispatched, delivered or paid-then-cancelled order; the order does not change; replay makes no duplicate (scenario 25) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A02 | Integration | api/tests/refunds.integration.test.ts: 5A-A02 only a paid order that was dispatched, delivered or cancelled, and only for staff who may see it | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A03 | Security/Permission | api/tests/refunds.integration.test.ts: 5A-A03 who may submit and read: refund.apply and refund.read holders, with CSRF; customers and visitors cannot | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A04 | Integration | api/tests/refunds.integration.test.ts: 5A-A04 the request is validated: reason, lines, duplicates, extra fields, quantities and lines of another order | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A05 | Integration | api/tests/refunds.integration.test.ts: 5A-A05 one open application per order, even when two arrive together; a decline frees the order | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A06 | Integration | api/tests/refunds.integration.test.ts: 5A-A06 the list: views, order filter and paging; lines are included | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A07 | Security/Permission | api/tests/refunds.integration.test.ts: 5A-A07 review: only Owner and Admin, the status graph, notes, typed amounts and replay (scenario 25) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A08 | Integration | api/tests/refunds.integration.test.ts: 5A-A08 paid outside OrderFlow: only after APPROVED_MANUALLY, once, up to the order total, labelled, no status change (scenario 61) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A09 | Negative | api/tests/refunds.integration.test.ts: 5A-A09 a declined application never takes a paid-outside record; two at once make one record | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A10 | Integration | api/tests/refunds.integration.test.ts: 5A-A10 the order timeline lists refund events without amounts, and order lines carry their ids | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A11 | Negative | api/tests/refunds.integration.test.ts: 5A-A11 no money-moving code path exists: the module never writes orders or payments, the payment adapter has no refund method, and only four refund routes exist (scenario 25) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-U01 | Integration | web/tests/unit/refunds.test.ts: 5A-U01 a submission needs a reason and 1 to 50 unique lines with positive quantities, and nothing extra | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-U02 | Negative | web/tests/unit/refunds.test.ts: 5A-U02 a review needs a note to decline, takes amounts only with an approval, and the reference refuses account numbers | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-U03 | Integration | web/tests/unit/refunds.test.ts: 5A-U03 the form helpers agree with the server; the fixed wording is exact and no status reads as a completed refund | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S01 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S01 only a paid order that was dispatched, delivered or cancelled can have an application, and it names the order's customer (D-06) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S02 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S02 CHECKs: status list, blank reason, review fields, decline note, amounts belong to an approval, one open per order | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S03 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S03 the status graph, the set-once columns and the amount limits | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S04 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S04 the paid-outside record: only while APPROVED_MANUALLY, once, all fields together, at most the order total, no account numbers (scenario 61) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S05 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S05 lines belong to the order, never exceed the quantity ordered, are written once, and nothing is deleted or truncated | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S06 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S06 grants: the app role inserts and changes only review columns; the read-only role cannot read these tables; migration recorded | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-E01 | Browser E2E | web/tests/e2e/refunds.spec.ts:53:1: 5A-E01 to E08 staff record, Owner reviews, approves, records paid outside, declines; nothing changes the order; customers see nothing | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-11 SQL contracts (first attempt) | SQL contract | refunds.test.ts on a fresh disposable database | all refund SQL contract tests run and pass | file failed at load: no product row ('Expected a value in the test data.') | Fail |
| FR-11 SQL contracts (after fix 72ccaf3) | SQL contract | refunds.test.ts alone, then the whole SQL suite, each on a fresh database | all pass | 6 passed (6); whole SQL suite 90 passed (90) | Pass |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0013)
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

- Refund rules checked by grep: REFUND_LABEL 'Manual refund application tracking. No payment is issued by OrderFlow.' and PAID_OUTSIDE_LABEL 'Recorded as paid outside OrderFlow' exact in packages/shared/src/schemas.ts; 'REFUNDED' appears only in tests that assert it is refused; the payment adapter has no refund, payout or transfer method.

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S5A-branch head=72ccaf3 branch=slice/5A-refunds start=2026-11-29T07:31:59+05:00
lint exit=0 start=2026-11-29T07:31:59+05:00 end=2026-11-29T07:32:04+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T07:32:04+05:00 end=2026-11-29T07:32:23+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T07:32:23+05:00 end=2026-11-29T07:32:30+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T07:32:30+05:00 end=2026-11-29T07:32:49+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T07:32:49+05:00 end=2026-11-29T07:34:00+05:00 Test Files  26 passed (26) | Tests  268 passed (268) | dropped orderflow_t_20261129073249_2753720 
test:sql exit=0 start=2026-11-29T07:34:00+05:00 end=2026-11-29T07:34:28+05:00 Test Files  13 passed (13) | Tests  90 passed (90) | dropped orderflow_t_20261129073400_2756304 
e2e-migrate-seed exit=0 orderflow_e2e: 13 applied, last 0013_refunds; 2 guard passes
servers: oidc api web ready=1 after 2s
e2e[refunds] exit=0 start=2026-11-29T07:34:33+05:00 end=2026-11-29T07:35:04+05:00 1 passed (30.5s)  traces=1
end=2026-11-29T07:35:07+05:00 tree=0 changed paths
```

Main run summary (after the merge):

```text
label=S5A-main head=75e8c4c branch=main start=2026-11-29T07:35:22+05:00
lint exit=0 start=2026-11-29T07:35:22+05:00 end=2026-11-29T07:35:27+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T07:35:27+05:00 end=2026-11-29T07:35:46+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T07:35:46+05:00 end=2026-11-29T07:35:55+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T07:35:55+05:00 end=2026-11-29T07:36:16+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T07:36:16+05:00 end=2026-11-29T07:37:33+05:00 Test Files  26 passed (26) | Tests  268 passed (268) | dropped orderflow_t_20261129073616_2762197 
test:sql exit=0 start=2026-11-29T07:37:33+05:00 end=2026-11-29T07:38:03+05:00 Test Files  13 passed (13) | Tests  90 passed (90) | dropped orderflow_t_20261129073733_2765041 
e2e-migrate-seed exit=0 orderflow_e2e: 13 applied, last 0013_refunds; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[ALL](--workers=1) exit=0 start=2026-11-29T07:38:09+05:00 end=2026-11-29T07:43:25+05:00 1 skipped 30 passed (5.2m)  traces=31
end=2026-11-29T07:43:27+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S5A (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S5A (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S5A (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S5A (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  26 passed (26) / Tests  268 passed (268) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  13 passed (13) / Tests  90 passed (90) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | e2e[ALL](--workers=1) exit=0 start=2026-11-29T07:38:09+05:00 end=2026-11-29T07:43:25+05:00 1 skipped 30 passed (5.2m)  traces=31 | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A01 | Negative | api/tests/refunds.integration.test.ts: 5A-A01 staff submit for a dispatched, delivered or paid-then-cancelled order; the order does not change; replay makes no duplicate (scenario 25) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A02 | Integration | api/tests/refunds.integration.test.ts: 5A-A02 only a paid order that was dispatched, delivered or cancelled, and only for staff who may see it | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A03 | Security/Permission | api/tests/refunds.integration.test.ts: 5A-A03 who may submit and read: refund.apply and refund.read holders, with CSRF; customers and visitors cannot | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A04 | Integration | api/tests/refunds.integration.test.ts: 5A-A04 the request is validated: reason, lines, duplicates, extra fields, quantities and lines of another order | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A05 | Integration | api/tests/refunds.integration.test.ts: 5A-A05 one open application per order, even when two arrive together; a decline frees the order | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A06 | Integration | api/tests/refunds.integration.test.ts: 5A-A06 the list: views, order filter and paging; lines are included | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A07 | Security/Permission | api/tests/refunds.integration.test.ts: 5A-A07 review: only Owner and Admin, the status graph, notes, typed amounts and replay (scenario 25) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A08 | Integration | api/tests/refunds.integration.test.ts: 5A-A08 paid outside OrderFlow: only after APPROVED_MANUALLY, once, up to the order total, labelled, no status change (scenario 61) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A09 | Negative | api/tests/refunds.integration.test.ts: 5A-A09 a declined application never takes a paid-outside record; two at once make one record | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A10 | Integration | api/tests/refunds.integration.test.ts: 5A-A10 the order timeline lists refund events without amounts, and order lines carry their ids | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-A11 | Negative | api/tests/refunds.integration.test.ts: 5A-A11 no money-moving code path exists: the module never writes orders or payments, the payment adapter has no refund method, and only four refund routes exist (scenario 25) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-U01 | Integration | web/tests/unit/refunds.test.ts: 5A-U01 a submission needs a reason and 1 to 50 unique lines with positive quantities, and nothing extra | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-U02 | Negative | web/tests/unit/refunds.test.ts: 5A-U02 a review needs a note to decline, takes amounts only with an approval, and the reference refuses account numbers | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-U03 | Integration | web/tests/unit/refunds.test.ts: 5A-U03 the form helpers agree with the server; the fixed wording is exact and no status reads as a completed refund | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S01 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S01 only a paid order that was dispatched, delivered or cancelled can have an application, and it names the order's customer (D-06) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S02 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S02 CHECKs: status list, blank reason, review fields, decline note, amounts belong to an approval, one open per order | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S03 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S03 the status graph, the set-once columns and the amount limits | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S04 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S04 the paid-outside record: only while APPROVED_MANUALLY, once, all fields together, at most the order total, no account numbers (scenario 61) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S05 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S05 lines belong to the order, never exceed the quantity ordered, are written once, and nothing is deleted or truncated | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-S06 | SQL contract | api/tests/sql/refunds.test.ts: 5A-S06 grants: the app role inserts and changes only review columns; the read-only role cannot read these tables; migration recorded | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-11 (manual refund applications, review, paid-outside record; no money moves) 5A-E01 | Browser E2E | web/tests/e2e/refunds.spec.ts:53:1: 5A-E01 to E08 staff record, Owner reviews, approves, records paid outside, declines; nothing changes the order; customers see nothing | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |

## J. Failures, iterations and corrections

### J.1 SQL test file refunds.test.ts failed at load on a fresh test database (fixture depended on other files' data)

- Symptom: npm run test:sql attempt 1: 1 file failed (no tests from it ran), 84 passed; 'Error: Expected a value in the test data.' at refunds.test.ts:19 via line 33.
- Evidence: logs/S5A-branch-attempt1/test-sql.txt
- Root cause: File-level 'SELECT id FROM products LIMIT 1' assumed a product row already existed; on a fresh disposable database the products table can be empty when this file runs. Same class as 1E-A11.
- Why this fix: The file inserts its own product (same column list as the existing productFixture helper of staff-orders.integration.test.ts); no assertion changed.
- Alternatives rejected: Seed products into every disposable database or use the shared orderflow_test: rejected (hides the dependency; orderflow_test not allowed).
- How verified: File alone on a fresh database: 6 passed (6); whole branch verification again: SQL 13 files, 90 passed.
- Commit: 72ccaf3

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/5A-refunds -m "merge: Slice 5A manual refund applications with review and paid-outside record into main"`
- Merge commit: `75e8c4c` (2026-11-29T07:35:22+05:00), parents `62e46d5 20ff288`
- Conflicts: none
- Tag: `integrated-S5A` (annotated) on the merge commit
- Branch frozen: tip `20ff288`; recorded tip at merge `20ff288`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `af9971d41ddb71bef91ffefa1aee1d9e81553f9c`; retrieve with `git show integrated-S5A:plan.md`; snapshot `docs/plan-history/plan-after-S5A.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 5A gaps found while implementing refund applications
    | Status graph | The PRD lists the five statuses but not the moves between them. Taken for now: `SUBMITTED` to `UNDER_REVIEW`, `APPROVED_MANUALLY` or `DECLINED`; `UNDER_REVIEW` to `APPROVED_MANUALLY` or `DECLINED`; `APPROVED_MANUALLY` or `DECLINED` to `CLOSED`; `CLOSED` is final. Decision needed: co
    | What "paid outside" does to the status | The record never changes the status. The Owner or Admin closes the application separately. Decision needed: confirm, or close automatically when the record is made. |
    | One open application per order | Only one application may be `SUBMITTED` or `UNDER_REVIEW` for an order. A second can be recorded after the first is approved, declined or closed. The PRD does not say. Decision needed: confirm. |
    | No running total of lines | Each application may ask for at most the quantity ordered on each line, but earlier applications on the same order are not subtracted. OrderFlow calculates no refund. Decision needed: confirm, or require a cumulative check. |
    | Typed amounts | The PRD allows "optional manually entered delivery-charge and approved amounts". They are typed by the reviewer with the approval only (approved amount above zero and at most the order total; delivery-charge amount at most the order's delivery charge), set once, and not calculated 
    | Who sees refund applications | Every role with `refund.read` (all staff profiles, Admin, Owner) sees every application and its order number and customer name, even for an order they could not open (for example a cancelled order they did not work on). The PRD gives staff `refund.read` without a sco
    | Staff and cancelled orders | Staff can start an application only from an order they can open, so for a cancelled order only if they completed a step on it. Owner and Admin can for any. Decision needed: confirm. |
    | Application number | Applications carry a number `RF-000001` (a sequence), used in the screens, the timeline and the audit log, because the applicants report in Slice 5B needs an "application number". Decision needed: confirm the format. |
    | Customer name | The application shows the order's recipient name. A manual order has no customer account, so the stored customer is empty for it. Decision needed: none, noted. |
    | Reference check | The paid-outside reference refuses twelve or more digits in a row (spaces and dashes allowed between) as a possible card or account number, in the API, the form and the database. A longer pure-digit transaction number is refused too. Decision needed: confirm the rule, or provide 
    | Audit of amounts | The paid-outside audit event keeps the amount (a number, not personal data); the review event keeps statuses only. Reasons, notes and references stay on the application. Decision needed: confirm. |
    | Timeline wording | Events read "Refund application submitted", "under review", "approved manually", "declined", "closed" and "Recorded as paid outside OrderFlow". Decision needed: confirm the wording. |
    | Earlier tests changed | `2C-A14` now marks leftover unreviewed rejected offline items as reviewed first, because the shared test database had grown past one page of them. Reasons are in `docs/evidence/test-evidence.md`. `1D-E05b` (catalogue browser spec) now waits for the save to finish before it 
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Record an application from a delivered order and review it as Owner by hand on a desktop and a phone; read the wording and the fixed label (plan human task).
- Decide the open items in docs/proposed-changes.md (Slice 5A section, dated 2026-11-28).
- Docker only: migration 0013_refunds was not verified in containers.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation 6f3fa91, fixes ea50eb1 72ccaf3, merge 75e8c4c
- Logs: `docs/evidence/integration/logs/S5A-branch/`, `docs/evidence/integration/logs/S5A-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S5A-branch/`, `~/orderflow-integration-work/e2e-artifacts/S5A-main/`
- Test ids: 5A-A01, 5A-A02, 5A-A03, 5A-A04, 5A-A05, 5A-A06, 5A-A07, 5A-A08, 5A-A09, 5A-A10, 5A-A11, 5A-U01, 5A-U02, 5A-U03, 5A-S01, 5A-S02, 5A-S03, 5A-S04, 5A-S05, 5A-S06, 5A-E01

## Slice report

```text
Slice: S5A Manual refund applications with Owner/Admin review and a paid-outside record
Branch: slice/5A-refunds (tip 20ff288, frozen: yes)
Implementation commit: 6f3fa91
Fix commits: ea50eb1 72ccaf3
Merge commit: 75e8c4c   Tag: integrated-S5A
Migration applied (orderflow_e2e and disposable test databases only): 0013_refunds
Files applied: 31 (new=13, replace-unchanged=14, replace-with-local-change=4)
Local fixes re-applied: 395d61d (offline test isolation) re-applied as ea50eb1 on the S5A copy of offline.integration.test.ts
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 268 passed (268); SQL exit=0, 90 passed (90); browser e2e[refunds] exit=0 1 passed (30.5s)  traces=1
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 268 passed (268); SQL exit=0, 90 passed (90); browser e2e[ALL](--workers=1) exit=0 1 skipped 30 passed (5.2m)  traces=31
Gates (agent checks): G1 items present; G2 see tables; G3 all PASS; G4 main re-run above. Human decision: PENDING.
Failures and fixes: SQL test file refunds.test.ts failed at load on a fresh test database (fixture depended on other files' data)
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 4 (section N).
Current main: 75e8c4c (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
