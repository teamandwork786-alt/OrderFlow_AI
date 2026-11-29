# Slice 1A test evidence

Date: 2026-11-27
Branch: `slice/1A-sign-in`
Environment: Node 22.23.5, Docker 29.10, Docker Compose 5.8.0, PostgreSQL 16.

## Quality gate results

| Command or check | Actual result |
|---|---|
| `docker compose --env-file .env.example up --build -d` | Completed successfully. PostgreSQL, API, mock OIDC, and web reported healthy; the one-shot `migrate` service exited with code 0. |
| `ALLOW_DESTRUCTIVE_SEED=true npm run db:seed` | Completed successfully; upserted the Owner and six demo identities in the configured database. |
| `npm test` | Passed: 22 tests across 5 files. |
| `npm run test:sql` | Passed: 6 SQL tests. |
| `npm run test:e2e` | Passed: 10 browser tests, including all seven demo accounts and a newly created customer. |
| `npm run typecheck` | Passed. |
| `npm run lint` | Passed. |
| `npm run format:check` | Passed. |
| `npm run build` | Passed. Vite emitted non-fatal dependency bundler warnings. |
| `npm audit --omit=dev` | Passed; zero vulnerabilities found. |
| `git diff --check` | Passed. |

The test database was migrated from empty during the first test setup; subsequent Prisma deploys reported no pending migrations. The final Compose stack remains running. `docker compose down -v` was not run.

## Slice 1A cases

| Slice / Req | Test Type | Input / Condition | Expected Result | Actual Result | Pass / Fail |
|---|---|---|---|---|---|
| 1A-01 / Sc32 | F | Sign in as Owner, Admin, each staff profile, and both customers; read `/me`; sign out. | Seeded roles are preserved; staff land on `/orders`, customers on `/shop`; sign-out ends the session. | All seven demo sign-ins landed correctly; sign-out succeeded and `/me` returned 401. | PASS |
| 1A-02 / Sc32 | F | Create a new account through mock OIDC and sign in. | One customer role; `/me` returns the token name and customer permissions. | New-account E2E passed; provisioned as customer and landed on `/shop`. | PASS |
| 1A-03 / FR-05 | F | Call `/me` for Picker, Inspector, Full, Admin, and Owner. | Allowed steps are 1 to 2, 3 to 5, 1 to 5, none, and 1 to 5 respectively. | Returned checklist-step sets matched for every role. | PASS |
| 1A-04 / section 2.2 | F | Compare shared permission map and migrated database roles and grants. | Exact match; retired role and permission keys are absent. | Database/shared permission comparison passed. | PASS |
| 1A-05 / FR-14 | F | Call `/health` while PostgreSQL is available. | 200 healthy status with no connection details or secrets. | Returned 200 with app and database healthy; body contained no connection string or password. | PASS |
| 1A-06 / FR-13 | F | Commit an allowed audit event, then roll back another event. | Committed event remains; rolled-back event does not. | Event count increased on commit and remained unchanged after rollback. | PASS |
| 1A-07 / NFR-08 | F | Build and start Compose; run guarded seed. | PostgreSQL, migrate, API, mock OIDC, and web are available; demo identities exist. | Four long-running services healthy; migration exited 0; guarded seed completed. | PASS |
| 1A-08 / Sc28, FR-13 | N | Attempt an audit event with an unapproved `details` key. | Rejected by the per-event allowlist; no event stored. | Returned `VALIDATION_FAILED`; audit count was unchanged. | PASS |
| 1A-09 / Sc28 | N | Access `/me` without a session, with a tampered cookie, and after session expiry. | 401 `UNAUTHENTICATED`; no identity data returned. | Missing/tampered cookies returned 401; a valid session expired after 12 hours. | PASS |
| 1A-10 / NFR-04 | N | Sign out with missing, wrong, and another user's CSRF token, then the correct token. | Invalid tokens return 403 without ending the session; correct token succeeds. | Invalid attempts returned 403 and preserved the session; correct token returned 204. | PASS |
| 1A-11 / section 2.4 | N | Validate expired, wrong-audience, wrong-issuer, and bad-signature ID tokens; submit wrong callback state. | Rejected; no session or new user is created. | All four tokens were rejected; wrong state returned 401 with user count unchanged. | PASS |
| 1A-12 / Sc28 | N | Exercise every seeded role against every permission key. | API allows only the PRD matrix; Admin checklist permissions are denied by default. | All role/permission endpoint combinations matched the matrix; denied requests returned 403. | PASS |
| 1A-13 / Sc32 | N / SQL | Assign customer and staff roles in both directions through service and database. | Both mixed-role assignments are rejected. | Service checks and database exclusion trigger rejected both directions. | PASS |
| 1A-14 / Sc66 | N | Concurrently provision the same new OIDC subject twice. | Both operations succeed with one user and one customer role row. | Both returned the same user ID; exactly one user and customer role row existed. | PASS |
| 1A-15 / NFR-04 | N | Inspect session cookie, browser storage, and request logs after sign-in. | HttpOnly/SameSite set, Secure configurable, no token browser storage or PII in logs. | E2E cookie flags and empty local/session storage passed; captured API logs contained no identity data. | PASS |
| 1A-16 / section 2.4 | N | Customer opens `/orders` and calls a staff permission endpoint. | UI displays no-access; API returns 403. | No-access page and API `FORBIDDEN` response passed. | PASS |
| 1A-17 / Sc18 | SQL | UPDATE and DELETE audit rows as Owner and app; INSERT as app. | Updates/deletes are rejected; inserts are permitted. | Owner trigger and app privileges rejected modifications; app insert succeeded. | PASS |
| 1A-18 / section 8.5 | SQL | Check app SELECT/INSERT/UPDATE grants, forbidden privileges, and read-only base-table access. | App has only intended table/column access, no DELETE/TRUNCATE; RO cannot read base tables. | Allowed app operations succeeded; forbidden operations and RO base-table SELECT were rejected. | PASS |
| 1A-19 / section 8.3 | SQL | Insert two users with the same OIDC subject. | Second insert is rejected by uniqueness constraint. | Duplicate subject insert was rejected. | PASS |
| 1A-20 / section 8.3 | SQL | Apply `0001_identity` to an empty test database and deploy again. | Initial migration succeeds; subsequent deploy is a no-op. | Fresh migration succeeded; repeat deploy was a no-op with one completed migration record. | PASS |

## Customer sign-in mode follow-up

Date: 2026-11-27
Branch: `feat/customer-sign-in-modes`

| Command or check | Actual result |
|---|---|
| `npm run api:types` | Passed; regenerated the OpenAPI query types for `portal` and `mode`. |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run format:check` | Passed. |
| `npm test` | Passed: 34 tests across 6 files, including mode forwarding and mode-specific mock pages. |
| `npm run test:e2e` | Passed: 13 browser tests, including customer sign-in and sign-up screen routing. |
| `docker compose --env-file .env.example up --build -d mock-oidc api web` | Rebuilt successfully; API, mock OIDC, web, and PostgreSQL reported healthy. |

The customer CTA tests verify that Email, Google, and Apple use `portal=customer&mode=sign-in`, and account creation uses `portal=customer&mode=sign-up`. The mock issuer renders only the selected form; an omitted mode retains both forms. The internal staff portal remains unchanged.

---

# Slice 1B test evidence (customer places an order)

Date: 2026-11-27
Branch: `slice/1B-customer-order`
Environment label: **native run** (sandbox, 2 vCPU, Node 22.23.5, PostgreSQL 16.15 started natively, system Google Chrome for Playwright). Docker is not available in this sandbox, so the Docker Compose rebuild is **not verified** here and is listed as a human task below.
Method: tests were written first and run red (the SQL tests failed with `relation "orders" does not exist`, the API tests failed because the products table and routes were missing, the money test failed on the missing module), then the implementation was added.

## Quality gate results

| Command or check | Actual result |
|---|---|
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run format:check` | Passed. |
| `npm test` | Passed: 74 tests in 8 files (44 from Slice 1A, 25 API tests for 1B, 5 web money unit tests). |
| `npm run test:sql` | Passed: 17 tests in 2 files (6 from Slice 1A, 11 for 1B). |
| `npm run test:e2e` (system Chrome, API restarted first to reset the sign-in limiter) | Passed: 17 tests (14 from Slice 1A, 3 for 1B; the 1B journey test has six named steps). |
| Public product list latency (`GET /api/v1/storefront/products`, 8 products, 200 sequential requests, local) | p50 2.6 ms, p95 5.4 ms, max 41.4 ms. Local, single machine; this is not a load test. |

## Slice 1B cases

