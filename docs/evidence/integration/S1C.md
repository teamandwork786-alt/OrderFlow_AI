# S1C: Confirmation email outbox and status link

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T02:05:54+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S1C: Confirmation email outbox and status link |
| Linked requirements | FR-01 (confirmation email, status link) |
| PRD references | PRD FR-01 email rules; PRD section 12 scenarios 29, 36 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Ibrahim) |
| Branch | `slice/1C-email-status-link` |
| Main commit before | `501c959` |
| Evidence skeleton commit | `1752626` |
| Implementation commit | `30e6889` |
| Fix commits | none |
| Branch evidence commit | `bb1949d` |
| Merge commit | `539a918` |
| Tag | `integrated-S1C` (annotated) |
| Migration | `0003_email_outbox` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 1C | after ordering, the customer gets the confirmation in the mock outbox and can open the tracking link; Admin/Owner read the outbox. | PRESENT |
| Person and outcome | plan.md section 3 | Customer gets the confirmation in the mock outbox and opens the tracking link; Admin/Owner read the outbox | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-01 (confirmation email, status link) | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 29, 36. | PRESENT |
| Context document | `docs/slices/SLICE_1C_CONTEXT.md` (delivered) | After ordering, the customer gets a confirmation in the mock outbox and can open a status-only tracking link. Owner and Admin read the outbox in Admin & Health. | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL
- Slice context: Mode: HITL. Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S1C, `slice-manifest.txt` (37 lines for S1C), `S1C/docs/slices/SLICE_1C_CONTEXT.md`, `S1C/apps/api/prisma/migrations/0003_email_outbox/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T01:55:14+05:00 | Switched to main and created branch slice/1C-email-status-link from main 501c959 | Prompt 04 step 1-2: each slice branches from the latest integrated main | git status (only the known untracked preflight folder); git switch -c slice/1C-email-status-link | branch created |
| 2026-11-29T01:58:57+05:00 | Evidence skeleton committed (1752626) | Prompt 04 section 10: preflight file and prompts on the S1C branch as a separate evidence commit | git add docs/evidence/integration docs/plan-history; git commit | 1752626, 9 files |
| 2026-11-29T01:59:04+05:00 | Apply preview of S1C | Prompt 01 step 3: never overwrite blindly | slice-tools.sh preview: each delivered file compared with HEAD and with the last delivered or 1B baseline copy; migration 0003 read (CREATE TABLE email_outbox, index, guard function and trigger) | 37 files: 18 new, 19 replace unchanged files, 0 local changes to re-apply; migration additive |
| 2026-11-29T01:59:10+05:00 | Applied S1C | Slice integration | apply-slice.sh S1C . (refuses a dirty tree; cp -R folder contents onto the repo root) | applied |
| 2026-11-29T01:59:10+05:00 | Post-apply manifest check, first attempt reported EXTRA paths | Prompt 01 step 3: extra files are a stop condition | slice-tools.sh postapply; cause: git status --porcelain collapses new directories into one line, so directory paths did not match manifest file paths (tool defect, not a delivery defect) | tool fixed to use git status --porcelain -uall |
| 2026-11-29T01:59:15+05:00 | Post-apply manifest check, second attempt | Same | slice-tools.sh postapply with -uall; git diff --check | 37 changed paths = 37 manifest lines, no extra, all delivered files identical in the tree; diff --check clean; no package or lockfile change (no npm ci needed) |
| 2026-11-29T02:00:23+05:00 | Branch verification (verify-all.sh S1C-branch confirmation-email) | Gate 2 and Gate 3 inputs | lint, typecheck, format:check, build; npm test and test:sql on disposable databases; guarded migrate and seed of orderflow_e2e; isolated servers; npm run test:e2e -- confirmation-email | all exit 0; unit 85/85; SQL 24/24; orderflow_e2e at 0003; browser 2/2 |
| 2026-11-29T02:00:30+05:00 | Schema check on orderflow_e2e | Prompt 04 section 6: verify the resulting schema | information_schema and pg_trigger queries | email_outbox exists; trigger email_outbox_guard_update; orderflow_app has INSERT, SELECT |
| 2026-11-29T02:00:33+05:00 | Implementation commit 30e6889 with the guide's exact message | Prompt 04 step 9 | git add -A (37 staged, all in the S1C manifest); git commit -F <message extracted from DELIVERY_GUIDE.md section 6.1> | 30e6889 |
| 2026-11-29T02:01:31+05:00 | Gate 3 automated checks | Prompt 01 step 6 | slice-tools.sh gate3 S1C 501c959 | 14 of 14 PASS |
| 2026-11-29T02:01:51+05:00 | Re-ran npm test and test:sql with the verbose reporter on commit 30e6889 (same tree as verified) | Per-test ids are needed for the testing evidence table; the default reporter printed only counts | run-isolated-tests.sh with --reporter=verbose, new disposable databases | see logs S1C-branch test.txt and test-sql.txt |
| 2026-11-29T02:04:06+05:00 | Branch evidence commit bb1949d | Prompt 01 step 8 | gen-record.mjs S1C branch; logs copied (tails, redacted); carried sections appended to workflow-log.md and test-evidence.md | bb1949d |
| 2026-11-29T02:04:06+05:00 | Merged into main: 539a918 | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/1C-email-status-link -m 'merge: Slice 1C confirmation email outbox and status link into main' | merge 539a918, no conflicts, tree identical to branch tip bb1949d |
| 2026-11-29T02:05:54+05:00 | Annotated tag integrated-S1C on merge 539a918 | Prompt 04 step 10 | git tag -a integrated-S1C 539a918 | tag -> 539a918 |
| 2026-11-29T02:05:54+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S1C 501c959 | 14 PASS, 0 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T01:59:04+05:00 slice-tools.sh preview S1C (before apply, HEAD 1752626)
preview S1C: 37 files; new=18; replace-unchanged=19; replace-with-local-change=0
replaced files: api-spec/openapi.yaml apps/api/prisma/schema.prisma apps/api/src/app.ts apps/api/src/config.ts apps/api/src/http/routes/storefront.ts apps/api/src/modules/audit/index.ts apps/api/src/modules/orders/index.ts apps/web/src/view/app.tsx apps/web/src/view/page-frame.tsx apps/web/src/view/styles.css docker-compose.yml docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md .env.example packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md
migration 0003_email_outbox statements: CREATE TABLE email_outbox; CREATE INDEX email_outbox_created_at_idx; CREATE FUNCTION email_outbox_guard_update; CREATE TRIGGER email_outbox_guard_update (additive only)
2026-11-29T01:59:10+05:00 apply-slice.sh S1C . -> applied S1C
slice-tools.sh postapply S1C (after the -uall tool fix):
postapply S1C: delivered files identical in working tree: yes
changed paths: 37; manifest lines: 37; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0
git diff --check: clean
 19 files changed, 649 insertions(+), 11 deletions(-)   (tracked files; 18 new files untracked until staged)
package.json / package-lock.json: unchanged (npm ci not needed)
```

