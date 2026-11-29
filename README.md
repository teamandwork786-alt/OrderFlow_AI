# OrderFlow AI

A standalone web order-management and dispatch system for a small decoration-piece business in Pakistan (prices in PKR). Signed-in customers order from the store and follow their orders. Payment is verified, staff pack each order through a five-step checklist, dispatch it exactly once with a tracking number, and mark it delivered. Refund applications are tracked by hand; OrderFlow never moves money.

**Status (26 Nov 2026):** specification v4.4 is written and awaiting Gate 1 sign-off (`plan.md` section 9). This branch holds documentation only: no application code exists yet. The application is built in 15 vertical slices (1A to 5C), each ending in something a person can use. The earlier prototype is kept on branch `legacy/s1-prototype` for reference. Nothing below should be read as "already working" unless `plan.md` records the slice as accepted.

## Documents

| Document | Purpose |
|---|---|
| [`PRD.md`](PRD.md) | Requirements v4.4: roles, lifecycle, functional requirements, scenarios, decisions. Highest authority. |
| [`docs/architecture.md`](docs/architecture.md) | Architecture v4.4: modules, database constraints, flows, ADR-010 to ADR-025. |
| [`AGENTS.md`](AGENTS.md) | Rules for AI coding agents and the slice workflow. |
| [`plan.md`](plan.md) | Master plan: 15 vertical slices (1A to 5C), per-slice migrations, scenario ownership, Gate 1 sign-off. |

If documents disagree, the order is PRD, architecture, `AGENTS.md`, `plan.md`.

## Architecture overview

Browser (React) calls one Express API. The API owns all business rules and writes to PostgreSQL. Two ports keep external services replaceable: `PaymentAdapter` (mock in the demo) and `EmailAdapter` (mock, writes to the `email_outbox` table). Reports are served by a separate read-only service, reached only through the API.

- **Order lifecycle:** `PENDING_PAYMENT` to `PAID` to `PREPARING` to `DISPATCHED` to `DELIVERED`, plus `CANCELLED` before dispatch.
- **Integrity in the database:** set-once timestamps, a lifecycle-graph trigger, a dispatch precondition trigger, append-only audit log and notes, and three roles: `orderflow_owner` (migrations), `orderflow_app` (no DELETE or TRUNCATE), `orderflow_ro` (reporting views only).
- **Safety rules:** server-side pricing with a price-consent check, `request_id` idempotency, `expected_version` locking, and offline checklist support with dispatch blocked offline unless the Owner enables an override.
- **Analytics:** browser to API (`report.view`) to `apps/analytics` with an internal secret, reading `security_barrier` views as `orderflow_ro`. It publishes no host port.

## Tech stack

TypeScript (strict), npm workspaces, Node 22, Express, Zod, PostgreSQL 16 with Prisma and custom SQL migrations, `jose`, `pino`, `oidc-provider` (mock issuer), React 18, Vite, React Router, TanStack Query, plain CSS, Vitest, Supertest, Playwright, Docker Compose. Extra packages are installed only when their slice starts (see `plan.md`).

## Repository structure

Target layout (architecture section 5):

```
apps/api/         Express API (src/http, src/modules, src/db, src/integrations/{payment,email}, prisma/)
apps/analytics/   read-only reporting service
apps/web/         storefront, my-orders, staff workspace
apps/mock-oidc/   local OIDC issuer for demo customers and staff
packages/shared/  Zod schemas, permission map, lifecycle graph, shared types
api-spec/         openapi.yaml
docs/             architecture.md, adr/, evidence/, wireframes/, proposed-changes.md
docker/           Dockerfiles, postgres init.sql and grants.sql
scripts/          db-migrate.sh, seed and reset scripts (1A), payment simulator (1F)
uploads volume    product photos at /uploads (never committed)
```

Today only the documents exist (`README.md`, `PRD.md`, `AGENTS.md`, `plan.md`, `docs/architecture.md`). Each directory above is created by the first slice that needs it (`plan.md` section 4); Slice 1A creates the scaffold.

## Local setup (Docker and PostgreSQL)

Requirements: Docker with Compose, Node 22 (`.nvmrc`).

```bash
cp .env.example .env        # demo values only; never commit .env
npm install
docker compose up --build   # PostgreSQL 16, migrations, API, mock sign-in, web
docker compose down         # stop
```

- PostgreSQL is not published to the host. To inspect it locally, add `ports: ["127.0.0.1:5432:5432"]` to the `postgres` service.
- The init script creates the three roles with demo passwords; `npm run db:migrate` applies migrations and then `docker/postgres/grants.sql`.
- Seed and reset scripts are destructive and run only with `ALLOW_DESTRUCTIVE_SEED=true`.
- `.env.example`, Docker Compose and the scripts below are created by Slice 1A; until then these steps do not work.

