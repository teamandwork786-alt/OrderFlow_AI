# 00 Preflight: delivery integration into local main

Record of the one-time checks before the 13 delivered slices (S1C to S5C) are
integrated. Written by the Claude Code agent during the integration session.
Every timestamp below comes from `date -Iseconds` or the git commit/tag date
at the moment of the event (time zone +05:00). Values of secrets and database
URLs are never shown.

- Agent: Claude Code agent (Opus 5.5) in VS Code, integration session started 2026-11-29 (first command 2026-11-29T00:55:02+05:00)
- Supervised by: (human to fill)
- Repository: local `ISE_PROJECT`, git identity as configured (not changed)
- Delivery: `~/Downloads/orderflow-delivery/` (confirmed by the user; identical to `orderflow-delivery.zip`)
- Status of this file: written 2026-11-29T01:40+05:00 (untracked on main); committed 2026-11-29T01:58:57+05:00 (commit 1752626) as part of the evidence skeleton, the first commit on `slice/1C-email-status-link` (prompt 04, section 10)

## 1. Summary of results

| Check | Result |
|---|---|
| A. Working tree clean | PASS (clean on `S1B-Customer-order` at first check; clean on `main` after the merge) |
| B. Slice 1B on main | FAIL at first check (main was `70b0a4a`); fixed by the user-approved `--no-ff` merge `501c959`; after it `git diff 31305b4 main` is empty |
| C. Tag `pre-delivery-main` | Created after user approval: annotated tag on `501c959`, 2026-11-29T01:35:11+05:00 |
| D. Delivery and documents read | PASS: guide, scripts, manifest and all 13 folders inspected (section 5) |
| E. Environment | Postgres 16 in Docker (container kept running); `.env` NOT created (user decision); isolated database `orderflow_e2e` created for browser tests; seed run only on `orderflow_e2e` |
| F. Slice branch names free | PASS: none of the 13 names exists |
| Slice 1B tests on main | lint, typecheck, format: exit 0; unit/API 74 of 74 passed; SQL 17 of 17 passed; browser 17 of 17 passed (isolated stack) |

## 2. Event timeline

WHO for every row: Claude Code agent (supervised by: (human to fill)), unless the row says "User".

