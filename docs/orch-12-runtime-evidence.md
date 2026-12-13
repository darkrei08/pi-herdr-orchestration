# ORCH-12 runtime evidence (#361)

Date: 2026-12-13. Scope: genuine PiWorkflow (PEW) lifecycle evidence on a
scratch ticket, replacing the hermetic-only tier for this path. Nothing in
this run was simulated: four role agents executed real tool calls in a real
isolated worktree and produced a real commit. Where a tier could not be
exercised, this record says so explicitly instead of claiming it.

## Run identity

- Workflow: `runtime-361-lifecycle`, foreground, state `completed`, delivery `delivered`.
- PEW run id: `e0e3fb93-0919-41f6-a8e6-8530e0ec8897`.
- Execution order: strictly sequential `developer -> tests-expert -> reviewer -> verifier` (each agent received the previous reports verbatim).
- Worktree: `.worktrees/runtime361`, branch `ticket/361-runtime-evidence`, base `origin/dev` @ `4cb61af6a6af39a98ef32652b6f1f41bb9c7c4a6` (test baseline 790).

| Agent label | PEW agent id | Tokens in / out / cache-read | Cost |
|---|---|---|---|
| `361-developer` | `e0e3fb93-…:65` | 132539 / 5295 / 550508 | 0 (not exposed) |
| `361-tests-expert` | `e0e3fb93-…:66` | 33381 / 3363 / 152236 | 0 (not exposed) |
| `361-reviewer` | `e0e3fb93-…:67` | 38436 / 4573 / 73284 | 0 (not exposed) |
| `361-verifier` | `e0e3fb93-…:68` | 35099 / 3836 / 86625 | 0 (not exposed) |

## Developer (commit `f8680753052a103de93ffd623e6dc92811be957d`)

Scratch ticket implemented exactly as briefed, test-first (red: module-not-found exit 1):

- `skills/pi-herdr-orchestrator/scripts/runtime-probe.mjs` (new): pure `probeRuntime({now})`, schema `runtime-probe/1`, CLI entrypoint printing JSON exit 0.
- `skills/pi-herdr-orchestrator/scripts/runtime-probe.test.mjs` (new, 2 tests).
- `scripts/test-count-baseline.json`: 790 -> 792 via `node scripts/test-all.mjs --update-baseline`.

Executed by the developer: targeted test 2/2 pass; `node scripts/lint.mjs` clean (109 files); full suite 792/792. GGA pre-commit hook: PASSED (after one provider failover: `cliproxyapi/go/deepseek-v4-pro:high` hit its usage limit, failover to `cliproxyapi/gemini-4-hydrogen-xhigh`). Exactly 3 files, 46 insertions, 1 deletion; tree clean after commit.

## Tests-expert (independent, read-only)

Verdict: ADEQUATE for the declared contract. Independently ran the targeted
test (2/2) and the full suite (792/792, baseline already aligned, no update
needed). Confirmed the tests pin the schema literal, assert exact
`generatedAt` for injected `Date` and string inputs, and check exact key set
and field types. Recorded minor gaps: the CLI entrypoint branch is not
covered by the automated test (manual CLI runs are the only evidence), and
invalid `now` input propagates `RangeError` unspecified.

## Reviewer (independent, read-only)

Verdict: PASS on the committed code. No critical or major findings; two
minor notes matching the tests-expert (unspecified invalid-`now` behaviour,
untested CLI branch). The reviewer session had no shell/exec tool, so its
test-execution claims are explicitly NOT RUN: the verdict rests on full file
reads and scope greps, with execution evidence carried by the developer,
tests-expert and verifier reports.

## Verifier (independent, read-only)

Verdict: PASS, 4/4 criteria re-executed by the verifier itself:

1. Exactly one commit above `4cb61af` touching only the 3 declared files.
2. `node --test …/runtime-probe.test.mjs` passes (2/2).
3. Direct CLI run exits 0 printing `{"schema":"runtime-probe/1",…}`.
4. `node scripts/test-all.mjs` passes 792/792 with baseline 792; lint clean.

Master re-verification after the run: targeted test 2/2 pass, CLI exit 0
with identical JSON shape, worktree clean at `f868075`.

## Mailbox tier: attempted, fail-closed (not simulated)

- Developer and later agents: `orch_report` was **not available** in their
  sessions (tool search returned no match); both conditional reports are
  recorded as NOT ATTEMPTED, 0 attempts, no fields invented.
- Master retrospective attempts for task `I#361-RUNTIME` (run `orch-361-runtime`):
  1. `WORKING` + PEW claim: refused — `PEW run … is terminal (completed); a WORKING report cannot claim it`.
  2. `READY` + PEW claim + branch: refused — `branch ticket/361-runtime-evidence does not match the PEW worktree reference for run …` (this workflow launched without PEW `withWorktree`, so the journal carries no worktree binding for the hand-made worktree).
  3. `READY` + PEW claim, no branch: refused — `candidate … is not an ancestor of the bound worktree (unknown): bound worktree HEAD cannot be resolved locally`.
  4. `READY` unbound (no claim): persisted as **BLOCKED seq=1** — the documented fail-closed downgrade, never READY.

Conclusion: the PEW-journal + independent-verifier tier is genuinely
exercised; a mailbox READY binding for a retrospective, non-`withWorktree`
workflow run is not achievable and correctly refuses. Binding future runtime
acceptance runs through PEW `withWorktree` plus in-session `orch_report`
availability is the follow-up needed to close the mailbox tier; until then
this path stays BLOCKED-honest, not green-by-simulation.

## Corroborating real runs (same session family)

- Wave-2 development workflow `3c9659be-4fee-4705-9c4a-afdfa8ee9708`: three
  developer agents in parallel worktrees produced commits `70d15812`,
  `e16741cb`, `8a97a680` (later PRs #368/#369/#370, all merged to `dev`).
- Independent review workflow `7a24f0fe-753a-465d-86c0-10ed613db76b`: SSG
  PASS; #328 and companion FAIL with concrete findings, fixed master-side
  (`b9ddafc`, `ca3102c`) before merge.

## NOT verified

- Mailbox READY/CLOSED binding for this run (see refusals above).
- Reviewer-session test execution (no shell in that session).
- CLI-branch regression coverage in the automated suite (manual CLI evidence only).
- Cost accounting beyond token counts (provider reports 0/unknown here).