**Slice 1B (customer places an order), pending human review.** `/shop`, `/cart`, `/checkout`, `/my-orders` and `/my-orders/:orderNumber` work against `GET /api/v1/storefront/products`, `POST /api/v1/orders`, `GET /api/v1/my/orders` and `GET /api/v1/my/orders/:orderNumber`. `npm run db:migrate` applies `0002_orders`; `ALLOW_DESTRUCTIVE_SEED=true npm run db:seed` adds the eight Ghar ki Ronak products. New settings in `.env.example`: `ORDER_RATE_LIMIT_PER_HOUR` and `DELIVERY_CHARGE_PKR`. Orders stay "Awaiting payment" until the payment slice. Test evidence: `docs/evidence/test-evidence.md`.

**Slice 1C (confirmation email and status link), pending human review.** Placing an order stores one confirmation email in `email_outbox`; Owner and Admin read it under Admin & Health at `/admin/email-outbox` (`GET /api/v1/admin/email-outbox`). The email holds the order number and a tracking link only. The link opens `/track?order=&token=` (`GET /api/v1/storefront/orders/:orderNumber?token=`), which shows status only. `npm run db:migrate` applies `0003_email_outbox`. New settings in `.env.example`: `EMAIL_ADAPTER`, `PUBLIC_BASE_URL`, `TRACKING_RATE_LIMIT_PER_MINUTE`. Details: `docs/slices/SLICE_1C_CONTEXT.md`.

**Slice 1D (catalogue, product photos, delivery charge), pending human review.** Owner and Admin manage products and photos under Admin & Health (`/admin/products`) and the delivery charge under `/admin/settings`. Photos can be taken with the phone camera or chosen from the gallery (JPEG, PNG or WebP, up to 5 MB, five per upload, ten active per product); they are re-encoded and stored under `UPLOAD_DIR` and served read only at `/api/v1/uploads/:name`. `npm run db:migrate` applies `0004_product_images_settings`. New settings in `.env.example`: `UPLOAD_DIR` and `AUTH_RATE_LIMIT_PER_15_MIN`; `DELIVERY_CHARGE_PKR` is gone (use Admin > Settings). Details: `docs/slices/SLICE_1D_CONTEXT.md`.

**Slice 1E (staff queue and manual orders), pending human review.** `/orders` is now the queue (left) and order detail (right); `/orders/new` is the manual order form for Owner, Admin and Intake. `GET /api/v1/orders` filters by view and searches by order-number prefix, customer name and (with `order.address.read`) exact phone number; `GET /api/v1/orders/:id` is scoped, and staff never see unpaid orders. `npm run db:migrate` applies `0005_order_search`. New setting in `.env.example`: `PHONE_SEARCH_LIMIT_PER_MINUTE`. Details: `docs/slices/SLICE_1E_CONTEXT.md`.

**Slice 1F (payment verification), pending human review.** A customer can pay on the demo page (`/pay/<order number>`, linked as Pay now from My order) and the order becomes `PAID`; Owner and Admin can confirm a payment received outside the gateway from the order detail. Wrong, repeated or forged payment events never pay an order, and rejected ones show as `PAYMENT_ISSUE` until an Owner or Admin reviews them. `npm run db:migrate` applies `0006_payments`. New settings in `.env.example`: `PAYMENT_ADAPTER` (leave unset for no gateway), `PAYMENT_WEBHOOK_SECRET` (demo value only), `BAD_SIGNATURE_LIMIT_PER_MINUTE`. Try the signed webhook with `npm run payment:simulate -- --fixture valid --order OF-000001`. You can now run the stack without Docker: `npm run dev` (all three), or `npm run dev:api`, `npm run dev:oidc` and `npm run dev:web` separately. Details: `docs/slices/SLICE_1F_CONTEXT.md`.

Commands (`AGENTS.md` section 12): `npm run db:migrate`, `db:seed`, `db:reset`, `npm test`, `npm run test:sql`, `npm run test:e2e`, `npm run lint`, `npm run typecheck`, `npm run format:check`. Some of these are added by the slices that need them.

## Roles and access control (RBAC)

Effective permissions are the union of a user's roles and are always enforced in the API, never only in the UI.

| Role | Purpose |
|---|---|
| `customer` | Orders, pays, tracks own orders, requests an address correction. Never holds a staff role. |
| `staff_picker_packer` | Checklist steps 1 and 2 |
| `staff_inspector` | Checklist steps 3 to 5 (includes packing, step 4) |
| `staff_full` | All five steps |
| `admin` | Payment confirmation, address requests, cancellations, refund review, users, products. Performs checklist steps only if the Owner enables `admin_can_perform_staff_tasks`. |
| `owner` | Everything, including the offline-dispatch override, Admin staff-mode and the Owner role |
| `cap_dispatch`, `cap_delivery`, `cap_report`, `cap_order_intake` | Single added abilities for staff: dispatch, mark delivered, view reports, create manual orders |

Full permission keys and the action matrix are in PRD section 2.

## Working agreement

Work is delivered in slices with human approval gates (Gate 1 first, then a plan and acceptance per slice). AI agents follow `AGENTS.md`: documents are read-only to them, plan decisions and sign-offs are human-only, and no slice starts before Gate 1 is signed.

