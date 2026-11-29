# Final demo readiness checklist

Prepared by the Claude Code agent on 2026-11-29 from the integration records. READY means automated evidence exists in the repository; it does not mean a person has shown it. NEEDS HUMAN means a team member must do or confirm it. Nothing here is a sign-off.

| Demo item | Status | Evidence |
|---|---|---|
| Working product and major flows | READY (automated) / NEEDS HUMAN (live demo) | `docs/evidence/integration/GATE5.md` sections 1 and 2: whole browser suite 32 passed, 1 skipped (opt-in) on final `main`; `docs/RUN_AND_ACCESS.md` to start it |
| Core requirements | READY (automated) | `GATE5.md` section 3; per-slice testing evidence tables in `docs/evidence/integration/S*.md` section G |
| plan.md evolution | READY | `docs/plan-history/README.md` (retrieval commands, snapshot index), `docs/plan-history/plan-after-*.md` (13 snapshots, each identical to `git show integrated-<slice>:plan.md`); `git log --follow -- plan.md` lists 21 commits |
| Vertical-slice decomposition | READY | `plan.md` sections 3 and 4; one branch per slice (`slice/1C-...` to `slice/5C-...`), each merged with `--no-ff` (`git log --graph`) |
| At least one complete implementation loop | READY | `docs/evidence/integration/S1E.md`: Gate 1, apply, failing first run (1E-A11), root cause, fix `deb5374`, re-run, commit, merge, post-merge run, tag; also `S5A.md` (refunds SQL fixture) |
| An AI output that was revised or rejected | NEEDS HUMAN (a team member must choose, confirm and own one) | Real candidates in the records, listed in `docs/evidence/integration/INDEX.md` "Rejected or revised approaches": (1) delivered test 1E-A11 revised (`deb5374`); (2) delivered dispatch confirmation title revised to the PRD text (`8bf6b73`); (3) delivered offline test file revised (`395d61d`); (4) delivered refunds SQL test revised (`72ccaf3`); (5) the agent's own first 5C-S08 test revised after a mutation run; (6) the agent's proposal to stop Docker containers, rejected by the user; (7) running the browser suite with six workers, revised to one worker |
| Integration of multiple slices | READY | 13 merges into local `main`, tags `integrated-S1C` to `integrated-S5C`; whole browser suite re-run on `main` after every merge (`docs/evidence/test-evidence.md`, section "Local integration results (agent)") |
| Testing evidence | READY | `GATE5.md`; `docs/evidence/integration/logs/`; testing evidence tables (columns Slice / Requirement, Test Type, Input / Condition, Expected Result, Actual Result, Pass / Fail) in each `S*.md` |
| One CCP trade-off / alternative | READY | `docs/FINAL_PROJECT_REPORT.md` section 4 (trade-off: integrity in the database; alternatives from ADR-010, ADR-012, ADR-013/015, ADR-022) |
| Individual contributions | NEEDS HUMAN | `docs/evidence/integration/GROUP_CONTRIBUTION_LOG.md` and `FINAL_PROJECT_REPORT.md` section 6: member rows are "(member to fill)" |
| Demo rehearsal (plan: Gate 5) | NEEDS HUMAN | Not done by anyone in this integration; the automated demo path 5B-E01 to E07 (scenario 68) passed and is not a rehearsal |
| Human decisions and gate sign-offs | NEEDS HUMAN | `plan.md` sections 9 and 10 are unchanged; every slice record has "Accept / Revise / Reject: PENDING" |
| Docker Compose demo (NFR-08) | NOT AVAILABLE (not verified) | The running Docker stack was kept untouched at the user's request and still serves Slice 1B |