| Case / Scenario | Condition | Result |
|---|---|---|
| 1B-S01 | `0002_orders` exists; deploy twice | PASS: one completed migration record. |
| 1B-S02 | Order numbers unique `OF-NNNNNN`; set-once | PASS |
| 1B-S03 / Sc65 | `total = subtotal + delivery`; non-negative money | PASS |
| 1B-S04 | STOREFRONT needs customer and email; MANUAL has no customer; source set | PASS |
| 1B-S05 | Token format, unique, set-once; customer set-once | PASS |
| 1B-S06 | Lifecycle graph: all 8 allowed pairs succeed, every other pair is rejected | PASS |
| 1B-S07 | Item `line_total = unit_price x quantity`, quantity 1..20 | PASS |
| 1B-S08 | Checklist step 1..5, unique per order, completion flag consistent | PASS |
| 1B-S09 | `(actor, request_id)` unique | PASS |
| 1B-S10 | App role: insert and `FOR SHARE` read only; no UPDATE, DELETE or TRUNCATE; RO role has no base table access | PASS |
| 1B-S11 / Sc65 | Timestamp CHECKs (dispatch needs payment time and order, delivery needs dispatch and deliverer) | PASS |
| 1B-A01 | Public list hides `HIDDEN`, shows `OUT_OF_STOCK` | PASS |
| 1B-A02 / Sc1 | Order from server prices, 5 checklist rows, audit allowlist, token not returned | PASS |
| 1B-A03 | Anonymous create returns 401 | PASS |
| 1B-A04 | Missing or wrong CSRF returns 403 | PASS |
| 1B-A05 / Sc2 | Client prices and totals ignored | PASS |
| 1B-A06, A07 | `PRICE_CHANGED` with `current_total`, decimal comparison | PASS |
| 1B-A08 / Sc47 | Hidden, out-of-stock and unknown products return 422 with ids; nothing created | PASS |
| 1B-A09, A10 | 14 invalid bodies return 400; boundary values accepted | PASS |
| 1B-A11 to A15 | Idempotent replay, different payload 409, 5 concurrent duplicates create one order, no PII stored, failures not stored | PASS |
| 1B-A16 | Per-user rate limit (10 per hour), other users unaffected | PASS |
| 1B-A17 / Sc17 | `/my/orders` returns only own orders | PASS |
| 1B-A18, A19 | Foreign and unknown order number give an identical 404; customer DTO has no internal fields | PASS |
| 1B-A20 to A22 / Sc31 | 401 without session; staff roles get 403 on customer routes and on create; customer gets 403 on a staff permission | PASS |
| 1B-A23 / Sc37 (part) | No customer edit route after submission | PASS |
| 1B-A24 | Idempotency hash is a 64-character digest | PASS |
| 1B-A25 | A stored idempotency key with no readable order returns 409, not a server error | PASS |
| 1B-W01 | Client money helper (BigInt minor units) | PASS |
| 1B-E01 | Browse, filter, search, cm/in toggle, quick view, no internal wording | PASS |
| 1B-E07 | A bag line for a product that is no longer sold is removed with a notice | PASS |
| 1B-E02 to E06 | Bag survives reload, sign-in return to checkout, `PRICE_CHANGED` and `PRODUCT_UNAVAILABLE` messages (responses stubbed in the browser), single order on double click, awaiting-payment page with read-only address, other customer sees "Order not found", sign-out empties the bag | PASS |

## Not verified here (be explicit)

