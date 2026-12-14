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
supervisor's providerVerifier recomputes the candidate scope, config
digest and every file hash from git with packed code — those must
match exactly — while the fixture `output_digest` (all-zero) is NOT
verified against any provider output (no provider is exercised here);
the shape / stored-attestation / E8 reporter-link /
git-hash / scope layers all run in packed code).

## Scenarios

| # | Scenario | What it proves |
|---|---|---|
| 1 | pack+extract | tarball exists, packed mailbox present |
| 2 | claim (bind) | `bindTask` stamps ASSIGNED + `pew_binding{runId, expectedRole=developer, expectedAgentId=<developer agent>}` from the journal snapshot stamp and the pinned agentId |
| 3 | worker-report | delegated WORKING report under the bound run, advisory usage recorded |
| 4 | duplicate-execution-refused | a second PEW run reporting WORKING for the bound task is refused (`second active execution`); holder record unchanged |
| 5 | negative-self-review | the bound developer run/session submitting its own reviewer evidence for READY is refused (`self-review refused`, ORCH-03); holder record byte-identical |
| 6 | negative-same-run-reviewer | a reviewer agent/session inside the still-bound developer run is refused (`self-review refused`): terminal evidence requires a distinct successor **run**, not only a distinct agent/session/role |
| 6b | reviewer-successor-working-first | the reviewer successor's first report is a non-terminal WORKING: admitted without inheriting the predecessor's pinned developer `expectedAgentId`/`expectedRole` (successor binding is fresh; role re-pins deferred to this report, agentId cleared until the terminal re-pin) |
| 7 | reviewer-report (READY) | reviewer-evidence report from a **distinct reviewer PEW run/session/agent** (successor of the completed developer run, role stamp `reviewer`) reaches READY after its WORKING-first report (no `sameRun` self-review: the bound successor is pinned to the reviewer role and cites the developer predecessor) with `evidence_binding.status=verified`, `pew_binding.runId` = reviewer run, `pew_binding.expectedRole=reviewer` and `pew_binding.expectedAgentId` re-pinned to the reviewer agent (never the developer's) |
| 7a | reviewer-successor-replay | an identical READY replay from the now-bound reviewer successor is admitted unchanged: the persisted successor role itself is not self-review on a same-state replay |
| 7b | reviewer-successor-working | a later non-terminal WORKING report from the bound reviewer successor is admitted under its pinned `reviewer` role |
| 7c | negative-developer-under-reviewer-successor | a developer-role agent reporting WORKING under the reviewer successor run is refused (expected-agent / `role stamp mismatch` against the pinned reviewer agent+role); holder record byte-identical |
| 8 | verifier+closure (CLOSED) | fresh evidence from a **distinct verifier PEW run/session/agent** (successor of the completed reviewer run, role stamp `verifier`) closes the gate: CLOSED, lifecycle `closed`, `pew_binding.runId` = verifier run and persisted `expectedRole=verifier` + `expectedAgentId` re-pinned to the verifier agent |
| 9 | negative-forged-reviewer-identity | separate task: evidence carrying a free `reviewer` identity field is BLOCKED at the evidence allowlist (`evidence=blocked`), never READY |
| 10 | negative-wrong-sha-evidence | separate task: candidate-bound evidence with a wrong `file_hashes` SHA is BLOCKED (hash recomputation mismatch), never READY |
| 11 | negative-stripped-provenance | role stamp removed from the journal snapshot, then a CLOSED attempt with otherwise-valid evidence: **refused fail-closed** (`enforceAdmission` no-stamp terminal refusal) and the record is byte-identical afterwards |
| 12 | orch08-render (pure, NOT live) | `buildExecutionReport` over packed code produces a valid execution-report schema. This is a pure-function check only, **not** a live TUI/E2E rendering smoke and claims no live-rendering coverage; live TUI rendering is NOT RUN here (needs a live session; ORCH-10b owns the live smoke) |

Distinct fixture identities (developer `11111111-1111-4111-8111-111111111111` / `aaaaaaaa-1111-4111-8111-111111111111` / agent `dev`; reviewer `44444444-4444-4444-8444-444444444444` / `cccccccc-3333-4333-8333-333333333333` / agent `reviewer`; verifier `55555555-5555-4555-8555-555555555555` / `dddddddd-5555-4555-8555-555555555555` / agent `verifier`) prove only that the packed mailbox **enforces** distinct run/session/role-stamp reporters for bound terminal evidence and refuses self-review. They do **NOT** prove real agent independence: every evidence artifact is still synthesized in-process by this deterministic harness from git, no real reviewer/tests-expert/verifier agent runs, and a fixture identity can be fabricated by anyone who can write a journal. Real independence needs a live multi-agent run, which this hermetic suite does not perform.

Single-scheduler proof: a second PEW run's WORKING report is refused
by the packed mailbox (`second active execution`) and the holder
record is byte-identical before/after the refusal (asserted in the
harness). No count-over-one-record tautology is used as evidence.

Note on the config digest: packed `gitCandidateReview` hashes
`"AGENTS.md\\0"` (literal backslash-zero) as the separator. The harness
mirrors packed semantics exactly; see the comment in
`scripts/e2e-lifecycle.mjs`.

## Measured numbers (this host, 2026-12-12, green run after the tier-A identity rework)

Representative run (numbers vary slightly per run; the harness prints
the exact per-scenario wall-clock and cumulative launch count each run):

| Scenario | wall-clock | cumulative launches |
|---|---|---|
| pack+extract | ~800-900 ms | 2 (npm pack + tar) |
| claim (bind) | ~70 ms | 3 |
| worker-report | ~60-70 ms | 4 |
| duplicate-execution-refused | ~60-80 ms | 5 |
| negative-self-review | ~85-114 ms | 6 |
| negative-same-run-reviewer | ~104 ms | 7 |
| reviewer-successor-working-first | ~170 ms | 8 |
| reviewer-report (READY) | ~256-501 ms | 9 |
| reviewer-successor-replay | ~350-426 ms | 10 |
| reviewer-successor-working | ~253-297 ms | 11 |
| negative-developer-under-reviewer-successor | ~110-125 ms | 12 |
| verifier+closure (CLOSED) | ~234-432 ms | 13 |
| negative-forged-reviewer-identity (incl. its bind+worker, launches 14-16) | ~106-188 ms for the gated report | 16 |
| negative-wrong-sha-evidence (incl. its bind+worker, launches 17-19) | ~127-204 ms for the gated report | 19 |
| negative-stripped-provenance (incl. its bind+worker, launches 20-21) | ~89-123 ms for the refused closure; 22 total | 22 |
| **Total** | **~2.9-7.7 s (host-dependent)** | **22 counted launches incl. npm pack + tar; 20 mailbox-phase node children** |

All children are sequential `node` subprocesses in temp dirs that are
removed afterwards; no leftover processes, no Docker, no network.

### Comparison with ORCH-10b (`docs/evidence/orch-10b-remeasure.md`)

| ORCH-10b metric (n=1, busy host) | This suite |
|---|---|
| Workflow admission ~11.4 s (watch item, trigger 13.6 s) | not comparable: no live provider/workflow launch in the hermetic core; the packed-admission subprocess phases cost ~60-270 ms each |
| Node suite 15.8 s / 577 tests (ORCH-10b) | measured here: `node scripts/test-all.mjs` exit 0, 579 tests executed, baseline 579 (wrapper test adds ~2 s + 1 test) |
| Host budget | sequential scenarios, temp dirs cleaned, 22 counted launches (20 mailbox-phase node children + npm pack + tar); no Pi workflow/provider fan-out |

## Wiring

`scripts/e2e-lifecycle.test.mjs` wraps the harness as one `node --test`
test; `node scripts/test-all.mjs` discovers it automatically (glob
`scripts/*.test.mjs`) and runs it (locally measured 2026-12-12 on
this host: `node scripts/test-all.mjs` exit 0, 579 tests executed;
re-run that command to reproduce, no CI evidence is claimed here).
`npm run test:e2e` remains the standalone one-command
entry. Baseline 578 -> 579 was updated via
`node scripts/test-all.mjs --update-baseline` after a green local run on
2026-12-12 (this host; reproduce with the command above).

## NOT verified here

- Branch/worktree remote policy (`origin/dev` base and its
  fetch/push rules): the candidate repo is a hermetic local fixture
  with no origin remote. Its structure does mirror the branch model
  (local `dev` integration base, ticket branch checked out in its own
  linked worktree, never both branches in one checkout), but the
  origin/dev remote policy itself is NOT exercised or claimed here;
  that is enforced by the worktree tooling and this repo's workflow,
  not by this suite.
- Real reviewer/tests-expert/verifier agent independence: the distinct run/session/agent identities above are deterministic journal fixtures driven by one harness process; they enforce shape and distinctness in packed code but prove nothing about real agents. A live multi-agent run is required for that claim.
- Live Pi/workflow runtime, Herdr panes, TUI rendering (ORCH-08 live
  surface, ORCH-10b workflow admission): needs a live session/provider;
  ad-hoc fresh-process smoke stays ad hoc, outside the maintained suite.
- Real GGA/Engram verifier binaries: F6 injected-fake seam by design
  (ORCH-09 accepted-risk #9); the recomputing verifier above replaces
  only the provider layer, all stored/shape/git layers are real.
- Power-loss durability: no `fsyncSync` in the mailbox scripts
  (ORCH-09 accepted-risk #10).
