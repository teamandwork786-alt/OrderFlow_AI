# S2A: Staff workspace, step-level checklist, notes, timeline and Admin staff mode

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T02:24:39+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S2A: Staff workspace, step-level checklist, notes, timeline and Admin staff mode |
| Linked requirements | FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode |
| PRD references | PRD FR-05; PRD section 12 scenarios 7, 18, 33, 44, 46, 63, 64 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Taha) |
| Branch | `slice/2A-staff-workspace` |
| Main commit before | `df7e1b4` |
| Evidence skeleton commit | n/a |
| Implementation commit | `f14adfc` |
| Fix commits | none |
| Branch evidence commit | `c970796` |
| Merge commit | `c3ff711` |
| Tag | `integrated-S2A` (annotated) |
| Migration | `0007_checklist_notes` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 2A | staff open a paid order in the split pane and complete the checklist steps their profile allows; the Owner switches Admin staff-mode. | PRESENT |
| Person and outcome | plan.md section 3 | Staff complete the steps their profile allows on a paid order; Owner switches Admin staff-mode | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 7, 18, 33, 44, 46, 63, 64. | PRESENT |
| Context document | `docs/slices/SLICE_2A_CONTEXT.md` (delivered) | Staff open a paid order in the split pane and complete the checklist steps their profile allows. The Owner decides whether Admin accounts may also work the checklist. Staff can add append-only exception notes and read a timeline of what happened. | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL (permissions)
- Slice context: Mode: HITL (permissions). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S2A, `slice-manifest.txt` (39 lines for S2A), `S2A/docs/slices/SLICE_2A_CONTEXT.md`, `S2A/apps/api/prisma/migrations/0007_checklist_notes/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T02:20:32+05:00 | Started from main df7e1b4 (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D integrated-S1E integrated-S1F  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base df7e1b4 |
| 2026-11-29T02:20:32+05:00 | Created branch slice/2A-staff-workspace from main df7e1b4 | Prompt 04 step 2 | git switch -c slice/2A-staff-workspace | created |
| 2026-11-29T02:20:33+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S2A; migration statements listed | 39 files; new=13; replace-unchanged=24; replace-with-local-change=2; local-change files: docs/evidence/test-evidence.md docs/evidence/workflow-log.md  |
| 2026-11-29T02:20:33+05:00 | Applied S2A and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 39; manifest lines: 39; EXTRA (not in manifest): none; git diff --check: clean; package files: none |
| 2026-11-29T02:20:47+05:00 | Compared orders_guard_update 0006 vs 0007 | AGENTS 8.4: never weaken a trigger | trigger-compare.sh orders_guard_update 0006 0007 | 0 conditions missing; added: checklist_epoch only increases (stronger) |
| 2026-11-29T02:22:20+05:00 | Branch verification (verify-all.sh S2A-branch checklist) | Gate 2 | lint, typecheck, format, build; disposable unit and SQL; guarded migrate and seed; npm run test:e2e -- checklist | all exit 0; unit 161/161; SQL 53/53; orderflow_e2e at 0007; browser 1/1 |
| 2026-11-29T02:22:30+05:00 | Implementation commit f14adfc with the guide's exact message | Prompt 04 step 9 | git add -A (39 staged, all in the S2A manifest); git commit -F <message from DELIVERY_GUIDE.md> | f14adfc: feat(2A): staff workspace, step-level checklist, notes, timeline, Admin staff mode |
| 2026-11-29T02:22:30+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S2A df7e1b4 | 13 PASS, 1 FAIL/REVIEW |
| 2026-11-29T02:22:30+05:00 | Branch evidence commit c970796 | Prompt 01 step 8 | gen-record.mjs S2A branch; logs copied; carried sections re-appended | c970796 |
| 2026-11-29T02:22:30+05:00 | Merged into main: c3ff711 | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/2A-staff-workspace -m 'merge: Slice 2A staff workspace, step-level checklist, notes, timeline and Admin staff mode into main' | merge c3ff711, parents df7e1b4 c970796, no conflicts, tree identical to branch tip c970796 |
| 2026-11-29T02:24:39+05:00 | Reviewed the Gate 3 REVIEW item | A REVIEW item must be explained | read the matched lines of 0007 | false positive: BEFORE TRUNCATE guard trigger that blocks truncation of order_notes |
| 2026-11-29T02:24:39+05:00 | Annotated tag integrated-S2A on merge c3ff711 | Prompt 04 step 10 | git tag -a integrated-S2A c3ff711 | tag -> c3ff711 |
| 2026-11-29T02:24:39+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S2A df7e1b4 | 13 PASS, 1 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T02:20:32+05:00 slice-tools.sh preview S2A (before apply, HEAD df7e1b4)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S1F/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S1F/docs/evidence/workflow-log.md)
preview S2A: 39 files; new=13; replace-unchanged=24; replace-with-local-change=2
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/http/middleware/require-session.ts apps/api/src/http/routes/auth.ts apps/api/src/http/routes/orders.ts apps/api/src/http/routes/settings.ts apps/api/src/modules/audit/index.ts apps/api/src/modules/lifecycle/index.ts apps/api/src/modules/orders/index.ts apps/api/src/modules/orders/staff.ts apps/api/src/modules/settings/index.ts apps/web/src/controller/admin.ts apps/web/src/model/admin-api.ts apps/web/src/model/orders-api.ts apps/web/src/view/admin-settings.tsx apps/web/src/view/order-detail-panel.tsx apps/web/src/view/order-queue.tsx apps/web/src/view/styles.css docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md 
migration 0007_checklist_notes statements:
5:ALTER TABLE orders
9:CREATE OR REPLACE FUNCTION orders_guard_update() RETURNS trigger
49:CREATE TABLE order_notes (
57:CREATE INDEX order_notes_order_created_idx ON order_notes (order_id, created_at);
60:CREATE TRIGGER order_notes_append_only
63:CREATE TRIGGER order_notes_no_truncate
68:CREATE INDEX audit_events_order_id_idx
72:INSERT INTO system_settings (key, value)
2026-11-29T02:20:33+05:00 apply-slice.sh S2A .
applied S2A to .
2026-11-29T02:20:33+05:00 slice-tools.sh postapply S2A
postapply S2A: delivered files identical in working tree: yes
changed paths: 39; manifest lines: 39; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: clean
 26 files changed, 1390 insertions(+), 90 deletions(-)
package files changed: none
```