- Docker Compose rebuild with `--env-file .env.example` (human task; sandbox has no Docker). The grants file and migration were applied and re-applied natively through `npm run db:migrate`.
- Manual checkout in a real browser by a person, and a review of the drafted product descriptions.
- Scenario 37 second half (address request on another customer's order) belongs to Slice 4A by decision D12; 1B covers "no customer edit after submission".
- Web fonts: the sandbox is offline, so screenshots show the Georgia fallback. The Google Fonts link is in `index.html` with `display=swap`.
- The slide-out drawer and quick-view dialogs close with Escape and restore focus; they do not trap Tab focus. No assistive-technology testing was done.


Review follow-up (2026-11-27): after review against the latest GitHub branch, `lucide-react` was removed again (decision D2), stale bag lines are pruned, the bag Checkout control is a real disabled button when an item is unavailable, and `npm run db:generate` now runs before `typecheck`, `build`, `test` and `test:sql` so a stale Prisma client cannot cause type errors after pulling new models. Re-run results above are from this follow-up.

## Slice 1B local Compose run follow-up

Date: 2026-11-27
Branch: `S1B-Customer-order`
Environment: local Docker Compose, Node 22, PostgreSQL 16.

The initial browser run was against stale Slice 1A containers and an unseeded Compose database: the storefront endpoint returned 404 before rebuild, and the newly built endpoint returned an empty catalogue. After the user's approval, the current Slice 1B containers were rebuilt and the guarded seed was run against the configured local database.

| Command or check | Actual result |
|---|---|
| `docker compose --env-file .env.example up --build -d api web mock-oidc` | Completed; API, web, mock OIDC, and PostgreSQL reported healthy. |
| `ALLOW_DESTRUCTIVE_SEED=true node --env-file=.env.example --import tsx apps/api/scripts/seed.ts` | Completed; upserted the Owner, six demo identities, and eight catalogue products. |
| `GET http://localhost:3000/health` and `GET http://localhost:4000/health` | Both returned healthy status. |
| `GET http://localhost:3000/api/v1/storefront/products` | Returned HTTP 200 with all eight seeded products. |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | All passed. |
| `npm test` | Passed: 74 tests in 8 files. |
| `npm run test:sql` | Passed: 17 SQL tests in 2 files. |
| `npm run test:e2e` | Passed: 17 Playwright tests, including the storefront journey and customer-isolation coverage. |

This local Compose run supersedes the earlier note above that a Docker rebuild was not verified in the native sandbox. The human browser walkthrough and review of drafted product descriptions remain outstanding; no Accept decision is recorded.


---

# Slice 1C evidence

Date: 2026-11-28
Environment: native run in the agent sandbox (Node 22, PostgreSQL 16 started locally, Vite dev server, system Chrome). No Docker in this environment.
Method: the SQL and integration tests were written first; the SQL file was run before the migration existed and failed with `relation "email_outbox" does not exist` (7 of 7 failed), then passed after the migration.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npm run format:check` | Clean |
| `npm test` | 85 tests in 9 files passed |
| `npm run test:sql` | 24 tests in 3 files passed |
| `npm run test:e2e` (sandbox config using system Chrome) | 19 tests passed |

| Case | What it checks | Result |
|---|---|---|
| 1C-S01 to S07 | One row per order, FK, status and error-code CHECKs, column-level UPDATE grant, no DELETE or TRUNCATE, read-only role denied, FAILED is final | PASS |
| 1C-A01 / Sc36 | Exactly one `STORED` email created in the order transaction with order number, name and tracking link | PASS |
| 1C-A02 | No address, phone, note or price in subject or body | PASS |
| 1C-A03, A04 | Replay creates no second email; a refused order leaves no email | PASS |
| 1C-A05 / Sc36 | Delivery failure: order still 201, row `FAILED`, audit event without PII | PASS |
| 1C-A06, A07 | Owner and Admin read the outbox; 8 other roles 403; anonymous 401; paging and validation | PASS |
| 1C-A08 | Status link returns exactly the seven status fields | PASS |
| 1C-A09 | Wrong, missing, malformed token and unknown number give one identical 404 | PASS |
| 1C-A10 / Sc29 | Per-IP rate limit returns 429 | PASS |
| 1C-A11 | Audit allowlist rejects an extra key | PASS |
| 1C-E01 to E04 | Owner reads email in the browser, visitor opens the link, bad links show one message, Staff has no outbox | PASS |
| 1C-E05 | No horizontal overflow at 375 px on `/track` and the outbox | PASS |

## Not verified here (be explicit)

- Docker Compose rebuild (human task; no Docker in this environment). `docker-compose.yml` gained two variables for the API service.
- A person reading an outbox email by eye, and confirming the wording.
- The `Referrer-Policy: no-referrer` header for the web page itself: the Vite preview server cannot set per-route headers, so the page sets `<meta name="referrer">`; the API response header is tested.
- Gate decisions: none recorded.


---

# Slice 1D evidence

Date: 2026-11-28
Environment: native run in the agent sandbox (Node 22, PostgreSQL 16 started locally, Vite dev server, system Chrome). No Docker in this environment.
Method: the SQL and integration tests were written first and run against the code in this order: SQL file before the migration existed (failed on missing relations), then after it; integration tests after the routes existed.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check` on source, tests, API spec and config | Clean after `openapi.yaml` was reformatted |
| `npm test` | 103 tests in 10 files passed |
| `npm run test:sql` | 34 tests in 4 files passed |
| `npm run test:e2e` (sandbox config using system Chrome) | 21 tests passed |

| Case | What it checks | Result |
|---|---|---|
| 1D-S01 to S10 | Image CHECKs, unique names, grants, immutable columns, ten-active limit and concurrent insert race, read-only role denied, settings keys fixed, product grants | PASS |
| 1D-A01 to A04 | Product create and edit, SKU generated by the server, validation, role and CSRF checks, price edit leaves old orders unchanged | PASS |
| 1D-A05 to A12 | Formats, UUID names, 5 MB boundary, wrong content refused, count limits, metadata stripped, file removed when the database write fails, read-only serving with nosniff | PASS |
| 1D-A13 to A15 | Storefront photos and delivery charge, cross-product image id is 404, JSON body limit kept | PASS |
| 1D-A16 to A18 | Settings change with reason and audit, validation, new total after a charge change | PASS |
| 1D-E01 to E06 | Browser flows listed in `docs/slices/SLICE_1D_CONTEXT.md` | PASS |

Changes to earlier tests, with reasons:
- `1B-S10` asserted that the app role could not insert or update `products`. Slice 1D grants those rights on purpose, so the assertion now checks that DELETE and an update of `sku` are still refused.
- `1C-E01` now opens the Email outbox section by link, because Admin & Health opens on Products.
- Sign-in attempts per IP per 15 minutes is now `AUTH_RATE_LIMIT_PER_15_MIN` (code default 20, unchanged; local example value 200). A full browser run signs in more than 20 times and hit the limit before this change.

Run history, stated plainly: two earlier full browser runs failed because the first 1D spec runs left visible products in the local database (the storefront card count became 10). The spec now sets its product to Hidden at the end, and the leftover rows were hidden with a one-off update. The following runs passed. One run timed out on a sign-in step (the limiter above); it passed on a rerun and in the final full run.

## Not verified here (be explicit)

- Docker Compose rebuild with the new `UPLOAD_DIR` and volume (human task; no Docker in this environment).
- Camera capture on a real phone. The test only checks the `capture` and `accept` attributes and uploads a file through the gallery input.
- A person reviewing product descriptions, prices and the admin screens by eye at 375, 768 and 1280 px.
- Gate decisions: none recorded.


---

# Slice 1E evidence

Date: 2026-11-28
Environment: native run in the agent sandbox (Node 22.23, PostgreSQL 16.15 started locally, 2 CPU cores, Vite dev server, Chrome for Testing 153). No Docker in this environment.
Method: the SQL tests were run before the migration existed and failed (5 of 5); the API tests were run before the routes existed and 18 of the 22 then written failed; both sets passed after the implementation (a performance case was added afterwards).

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| Prettier check on source, tests, API spec and config | Clean |
| `npm test` | 126 tests in 12 files passed |
| `npm run test:sql` | 39 tests in 5 files passed |
| `npm run test:e2e` (sandbox config using system Chrome) | 22 passed, 1 skipped (the opt-in performance case) |

| Case | What it checks | Result |
|---|---|---|
| 1E-S01 to S05 | Generated digits-only phone column that cannot be written, indexes, reference only on manual orders (max 100), no later rewrite by the app role, read-only role denied | PASS |
| 1E-A01 / Sc6 | Staff never receive an unpaid order by list, name or number search, or detail (404) | PASS |
| 1E-A02, A03 | Awaiting payment and Cancelled views refused for staff (403) and available to Owner and Admin | PASS |
| 1E-A04 to A07 | Default Pending view, each view's lifecycle states, row fields, oldest-payment order, paging and total, 400 on bad input, order-number prefix and name search, never address or email, wildcards literal | PASS |
| 1E-A08 / Sc45 | Phone search matches only the full normalized number; partial, shifted and non-numeric values match nothing; unpaid orders still excluded | PASS |
| 1E-A09 / Sc45 | The typed number does not appear in any logger call | PASS |
| 1E-A10 / Sc45 | Phone search limited to 30 per minute per user (31st is 429); name search and other users unaffected | PASS |
| 1E-U01 / Sc45 | Phone guard refuses a caller without `order.address.read` | PASS |
| 1E-A11, A12 | Detail content (items, steps, address with permission, no email or token); malformed and unknown ids give the same 404; customer, anonymous and capability-only roles refused | PASS |
| 1E-A13 / Sc67 | Owner, Admin and Intake create a MANUAL order: no customer link, optional reference, `PENDING_PAYMENT`, five checklist rows, audit without PII | PASS |
| 1E-A14 to A17 | Server prices the order, `PRICE_CHANGED` carries the current total, replay returns the same order, different payload conflicts, staff profiles and anonymous refused, CSRF required, validation and unavailable products | PASS |
| 1E-A18 to A20 | Email optional (none gives no outbox row, one gives one), manual order visible to Owner and Admin only until paid, customer branch unchanged | PASS |
| 1E-A21 / Sc67 | Queue API with 100 seeded active orders: 40 requests, median 6 ms, p95 12 ms, max 14 ms (limit 1 s) | PASS |
| 1E-E01 to E06 | Browser: manual order entry, queue views and statuses, staff scope, detail, phone search needs the whole number and is not put in the address bar, keyboard, 375 px with no horizontal overflow | PASS |
| 1E-E07 / Sc67 | Opt-in run with `E2E_PERF=1`: first queue render with 100 synthetic active orders took 747 ms (limit 3 s). Dev server, system Chrome, one run | PASS (one run) |

Changes to earlier tests, with reasons:
- `1A-01` expected the text "Workspace arrives in a later slice" on the Orders page. Slice 1E replaces that placeholder with the queue, so the test now expects the Orders heading.

Notes:
- Cases that need `PAID` orders insert them as database fixtures until Slice 1F adds the payment path. The same cases are to be re-run in 1F.
- The browser tests create orders whose customer names start with `E2E` in the local development database, and the performance case adds 100 more when enabled. These are synthetic. Recreate the database volume to clear them.
- The performance figures come from this sandbox (2 cores, local PostgreSQL, no network hop) and are not a prediction for another machine.

## Not verified here (be explicit)

- Docker Compose rebuild (human task; no Docker in this environment). `docker-compose.yml` is unchanged in this slice.
- A person using the queue and the manual order form by eye at 375, 768 and 1280 px. The automated checks cover 375 px overflow and keyboard use only.
- Gate decisions: none recorded.


---

# Slice 1F evidence

Date: 2026-11-28
Environment: native run in the agent sandbox (Node 22.23, PostgreSQL 16.15 started locally, 2 CPU cores, Vite dev server, Chrome for Testing 153). No Docker in this environment.
Method: the 8 SQL tests were run before the migration existed and failed (8 of 8); the 19 API tests written first were run before the implementation and 18 of 19 failed (1F-A18 passed because the routes it expects to be absent did not exist yet). Both sets passed after the implementation. 1F-A20, the simulator tests and the browser spec were written after the implementation they check, not before.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npm run format:check` | Clean |
| `npm test` | 148 tests in 14 files passed |
| `npm run test:sql` | 47 tests in 6 files passed |
| `npm run test:e2e` (sandbox config using system Chrome) | 23 passed, 1 skipped (the opt-in performance case) |

| Case | What it checks | Result |
|---|---|---|
| 1F-S01 to S08 | Event uniqueness, status and reason rules, amount and currency form, one-time review and immutability, app role cannot change or delete events, payment columns all-or-none and set-once, app role limited to payment and lifecycle columns on orders, migration applied | PASS |
| 1F-A01 / Sc3 | A valid signed event for the exact total marks the order paid once: `PAID`, version 2, verification time set, one audit event | PASS |
| 1F-A02, A03 / Sc4 | Wrong, missing or malformed signature and a body changed after signing return 401 and store nothing | PASS |
| 1F-A04, A05 / Sc5 | Wrong amount or currency is stored as rejected and pays nothing; the same event id applies once and replays its stored result | PASS |
| 1F-A06 | Two simultaneous deliveries of one event apply it once | PASS |
| 1F-A07, A08 | Unknown order stored without an order link; signed but malformed payload returns 400 and stores nothing | PASS |
| 1F-A09 | Repeated bad signatures from one address are throttled (429) | PASS |
| 1F-A10 / Sc54 | An event for a paid or cancelled order is a payment issue for Owner only until reviewed; staff never see it; review needs `system.manage` and CSRF, is audited without personal data, and cannot be repeated | PASS |
| 1F-A11 | A rejected event on an unpaid order shows `PAYMENT_ISSUE`; a later valid payment settles it | PASS |
| 1F-A12 to A14 | Manual confirmation: method and reference stored, audit has no reference, staff see method but not reference; idempotent replay; different payload under a used id conflicts; stale version and unpayable orders conflict | PASS |
| 1F-A15, A16 | Only `payment.confirm` holders can confirm, with CSRF; card numbers, empty, oversized references and unknown methods are refused | PASS |
| 1F-A17 | A webhook and a manual confirmation racing for one order: exactly one wins, version 2 | PASS |
| 1F-A18 / Sc30 | With the adapter unset, the webhook and the demo pay routes answer 404 | PASS |
| 1F-A19 | A customer pays their own order through the demo route; another customer gets 404; staff get 403; the checkout link appears and then goes away; a second pay is refused with 409 | PASS |
| 1F-A20 | A real checkout order is invisible to staff until the webhook pays it, then appears as Verified by gateway | PASS |
| 1F-U01, U02 | The simulator signs exactly like the adapter and builds each fixture | PASS |
| 1F-E01 to E06 | Browser: sign in, order, Pay now, demo page, order shows paid; Owner and staff views; manual confirmation (a card number is refused, a receipt reference works, Enter submits); payment issue and its review; 375 px pages without sideways scrolling | PASS |

Simulator run against the live API (five synthetic orders named `SIM ...`, total PKR 1500.50 each, `npm run payment:simulate`):

| Fixture | Expected | Actual |
|---|---|---|
| valid | 200 APPLIED | 200 APPLIED, order `PAID`, version 2 |
| tampered | 401 INVALID_SIGNATURE | 401 INVALID_SIGNATURE, order unchanged |
| mismatch | 200 REJECTED AMOUNT_MISMATCH | 200 REJECTED AMOUNT_MISMATCH, order unchanged |
| wrong-currency | 200 REJECTED CURRENCY_MISMATCH | 200 REJECTED CURRENCY_MISMATCH, order unchanged |
| duplicate | 200 APPLIED twice | 200 APPLIED twice, order `PAID`, version 2 |
| any, with `PAYMENT_ADAPTER` empty | Refuses to run | "Refusing to run: PAYMENT_ADAPTER is not mock." |

Changes to earlier tests, with reasons:
- None. The first full run after adding `payment_url` failed 1B-A19 (a `payment` field in the customer view), so the field was renamed `checkout_url` instead of changing that test.

Run history, stated plainly: the first browser run of 1F-E06 failed at 375 px because the payment events table made the page 44 px wider than the screen. Wide tables now scroll inside their own box (`.table-scroll`), and the run passed.

Notes:
- The queue and detail now read the payment events with an extra per-row check for Owner and Admin. 1E-A21 (queue API timing) ran as part of `npm test` and stayed under its 1 s limit, but this run did not record new figures; the opt-in browser case 1E-E07 was not re-run in this slice.
- The browser tests and the simulator run create synthetic orders (names starting `E2E` or `SIM`) in the local development database. Recreate the database volume to clear them.
- `PAYMENT_WEBHOOK_SECRET` in `.env.example` is a local demo placeholder, not a secret.

## Not verified here (be explicit)

- Docker Compose rebuild with the new payment settings (human task; no Docker in this environment).
- A person paying on the demo page and confirming a payment by eye at 375, 768 and 1280 px. The automated checks cover 375 px overflow and keyboard submit only.
- Any real payment provider. Only the mock adapter exists.
- Gate decisions: none recorded.
- Record Gate 2 to 4 and the decision in `plan.md` sections 9 and 10.



---

# Slice 2A evidence

Date: 2026-11-28
Environment: native run in the agent sandbox (Node 22.23, PostgreSQL 16.15 started locally, 2 CPU cores, Vite dev server, Chrome for Testing 153). No Docker in this environment.
Method: the 6 SQL tests and the 13 API tests were written first and run before the implementation (all failed for the missing migration or routes), then passed after it. The browser spec was written after the screens it checks.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 161 passed in 15 files (148 before this slice plus 13 new) |
| `npm run test:sql` | 53 passed in 7 files (47 before plus 6 new) |
| Playwright (`checklist.spec.ts`, then the whole suite) | Whole suite 24 passed, 1 skipped (the opt-in 1E-E07 performance case) |

| Test | What it proves | Result |
|---|---|---|
| 2A-S01 to S06 / Sc18 | `order_notes` cannot be updated, deleted or truncated even by the owner role; body rules; epoch only increases; app role limited to three checklist columns; staff-mode setting seeded false; migration and index present | PASS |
| 2A-A01 / Sc7 | Steps in order; only the latest undone; step 1 moves `PAID` and `PREPARING`; the three error codes | PASS |
| 2A-A02 / Sc33 | Each profile can do only its steps; undo needs permission for that step | PASS |
| 2A-A03 / Sc64 | Admin staff mode is off by default; only Owner can change it; reason required; CSRF; audit holds old, new and reason; `/me` reflects it | PASS |
| 2A-A04 to A08 | Lifecycle guards, scope as 404, stale epoch, idempotent replay and conflict, simultaneous completion gives one winner, authentication and validation, detail fields | PASS |
| 2A-A09, A10 / Sc63 | All staff profiles add notes; audit never holds the text; 500 character limit; scope; idempotency | PASS |
| 2A-A11 | Timeline content and order; no contact details; payment problems Owner and Admin only | PASS |
| 2A-A12, A13 / Sc46 | `SLA_OVERDUE` and the `reason` filter; attention counts differ by role | PASS |
| 2A-E01 to E07 / Sc44 | Browser: checklist behaviour per profile, notes, timeline, keyboard completion, Admin staff mode, attention chips, 375 / 768 / 1280 px without sideways scrolling | PASS |

Changes to earlier tests, with reasons:
- None. The first full browser run after the new screens failed three older cases (1D-E01, 1F-E01 to E06, 1B-E01). Causes: a second field labelled "Reason for the change" on the Settings page, the new Needs attention chip repeating the text "Payment issue", and a synthetic product left active by the failed 1D run. The new screens were changed (label "Reason for changing Admin staff mode", chip "Payments to review", no duplicate payment badge on queue rows), the leftover synthetic product was hidden, and the whole suite then passed. No earlier test was edited.

Run history, stated plainly: the first runs of 2A-E01 to E07 failed for my own mistakes (a per-test timeout too short for nine sign-ins; the step split written as 1 to 3 and 4 to 5 instead of the PRD's 1 to 2 and 3 to 5; two locators matching more than one element). The UI label that said which profile a step needs was corrected as well. The final run passed.

Notes:
- The browser tests create orders (customer names starting `E2E`) and toggle Admin staff mode on and then off in the local development database. Recreate the database volume to clear them.
- A web unit test for the Needs attention component was not written; it is covered through the browser spec only.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0007_checklist_notes` migration inside the containers (human task; no Docker here). The migration was applied natively with `npm run db:migrate`.
- A person trying each staff profile by hand on a desktop and a phone. The automated checks cover 375, 768 and 1280 px overflow and keyboard completion only.
- Gate decisions: none recorded.


---

# Slice 2B evidence

Date: 2026-11-28
Environment: native run in the agent sandbox (Node 22.23, PostgreSQL 16.15 started locally, 2 CPU cores, Vite dev server, Chrome for Testing 153). No Docker in this environment.
Method: the 8 SQL tests and the 12 API tests were written first and run before the migration and service existed (all failed), then passed after. The browser spec was written after the screens.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 173 passed in 16 files (161 before this slice plus 12 new) |
| `npm run test:sql` | 61 passed in 8 files (53 before plus 8 new) |
| Playwright (whole suite) | 25 passed, 1 skipped (the opt-in 1E-E07 performance case) |

| Test | What it proves | Result |
|---|---|---|
| 2B-S01 / Sc13 | Tracking numbers of 5 and 31 characters, spaces, underscores and dots are refused by the database; 6, 30, digits-only and hyphens are accepted | PASS |
| 2B-S02, S03 / Sc9, Sc12 | A dispatch row needs a `PREPARING` order with five complete steps (also for the app role); a second row for an order is refused | PASS |
| 2B-S04 | Dispatches cannot be updated, deleted or truncated even by the owner role; the app role can only read and insert; the read-only role is denied | PASS |
| 2B-S05, S06 / Sc16 | Order number, public token, creation time, payment, dispatch and delivery times, delivered_by and tracking number cannot change once set; a delivered order cannot go back | PASS |
| 2B-S07 / Sc8 | The checklist cannot change after dispatch (database) | PASS |
| 2B-A01 / Sc9 | A fully checked order dispatches once; version, tracking number, dispatch row, audit event and trimming checked | PASS |
| 2B-A02 | Wrong lifecycle, four steps, cancelled, already dispatched and unpaid orders all fail with their own code and change nothing | PASS |
| 2B-A03 | Anonymous 401; staff, report and customer roles 403; no CSRF 403; unknown or malformed id 404; Admin and the dispatch capability succeed | PASS |
| 2B-A04 / Sc10 | Stale `expected_version` returns 409 and writes nothing | PASS |
| 2B-A05 / Sc11 | Same request id replays; different payload under it is `IDEMPOTENCY_CONFLICT`; a new request id after success is `ALREADY_DISPATCHED` | PASS |
| 2B-A06 / Sc12 | Two simultaneous dispatches: one 200, one 409; one dispatch row, one audit event | PASS |
| 2B-A07 / Sc13 | Boundaries 5, 6, 30, 31, punctuation, blank, long courier and missing request id | PASS |
| 2B-A08 / Sc8 | Checklist complete and undo return 409 after dispatch | PASS |
| 2B-A09, A10 / Sc14 | Delivery once; replay and repeat return the same result with one audit event and one note; preconditions, permissions, stale version, 201-character note | PASS |
| 2B-A11, A12 | Timeline entries and order; exact, case-sensitive tracking search in the right view; customer My order and status link show the tracking number only after dispatch | PASS |
| 2B-E01 to E08 | Browser: customer pays; Full staff finish the checklist and cannot dispatch; invalid numbers keep the button disabled; dialog wording, initial focus, Escape and Go back; dispatch; locked checklist; tracking search; customer sees the tracking number and statuses; delivery with a note; 375 / 768 / 1280 px | PASS |

Changes to earlier tests, with reasons:
- 1B-A19 (customer order view has no internal fields): the word "tracking" was removed from its list of forbidden words, and a check that `tracking_number` is null before dispatch was added. Reason: `plan.md` requires the tracking number in the customer's My order view from this slice, and the field name contains that word. All other forbidden words are unchanged.

Run history, stated plainly: the first browser run failed at the customer step because my spec looked for the label "Dispatched" where My order says "On its way". The second run timed out because the spec clicked a "Back to the queue" link that is not shown in the split-pane layout; the spec now navigates to `/orders` instead. The third run passed. The first SQL run failed on fixtures that did not satisfy the existing checklist completion constraint; the fixtures were corrected.

Notes:
- The browser tests create synthetic orders (customer names starting `E2E`) in the local development database. Recreate the database volume to clear them.
- The 375 / 768 / 1280 px check covers the finished (delivered) order panel. The confirmation dialog itself was checked at the default 1280 px width only.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0008_dispatch` migration inside the containers (human task; no Docker here). The migration was applied natively with `npm run db:migrate`.
- A person dispatching and delivering an order by eye on a desktop and a phone.
- Gate decisions: none recorded.


---

# Slice 2C: Offline mode

Branch `slice/2C-offline` (local sandbox; not pushed). Migration `0009_offline`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker).

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 209 passed in 18 files (173 before this slice plus 16 API and 20 web unit) |
| `npm run test:sql` | 65 passed in 9 files (61 before plus 4 new) |
| Playwright (whole suite) | 26 passed, 1 skipped (the opt-in 1E-E07 performance case) |

| Test | What it proves | Result |
|---|---|---|
| 2C-S01 to S04 | `is_offline` and device time rules, override seeded off, reviews insert-only and immutable even for the owner role, migration recorded | PASS |
| 2C-A01 to A16 | Offline sync: replay order, idempotency, per-item transactions, reset epoch, permissions at sync, dispatch only for Owner or Admin with the override on, audit without personal data, guards, Owner-only override with reason, conflict group, review once | PASS |
| Web unit tests (20) | Queue, cache, connectivity and sync client rules | PASS |
| 2C-E01 to E10 | Browser with the network cut (see `docs/slices/SLICE_2C_CONTEXT.md`) | PASS |

Changes to earlier tests, with reasons:
- No assertion of an earlier test was weakened. The admin pages gained tabs (Products, Settings, Offline sync issues, Email outbox) and the app gained an offline banner; the earlier browser specs still passed unchanged.

Run history, stated plainly:
- SQL and API: a review route returned 500 because `SELECT ... FOR SHARE` on `audit_events` needs UPDATE privilege; the lock was removed (the primary key on `offline_conflict_reviews` already prevents a double review). A SQL test that inserted a rejection event with empty details polluted the conflict list; it now uses a different event type, and the list also requires an `order_id` in the details. A count of `SETTING_CHANGED` events is compared relatively because the test database persists.
- Browser, offline spec: the first run timed out because a helper clicked a button that did not exist when the override was already off (the helper now checks the current state). The second run found that only the oldest 50 pending orders were cached on a database with many orders; the cache now loads the most recent orders. The third and fourth runs hit the order creation limit (10 an hour per user) because of my repeated runs; the spec now splits its four orders between the Owner and an Admin, and restarting the API resets the in-memory limiter. Further spec fixes: the E02 expectation was wrong (every staff profile that reads orders also has `order.address.read`, so the address is kept; the unit tests cover the no-permission case), the cache must be freshly synchronised before the device goes offline (stale cache in E06), and the override must be off for the Owner to see the alert in the responsive step. The last offline run and the full suite then passed. An earlier full-suite run showed three failures in 1E, 1F and the offline setup, all caused by the order creation limit; after restarting the API the whole suite passed.
- Packages: `vite-plugin-pwa` and `idb-keyval` are used. `@tanstack/react-query-persist-client` and `@tanstack/query-async-storage-persister` were installed and then removed because the offline cache has its own IndexedDB store (see `docs/proposed-changes.md`).

Notes:
- The browser tests create synthetic orders (customer names starting `E2E`) in the local development database. Recreate the database volume to clear them.
- The responsive check (375 and 768 px) covers the offline banner, the alert and the Offline sync issues page. The 1280 px layout is the default of the other browser tests.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0009_offline` migration inside the containers (human task; no Docker here). The migration was applied natively with `npm run db:migrate`.
- A real phone or tablet in airplane mode. The browser tests cut the network with the browser's offline switch in desktop Chrome, which is not the same as a device losing its radio.
- Service worker behaviour on a production build served over HTTPS (the browser tests ran against the dev server).
- Gate decisions: none recorded.


---

# Slice 3: Stock availability requests

Branch `slice/3-stock-requests` (local sandbox; not pushed). Migration `0010_stock_requests`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker).

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 227 passed in 20 files (209 before this slice plus 15 API and 3 web unit) |
| `npm run test:sql` | 72 passed in 10 files (65 before plus 7 new) |
| Playwright (whole suite) | 27 passed, 1 skipped (the opt-in 1E-E07 performance case) |

