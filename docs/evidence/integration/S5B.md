# S5B: Dispatch performance and refund applicant reports from an isolated analytics service

Integration record written by the Claude Code agent from real command output (generated 2026-11-29T07:54:42+05:00, phase: main). Agent automated checks only; no human review is recorded here.

## A. Identity

| Field | Value |
|---|---|
| Slice | S5B: Dispatch performance and refund applicant reports from an isolated analytics service |
| Linked requirements | FR-12 (dispatch performance and refund applicant reports, isolated analytics service) |
| PRD references | PRD FR-12, TA Req 3, architecture 10.9; PRD section 12 scenarios 26, 27, 60, 62, 68 |
| Responsible member | (human to fill; plan.md section 9 accountable owner: Ihtesham) |
| Branch | `slice/5B-reports` |
| Main commit before | `4498391` |
| Evidence skeleton commit | n/a |
| Implementation commit | `a4a6d4f` |
| Fix commits | none |
| Branch evidence commit | `50bf75c` |
| Merge commit | `5e819ff` |
| Tag | `integrated-S5B` (annotated) |
| Migration | `0014_reporting_views` |

## B. Gate 1 - Slice Readiness

| Item | Source | Content | Result |
|---|---|---|---|
| Scope (goal) | plan.md section 4, Slice 5B | Owner/Admin read the dispatch performance and sales report with the excluded-orders count from the isolated analytics service, and the whole demo path runs end to end. | PRESENT |
| Person and outcome | plan.md section 3 | Owner/Admin read the report with the excluded count; the full demo path runs | PRESENT |
| Requirements | plan.md section 5 traceability and the context goal | FR-12 (dispatch performance and refund applicant reports, isolated analytics service) | PRESENT |
| Acceptance criteria | plan.md section 4 (owned scenarios = PRD section 12 acceptance cases; AGENTS section 10) | 26, 27, 60, 62, 68. | PRESENT |
| Context document | `docs/slices/SLICE_5B_CONTEXT.md` (delivered) | Owner, Admin and the report capability read two reports: dispatch performance (how fast paid orders leave, with an excluded-orders count that is always shown) and refund applicants. The reports are built by a separate analytics service that can read only four reporting views. The API checks `report.view` and forwards. The slice also adds the browser smoke test of the whole demo path in mock mode (scenario 68). | PRESENT |

Gate 1 result (agent check): all items PRESENT. Team sign-off: PENDING (plan.md section 9 is human only).

## C. Mode and reason

- plan.md section 3: HITL (reports)
- Slice context: Mode: HITL (reports). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).
- This integration: executed by the Claude Code agent under the user's written authorisation (prompt 04), supervised by: (human to fill). HITL review of the slice itself is still required and is not recorded here.

## D. Context loaded

- Delivery: `DELIVERY_GUIDE.md` section 6 for S5B, `slice-manifest.txt` (44 lines for S5B), `S5B/docs/slices/SLICE_5B_CONTEXT.md`, `S5B/apps/api/prisma/migrations/0014_reporting_views/migration.sql`
- Repository: `plan.md` sections 3, 4 and 9; `AGENTS.md`, `PRD.md`, `docs/architecture.md` as read-only reference
- AI chat/task reference: Claude Code integration session in VS Code, started 2026-11-29T00:55:02+05:00; original delivery session from the commit trailer: `https://claude.ai/code/session_01X9BVubpxetrrYRMaGN8MYU`

