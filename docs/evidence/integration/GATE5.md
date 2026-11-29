# Gate 5 - Final product check (agent automated evidence)

Run by the Claude Code agent on local `main` after all 13 delivered slices were integrated (HEAD `271228f` for the checks, 2026-11-29T08:07:10+05:00 to 08:16+05:00). This is the agent's automated evidence only. Gate 5 sign-off belongs to the team (plan.md section 10, row "Gate 5": PENDING). The demo rehearsal, manual walkthroughs and phone checks have NOT been done by anyone in this integration.

Environment: Intel Core i7-10810U (12 threads), 15 GB RAM, Linux; PostgreSQL 16 in the existing Docker container (not restarted); isolated dev servers (mock OIDC 4001, analytics 4101, API 3100, web 5174, started fresh for every browser run); browser tests in Playwright Chromium with `--workers=1`; database `orderflow_e2e` for browser tests and a new disposable database for each unit and SQL run.

## 1. Whole-system checks

| Check | Command | Result (this run) | Evidence |
|---|---|---|---|
| Lint | `npm run lint` | exit 0 | `logs/GATE5-main/lint.txt` |
| Type check | `npm run typecheck` | exit 0 | `logs/GATE5-main/typecheck.txt` |
| Format | `npm run format:check` | exit 0 | `logs/GATE5-main/format-check.txt` |
| Build | `npm run build` | exit 0 | `logs/GATE5-main/build.txt` |
| Unit and API integration | `npm test` (disposable database) | 31 files, 310 passed, 0 failed | `logs/GATE5-main/test.txt` |
| SQL contracts | `npm run test:sql` (disposable database) | 15 files, 107 passed, 0 failed | `logs/GATE5-main/test-sql.txt` |
| Browser, whole suite | `npm run test:e2e -- --workers=1` | 32 passed, 1 skipped (opt-in 1E-E07), 0 failed | `logs/GATE5-main/e2e.txt` |
| NFR-02 queue render (opt-in 1E-E07) | `E2E_PERF=1 npm run test:e2e -- orders-queue --workers=1` | 2 passed; initial queue render 320 ms with 100 synthetic active orders (target under 3 s) | `logs/GATE5-perf/e2e.txt` |
| NFR-02 queue API p95 (1E-A21) | part of `npm test` | 40 requests with 100 active orders: median 14 ms, p95 20 ms, max 26 ms (target under 1 s) | `logs/GATE5-main/nfr02-queue-api.txt` |
| Payment simulator (AGENTS section 12) | `npm run payment:simulate -- --fixture <f> --order <n>` for valid, tampered, mismatch, wrong-currency, duplicate | valid: APPLIED, order PAID; tampered: 401 INVALID_SIGNATURE, nothing stored; mismatch: REJECTED AMOUNT_MISMATCH, order unpaid; wrong-currency: REJECTED CURRENCY_MISMATCH, order unpaid; duplicate (re-run on an unpaid order): APPLIED twice, one stored event, one PAID transition. First duplicate run was an agent usage error (an order the valid fixture had already paid); kept in the log | `logs/GATE5-main/payment-simulate.txt` |
| Migration consistency | `pg_dump --schema-only` of `orderflow_e2e` (migrated slice by slice) vs a fresh database migrated 0001 to 0015 at once | 1067 lines each, 0 differences; app and read-only grants identical | `logs/GATE5-main/schema-consistency.txt` |
| Secrets | `git log -p pre-delivery-main..main` searched for every secret value of the isolated settings file; committed file names checked for `.env` and key files; database URLs with credentials in added lines | 0, none, 0 | this file, section 5 |
| Markdown ASCII | every Markdown file changed since `pre-delivery-main` | 0 non-ASCII characters | this file, section 5 |

## 2. End-to-end flows (automated browser evidence, mock mode)

All rows: Browser E2E, passed in the whole-suite run above, labelled automated only. "Needs human demo" means a person still has to show it.

| Flow | Test(s) | Result | Human demo |
|---|---|---|---|
| Sign-in and landing for every demo role; new customer account; Google/Apple shortcuts; cookies HttpOnly and no token storage; customer refused the staff workspace | identity.spec.ts 1A-01 (7 roles), 1A-02, shortcuts, 1A-15, 1A-16, 1A-21, 1A-23, 1A-25 | passed | needs human demo |
| Customer orders: browse, filter, bag, sign-in return, checkout, own orders, isolation | storefront.spec.ts 1B-E01, 1B-E02 to E06, 1B-E07 | passed | needs human demo |
| Confirmation email outbox and status link, phone width | confirmation-email.spec.ts 1C-E01 to E04, 1C-E05 | passed | needs human demo (read the email wording) |
| Catalogue, photos, delivery charge; keyboard | catalogue.spec.ts 1D-E01 to E05, 1D-E06 | passed | needs human demo (real phone camera) |
| Staff queue, manual order, search, scope, 375 px and keyboard | orders-queue.spec.ts 1E-E01 to E06 | passed | needs human demo |
| Payment: customer pays, staff see it, Owner confirms and reviews | payments.spec.ts 1F-E01 to E06 | passed | needs human demo |
| Checklist by profile, notes, timeline, Admin staff mode, attention | checklist.spec.ts 2A-E01 to E07 | passed | needs human demo (each profile) |
| Dispatch with the fixed confirmation text, delivery, customer view | dispatch.spec.ts 2B-E01 to E08 | passed | needs human demo (read the dialog against the PRD) |
| Offline: cache, queue, proactive dispatch lock, override, sync, review | offline.spec.ts 2C-E01 to E10 | passed (one intermittent failure of 2C-E03 in an earlier run; see S2C) | needs human demo on a real device |
| Stock report, hold, decline, approve, back in stock | stock.spec.ts 3-E01 to E08 | passed | needs human demo |
| Address change request: customer asks, staff held out, decline then apply | address-requests.spec.ts 4A-E01 to E07 | passed | needs human demo |
| Cancellation with reason; open address request voided; five Needs attention groups | cancellation.spec.ts 4B-E01 to E07 | passed | needs human demo |
| Refund applications: record, review, approve, paid outside, decline; order unchanged; customers see nothing | refunds.spec.ts 5A-E01 to E08 | passed | needs human demo (fixed label) |
| Demo path (scenario 68) ending in Reports; Today, range, grouping; 375, 768, 1280 px; keyboard; who sees Reports | reports.spec.ts 5B-E01 to E07 | passed (automated smoke test only, not a rehearsal) | needs human demo rehearsal |
| Users and roles, health panel | users-health.spec.ts (Slice 5C) | passed | needs human demo |

