# OrderFlow AI - Project Report (Ibrahim Tahir portion)

Prepared for submission: 2026-11-29T22:24:10+05:00 (PKT). This is the package preparation time; Git in the member's repository records the actual commit, merge and tag times.

Scope of this package: the portion of OrderFlow AI assigned to Ibrahim Tahir (25I-3059): Slices 1A, 1B, 1C and 1E, the Overall Process Lead duties (Git workflow, plan.md sign-off, plan history workflow) and the UI enhancements he requested. Slices 1D, 1F, 2A, 2B, 2C, 3, 4A, 4B, 5A, 5B and 5C belong to Ihtesham, Taha and Ahmed and are not claimed here. The source tree is the repository snapshot at the end of Slice 1E (it contains Slice 1D files because 1E depends on the catalogue).

## Product and implementation scope

OrderFlow AI lets a small Pakistani home-decoration business take orders online and work them in a staff queue. This portion delivers: sign-in and role-based landing with RBAC, sessions, CSRF and append-only audit (1A); the storefront, server-priced idempotent checkout and My orders with customer isolation (1B); the mock confirmation email outbox and the token status link (1C); and the scoped staff queue, search and manual orders (1E). Payment verification, dispatch, offline mode, stock, address changes, cancellation, refunds and reports belong to other members.

## Architecture and implementation

A React and Vite web client calls one Express API; the API validates input with Zod, enforces permissions with requirePermission and staffOrderScope, and writes to PostgreSQL through Prisma and parameterised SQL. Business rules that must never fail are also enforced in the database: lifecycle graph trigger, set-once columns, CHECK constraints, append-only audit and role grants (the app role has no DELETE or TRUNCATE). Prices are computed on the server with decimal arithmetic; the client sends an expected total and receives PRICE_CHANGED when it differs. Identical requests are made idempotent by a request_id key serialised with a transaction-scoped advisory lock. The confirmation email row is inserted in the same transaction as the order and delivered through an EmailAdapter after commit; delivery failure is audited and never fails the order.

## Verification

Verification in this package: on 2026-11-29 between 22:06 and 22:15 PKT the packaged source was checked in the build environment (Node 22.23.5, PostgreSQL 16 on a throwaway cluster, system Chrome). lint, typecheck and format:check exited 0. npm test passed 125 of 126 as delivered (1E-A11 failed on a fresh database) and 126 of 126 after a test-isolation fix; npm run test:sql passed 39 of 39; the Playwright suite passed 22 with 1 opt-in case skipped and 0 failed. Logs are in verification/logs/.

Reported by the member's integration log (not reproduced here): all 13 later slices merged into local main with every automated check green on the final main (unit and API 315 of 315, SQL 107 of 107, browser 33 passed with 1 opt-in case skipped). See testing.md.

## Complex computing problem analysis

1. Problem: let anonymous visitors, customers and several staff roles use one order system so that each sees and does only what the rules allow, while totals, order numbers and emails stay correct when requests repeat or race.
2. Complexity: price changes between bag and submit; double clicks and retries; concurrent first sign-ins of the same identity; customer and staff roles that must never share an account; staff who must not see unpaid orders; phone numbers that are sensitive search keys; an email side effect tied to a financial record.
3. Trade-off: correctness and privacy were chosen over convenience: server pricing with a price-consent check instead of trusting the client; exact phone matching with its own rate limit instead of partial search; one email row in the order transaction instead of sending first; HttpOnly session cookies instead of tokens in browser storage.
4. Alternatives: INSERT ... ON CONFLICT DO NOTHING versus an advisory lock for idempotency (the lock was chosen; behaviour is the same and tested in 1B-A13); sending email synchronously versus an outbox row plus after-commit delivery; fuzzy phone search versus exact normalised search; a Shopify-based design (plan v01) versus the standalone system; JWTs in the browser versus server sessions.
5. Integration: one shared order-creation path serves customer and manual orders; shared Zod schemas and the permission map are used by API, web and database tests (1A-04 compares map and migrated roles); staffOrderScope is reused by list and detail; the migration chain 0001 to 0005 adds only what each slice uses.
6. Evaluation: 64 cases for 1A, 44 for 1B, 20 for 1C and 30 for 1E were re-run and pass (one of them only after a test-isolation fix); the original runs measured the queue API at p95 12 ms and the first render at 747 ms with 100 orders on a 2-core sandbox; the member's final main run measured p95 20 ms and 320 ms. These are development-machine figures, not a load test.
7. Feasibility and scalability: one API process and one PostgreSQL instance suit the stated shop. The queue uses paging and indexes (orders_queue_idx, orders_phone_normalized_idx). Long-lived test databases slowed the browser suite on the member's machine, which shows the need for fresh databases per run and for measuring on the target host.
8. Ethics and privacy: customers read only their own orders; staff see only orders in scope; emails and logs carry no address or phone; the audit log is append-only; demo identities and orders are synthetic; payments and email are mock; AI use is disclosed and contributions are attributed by Git, not asserted.

## Challenges and limitations

- The AI-delivered test 1E-A11 only passed with data left by other tests; it was found on a fresh database and fixed.
- Docker was not available in the build environment; Compose behaviour was verified only in the original runs.
- The repository README and AGENTS.md contain stale statements (README says no application code exists; db:reset is listed but missing).
- The UI work after Slice 1E is on the member's local main and is documented but not included as source.
- Gate 4 decisions for 1B, 1C and 1E, conformance reviews by another member, manual device checks and the Gate 5 rehearsal are not recorded.

## Group participation

Four members own the 15 slices (plan.md section 1). Ibrahim Tahir owns 1A, 1B, 1C and 1E and the Process Lead role. The code was generated and revised with AI assistance; actual reviews, modifications, commits and decisions must be recorded in group-contribution-log.md and the slice evidence files, and invented retrospective records are not substituted.

## Execution

See README.md and deployment.md.

## Disclosure

No individual review history, Docker Compose re-run, real phone or tablet check, assistive-technology test, five-participant usability result or measured NFR timing from a target machine was supplied for this package. Gate 4 Accept, Revise or Reject decisions are recorded in plan.md only for Slice 1A. The UI work after Slice 1E exists only on the member's local main; this package documents it from the member's Claude Code log and does not include its source (see ui-enhancements/UI_ENHANCEMENTS.md).