Files in the delivery folder:

`.env.example`, `README.md`, `api-spec/openapi.yaml`, `apps/api/prisma/migrations/0003_email_outbox/migration.sql`, `apps/api/prisma/schema.prisma`, `apps/api/src/app.ts`, `apps/api/src/config.ts`, `apps/api/src/http/middleware/tracking-rate-limit.ts`, `apps/api/src/http/routes/admin.ts`, `apps/api/src/http/routes/storefront.ts`, `apps/api/src/integrations/email/email-adapter.ts`, `apps/api/src/integrations/email/index.ts`, `apps/api/src/integrations/email/mock-email-adapter.ts`, `apps/api/src/modules/audit/index.ts`, `apps/api/src/modules/email/index.ts`, `apps/api/src/modules/orders/index.ts`, `apps/api/src/modules/tracking/index.ts`, `apps/api/tests/email-outbox.integration.test.ts`, `apps/api/tests/sql/email-outbox.test.ts`, `apps/web/src/controller/admin.ts`, `apps/web/src/controller/tracking.ts`, `apps/web/src/model/admin-api.ts`, `apps/web/src/view/admin-pages.tsx`, `apps/web/src/view/app.tsx`, `apps/web/src/view/operations-nav.tsx`, `apps/web/src/view/page-frame.tsx`, `apps/web/src/view/styles.css`, `apps/web/src/view/track-page.tsx`, `apps/web/tests/e2e/confirmation-email.spec.ts`, `docker-compose.yml`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/slices/SLICE_1C_CONTEXT.md`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    -**Plan version:** v03.1 | **Date:** 26 November 2026 | **Aligned to:** PRD v4.4, `docs/architecture.md` v4.4, `AGENTS.md` v4.4
    +**Plan version:** v03.3 | **Date:** 28 November 2026 | **Aligned to:** PRD v4.4, `docs/architecture.md` v4.4, `AGENTS.md` v4.4
    -| 27 Nov 2026 | v03.2 | Human-approved Slice 1A scope addendum: email/password mock sign-in, customer-selected account passwords, and fixed Google/Apple demo customer identities through OIDC | Ibrahim / AI agent |
    +| 27 Nov 2026 | v03.2 | Human-approved Slice 1A scope addendum: email/password mock sign-in, customer-selected account passwords, and fixed Google/Apple demo customer identities through OIDC | Ibrahim / AI agent |
    +| 28 Nov 2026 | v03.3 | Slice 1C implemented by the AI agent and awaiting review: `0003_email_outbox`, mock email outbox, status link, Admin & Health shell. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    +# Slice 1C: confirmation email. Only the mock adapter exists in Phase 1; the
    +# tracking link in the email is PUBLIC_BASE_URL/track (defaults to WEB_ORIGIN).
    +# TRACKING_RATE_LIMIT_PER_MINUTE limits the public status link per IP.
    +EMAIL_ADAPTER=mock
    +PUBLIC_BASE_URL=http://localhost:5173
    +TRACKING_RATE_LIMIT_PER_MINUTE=30
```

