# Durable recovery matrix (ORCH-09, #292)

One real test per locally-owned failure mode in
`skills/pi-herdr-orchestrator/scripts/durable-recovery.test.mjs`
(12 tests). Modes with no local boundary are recorded as accepted-risk
with the upstream owner named; they are never faked locally.
Latencies below are measured in-test around the recovery call only
(fixtures and deliberate sleeps excluded), asserted against generous
bounds from the code (lock waiter 5000ms, stale-reclaim gate 15000ms).
Measured on the development host, 2026-12 run: full suite 577/577.

| # | Mode | Test / accepted-risk | Recovery latency (measured) |
|---|---|---|---|
| 1 | Agent crash | `kill -9` mid-lock child; waiter times out, reclaim after backdated mtime | waiter 5001ms (5s bound by design), reclaim 1ms after gate |
| 2 | Parent restart | Fresh child process re-reads bind, pending ask, graph; `planSupervisorRecovery` re-emits pending-ask | 4ms in-child, 76ms wall incl. spawn |
| 3 | Workflow interruption | ACCEPTED-RISK upstream (pi-extensible-workflows owns resume/replay + cold recovery). Local slice: interrupted run refuses bind/claim | slice <10ms; resume not measurable here |
| 4 | Quota exhaustion | ACCEPTED-RISK upstream (PEW owns token/wall enforcement and `workflow_resume`, E6). Local slice: `budget_block` advisory, loop/graph caps pure | advisory report 1ms; decisions sub-ms |
| 5 | Worker timeout | `resolveFanout`: TIMEOUT+NONE retries once then BLOCK; UNKNOWN effects block immediately. Killing a hung worker: host-owned accepted-risk | classify 1ms |
| 6 | Lost IPC | `herdr` off PATH: `liveAgents()` null, status `NO_HERDR`/`unverified`, persistence unaffected | status 85ms incl. spawn |
| 7 | Stale worktrees | Manual `rm -rf` of a registered worktree: inspect fail-closed (`statusChecked=false`, `dirty=null`); operator `git worktree prune` restores `not registered` | 3 inspects 100ms total |
| 8 | Concurrent retry | Two real concurrent binds (barrier-released children): exactly 1 exit 0, 1 exit 2 `second active execution`, seq 1, no `.tmp` residue. Bonus: concurrent graph saves keep `graph.json`/`events.jsonl` consistent | bind wall ~500ms; graph saves ~440-490ms |
| 9 | Failed reviewer | Local slice: failed entry + consumed retry budget => loop `cap`, no graph action. Real GGA/Gentle/Engram binaries: accepted-risk (verifiers injected by design, F6) | loop plan <1ms |
| 10 | Terminal-state persistence failure | Corrupt record never overwritten; CLOSED irreversible. Graph events backfill fixed (see below). No `fsyncSync` anywhere in `skills/pi-herdr-orchestrator/scripts/`: durability vs process crash only, never power-loss (accepted-risk) | backfill save 1ms |

## Fix landed with the tests

`saveGraphState` (`graph-supervisor.mjs`) previously appended only the
last transition to `events.jsonl`. A crash between the `graph.json`
rename and the append lost transitions permanently. It now backfills
every missing transition (by `index`) on each save. Mode 10b test
covers the crash-shaped fixture (`graph.json` ahead of `events.jsonl`).

## Observed semantics (not corruption)

Concurrent `loadGraphState` + `saveGraphState` has no CAS: under the
graph lock, last-writer-wins for the graph file. A stale writer is
refused instead: `saveGraphState` compares transition payloads by
index (canonically, recursively key-sorted) against BOTH persisted
copies — `events.jsonl` and the current `graph.json` — before any
write, and throws on a payload collision or a strict-prefix
(shorter) history, so neither a crash-shaped graph-ahead state nor a
divergent writer can silently lose a transition. Recorded by the
mode-8 bonus test.

## Known gaps recorded, not fixed here

- `planSupervisorRecovery` is not exposed as an extension tool; restart
  recovery is exercised in tests only.
- A single recovery attempt during a dead holder's first 15s fails at
  the 5s waiter timeout before reclaim eligibility; honest recovery is
  retry after 15s (mode 1 test asserts both phases).
- `git worktree prune` for manually deleted worktree dirs is an
  operator step; no repo CLI wraps it (mode 7 asserts the before/after
  states around the operator command).