| Test | What it proves | Result |
|---|---|---|
| 3-S01 to S07 | One pending request per product; CHECKs; status moves only from `PENDING`, other columns set once; no delete or truncate even for the owner role; grants; setting seeded; migration recorded | PASS |
| 3-A01 to A15 | Permissions per role; hold and `PRODUCT_UNAVAILABLE`; replay and conflict; expiry and `EXPIRED` on the next report; approve, decline, lapsed review; validation; list views; `STOCK_ISSUE`; order lines; checkout versus report; settings; audit without text; no leak to customers | PASS |
| 3-U01 to U03 | Storefront wording | PASS |
| 3-E01 to E09 | Browser flow described in `docs/slices/SLICE_3_CONTEXT.md` | PASS |

Changes to earlier tests, with reasons:
- None. The staff order item shape gained `product_id` and `stock_state`, and `/settings` gained `stock_hold_hours`; no earlier assertion needed to change.

Run history, stated plainly:
- SQL and API tests passed on the first run after the implementation.
- The first browser run failed because the report button's accessible name contained a stray space (the text and a visually hidden span); the button now has an explicit label. The second run failed because the order line refreshes at once after a report and shows "Held: report waiting for review" in place of the success message; the spec now checks that. The third run passed.
- A full-suite run then failed in the older storefront test that counts exactly 8 products: my browser spec had left its product visible in the development database. The spec now hides its product at the end, and the leftovers were hidden with an update on synthetic rows. Two further full runs failed at order creation (1F, offline and stock setups) because the Owner's order creation limit (10 an hour) was used up by repeated runs; restarting the API resets it, and the final full run passed (27 passed, 1 skipped).
- "Moving the clock" is done by inserting a request whose `created_at` and `expires_at` are in the past with the owner role, because `expires_at` is set once and cannot be changed after insert. No fake timers were used.
- The serialization test (3-A12) runs a checkout and a report at the same moment on four fresh products. It proves the outcome (the report always succeeds, an order that won the race is kept, any later order is refused), not the order in which the database took the locks.

