# Slice 5B: Dispatch performance report and demo path

Plan: `plan.md` section 4 (Slice 5B). Migration: `0014_reporting_views`. Depends on: 5A.
Mode: HITL (reports). Implemented on the owner's instruction to build all remaining slices in one pass; no per-slice plan approval was recorded (see `docs/evidence/workflow-log.md`).

## Goal

Owner, Admin and the report capability read two reports: dispatch performance (how fast paid orders leave, with an excluded-orders count that is always shown) and refund applicants. The reports are built by a separate analytics service that can read only four reporting views. The API checks `report.view` and forwards. The slice also adds the browser smoke test of the whole demo path in mock mode (scenario 68).

## Database (`0014_reporting_views`)

| View | Columns | Notes |
|---|---|---|
| `report_orders_v` | order id, order number, lifecycle status, subtotal, delivery charge, total, `payment_verified_at`, `dispatched_at`, `delivered_at`, `is_cancelled`, `created_at` | One row per order. No name, phone, email, address, note or token |
| `report_order_items_v` | order id, product title, SKU, quantity | One row per line |
| `report_dispatches_v` | order id, `dispatched_at` (the order's own server-clock time), `is_offline` | One row per succeeded dispatch |
| `report_refunds_v` | application id and number, filing time, order number, customer account name, product title, SKU, quantity, reason, status, reviewer name, review time, typed amounts, paid-outside amount, reference and time | One row per requested line |

- All four are `security_barrier` views owned by `orderflow_owner`.
- `docker/postgres/grants.sql`: `orderflow_ro` gets `SELECT` on the four views and nothing else. No base table, no sequence, no write. The app role cannot read the views.
- Additive and forward-only. No existing table changes.

## Analytics service (`apps/analytics`)

- Express, `pg`, Zod, pino. Connects with `DATABASE_URL_READONLY` (the read-only role). No CORS, no cookies, no host port in `docker-compose.yml`.
- `GET /health` is liveness only. Everything under `/internal` needs the header `X-Internal-Secret`. It is compared in constant time (both sides hashed, then `timingSafeEqual`); a missing or wrong value is `401`.
- `GET /internal/reports/dispatch-performance?preset=today|custom&from=&to=&bucket=none|day|week|month`
- `GET /internal/reports/refund-applicants?from=&to=`
- Report SQL lives only in this app (the API never names a reporting view; a test checks that).
- Environment: `ANALYTICS_PORT` (default 4100), `DATABASE_URL_READONLY`, `INTERNAL_SERVICE_SECRET` (at least 32 characters).
- Root commands: `npm run dev:analytics`; `npm run dev` now starts it too; `npm run build` and `npm run typecheck` include it. Dockerfile: `apps/analytics/Dockerfile`; compose service `analytics`.

### Report definitions

- Dates are Karachi calendar days. A range is the half-open interval from the start of the From day to the start of the day after the To day, converted to UTC in SQL. A custom range needs both dates and covers at most 366 days.
- Population: non-cancelled orders whose `payment_verified_at` or `dispatched_at` is inside the range.
- Included in the turnaround figures: population orders with both timestamps and `dispatched_at >= payment_verified_at`. Turnaround is `dispatched_at - payment_verified_at`. Average, median (`percentile_cont(0.5)`), fastest and slowest are over the included orders, in whole seconds. With no included order they are null and the screen shows N/A.
- `excluded.excluded_missing_timestamps_count` is population minus included, and is always in the answer, even when zero. The breakdown has `not_yet_dispatched` (no dispatch time) and `negative_duration` (every other excluded order: a dispatch time before the payment time).
- `dispatched_count`: non-cancelled orders with `dispatched_at` in range. `delivered_count`: non-cancelled orders with `delivered_at` in range. `offline_dispatch_count`: dispatches with `is_offline` and a dispatch time in range.
- `verified_sales_pkr` and `units_sold`: non-cancelled orders with `payment_verified_at` in range (sales is the order total, which includes the delivery charge).
- Buckets (`day`, `week` starting Monday, `month`) group each figure by its own timestamp: dispatches, turnaround and offline by dispatch time, delivered by delivery time, sales and units by payment time. Every bucket in the range is listed, empty ones with zeros and N/A.
- Order rows: order number, the three times, turnaround, and the reason when excluded. Newest first, at most 500; a flag says when the list is cut.
- Refund applicants: applications filed in range (Karachi day), newest first, at most 500, grouped with their lines. A paid-outside record carries the fixed label "Recorded as paid outside OrderFlow". No status is worded as a completed refund.

## Backend (API)

| Route | Permission |
|---|---|
| `GET /api/v1/reports/dispatch-performance` | `report.view` (Owner, Admin, `cap_report`) |
| `GET /api/v1/reports/refund-applicants` | `report.view` |

- `apps/api/src/modules/reports/index.ts` holds no report logic and no SQL. It validates the query (shared Zod schema), calls `ANALYTICS_URL` with `X-Internal-Secret` and the request's correlation id, sends no cookie or authorization header, times out after 10 seconds, and checks the answer against the shared schema before returning it. Responses carry `Cache-Control: no-store`.
- Errors: `503 REPORTS_UNAVAILABLE` when analytics is not configured, unreachable or silent; `502 REPORT_SERVICE_ERROR` when it answers with an error or an unexpected shape. Neither leaks the address or the secret.
- New API environment: `ANALYTICS_URL`, `INTERNAL_SERVICE_SECRET` (both optional so the API starts without them; reports then answer 503).

## Frontend

- Reports (`/reports`): fourth staff navigation entry, shown only with `report.view`. Others who open it are sent to the no-access page.
- Today button (default), From and To date pickers with Show range, grouping chips (No grouping, Daily, Weekly, Monthly), nine figures (dispatched, delivered, offline, average, median, fastest, slowest, verified sales, units), the line "Excluded N orders without both timestamps" with its breakdown (always shown), the bucket table, the order table, and the refund applicants table with the fixed refund label.
- The page displays what the service returns and calculates nothing. Times are shown in Karachi time.
- Client range check mirrors the server (valid dates, order, at most 366 days).

## Scenarios owned

26, 27, 60, 62 and 68.

## Tests

| ID | Covers |
|---|---|
| 5B-S01 to S09 | Read-only role reads the four views and no base table; cannot write, delete, truncate, create or use sequences; no personal, payment or note column in any view; views are security barriers owned by the owner role; the role holds `SELECT` on the views only; the app role cannot read them; offline flag and dispatch time; refund view names and lines |
| 5B-A01 to A11 (analytics) | Secret refusal (missing, wrong, other length, other case); no CORS or cookie; bad ranges; empty range (zeros, N/A, excluded present); a known set of orders for every definition (included, excluded, offline, cancelled, before-window payment, sales, units, median); Karachi day edges; negative duration on temporary tables; day, Monday-week and month buckets; Today preset; refund applicants without personal data and the paid-outside label; source scan (reads only the views, never writes) |
| 5B-R01 to R08 (API) | 401 and 403 for everyone without `report.view` and no call to analytics; Owner, Admin and capability forward with secret and correlation id and no cookie; secret never in a response; query validated before forwarding; Today forwards no dates; 502 and 503 mapping; analytics refuses a wrong secret itself; API source holds no SQL and never names a view |
| 5B-U01 to U07 (web unit) | Duration wording and N/A; excluded wording; range check; Karachi today; Karachi time; request schemas; fixed label |
| 5B-E01 to E07 (browser) | Scenario 68 demo path (customer signs in, orders and pays with the mock gateway; staff complete five steps; Owner dispatches and delivers; Reports shows the order with a turnaround); empty range; day, week and month tables; bad range message; keyboard use; 375, 768 and 1280 px; who sees Reports |

## Human tasks

- Rehearse the demo path once by hand (plan task for 5B) on a desktop and a phone.
- Read the report wording and decide it. Decide the proposed changes dated 2026-11-28 (Slice 5B section).
- Docker only: build and start the `analytics` service, check it has no host port, and run `0014_reporting_views` in containers. Not done here (no Docker in the sandbox).
