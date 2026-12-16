# Fast Anything P1 ticket map

Generated 2026-11-25 from the master-session proposal list. No versioned ticket map existed before this file. Scope: one implementation step in worktree `calm-forest-0819`, docs only.

| ID | Title | State | Owner | Next action | Files |
| --- | --- | --- | --- | --- | --- |
| P1-a | Aggiungere capability fast-anything al probe ambientale | BLOCKED | unassigned; primary checkout owns the claimed files | Reconcile the 9 uncommitted files in the primary checkout first, then claim exclusive ownership of the probe script, its test, `bootstrap.md`, and `README.md`. Do not duplicate that work here. | `skills/pi-herdr-orchestrator/scripts/check-environment.mjs`, `skills/pi-herdr-orchestrator/scripts/check-environment.test.mjs`, `skills/pi-herdr-orchestrator/references/bootstrap.md`, `README.md` |
| P1-b | Dichiarare Fast Anything come capacità di profiling MCP e vietare al master i comandi mutanti | INTEGRATED | master control session, this worktree | Complete. No further action after the checks below. | `skills/pi-herdr-orchestrator/SKILL.md`, `skills/pi-herdr-orchestrator/references/routing.md`, `skills/pi-herdr-orchestrator/references/quality.md` |

## Boundaries

- PR #60 is not touched.
- Mutating Fast Anything commands `port`, `verify`, `enable`, `disable`, and `bench` are excluded, as are global install/upgrade and `pi auth print-api-key`/`print-bearer-token`.
- This worktree was clean before the edit; the P1-b files are clean in both this worktree and the primary checkout.

## Evidence

- `git status -sb` before edit: branch `worktree/calm-forest-0819`, no modified files.
- `pi mcp list`: `fast-anything: connected, 8 tools` (`fast_scan`, `fast_port`, `fast_verify`, `fast_enable`, `fast_disable`, `fast_bench`, `fast_report`, `fast_status`).
- `fast-anything --version`: `fast-anything 0.7.0`; global upgrade not authorized and not run.
- `node skills/pi-herdr-orchestrator/scripts/check-environment.mjs --json`: schema `pi-herdr-orchestrator/capability-report-v1`, no fast-anything capability yet; this is P1-a, held because of file overlap.
- PiWorkflow 6.4.0 and `@piewf/herdr` 6.4.0 are installed; the read-only discovery workflow completed. No pane was claimed.

## Integration verification

- Reviewer fallback: PASS from native `reviewer` agent `review-fast-p1b` after the PiWorkflow run was BLOCKED by `UNKNOWN_MODEL: cliproxyapi/gemini-4-hydrogen-xhigh`. The reviewer confirmed the read-only allow-list and the five-tool deny-list in `SKILL.md:20`, `quality.md:22-23`, and `routing.md:54`, and confirmed that the diff contains only the three documentation files.
- Re-run in this worktree: `pi mcp list` exit 0 with `fast-anything: connected, 8 tools`; `fast-anything --version` exit 0 with `fast-anything 0.7.0`; `node skills/pi-herdr-orchestrator/scripts/check-environment.mjs --json` exit 0 with schema `pi-herdr-orchestrator/capability-report-v1` and no fast-anything capability, confirming that P1-a remains unimplemented here.
- Re-run gates: `npm run check:json` exit 0, `npm run check:strict` exit 0 with `Required failures: 0`, `npm run lint` exit 0 with `46 files clean`, `git diff --check` exit 0, and `npm test` exit 0 with 133 tests, 133 pass, 0 fail, 0 cancelled, 0 skipped, 0 todo (`3834.294163 ms`).
- P1-a remains BLOCKED on the nine uncommitted files in the primary checkout. `check-environment.mjs`, its test, `bootstrap.md`, and `README.md` remain untouched here.
- No mutating Fast Anything command, global upgrade, token read, commit, push, merge, issue/PR close, or branch/remote action was performed. PR #60 is untouched. `/root/.pi/agent/agents/gentle-ai-verify.md` remains outside repository scope and was not modified.
- NOT VERIFIED: global Fast Anything 0.8.6 compatibility, mutating Fast Anything commands, global upgrade, token-reading commands, and the PiWorkflow review itself because of the unknown model. Risk: none; document-only; no runtime behavior changed.