Notes:
- The browser and API tests create synthetic products and orders (names starting `E2E` or `Stock`) in the local databases. Recreate the database volume to clear them.
- The 375 and 768 px check covers the Stock requests page. The order line column was checked at 1280 px only.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0010_stock_requests` migration inside the containers (human task; no Docker here). The migration was applied natively with `npm run db:migrate`.
- A person reporting and reviewing a product by eye on a phone.
- Gate decisions: none recorded.


# Slice 4A: Address change requests

Branch `slice/4A-address-requests` (local sandbox; not pushed). Migration `0011_address_requests`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker).

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 244 passed in 22 files (includes 14 new API cases and the new web unit cases) |
| `npm run test:sql` | 80 passed in 11 files (72 before plus 8 new) |
| Playwright (whole suite) | 28 passed, 1 skipped (the opt-in 1E-E07 performance case). The 4A spec was run again alone after the `/help/address-change` step was added: 1 passed |

| Test | What it proves | Result |
|---|---|---|
| 4A-S01 to S08 | One open request per order; CHECKs; immutable proposal and status graph; window and lifecycle refusal at filing; derived flag cannot be written directly; address guard; dispatch refused while open; revisions append-only, grants, setting and migration recorded | PASS |
| 4A-A01 to A14 | Filing, replay, second-request refusal; ownership, roles, CSRF, validation; window and lifecycle; staff hold across list, search, detail, checklist and dispatch; apply with and without steps done; decline; one-open-request rules; dispatched order; offline queue after a reset; request versus checklist action concurrency; Owner and Admin lists; customer view; the setting | PASS |
| 4A-U01 to U03 | Address form rules and fixed wording | PASS |
| 4A-E01 to E06 | Browser flow described in `docs/slices/SLICE_4A_CONTEXT.md`, including keyboard apply and 375, 768 and 1280 px | PASS |

Changes to earlier tests, with reasons:
- `2A-S03` (checklist SQL): the app role now holds `UPDATE (checklist_epoch)` on `orders`, because applying an address change increases the epoch. The test still proves the guard refuses a decrease.
- `1F-S07` (payments SQL): `delivery_address` is no longer a permission error for the app role; the guard trigger now refuses the write with "only by applying an open address change request". The test checks that message.
- `1D-A17` (catalogue API): the "unknown setting" example was `address_change_window_hours`, which is now a real setting; it uses `refund_window_days` (a Slice 5A key) instead.

Run history, stated plainly:
- The sandbox PostgreSQL data directory came back empty after a pause. The cluster was started again, the owner role and databases were recreated with `docker/postgres/init.sql`, and `npm run db:migrate` and `ALLOW_DESTRUCTIVE_SEED=true npm run db:seed` were run. All counts above were produced after that rebuild.
- During development the SQL and API tests needed several fixes to the tests themselves (parameter casts, a trigger that fires before a CHECK, leftover synthetic open requests crowding the Owner list). One defect was in the product code, found by 4A-A11: a checklist action that committed just before a request returned 404 on its own post-commit read. The checklist and dispatch modules now read the detail with the held orders included.
- In the first full `npm test` after the database rebuild, `1E-A11` failed once. Three consecutive reruns passed. The cause was not investigated further; it is recorded here rather than hidden.
- The first browser run of the 4A spec failed in its setup (the staff queue does not list an unpaid customer order). The spec now pays through the demo gateway page, as the 1F spec does. After that it passed on the first run, and again after the help-page step was added.
- 4A-A11 does not assert timestamp order between a request and an action (a transaction start time is not its commit order). It asserts that the outcome is consistent: either the action is kept and the request sees its steps, or the action is refused.

Notes:
- The browser and API tests create synthetic customers' orders and requests (customer A, address text such as "Flat 9, Block C, Clifton, Karachi") in the local databases. Recreate the database volume to clear them.
- The order creation limit (10 an hour per user) applies to repeated browser runs; restart the API to reset it.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0011_address_requests` migration inside the containers (human task; no Docker here). Migrations 0010 and 0011 were applied natively with `npm run db:migrate`.
- A person checking the review screen by eye with a real-looking Pakistani address and on a phone (plan human task).
- Gate decisions: none recorded.