| WHEN | WHAT | WHY | HOW | RESULT |
|---|---|---|---|---|
| 2026-11-29T00:55:02+05:00 | Preflight checks A, B, F (read-only) | Prompt section 3 | `git status`, `git branch -a -vv`, `git tag -l`, `git merge-base --is-ancestor 31305b4 main`, `git diff --stat 31305b4 main` | Clean; branch `S1B-Customer-order`; main `70b0a4a` = `origin/main`; 31305b4 NOT an ancestor of main; diff 61 files (+61, -5192 from 31305b4 to main), all of them Slice 1B; main is an ancestor of 31305b4 (no divergent commits); 13 branch names free; tag absent |
| 2026-11-29T00:55+05:00 | Located the delivery | Prompt path `~/Downloads/Orderflow delivery` did not exist | `ls ~/Downloads`; extracted the ZIP into a scratch directory outside the repo; `diff -rq` against `~/Downloads/orderflow-delivery` | ZIP and folder identical (no differences); folder is outside the repository |
| 2026-11-29T00:55+05:00 | Environment check (read-only) | Prompt section 3E | `node -v`, `npm -v`, `docker ps`, `psql` via `docker exec` as the container owner role, `git check-ignore .env` | Node v22.23.5, npm 10.9.9, Docker 29.10.1, Compose v5.8.0; container `ise_project-postgres-1` on 5432; databases `orderflow`, `orderflow_test` at migrations 0001, 0002; roles `orderflow_owner`, `orderflow_app`, `orderflow_ro`; `.env` absent and git-ignored; Compose stack was started with `.env.example` |
| 2026-11-29T00:55+05:00 | STOP and report | Check B failed (stop condition) | Report to the user | Waiting for a decision |
| (time of message not available to the agent; before 01:22:03) | User: approved `--no-ff` merge of 1B; confirmed delivery folder; did NOT approve seeding `orderflow`; did NOT approve stopping containers; no `.env` or credential change without approval; no tag yet; no slice yet | User decision | Chat message | Recorded later, at 2026-11-29T01:40+05:00 |
| 2026-11-29T01:22:03+05:00 | Pre-merge verification | User instruction (5 checks) | `git status`, `git rev-parse HEAD`, `git log main..S1B-Customer-order`, `git rev-parse main origin/main`, `git diff --name-status main S1B-Customer-order` | Clean; HEAD `31305b4`; exactly 4 commits: ad8339d, e6b645f, a3c8b28, 31305b4; main `70b0a4a` unchanged; 61 files, no env, secret or build output |
| 2026-11-29T01:22:09+05:00 | Merge Slice 1B into local main | User approval | `git switch main`; `git merge --no-ff S1B-Customer-order -m "merge: Slice 1B customer order into main"` | Merge commit `501c9593ee3e14e4d1c12847170ab83514a3278c`, parents `70b0a4a` and `31305b4`; `git diff 31305b4 main` empty; `S1B-Customer-order` tip still `31305b4`; nothing pushed |
| 2026-11-29T01:22+05:00 | Checked what the tests do to `orderflow_test` before running them | User: preserve existing data | Read `vitest.config.ts`, `vitest.sql.config.ts`, `apps/api/tests/support/*`, `scripts/db-migrate.*`, `docker/postgres/grants.sql`; grep for DELETE/TRUNCATE/DROP; `has_table_privilege` query; trigger list | Tests only insert; every DELETE/TRUNCATE is a negative assertion; `orderflow_app` has no DELETE or TRUNCATE on any table; `audit_events_append_only` trigger present; migrate = `prisma migrate deploy` plus grants (no password or role change) |
| 2026-11-29T01:22:54+05:00 | `npm run lint` on main | Verify 1B on main | root script | exit 0 |
| 2026-11-29T01:22:56+05:00 | `npm run typecheck` on main | Verify 1B on main | root script | exit 0 |
| 2026-11-29T01:23:06+05:00 | `npm run format:check` on main | Verify 1B on main | root script | exit 0, "All matched files use Prettier code style!" |
| 2026-11-29T01:23:16+05:00 to 01:23:24 | `npm test` on main (shared `orderflow_test`) | Verify 1B on main | root script | Test Files 8 passed (8); Tests 74 passed (74); "No pending migrations to apply" |
| 2026-11-29T01:23:24+05:00 to 01:23:33 | `npm run test:sql` on main (shared `orderflow_test`) | Verify 1B on main | root script | Test Files 2 passed (2); Tests 17 passed (17) |
| 2026-11-29T01:23:33+05:00 | Row counts after tests | Prove no data loss | `pg_stat_user_tables` per database | `orderflow` unchanged (users 29, orders 2, order_items 5, audit_events 367, products 8); `orderflow_test` only grew (orders 186 to 253, users 215 to 269, audit_events 2950 to 3166) |
| 2026-11-29T01:23+05:00 | Browser tests NOT run | `playwright.config.ts` defaults to `localhost:5173` = the running Docker web app, whose API uses `orderflow`; the delivered `orders-queue.spec.ts` (S1E) inserts rows through `DATABASE_URL_OWNER` | Read config and specs | Not run; isolated environment proposed |
| 2026-11-29T01:23+05:00 to 01:27 | Delivery inspection | Prompt section 3D and user decision 2 | Scripts comparing every delivered file with main, earlier folders and the manifest; greps (section 5) | See section 5 |
| (time of message not available to the agent; before 01:35:11) | User: tag approved (annotated, on 501c959); `plan.md` and `.env.example` changes approved with restrictions; `.env` not approved; `orderflow_e2e` approved with strict isolation; growth of `orderflow_test` not approved; report 0015 and offline packages; then stop | User decision | Chat message | Recorded later, at 2026-11-29T01:40+05:00 |
| 2026-11-29T01:35:11+05:00 | Created tag `pre-delivery-main` | User decision 1 | Verified HEAD = 501c959, tree clean, tag absent; `git tag -a pre-delivery-main 501c959 -m "..."` | Annotated tag object, points at `501c9593`; local only |
| 2026-11-29T01:36:05+05:00 | Checked ports and target database | User decision 5 | `ss -ltn`; `pg_database` query | Ports 3100, 4001, 5174, 4101 free; `orderflow_e2e` did not exist |
| 2026-11-29T01:36+05:00 | Created the isolated settings file and database guard OUTSIDE the repository | User decision 4 and 5 | `~/orderflow-integration-work/` (mode 700); `e2e.env` (mode 600, 25 keys, random test-only secrets, URLs pointing at `orderflow_e2e`, never printed); `bin/assert-e2e-db.sh` checks the three URLs as resolved by `node --env-file` AND the live `current_database()` | First attempt to write the settings file failed (`node: bad option: -I`, an invalid flag) and produced an empty file; corrected and regenerated with 25 keys |
| 2026-11-29T01:36:37+05:00 | Guard negative test | Prove the guard aborts on the real databases | Ran the guard without the overrides | "ABORT: DATABASE_URL_OWNER targets orderflow", exit 3 |
| 2026-11-29T01:36:37+05:00 | Created `orderflow_e2e` | User decision 5 | `CREATE DATABASE orderflow_e2e OWNER orderflow_owner`; `GRANT CONNECT ON DATABASE orderflow_e2e TO orderflow_app, orderflow_ro` (same ACL as the existing two) | Created; guard with overrides: "guard OK: all three URLs and current_database() = orderflow_e2e" |
| 2026-11-29T01:36:45+05:00 | Migrated and seeded ONLY `orderflow_e2e` | Demo accounts and catalogue for browser tests | `bin/e2e-migrate-seed.sh`: guard, `npm run db:migrate`, guard, `ALLOW_DESTRUCTIVE_SEED=true npm run db:seed` (seed read first: upserts only) | 0001, 0002 applied; seed "Demo identity seed completed"; `orderflow_e2e` users 7, products 8; `orderflow` and `orderflow_test` unchanged |
| 2026-11-29T01:37+05:00 | Started isolated mock OIDC (4001), API (3100), web (5174) | Browser tests without touching Docker | `bin/run-service.sh` (guard, then `node --env-file-if-exists=.env.example --import tsx ...` or `vite --port 5174 --strictPort`) | All three /health or / answered 200; Docker stack untouched (web 5173 still 200) |
| 2026-11-29T01:37:17+05:00 to 01:37:34 | Full browser suite on main | Slice 1B browser verification | Guard; `npm run test:e2e -- --output <work>/test-results --trace on --reporter=list,html` | 17 passed, 0 failed, 0 skipped; 17 traces with 282 screenshots; HTML report (artefacts outside the repo, 11 MB) |
| 2026-11-29T01:38:27+05:00 to 01:38:35 | `npm test` on a disposable database | User decision 6 (no growth of `orderflow_test`) | `bin/run-isolated-tests.sh <repo> test`: new database `orderflow_t_20261129013827_2459466`, three test URLs overridden, run, drop only that database | Test Files 8 passed (8); Tests 74 passed (74); disposable database dropped |
| 2026-11-29T01:38:35+05:00 to 01:38:46 | `npm run test:sql` on a disposable database | Same | Same script, database `orderflow_t_20261129013835_2460243` | Test Files 2 passed (2); Tests 17 passed (17); dropped |
| 2026-11-29T01:38:46+05:00 | Row counts after isolated runs | Prove isolation | `pg_stat_user_tables` | `orderflow` and `orderflow_test` unchanged; `orderflow_e2e` unchanged by unit/SQL runs (holds 1 order, 10 users, 30 audit events from the browser run) |
| 2026-11-29T01:39:44+05:00 | Stopped the agent's isolated servers | Leave a clean state | Stopped the three agent background tasks | Ports 3100, 4001, 5174 closed; four Docker containers still up |
| (time of message not available to the agent; between 01:39:44 and 01:52:22) | User: authorised the integration of all 13 slices in one continuous execution, with local `--no-ff` merges and annotated `integrated-<slice>` tags; `orderflow_e2e` stays persistent; prompts saved as `.txt`; preflight file committed on the S1C branch | User decision | Chat message (`prompts/04-complete-13-slice-integration.txt`) | Recorded later, at 2026-11-29T01:56+05:00 |
| 2026-11-29T01:52:22+05:00 | Initial Git inspection for the 13-slice run | Prompt 04 section 5 | `git status`, `git branch --list`, `git tag --list`, `git log --oneline --decorate -10`, `git diff --quiet 31305b4 501c959` | main = `501c959` (tag `pre-delivery-main`); tree of 501c959 identical to 31305b4; only untracked item `docs/evidence/integration/` (this file); matches this report |

