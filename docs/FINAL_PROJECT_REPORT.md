# OrderFlow AI - Final project report (Deliverable 4)

Prepared by the Claude Code agent from the repository documents and the results of the local integration run of 2026-11-29 (started from `docs/FINAL_REPORT.md`, written by the delivery session on 2026-11-28). Every number below was measured in this integration unless it is marked "delivered claim". No human decision, sign-off, review or rehearsal is recorded here; those are the team's.

## 1. Implemented scope

OrderFlow AI is a standalone web system for a decoration-piece business in Pakistan (PRD v4.4). It is the source of truth for everything it stores. Fifteen vertical slices are on local `main`:

| Slice | Outcome (plan.md section 3) | Migration |
|---|---|---|
| 1A | Every demo role and a new customer sign in and land on the right page | `0001_identity` |
| 1B | A signed-in customer orders from the storefront (server-priced) and sees it in My orders | `0002_orders` |
| 1C | Confirmation in the mock outbox and a status-only tracking link | `0003_email_outbox` |
| 1D | Admin/Owner manage products with photos and the delivery charge | `0004_product_images_settings` |
| 1E | Staff queue, search (number, name, tracking, exact phone) and manual orders | `0005_order_search` |
| 1F | Payment by signed mock webhook or manual confirmation | `0006_payments` |
| 2A | Five-step checklist by staff profile, notes, timeline, Admin staff mode | `0007_checklist_notes` |
| 2B | Dispatch once with a tracking number; delivery | `0008_dispatch` |
| 2C | Offline cache, queue and sync; Owner/Admin offline dispatch only under the Owner override | `0009_offline` |
| 3 | Stock availability requests with timed holds evaluated on read | `0010_stock_requests` |
| 4A | Customer address change requests applied or declined by Owner/Admin | `0011_address_requests` |
| 4B | Cancellation before dispatch with a reason; Needs attention groups | `0012_cancellation` |
| 5A | Manual refund application tracking (no money moves) | `0013_refunds` |
| 5B | Dispatch performance and refund applicant reports from an isolated analytics service | `0014_reporting_views` |
| 5C | Users and roles, Admin & Health | `0015_role_revocation` |

Out of scope by the PRD and AGENTS section 3.2, and not built: Shopify, a native app, a live payment gateway (PayFast is Phase 2), card data, Cash on Delivery, money movement, courier integration, background workers.

## 2. Architecture and implementation summary

- Workspaces: `apps/api` (Express, Zod at every boundary, modules with one `index.ts` each), `apps/web` (React 18, model/controller/view), `apps/mock-oidc` (sign-in provider), `apps/analytics` (separate read-only reporting service), `packages/shared` (schemas, permissions, generated API types).
- Database: PostgreSQL 16 with Prisma; 15 additive migrations; integrity enforced in the database (lifecycle graph, set-once columns, append-only tables, dispatch precondition, address request triggers, least-privilege grants: the app role has no DELETE or TRUNCATE).
- Ports and adapters: `PaymentAdapter` and `EmailAdapter` with mock implementations (ADR-011, ADR-020).
- Integration: each delivered slice was applied on its own branch from the latest local `main`, verified, committed with the delivery's message, and merged with `--no-ff`; integration fixes are separate commits (`docs/evidence/integration/INDEX.md`).

## 3. Key challenges (from this integration)

1. Tests that depended on data left by other test files: 1E-A11 and the refunds SQL file needed an existing product; the offline tests needed an existing user and leaked a staff user with `cap_dispatch` into the "capability-only" session of later files. They passed on the delivery's long-lived test database and failed on a fresh one. Fixed in test code only, assertions unchanged (`deb5374`, `395d61d`, `72ccaf3`), and re-applied when later slices replaced the files (`ca29d02`, `ea50eb1`).
2. A requirement deviation that the delivered tests did not catch: the dispatch confirmation title omitted the "#" of the fixed PRD text; fixed with a stricter assertion (`8bf6b73`, re-applied as `955e2f5`).
3. Load from the offline cache prefetch: after Slice 2C the whole browser suite with Playwright's default six workers timed out twice; with one worker it passed. Recorded for a decision, no code changed.
4. Working safely next to real data: the user's running Docker stack and two databases had to stay untouched; an isolated database, isolated ports and disposable test databases with guards were used instead.

## 4. CCP analysis