# Slice 4B: Order cancellation

Branch `slice/4B-cancellation` (local sandbox; not pushed). Migration `0012_cancellation`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker).

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 254 passed in 24 files |
| `npm run test:sql` | 84 passed in 12 files (80 before plus 4 new) |
| Playwright (whole suite) | 29 passed, 1 skipped (the opt-in 1E-E07 performance case). The 4B spec was also run alone: 1 passed |

| Test | What it proves | Result |
|---|---|---|
| 4B-S01 to S04 | CHECK ties CANCELLED to a reason and a time; the two fields are set once and cannot be rewritten; the app role holds only the column grants it needs; migration recorded | PASS |
| 4B-A01 to A08 | Cancel from PENDING_PAYMENT, PAID and PREPARING; replay with the same request id; version conflict; refusal from other statuses; roles and CSRF; reason rules; an open address request is voided in the same transaction; staff and customer views; audit holds no reason text | PASS |
| 4B-U01 to U02 | Cancel form rules and request id handling in the web controller | PASS |
| 4B-E01 to E07 | Browser flow described in `docs/slices/SLICE_4B_CONTEXT.md`: dialog, required reason, keyboard use, what staff and the customer see afterwards, 375, 768 and 1280 px | PASS |

Changes to earlier tests, with reasons:
- Fixtures that insert CANCELLED orders directly now also write `cancelled_at` and `cancellation_reason`, because the new CHECK requires them. Files: `address-requests.integration.test.ts`, `sql/address-requests.test.ts`, `checklist.integration.test.ts`, `staff-orders.integration.test.ts`, `payments.integration.test.ts`, `offline.integration.test.ts`, `dispatch.integration.test.ts`, `sql/orders-constraints.test.ts` (1B-S06). The behaviour they test is unchanged.
- `3-A09` (stock API) now declines leftover pending requests from earlier runs at its start. The shared test database had 155 pending requests, more than one page, so the case could not see its own request.
- `1D-E05b` (catalogue browser spec) now waits for the edit form to close before it checks the product is hidden. See run history.

Run history, stated plainly:
- The first 4B browser runs failed in the spec itself: a wrong Tab count in the keyboard step, and staff cannot find a cancelled order in their queue (there is no cancelled list for staff), so the spec opens it through its direct link. After those fixes the spec passed.
- The first full Playwright run ended with 28 passed, 1 skipped, 1 failed: `1B-E01` expected 8 storefront products and saw 9. Cause: the catalogue spec created a synthetic product ("E2E Garland ...") and its cleanup step saw the text "Hidden (not listed)" from the form's option list before the save had finished, so the product stayed AVAILABLE. The leftover product was hidden in the local database, the cleanup step was fixed, and the whole suite was run again: 29 passed, 1 skipped.
- 4B-A05 first expected NO_OPEN_ADDRESS_REQUEST for an apply after a cancel; the real and correct answer is INVALID_LIFECYCLE, so the assertion was changed.