**Slice 2A (staff workspace and checklist), pending human review.** On a paid order, staff complete the five checklist steps their profile allows (Picker/Packer steps 1 and 2, Inspector 3 to 5, Full staff all five); steps unlock in order and only the latest can be undone. Staff add append-only exception notes and read a timeline. Needs attention counts above the queue filter it by reason (Payments to review for Owner and Admin, Overdue for everyone). The Owner can let Admin accounts work the checklist under Admin & Health > Settings. `npm run db:migrate` applies `0007_checklist_notes`. Details: `docs/slices/SLICE_2A_CONTEXT.md`.

**Slice 2B (dispatch and delivery), pending human review.** Once all five checklist steps are done, Owner, Admin or a dispatch profile enters a tracking number (and optional courier) and confirms a fixed dialog; the order becomes Dispatched, the checklist is locked and the customer sees the tracking number on My order and the status link. Owner, Admin or a delivery profile later marks it Delivered, which is permanent. Staff can search by exact tracking number. `npm run db:migrate` applies `0008_dispatch`. Details: `docs/slices/SLICE_2B_CONTEXT.md`.

**Slice 2C (offline mode), pending human review.** When the connection drops, a banner appears and staff keep reading the orders last synchronised to their device (the 200 most recent, with no phone or email). Checklist actions are saved on the device and sent in order when the connection returns. Dispatch is disabled offline with a fixed alert; Owner and Admin can queue a dispatch offline only while the Owner has switched on the override under Admin & Health > Settings, and the server checks again when the queue is sent. Rejected items are listed under Admin & Health > Offline sync issues. `npm run db:migrate` applies `0009_offline`. Details: `docs/slices/SLICE_2C_CONTEXT.md`.

**Slice 3 (stock availability requests), pending human review.** Staff report a product as out of stock from an order line; the product stays listed but shows "Checking availability, temporarily unavailable" and cannot be ordered while the report waits (4 hours by default, changeable under Settings). Owner or Admin approve (the product becomes "Out of stock") or decline with a note under Admin & Health > Stock requests. Paid orders containing a held or out-of-stock product appear under the Stock issue group. `npm run db:migrate` applies `0010_stock_requests`. Details: `docs/slices/SLICE_3_CONTEXT.md`.

**Slice 4A (address change requests), pending human review.** A customer who typed a wrong address can report it from their order page (or `/help/address-change`) until the order is dispatched, within 4 hours of ordering by default (changeable under Settings). The order then disappears from staff work. An Owner or Admin compares the current and requested address, and either applies it (the done checklist steps are reset and a preparing order goes back to Paid) or declines with a reason (progress is kept). `npm run db:migrate` applies `0011_address_requests`. Details: `docs/slices/SLICE_4A_CONTEXT.md`.

**Slice 4B (cancellation and Needs attention), pending human review.** An Owner or Admin can cancel an order that has not been dispatched: open the order, press Cancel order and type a reason. A cancelled order is closed for good, an open address request on it is closed, and no money is moved by OrderFlow. The five Needs attention groups were checked together: Owner and Admin see all five, staff see only Overdue. `npm run db:migrate` applies `0012_cancellation`. Details: `docs/slices/SLICE_4B_CONTEXT.md`.

**Slice 5A (refund applications), pending human review.** Staff open a dispatched, delivered or paid-then-cancelled order and record a refund application (items, quantities, a reason). Under Refund Applications an Owner or Admin starts a review, approves manually (with typed amounts), declines with a note, records once that the business paid outside OrderFlow, and closes it. Every screen says: Manual refund application tracking. No payment is issued by OrderFlow. Nothing moves money or changes the order. `npm run db:migrate` applies `0013_refunds`. Details: `docs/slices/SLICE_5A_CONTEXT.md`.

**Slice 5B (reports and demo path), pending human review.** Owner, Admin and the report capability open Reports: dispatch performance (Today or a date range in Karachi days, optional Daily, Weekly or Monthly grouping, average, median, fastest and slowest turnaround, offline dispatches, verified sales, units, and a line that always says how many orders were excluded for missing timestamps) and refund applicants. A separate analytics service builds the reports; it reads only four reporting views as the read-only database role and answers only the API. Start it with `npm run dev` (all services) or `npm run dev:analytics`; set `INTERNAL_SERVICE_SECRET` and `ANALYTICS_URL` (see `.env.example`). `npm run db:migrate` applies `0014_reporting_views`. Details: `docs/slices/SLICE_5B_CONTEXT.md`.

**Slice 5C (users, roles and Admin & Health), pending human review.** Admin & Health opens on a Health panel (database state, last payment event, rejected payment events, offline sync issues to review, open address requests, stock holds and requests, failed emails, the two switches and the adapter names). A new Users and roles tab lets the Owner and Admin search accounts and add or remove any of the ten roles: only an Owner can give or remove Owner, nobody edits their own roles, the last Owner keeps the role, and a customer role is never combined with a staff role. `npm run db:migrate` applies `0015_role_revocation` (a database function, because the app role cannot delete rows). Details: `docs/slices/SLICE_5C_CONTEXT.md`.

**Final delivery.** `docs/FINAL_REPORT.md` states what was built, what was verified (with the real counts) and what was not. `docs/evidence/contribution-and-ai-usage.md` records the AI usage; the team fills in its own contribution rows. Open decisions are in `docs/proposed-changes.md`.