## E. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)).

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T07:43:47+05:00 | Started from main 4498391 (clean); main contains all earlier integrated slices: integrated-S1C integrated-S1D integrated-S1E integrated-S1F integrated-S2A integrated-S2B integrated-S2C integrated-S3 integrated-S4A integrated-S4B integrated-S5A  | Prompt 04 step 1 | git status; git log -1; git tag --merged | base 4498391 |
| 2026-11-29T07:43:47+05:00 | Created branch slice/5B-reports from main 4498391 | Prompt 04 step 2 | git switch -c slice/5B-reports | created |
| 2026-11-29T07:43:48+05:00 | Apply preview | Prompt 01 step 3: compare with main, re-apply local fixes | slice-tools.sh preview S5B; migration statements listed | 44 files; new=22; replace-unchanged=19; replace-with-local-change=3; local-change files: docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md  |
| 2026-11-29T07:43:48+05:00 | Applied S5B and checked against the manifest | Prompt 04 step 3 | apply-slice.sh; slice-tools.sh postapply (git status -uall vs manifest; cmp of every file; git diff --check) | changed paths: 44; manifest lines: 44; EXTRA (not in manifest): none; git diff --check: ISSUES; package files: apps/analytics/package.json package-lock.json package.json  |
| 2026-11-29T07:43:59+05:00 | npm ci (lockfile changed) | Prompt 04 step 4 | npm ci | exit 0; added 674 packages, and audited 680 packages in 11s |
| 2026-11-29T07:44:13+05:00 | Reports isolation check (HITL area) | AGENTS 6 reports, 9 security | read 0014 and grants.sql (ro grants), apps/analytics/src/{auth,config,server}.ts, docker-compose.yml analytics service; git diff --check | views exclude address, phone, email, note; orderflow_ro SELECT only on the 4 views; timingSafeEqual on X-Internal-Secret; read-only URL; no host port; diff --check: blank line at EOF in 2 delivered Markdown files (cosmetic) |
| 2026-11-29T07:48:00+05:00 | Branch verification (verify-all.sh S5B-branch reports) | Gate 2 | lint, typecheck, format, build; disposable unit and SQL; guarded migrate and seed; isolated oidc, analytics, api, web; npm run test:e2e -- reports | all exit 0; unit 294/294; SQL 99/99; orderflow_e2e at 0014; browser 1/1 (5B-E01 to E07 demo path) |
| 2026-11-29T07:48:19+05:00 | Implementation commit a4a6d4f with the guide's exact message | Prompt 04 step 9 | git add -A (44 staged, all in the S5B manifest); git commit -F <message from DELIVERY_GUIDE.md> | a4a6d4f: feat(5B): dispatch performance and refund applicant reports from an isolated analytics service |
| 2026-11-29T07:48:19+05:00 | Gate 3 automated checks (branch) | Prompt 01 step 6 | slice-tools.sh gate3 S5B 4498391 | 14 PASS, 0 FAIL/REVIEW |
| 2026-11-29T07:48:20+05:00 | Branch evidence commit 50bf75c | Prompt 01 step 8 | gen-record.mjs S5B branch; logs copied; carried sections re-appended | 50bf75c |
| 2026-11-29T07:48:20+05:00 | Merged into main: 5e819ff | Prompt 04 step 10 (authorised local merge, not a sign-off) | git switch main (clean); git merge --no-ff slice/5B-reports -m 'merge: Slice 5B dispatch performance and refund applicant reports from an isolated analytics service into main' | merge 5e819ff, parents 4498391 50bf75c, no conflicts, tree identical to branch tip 50bf75c |
| 2026-11-29T07:54:41+05:00 | Annotated tag integrated-S5B on merge 5e819ff | Prompt 04 step 10 | git tag -a integrated-S5B 5e819ff | tag -> 5e819ff |
| 2026-11-29T07:54:41+05:00 | Gate 3 on main | Prompt 01 step 9-10 | slice-tools.sh gate3 S5B 4498391 | 14 PASS, 0 FAIL/REVIEW |

## F. Apply details