Files in the delivery folder:

`README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0007_checklist_notes/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/http/middleware/require-session.ts`, `apps/api/src/http/routes/auth.ts`, `apps/api/src/http/routes/orders.ts`, `apps/api/src/http/routes/settings.ts`, `apps/api/src/modules/audit/index.ts`, `apps/api/src/modules/checklist/index.ts`, `apps/api/src/modules/lifecycle/index.ts`, `apps/api/src/modules/notes/index.ts`, `apps/api/src/modules/orders/index.ts`, `apps/api/src/modules/orders/staff.ts`, `apps/api/src/modules/settings/index.ts`, `apps/api/tests/checklist.integration.test.ts`, `apps/api/tests/sql/checklist-notes.test.ts`, `apps/web/src/controller/admin.ts`, `apps/web/src/controller/checklist.ts`, `apps/web/src/model/admin-api.ts`, `apps/web/src/model/checklist-api.ts`, `apps/web/src/model/orders-api.ts`, `apps/web/src/view/admin-settings.tsx`, `apps/web/src/view/checklist-section.tsx`, `apps/web/src/view/needs-attention.tsx`, `apps/web/src/view/notes-section.tsx`, `apps/web/src/view/order-detail-panel.tsx`, `apps/web/src/view/order-queue.tsx`, `apps/web/src/view/styles.css`, `apps/web/src/view/timeline-section.tsx`, `apps/web/tests/e2e/checklist.spec.ts`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_2A_CONTEXT.md`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 2A implemented by the AI agent and awaiting review: `0007_checklist_notes`, step-level checklist, notes, timeline, Needs attention with `SLA_OVERDUE`, Admin staff mode; open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    (none)
```

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S2A (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S2A (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S2A (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S2A (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  15 passed (15) / Tests  161 passed (161) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  7 passed (7) / Tests  53 passed (53) | Pass |
| S2A (branch) | Browser E2E | npm run test:e2e -- checklist against the isolated stack | every test passes | 1 passed (19.4s)  traces=1 | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A01 | Integration | api/tests/checklist.integration.test.ts: 2A-A01 steps run in order, only the latest can be undone, step 1 moves the lifecycle (scenario 7) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A02 | Security/Permission | api/tests/checklist.integration.test.ts: 2A-A02 each profile can act only on its steps; undo needs the same permission (scenario 33) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A03 | Security/Permission | api/tests/checklist.integration.test.ts: 2A-A03 Admin cannot act by default, can after the Owner switches it on, and is refused again after it is off (scenarios 34, 64) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A04 | Negative | api/tests/checklist.integration.test.ts: 2A-A04 only PAID or PREPARING orders can be worked; others are refused or hidden | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A05 | Negative | api/tests/checklist.integration.test.ts: 2A-A05 a wrong checklist epoch, a repeated request id and a reused id are handled | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A06 | Integration | api/tests/checklist.integration.test.ts: 2A-A06 two staff completing the same step at once: exactly one succeeds | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A07 | Negative | api/tests/checklist.integration.test.ts: 2A-A07 anonymous, customer and capability-only callers are refused; CSRF is required | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A08 | Integration | api/tests/checklist.integration.test.ts: 2A-A08 the detail carries the epoch, who completed a step and the notes | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A09 | Integration | api/tests/checklist.integration.test.ts: 2A-A09 all three staff profiles, Admin and Owner can add a note; it is stored with its author | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A10 | BVA | api/tests/checklist.integration.test.ts: 2A-A10 length, blank text, roles, scope, CSRF and idempotency are enforced | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A11 | Integration | api/tests/checklist.integration.test.ts: 2A-A11 the timeline lists what happened in order, without personal data; payment problems are Owner-only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A12 | Integration | api/tests/checklist.integration.test.ts: 2A-A12 SLA_OVERDUE marks only paid orders with no step done that waited past the limit (scenario 46) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A13 | Security/Permission | api/tests/checklist.integration.test.ts: 2A-A13 the attention summary returns each visible group with its count, by role | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S01 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S01 order notes are append-only, even for the owner role (scenario 18) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S02 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S02 a note has an order, an author and 1 to 500 non-blank characters | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S03 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S03 the checklist epoch starts at 0, only increases, and the app role cannot write it | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S04 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S04 the app role may complete and undo steps, and change nothing else on them | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S05 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S05 admin_can_perform_staff_tasks is seeded false and the app role can only update its value | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S06 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S06 the read-only role cannot read notes; the audit lookup index exists; the migration is applied | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-E01 | Browser E2E | web/tests/e2e/checklist.spec.ts:44:1: 2A-E01 to E07 checklist, notes, timeline, Admin staff mode, attention | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0007)
Destructive statements in new migrations                   REVIEW:
      64:+CREATE TRIGGER order_notes_no_truncate
      65:+    BEFORE TRUNCATE ON order_notes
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

- Migration 0007 replaces orders_guard_update (CREATE OR REPLACE). trigger-compare.sh against 0006: 0 conditions missing; added 'checklist_epoch only increases' (stronger).
- Gate 3 REVIEW item 'Destructive statements in new migrations' is a false positive of the agent's pattern: the matched lines are CREATE TRIGGER order_notes_no_truncate BEFORE TRUNCATE ON order_notes, a guard that prevents truncation of the append-only notes table (AGENTS 5.4). Reviewed by the agent at 2026-11-29T02:24+05:00; no destructive statement in 0007.

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S2A-branch head=df7e1b4 branch=slice/2A-staff-workspace start=2026-11-29T02:20:47+05:00
lint exit=0 start=2026-11-29T02:20:47+05:00 end=2026-11-29T02:20:50+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:20:50+05:00 end=2026-11-29T02:21:02+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:21:02+05:00 end=2026-11-29T02:21:06+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:21:06+05:00 end=2026-11-29T02:21:20+05:00 last="PASS built in 2.26s"
test exit=0 start=2026-11-29T02:21:20+05:00 end=2026-11-29T02:21:42+05:00 Test Files  15 passed (15) | Tests  161 passed (161) | dropped orderflow_t_20261129022120_2558529 
test:sql exit=0 start=2026-11-29T02:21:42+05:00 end=2026-11-29T02:21:56+05:00 Test Files  7 passed (7) | Tests  53 passed (53) | dropped orderflow_t_20261129022142_2559833 
e2e-migrate-seed exit=0 orderflow_e2e: 7 applied, last 0007_checklist_notes; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[checklist] exit=0 start=2026-11-29T02:22:00+05:00 end=2026-11-29T02:22:21+05:00 1 passed (19.4s)  traces=1
end=2026-11-29T02:22:23+05:00 tree=39 changed paths
```

Main run summary (after the merge):

```text
label=S2A-main head=c3ff711 branch=main start=2026-11-29T02:22:30+05:00
lint exit=0 start=2026-11-29T02:22:30+05:00 end=2026-11-29T02:22:33+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:22:33+05:00 end=2026-11-29T02:22:46+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:22:46+05:00 end=2026-11-29T02:22:50+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:22:50+05:00 end=2026-11-29T02:23:04+05:00 last="PASS built in 2.17s"
test exit=0 start=2026-11-29T02:23:04+05:00 end=2026-11-29T02:23:25+05:00 Test Files  15 passed (15) | Tests  161 passed (161) | dropped orderflow_t_20261129022304_2564394 
test:sql exit=0 start=2026-11-29T02:23:25+05:00 end=2026-11-29T02:23:40+05:00 Test Files  7 passed (7) | Tests  53 passed (53) | dropped orderflow_t_20261129022325_2565682 
e2e-migrate-seed exit=0 orderflow_e2e: 7 applied, last 0007_checklist_notes; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[ALL] exit=0 start=2026-11-29T02:23:44+05:00 end=2026-11-29T02:24:25+05:00 1 skipped 24 passed (39.5s)  traces=25
end=2026-11-29T02:24:27+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S2A (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S2A (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S2A (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S2A (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  15 passed (15) / Tests  161 passed (161) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  7 passed (7) / Tests  53 passed (53) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | 1 skipped 24 passed (39.5s)  traces=25 | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A01 | Integration | api/tests/checklist.integration.test.ts: 2A-A01 steps run in order, only the latest can be undone, step 1 moves the lifecycle (scenario 7) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A02 | Security/Permission | api/tests/checklist.integration.test.ts: 2A-A02 each profile can act only on its steps; undo needs the same permission (scenario 33) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A03 | Security/Permission | api/tests/checklist.integration.test.ts: 2A-A03 Admin cannot act by default, can after the Owner switches it on, and is refused again after it is off (scenarios 34, 64) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A04 | Negative | api/tests/checklist.integration.test.ts: 2A-A04 only PAID or PREPARING orders can be worked; others are refused or hidden | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A05 | Negative | api/tests/checklist.integration.test.ts: 2A-A05 a wrong checklist epoch, a repeated request id and a reused id are handled | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A06 | Integration | api/tests/checklist.integration.test.ts: 2A-A06 two staff completing the same step at once: exactly one succeeds | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A07 | Negative | api/tests/checklist.integration.test.ts: 2A-A07 anonymous, customer and capability-only callers are refused; CSRF is required | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A08 | Integration | api/tests/checklist.integration.test.ts: 2A-A08 the detail carries the epoch, who completed a step and the notes | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A09 | Integration | api/tests/checklist.integration.test.ts: 2A-A09 all three staff profiles, Admin and Owner can add a note; it is stored with its author | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A10 | BVA | api/tests/checklist.integration.test.ts: 2A-A10 length, blank text, roles, scope, CSRF and idempotency are enforced | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A11 | Integration | api/tests/checklist.integration.test.ts: 2A-A11 the timeline lists what happened in order, without personal data; payment problems are Owner-only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A12 | Integration | api/tests/checklist.integration.test.ts: 2A-A12 SLA_OVERDUE marks only paid orders with no step done that waited past the limit (scenario 46) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-A13 | Security/Permission | api/tests/checklist.integration.test.ts: 2A-A13 the attention summary returns each visible group with its count, by role | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S01 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S01 order notes are append-only, even for the owner role (scenario 18) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S02 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S02 a note has an order, an author and 1 to 500 non-blank characters | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S03 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S03 the checklist epoch starts at 0, only increases, and the app role cannot write it | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S04 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S04 the app role may complete and undo steps, and change nothing else on them | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S05 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S05 admin_can_perform_staff_tasks is seeded false and the app role can only update its value | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-S06 | SQL contract | api/tests/sql/checklist-notes.test.ts: 2A-S06 the read-only role cannot read notes; the audit lookup index exists; the migration is applied | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-05 (five-step checklist, step-level permissions, epoch), notes, timeline, Needs attention, Admin staff mode 2A-E01 | Browser E2E | web/tests/e2e/checklist.spec.ts:44:1: 2A-E01 to E07 checklist, notes, timeline, Admin staff mode, attention | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |

## J. Failures, iterations and corrections

No failure of the delivered slice occurred in this integration.

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/2A-staff-workspace -m "merge: Slice 2A staff workspace, step-level checklist, notes, timeline and Admin staff mode into main"`
- Merge commit: `c3ff711` (2026-11-29T02:22:30+05:00), parents `df7e1b4 c970796`
- Conflicts: none
- Tag: `integrated-S2A` (annotated) on the merge commit
- Branch frozen: tip `c970796`; recorded tip at merge `c970796`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `f10317c8142953a10ac6ff2bf8e08703619b978f`; retrieve with `git show integrated-S2A:plan.md`; snapshot `docs/plan-history/plan-after-S2A.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 2A gaps found while implementing the staff workspace
    | Needs attention endpoint and filter | PRD FR-03 names the groups but no route. Taken for now: `GET /orders/attention` returns the groups the caller may see with counts, and `GET /orders?reason=` filters the queue and ignores `view`. Decision needed: confirm, or fold the counts into the list respon
    | Definition of `SLA_OVERDUE` | Taken for now: order is `PAID`, no checklist step is done, and `payment_verified_at` is older than `sla_unstarted_hours`. Visible to every profile that can see the order. Decision needed: confirm, or also count `PREPARING` orders that stall. |
    | Timeline content | PRD does not list timeline entries. Taken for now: order placed, payment verified (gateway or manual), checklist steps completed and undone, notes (with their text). Dispatch, delivery, cancellation and refunds are added by their slices. Payment rejection and review entries are 
    | Who may undo a step | Taken for now: anyone holding the permission for that step may undo the latest completed step, not only the person who completed it. Decision needed: confirm, or restrict to the same user. |
    | Four-item navigation | The plan says Slice 2A has a four-item staff navigation, but Refund Applications (5A) and Reports (5B) pages do not exist yet. Taken for now: only entries for pages that exist are shown. Decision needed: confirm, or add the two entries early as disabled placeholders. |
    | Note text in the timeline | Notes are free text typed by staff and appear in the timeline for every profile that can open the order. Staff are told in the form that notes are permanent. Decision needed: confirm, or show only "Note added" in the timeline. |
```

- README.md: 1 file changed, 3 insertions(+), 1 deletion(-)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Try each staff profile by hand (Picker, Inspector, Full staff, Admin with Admin staff mode off and on, Owner) on a desktop and a phone.
- Decide the open items in docs/proposed-changes.md (Slice 2A section, dated 2026-11-28).
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation f14adfc, fixes none, merge c3ff711
- Logs: `docs/evidence/integration/logs/S2A-branch/`, `docs/evidence/integration/logs/S2A-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S2A-branch/`, `~/orderflow-integration-work/e2e-artifacts/S2A-main/`
- Test ids: 2A-A01, 2A-A02, 2A-A03, 2A-A04, 2A-A05, 2A-A06, 2A-A07, 2A-A08, 2A-A09, 2A-A10, 2A-A11, 2A-A12, 2A-A13, 2A-S01, 2A-S02, 2A-S03, 2A-S04, 2A-S05, 2A-S06, 2A-E01

## Slice report

```text
Slice: S2A Staff workspace, step-level checklist, notes, timeline and Admin staff mode
Branch: slice/2A-staff-workspace (tip c970796, frozen: yes)
Implementation commit: f14adfc
Fix commits: none
Merge commit: c3ff711   Tag: integrated-S2A
Migration applied (orderflow_e2e and disposable test databases only): 0007_checklist_notes
Files applied: 39 (new=13, replace-unchanged=24, replace-with-local-change=2)
Local fixes re-applied: none
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 161 passed (161); SQL exit=0, 53 passed (53); browser e2e[checklist] exit=0 1 passed (19.4s)  traces=1
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 161 passed (161); SQL exit=0, 53 passed (53); browser e2e[ALL] exit=0 1 skipped 24 passed (39.5s)  traces=25
Gates (agent checks): G1 items present; G2 see tables; G3 REVIEW items; G4 main re-run above. Human decision: PENDING.
Failures and fixes: none in the slice
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 3 (section N).
Current main: c3ff711 (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