## 3. Slice 1B merge evidence

- Main before: `70b0a4a4a3400a8a2316acb3e8f2da5089b9f049` (= `origin/main`)
- Slice 1B tip: `31305b4d39841a449a2392f363c1a685224f6247` (branch `S1B-Customer-order`, unchanged)
- Slice 1B commits: `ad8339d` feat(1B), `e6b645f` fix(1B), `a3c8b28` test, `31305b4` docs
- Merge: `501c9593ee3e14e4d1c12847170ab83514a3278c` "merge: Slice 1B customer order into main", 2026-11-29T01:22:09+05:00, no conflicts
- Tag: `pre-delivery-main` (annotated) on `501c959`
- Nothing pushed; no remote change; main is 5 commits ahead of `origin/main` locally

## 4. Slice 1B testing evidence (this integration)

| Slice / Requirement | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| 1B, all | Regression | `npm run lint`, `typecheck`, `format:check` on main | exit 0 | exit 0 for all three | Pass |
| 1A and 1B, API | Integration | `npm test`, shared `orderflow_test` | all pass | 8 files, 74 passed | Pass |
| 1A and 1B, database | SQL contract | `npm run test:sql`, shared `orderflow_test` (1B-S01 to 1B-S11, 1A grants) | all pass | 2 files, 17 passed | Pass |
| 1A and 1B, API | Integration | `npm test` on a fresh disposable database | all pass | 8 files, 74 passed | Pass |
| 1A and 1B, database | SQL contract | `npm run test:sql` on a fresh disposable database | all pass | 2 files, 17 passed | Pass |
| 1B FR-01 storefront | Browser E2E | 1B-E01 browse, filter, quick view | pass | passed | Pass |
| 1B FR-01 order creation, customer isolation | Browser E2E | 1B-E02 to E06 bag, sign-in return, checkout, own orders, isolation | pass | passed | Pass |
| 1B FR-01 bag | Browser E2E | 1B-E07 bag line for a product no longer sold is removed | pass | passed | Pass |
| 1A sign-in and roles | Browser E2E, Security/Permission | 1A-01 (7 roles), 1A-02, Google/Apple, 1A-15, 1A-16, 1A-21, 1A-23, 1A-25 | pass | 14 passed | Pass |
| Data safety | Security/Permission | `orderflow_app` privileges before running tests | no DELETE, no TRUNCATE | none on any table | Pass |