```text
2026-11-29T07:43:47+05:00 slice-tools.sh preview S5B (before apply, HEAD 4498391)
LOCAL-CHANGE docs/evidence/test-evidence.md (HEAD differs from last delivered copy S5A/docs/evidence/test-evidence.md)
LOCAL-CHANGE docs/evidence/workflow-log.md (HEAD differs from last delivered copy S5A/docs/evidence/workflow-log.md)
LOCAL-CHANGE docs/proposed-changes.md (HEAD differs from last delivered copy S5A/docs/proposed-changes.md)
preview S5B: 44 files; new=22; replace-unchanged=19; replace-with-local-change=3
replaced files: api-spec/openapi.yaml apps/analytics/package.json apps/api/src/app.ts apps/api/src/config.ts apps/api/tests/refunds.integration.test.ts apps/web/src/view/app.tsx apps/web/src/view/operations-nav.tsx apps/web/src/view/styles.css docker-compose.yml docker/postgres/grants.sql docs/evidence/test-evidence.md docs/evidence/workflow-log.md docs/proposed-changes.md .env.example package.json package-lock.json packages/shared/src/api-types.d.ts packages/shared/src/schemas.ts plan.md README.md scripts/dev.mjs vitest.config.ts 
migration 0014_reporting_views statements:
11:CREATE VIEW report_orders_v WITH (security_barrier = true) AS
27:CREATE VIEW report_order_items_v WITH (security_barrier = true) AS
37:CREATE VIEW report_dispatches_v WITH (security_barrier = true) AS
49:CREATE VIEW report_refunds_v WITH (security_barrier = true) AS
2026-11-29T07:43:48+05:00 apply-slice.sh S5B .
applied S5B to .
2026-11-29T07:43:48+05:00 slice-tools.sh postapply S5B
postapply S5B: delivered files identical in working tree: yes
changed paths: 44; manifest lines: 44; EXTRA (not in manifest): none
manifest files with no git change (identical to HEAD): 0 
git diff --check: ISSUES
docs/evidence/workflow-log.md:350: new blank line at EOF.
docs/proposed-changes.md:183: new blank line at EOF.
 22 files changed, 980 insertions(+), 85 deletions(-)
package files changed: apps/analytics/package.json package-lock.json package.json 
2026-11-29T07:43:48+05:00 npm ci exit=0: added 674 packages, and audited 680 packages in 11s
```

Files in the delivery folder:

`.env.example`, `README.md`, `api-spec/openapi.yaml`, `apps/analytics/Dockerfile`, `apps/analytics/package.json`, `apps/analytics/src/app.ts`, `apps/analytics/src/auth.ts`, `apps/analytics/src/config.ts`, `apps/analytics/src/db.ts`, `apps/analytics/src/logger.ts`, `apps/analytics/src/reports/dispatch-performance.ts`, `apps/analytics/src/reports/refund-applicants.ts`, `apps/analytics/src/server.ts`, `apps/analytics/tests/analytics.integration.test.ts`, `apps/analytics/tsconfig.json`, `apps/api/prisma/migrations/0014_reporting_views/migration.sql`, `apps/api/src/app.ts`, `apps/api/src/config.ts`, `apps/api/src/http/routes/reports.ts`, `apps/api/src/modules/reports/index.ts`, `apps/api/tests/refunds.integration.test.ts`, `apps/api/tests/reports.integration.test.ts`, `apps/api/tests/sql/reporting-views.test.ts`, `apps/web/src/controller/reports.ts`, `apps/web/src/model/reports-api.ts`, `apps/web/src/view/app.tsx`, `apps/web/src/view/operations-nav.tsx`, `apps/web/src/view/reports-page.tsx`, `apps/web/src/view/styles.css`, `apps/web/tests/e2e/reports.spec.ts`, `apps/web/tests/unit/reports.test.ts`, `docker-compose.yml`, `docker/postgres/grants.sql`, `docs/evidence/test-evidence.md`, `docs/evidence/workflow-log.md`, `docs/proposed-changes.md`, `docs/slices/SLICE_5B_CONTEXT.md`, `package-lock.json`, `package.json`, `packages/shared/src/api-types.d.ts`, `packages/shared/src/schemas.ts`, `plan.md`, `scripts/dev.mjs`, `vitest.config.ts`

plan.md changes in this slice (approved with restrictions, prompt 03 decision 2):

```text
    +| 28 Nov 2026 | v03.3 | Slice 5B implemented by the AI agent and awaiting review: `0014_reporting_views`, analytics service reading four views as the read-only role, API report routes behind `report.view`, Reports screen, demo-path browser test; open items listed in `docs/proposed-changes.md`. No gate or slice decision recorded; sections 9 and 10 unchanged | AI agent |
```

.env.example changes (approved with restrictions, prompt 03 decision 3; placeholder values redacted):

```text
    +# Slice 5B: reports. The analytics service answers only the API, which sends
    +# the shared secret in the X-Internal-Secret header. Outside Docker the API
    +# reaches it at ANALYTICS_URL; in Docker Compose the service has no host port.
    +# Replace the placeholder with at least 32 random characters in your own .env.
    +ANALYTICS_PORT=4100
    +ANALYTICS_URL=http://localhost:4100
    +INTERNAL_SERVICE_SECRET=<placeholder redacted>
```