## 3. Core requirements, edge cases and NFRs

| Item | Evidence in this run | Result |
|---|---|---|
| FR-01 server pricing, PRICE_CHANGED, rate limit, customer isolation | 1B-A01 to A25 (API), 1B-S01 to S11 (SQL) | passed |
| FR-02 HMAC on raw body, idempotent events, exact amount and PKR | 1F API and SQL tests; payment simulator (section 1) | passed |
| FR-05 strict order, undo latest only, step permissions, epoch | 2A tests; 2C-A03 (CHECKLIST_RESET) | passed |
| FR-06 dispatch once, tracking 6 to 30 characters, version, concurrency | 2B-A04 (stale version 409), 2B-A06 (two simultaneous: one succeeds), 2B-A07 (BVA: 5 and 31 characters and bad punctuation refused) | passed |
| FR-07 offline device rules | 2C-W01 to W05 unit tests; Issue B review (S2C.md) | passed; package and folder deviations PENDING |
| FR-04 address requests within the window, apply resets, decline keeps | 4A-A01 to A14, 4A-S01 to S08 | passed |
| FR-11 refunds: no money moves, labels exact | 5A tests; grep of labels (S5A.md) | passed |
| FR-12 reports: read-only views, internal secret, excluded count | 5B tests; isolation review (S5B.md) | passed |
| Roles: Owner-only Owner role, last Owner kept, serialized revocation | 5C-A01 to A11, 5C-S01 to S08 (S08 added, mutation-checked) | passed; architecture decision PENDING |
| NFR-02 performance | 1E-A21 p95 20 ms; 1E-E07 320 ms | passed |
| NFR-04 security (CSRF, cookies, secrets, PII out of logs) | 1A-15, 1E-A09 (typed phone never logged), 1C-A02, secret scan | passed |
| NFR-05 data integrity in the database | 107 SQL contract tests; schema consistency check | passed |
| NFR-07 accessibility: keyboard, labels, text with colour | 1D-E06, 1E-E06, 5B-E01 to E07 | passed (automated); screen reader not checked |
| Widths 375, 768 and 1280 px | 5B-E01 to E07 (all three), 1C-E05 and 1E-E06 (375 px) | passed (resized desktop browser, not a phone) |
| NFR-08 demo availability with one `docker compose up --build` | not run | NOT VERIFIED (the user asked to keep the running Docker stack untouched) |

## 4. Not verified in this integration

- Docker Compose with the integrated code (no rebuild; the running stack still serves Slice 1B and its database `orderflow` was not migrated).
- Any manual walkthrough, the demo rehearsal, real phones or tablets, real offline devices, browsers other than Chromium.
- Screen-reader accessibility.

## 5. Data safety and Git checks

- `orderflow` and `orderflow_test` were never migrated, seeded or reset by the agent; every agent browser, migrate and seed step passed the `orderflow_e2e` guard, and unit and SQL runs used disposable databases that were dropped (name pattern and marker comment checked before each drop). `orderflow_test` is unchanged since 2026-11-29T01:23+05:00 (orders 253, users 269, audit 3166).
- Observation (2026-11-29T08:21+05:00, read-only): `orderflow` grew from 2 to 3 orders and from 367 to 371 audit events (users still 29). The new rows are two Owner sign-ins (02:13:18 and 02:14:41 UTC), two sign-ins of the Google shortcut customer (02:15:41 and 02:16:14 UTC) and one storefront order `OF-000003` with 3 items created at 02:16:13 UTC (07:16 +05:00), whose recipient name does not use the `E2E` prefix of the browser tests. These rows can only come through the running Docker app (its API is the only process using `orderflow`); the Docker API log shows a request about every 5 seconds since before this session, which suggests an open browser tab. The agent's processes did not target that app as far as the evidence shows, but the agent cannot prove who placed the order: a human must confirm. No existing row was changed or removed.
- Secret values from `~/orderflow-integration-work/e2e.env` found in commits since `pre-delivery-main`: 0 for each of the six; committed `.env` or key files: none; database URLs with credentials in added lines (outside `.env.example` and the compose file): 0.
- All 13 slice branches are at the tips recorded at their merges; 14 annotated tags exist (`pre-delivery-main` and 13 `integrated-*`); `integrated-S2C` points at `65f9b63`, the evidence commit right after the S2C merge `b74fabb` (see S2C.md). Remote refs unchanged (`origin/main` = `70b0a4a`); nothing pushed.

Gate 5 decision: PENDING. By: ____ Date: ____ Reason: ____
