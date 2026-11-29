# Run and access OrderFlow AI locally

Facts from `package.json`, `.env.example`, `DELIVERY_GUIDE.md` and `apps/mock-oidc/src/accounts.ts` on local `main` (2026-11-29). No password or secret is written here.

## 1. One-time setup

```bash
npm ci
cp .env.example .env      # then replace every placeholder secret with your own random value
npm run db:generate
npm run db:migrate        # applies 0001 to 0015 to the database in DATABASE_URL_OWNER; safe to repeat
ALLOW_DESTRUCTIVE_SEED=true npm run db:seed   # upserts the Owner, six demo identities and eight products
```

- Values to set in `.env`: `SESSION_SECRET`, `OIDC_CLIENT_SECRET`, `OIDC_COOKIE_SECRET`, `MOCK_OIDC_DEMO_PASSWORD`, `PAYMENT_WEBHOOK_SECRET`, `INTERNAL_SERVICE_SECRET` (each at least 32 characters where the config requires it). Keep the database passwords that your PostgreSQL roles were created with.
- `db:seed` is guarded: it refuses to run without `ALLOW_DESTRUCTIVE_SEED=true`, connects with `DATABASE_URL_OWNER`, and prints what it changes first. Run it only on a database whose data you do not need.
- The web app imports `@orderflow/shared` from its build; `npm run typecheck` and `npm run build` rebuild it.

## 2. Start

```bash
npm run dev               # everything: mock sign-in, analytics, API, web
# or each part from the repository root (these load .env.example and .env):
npm run dev:oidc          # mock sign-in provider
npm run dev:analytics     # reporting service (answers only the API)
npm run dev:api           # API
npm run dev:web           # web app
```

Use the root scripts; the per-workspace `dev` scripts do not load `.env` (delivery guide section 4).

| Service | Port (`.env.example`) | URL |
|---|---|---|
| Web app | 5173 (`WEB_PORT`) | `http://localhost:5173` |
| API | 3000 (`API_PORT`) | `http://localhost:3000` (health: `/health`) |
| Mock sign-in provider | 4000 (`MOCK_OIDC_PORT`) | `http://localhost:4000` |
| Analytics | 4100 (`ANALYTICS_PORT`) | reached only by the API |

Docker: `docker compose up --build` starts the stack (`docker compose down` stops it). It was not run with the integrated code in this integration.

## 3. Demo accounts (mock sign-in)

The password of every preset account is the value of the environment variable `MOCK_OIDC_DEMO_PASSWORD` (read it from your own `.env`; it is not written here).

| Role | Email | Sign-in page |
|---|---|---|
| Owner | `owner@example.com` | `/admin/sign-in` ("Sign in to Operations") |
| Admin | `admin@example.com` | `/admin/sign-in` |
| Staff, steps 1 to 2 (picker/packer) | `picker@example.com` | `/admin/sign-in` |
| Staff, steps 3 to 5 (inspector) | `inspector@example.com` | `/admin/sign-in` |
| Staff, all five steps | `staff@example.com` | `/admin/sign-in` |
| Customer A | `customer-a@example.com` | `/sign-in` |
| Customer B | `customer-b@example.com` | `/sign-in` |
| Customer (Google shortcut) | `google.customer@example.com` | `/sign-in` |
| Customer (Apple shortcut) | `apple.customer@example.com` | `/sign-in` |

A new customer can also create an account from `/sign-in` (sign-up mode). Main screens: `/shop`, `/cart`, `/checkout`, `/my-orders`, `/help/address-change`, `/track`, and for staff `/orders`, `/refunds`, `/reports`, `/admin`.

## 4. Payments in mock mode

With `PAYMENT_ADAPTER=mock` a customer pays on the demo page `/pay/<order number>`, or:

```bash
npm run payment:simulate -- --fixture <valid|tampered|mismatch|wrong-currency|duplicate> --order <OF-000001>
```

## 5. Tests

```bash
npm run lint && npm run typecheck && npm run format:check
npm test                  # unit and API integration (test database from IDENTITY_TEST_DATABASE_*_URL)
npm run test:sql          # SQL contracts
npm run test:e2e          # browser tests; the four services must be running
npm run test:e2e -- --workers=1   # whole suite, one worker (recommended; see docs/proposed-changes.md)
E2E_PERF=1 npm run test:e2e -- orders-queue   # opt-in NFR-02 render case (adds 100 synthetic orders)
```

The tests add rows to the test database they use. In this integration every unit and SQL run used a new disposable database that was dropped afterwards (`docs/evidence/integration/INDEX.md`, "How the checks are run").

## 6. Resetting test data

- There is no `npm run db:reset` script in `package.json`, although AGENTS section 12 lists it (recorded in `docs/proposed-changes.md`).
- Test data cannot be removed row by row: audit events and other tables are append-only by design and the app role has no DELETE. To start clean, create a new empty database (or recreate the Docker database volume), run `npm run db:migrate` and, if needed, the guarded seed. Do this only on a database whose data you do not need.