1. **Problem statement.** A small business needs to take paid orders online, pack them correctly through a five-step checklist shared by three staff profiles, dispatch each parcel exactly once with a tracking number, and handle wrong addresses, stock problems, cancellations and refund applications, while keeping customer data private and the records trustworthy, including when the shop's internet drops (PRD sections 1 and 4).
2. **Complexity drivers.** Concurrent staff on one order (row locks, `expected_version`, idempotent `request_id`); offline work that must be re-validated at sync (`checklist_epoch`, server-decided dispatch override); money with exact decimals; a lifecycle graph enforced in two places (shared package and database trigger); customer and staff isolation; append-only audit with per-event allowlists; reports with Karachi day boundaries and explicit exclusions.
3. **Trade-off.** Integrity is enforced in the database as well as in code (ADR-014). Benefit: a defect in a service cannot corrupt state; 107 SQL contract tests check it directly. Cost: migrations are more complex, and some legitimate operations need controlled exceptions; for example, revoking a role needs the `SECURITY DEFINER` function `revoke_user_role` because the app role has no DELETE (Issue A, decision pending).
4. **Alternatives considered (from the ADRs).** (a) Shopify as the source of truth versus a standalone store that owns orders and prices (ADR-010): standalone won because server-side pricing and one data owner remove reconciliation. (b) A dispatch attempt with a pending state and reconcile job versus one atomic internal dispatch (ADR-012): atomic won because there is no external courier call to wait for, and "dispatched exactly once" is then one transaction. (c) A native app versus a web-only client with an offline queue (ADR-013, ADR-015): web won for one codebase and no app-store dependency; offline is limited to viewing and checklist work. (d) A scheduler for stock-hold expiry versus expiry evaluated on read (ADR-022): read-time evaluation won because it needs no background worker, which AGENTS forbids.
5. **System integration.** The browser talks only to the API; the API calls the analytics service with an internal secret (ADR-024); analytics reads four `security_barrier` views as `orderflow_ro`; payment events arrive at a raw-body HMAC webhook; email goes through the outbox adapter after commit; the offline queue syncs through `POST /offline-sync`, which calls the same services as the online routes. In this integration the 13 slices were merged one at a time and the whole suite was re-run on `main` after each merge.
6. **Solution evaluation (measured on 2026-11-29).** Final `main`: lint, typecheck, format and build exit 0; unit and API tests 310 of 310; SQL contracts 107 of 107; browser suite 32 passed and 1 skipped (opt-in), and the opt-in performance case passed separately. NFR-02: queue API p95 20 ms over 40 requests with 100 active orders (target under 1 s); initial queue render 320 ms (target under 3 s), on an i7-10810U laptop with dev servers. Payment simulator: all five fixtures behaved as specified. Migrations applied slice by slice give the same schema as a fresh run (0 differences). See `docs/evidence/integration/GATE5.md`.
7. **Scalability and feasibility.** Sessions and rate limiters are in memory, so the API runs as a single instance by design (delivered claim in `docs/FINAL_REPORT.md`); the offline prefetch downloads every visible order on each staff sign-in, which grew the browser suite's requests about fivefold and is listed for a decision; production hosting, backups and HA are out of scope (PRD). The mock adapters keep the demo free of external accounts.
8. **Ethical and societal impact.** Privacy: customer phone, email and address appear only in the order and request records and never in reports, search results for unauthorized users, logs or audit; the device cache never holds phone or email (checked in the S2C review). Security: HMAC with constant-time compare, CSRF on writes, HttpOnly cookies, least-privilege database roles, no card data. Legal: refunds are tracked only, labelled "Manual refund application tracking. No payment is issued by OrderFlow."; no money moves. Accessibility: keyboard paths, labelled fields, status in text as well as colour, and 375/768/1280 px layouts are covered by browser tests; screen readers were not tested.

## 5. Limitations and known issues

- Not verified: Docker Compose with the integrated code (NFR-08), manual walkthroughs, the demo rehearsal, real phones and offline devices, browsers other than Chromium, screen readers.
- The local dev database `orderflow` is still at Slice 1B (not migrated by the agent, user decision); `orderflow_test` holds older test data and 24 cancelled fixtures that migration 0012's backfill would change.
- Intermittent browser failure seen once (2C-E03, offline search reset); not reproduced in later runs.
- Decisions pending in `docs/proposed-changes.md` (agent section "Local integration findings (agent)" and the delivery's slice sections), among them migration 0015 (Issue A), the unused persistence packages and the offline code location (Issue B), the 0012 data backfill, the offline prefetch load, and the integration test fixes.
- `integrated-S2C` points at the evidence commit right after the S2C merge (`65f9b63`, merge `b74fabb`); tags are never moved.

## 6. Group contribution summary

| Member | Accountable slices (plan.md section 9) | Contribution |
|---|---|---|
| Ibrahim | 1A, 1B, 1C, 1E; process lead | (member to fill) |
| Ihtesham | 1D, 1F, 5B, 5C | (member to fill) |
| Taha | 2A, 2C, 3 | (member to fill) |
| Ahmed | 2B, 4A, 4B, 5A; Gate 5 | (member to fill) |
| AI agents | Delivery session `session_01X9BVubpxetrrYRMaGN8MYU` wrote slices 1C to 5C; the Claude Code integration agent integrated, fixed and verified them (`docs/evidence/integration/GROUP_CONTRIBUTION_LOG.md`) | recorded in the evidence |