- Added: ANALYTICS_PORT=4100, ANALYTICS_URL=http://localhost:4100, INTERNAL_SERVICE_SECRET (placeholder, redacted here; the isolated stack uses a random value and ports 4101). Nothing removed. No database credential or URL line changed.

## G. Gate 2 - Functional verification (branch)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S5B (branch) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S5B (branch) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S5B (branch) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S5B (branch) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (branch) | Regression | npm test on a new disposable database | every test passes | Test Files  29 passed (29) / Tests  294 passed (294) | Pass |
| All slices so far (branch) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  14 passed (14) / Tests  99 passed (99) | Pass |
| S5B (branch) | Browser E2E | npm run test:e2e -- reports against the isolated stack | every test passes | 1 passed (15.5s)  traces=1 | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A01 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A01 refuses a missing, wrong or differently sized internal secret; health stays open (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A02 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A02 sets no cookies and no CORS headers (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A03 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A03 rejects bad ranges and parameters | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A04 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A04 an empty range reports zero counts and N/A averages, with excluded always present (scenarios 26, 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A05 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A05 applies the report definitions to a known set of orders (scenario 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A06 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A06 uses Karachi calendar days, half-open, for the range edges (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A07 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A07 excludes and counts a negative duration (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A08 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A08 buckets by day, Monday-start week and month, with empty buckets (scenario 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A09 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A09 the Today preset uses the Karachi day (scenario 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A10 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A10 lists refund applicants without personal data, and never calls an application a refund | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A11 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A11 report SQL reads only the reporting views and never writes (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R01 | Security/Permission | api/tests/reports.integration.test.ts: 5B-R01 refuses signed-out requests and roles without report.view, and calls analytics for none of them (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R02 | Integration | api/tests/reports.integration.test.ts: 5B-R02 forwards for Owner, Admin and the report capability, with the secret and a correlation id but no cookies (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R03 | Negative | api/tests/reports.integration.test.ts: 5B-R03 the secret never reaches the browser | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R04 | Integration | api/tests/reports.integration.test.ts: 5B-R04 validates the query before forwarding | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R05 | Integration | api/tests/reports.integration.test.ts: 5B-R05 the Today preset forwards no dates | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R06 | Integration | api/tests/reports.integration.test.ts: 5B-R06 maps analytics failures to clear errors (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R07 | Negative | api/tests/reports.integration.test.ts: 5B-R07 the analytics service refuses a wrong secret itself (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R08 | Negative | api/tests/reports.integration.test.ts: 5B-R08 the API reports module and route hold no SQL and never touch the database | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U01 | Integration | web/tests/unit/reports.test.ts: 5B-U01 turnaround is shown as N/A when there is none, otherwise in days, hours and minutes (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U02 | Integration | web/tests/unit/reports.test.ts: 5B-U02 the excluded line always names a count, singular or plural, including zero (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U03 | BVA | web/tests/unit/reports.test.ts: 5B-U03 a custom range needs two valid dates in order and at most 366 days | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U04 | Integration | web/tests/unit/reports.test.ts: 5B-U04 today is the Karachi calendar day, not the UTC day | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U05 | Integration | web/tests/unit/reports.test.ts: 5B-U05 timestamps are written in Karachi time | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U06 | Negative | web/tests/unit/reports.test.ts: 5B-U06 the request schemas accept the documented shapes and refuse the rest | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U07 | Integration | web/tests/unit/reports.test.ts: 5B-U07 the paid-outside wording is the fixed label | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S01 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S01 the read-only role reads all four reporting views (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S02 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S02 the read-only role cannot read any base table (scenario 27) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S03 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S03 the read-only role cannot write, delete, truncate or create (scenario 27) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S04 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S04 no view exposes a personal, payment or note column (scenario 27) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S05 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S05 the views are security barriers owned by the owner role (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S06 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S06 the read-only role holds privileges on the views only (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S07 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S07 the application role cannot read the reporting views | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S08 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S08 report_dispatches_v shows the offline flag and the order dispatch time | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S09 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S09 report_refunds_v shows names, lines and the paid-outside record only | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-E01 | Browser E2E | web/tests/e2e/reports.spec.ts:55:1: 5B-E01 to E07 demo path ends in the Reports page; Today, range and grouping; fits 375, 768 and 1280 px; keyboard use; who sees Reports | the behaviour named in the test holds (all assertions pass) | passed in this run (branch) | Pass |

## H. Gate 3 - Architecture / constraint check

Agent automated check only; team review: PENDING.

```text
Protected docs unchanged since pre-delivery-main           PASS
plan.md sections 9 and 10 unchanged                        PASS
Existing migrations untouched (only additions)             PASS
Migrations numbered contiguously                           PASS (0014)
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

- Reports isolation checked: 0014 views carry no address, phone, email or note; orderflow_ro has SELECT on the four reporting views only (grants.sql line 110 after REVOKE ALL); apps/analytics checks X-Internal-Secret with timingSafeEqual (auth.ts) and connects with DATABASE_URL_READONLY; the compose analytics service has no ports entry (AGENTS 6, 9).
- git diff --check: 'new blank line at EOF' in docs/evidence/workflow-log.md and docs/proposed-changes.md as delivered (cosmetic, left unchanged).
- The demo path smoke test (scenario 68) is 5B-E01 to E07 in reports.spec.ts; it passed on the branch and in the whole suite on main.

## I. Gate 4 - Regression / integration

Branch run summary:

```text
label=S5B-branch head=4498391 branch=slice/5B-reports start=2026-11-29T07:44:13+05:00
lint exit=0 start=2026-11-29T07:44:13+05:00 end=2026-11-29T07:44:19+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T07:44:19+05:00 end=2026-11-29T07:44:42+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T07:44:42+05:00 end=2026-11-29T07:44:51+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T07:44:51+05:00 end=2026-11-29T07:45:55+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T07:45:55+05:00 end=2026-11-29T07:47:21+05:00 Test Files  29 passed (29) | Tests  294 passed (294) | dropped orderflow_t_20261129074555_2781498 
test:sql exit=0 start=2026-11-29T07:47:21+05:00 end=2026-11-29T07:47:41+05:00 Test Files  14 passed (14) | Tests  99 passed (99) | dropped orderflow_t_20261129074721_2784554 
e2e-migrate-seed exit=0 orderflow_e2e: 14 applied, last 0014_reporting_views; 2 guard passes
servers: oidc analytics api web ready=1 after 2s
e2e[reports] exit=0 start=2026-11-29T07:47:45+05:00 end=2026-11-29T07:48:01+05:00 1 passed (15.5s)  traces=1
end=2026-11-29T07:48:03+05:00 tree=37 changed paths
```

Main run summary (after the merge):

```text
label=S5B-main head=5e819ff branch=main start=2026-11-29T07:48:20+05:00
lint exit=0 start=2026-11-29T07:48:20+05:00 end=2026-11-29T07:48:24+05:00 last="> eslint ."
typecheck exit=0 start=2026-11-29T07:48:24+05:00 end=2026-11-29T07:48:40+05:00 last="> tsc -p tsconfig.json"
format:check exit=0 start=2026-11-29T07:48:40+05:00 end=2026-11-29T07:48:45+05:00 last="All matched files use Prettier code style!"
build exit=0 start=2026-11-29T07:48:45+05:00 end=2026-11-29T07:49:02+05:00 last="  dist/workbox-9c191d2f.js"
test exit=0 start=2026-11-29T07:49:02+05:00 end=2026-11-29T07:49:43+05:00 Test Files  29 passed (29) | Tests  294 passed (294) | dropped orderflow_t_20261129074902_2789816 
test:sql exit=0 start=2026-11-29T07:49:43+05:00 end=2026-11-29T07:50:02+05:00 Test Files  14 passed (14) | Tests  99 passed (99) | dropped orderflow_t_20261129074943_2791844 
e2e-migrate-seed exit=0 orderflow_e2e: 14 applied, last 0014_reporting_views; 2 guard passes
servers: oidc analytics api web ready=1 after 3s
e2e[ALL](--workers=1) exit=0 start=2026-11-29T07:50:08+05:00 end=2026-11-29T07:54:29+05:00 1 skipped 31 passed (4.3m)  traces=32
end=2026-11-29T07:54:32+05:00 tree=0 changed paths
```

Testing evidence on main:

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| S5B (main) | Regression | npm run lint | exit 0 | exit 0 | Pass |
| S5B (main) | Regression | npm run typecheck | exit 0 | exit 0 | Pass |
| S5B (main) | Regression | npm run format:check | exit 0 | exit 0 | Pass |
| S5B (main) | Regression | npm run build | exit 0 | exit 0 | Pass |
| All slices so far (main) | Regression | npm test on a new disposable database | every test passes | Test Files  29 passed (29) / Tests  294 passed (294) | Pass |
| All slices so far (main) | SQL contract | npm run test:sql on a new disposable database | every test passes | Test Files  14 passed (14) / Tests  99 passed (99) | Pass |
| All slices so far (main) | Regression | npm run test:e2e (whole suite) against the isolated stack | every test passes | e2e[ALL](--workers=1) exit=0 start=2026-11-29T07:50:08+05:00 end=2026-11-29T07:54:29+05:00 1 skipped 31 passed (4.3m)  traces=32 | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R01 | Security/Permission | api/tests/reports.integration.test.ts: 5B-R01 refuses signed-out requests and roles without report.view, and calls analytics for none of them (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R02 | Integration | api/tests/reports.integration.test.ts: 5B-R02 forwards for Owner, Admin and the report capability, with the secret and a correlation id but no cookies (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R03 | Negative | api/tests/reports.integration.test.ts: 5B-R03 the secret never reaches the browser | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R04 | Integration | api/tests/reports.integration.test.ts: 5B-R04 validates the query before forwarding | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R05 | Integration | api/tests/reports.integration.test.ts: 5B-R05 the Today preset forwards no dates | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R06 | Integration | api/tests/reports.integration.test.ts: 5B-R06 maps analytics failures to clear errors (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R07 | Negative | api/tests/reports.integration.test.ts: 5B-R07 the analytics service refuses a wrong secret itself (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-R08 | Negative | api/tests/reports.integration.test.ts: 5B-R08 the API reports module and route hold no SQL and never touch the database | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A01 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A01 refuses a missing, wrong or differently sized internal secret; health stays open (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A02 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A02 sets no cookies and no CORS headers (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A03 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A03 rejects bad ranges and parameters | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A04 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A04 an empty range reports zero counts and N/A averages, with excluded always present (scenarios 26, 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A05 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A05 applies the report definitions to a known set of orders (scenario 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A06 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A06 uses Karachi calendar days, half-open, for the range edges (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A07 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A07 excludes and counts a negative duration (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A08 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A08 buckets by day, Monday-start week and month, with empty buckets (scenario 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A09 | Integration | analytics/tests/analytics.integration.test.ts: 5B-A09 the Today preset uses the Karachi day (scenario 60) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A10 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A10 lists refund applicants without personal data, and never calls an application a refund | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-A11 | Negative | analytics/tests/analytics.integration.test.ts: 5B-A11 report SQL reads only the reporting views and never writes (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U01 | Integration | web/tests/unit/reports.test.ts: 5B-U01 turnaround is shown as N/A when there is none, otherwise in days, hours and minutes (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U02 | Integration | web/tests/unit/reports.test.ts: 5B-U02 the excluded line always names a count, singular or plural, including zero (scenario 26) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U03 | BVA | web/tests/unit/reports.test.ts: 5B-U03 a custom range needs two valid dates in order and at most 366 days | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U04 | Integration | web/tests/unit/reports.test.ts: 5B-U04 today is the Karachi calendar day, not the UTC day | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U05 | Integration | web/tests/unit/reports.test.ts: 5B-U05 timestamps are written in Karachi time | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U06 | Negative | web/tests/unit/reports.test.ts: 5B-U06 the request schemas accept the documented shapes and refuse the rest | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-U07 | Integration | web/tests/unit/reports.test.ts: 5B-U07 the paid-outside wording is the fixed label | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S01 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S01 the read-only role reads all four reporting views (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S02 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S02 the read-only role cannot read any base table (scenario 27) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S03 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S03 the read-only role cannot write, delete, truncate or create (scenario 27) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S04 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S04 no view exposes a personal, payment or note column (scenario 27) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S05 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S05 the views are security barriers owned by the owner role (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S06 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S06 the read-only role holds privileges on the views only (scenario 62) | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S07 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S07 the application role cannot read the reporting views | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S08 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S08 report_dispatches_v shows the offline flag and the order dispatch time | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-S09 | SQL contract | api/tests/sql/reporting-views.test.ts: 5B-S09 report_refunds_v shows names, lines and the paid-outside record only | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |
| FR-12 (dispatch performance and refund applicant reports, isolated analytics service) 5B-E01 | Browser E2E | web/tests/e2e/reports.spec.ts:55:1: 5B-E01 to E07 demo path ends in the Reports page; Today, range and grouping; fits 375, 768 and 1280 px; keyboard use; who sees Reports | the behaviour named in the test holds (all assertions pass) | passed in this run (main) | Pass |

## J. Failures, iterations and corrections

No failure of the delivered slice occurred in this integration.

## K. Human decision

Accept / Revise / Reject: PENDING. By: ____ Date: ____ Reason: ____

The local `--no-ff` merge was authorised by the user as a technical integration step (prompt 04 step 10); it is not a gate sign-off.

## L. Integration evidence

- Merge command: `git merge --no-ff slice/5B-reports -m "merge: Slice 5B dispatch performance and refund applicant reports from an isolated analytics service into main"`
- Merge commit: `5e819ff` (2026-11-29T07:48:20+05:00), parents `4498391 50bf75c`
- Conflicts: none
- Tag: `integrated-S5B` (annotated) on the merge commit
- Branch frozen: tip `50bf75c`; recorded tip at merge `50bf75c`; unchanged

## M. Context updates

- plan.md: changes listed in F. Blob after merge: `fe78205a829467ece2718d3058f0274ddff0c8d1`; retrieve with `git show integrated-S5B:plan.md`; snapshot `docs/plan-history/plan-after-S5B.md`.
- docs/proposed-changes.md: items added by the delivered slice (for human decision, not decided by the agent):

```text
    ## 2026-11-28: Slice 5B gaps found while implementing reports
    | No product variants | The PRD's refund applicants report lists a "variant", but the data model has no product variants (a product has a title and a SKU). The report shows product title, SKU and quantity. Decision needed: confirm, or add variants to the model in a later slice. |
    | Meaning of verified sales | `verified_sales_pkr` is the sum of order totals, which include the delivery charge, for non-cancelled orders whose payment was verified in the range. The PRD does not say whether delivery is part of sales. Decision needed: confirm, or use the subtotal. |
    | Bucket figures | Each figure in a bucket is counted on its own timestamp (dispatch, delivery or payment time), so bucket figures can differ from the summary, whose population is "verified or dispatched in range". For example an order verified on the last day and dispatched after the range is in th
    | Delivered count | `delivered_count` counts non-cancelled orders with a delivery time in range, whether or not they are in the population. The PRD says "by own timestamps". Decision needed: confirm. |
    | Offline dispatch count | Counts dispatch records marked offline whose dispatch time (the server time the order was dispatched) is in range. An offline dispatch is recorded when the queue syncs, so this is the sync time, not the time the person tapped Dispatch on the device. Decision needed: confir
    | Negative duration is normally zero | The database already refuses a dispatch time before the payment time (`orders_dispatch_after_payment`), so `negative_duration` should always be 0 in real data. The rule is still implemented and is tested on temporary tables. The breakdown also puts the impossib
    | Customer name in the refund report | The report shows the customer's account name (from the customer record), not the order's recipient name that the Refund Applications screen shows. A manual order has no customer account and shows "-". Decision needed: confirm, or show the recipient name. |
    | Refund report date | The refund applicants report filters by the date the application was filed (Karachi day). The PRD does not say whether that or the review date is meant. Decision needed: confirm. |
    | Range and size limits | A report covers at most 366 days, and lists at most 500 orders or 500 applications (a flag and a note say when the list is cut). The PRD gives no limits. Decision needed: confirm or change. |
    | Health check is open | The analytics `/health` answers without the secret (liveness only, so Docker can check it). Everything under `/internal` needs the secret. Decision needed: confirm. |
    | Optional API settings | `ANALYTICS_URL` and `INTERNAL_SERVICE_SECRET` are optional in the API so earlier setups still start; reports answer 503 until both are set. Compose requires the secret. Decision needed: confirm, or make them required everywhere. |
    | Placeholder secret | `.env.example` carries a placeholder `INTERNAL_SERVICE_SECRET` long enough to pass validation, like the other example secrets. A real deployment must replace it in its own `.env`. Decision needed: none, noted. |
    | Test imports across apps | The API report tests import the analytics app (`apps/analytics/src/app.ts`) to answer real requests. This is a test-only import; no production code in the API imports analytics. Decision needed: none, noted. |
    | Earlier test changed | The 5A source scan `5A-A11` said no other route file may mention refunds. It now allows `reports.ts`, and checks that file declares only GET routes. Decision needed: none, noted. |
    | Navigation | With Reports added, the staff navigation has its four final entries (Orders, Refund Applications, Reports, Admin & Health). This closes the earlier open item about the four-item navigation. Decision needed: none, noted. |
```

- README.md: 1 file changed, 2 insertions(+)
- ADRs and protected documents: unchanged (Gate 3).

## N. Not verified and human-only tasks

Not verified by the agent:

- Docker Compose with this slice (the running stack was not rebuilt; user decision)
- Manual walkthroughs on a desktop, phone or tablet
- The dev database `orderflow` was not migrated (user decision); the Docker app still runs Slice 1B

Human-only tasks (from the delivery guide):

- Rehearse the demo path once by hand (customer orders and pays, staff complete the checklist, dispatch, delivery, then the Reports page) on a desktop and a phone (plan human task).
- Read the report wording and decide it; decide the open items in docs/proposed-changes.md (Slice 5B section, dated 2026-11-28).
- Docker only: migration 0014_reporting_views and the analytics compose service (no host port) were not verified in containers.
- Record the gate sign-off and the Accept, Revise or Reject decision in `plan.md` sections 9 and 10. The agent has not recorded any.

## O. Evidence index

- Commits: skeleton n/a, implementation a4a6d4f, fixes none, merge 5e819ff
- Logs: `docs/evidence/integration/logs/S5B-branch/`, `docs/evidence/integration/logs/S5B-main/`
- Browser artefacts (outside the repository): `~/orderflow-integration-work/e2e-artifacts/S5B-branch/`, `~/orderflow-integration-work/e2e-artifacts/S5B-main/`
- Test ids: 5B-A01, 5B-A02, 5B-A03, 5B-A04, 5B-A05, 5B-A06, 5B-A07, 5B-A08, 5B-A09, 5B-A10, 5B-A11, 5B-R01, 5B-R02, 5B-R03, 5B-R04, 5B-R05, 5B-R06, 5B-R07, 5B-R08, 5B-U01, 5B-U02, 5B-U03, 5B-U04, 5B-U05, 5B-U06, 5B-U07, 5B-S01, 5B-S02, 5B-S03, 5B-S04, 5B-S05, 5B-S06, 5B-S07, 5B-S08, 5B-S09, 5B-E01

## Slice report

```text
Slice: S5B Dispatch performance and refund applicant reports from an isolated analytics service
Branch: slice/5B-reports (tip 50bf75c, frozen: yes)
Implementation commit: a4a6d4f
Fix commits: none
Merge commit: 5e819ff   Tag: integrated-S5B
Migration applied (orderflow_e2e and disposable test databases only): 0014_reporting_views
Files applied: 44 (new=22, replace-unchanged=19, replace-with-local-change=3)
Local fixes re-applied: none
Conflicts: none
Branch: lint exit=0; typecheck exit=0; format exit=0; build exit=0
Branch: unit exit=0, 294 passed (294); SQL exit=0, 99 passed (99); browser e2e[reports] exit=0 1 passed (15.5s)  traces=1
Main:   lint exit=0; typecheck exit=0; format exit=0; build exit=0
Main:   unit exit=0, 294 passed (294); SQL exit=0, 99 passed (99); browser e2e[ALL](--workers=1) exit=0 1 skipped 31 passed (4.3m)  traces=32
Gates (agent checks): G1 items present; G2 see tables; G3 all PASS; G4 main re-run above. Human decision: PENDING.
Failures and fixes: none in the slice
Not verified: Docker Compose, manual and phone checks, dev database migration.
Human-only tasks: 4 (section N).
Current main: 5e819ff (merge; evidence commit follows); working tree clean: yes (before the evidence commit)
```
