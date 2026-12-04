# Integration prompts

The instructions the user gave the Claude Code agent for this integration, saved as plain text (`.txt`, not Markdown, so the text is kept unchanged; the Markdown ASCII rule does not apply to them).

The agent wrote these files from the chat transcript at 2026-11-29T01:55+05:00 (recorded later than the messages were sent). The agent cannot see the exact send time of a message; the bounds below come from the agent's own command timestamps. The files reproduce the message text as the agent received it; trailing whitespace may differ from the original.

| File | Instruction | Received (bounds from agent timestamps) |
|---|---|---|
| `01-integration-prompt.txt` | Sequential slice integration with full evidence record (first prompt) | before 2026-11-29T00:55:02+05:00 (first agent command) |
| `02-decisions-after-preflight.txt` | Decisions 1 to 4 after the preflight report (1B merge, delivery folder, no seed, keep containers running) | between 00:55 and 01:22:03+05:00 |
| `03-decisions-after-1B-merge.txt` | Decisions 1 to 6 after the 1B merge (tag, plan.md, .env.example, no .env, orderflow_e2e, test database growth) | between 01:27:23 and 01:35:11+05:00 |
| `04-complete-13-slice-integration.txt` | Authorisation to integrate all 13 slices in one continuous execution | between 01:39:44 and 01:52:22+05:00 |

Where a later instruction differs from an earlier one, the later one is followed (for example: prompt 04 asks that integration fixes be recorded in `docs/evidence/workflow-log.md`, which prompt 01 had advised against; see `INDEX.md`, "How the evidence files are kept").
