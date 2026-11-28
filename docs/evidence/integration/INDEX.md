# Integration evidence index

Local integration of the 13 delivered slices (S1C to S5C) into local `main`, one branch per slice, merged with `--no-ff`, never pushed. Agent: Claude Code agent (Opus 5.5), supervised by: (human to fill). Started 2026-11-29T00:55:02+05:00.

Baseline: `pre-delivery-main` (annotated tag) on `501c959`, the merge of Slice 1B (`31305b4`) into main. See `00-preflight.md`.

## How the evidence files are kept

- `00-preflight.md`: one-time checks, the 1B merge, the isolated environment.
- `S<slice>.md` (for example `S1C.md`): the full record of one slice (identity, gates 1 to 4, timeline, testing evidence table, failures, human decision left PENDING).
- `logs/<slice>-branch/` and `logs/<slice>-main/`: redacted command output tails (colour codes stripped; secrets, passwords and database URLs replaced by `<redacted:...>`).
- `prompts/`: the user's instructions, saved as text.
- `GROUP_CONTRIBUTION_LOG.md`: member rows from repository facts only.
- `docs/plan-history/`: `plan.md` snapshot after each slice.
- `docs/evidence/workflow-log.md` and `docs/evidence/test-evidence.md`: each delivered slice replaces these two files whole. Prompt 04 asks that integration fixes be recorded in `workflow-log.md`, so the agent keeps one section at the end of each file, "Local integration (agent)", and appends it again after every apply (the slice's evidence commit restores it). The delivered text above that section is unchanged.
- Isolated test artefacts that are too large for the repository (Playwright traces and HTML reports) stay outside it, in `~/orderflow-integration-work/e2e-artifacts/<label>/`.

## How the checks are run (all slices)

| Check | Command | Database |
|---|---|---|
| Lint, typecheck, format, build | `npm run lint`, `npm run typecheck`, `npm run format:check`, `npm run build` | none |
| Unit and API integration | `npm test` through `run-isolated-tests.sh` | a new disposable `orderflow_t_<timestamp>_<pid>`, dropped after the run |
| SQL contract | `npm run test:sql` through `run-isolated-tests.sh` | a new disposable database, dropped after the run |
| Migrations and seed for browser tests | `npm run db:migrate`, `ALLOW_DESTRUCTIVE_SEED=true npm run db:seed` (guarded) | `orderflow_e2e` only (persistent) |
| Browser | `npm run test:e2e -- <guide filter>` (or the whole suite) against isolated servers on 3100, 4001, 5174, 4101 | `orderflow_e2e` |

The delivery's `verify-slice.sh` is not run as delivered: it would migrate the database named in `.env.example` (`orderflow`) and run the tests on `orderflow_test`, which the user forbade. `verify-all.sh` in `~/orderflow-integration-work/bin/` runs the same steps safely. `orderflow` (the dev database behind the running Docker app) is never migrated, so the Docker app stays on Slice 1B.

## Slices

| Slice and requirement(s) | Leading member | Acceptance criteria (reference) | Mode | AI chat/task reference | Iterations / correction loops | Test/check result | Human decision | Major issue/change | plan.md version/commit | Integration status |
|---|---|---|---|---|---|---|---|---|---|---|
| S1C confirmation email and status link | (human to fill) | PRD 12 scenarios 29, 36 (plan.md 4, 1C) | HITL | delivery session_01X9BVubpxetrrYRMaGN8MYU; integration session 2026-11-29; record `S1C.md` | none in the slice; 2 agent tooling corrections (manifest listing, verbose reporter re-run) | branch: unit 85 passed (85) / SQL 24 passed (24) / browser confirmation-email: 2 passed; main: unit 85 passed (85) / SQL 24 passed (24) / whole browser suite 19 passed; lint, typecheck, format, build exit 0 on both | PENDING | Adds email_outbox (0003), mock email adapter, status link /track, Admin & Health shell | v03.3, blob `0c25dd35311a` at `539a918` | merged `539a918`, tag `integrated-S1C`, branch tip `bb1949d` frozen |
| S1D catalogue, photos, delivery charge | (human to fill) | PRD 12 scenario 35 | HITL (file upload) | delivery session_01X9BVubpxetrrYRMaGN8MYU; integration session 2026-11-29; record `S1D.md` | none in the slice | branch: unit 103 passed (103)/ SQL 34 passed (34)/ browser catalogue: 2 passed ; main: unit 103 passed (103)/ SQL 34 passed (34)/ whole browser suite 21 passed ; lint, typecheck, format, build exit 0 on both | PENDING | Adds product_images and system_settings (0004), photo upload pipeline (multer 2.x, sharp), Products and Settings pages; DELIVERY_CHARGE_PKR env removed in favour of system_settings.delivery_charge_pkr | v03.3, blob `c4f9fdad63a7` at `7cd936b` | merged `7cd936b`, tag `integrated-S1D`, branch tip `eef278b` frozen |
| S1E staff queue, search, manual orders | (human to fill) | PRD 12 scenarios 6, 45, 67 | HITL (authorization) | delivery session_01X9BVubpxetrrYRMaGN8MYU; integration session 2026-11-29; record `S1E.md` | 1 correction loop: 1E-A11 failed on a fresh database (fixture needed a product); fix deb5374; re-run passed | branch: unit 126 passed (126)/ SQL 39 passed (39)/ browser orders-queue: 1 skipped 1 passed ; main: unit 126 passed (126)/ SQL 39 passed (39)/ whole browser suite 1 skipped 22 passed ; lint, typecheck, format, build exit 0 on both | PENDING | Adds staffOrderScope, staff queue and search (0005), phone search guard, manual orders; test fixture fix deb5374 | v03.3, blob `95b277801db9` at `38d064c` | merged `38d064c`, tag `integrated-S1E`, branch tip `4986a61` frozen |
| S1F payment verification | (human to fill) | PRD 12 scenarios 3, 4, 5, 30, 54 | HITL (payment) | delivery session_01X9BVubpxetrrYRMaGN8MYU; integration session 2026-11-29; record `S1F.md` | none in the slice | branch: unit 148 passed (148)/ SQL 47 passed (47)/ browser payments: 1 passed ; main: unit 148 passed (148)/ SQL 47 passed (47)/ whole browser suite 1 skipped 23 passed ; lint, typecheck, format, build exit 0 on both | PENDING | Adds payment_events (0006), signed mock webhook (raw body HMAC, idempotent), lifecycle module, manual confirmation, PAYMENT_ISSUE review, payment:simulate; orders_guard_update strengthened | v03.3, blob `faf41703e555` at `964f64f` | merged `964f64f`, tag `integrated-S1F`, branch tip `a59da12` frozen |
| S2A staff workspace and checklist | (human to fill) | PRD 12 scenarios 7, 18, 33, 44, 46, 63, 64 | HITL (permissions) | delivery session_01X9BVubpxetrrYRMaGN8MYU; integration session 2026-11-29; record `S2A.md` | none in the slice (1 Gate 3 pattern false positive reviewed) | branch: unit 161 passed (161)/ SQL 53 passed (53)/ browser checklist: 1 passed ; main: unit 161 passed (161)/ SQL 53 passed (53)/ whole browser suite 1 skipped 24 passed ; lint, typecheck, format, build exit 0 on both | PENDING | Adds order_notes (append-only), checklist_epoch (0007), checklist service with row lock and canPerformStep, Needs attention counts, Owner-only Admin staff mode | v03.3, blob `f10317c81429` at `c3ff711` | merged `c3ff711`, tag `integrated-S2A`, branch tip `c970796` frozen |
| S2B dispatch and delivery | (human to fill) | PRD 12 scenarios 8 to 14, 16 | HITL (dispatch) | delivery session_01X9BVubpxetrrYRMaGN8MYU; integration session 2026-11-29; record `S2B.md` | 1 correction loop: dispatch dialog title lacked the PRD '#' (found by wording review); fix 8bf6b73; re-run passed | branch: unit 173 passed (173)/ SQL 61 passed (61)/ browser dispatch: 1 passed ; main: unit 173 passed (173)/ SQL 61 passed (61)/ whole browser suite 1 skipped 25 passed ; lint, typecheck, format, build exit 0 on both | PENDING | Adds dispatches (0008) with precondition trigger, one transaction dispatch with row lock and version, delivery, tracking search; dialog title aligned to PRD FR-06 | v03.3, blob `05a24fcd2ee5` at `7324608` | merged `7324608`, tag `integrated-S2B`, branch tip `2ca1a93` frozen |
| S2C offline mode | (human to fill) | PRD 12 scenarios 20 to 24, 34, 42, 43 | HITL (override) | same | not started | not started | PENDING | | | not started |
| S3 stock availability requests | (human to fill) | PRD 12 scenarios 55 to 59 | HITL (stock holds) | same | not started | not started | PENDING | | | not started |
| S4A address change requests | (human to fill) | PRD 12 scenarios 19, 38, 39, 40, 48 to 51, 53 | HITL (reset rules) | same | not started | not started | PENDING | | | not started |
| S4B cancellation and Needs attention | (human to fill) | PRD 12 scenarios 15, 41, 52 | HITL | same | not started | not started | PENDING | | | not started |
| S5A refund applications | (human to fill) | PRD 12 scenarios 25, 61 | HITL | same | not started | not started | PENDING | | | not started |
| S5B reports and demo path | (human to fill) | PRD 12 scenarios 26, 27, 60, 62, 68 | HITL (reports) | same | not started | not started | PENDING | | | not started |
| S5C users, roles, Admin and Health | (human to fill) | plan.md 4, 5C acceptance criteria (no PRD scenario) | AFK for UI, HITL for role rules | same | not started | not started | PENDING | | | not started |

## Rejected or revised approaches (real, with references)

| When | Approach | What happened instead | Reference |
|---|---|---|---|
| 2026-11-29T00:55+05:00 | Prompt 01: seed the local development database `orderflow` | Not approved by the user (data must be preserved); a separate `orderflow_e2e` was created and seeded | `prompts/02-decisions-after-preflight.txt`, `prompts/03-decisions-after-1B-merge.txt`, `00-preflight.md` |
| 2026-11-29T00:55+05:00 | Agent proposal: stop the Docker `api`, `web`, `mock-oidc` containers to free ports | Rejected by the user; isolated servers on ports 3100, 4001, 5174, 4101 instead | `prompts/02-decisions-after-preflight.txt` |
| 2026-11-29T00:55+05:00 | Prompt 01: create `.env` with random local values | Not approved by the user; settings file kept outside the repository; database passwords unchanged | `prompts/03-decisions-after-1B-merge.txt` |
| 2026-11-29T01:23+05:00 | Run `npm test` and `npm run test:sql` on the shared `orderflow_test` | User did not approve its growth; replaced by one disposable database per run | `prompts/03-decisions-after-1B-merge.txt`, `00-preflight.md` |
| 2026-11-29T01:36+05:00 | First generation of the settings file (`node -I`, an invalid Node flag) | Failed and produced an empty file; regenerated with `node -` | `00-preflight.md` |
| 2026-11-29T01:53+05:00 | First version of the automated Gate 3 code checks | Flagged code already present before the slice and correct `Decimal.toFixed(2)` calls; revised to report only hits new since the slice base, and to look only for float patterns (`parseFloat`, `Number(...)` on amounts) | `~/orderflow-integration-work/bin/slice-tools.sh` |
| 2026-11-29T02:11+05:00 | S1E: delivered test 1E-A11 as shipped (relied on product rows from other test files) | Failed on a fresh disposable database; fixed by fix commit `deb5374` (the test creates its own product; assertions unchanged); a team member must confirm and own this correction | `S1E.md` section J, `logs/S1E-branch-attempt1/` |
| 2026-11-29T02:26+05:00 | S2B: delivered dispatch confirmation title 'Dispatch order <number>?' and its test (no '#') | Revised to the fixed PRD FR-06 text 'Dispatch order #<number>?' in fix commit `8bf6b73`; a team member must confirm the wording and own this correction (guide human task) | `S2B.md` section J, `logs/S2B-branch-attempt1/` |
