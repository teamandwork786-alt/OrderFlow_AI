# S2C: Offline mode with cache, queue, sync and Owner dispatch override

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T08:16:42+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S2C: Offline mode with cache, queue, sync and Owner dispatch override |
| Linked requirements | FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) |
| PRD references | PRD FR-07, architecture 10.8; PRD section 12 scenarios 20 to 24, 34, 42, 43 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Taha) |
| Branch | `slice/2C-offline` |
| Main commit before | `299f865` |
| Evidence skeleton commit | n/a |
| Implementation commit | `e6e7580` |
| Fix commits | `955e2f5`, `395d61d` |
| Branch evidence commit | `4b69138` |
| Merge commit | `b74fabb` |
| Tag | `integrated-S2C` (annotated) on `65f9b63` - tagged by mistake on 65f9b63, the evidence commit right after the merge (its only parent is the merge b74fabb; it differs from the merge only in docs/evidence and docs/proposed-changes.md, no code and no plan.md change). Cause: finish-main.sh tagged HEAD after an extra evidence commit. Tags are never moved or deleted, so it stays; found and recorded 2026-11-29T08:17+05:00. |
| Migration | `0009_offline` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 2C | staff keep working without internet; Owner/Admin dispatch offline only when the Owner allows it. | PRESENT |
| Person and outcome | plan.md section 3 | Staff keep working without internet; Owner/Admin dispatch offline only under the Owner override | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 20, 21, 22, 23, 24, 34, 42, 43. | PRESENT |
| Context document | `docs/slices/SLICE_2C_CONTEXT.md` (delivered) | Staff keep working on a phone or tablet when the internet drops. Cached orders stay readable, checklist actions wait on the device and are replayed in order when the connection returns. Dispatch is never available to staff offline. Owner and Admin may queue a dispatch offline only while the Owner has switched the override on, and the server decides again at sync time. | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL (override)
- Slice context: Mode: HITL (override). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S2C, `slice-manifest.txt` (59 lines for S2C), `S2C/docs/slices/SLICE_2C_CONTEXT.md`, `S2C/apps/api/prisma/migrations/0009_offline/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference; apps/web/src/model/{offline-cache,offline-queue,offline-sync,connectivity,kv-store}.ts, apps/web/src/controller/{offline,auth}.ts, apps/web/vite.config.ts, apps/api/tests/support/runtime.ts (Issue B review)
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T02:32:25+05:00 | Started from main 299f865 (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D integrated-S1E integrated-S1F integrated-S2A integrated-S2B  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base 299f865 |
| 2026-11-29T02:32:25+05:00 | Created branch slice/2C-offline from main 299f865 | Prompt 04 step 2 | git switch -c slice/2C-offline | created |
| 2026-11-29T02:32:26+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S2C; migration statements listed | 59 files; new=19; replace-unchanged=37; replace-with-local-change=3; local-change files: apps/web/src/view/dispatch-section.tsx docs/evidence/test-evidence.md docs/evidence/workflow-log.md  |
| 2026-11-29T02:32:27+05:00 | Applied S2C and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 59; manifest lines: 59; EXTRA (not in manifest): none; git diff --check: clean; package files: apps/web/package.json package-lock.json  |
| 2026-11-29T02:32:40+05:00 | npm ci (lockfile changed) | Prompt 04 step 4 | npm ci | exit 0; added 674 packages, and audited 680 packages in 13s |
| 2026-11-29T02:32:51+05:00 | Implementation commit e6e7580 with the guide's exact message | Prompt 04 step 9 | git add -A (59 staged, all in the S2C manifest); git commit -F <message from DELIVERY_GUIDE.md> | e6e7580: feat(2C): offline mode with cache, queue, sync and Owner dispatch override |
| 2026-11-29T02:32:51+05:00 | Re-applied local fix 8bf6b73 to the S2C copy of dispatch-section.tsx | Prompt 01 step 3: re-apply a local fix when a later slice replaces the file | preview flagged LOCAL-CHANGE; committed delivered code first; sed one-character change; separate fix commit | 955e2f5 |
| 2026-11-29T02:35:40+05:00 | Branch verification attempt 1: unit 9 failed, 200 passed (209) | Gate 2 | verify-all.sh S2C-branch offline | lint/typecheck/format/build exit 0; unit 9 failed (1A-12, 1E-A12, 2A-A07, 2A-A10, 2C-A01 to A05); SQL 65/65; browser offline 1/1 |
| 2026-11-29T02:39:23+05:00 | Root cause of the 9 failures | Prompt 01 step 7 | read error output and offline.integration.test.ts (anyUser, 2C-A05) and tests/support/runtime.ts (createSessionForRole picks the first user by oidc_subject) | two test-isolation defects in the delivered S2C test file; application behaviour correct |
| 2026-11-29T02:39:23+05:00 | Fix commit 395d61d (test file only) | Make the tests independent of data from other files | anyUser creates a customer when none exists; 2C-A05 ensures a bare cap_dispatch account exists before inserting the combined user; prettier and eslint; offline file alone 16/16; two full unit runs 209/209 | 395d61d |
| 2026-11-29T02:40:30+05:00 | Issue B review of the custom offline store | Prompt 04 section 8 Issue B | read offline-cache.ts, offline-queue.ts, kv-store.ts, controller/offline.ts and auth.ts, vite.config.ts; compared with PRD FR-07 and architecture 10.8; unit tests 2C-W01 to W05 | FR-07 device rules met; package deviation and folder deviation recorded in proposed-changes.md for decision |
| 2026-11-29T02:43:20+05:00 | Branch verification repeated after the fix | Prompt 01 step 7 | verify-all.sh S2C-branch offline | all exit 0; unit 209/209; SQL 65/65; orderflow_e2e at 0009; browser offline 1/1 |
| 2026-11-29T02:44:01+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S2C 299f865 | 14 PASS, 0 FAIL/REVIEW |
| 2026-11-29T02:44:01+05:00 | Branch evidence commit 4b69138 | Prompt 01 step 8 | gen-record.mjs S2C branch; logs copied; carried sections re-appended | 4b69138 |
| 2026-11-29T02:44:01+05:00 | Merged into main: b74fabb | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/2C-offline -m 'merge: Slice 2C offline mode with cache, queue, sync and Owner dispatch override into main' | merge b74fabb, parents 299f865 4b69138, no conflicts, tree identical to branch tip 4b69138 |
| 2026-11-29T03:06:30+05:00 | Main whole-suite attempts 1 and 2 failed; diagnosis; attempt 3 passed | Gate 4 | verify-all.sh S2C-main ALL (default workers), then E2E_EXTRA=--workers=1 twice, plus the offline spec alone twice | attempt 1: 2 timeouts (load); attempt 2: 1 intermittent offline failure; solo x2 pass; attempt 3: 26 passed, 1 skipped |
| 2026-11-29T03:07:48+05:00 | Annotated tag integrated-S2C on merge 65f9b63 | Prompt 04 step 10 | git tag -a integrated-S2C 65f9b63 | tag -> 65f9b63 |
| 2026-11-29T03:07:48+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S2C 299f865 | 14 PASS, 0 FAIL/REVIEW |
| 2026-11-29T08:16:42+05:00 | Recorded later: integrated-S2C points at 65f9b63, not at the merge b74fabb | Final Git verification found the wrong target | git for-each-ref refs/tags; git log -1 b74fabb 65f9b63; git diff --stat b74fabb 65f9b63 | 65f9b63 = evidence commit after the merge (only parent b74fabb; docs only); tag not moved (rule); records corrected; finish-main.sh now tags the latest merge commit |

## F. Apply details

```text
2026-11-29T02:32:25+05:00 slice-tools.sh preview S2C (before apply, HEAD 299f865)
LOCAL-CHANGE apps/web/src/view/dispatch-section.tsx (HEAD differs from last delivered copy S2B/apps/web/src/view/dispatch-section.tsx)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S2B/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S2B/docs/evidence/workflow-log.md)
preview S2C: 59 files; new=19; replace-unchanged=37; replace-with-local-change=3
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/http/routes/admin.ts apps/api/src/http/routes/auth.ts apps/api/src/http/routes/orders.ts apps/api/src/http/routes/settings.ts apps/api/src/modules/audit/index.ts apps/api/src/modules/dispatch/index.ts apps/api/src/modules/orders/staff.ts apps/api/src/modules/settings/index.ts apps/web/package.json apps/web/src/controller/admin.ts apps/web/src/controller/auth.ts apps/web/src/controller/checklist.ts apps/web/src/controller/dispatch.ts apps/web/src/main.tsx apps/web/src/model/admin-api.ts apps/web/src/model/api-client.ts apps/web/src/model/orders-api.ts apps/web/src/view/admin-pages.tsx apps/web/src/view/admin-settings.tsx apps/web/src/view/admin-sign-in-page.tsx apps/web/src/view/dispatch-section.tsx apps/web/src/view/manual-order-form.tsx apps/web/src/view/notes-section.tsx apps/web/src/view/order-queue.tsx apps/web/src/view/page-frame.tsx apps/web/src/view/payment-section.tsx apps/web/src/view/sign-in-page.tsx apps/web/src/view/styles.css apps/web/vite.config.ts docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md package-lock.json packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md 
migration 0009_offline statements:
5:ALTER TABLE dispatches
12:INSERT INTO system_settings (key, value)
18:CREATE TABLE offline_conflict_reviews (
24:CREATE TRIGGER offline_conflict_reviews_append_only
27:CREATE TRIGGER offline_conflict_reviews_no_truncate
32:CREATE INDEX audit_events_offline_rejected_idx
2026-11-29T02:32:26+05:00 apply-slice.sh S2C .
applied S2C to .
2026-11-29T02:32:26+05:00 slice-tools.sh postapply S2C
postapply S2C: delivered files identical in working tree: yes
changed paths: 59; manifest lines: 59; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: clean
 40 files changed, 8913 insertions(+), 3419 deletions(-)
package files changed: apps/web/package.json package-lock.json 
2026-11-29T02:32:27+05:00 npm ci exit=0: added 674 packages, and audited 680 packages in 13s
```

Files in the delivery folder:

`README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0009_offline/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/http/routes/admin.ts`, `apps/api/src/http/routes/auth.ts`, `apps/api/src/http/routes/orders.ts`, `apps/api/src/http/routes/settings.ts`, `apps/api/src/modules/audit/index.ts`, `apps/api/src/modules/dispatch/index.ts`, `apps/api/src/modules/offline-sync/index.ts`, `apps/api/src/modules/orders/staff.ts`, `apps/api/src/modules/settings/index.ts`, `apps/api/tests/offline.integration.test.ts`, `apps/api/tests/sql/offline.test.ts`, `apps/web/package.json`, `apps/web/src/controller/admin.ts`, `apps/web/src/controller/auth.ts`, `apps/web/src/controller/checklist.ts`, `apps/web/src/controller/dispatch.ts`, `apps/web/src/controller/offline.ts`, `apps/web/src/main.tsx`, `apps/web/src/model/admin-api.ts`, `apps/web/src/model/api-client.ts`, `apps/web/src/model/config.ts`, `apps/web/src/model/connectivity.ts`, `apps/web/src/model/kv-store.ts`, `apps/web/src/model/network.ts`, `apps/web/src/model/offline-cache.ts`, `apps/web/src/model/offline-queue.ts`, `apps/web/src/model/offline-sync.ts`, `apps/web/src/model/orders-api.ts`, `apps/web/src/view/admin-offline-conflicts.tsx`, `apps/web/src/view/admin-pages.tsx`, `apps/web/src/view/admin-settings.tsx`, `apps/web/src/view/admin-sign-in-page.tsx`, `apps/web/src/view/dispatch-section.tsx`, `apps/web/src/view/manual-order-form.tsx`, `apps/web/src/view/notes-section.tsx`, `apps/web/src/view/offline-note.tsx`, `apps/web/src/view/offline-status.tsx`, `apps/web/src/view/order-queue.tsx`, `apps/web/src/view/page-frame.tsx`, `apps/web/src/view/payment-section.tsx`, `apps/web/src/view/sign-in-page.tsx`, `apps/web/src/view/sign-out-notice.tsx`, `apps/web/src/view/styles.css`, `apps/web/tests/e2e/offline.spec.ts`, `apps/web/tests/unit/offline.test.ts`, `apps/web/vite.config.ts`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_2C_CONTEXT.md`, `package-lock.json`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 2C implemented by the AI agent and awaiting review: `0009_offline`, offline sync, Owner override, device cache and queue, dispatch lock, Offline sync issues page; open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    (none)
```

- No .env.example change in this slice.

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S2C (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S2C (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S2C (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S2C (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  18 passed (18) / Tests  209 passed (209) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  9 passed (9) / Tests  65 passed (65) | Pass |
| S2C (branch) | Browser E2E | npm run test:e2e -- offline against the isolated stack | every test passes | 1 passed (56.4s)  traces=1 | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A01 | Integration | api/tests/offline.integration.test.ts: 2C-A01 queued checklist actions replay in order and a repeat of the same request id is ALREADY_APPLIED (scenario 20) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A02 | Negative | api/tests/offline.integration.test.ts: 2C-A02 each item has its own transaction: a rejected item does not block the items after it | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A03 | Negative | api/tests/offline.integration.test.ts: 2C-A03 a queued item from before a checklist reset is REJECTED: CHECKLIST_RESET and nothing changes | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A04 | Security/Permission | api/tests/offline.integration.test.ts: 2C-A04 step permissions still apply at sync, including Admin after staff mode is switched off (scenarios 20, 34) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A05 | Security/Permission | api/tests/offline.integration.test.ts: 2C-A05 staff, including a staff user with cap_dispatch, cannot dispatch from the queue even with the override on; a forged item is rejected (scenario 43) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A06 | Negative | api/tests/offline.integration.test.ts: 2C-A06 with the override off the Owner's queued dispatch is rejected too (scenario 21) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A07 | Integration | api/tests/offline.integration.test.ts: 2C-A07 with the override on, Owner and Admin dispatches are applied at sync time and flagged offline (scenario 23) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A08 | Negative | api/tests/offline.integration.test.ts: 2C-A08 a queued dispatch is validated by state, not by version: dispatched elsewhere, incomplete, cancelled or reset are rejected | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A09 | Negative | api/tests/offline.integration.test.ts: 2C-A09 every rejection is audited with type, order and code and no personal data (scenario 24) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A10 | Negative | api/tests/offline.integration.test.ts: 2C-A10 an ALREADY_APPLIED replay writes no new audit and a changed payload under the same request id is rejected | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A11 | Security/Permission | api/tests/offline.integration.test.ts: 2C-A11 the request is validated and guarded: 401, 403, CSRF, empty, oversized, unknown type, extra fields | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A12 | Integration | api/tests/offline.integration.test.ts: 2C-A12 only the Owner can change the override, online, with a reason; each change is audited (scenario 22) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A13 | Negative | api/tests/offline.integration.test.ts: 2C-A13 the flag reaches Owner and Admin through /me and /settings; staff never see it as true | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A14 | Negative | api/tests/offline.integration.test.ts: 2C-A14 a rejected item puts the order in the OFFLINE_CONFLICT group for Owner and Admin only (scenario 24) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A15 | Negative | api/tests/offline.integration.test.ts: 2C-A15 Owner and Admin list the rejected items and mark one reviewed once; the audit trail records who (scenario 24) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A16 | Negative | api/tests/offline.integration.test.ts: 2C-A16 reviewing clears the order from the group, and the order timeline shows the rejection to Owner and Admin only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S01 | SQL contract | api/tests/sql/offline.test.ts: 2C-S01 dispatches: online by default; a device time is allowed only on an offline dispatch | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S02 | SQL contract | api/tests/sql/offline.test.ts: 2C-S02 the offline dispatch override is seeded off; the app role can change its value but not add or remove settings | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S03 | SQL contract | api/tests/sql/offline.test.ts: 2C-S03 conflict reviews: one per audit event, insert-only, immutable even for the owner role, hidden from the read-only role | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S04 | SQL contract | api/tests/sql/offline.test.ts: 2C-S04 the migration is recorded | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-E01 | Browser E2E | web/tests/e2e/offline.spec.ts:194:1: 2C-E01 to E10 offline cache, queue, dispatch lock, override, sync and review | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-07, FR-05, RBAC (first attempt) | Integration | npm test on a fresh disposable database with the delivered offline test file | all tests pass | 9 failed, 200 passed (209) | Fail |
| FR-07 (after fix 395d61d) | Regression | offline.integration.test.ts alone, then the full unit suite twice, each on a fresh database | all tests pass | 16 passed (16); 209 passed (209) twice | Pass |
| FR-07 Issue B (custom offline store) | Security/Permission | agent code review of what the device stores (sanitizeOrder, CachedUser, staff DTO, wipe on sign-out, service worker config) | no phone or email; address only with order.address.read; 200 orders; 12 hours; cleared on sign-out; app shell only | as expected; unit tests 2C-W01 to W05 passed | Pass (decision on the packages and the folder PENDING) |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0009)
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

- Gate 3 automated pattern checks cannot see file locations. The agent's manual review found the offline IndexedDB code in apps/web/src/model/ instead of apps/web/src/offline/ (AGENTS 5 rule 6; architecture lines 82 and 120). Recorded in docs/proposed-changes.md for a human decision; not moved.

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S2C-branch head=395d61d branch=slice/2C-offline start=2026-11-29T02:40:43+05:00
lint exit=0 start=2026-11-29T02:40:43+05:00 end=2026-11-29T02:40:47+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:40:47+05:00 end=2026-11-29T02:41:05+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:41:05+05:00 end=2026-11-29T02:41:10+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:41:10+05:00 end=2026-11-29T02:41:29+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T02:41:29+05:00 end=2026-11-29T02:42:12+05:00 Test Files  18 passed (18) | Tests  209 passed (209) | dropped orderflow_t_20261129024129_2612832 
test:sql exit=0 start=2026-11-29T02:42:12+05:00 end=2026-11-29T02:42:36+05:00 Test Files  9 passed (9) | Tests  65 passed (65) | dropped orderflow_t_20261129024212_2614680 
e2e-migrate-seed exit=0 orderflow_e2e: 9 applied, last 0009_offline; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[offline] exit=0 start=2026-11-29T02:42:42+05:00 end=2026-11-29T02:43:39+05:00 1 passed (56.4s)  traces=1
end=2026-11-29T02:43:42+05:00 tree=0 changed paths
```

Main run summary (after the merge):

```text
label=S2C-main head=b74fabb branch=main start=2026-11-29T03:01:58+05:00
lint exit=0 start=2026-11-29T03:01:58+05:00 end=2026-11-29T03:02:03+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T03:02:03+05:00 end=2026-11-29T03:02:21+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T03:02:21+05:00 end=2026-11-29T03:02:27+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T03:02:27+05:00 end=2026-11-29T03:02:46+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T03:02:46+05:00 end=2026-11-29T03:03:30+05:00 Test Files  18 passed (18) | Tests  209 passed (209) | dropped orderflow_t_20261129030246_2660720 
test:sql exit=0 start=2026-11-29T03:03:30+05:00 end=2026-11-29T03:03:53+05:00 Test Files  9 passed (9) | Tests  65 passed (65) | dropped orderflow_t_20261129030330_2662660 
e2e-migrate-seed exit=0 orderflow_e2e: 9 applied, last 0009_offline; 2 guard passes
servers: oidc api web ready=1 after 3s
e2e[ALL](--workers=1) exit=0 start=2026-11-29T03:03:59+05:00 end=2026-11-29T03:07:06+05:00 1 skipped 26 passed (3.1m)  traces=27
end=2026-11-29T03:07:08+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S2C (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S2C (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S2C (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S2C (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  18 passed (18) / Tests  209 passed (209) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  9 passed (9) / Tests  65 passed (65) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | e2e[ALL](--workers=1) exit=0 start=2026-11-29T03:03:59+05:00 end=2026-11-29T03:07:06+05:00 1 skipped 26 passed (3.1m)  traces=27 | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A01 | Integration | api/tests/offline.integration.test.ts: 2C-A01 queued checklist actions replay in order and a repeat of the same request id is ALREADY_APPLIED (scenario 20) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A02 | Negative | api/tests/offline.integration.test.ts: 2C-A02 each item has its own transaction: a rejected item does not block the items after it | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A03 | Negative | api/tests/offline.integration.test.ts: 2C-A03 a queued item from before a checklist reset is REJECTED: CHECKLIST_RESET and nothing changes | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A04 | Security/Permission | api/tests/offline.integration.test.ts: 2C-A04 step permissions still apply at sync, including Admin after staff mode is switched off (scenarios 20, 34) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A05 | Security/Permission | api/tests/offline.integration.test.ts: 2C-A05 staff, including a staff user with cap_dispatch, cannot dispatch from the queue even with the override on; a forged item is rejected (scenario 43) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A06 | Negative | api/tests/offline.integration.test.ts: 2C-A06 with the override off the Owner's queued dispatch is rejected too (scenario 21) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A07 | Integration | api/tests/offline.integration.test.ts: 2C-A07 with the override on, Owner and Admin dispatches are applied at sync time and flagged offline (scenario 23) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A08 | Negative | api/tests/offline.integration.test.ts: 2C-A08 a queued dispatch is validated by state, not by version: dispatched elsewhere, incomplete, cancelled or reset are rejected | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A09 | Negative | api/tests/offline.integration.test.ts: 2C-A09 every rejection is audited with type, order and code and no personal data (scenario 24) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A10 | Negative | api/tests/offline.integration.test.ts: 2C-A10 an ALREADY_APPLIED replay writes no new audit and a changed payload under the same request id is rejected | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A11 | Security/Permission | api/tests/offline.integration.test.ts: 2C-A11 the request is validated and guarded: 401, 403, CSRF, empty, oversized, unknown type, extra fields | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A12 | Integration | api/tests/offline.integration.test.ts: 2C-A12 only the Owner can change the override, online, with a reason; each change is audited (scenario 22) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A13 | Negative | api/tests/offline.integration.test.ts: 2C-A13 the flag reaches Owner and Admin through /me and /settings; staff never see it as true | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A14 | Negative | api/tests/offline.integration.test.ts: 2C-A14 a rejected item puts the order in the OFFLINE_CONFLICT group for Owner and Admin only (scenario 24) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A15 | Negative | api/tests/offline.integration.test.ts: 2C-A15 Owner and Admin list the rejected items and mark one reviewed once; the audit trail records who (scenario 24) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-A16 | Negative | api/tests/offline.integration.test.ts: 2C-A16 reviewing clears the order from the group, and the order timeline shows the rejection to Owner and Admin only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S01 | SQL contract | api/tests/sql/offline.test.ts: 2C-S01 dispatches: online by default; a device time is allowed only on an offline dispatch | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S02 | SQL contract | api/tests/sql/offline.test.ts: 2C-S02 the offline dispatch override is seeded off; the app role can change its value but not add or remove settings | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S03 | SQL contract | api/tests/sql/offline.test.ts: 2C-S03 conflict reviews: one per audit event, insert-only, immutable even for the owner role, hidden from the read-only role | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-S04 | SQL contract | api/tests/sql/offline.test.ts: 2C-S04 the migration is recorded | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-07 (offline cache, queue, sync, proactive dispatch lock, Owner-only override) 2C-E01 | Browser E2E | web/tests/e2e/offline.spec.ts:194:1: 2C-E01 to E10 offline cache, queue, dispatch lock, override, sync and review | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| All slices (main, attempt 1) | Regression | whole browser suite, Playwright default workers (6) | every test passes | 2 failed (1E-E01..E06, 1F-E01..E06: 30 s test timeout), 1 skipped, 24 passed | Fail |
| All slices (main, attempt 2) | Regression | whole browser suite, --workers=1 | every test passes | 1 failed (2C-E03: queue row not found offline, search reset), 1 skipped, 25 passed | Fail |
| FR-07 offline spec alone (main) | Browser E2E | npm run test:e2e -- offline, --workers=1, run twice | passes | 1 passed (59.9 s); 1 passed (1.0 min) | Pass |
| All slices (main, attempt 3) | Regression | whole browser suite, --workers=1 (counts in the row above) | every test passes | 1 skipped, 26 passed | Pass |

## J. Failures, iterations and corrections

### J.1 9 unit tests failed on a fresh test database (two test-isolation defects in the delivered offline test file)

- Symptom: npm test attempt 1: 9 failed, 200 passed (209): 2C-A01 to 2C-A05 'Error: no user'; 1A-12, 1E-A12, 2A-A07, 2A-A10 and 2C-A05 'expected 200 to be 403' for capability-only sessions.
- Evidence: logs/S2C-branch-attempt1/test.txt
- Root cause: (1) anyUser() in offline.integration.test.ts selected any existing user; migrations create no users, so on a fresh database it threw when this file ran first. (2) 2C-A05 inserts a user holding staff_full and cap_dispatch; tests/support/runtime.ts createSessionForRole('cap_dispatch') returns the first cap_dispatch user by oidc_subject and only creates a bare one when none exists, so the combined user was taken as the capability-only account by this and later files. On the shared orderflow_test a bare 'slice-1a-test-cap_dispatch-...' account already existed and sorts first, which hid both defects. The API behaved correctly (a staff user may read the queue).
- Why this fix: Test file only, no assertion changed: anyUser() creates a customer when the users table is empty; 2C-A05 calls createUserForRole('cap_dispatch') before inserting the combined user so a bare account exists and sorts first.
- Alternatives rejected: (1) Change createSessionForRole to choose users holding only that role: rejected, it changes a shared helper used by every slice. (2) Seed users into each disposable database: rejected, hides the dependency. (3) Use the shared orderflow_test: not allowed (user decision 6). (4) Weaken the 403 assertions: rejected.
- How verified: Offline file alone on a fresh database 16 passed (16); two full unit runs 209 passed (209) each; whole branch verification again (section G).
- Commit: 395d61d

### J.2 Whole browser suite on main after the merge: 2 timeouts with 6 workers, then 1 intermittent offline failure

- Symptom: Attempt 1 (default 6 workers): 1E-E01..E06 and 1F-E01..E06 'Test timeout of 30000ms exceeded' (31.6 s and 31.4 s; 7.6 s and 10.2 s before S2C). Attempt 2 (--workers=1): 2C-E03 'locator.click: Timeout 20000ms exceeded' waiting for the queue row while offline.
- Evidence: logs/S2C-main-attempt1/, logs/S2C-main-attempt2/; isolated API log: 673 requests per whole run at S2B, 3322 at S2C; Playwright trace of 2C-E03: fill and Search succeeded, page snapshot shows an empty search box and the unfiltered list of 35 cached orders.
- Root cause: Attempt 1: load. S2C refreshCache() fetches every visible order detail on each staff sign-in; six spec files sign in at once against the dev servers and the persistent orderflow_e2e (37 staff-visible orders and growing), so slow steps pushed two tests over the 30 s test timeout; no 429 or 5xx in the API log. Attempt 2: intermittent; the search state (URL ?q=) was replaced by a later navigation to /orders while offline; not reproduced in two solo runs or the next whole run; exact cause not isolated.
- Why this fix: No code change. The whole suite is run with --workers=1 from here on (an execution option of the project script; no test or assertion changed); both findings recorded in docs/proposed-changes.md for a human decision.
- Alternatives rejected: (1) Raise the Playwright test timeout: rejected, it hides slowness. (2) Recreate orderflow_e2e to reduce orders: not allowed without the user (prompt 04). (3) Change the prefetch or the queue code without a confirmed defect: rejected, behaviour change without evidence.
- How verified: Offline spec alone twice: passed. Whole suite with --workers=1: 26 passed, 1 skipped (attempt 3).
- Commit: none (no code change)

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/2C-offline -m "merge: Slice 2C offline mode with cache, queue, sync and Owner dispatch override into main"`
- Merge commit: `b74fabb` (2026-11-29T02:44:01+05:00), parents `299f865 4b69138`
- Conflicts: none
- Tag: `integrated-S2C` (annotated) on `65f9b63` - NOT the merge commit: tagged by mistake on 65f9b63, the evidence commit right after the merge (its only parent is the merge b74fabb; it differs from the merge only in docs/evidence and docs/proposed-changes.md, no code and no plan.md change). Cause: finish-main.sh tagged HEAD after an extra evidence commit. Tags are never moved or deleted, so it stays; found and recorded 2026-11-29T08:17+05:00.
- Branch frozen: tip `4b69138`; recorded tip at merge `4b69138`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `7c7886953b575654ceb39c00a125d11bb7f2e734`; retrieve with `git show integrated-S2C:plan.md`; snapshot `docs/plan-history/plan-after-S2C.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 2C gaps found while implementing offline mode
    | Packages not used | `plan.md` lists `@tanstack/react-query-persist-client` and `@tanstack/query-async-storage-persister` for 2C. They were installed and removed again: the offline cache stores order records in its own IndexedDB database with the PRD rules (200 orders, no phone or email, 12 hours),
    | Alert wording and the ASCII rule | The PRD alert contains an em dash. The UI text keeps it (written as a Unicode escape in the source), while agent-written Markdown describes it in words. Decision needed: confirm the exact UI text. |
    | Admin navigation | Admin & Health gained an "Offline sync issues" tab (and Products, Settings and Email outbox tabs are kept). The plan names the page but not its place. Decision needed: confirm. |
    | Override flag visibility | The override flag is returned by `/me` and `/settings` only to Owner and Admin; staff always receive false. Decision needed: confirm that Admin may see the flag but not change it. |
    | Cache scope | The cache holds the 200 most recently created orders the user may see (pending first, then dispatched), refreshed at start, on reconnect and every 5 minutes. The PRD gives the number but not the selection rule. Decision needed: confirm. |
    | Stale queued checklist items | A queued step whose `expected_version` is stale is skipped as "already done" (and reported to the user), not failed. A queued item from before a checklist reset is rejected as `CHECKLIST_RESET`. Both are written to the audit log as `OFFLINE_ACTION_REJECTED` and shown
    | Review marker table | The audit log is immutable, so "reviewed" is recorded in the new insert-only table `offline_conflict_reviews` with an `OFFLINE_CONFLICT_REVIEWED` audit event. Decision needed: confirm. |
    | Order creation limit and tests | The order creation limit (10 an hour per user) slows repeated browser test runs. Tests work around it; the limit itself is unchanged. Decision needed: none, noted for the human running the tests repeatedly (restart the API to reset it). |
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Try offline mode on a real phone or tablet in airplane mode: read an order, tick checklist steps, reconnect and confirm they are applied in order.
- Read the dispatch alert and the override banner against the PRD wording.
- Decide the open items in docs/proposed-changes.md (Slice 2C section, dated 2026-11-28), including the two unused persistence packages.
- Docker only: the migration 0009_offline and the service worker (build served over HTTPS) were not verified in containers.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation e6e7580, fixes 955e2f5 395d61d, merge b74fabb
- Logs: `docs/evidence/integration/logs/S2C-branch/`, `docs/evidence/integration/logs/S2C-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S2C-branch/`, `~/orderflow-integration-work/e2e-artifacts/S2C-main/`
- Test ids: 2C-A01, 2C-A02, 2C-A03, 2C-A04, 2C-A05, 2C-A06, 2C-A07, 2C-A08, 2C-A09, 2C-A10, 2C-A11, 2C-A12, 2C-A13, 2C-A14, 2C-A15, 2C-A16, 2C-S01, 2C-S02, 2C-S03, 2C-S04, 2C-E01

## Slice report

```text
Slice: S2C Offline mode with cache, queue, sync and Owner dispatch override
Branch: slice/2C-offline (tip 4b69138, frozen: yes)
Implementation commit: e6e7580
Fix commits: 955e2f5 395d61d
Merge commit: b74fabb   Tag: integrated-S2C
Migration applied (orderflow_e2e and disposable test databases only): 0009_offline
Files applied: 59 (new=19, replace-unchanged=37, replace-with-local-change=3)
Local fixes re-applied: 8bf6b73 (dispatch title '#') re-applied as 955e2f5 on the S2C copy of dispatch-section.tsx
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 209 passed (209); SQL exit=0, 65 passed (65); browser e2e[offline] exit=0 1 passed (56.4s)  traces=1
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 209 passed (209); SQL exit=0, 65 passed (65); browser e2e[ALL](--workers=1) exit=0 1 skipped 26 passed (3.1m)  traces=27
Gates (agent checks): G1 items present; G2 see tables; G3 all PASS; G4 main re-run above. Human decision: PENDING.
Failures and fixes: 9 unit tests failed on a fresh test database (two test-isolation defects in the delivered offline test file); Whole browser suite on main after the merge: 2 timeouts with 6 workers, then 1 intermittent offline failure
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 5 (section N).
Current main: b74fabb (merge), then 65f9b63 and 139dc54 (evidence); working tree clean: yes (before the evidence commit)
```