Notes:
- Browser and API tests create synthetic orders, cancellations and reasons in the local databases. Recreate the database volume to clear them.
- The order creation limit (10 an hour per user) applies to repeated browser runs; restart the API to reset it.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0012_cancellation` migration inside the containers (human task; no Docker here). Migrations 0010 to 0012 were applied natively with `npm run db:migrate`.
- A person cancelling an unpaid and a paid order by hand on desktop and phone, and judging the dialog wording (plan human task).
- Gate decisions: none recorded.

# Slice 5A: Refund applications

Branch `slice/5A-refunds` (local sandbox; not pushed). Migration `0013_refunds`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker).

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 268 passed in 26 files (14 new: 11 API, 3 web unit) |
| `npm run test:sql` | 90 passed in 13 files (84 before plus 6 new) |
| Playwright (whole suite) | 30 passed, 1 skipped (the opt-in 1E-E07 performance case). The 5A spec was also run alone: 1 passed |

| Test | What it proves | Result |
|---|---|---|
| 5A-S01 to S06 | Eligibility trigger and the order's customer; CHECKs and one open application per order; status graph, set-once columns, amount limits; the paid-outside rules (only while approved, once, all fields, at most the total, no account numbers); line rules, append-only and no delete or truncate; grants, read-only role without access, migration recorded | PASS |
| 5A-A01 to A11 | Submit for dispatched, delivered and cancelled orders with the order unchanged, replay and conflicting replay; ineligible orders and scope (404 for hidden orders); roles and CSRF; validation; one open application per order, also for two at once; list views; review graph, typed amounts, replay, closing keeps amounts and note; paid-outside refusals, once, label, no status change, concurrent attempts; declined cannot be marked paid; timeline without amounts and order line ids; source check that no money-moving path exists | PASS |
| 5A-U01 to U03 | Request shapes, the account-number rule, form helpers match the server, exact fixed wording, no status reads as a refund | PASS |
| 5A-E01 to E08 | Browser flow described in `docs/slices/SLICE_5A_CONTEXT.md`: a real order taken to delivered, staff record from the order, Owner review and manual approval, paid outside with refusals, close, second application declined, keyboard use, customers see nothing, 375, 768 and 1280 px | PASS |

Changes to earlier tests, with reasons:
- `2C-A14` (offline API): marks rejected offline items left unreviewed by earlier runs as reviewed before it counts. The shared test database had grown past one page of them, so the new item was not in the first 100 rows. Found when the full `npm test` ran for this slice; unrelated to the refund code.
- `1D-E05b` (catalogue browser spec): waits for the edit form to close before checking the product is hidden. See run history in the Slice 4B section.

Run history, stated plainly:
- The first `npm test` for this slice had 1 failure, `2C-A14`, for the leftover-data reason above. After the test fix it passed twice alone and the whole suite passed (268).
- SQL tests: two assertions in the first draft were wrong (an UPDATE to an unknown status is stopped by the status graph trigger before the CHECK; the CHECK is exercised through an INSERT; a test that tried to change an order status through the app role hit the lifecycle trigger rather than a permission error). Both were corrected in the tests.
- API test 5A-A07 first expected the wrong error code for an amount with three decimals (the request schema refuses it before the module sees it). The expectation was corrected.
- The first browser run of the 5A spec passed. In the next whole-suite run it failed in step 5A-E07 because the spec reused the fixed text "Second claim" that an earlier run had left in the dev database; the text now includes the run's tag.
- A later whole-suite run failed 3 older specs (`1F-E01`, `3-E01`, `1B-E01`). Cause: the order-creation limit (10 an hour per customer, in memory) was reached after several runs in a row, which broke `3-E01` midway and left its synthetic product visible, which then made `1B-E01` count 9 products. Restarting the API, hiding the leftover product and running the whole suite once more gave 30 passed, 1 skipped.

Notes:
- The browser and API tests create synthetic orders, refund applications and typed amounts in the local databases. Recreate the database volume to clear them. The paid-outside references used are plain text such as "Cash given at the shop".
- Repeated browser runs hit the order creation limit; restart the API to reset it.

## Not verified here (be explicit)

- Docker Compose rebuild and the `0013_refunds` migration inside the containers (human task; no Docker here). Migrations 0010 to 0013 were applied natively with `npm run db:migrate`.
- A person recording and reviewing an application by hand on a desktop and a phone, and judging the wording and the fixed label (plan human task).
- Gate decisions: none recorded.

# Slice 5B: Dispatch performance report and demo path

Branch `slice/5B-reports` (local sandbox; not pushed). Migration `0014_reporting_views`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker). The analytics service ran as a local process; the browser tests ran in the system Chrome.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean (now includes `apps/analytics`) |
| `npx prettier --check .` | Clean |
| `npm test` | 294 passed in 29 files (26 new: 11 analytics, 8 API, 7 web unit; one earlier test adjusted) |
| `npm run test:sql` | 99 passed in 14 files (90 before plus 9 new) |
| Playwright (whole suite) | 31 passed, 1 skipped (the opt-in 1E-E07 performance case). The 5B spec was also run alone: 1 passed |

| Test | What it proves | Result |
|---|---|---|
| 5B-S01 to S09 | Read-only role reads the four views and no base table; cannot write, delete, truncate, create or use a sequence; no personal, payment or note column in any view; security barrier and owner; `SELECT` on the views only; app role cannot read the views; offline flag; refund view | PASS |
| 5B-A01 to A11 | Secret refusal and constant-length comparison inputs; no CORS or cookie; bad ranges; empty range; every report definition on a known set of orders; Karachi day edges; negative duration on temporary tables; day, Monday-week and month buckets; Today; refund applicants without personal data; source scan | PASS |
| 5B-R01 to R08 | `report.view` enforced with no call to analytics for anyone refused; secret and correlation id forwarded, no cookie; secret never returned; validation before forwarding; Today forwards no dates; 502 and 503; analytics refuses a wrong secret; no SQL or view name in the API | PASS |
| 5B-U01 to U07 | Duration and excluded wording, range check, Karachi time, request schemas, fixed label | PASS |
| 5B-E01 to E07 | Browser flow in `docs/slices/SLICE_5B_CONTEXT.md`: the demo path (scenario 68) ending in the Reports page; empty range; grouping; bad range; keyboard; 375, 768 and 1280 px; who sees Reports | PASS |

Changes to earlier tests, with reasons:
- `5A-A11` (refund source scan): said no other route file may mention refunds. The new read-only report route lists refund applicants, so the scan now allows `reports.ts` and checks that it declares only GET routes.

Run history, stated plainly:
- First run of the analytics tests: 3 of 11 failed. Two were test defects (a dispatch insert whose `$1` was used as both a uuid and text, so Postgres refused the parameter types; and a source-scan regex that was case-insensitive and matched the variable name `truncated`). The third failure was the same regex on the word "from" in a comment. All three were fixed in the tests; the service code was not changed.
- First run of the web unit tests: 2 failures. One found a real defect in `rangeProblem`, which accepted 30 February (JavaScript rolls the date over); the check now compares the round trip. The other was a test off by one (1 January 2026 to 1 January 2027 is 366 days, which is allowed); the test now uses 2 January 2027.
- First browser run of the 5B spec: steps E01 to E05 passed and E06 failed because a native date input has inner day, month and year fields, so one Tab does not move to the next control. The step now tests the grouping buttons and the form submit by keyboard. The second run passed.
- The first whole `npm test` after the slice had 1 failure, `5A-A11`, for the reason above. After the fix the whole suite passed (294).
- The whole browser suite was run once after restarting the API (order creation limit) and hiding no leftover products (none were visible): 31 passed, 1 skipped.

Notes:
- The tests create synthetic orders, dispatches and refund applications in the local databases. Analytics tests use a random window of days in the year 2200 or later so repeated runs do not mix. Recreate the database volume to clear them.
- Report durations in the tests are exact because the test sets the timestamps directly.

## Not verified here (be explicit)

- Docker Compose build of the `analytics` image, the compose service starting with no host port, and migration `0014_reporting_views` in containers (human task; no Docker here). Migration 0014 was applied natively with `npm run db:migrate`.
- A person rehearsing the demo path by hand on a desktop and a phone, and reading the report wording (plan human task). The browser test is a smoke test with mock data, not that rehearsal.
- Gate decisions: none recorded.

# Slice 5C: Users, roles and Admin & Health

Branch `slice/5C-admin-health` (local sandbox; not pushed). Migration `0015_role_revocation`. Run on 2026-11-28 in the sandbox against native PostgreSQL 16 (no Docker). The browser tests ran in the system Chrome.

| Command | Result |
|---|---|
| `npm run lint` | Clean |
| `npm run typecheck` | Clean |
| `npx prettier --check .` | Clean |
| `npm test` | 310 passed in 31 files (16 new: 11 API, 5 web unit) |
| `npm run test:sql` | 106 passed in 15 files (99 before plus 7 new) |
| Playwright (whole suite) | 32 passed, 1 skipped (the opt-in 1E-E07 performance case). The 5C spec was also run alone: 1 passed |

| Test | What it proves | Result |
|---|---|---|
| 5C-S01 to S07 | App role cannot delete or truncate `user_roles`; the function removes one pair; the read-only role cannot run it; security definer, owner and search path; last Owner refused; customer and staff exclusion still holds; migration recorded | PASS |
| 5C-A01 to A11 | Route access and CSRF; list search, filter, paging and no identity subject; grant with audit, replay and conflicting replay; immediate revocation and sign-out of an account with no role; Admin cannot touch Owner, Owner can; all ten roles and the customer and staff rule; own-account and bad input refused; last Owner; health access and shape; counters follow data; audit holds identifiers only | PASS |
| 5C-U01 to U05 | Roles offered per actor and account, combination rule, strict body, health schema | PASS |
| 5C-E01 to E08 | Browser flow in `docs/slices/SLICE_5C_CONTEXT.md`: health counters; Owner adds and removes a role; combination hidden in the screen; own row not editable; Admin has no Owner option; other staff sent away; 375, 768 and 1280 px; keyboard | PASS |

Changes to earlier tests, with reasons:
- `1D-E01` (catalogue browser test): Admin & Health now opens on Health, so the step clicks the Products tab before checking the products address.

Run history, stated plainly:
- First run of the 5C API tests: 1 of 8 failed. It was a test defect: the check that the list shows no identity subject searched the JSON for "ur-", which also matched the fixture emails. The fixture emails were renamed; the service code was not changed. The final API file has 11 tests, all passing.
- First browser run of the 5C spec: step E01 passed and E02 failed because the demo accounts are stored with `@example.test` addresses while sign-in uses `@example.com`. The spec now searches the stored address. A second run stopped at a link name that matched two links ("Admin & Health" and "Health"); the spec now matches the exact name. The third run passed.
- After the browser runs the demo accounts were checked: Owner, Admin and Picker hold their original single role.
- The whole browser suite was run once after restarting the API (order creation limit); leftover test products were already hidden: 32 passed, 1 skipped.

Notes:
- The API tests create synthetic accounts in the local test database. The last-Owner test temporarily removes other Owner rows with the owner connection and puts them back in a `finally` block.
- Revocation was tested against live sessions: a role removed by an Admin stops working on the target's next request.

## Not verified here (be explicit)

- Docker Compose rebuild and migration `0015_role_revocation` inside the containers (human task; no Docker here). Migration 0015 was applied natively with `npm run db:migrate`.
- A person looking at the Health panel and the Users and roles screen by hand on a desktop and a phone (plan human task). The browser test is not that review.
- Gate decisions: none recorded.

---

## Local integration results (agent)

Results the Claude Code agent ran itself during the local integration (2026-11-29). Unit and SQL tests ran on a new disposable database each time; browser tests ran against isolated servers and the `orderflow_e2e` database. Counts are from this integration, not from the delivered text above. Per-slice detail: `docs/evidence/integration/<slice>.md`.

| Slice | Run | lint / typecheck / format / build | Unit (npm test) | SQL (test:sql) | Browser |
|---|---|---|---|---|---|
| S1C | branch | exit 0 / 0 / 0 / 0 | 85 of 85 passed (9 files) | 24 of 24 passed (3 files) | confirmation-email: 2 of 2 passed |
| S1C | main | exit 0 / 0 / 0 / 0 | 85 passed (85) | 24 passed (24) | whole suite: 19 passed |
| S1D | branch | exit 0 / 0 / 0 / 0 | 103 passed (103) | 34 passed (34) | catalogue: 2 passed (6.9s) |
| S1D | main | exit 0 / 0 / 0 / 0 | 103 passed (103) | 34 passed (34) | whole suite: 21 passed  |
| S1E | branch | exit 0 / 0 / 0 / 0 | 126 passed (126) | 39 passed (39) | orders-queue: 1 skipped 1 passed (7.6s) |
| S1E | main | exit 0 / 0 / 0 / 0 | 126 passed (126) | 39 passed (39) | whole suite: 1 skipped 22 passed  |
| S1F | branch | exit 0 / 0 / 0 / 0 | 148 passed (148) | 47 passed (47) | payments: 1 passed (10.2s) |
| S1F | main | exit 0 / 0 / 0 / 0 | 148 passed (148) | 47 passed (47) | whole suite: 1 skipped 23 passed  |
| S2A | branch | exit 0 / 0 / 0 / 0 | 161 passed (161) | 53 passed (53) | checklist: 1 passed (19.4s) |
| S2A | main | exit 0 / 0 / 0 / 0 | 161 passed (161) | 53 passed (53) | whole suite: 1 skipped 24 passed  |
| S2B | branch | exit 0 / 0 / 0 / 0 | 173 passed (173) | 61 passed (61) | dispatch: 1 passed (13.7s) |
| S2B | main | exit 0 / 0 / 0 / 0 | 173 passed (173) | 61 passed (61) | whole suite: 1 skipped 25 passed  |
| S2C | branch | exit 0 / 0 / 0 / 0 | 209 passed (209) | 65 passed (65) | offline: 1 passed (56.4s) |
| S2C | main | exit 0 / 0 / 0 / 0 | 209 passed (209) | 65 passed (65) | whole suite: 1 skipped 26 passed  |
| S3 | branch | exit 0 / 0 / 0 / 0 | 227 passed (227) | 72 passed (72) | stock: 1 passed (25.5s) |
| S3 | main | exit 0 / 0 / 0 / 0 | 227 passed (227) | 72 passed (72) | whole suite: 1 skipped 27 passed  |
| S4A | branch | exit 0 / 0 / 0 / 0 | 244 passed (244) | 80 passed (80) | address-requests: 1 passed (23.7s) |
| S4A | main | exit 0 / 0 / 0 / 0 | 244 passed (244) | 80 passed (80) | whole suite: 1 skipped 28 passed  |
| S4B | branch | exit 0 / 0 / 0 / 0 | 254 passed (254) | 84 passed (84) | cancellation: 1 passed (25.2s) |
| S4B | main | exit 0 / 0 / 0 / 0 | 254 passed (254) | 84 passed (84) | whole suite: 1 skipped 29 passed  |
| S5A | branch | exit 0 / 0 / 0 / 0 | 268 passed (268) | 90 passed (90) | refunds: 1 passed (30.5s) |
| S5A | main | exit 0 / 0 / 0 / 0 | 268 passed (268) | 90 passed (90) | whole suite: 1 skipped 30 passed  |
| S5B | branch | exit 0 / 0 / 0 / 0 | 294 passed (294) | 99 passed (99) | reports: 1 passed (15.5s) |
| S5B | main | exit 0 / 0 / 0 / 0 | 294 passed (294) | 99 passed (99) | whole suite: 1 skipped 31 passed  |
| S5C | branch | exit 0 / 0 / 0 / 0 | 310 passed (310) | 107 passed (107) | users-health: 1 passed (14.9s) |
| S5C | main | exit 0 / 0 / 0 / 0 | 310 passed (310) | 107 passed (107) | whole suite: 1 skipped 32 passed  |

## Sign-in reliability (agent, 2026-11-29)

Branch `fix/sign-in-reliability` (`b8d8e93`, `64b1db9`), merged into local `main` (`0201545`, `78b6491`). Not pushed. Every result below was run in this session; nothing is copied from earlier runs.

Reproduction before the fix (HTTP probe that drives sign-in route, issuer `/auth`, login form, callback and `/api/v1/me`; passwords read from the stack's env file and never printed):

| Check | Result |
|---|---|
| Docker 3000/4000, each preset staff account with the `.env.example` password | 200, roles owner / admin / staff_picker_packer / staff_inspector / staff_full |
| Isolated 3100/4001, the Docker password | 401 "Sign-in failed." (the two stacks use different `MOCK_OIDC_DEMO_PASSWORD` values) |
| Isolated issuer down | browser sent to a dead `localhost:4001` |
| Adapter: discovery fails once, issuer comes back | still `OIDC_UNAVAILABLE` (failure cached) |
| Old or unknown interaction page | 500 "could not complete the request", log only `status:500` |
| Callback without state cookie / with `error=access_denied` | raw JSON 401 `INVALID_OIDC_STATE` / 400 `VALIDATION_FAILED` |
| Sign in to Docker, then to isolated, in one cookie jar | first stack `/me` 200 then 401 |
| Docker browser run of the sign-in specs | 429 `20-in-15min` after about 20 sign-ins |

Results after the fix:

| Command | Date | Result |
|---|---|---|
| `npm run lint` / `npm run typecheck` / `npm run format:check` / `npm run build` | 2026-11-29 | exit 0 / 0 / 0 / 0 |
| `run-isolated-tests.sh <repo> test` (disposable database) | 2026-11-29 | 37 files, 349 passed (349) |
| `run-isolated-tests.sh <repo> test:sql` (disposable database) | 2026-11-29 | 15 files, 107 passed (107) |
| Isolated stack: `npx playwright test sign-in-resilience.spec.ts identity.spec.ts --workers=1` | 2026-11-29 | 21 passed |
| Isolated stack: whole browser suite `npx playwright test --workers=1` | 2026-11-29 | 39 passed, 1 skipped (1E-E07 opt-in), 1 failed: 1E-E05 phone search, caused by 26 accumulated fixture orders with one phone (page size 25), not by this change; recorded in `docs/proposed-changes.md` |
| Docker 5173/3000/4000 after rebuild: `npm run test:e2e -- sign-in-resilience.spec.ts identity.spec.ts --workers=1 --grep-invert SIGNIN-E07` | 2026-11-29 | 20 passed (E07 creates orders and was run only on the isolated stack) |
| Isolated: create account, restart issuer and API, sign in with the same credentials | 2026-11-29 | same OrderFlow user id; wrong password 401 |
| Docker: create account, `docker compose restart mock-oidc api`, then `up -d --build --no-deps --force-recreate mock-oidc api`, sign in each time | 2026-11-29 | same OrderFlow user id after both; wrong password 401; Owner, Admin, Picker, Inspector, Full staff 200 with their roles and `/orders` |
| Docker and isolated in one cookie jar (isolated `SESSION_COOKIE_NAME=orderflow_session_iso`) | 2026-11-29 | isolated `/me` stays 200 after signing in to Docker |
| Isolated API started before its issuer | 2026-11-29 | startup log "OIDC issuer not reachable at startup; sign-in will retry"; next sign-ins 200 without a restart |

New scenario ids: SIGNIN-M01..M06, S01..S04, C01..C04, P01..P02 (mock issuer); SIGNIN-R01..R09, L01, K01..K04 (API); SIGNIN-U01..U03 (web unit); SIGNIN-E01..E07 (browser).

Data written while verifying: sign-in audit events and test customer accounts in `orderflow` (Docker) and `orderflow_e2e`; orders only in `orderflow_e2e`.