- Added EMAIL_ADAPTER, PUBLIC_BASE_URL, TRACKING_RATE_LIMIT_PER_MINUTE (all slice 1C). Nothing removed. No database credential or URL line changed.

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S1C (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S1C (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S1C (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S1C (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  9 passed (9) / Tests  85 passed (85) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  3 passed (3) / Tests  24 passed (24) | Pass |
| S1C (branch) | Browser E2E | npm run test:e2e -- confirmation-email against the isolated stack | every test passes | 2 passed (8.3s)  traces=2 | Pass |
| FR-01 (confirmation email, status link) 1C-A01 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A01 stores exactly one confirmation email in the same transaction as the order | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A02 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A02 keeps address, phone and prices out of the email body and subject | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A03 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A03 a replayed request id does not create a second email | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A04 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A04 a refused order leaves no email row behind | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A05 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A05 a delivery failure never fails the order, marks the row FAILED and is audited without PII | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A06 | Security/Permission | api/tests/email-outbox.integration.test.ts: 1C-A06 Owner and Admin read the outbox; every other role and anonymous callers are refused | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A07 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A07 the outbox list pages newest first and rejects bad paging | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A08 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A08 the status link returns status and timestamps only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A09 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A09 a wrong token, a missing token and an unknown number give the same 404 | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A10 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A10 the status link is rate limited per IP | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-A11 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A11 audit rejects unknown keys on the email failure event | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S01 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S01 allows one row per order and refuses a second | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S02 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S02 requires an existing order | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S03 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S03 limits status to STORED or FAILED and requires an error code for FAILED | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S04 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S04 lets the app role update only status and error_code | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S05 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S05 never lets the app role delete or truncate | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S06 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S06 gives the read-only analytics role no access | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-S07 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S07 refuses a FAILED row going back to STORED | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-E01 | Browser E2E | web/tests/e2e/confirmation-email.spec.ts:45:1: 1C-E01 to E04 confirmation email, outbox and status link | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-01 (confirmation email, status link) 1C-E05 | Browser E2E | web/tests/e2e/confirmation-email.spec.ts:133:1: 1C-E05 the status link page and outbox are usable at phone width | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0003)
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
label=S1C-branch head=1752626 branch=slice/1C-email-status-link start=2026-11-29T01:59:21+05:00
lint exit=0 start=2026-11-29T01:59:21+05:00 end=2026-11-29T01:59:23+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T01:59:23+05:00 end=2026-11-29T01:59:33+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T01:59:33+05:00 end=2026-11-29T01:59:35+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T01:59:35+05:00 end=2026-11-29T01:59:46+05:00 last="PASS built in 1.71s"
test exit=0 start=2026-11-29T01:59:46+05:00 end=2026-11-29T01:59:56+05:00 Test Files  9 passed (9) | Tests  85 passed (85) | dropped orderflow_t_20261129015946_2492753 
test:sql exit=0 start=2026-11-29T01:59:56+05:00 end=2026-11-29T02:00:08+05:00 Test Files  3 passed (3) | Tests  24 passed (24) | dropped orderflow_t_20261129015956_2493662 
e2e-migrate-seed exit=0 orderflow_e2e: 3 applied, last 0003_email_outbox; 2 guard passes
servers: oidc api web ready=1 after 2s
e2e[confirmation-email] exit=0 start=2026-11-29T02:00:11+05:00 end=2026-11-29T02:00:20+05:00 2 passed (8.3s)  traces=2
end=2026-11-29T02:00:23+05:00 tree=35 changed paths
```

Main run summary (after the merge):

```text
label=S1C-main head=539a918 branch=main start=2026-11-29T02:04:11+05:00
lint exit=0 start=2026-11-29T02:04:11+05:00 end=2026-11-29T02:04:13+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T02:04:13+05:00 end=2026-11-29T02:04:22+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T02:04:22+05:00 end=2026-11-29T02:04:24+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T02:04:24+05:00 end=2026-11-29T02:04:33+05:00 last="PASS built in 1.65s"
test exit=0 start=2026-11-29T02:04:33+05:00 end=2026-11-29T02:04:43+05:00 Test Files  9 passed (9) | Tests  85 passed (85) | dropped orderflow_t_20261129020433_2504049 
test:sql exit=0 start=2026-11-29T02:04:43+05:00 end=2026-11-29T02:04:54+05:00 Test Files  3 passed (3) | Tests  24 passed (24) | dropped orderflow_t_20261129020443_2504957 
e2e-migrate-seed exit=0 orderflow_e2e: 3 applied, last 0003_email_outbox; 2 guard passes
servers: oidc api web ready=1 after 2s
e2e[ALL] exit=0 start=2026-11-29T02:04:58+05:00 end=2026-11-29T02:05:16+05:00 19 passed (17.9s)  traces=19
end=2026-11-29T02:05:18+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S1C (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S1C (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S1C (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S1C (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  9 passed (9) / Tests  85 passed (85) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  3 passed (3) / Tests  24 passed (24) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | 19 passed (17.9s)  traces=19 | Pass |
| FR-01 (confirmation email, status link) 1C-A01 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A01 stores exactly one confirmation email in the same transaction as the order | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A02 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A02 keeps address, phone and prices out of the email body and subject | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A03 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A03 a replayed request id does not create a second email | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A04 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A04 a refused order leaves no email row behind | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A05 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A05 a delivery failure never fails the order, marks the row FAILED and is audited without PII | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A06 | Security/Permission | api/tests/email-outbox.integration.test.ts: 1C-A06 Owner and Admin read the outbox; every other role and anonymous callers are refused | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A07 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A07 the outbox list pages newest first and rejects bad paging | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A08 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A08 the status link returns status and timestamps only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A09 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A09 a wrong token, a missing token and an unknown number give the same 404 | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A10 | Integration | api/tests/email-outbox.integration.test.ts: 1C-A10 the status link is rate limited per IP | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-A11 | Negative | api/tests/email-outbox.integration.test.ts: 1C-A11 audit rejects unknown keys on the email failure event | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S01 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S01 allows one row per order and refuses a second | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S02 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S02 requires an existing order | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S03 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S03 limits status to STORED or FAILED and requires an error code for FAILED | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S04 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S04 lets the app role update only status and error_code | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S05 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S05 never lets the app role delete or truncate | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S06 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S06 gives the read-only analytics role no access | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-S07 | SQL contract | api/tests/sql/email-outbox.test.ts: 1C-S07 refuses a FAILED row going back to STORED | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-E01 | Browser E2E | web/tests/e2e/confirmation-email.spec.ts:45:1: 1C-E01 to E04 confirmation email, outbox and status link | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-01 (confirmation email, status link) 1C-E05 | Browser E2E | web/tests/e2e/confirmation-email.spec.ts:133:1: 1C-E05 the status link page and outbox are usable at phone width | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |

## J. Failures, iterations and corrections

No failure of the delivered slice occurred in this integration.

Agent tooling issues (not slice defects):

- Post-apply check first reported EXTRA paths because git status --porcelain collapses new directories; fixed the tool to use -uall; second run: 37 changed paths = 37 manifest lines.
- Unit and SQL tests were re-run with the verbose reporter on 30e6889 (same tree as the verified working tree) to list test ids; the counts were the same (85 and 24).

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/1C-email-status-link -m "merge: Slice 1C confirmation email outbox and status link into main"`
- Merge commit: `539a918` (2026-11-29T02:04:06+05:00), parents `501c959 bb1949d`
- Conflicts: none
- Tag: `integrated-S1C` (annotated) on the merge commit
- Branch frozen: tip `bb1949d`; recorded tip at merge `bb1949d`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `0c25dd35311a1bef3e3ffaf521b44144bf767233`; retrieve with `git show integrated-S1C:plan.md`; snapshot `docs/plan-history/plan-after-S1C.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    (none)
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).
- 00-preflight.md status line said the skeleton was committed at 01:56; the real commit time is 2026-11-29T01:58:57+05:00 (corrected in the S1C branch evidence commit).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Read an outbox email by eye in Admin & Health and confirm the wording.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton 1752626, implementation 30e6889, fixes none, merge 539a918
- Logs: `docs/evidence/integration/logs/S1C-branch/`, `docs/evidence/integration/logs/S1C-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S1C-branch/`, `~/orderflow-integration-work/e2e-artifacts/S1C-main/`
- Test ids: 1C-A01, 1C-A02, 1C-A03, 1C-A04, 1C-A05, 1C-A06, 1C-A07, 1C-A08, 1C-A09, 1C-A10, 1C-A11, 1C-S01, 1C-S02, 1C-S03, 1C-S04, 1C-S05, 1C-S06, 1C-S07, 1C-E01, 1C-E05

## Slice report

```text
Slice: S1C Confirmation email outbox and status link
Branch: slice/1C-email-status-link (tip bb1949d, frozen: yes)
Implementation commit: 30e6889
Fix commits: none
Merge commit: 539a918   Tag: integrated-S1C
Migration applied (orderflow_e2e and disposable test databases only): 0003_email_outbox
Files applied: 37 (new=18, replace-unchanged=19, replace-with-local-change=0)
Local fixes re-applied: none
Conflicts: none
Branch: lint exit=0 lint exit=0 last="> eslint ."; typecheck exit=0 typecheck exit=0 last="> tsc -p tsconfig.json"; format exit=0 format:check exit=0 last="All matched files use Prettier code style!"; build exit=0 build exit=0 last="PASS built in 1.71s"
Branch: unit exit=0 Test Files  9 passed (9) / Tests  85 passed (85); SQL exit=0 Test Files  3 passed (3) / Tests  24 passed (24); browser e2e[confirmation-email] exit=0 2 passed (8.3s)  traces=2
Main:   lint exit=0 lint exit=0 last="> eslint ."; typecheck exit=0 typecheck exit=0 last="> tsc -p tsconfig.json"; format exit=0 format:check exit=0 last="All matched files use Prettier code style!"; build exit=0 build exit=0 last="PASS built in 1.65s"
Main:   unit exit=0 Test Files  9 passed (9) / Tests  85 passed (85); SQL exit=0 Test Files  3 passed (3) / Tests  24 passed (24); browser e2e[ALL] exit=0 19 passed (17.9s)  traces=19
Gates (agent checks): G1 items present; G2 see tables; G3 all PASS; G4 main re-run above. Human decision: PENDING.
Failures and fixes: none in the slice
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 2 (section N).
Current main: 539a918 (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
