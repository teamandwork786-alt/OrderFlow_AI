# S2B: Dispatch and delivery with tracking number

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T02:32:18+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S2B: Dispatch and delivery with tracking number |
| Linked requirements | FR-06 (dispatch once with tracking number), FR-08 (delivery) |
| PRD references | PRD FR-06, FR-08, architecture 10.5; PRD section 12 scenarios 8 to 14, 16 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Ahmed) |
| Branch | `slice/2B-dispatch-delivery` |
| Main commit before | `c8ee2be` |
| Evidence skeleton commit | n/a |
| Implementation commit | `3a5b1db` |
| Fix commits | `8bf6b73` |
| Branch evidence commit | `2ca1a93` |
| Merge commit | `7324608` |
| Tag | `integrated-S2B` (annotated) |
| Migration | `0008_dispatch` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 2B | an authorized user dispatches a fully checked order once with a tracking number and marks it delivered; the customer sees the tracking number. | PRESENT |
| Person and outcome | plan.md section 3 | An authorized user dispatches once with a tracking number and marks delivery | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-06 (dispatch once with tracking number), FR-08 (delivery) | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 8, 9, 10, 11, 12, 13, 14, 16. | PRESENT |
| Context document | `docs/slices/SLICE_2B_CONTEXT.md` (delivered) | An authorized user dispatches a fully checked order once with a tracking number, and later marks it delivered. The customer sees the tracking number. A failed check never writes anything. | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL (dispatch)
- Slice context: Mode: HITL (dispatch). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S2B, `slice-manifest.txt` (30 lines for S2B), `S2B/docs/slices/SLICE_2B_CONTEXT.md`, `S2B/apps/api/prisma/migrations/0008_dispatch/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T02:24:44+05:00 | Started from main c8ee2be (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D integrated-S1E integrated-S1F integrated-S2A  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base c8ee2be |
| 2026-11-29T02:24:44+05:00 | Created branch slice/2B-dispatch-delivery from main c8ee2be | Prompt 04 step 2 | git switch -c slice/2B-dispatch-delivery | created |
| 2026-11-29T02:24:45+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S2B; migration statements listed | 30 files; new=10; replace-unchanged=18; replace-with-local-change=2; local-change files: docs/evidence/test-evidence.md docs/evidence/workflow-log.md  |
| 2026-11-29T02:24:45+05:00 | Applied S2B and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 30; manifest lines: 30; EXTRA (not in manifest): none; git diff --check: clean; package files: none |
| 2026-11-29T02:24:50+05:00 | Compared orders_guard_update 0007 vs 0008 | AGENTS 8.4 | trigger-compare.sh | older lines: 36; newer lines: 37; missing in newer: 0; added: 1 |
| 2026-11-29T02:26:00+05:00 | Branch verification (verify-all.sh S2B-branch dispatch) | Gate 2 | lint, typecheck, format, build; disposable unit and SQL; guarded migrate and seed; npm run test:e2e -- dispatch | all exit 0; unit 173/173; SQL 61/61; orderflow_e2e at 0008; browser 1/1 |
| 2026-11-29T02:27:13+05:00 | Found dispatch dialog title without '#' (PRD FR-06 line 305 and AGENTS 11.5 fix the text 'Dispatch order #[order number]? ...') | HITL dispatch check of fixed wording; prompt 04: fix the implementation where it conflicts with an approved requirement | grep of PRD.md, AGENTS.md, dispatch-section.tsx, dispatch.spec.ts, proposed-changes.md | UI renders 'Dispatch order OF-000001?'; the e2e test asserted the same; no recorded decision; body text matches exactly |
| 2026-11-29T02:27:13+05:00 | Implementation commit 3a5b1db with the guide's exact message | Prompt 04 step 9 | git add -A (30 staged, all in the S2B manifest); git commit -F <message from DELIVERY_GUIDE.md> | 3a5b1db: feat(2B): dispatch and delivery with tracking number |
| 2026-11-29T02:27:24+05:00 | Fix commit 8bf6b73: dialog title 'Dispatch order #<number>?' and e2e assertion to the exact PRD text | PRD FR-06 line 305, AGENTS 11.5 | Edit dispatch-section.tsx (one character) and dispatch.spec.ts (assertion now includes '#') | 8bf6b73 |
| 2026-11-29T02:28:45+05:00 | Branch verification repeated after the fix | Prompt 01 step 7 | verify-all.sh S2B-branch dispatch | all exit 0; unit 173/173; SQL 61/61; browser 1/1 |
| 2026-11-29T02:29:15+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S2B c8ee2be | 13 PASS, 1 FAIL/REVIEW |
| 2026-11-29T02:29:15+05:00 | Branch evidence commit 2ca1a93 | Prompt 01 step 8 | gen-record.mjs S2B branch; logs copied; carried sections re-appended | 2ca1a93 |
| 2026-11-29T02:29:15+05:00 | Merged into main: 7324608 | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/2B-dispatch-delivery -m 'merge: Slice 2B dispatch and delivery with tracking number into main' | merge 7324608, parents c8ee2be 2ca1a93, no conflicts, tree identical to branch tip 2ca1a93 |
| 2026-11-29T02:32:17+05:00 | Reviewed Gate 3 REVIEW item; refined the agent's destructive-statement pattern | Same false positive as S2A (guard trigger) | read matched lines; slice-tools.sh pattern now excludes BEFORE TRUNCATE / *_no_truncate / *_no_delete lines | false positive; pattern refined |
| 2026-11-29T02:32:17+05:00 | Annotated tag integrated-S2B on merge 7324608 | Prompt 04 step 10 | git tag -a integrated-S2B 7324608 | tag -> 7324608 |
| 2026-11-29T02:32:17+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S2B c8ee2be | 14 PASS, 0 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T02:24:44+05:00 slice-tools.sh preview S2B (before apply, HEAD c8ee2be)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S2A/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S2A/docs/evidence/workflow-log.md)
preview S2B: 30 files; new=10; replace-unchanged=18; replace-with-local-change=2
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/http/routes/orders.ts apps/api/src/modules/audit/index.ts apps/api/src/modules/customers/index.ts apps/api/src/modules/lifecycle/index.ts apps/api/src/modules/orders/staff.ts apps/api/src/modules/tracking/index.ts apps/api/tests/orders.integration.test.ts apps/web/src/view/my-orders-pages.tsx apps/web/src/view/order-detail-panel.tsx apps/web/src/view/styles.css docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md 
migration 0008_dispatch statements:
6:ALTER TABLE orders
16:CREATE INDEX orders_tracking_number_idx ON orders (tracking_number)
20:CREATE OR REPLACE FUNCTION orders_guard_update() RETURNS trigger
63:CREATE TABLE dispatches (
74:CREATE FUNCTION dispatches_check_preconditions() RETURNS trigger
93:CREATE TRIGGER dispatches_preconditions
97:CREATE TRIGGER dispatches_append_only
100:CREATE TRIGGER dispatches_no_truncate
105:CREATE FUNCTION checklist_steps_lock_after_dispatch() RETURNS trigger
118:CREATE TRIGGER checklist_steps_locked
2026-11-29T02:24:45+05:00 apply-slice.sh S2B .
applied S2B to .
2026-11-29T02:24:45+05:00 slice-tools.sh postapply S2B
postapply S2B: delivered files identical in working tree: yes
changed paths: 30; manifest lines: 30; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: clean
 20 files changed, 519 insertions(+), 42 deletions(-)
package files changed: none
```