Test ids per file were not listed by the default reporter for the unit and SQL runs; the counts are from the summary lines. The 1B ids present in those files are 1B-A01 to 1B-A25, 1B-W01 and 1B-S01 to 1B-S11.

## 5. Delivery inspection

| Item | Result |
|---|---|
| Manifest | 520 lines = 520 files; every folder matches its own manifest lines exactly (no extra, no missing) |
| Files per folder (new / replaces a main file / replaces an earlier folder's file) | S1C 37 (18/19/0), S1D 48 (12/14/22), S1E 36 (16/6/14), S1F 46 (19/5/22), S2A 39 (13/2/24), S2B 30 (10/1/19), S2C 59 (19/6/34), S3 36 (12/1/23), S4A 43 (12/1/30), S4B 37 (10/0/27), S5A 31 (13/0/18), S5B 44 (22/2/20), S5C 34 (14/0/20); no file identical to main |
| Protected documents | No folder contains `PRD.md`, `AGENTS.md`, `docs/architecture.md` or `docs/adr/` |
| Secrets, build output | No `.env`, keys, `node_modules`, `dist`, databases or test output |
| Migrations | `0003_email_outbox` (S1C) to `0015_role_revocation` (S5C), one per folder, in order; no edit of `0001` or `0002` |
| `docs/evidence/integration/` | Not present in any folder (later slices cannot overwrite this record) |
| `plan.md` | Every folder replaces it. S1C changes the header from v03.1 to v03.3 and appends one change-log row; each later folder appends one row. Every row says "awaiting review" and "sections 9 and 10 unchanged". Sections 9 and 10 are identical from main to S5C |
| `.env.example` | Replaced by S1C, S1D, S1E, S1F, S5B. No existing password or URL line changes. Added: EMAIL_ADAPTER, PUBLIC_BASE_URL, TRACKING_RATE_LIMIT_PER_MINUTE (S1C); AUTH_RATE_LIMIT_PER_15_MIN, UPLOAD_DIR (S1D); PHONE_SEARCH_LIMIT_PER_MINUTE (S1E); PAYMENT_ADAPTER, PAYMENT_WEBHOOK_SECRET (placeholder), BAD_SIGNATURE_LIMIT_PER_MINUTE (S1F); ANALYTICS_PORT, ANALYTICS_URL, INTERNAL_SERVICE_SECRET (placeholder) (S5B). Removed: DELIVERY_CHARGE_PKR (S1D) |
| Dependencies | S1D api: `multer@^2.5.0`, `sharp@^0.35.5`, `@types/multer@^2.3.0`; S2C web: `idb-keyval@^6.3.0`, `vite-plugin-pwa@^2.0.0`; S5B new `apps/analytics`: `express`, `pg`, `pino`, `tsx`, `zod`, `@types/pg`, `@orderflow/shared`. Lockfile changes in S1D, S2C, S5B |
| Code scans | No TODO, FIXME, "not implemented", `console.log`, `@ts-ignore` or `any` in delivered application source; no Shopify, Expo, React Native, Tailwind, queue or cron library; `setInterval` only in browser-side offline code (S2C); `REFUNDED` only in a comment saying it is never set |
| Markdown | All delivered Markdown is ASCII |
| Changed 1B assertions | S1D 1B-S10: app role may now UPDATE and INSERT products (architecture 8.5 "SELECT, INSERT, UPDATE where needed; no DELETE, no TRUNCATE"); the test now asserts DELETE on products and UPDATE of `sku` are refused. S2B 1B-A19: `tracking` removed from the forbidden customer fields; test asserts `tracking_number` is null before dispatch (PRD line 214: "the tracking number once dispatched"). Both documented in the guide; both flagged for human review in `docs/proposed-changes.md` by the delivery |
| Other 1B code changes | Small edits in 11 other 1B files (1 to 5 lines each) and the 1B stub `stock/index.ts` replaced by the real hold module in S3, as the 1B comment announced |
| Guide versus this workflow | The guide bases each branch on the previous slice branch and merges into `develop`; this integration branches from the current local main and merges `--no-ff` into main (user-approved). The code each branch starts from is the same |

## 6. Environment decisions in force

- The four Docker containers are not stopped, restarted or recreated.
- `orderflow` and `orderflow_test` are not reset, seeded or modified; only read-only inspection.
- No `.env` in the repository. The isolated stack reads `~/orderflow-integration-work/e2e.env` (outside the repository, mode 600); database role passwords are the existing ones.
- Unit and SQL tests run through `~/orderflow-integration-work/bin/run-isolated-tests.sh`, which creates a new database `orderflow_t_<timestamp>_<pid>`, points only the three `IDENTITY_TEST_DATABASE_*_URL` variables at it, and drops only that database (name pattern and a marker comment are both checked before the drop). `orderflow_test` no longer grows.
- Browser tests run against `orderflow_e2e` on ports 3100, 4001, 5174 (and 4101 for analytics from S5B).

## 7. Not verified

- Docker Compose with the new code (not rebuilt; user decision).
- Any manual walkthrough, phone or tablet check (human tasks).
- Browser tests against the Docker stack (deliberately not run).
