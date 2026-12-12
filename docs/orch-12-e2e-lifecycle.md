# ORCH-12 E2E acceptance suite (#295)

One command, hermetic, against the **packed** artifact (never the raw
source tree for the lifecycle core):

```bash
npm run test:e2e          # or: node scripts/e2e-lifecycle.mjs
```

`scripts/e2e-lifecycle.mjs` runs `npm pack`, extracts the tarball to a
temp dir, and drives the packed `mailbox.mjs` / `review-contract.mjs` /
`execution-graph.mjs` in fresh subprocesses. No network, no provider
calls (the GGA/Engram verifier binaries are not exercised; the
supervisor's providerVerifier recomputes the full candidate review from
git with packed code — scope, config digest and every file hash must
match exactly — and the shape / stored-attestation / E8 reporter-link /
git-hash / scope layers all run in packed code).

## Scenarios

| # | Scenario | What it proves |
|---|---|---|
| 1 | pack+extract | tarball exists, packed mailbox present |
| 2 | claim (bind) | `bindTask` stamps ASSIGNED + `pew_binding{runId, expectedRole=developer}` from the journal snapshot stamp |
| 3 | worker-report | delegated WORKING report under the bound run, advisory usage recorded |
| 4 | duplicate-execution-refused | a second PEW run reporting WORKING for the bound task is refused (`second active execution`); holder record unchanged |
| 5 | reviewer-report (READY) | reviewer-evidence artifact synthesized in-process by the harness (NOT produced by an independent reviewer agent; independence is not claimed) reaches READY with `evidence_binding.status=verified` |
| 6 | verifier+closure (CLOSED) | fresh evidence closes the gate: CLOSED, lifecycle `closed` |
| 7 | negative-stripped-provenance | role stamp removed from the journal snapshot, then a CLOSED attempt with otherwise-valid evidence: **refused fail-closed** (`assertE3Join` role stamp mismatch) and the record is byte-identical afterwards |
| 8 | orch08-render (pure) | `buildExecutionReport` over packed code produces a valid execution-report schema; live TUI rendering is NOT RUN here (needs a live session; ORCH-10b owns the live smoke) |

Single-scheduler proof: a second PEW run's WORKING report is refused
by the packed mailbox (`second active execution`) and the holder
record is byte-identical before/after the refusal (asserted in the
harness). No count-over-one-record tautology is used as evidence.

Note on the config digest: packed `gitCandidateReview` hashes
`"AGENTS.md\\0"` (literal backslash-zero) as the separator. The harness
mirrors packed semantics exactly; see the comment in
`scripts/e2e-lifecycle.mjs`.

## Measured numbers (this host, 2026-12-12, two consecutive green runs)

Representative run (numbers vary slightly per run; the harness prints
the exact per-scenario wall-clock and cumulative launch count each run):

| Scenario | wall-clock | cumulative launches |
|---|---|---|
| pack+extract | ~800-900 ms | 2 (npm pack + tar) |
| claim (bind) | ~70 ms | 3 |
| worker-report | ~60-70 ms | 4 |
| duplicate-execution-refused | ~60-80 ms | 5 |
| reviewer-report (READY) | ~170-270 ms | 6 |
| verifier+closure (CLOSED) | ~180-240 ms | 7 |
| negative-stripped-provenance (incl. its bind+worker, launches 8-9) | ~85 ms for the refused closure; 10 total | 10 |
| **Total** | **~1.7-2.0 s** | **10 mailbox-phase launches (git subprocesses not counted)** |

All children are sequential `node` subprocesses in temp dirs that are
removed afterwards; no leftover processes, no Docker, no network.

### Comparison with ORCH-10b (`docs/orch-10b-remeasure.md`)

| ORCH-10b metric (n=1, busy host) | This suite |
|---|---|
| Workflow admission ~11.4 s (watch item, trigger 13.6 s) | not comparable: no live provider/workflow launch in the hermetic core; the packed-admission subprocess phases cost ~60-270 ms each |
| Node suite 15.8 s / 577 tests (ORCH-10b) | measured here: `node scripts/test-all.mjs` exit 0, 578 tests executed, baseline 578 (wrapper test adds ~2 s + 1 test) |
| Host budget | sequential scenarios, temp dirs cleaned, 10 short-lived node children; no Pi workflow/provider fan-out |

## Wiring

`scripts/e2e-lifecycle.test.mjs` wraps the harness as one `node --test`
test; `node scripts/test-all.mjs` discovers it automatically (glob
`scripts/*.test.mjs`) and runs it (measured: exit 0, 578 tests
executed). `npm run test:e2e` remains the standalone one-command
entry. Baseline 577 -> 578 was updated via
`node scripts/test-all.mjs --update-baseline` after a green run on
2026-12-12 (this host).

## NOT verified here

- Branch/worktree policy (`origin/dev` base, one worktree per ticket):
  the candidate repo is a hermetic local fixture (local `dev` branch,
  synthetic ticket branch). It does NOT validate the origin/dev
  policy; that is enforced by the worktree tooling and this repo's
  workflow, not by this suite.
- Live Pi/workflow runtime, Herdr panes, TUI rendering (ORCH-08 live
  surface, ORCH-10b workflow admission): needs a live session/provider;
  ad-hoc fresh-process smoke stays ad hoc, outside the maintained suite.
- Real GGA/Engram verifier binaries: F6 injected-fake seam by design
  (ORCH-09 accepted-risk #9); the recomputing verifier above replaces
  only the provider layer, all stored/shape/git layers are real.
- Power-loss durability: no `fsyncSync` in the mailbox scripts
  (ORCH-09 accepted-risk #10).