Files in the delivery folder:

`README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0008_dispatch/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/http/routes/orders.ts`, `apps/api/src/modules/audit/index.ts`, `apps/api/src/modules/customers/index.ts`, `apps/api/src/modules/delivery/index.ts`, `apps/api/src/modules/dispatch/index.ts`, `apps/api/src/modules/lifecycle/index.ts`, `apps/api/src/modules/orders/staff.ts`, `apps/api/src/modules/tracking/index.ts`, `apps/api/tests/dispatch.integration.test.ts`, `apps/api/tests/orders.integration.test.ts`, `apps/api/tests/sql/dispatch.test.ts`, `apps/web/src/controller/dispatch.ts`, `apps/web/src/model/dispatch-api.ts`, `apps/web/src/view/dispatch-section.tsx`, `apps/web/src/view/my-orders-pages.tsx`, `apps/web/src/view/order-detail-panel.tsx`, `apps/web/src/view/styles.css`, `apps/web/tests/e2e/dispatch.spec.ts`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_2B_CONTEXT.md`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 2B implemented by the AI agent and awaiting review: `0008_dispatch`, dispatch with the fixed confirmation, delivery, tracking number search and customer view; open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    (none)
```

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S2B (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S2B (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S2B (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S2B (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  16 passed (16) / Tests  173 passed (173) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  8 passed (8) / Tests  61 passed (61) | Pass |
| S2B (branch) | Browser E2E | npm run test:e2e -- dispatch against the isolated stack | every test passes | 1 passed (13.7s)  traces=1 | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A01 | Integration | api/tests/dispatch.integration.test.ts: 2B-A01 dispatches a fully checked order once and records everything together (scenario 9) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A02 | Integration | api/tests/dispatch.integration.test.ts: 2B-A02 every precondition failure writes nothing | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A03 | Negative | api/tests/dispatch.integration.test.ts: 2B-A03 only dispatch.create holders can dispatch; staff outside scope get 404; unknown ids 404 | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A04 | Negative | api/tests/dispatch.integration.test.ts: 2B-A04 a stale expected_version returns 409 and writes nothing (scenario 10) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A05 | Integration | api/tests/dispatch.integration.test.ts: 2B-A05 the same request_id replays; a different payload under it conflicts (scenario 11) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A06 | Integration | api/tests/dispatch.integration.test.ts: 2B-A06 two simultaneous dispatches: exactly one succeeds (scenario 12) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A07 | BVA | api/tests/dispatch.integration.test.ts: 2B-A07 tracking number boundaries: 5 and 31 characters and bad punctuation are refused (scenario 13) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A08 | Integration | api/tests/dispatch.integration.test.ts: 2B-A08 the checklist is locked after dispatch (scenario 8) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A09 | Integration | api/tests/dispatch.integration.test.ts: 2B-A09 delivery is permanent and a repeat is harmless (scenario 14) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A10 | Security/Permission | api/tests/dispatch.integration.test.ts: 2B-A10 delivery needs a dispatched order, the right permission, a current version and a short note | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A11 | Integration | api/tests/dispatch.integration.test.ts: 2B-A11 the timeline shows dispatch and delivery; staff can search by exact tracking number; views and rows show it | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A12 | Integration | api/tests/dispatch.integration.test.ts: 2B-A12 the customer sees the tracking number on My order and the status link, and only after dispatch | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S01 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S01 tracking numbers must be 6 to 30 letters, digits or hyphens (scenario 13) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S02 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S02 a dispatch row is refused unless the order is PREPARING with five completed steps (scenario 9) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S03 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S03 only one dispatch can exist for an order (scenario 12) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S04 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S04 dispatches are facts: no UPDATE, DELETE or TRUNCATE, even for the owner role; the application role can only read and insert; the read-only role sees nothing | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S05 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S05 orders.tracking_number: same format rule, only on a dispatched order, writable by the app role | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S06 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S06 set-once columns cannot change: order number, public token, every timestamp, delivered_by, tracking number (scenario 16) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S07 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S07 the checklist cannot change once the order is dispatched, delivered or cancelled (scenario 8) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S08 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S08 the migration is recorded and the tracking lookup index exists | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-E01 | Browser E2E | web/tests/e2e/dispatch.spec.ts:53:1: 2B-E01 to E08 dispatch, confirmation dialog, delivery and what the customer sees | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-06 2B-E01 (first attempt, delivered assertion) | Browser E2E | dispatch.spec.ts with the delivered assertion 'Dispatch order <number>?' | PRD text 'Dispatch order #<number>?' | passed, but the delivered assertion itself omitted '#' (deviation from PRD FR-06 found by review) | Fail (requirement deviation) |
| FR-06 2B-E01 (after fix 8bf6b73) | Browser E2E | dispatch.spec.ts asserting 'Dispatch order #<number>?' | dialog shows the exact PRD text | 1 passed | Pass |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0008)
Destructive statements in new migrations                   REVIEW:
      101:+CREATE TRIGGER dispatches_no_truncate
      102:+    BEFORE TRUNCATE ON dispatches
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

- Migration 0008 replaces orders_guard_update: trigger-compare.sh against 0007 shows 0 conditions missing and one added (tracking_number set once).
- Gate 3 REVIEW item 'Destructive statements in new migrations' (branch run) is a false positive: the matched lines are CREATE TRIGGER dispatches_no_truncate BEFORE TRUNCATE ON dispatches, a guard that blocks truncation. The agent's pattern now skips guard-trigger lines (BEFORE TRUNCATE, *_no_truncate, *_no_delete) from 2026-11-29T02:31+05:00; the main run uses the refined pattern.

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S2B-branch head=8bf6b73 branch=slice/2B-dispatch-delivery start=2026-11-29T02:27:24+05:00
lint exit=0 start=2026-11-29T02:27:24+05:00 end=2026-11-29T02:27:27+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:27:27+05:00 end=2026-11-29T02:27:39+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:27:39+05:00 end=2026-11-29T02:27:43+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:27:43+05:00 end=2026-11-29T02:27:55+05:00 last="PASS built in 2.13s"
test exit=0 start=2026-11-29T02:27:55+05:00 end=2026-11-29T02:28:20+05:00 Test Files  16 passed (16) | Tests  173 passed (173) | dropped orderflow_t_20261129022755_2579270 
test:sql exit=0 start=2026-11-29T02:28:20+05:00 end=2026-11-29T02:28:35+05:00 Test Files  8 passed (8) | Tests  61 passed (61) | dropped orderflow_t_20261129022820_2580697 
e2e-migrate-seed exit=0 orderflow_e2e: 8 applied, last 0008_dispatch; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[dispatch] exit=0 start=2026-11-29T02:28:40+05:00 end=2026-11-29T02:28:55+05:00 1 passed (13.7s)  traces=1
end=2026-11-29T02:28:57+05:00 tree=0 changed paths
```

Main run summary (after the merge):

```text
label=S2B-main head=7324608 branch=main start=2026-11-29T02:29:15+05:00
lint exit=0 start=2026-11-29T02:29:15+05:00 end=2026-11-29T02:29:18+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:29:18+05:00 end=2026-11-29T02:29:34+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:29:34+05:00 end=2026-11-29T02:29:39+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:29:39+05:00 end=2026-11-29T02:29:55+05:00 last="PASS built in 2.55s"
test exit=0 start=2026-11-29T02:29:55+05:00 end=2026-11-29T02:30:38+05:00 Test Files  16 passed (16) | Tests  173 passed (173) | dropped orderflow_t_20261129022955_2585504 
test:sql exit=0 start=2026-11-29T02:30:38+05:00 end=2026-11-29T02:31:02+05:00 Test Files  8 passed (8) | Tests  61 passed (61) | dropped orderflow_t_20261129023038_2587329 
e2e-migrate-seed exit=0 orderflow_e2e: 8 applied, last 0008_dispatch; 2 guard passes
servers: oidc api web ready=1 after 2s
e2e[ALL] exit=0 start=2026-11-29T02:31:07+05:00 end=2026-11-29T02:31:58+05:00 1 skipped 25 passed (48.6s)  traces=26
end=2026-11-29T02:32:00+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S2B (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S2B (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S2B (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S2B (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  16 passed (16) / Tests  173 passed (173) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  8 passed (8) / Tests  61 passed (61) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | 1 skipped 25 passed (48.6s)  traces=26 | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A01 | Integration | api/tests/dispatch.integration.test.ts: 2B-A01 dispatches a fully checked order once and records everything together (scenario 9) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A02 | Integration | api/tests/dispatch.integration.test.ts: 2B-A02 every precondition failure writes nothing | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A03 | Negative | api/tests/dispatch.integration.test.ts: 2B-A03 only dispatch.create holders can dispatch; staff outside scope get 404; unknown ids 404 | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A04 | Negative | api/tests/dispatch.integration.test.ts: 2B-A04 a stale expected_version returns 409 and writes nothing (scenario 10) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A05 | Integration | api/tests/dispatch.integration.test.ts: 2B-A05 the same request_id replays; a different payload under it conflicts (scenario 11) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A06 | Integration | api/tests/dispatch.integration.test.ts: 2B-A06 two simultaneous dispatches: exactly one succeeds (scenario 12) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A07 | BVA | api/tests/dispatch.integration.test.ts: 2B-A07 tracking number boundaries: 5 and 31 characters and bad punctuation are refused (scenario 13) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A08 | Integration | api/tests/dispatch.integration.test.ts: 2B-A08 the checklist is locked after dispatch (scenario 8) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A09 | Integration | api/tests/dispatch.integration.test.ts: 2B-A09 delivery is permanent and a repeat is harmless (scenario 14) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A10 | Security/Permission | api/tests/dispatch.integration.test.ts: 2B-A10 delivery needs a dispatched order, the right permission, a current version and a short note | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A11 | Integration | api/tests/dispatch.integration.test.ts: 2B-A11 the timeline shows dispatch and delivery; staff can search by exact tracking number; views and rows show it | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-A12 | Integration | api/tests/dispatch.integration.test.ts: 2B-A12 the customer sees the tracking number on My order and the status link, and only after dispatch | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S01 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S01 tracking numbers must be 6 to 30 letters, digits or hyphens (scenario 13) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S02 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S02 a dispatch row is refused unless the order is PREPARING with five completed steps (scenario 9) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S03 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S03 only one dispatch can exist for an order (scenario 12) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S04 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S04 dispatches are facts: no UPDATE, DELETE or TRUNCATE, even for the owner role; the application role can only read and insert; the read-only role sees nothing | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S05 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S05 orders.tracking_number: same format rule, only on a dispatched order, writable by the app role | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S06 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S06 set-once columns cannot change: order number, public token, every timestamp, delivered_by, tracking number (scenario 16) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S07 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S07 the checklist cannot change once the order is dispatched, delivered or cancelled (scenario 8) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-S08 | SQL contract | api/tests/sql/dispatch.test.ts: 2B-S08 the migration is recorded and the tracking lookup index exists | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-06 (dispatch once with tracking number), FR-08 (delivery) 2B-E01 | Browser E2E | web/tests/e2e/dispatch.spec.ts:53:1: 2B-E01 to E08 dispatch, confirmation dialog, delivery and what the customer sees | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |

## J. Failures, iterations and corrections

### J.1 Dispatch confirmation title deviated from the fixed PRD text (found by the agent's HITL wording check, not by a failing test)

- Symptom: The dialog title rendered 'Dispatch order OF-000001?'. PRD FR-06 (PRD.md line 305) and AGENTS 11.5 fix it as 'Dispatch order #[order number]? This records the parcel as handed to the courier and cannot be undone in OrderFlow. Verify the parcel and tracking number before continuing.'
- Evidence: apps/web/src/view/dispatch-section.tsx line 198 at 3a5b1db; apps/web/tests/e2e/dispatch.spec.ts line 127 asserted the same text without '#', so the delivered test passed (logs/S2B-branch-attempt1/). No decision about the '#' in docs/proposed-changes.md.
- Root cause: Implementation and its test both dropped the '#' of the fixed wording.
- Why this fix: One-character UI change to 'Dispatch order #{orderNumber}?' and the browser assertion changed to the exact PRD text (stricter, not weaker). The body text was already exact.
- Alternatives rejected: (1) Leave it and record a proposal: rejected, prompt 04 says to fix an implementation that conflicts with an approved requirement when possible. (2) Change only the test: impossible without the UI change. Human check of the wording stays a guide task.
- How verified: Whole branch verification again: browser dispatch 1 passed with the new assertion; lint, typecheck, format, build exit 0; unit 173/173; SQL 61/61.
- Commit: 8bf6b73

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/2B-dispatch-delivery -m "merge: Slice 2B dispatch and delivery with tracking number into main"`
- Merge commit: `7324608` (2026-11-29T02:29:15+05:00), parents `c8ee2be 2ca1a93`
- Conflicts: none
- Tag: `integrated-S2B` (annotated) on the merge commit
- Branch frozen: tip `2ca1a93`; recorded tip at merge `2ca1a93`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `05a24fcd2ee5b477a1bbba249552067da8aa9048`; retrieve with `git show integrated-S2B:plan.md`; snapshot `docs/plan-history/plan-after-S2B.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 2B gaps found while implementing dispatch and delivery
    | Earlier test 1B-A19 | It forbade the word "tracking" in the customer order view. `plan.md` requires the tracking number in My order, so the word was removed from that test's list and a null check before dispatch was added. Decision needed: confirm this change to a Slice 1B test. |
    | Customer order view fields | The architecture says the customer view carries the five timestamps and the tracking number. 1B shipped neither; Slice 2B adds only `tracking_number`. Decision needed: add the timestamps (and which), or keep the view minimal. |
    | Where the delivery note goes | PRD FR-08 allows a note of 200 characters but not where it is kept, and says corrections are exception notes. Taken for now: the note is stored as an append-only exception note by the user who confirmed delivery. Decision needed: confirm. |
    | Error codes | The architecture names `VERSION_CONFLICT`; Slice 1F already used `ORDER_VERSION_CONFLICT`, and 2B keeps it. The 409 carries `current_version`, not the full current state (the client reloads the order). `INVALID_TRACKING` is a 400 from the service; an over-long courier name or note is
    | Delivery repeat | A repeat on a delivered order returns the existing result even with a stale `expected_version`, because the PRD says repeats are harmless. Decision needed: confirm. |
    | Extra database guard | The database also refuses any checklist change once an order is dispatched, delivered or cancelled. The PRD asks for the lock in the service only. Decision needed: confirm, or drop the trigger. |
    | Dispatch capability without queue access | `cap_dispatch` carries only `dispatch.create`. A user holding only that capability cannot open the queue, so the capability is meant to be added to a staff profile. Decision needed: confirm how capability profiles are assigned in the Phase 1 demo. |
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Dispatch and deliver an order by hand on a desktop and a phone; read the confirmation dialog wording against the PRD.
- Decide the open items in docs/proposed-changes.md (Slice 2B section, dated 2026-11-28), including the amended test 1B-A19.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation 3a5b1db, fixes 8bf6b73, merge 7324608
- Logs: `docs/evidence/integration/logs/S2B-branch/`, `docs/evidence/integration/logs/S2B-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S2B-branch/`, `~/orderflow-integration-work/e2e-artifacts/S2B-main/`
- Test ids: 2B-A01, 2B-A02, 2B-A03, 2B-A04, 2B-A05, 2B-A06, 2B-A07, 2B-A08, 2B-A09, 2B-A10, 2B-A11, 2B-A12, 2B-S01, 2B-S02, 2B-S03, 2B-S04, 2B-S05, 2B-S06, 2B-S07, 2B-S08, 2B-E01

## Slice report

```text
Slice: S2B Dispatch and delivery with tracking number
Branch: slice/2B-dispatch-delivery (tip 2ca1a93, frozen: yes)
Implementation commit: 3a5b1db
Fix commits: 8bf6b73
Merge commit: 7324608   Tag: integrated-S2B
Migration applied (orderflow_e2e and disposable test databases only): 0008_dispatch
Files applied: 30 (new=10, replace-unchanged=18, replace-with-local-change=2)
Local fixes re-applied: none
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 173 passed (173); SQL exit=0, 61 passed (61); browser e2e[dispatch] exit=0 1 passed (13.7s)  traces=1
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 173 passed (173); SQL exit=0, 61 passed (61); browser e2e[ALL] exit=0 1 skipped 25 passed (48.6s)  traces=26
Gates (agent checks): G1 items present; G2 see tables; G3 REVIEW items; G4 main re-run above. Human decision: PENDING.
Failures and fixes: Dispatch confirmation title deviated from the fixed PRD text (found by the agent's HITL wording check, not by a failing test)
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 3 (section N).
Current main: 7324608 (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
