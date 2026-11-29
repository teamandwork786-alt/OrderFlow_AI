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

Docker: `docker compose up --build` starts the stack (`docker compose down` stops it). Compose reads `.env`; without one, start it with `docker compose --env-file .env.example up --build`, which uses the placeholder values (development only, see section 3.1). `docker compose down -v` also deletes the volumes: the database, uploaded photos and the accounts created on the sign-in page.

## 3. Demo accounts (mock sign-in)

The password of every preset account is the value of `MOCK_OIDC_DEMO_PASSWORD` **in the environment the mock sign-in provider was started with** (it is not written here). Section 3.1 explains which value that is.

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

### 3.1 Sign-in: where the settings come from

- **Which password applies.** Each running stack has its own `MOCK_OIDC_DEMO_PASSWORD`. The value is taken in this order, first match wins: a variable exported in your shell, then `.env`, then `.env.example`. Docker Compose behaves the same way for the file it reads (`.env`, or the one named with `--env-file`), and an exported shell variable overrides it there too. A password that works on one stack fails on another stack that was started with a different value; the sign-in page then says only "Sign-in failed." (on purpose: it never says whether the email exists).
- **Placeholders.** Values in `.env.example` start with `replace-`. They are accepted in development, and both the API and the mock sign-in provider log a warning naming the settings (never the values). With `NODE_ENV=production` they are refused at startup.
- **Settings that must agree between the API and the mock provider:** `OIDC_ISSUER_URL` (API) and `MOCK_OIDC_ISSUER_URL` (provider; Compose passes `OIDC_ISSUER_URL` to both), `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI`, and `SIGN_IN_TIMEOUT_MINUTES` (default 10; how long a started sign-in may take). The provider also needs `WEB_ORIGIN` for its "Back to OrderFlow" link. A missing or invalid setting stops the service at startup with a line naming the setting and the rule it broke, never the value.
- **Staff roles come from the database, not from sign-in.** A first sign-in creates a `customer` only (PRD 2.4). On a fresh database (for example after `docker compose down -v`) run the guarded seed once, `ALLOW_DESTRUCTIVE_SEED=true npm run db:seed`, so the preset staff accounts get their roles; until then they reach the no-access page.
- **Accounts created on the sign-in page** are kept by the mock provider, never by OrderFlow, in the file named by `MOCK_OIDC_ACCOUNT_STORE` (passwords as scrypt hashes, file mode 0600). Compose sets it to `/data/accounts.json` on the `mock-oidc-data` volume, so restarts and `up --build` keep the accounts; `down -v` deletes them. Without the setting they live in memory only and the provider logs a warning; re-creating a lost account then makes a new OrderFlow customer with an empty My orders.
- **Two stacks in one browser.** Browsers share cookies between ports of one host, so two stacks on `localhost` sign each other out. Give each stack its own `SESSION_COOKIE_NAME` (default `orderflow_session`; letters, digits and `_`). The sign-in state cookies are named after it as well.
- **Sessions after a restart.** API sessions are kept in memory: restarting or rebuilding the API signs everyone out, and the app sends them to the sign-in page. Signing in again with the same credentials works.

### 3.2 Sign-in troubleshooting

A failed sign-in that comes back to OrderFlow shows a message and a **Reference**. That reference is the `correlation_id` of the API log line (`"msg":"sign-in failed"`), which names the error code. The mock provider's pages show their own reference, which matches its log line.

| What you see | Likely cause | What to check |
|---|---|---|
| "Sign-in failed." on the provider page | Wrong password for this stack, unknown email, or a customer account on the staff page | Provider log `"msg":"mock OIDC sign-in refused"`: `refusal` is `wrong_password`, `unknown_account` or `not_allowed_in_portal`. For `wrong_password` check which `MOCK_OIDC_DEMO_PASSWORD` this stack was started with (3.1). |
| "This sign-in page has expired" | The page was open longer than `SIGN_IN_TIMEOUT_MINUTES`, was already used, or the provider restarted | Choose Back to OrderFlow and sign in again. |
| Back on the sign-in page: "took too long or could not be matched to this browser" (`INVALID_OIDC_STATE`) | The sign-in expired, the API restarted mid sign-in, or cookies were cleared | Sign in again. |
| Back on the sign-in page: "service is not reachable" (`OIDC_UNAVAILABLE`) | The provider is down, or the issuer URLs disagree | API log `"msg":"OIDC discovery failed"`: `reason` is `issuer_unreachable`, `discovery_http_status` or `issuer_mismatch` (with both URLs). Sign-in retries by itself once the provider answers; no API restart is needed. |
| Back on the sign-in page: "could not be verified" (`INVALID_ID_TOKEN`) | The client secret differs between API and provider, or the code expired | API log `"msg":"OIDC code exchange failed"`: `oidc_error` `invalid_client` means `OIDC_CLIENT_SECRET` differs. |
| Provider page "Sign-in could not start" | `OIDC_CLIENT_ID` or `OIDC_REDIRECT_URI` differ between API and provider | Provider log `"msg":"mock OIDC refused an authorization request"`. |
| Staff account lands on the no-access page | The database has no staff role for it (fresh database) | Run the guarded seed (3.1). |
| Back on the sign-in page: "Too many sign-in attempts" (`TOO_MANY_SIGN_IN_ATTEMPTS`) | More than `AUTH_RATE_LIMIT_PER_15_MIN` sign-ins from one IP in 15 minutes; on one machine every user and test is the same IP | Wait, or raise the value in the env file (`.env.example` uses 200; the code default is 20). Compose passes it to the API. API log `"msg":"sign-in rate limit reached"`. |
| Signing in to one local stack signs you out of another | Both use the same session cookie name | Set a different `SESSION_COOKIE_NAME` per stack (3.1). |

Logs never contain emails, names, passwords, cookies, codes, state values or tokens.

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
