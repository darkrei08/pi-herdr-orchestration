# ADR-001: Minimum canonical execution contract (ticket to closure)

- Status: PROPOSED (architect draft revised per oracle critique for ORCH-03, issue #286; operator ratification pending)
- Date: 2026-12-10
- Scope: DECISIONS + SPEC only. No runtime code in this ticket. Enforcement belongs to ORCH-05 (#288).

## 1. Context and decision summary

1. ORCH-02 (COMPARISON.md G1/G2) found no single machine-readable contract linking
   ticket -> workflow -> role -> agent -> session -> worktree -> evidence -> review -> closure,
   and no cross-process event contract (PiWorkflow events are in-process; mailbox events are files).
2. The current stack already owns most fields: PiWorkflow (PEW) 6.4.0 run/journal/budget records,
   this repo's mailbox task records and candidate-bound evidence, Git objects, and Herdr transport.
3. Decision: one execution header per task attempt, built only from existing fields where they exist
   (section 6); a FUTURE field is admitted only where a verified join is impossible today (role name,
   override record, event envelope identity); an UPSTREAM field is named where only PEW can persist it.
4. No new database, broker, framework, or second scheduler. Engram is not a
   state owner, but it IS on the terminal critical path today: terminal
   `verified` requires `memory.provider==="engram"` + `status==="PERSISTED"`
   with a receipt (`mailbox.mjs:201-218`), and the provider verifier spawns
   `engram export` and fails closed without it (`mailbox.mjs:440-466`). An
   Engram outage therefore blocks READY/CLOSED until repaired (F1; outage
   semantics in sections 2, 7 and invariant 12). Beacon, Taskbus, and the TUI
   are read-only projections (see section 2).
5. Trust rule: a worker supplies claims, never provenance (section 3). Verification reads the PEW
   journal, the session registry, Git objects, and mailbox transitions written by the supervisor.
   The named stores are plain JSON on one filesystem under one OS user: they are not writable
   through the normal report APIs, but they ARE writable by any local shell. The integrity
   property that holds is content addressing: evidence hashes are recomputed by the verifier.
6. Enforcement is cooperative-agent only. There is NO sandbox or security-isolation claim (section 3).

Positive reference: issue #281 / PR #296 (PiWorkflow run `34d82656-06ff-4f3f-979f-17854e09d2b7`:
developer commit `354cdf7`, independent reviewer PASS, master re-verification, CI) — the chain this
contract formalises. Negative reference: issue #282 (self-declared extension `source` accepted as
provenance) — the exact failure mode section 3 forbids.

## 2. Authoritative ownership matrix

One authoritative owner per row. "Existing field" quotes the real field name and its source;
no replacement names are invented. Status: `enforced` = a gate rejects on violation today,
`recorded-not-verified` = persisted but nothing checks the join, `absent` = no field exists.
ORCH-05 enforcement point names the gate ORCH-05 must add (E1-E9, section 9).

| Mission field | Authoritative owner (existing component) | Existing field / record (exact name + citation) | Status today | ORCH-05 point |
|---|---|---|---|---|
| Engineering task identity | This repo mailbox (local) | `task` (mailbox entry, `skills/pi-herdr-orchestrator/scripts/mailbox.mjs:1050`); collision guard `task mailbox collision` (`mailbox.mjs:747`) | enforced (one record per task id in a run) | E1 |
| GitHub ticket binding | GitHub (external); binding recorded by master in mailbox | `task` string convention `I#42` / issue ref (state-protocol.md canonical envelope, `skills/pi-herdr-orchestrator/references/state-protocol.md:44-54`); mailbox has no typed GitHub ref field | recorded-not-verified | E1 |
| Local task identity without GitHub | This repo mailbox (local) | `task` (same field; `kind` in envelope is `progress`/`result`, `mailbox.mjs:1046`) | enforced | E1 |
| Workflow template identity | PEW registry / catalog | `workflowName` (`WorkflowEventBase`, `pi-extensible-workflows@6.4.0 dist/src/types.d.ts:118-125`); `LaunchSnapshot.metadata.name` (`types.d.ts:467`) | recorded-not-verified | E2 |
| Workflow run identity | PEW `RunStore` journal | `RunRecord.id` (`types.d.ts:435-442`); event `runId` (`types.d.ts:118`); `RunStore.runId` (`dist/src/store.d.ts:16`) | enforced (journal-owned) | E2 |
| Parent run + attempt / retry lineage | PEW `RunStore` | `RunRecord.parentRunId` (`types.d.ts:442`); `RunRecord.retry` = `WorkflowRetryProvenance {sourceRunId, lineageRootRunId, completedPaths, incompletePaths, namedWorktrees}` (`types.d.ts:403-410,443`) | enforced in PEW; not joined to mailbox task | E2 |
| Agent session identity | PEW agent records + Pi session registry | `AgentRecord.id` (`types.d.ts:358`, interface `types.d.ts:355`); `AgentRecord.attemptDetails[].session` = `WorkflowAgentSessionReference {transport, sessionId, locator}` (`types.d.ts:335-343,566-568`, `sessionId` field `types.d.ts:568`); `RunRecord.agentSessions` (`types.d.ts:441`); mailbox `identity {pane, session}` (`mailbox.mjs:89,1077-1080`) | recorded-not-verified (mailbox identity is worker-supplied, live-checked only in status) — **tie-breaker named (F3): PEW `AgentRecord` + Pi session registry win; mailbox `identity` is an advisory claim and must not block a transition when the PEW join passes** | E3 |
| Resolved role | `pi-ext-roles` preparation hook (resolution + local stamp candidate); PEW (upstream fallback) | `ResolvedRole.name` (`@piewf/pi-ext-roles@0.2.1 dist/roles.d.ts:46`); role option consumed by hook (`dist/workflow.d.ts:55`); **no `role` field on `AgentRecord`** (`types.d.ts:355-390`) and **no `role` field in mailbox** (grep: absent, `mailbox.mjs`); BUT `PreparedAgentConfiguration` (incl. its `settings` namespace, `types.d.ts:667,782`) IS persisted via `LaunchSnapshot.agentConfigurations` / `store.saveAgentConfiguration` (`types.d.ts:481`; `store.d.ts:31`), and `pi-ext-roles` already writes that namespace | NOT on `AgentRecord`; local settings-stamp route plausible but runtime UNVERIFIED — one-run probe required before classifying UPSTREAM-only (F17) — G1 | E3 |
| Worktree identity + ownership | PEW worktree scope / `ownership.json`; this repo worktree factory for local creation | `WorkflowWorktreeReference {path, branch}` (`types.d.ts:350-354`); `WorkflowWorktreeCreatedEvent {owner, branch, path, base}` (`types.d.ts:345-350`); `AgentRecord.worktreeOwner` (`types.d.ts:367`); mailbox `branch` (`mailbox.mjs:1055`), no `path` field; factory plan `{branch, path}` (`scripts/worktree-factory.mjs:70-78`) | recorded-not-verified (branch carried, path/owner not joined to task) — **tie-breaker named (F3): the local factory owns creation; PEW `ownership.json` wins from launch until the run is terminal** | E4 |
| Repository + commit identity | Git objects | `candidate` (full commit id, mailbox `mailbox.mjs:923,1076`); verified immutable via `git rev-parse --verify <candidate>^{commit}` (`mailbox.mjs:275-279`); repo root via `git rev-parse --show-toplevel` (`mailbox.mjs:272`) | enforced for terminal evidence | E4 |
| Model provider / alias / actual model | PEW launch snapshot + agent record (PRIMARY; host settings / `pi-ext-roles` alias resolution is fallback only when PEW is absent) | `LaunchSnapshot.modelAliases` (`types.d.ts:467`); `AgentRecord.requestedModel` (`types.d.ts:371`) + `AgentRecord.model: ModelSpec` (`types.d.ts:372`, interface `types.d.ts:355`); `ModelSpec {provider, model, thinking}` (`types.d.ts:170-174`) | recorded-not-verified (alias drift warns on resume, per audit-core-dynamics) | E5 |
| Reasoning effort | PEW / Pi `thinking` level | `ModelSpec.thinking` (`types.d.ts:170-174`); `THINKING_LEVELS ["off","minimal","low","medium","high","xhigh","max"]` (`types.d.ts:27`); `AgentSetupSummary.model` (`types.d.ts:325-330`) | recorded-not-verified | E5 |
| Allocated budget | PEW — **sole budget authority (F15)**; mailbox `run_budget` is an advisory echo only | PEW `WorkflowBudget` dims `tokens, costUsd, durationMs, agentLaunches`, each `{soft, hard}` (`types.d.ts:73-82`); `RunRecord.budget`, `budgetVersion` (`types.d.ts:455-456`); mailbox `run_budget` dims `agent_launches, wall_ms, tokens, cost_usd` (`mailbox.mjs:26,1068`) | enforced in PEW (hard throw); mailbox ceiling currently also blocks the transition (`budgetExceeded`, `mailbox.mjs:681,1040`) — **precedence conflict: ORCH-05 must demote the mailbox ceiling to advisory so it can never veto a PEW-raised budget; budget exceptions route only through PEW `BudgetApprovalRequest` / `workflow_resume`** | E6 |
| Consumed budget / accounting | PEW `AgentAccounting`; mailbox accumulation | PEW `AgentRecord.accounting: AgentAccounting {input, output, cacheRead, cacheWrite, cost, speed}` (`types.d.ts:315,382`); `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:460`); mailbox `usage {agent_launches, tokens, cost_usd, wall_ms, phases, last}`, unknown-never-zero (`mailbox.mjs:656-680,1067`) | enforced in PEW; mailbox echo recorded-not-verified | E6 |
| Execution phase + terminal state | PEW run state machine (workflow); mailbox state (task) | `RUN_STATES ["queued","running","pausing","paused","awaiting_input","completed",...]` (`types.d.ts:3`); mailbox `STATES ["ASSIGNED","WORKING","READY","DEVELOPMENT","BLOCKED","FAILED","CLOSED"]` (`mailbox.mjs:20`) | enforced in each owner; the join is absent | E2, E7 |
| Artifact / test evidence | This repo mailbox evidence store + Git | `checks [{name, status}]` statuses `PASS/FAIL/BLOCKED/NOT RUN` (`mailbox.mjs:81,1058`); `required_checks` (`mailbox.mjs:1059`); `evidence_ref` = `ref:sha256:<hash>` (`mailbox.mjs:1060`); `candidate` | **reported-checks gate** enforced for `READY`/`CLOSED`: mailbox only string-matches required names to worker-reported `PASS` (`mailbox.mjs:1025-1033`) and reruns nothing; execution evidence is a hash-stored claim — execution truth comes from CI / master rerun (F8). `requiredChecks` owner named (F3): **master preset at dispatch wins; caller-supplied names only union in and can never remove a preset** (`mailbox.mjs:924-927`) | E7 |
| Independent review | Reviewer session (separate agent) + GGA/gentle **provider attestation** verified by mailbox (provider verification only — this is not `gentle-ai` delegation, which is outside the supported path; only the `workflow` tool / `pi-ext-roles` roles delegate) | `evidence_binding.review {task, run, candidate, provider, status, ref, receipt, reason, version, config_digest, output_digest, file_hashes, deleted_files, scope_digest, findings}` (`mailbox.mjs:142,179-199`; state-protocol.md:44-54 envelope, review example state-protocol.md:142-158); `verifyBindingChain` (`mailbox.mjs:527`) | enforced for candidate binding + provider receipt; **reviewer-session distinctness NOT enforced and has no trusted source in mailbox today (F11): E8 depends on E3 — the reviewer's own report must be joined to the PEW `AgentRecord` after E3 stamps agent->session; free `reviewerSessionId` fields in the developer's binding prove nothing and are not in the schema** | E8 |
| Closure authorization | Master session (decision) gated by mailbox terminal rules | Mailbox refuses `READY`/`CLOSED` without verified binding + provider verification (`mailbox.mjs:1019-1042,1073-1075`); `CLOSED` cannot be reopened (`mailbox.mjs:920,953`) | enforced (mailbox); master decision recorded only as report text; **CLOSED reopen/override is never overridable** (code hard-throws, `mailbox.mjs:952`) | E7, E9 |
| Exception / override records | This repo mailbox (proposed, section 5) | **Absent today.** No override field anywhere in `mailbox.mjs` (grep: no `override`). Adjacent: PEW `BudgetApprovalRequest {proposalId, runId, consumed, previous, proposed, budgetVersion}` (`types.d.ts:103-112`) and checkpoint decisions are the only auditable-exception records upstream | absent | E9 |

Explicit non-owners: Engram owns no state row, but it IS a required verifier on the terminal
critical path (F1): `verified` requires `memory.provider==="engram"` + `status==="PERSISTED"`
with receipt (`mailbox.mjs:201-218`) and the verifier spawns `engram export`, failing closed
without it (`mailbox.mjs:440-466`). Its `evidence_binding.memory` entry is a persistence receipt,
not a state owner — but an Engram outage blocks READY/CLOSED until repaired; there is no contract
exit except provider repair (section 7, invariant 12). ORCH-05 may propose decoupling `memory`
from the `verified` condition; until that lands, both statements hold and neither may be dropped.
Agent Beacon, Taskbus, and the TUI consume records; they write no authoritative field. Herdr owns
pane identity/transport only ("a label, its number or a tab position is never authority",
`skills/pi-herdr-orchestrator/references/execution.md:55`; boundary doc enforcement status, `docs/pi-herdsman-boundary.md:73`).

Name collision: mailbox `run` is the `ORCH_RUN` directory namespace (`mailbox.mjs:734-735`),
while PEW `runId` is the workflow run (`types.d.ts:118`). They are different identifiers that
happen to share a word, and the contract never equates them. Mailbox's own field names stay
untouched; only the schema property is renamed to disambiguate: `run.mailboxRunId` (the
`ORCH_RUN` namespace) vs `run.runId` (the PEW run) (F4, section 6).

## 3. Trust-boundary matrix

Rule (from issue #282, generalised): **provenance is recorded by the component that performed the
act, at the moment it performed it. A self-declared string (source, path, role name, session id,
run id) supplied by a worker is a claim, not proof.** Honest store property (F5): the PEW journal
and the mailbox task file are plain JSON on the same filesystem under the same OS user, and PEW
agents have shell/file tools, so they are not writable through the normal report APIs but ARE
writable by any local shell. What does hold is content addressing: evidence hashes are recomputed
by the verifier against the candidate tree, so a forged *claim* that does not match the bytes
fails verification.
This adopts two studied mechanisms, not whole orchestrators: Herdsman's records-over-hints
re-verification at launch (`origin/research/workflow-first-orchestration:research/workflow-first/audit-taskbus-herdsman-beacon.md:103,107`:
env hints distrusted, depth/ownership recomputed from durable records, typed refusal) and Gentle
Shell's admission gates + settled semantics (`.../audit-gentle.md`: writer admission rejects without
valid surfaces/Spec/Risk at `bounded-writer-admission.ts`; `agent_settled`, not `agent_end`, is terminal).

| Field group | Created by | Modifiable by | Verified by | Persisted where | Recovered how | Agent-suppliable? | Missing / contradictory evidence |
|---|---|---|---|---|---|---|---|
| `task`, ticket binding | Master at dispatch | Master (re-dispatch only) | Mailbox collision guard (`mailbox.mjs:747`) | Mailbox record `<git-common-dir>/orchestrator/<run>/<task>.json` | Mailbox record re-read; terminal replay (`mailbox.mjs:538-539`) | No (dispatch-time) | Collision throws; no second record |
| `runId`, `parentRunId`, `retry`, run state | PEW runtime | PEW runtime via its APIs; the JSON files themselves are writable by any local shell (F5) | Journal replay / `RESUME_INCOMPATIBLE` on drift (audit-core-dynamics §1) | `RunStore` dir: `journal.json`, `state.json`, `snapshot.json`, `ownership.json` (`store.d.ts:20-60`) | Structural-path journal replay | No | Unknown run -> PEW `RUN_NOT_FOUND`/`RUN_OWNED` codes (`types.d.ts:19`) |
| `agentId`, `sessionId`, attempt | PEW agent execution | PEW via its APIs; plain files writable by any local shell (F5) | `AgentAttemptSummary.session` vs Pi session registry (`types.d.ts:335-343`) | PEW `AgentRecord.attemptDetails` + session files | `agentSessionFiles()` lineage map (`store.d.ts:52`) | **Yes, in mailbox `identity` only — claim** | Mailbox identity mismatch downgrades to BLOCKED path; never proves the PEW session |
| `role` | `pi-ext-roles` hook at preparation | Hook only | `ResolvedRole` + preparation result; ORCH-05 must read hook output, not the brief. The stamp must not be trusted via a declared-`source` check after load errors (PEW host path still uses the declared-source check, `agent-execution.js:1144-1153`; #282 pattern, verified open P2) (F17) | `LaunchSnapshot.agentConfigurations` settings namespace (local stamp candidate, probe pending) or FUTURE PEW `AgentRecord` field (section 6/8) | Launch snapshot `agentConfigurations` | **Yes — claim (prompt text)** | Absent role proof -> BLOCKED (fail-closed), never "named therefore applied" |
| `branch`, `path`, worktree owner | PEW `withWorktree` / local factory | Creating component only | `workflow:worktree-created` event (`types.d.ts:345`); `git worktree list` porcelain join on branch (`scripts/worktree-factory.mjs:39-65`) | PEW `ownership.json`; git itself | `parseWorktreeEntries` re-derives path from branch | Path/branch in a report: **claim** | Branch/path mismatch -> BLOCKED; never edit master worktree as fallback |
| `candidate` (commit) | Git (developer commits) | Nobody (content-addressed) | `git rev-parse --verify` + full-tree hash recompute (`mailbox.mjs:271-324`) | Git object store | Recompute from candidate tree | Candidate string: **claim until recomputed** | Non-commit / uncovered file -> BLOCKED (`mailbox.mjs:279,297`) |
| `checks`, `evidence_ref` | Worker (runs checks) | Worker, per report | Mailbox: hash-addressed store, reported-checks gate string-matches required names to reported `PASS` and reruns nothing (`mailbox.mjs:1025`); GGA rerun covers rule checks on the candidate, not arbitrary required checks (F8) | Mailbox `evidence/<sha>.txt` + entry | `readEvidence` hash verification (`mailbox.mjs:820-835`) | **Yes — claim until hash + candidate binding verified** | Missing/failed required check -> BLOCKED, not READY |
| Review attestation | Reviewer session + GGA/gentle provider | Provider only | Mailbox `verifyBindingChain` + provider verifier seam, scope digest rebuilt from candidate (`mailbox.mjs:345-435`) | Mailbox evidence files (`ref:sha256:`) | `replayTerminalEvidence` (`mailbox.mjs:537-539`) | **Yes — claim until attestation content matches** | Any mismatch -> BLOCKED/unverified (`mailbox.mjs:162-218`) |
| Provider verifier selection | Supervisor process (ORCH-05 requirement, F6) | Supervisor only | Verifier commands taken from the reporter's environment (`ORCH_GGA_VERIFY_COMMAND`/`ORCH_GENTLE_VERIFY_COMMAND`/`ORCH_ENGRAM_VERIFY_COMMAND`, `mailbox.mjs:383,440`) let a worker invoking the CLI with a fake verifier binary manufacture a provider receipt; `report()` also accepts an injected `providerVerifier` callback (`mailbox.mjs:468-472`), trivially forgeable via direct module import. **Contract: ORCH-05 must run provider verification in the supervisor process with pinned absolute verifier paths, never from the reporter's env or import context.** Residual: a local shell can still write the resulting records directly (F5) | Supervisor-held config (pinned paths) | n/a | No (supervisor context only) | Reporter-env or injected-callback verification -> unverified/BLOCKED in ORCH-05 |
| Model / effort / budget consumption | PEW runtime accounting | PEW only | `AgentAccounting` settled at final turn; budget hard-throw (audit-core-dynamics §1) | PEW journal/records | Journal replay | Mailbox `usage` deltas: **claim** (accumulated, unknown-never-zero) | Unknown metric never proves a breach nor a pass (`mailbox.mjs:1040` comment) |
| Closure | Master decision + mailbox gate | Master via mailbox transition | Terminal-evidence provider verification before persistence (`mailbox.mjs:1073-1075`) | Mailbox entry `state=CLOSED` | Entry re-read; CLOSED is terminal (`mailbox.mjs:920`) | No | Unverified -> stays BLOCKED |

Honest scope statement: this contract enforces against **cooperative agents** (prompts, roles,
accidental or lazy deviation, stale evidence). Arbitrary local code executes with operator
privileges today; a malicious local process can forge any file named above. **No
sandbox/security-isolation claim is made.** The boundary doc says the same for its own rules
(`docs/pi-herdsman-boundary.md:73`: "documented operator rule plus a selector-level exclusion …
not a hard technical interlock"). Issue #282 is graded P2 for exactly this reason: the gate must
not claim more than its mechanism delivers.

## 4. Execution lifecycle and invariants

Five separated state spaces. No transition in one space implies a transition in another.

| Space | Owner | States (existing names only) | Terminal |
|---|---|---|---|
| 1. Workflow execution | PEW | `RUN_STATES`: queued, running, pausing, paused, awaiting_input, completed, failed, stopped, interrupted, budget_exhausted (`types.d.ts:3`) | hard: completed, failed, stopped (`types.d.ts:8`); externally-ended: stopped, interrupted, budget_exhausted |
| 2. Worker session | PEW agent + Pi | `AGENT_STATES`: queued, running, waiting_for_child, paused, retrying, completed, failed, cancelled (`types.d.ts:4`); settled set = completed/failed/cancelled (`types.d.ts:12`) | settled (no retry/follow-up can follow) |
| 3. Task integration readiness | Mailbox | `STATES`: ASSIGNED, WORKING, READY, DEVELOPMENT, BLOCKED, FAILED, CLOSED (`mailbox.mjs:20`); derived lowercase `lifecycle` (`mailbox.mjs:29-35`) — DEVELOPMENT derives `running` (`mailbox.mjs:32`) and is **non-terminal** (F2) | CLOSED (irreversible, `mailbox.mjs:920`); FAILED is terminal for that attempt (below) |
| 4. Review state | Mailbox evidence binding | `REVIEW_STATUSES`: PASS, FAIL, BLOCKED, NOT RUN, UNVERIFIED (`mailbox.mjs:91`); binding status verified/blocked/unverified (`mailbox.mjs:162-218`) | PASS bound to exact `candidate` |
| 5. GitHub issue state | GitHub | open/closed + labels (external; never written by PEW/mailbox) | closed (only by explicit publication decision) |

Transition rules:

- Space 1 -> 2: a run in `running` launches agents; agent `completed` does not complete the run.
- Space 2 -> 3: **process exit is not READY.** `agent_end`/exit before settlement = failed
  (Gentle semantics, audit-gentle.md §2: settle only at `agent_settled`; exit before settle is
  failed). A settled `completed` agent may *report* READY; mailbox still gates on checks + binding.
- Space 3: ASSIGNED -> WORKING -> READY; any -> BLOCKED (pending ask, failed checks,
  unverified evidence, budget block, `mailbox.mjs:1041-1042`); BLOCKED -> WORKING only via a new
  report with fresh binding; READY/CLOSED require verified terminal evidence (`terminalState` is
  only READY/CLOSED, `mailbox.mjs:912`). **DEVELOPMENT adopts the existing semantics (F2):
  non-terminal, insufficiently-verified branch state — "incomplete, experimental, insufficiently
  verified… not safe to publish" (`integration.md:8`) — an alternative to READY, never a
  post-READY step and never a bypass of the terminal gate, because it cannot close, publish or
  merge.** DEVELOPMENT exits: -> WORKING on rework, -> READY only through the terminal gate,
  -> BLOCKED when the master rejects the placement. **FAILED is terminal for that attempt
  binding**: retrying a FAILED attempt means a new PEW run attempt (section 5, invariant 2 three
  levels) with a fresh mailbox report, not an in-place reopen of the FAILED binding (the code
  currently allows any->any except CLOSED; this contract restricts FAILED accordingly).
  PEW `paused`/`awaiting_input` run states and agent `waiting_for_child` are non-terminal Space
  1/2 states, not mailbox BLOCKED by themselves; an agent exceeding PEW's stall threshold
  (`WORKFLOW_AGENT_STALL_THRESHOLD_MS` = 10 min, `types.js:30`) escalates to the master, and
  the mailbox moves to BLOCKED only on that recorded decision.
- Space 4: PASS is valid only for the exact `candidate` + `scope_digest` it was issued against.
  A new commit invalidates cached checks (`candidateChanged` clears `checks`, `mailbox.mjs:928-929`)
  and any prior PASS. FAIL/BLOCKED review forces space 3 to BLOCKED.
- Space 5: CLOSED (mailbox) does not close the GitHub issue; publication is a separate explicit act.
- Forbidden: CLOSED -> anything (**CLOSED reopen is never overridable**, F14); READY with stale
  binding; duplicate `message_id` advancing state (idempotency via `messageWasSeen`,
  `mailbox.mjs:105,952-965`); late events after terminal state (rejected unless exact replay).
  Event-ordering honesty (F14): mailbox `seq` is assigned at write time in arrival order
  (`(prev.seq ?? 0) + 1`, `mailbox.mjs:1050`), so "out-of-order seq rejected" describes a check
  nobody can fail via the API; `persistEntry` renames the entry file first and appends to
  `events.jsonl` second (`mailbox.mjs:762-785`), so a crash between the two loses the event with
  no gap detection — ORCH-05 must add gap detection or explicitly accept this residual. The code
  also reassigns fresh `messageId`s in some replay paths (`mailbox.mjs:961-965`); the contract
  records that current semantics rather than claiming pure idempotency, and ORCH-05 must either
  preserve it by design or change it explicitly. PEW `WorkflowEventBase` has **no seq field**
  (number `timestamp` only, `types.d.ts:118-125`): envelope `seq` is scoped to mailbox events
  only, and PEW events are keyed by `(runId, structuralPath, attempt)`, recoverable via journal
  replay.

Event envelope (minimum, cross-boundary): `eventId`, producer identity (verified component, not
free text), correlation (`task`, `runId`), `seq`/ordering, `schemaVersion`, `timestamp`.
Producer tie-breaker (F3, reconciles sections 6 and 8): mailbox events are stamped
`mailbox-supervisor` at mailbox ingress and PEW events are stamped `piworkflow-runtime` by the
PEW runtime (upstream candidate, section 8); the producer of an event is always the component
that emitted it, never the reporter. Operational precondition (F16): provider verification
requires HEAD == candidate AND a clean tree in the reporter's checkout
(`mailbox.mjs:367-372`); recovery is to check out the candidate clean in its own worktree and
re-report.
Reuse where they exist: PEW `WorkflowEventBase {runId, sessionId, workflowName, cwd, runDirectory,
timestamp}` (`types.d.ts:118-125`) + `WorkflowAgentStateChangedEvent {agentId, structuralPath,
parentId, parentBreadcrumb, attempt}` (`types.d.ts:140-150`); mailbox `seq`, `message_id`,
`updated_at`. **AG-UI verdict: adopt the envelope shape only, ignore the protocol.** AG-UI is a
frozen ~35-type presentation schema with conformance fixtures and **no producer here**
(audit-core-dynamics.md §7, COMPARISON.md Events row); building an encoder/broker now would be
speculative surface. The envelope above is the AG-UI-shaped subset (run/agent identity, sequence,
timestamp) that ORCH-05 needs; a future external UI surface can map it to AG-UI then. No
broker/network service without an observed requirement.

## 5. Invariant list (testable; enforcement locus in brackets)

1. One authoritative active execution per task: at most one non-terminal PEW run bound to a mailbox
   task [mailbox admission, E1/E2].
2. Three retry/resume levels, never conflated (F13): (a) **agent attempt** — PEW-internal
   retries (`AgentRecord.attempts`/`attemptDetails`, agent state `retrying`) stay inside the
   same run/runId; (b) **run resume** — `workflow_resume` continues a `budget_exhausted` run
   IN PLACE with the same runId and a PEW-raised budget (`BudgetApprovalRequest`); (c) **run
   retry** — a new runId with `parentRunId`/`retry` lineage (`sourceRunId`,
   `lineageRootRunId`), never a mutated old run. The mailbox task binds to the PEW runId:
   resume keeps the binding, run retry rebinds it with lineage recorded, agent attempts do
   not rebind [PEW journal, E2].
3. Role applied, not merely named: the resolved role (hook output) is persisted and equals the
   brief's role; mismatch/missing -> BLOCKED. Persistence route is UNVERIFIED (F17): either a
   local stamp (role name into the hook's settings namespace inside the persisted
   `PreparedAgentConfiguration`, `LaunchSnapshot.agentConfigurations`) proven by a one-run
   runtime probe, or an upstream `AgentRecord.role` field. The stamp must not be trusted via a
   declared-`source` check after load errors (#282 pattern, `agent-execution.js:1144-1153`)
   [pi-ext-roles hook + persisted configuration, E3].
4. Worktree ownership: `branch`+`path` bound to exactly one task+run; a second writer on the same
   worktree is refused. Ownership-reclaim transition (F16): when the bound run is terminal in
   the PEW journal, the master may release worktree ownership — without this, invariant 4 locks
   forever after a crash [PEW `ownership.json` + mailbox, E4].
5. Explicit parent-child delegation: every agent has `parentId`/`structuralPath`; orphans refused
   [PEW `AgentRecord`, E3].
6. Bounded nesting depth: **cap = 2** (master-dispatched agent depth 1, its child depth 2, reject
   depth 3). Rationale in section 10. Depth is computed at verification from the durable
   `structuralPath`/`parentId` chain and recomputed at launch from records; env hints ignored;
   depth is never a stored claim (no `agent.depth` schema property, F12)
   [preparation hook + PEW, E3].
7. Budget admission: a typed budget exists upstream of launch (PEW `WorkflowBudget`).
   **PEW is the sole budget authority (F15): PEW `run_budget` in the mailbox is an advisory echo
   only and must never veto a PEW-raised budget.** Hard exhaustion recovers only via the PEW path
   (`workflow_resume` + `BudgetApprovalRequest`); mailbox overrides exclude budget. Cap *values*
   per ORCH-04/ORCH-10 [PEW, E6].
8. Scoped distinctness (F10/F11): **when an agent reviewer is used**, it must be a distinct
   session and agent from the developer (distinct `sessionId` and `agentId`, PEW-joined via the
   E3 stamp — the reviewer's own report attests, never free `reviewerSessionId` fields in the
   developer's binding); same-session PASS is then void. When no agent reviewer is used, the
   mailbox's own provider rerun (GGA/gentle, `verifyExternalEvidence`) is the review evidence
   and no second agent is required. ORCH-04 decides judgment-review vs provider-only per ticket
   type [PEW records joined by mailbox after E3, E8].
9. Review PASS bound to exact `candidate` commit + `scope_digest` [mailbox `verifyBindingChain`, E8].
10. Review invalidated on change: new candidate clears checks and prior PASS [mailbox, E7/E8].
11. Terminality != process completion: only settled agent states (completed/failed/cancelled)
    count; exit/agent_end before settle = failed [PEW/Pi lifecycle, E7].
12. Fail-closed on missing provenance: unverifiable join -> BLOCKED/unverified, never READY.
    Provider/quota/reviewer outages therefore dead-end in BLOCKED with **no contract exit except
    provider repair** while invariants 9/10/12 are non-waivable (F16) — stated explicitly, with
    retry/escalation owned by the master (section 7) [mailbox terminal gate, E7].
13. No silent inline fallback: worker/run failure -> BLOCKED or FAILED; the master never implements
    the worker's task inline [master policy + mailbox, E9].
14. Overrides are explicit, bounded, auditable operator records (shape below), stored in the
    mailbox entry; a chat claim is not an override. Overrides exclude budget (invariant 7 routes
    to PEW approval only) and closure (CLOSED reopen is never overridable, invariant 15)
    [mailbox, E9].
15. Idempotent closure/recovery: duplicate `message_id`/`seq` never re-advances or re-closes;
    CLOSED replay verifies the original binding instead of accepting new state. Current code
    reassigns fresh `messageId`s in some replay paths (`mailbox.mjs:961-965`); that behaviour is
    recorded here as-is and ORCH-05 must preserve or explicitly change it (F14) [mailbox, E7].
16. Local tasks without GitHub: `task` id is the identity, ticket binding is `null`, every other
    rule identical [mailbox, E1].

Override record shape (FUTURE mailbox field `override`, section 6): one record per exception —
`{overrideId, issuedBy: "operator", invariant, task, runId?, oneShot: true, reason,
issuedAt, expiresAt, consumedAt?}` — property names identical to the schema's `overrideRecord` (`schemaVersion` included there). Constraints: issued only by the operator/master session (never a
worker), names exactly one invariant, binds one task (and run if applicable), is one-shot and
time-bounded (`expiresAt` mandatory), and is recorded *before* the excepted transition.
An expired or already-consumed override is void. Recommended non-waivable set: invariants 9, 10,
12 (review binding/invalidation, fail-closed provenance) — see section 10. Closure needs no
waiver entry because it is never overridable at all (invariant 15), and budget needs none because
it is excluded from overrides entirely (invariant 7). Provider-outage consequence (F16): with
9/10/12 non-waivable there is no override exit from an Engram/GGA outage — the task stays BLOCKED
until the provider is repaired; retry/escalation ownership is the master's.

## 6. Existing runtime field mapping (no orphan fields)

Every contract field -> existing runtime field, or FUTURE (justified, ORCH-05 adds), or UPSTREAM
(only PEW can persist; #282-class reasoning: the persist-at-creation component must record it).

The schema validates *shape only* (F7): `executionRecord` carries no per-field provenance, so a
worker can emit a schema-valid record with invented `runId`/`sessionId`/`role` values (all plain
strings). The Trust column below is therefore normative: `claim-till-joined` fields are worker
claims until the named E-point joins them to the stamped record; only `stamped-by-X` fields are
proof. Fields cut or wired per the oracle review (F12): `provenance.*` (cut — no E-point consumed
it), `eventEnvelope.payloadRef` (cut — no consumer), envelope `type` (wired — closed enum
vocabulary in the schema), stored `agent.depth` (cut — computed at verification from the
`structuralPath`/`parentId` chain), stored `lifecycle` (cut — derived by `deriveLifecycle`),
`phase` (cut — PEW-internal, no cross-boundary vocabulary), `budget.workflowBudget` (wired —
typed four `{soft, hard}` dims), `run.attempt` (cut from the run header — agent-level `attempt`
stays a PEW `AgentRecord` field keyed by `agentId`; `run.sourceRunId` added because invariant 2's
join needs it), and `review.reviewerSessionId`/`review.reviewerAgentId` (cut — reviewer identity
is attested by the reviewer's own E3-joined report, F11).

| Contract field (schema property) | Maps to | Class | Trust |
|---|---|---|---|
| `schemaVersion` | New cross-boundary version string; mailbox already versions records as `v: "repo-orchestrator/v1"` (`mailbox.mjs:1045`) | FUTURE (header only) | claim-till-joined (const value) |
| `task.id` | mailbox `task` (`mailbox.mjs:1050`) | existing | stamped by master at dispatch |
| `task.source`, `task.ref` | GitHub ref convention `I#42` (state-protocol.md:44-54); `null` for local tasks | existing (convention) / recorded-not-verified | claim-till-joined (E1) |
| `run.mailboxRunId` | mailbox `run` = `ORCH_RUN` namespace (`mailbox.mjs:734`) — NOT the PEW run; schema property renamed from `run.id` to kill the `run`/`runId` trap (F4), mailbox's own field name untouched | existing | stamped by mailbox supervisor |
| `run.runId` | PEW `WorkflowEventBase.runId` / `RunRecord.id` (`types.d.ts:118,436`) | existing | claim-till-joined to PEW journal (E2) |
| `run.parentRunId` | PEW `RunRecord.parentRunId` (`types.d.ts:442`) | existing | claim-till-joined to PEW journal (E2) |
| `run.sourceRunId` | PEW `WorkflowRetryProvenance.sourceRunId` (`types.d.ts:403`) — required by invariant 2's join, dropped in the draft (F12) | existing | claim-till-joined to PEW journal (E2) |
| `run.retryLineageRootRunId` | PEW `WorkflowRetryProvenance.lineageRootRunId` (`types.d.ts:403`) | existing | claim-till-joined to PEW journal (E2) |
| `run.workflowName` | PEW `WorkflowEventBase.workflowName` (`types.d.ts:121`) | existing | claim-till-joined to PEW journal (E2) |
| `agent.agentId` | PEW `AgentRecord.id` (`types.d.ts:358`) | existing | claim-till-joined to PEW `AgentRecord` (E3) |
| `agent.sessionId` | PEW `WorkflowAgentSessionReference.sessionId` (`types.d.ts:568`) | existing | claim-till-joined (E3); mailbox `identity` advisory only |
| `agent.parentId` | PEW `AgentRecord.parentId` (`types.d.ts:363`), event `parentId` (`types.d.ts:145`) | existing | claim-till-joined to PEW `AgentRecord` (E3) |
| `agent.role` | `ResolvedRole.name` exists at resolution (`roles.d.ts:46`) but is **not persisted** on `AgentRecord` or in mailbox | **UPSTREAM** (PEW must stamp role+provenance at preparation, created-by-component rule, #282) + FUTURE mailbox echo | claim until F17 probe/ORCH-05 stamp (E3) |
| `agent.modelAlias` | PEW `AgentRecord.requestedModel` (`types.d.ts:371`) | existing | claim-till-joined to PEW `AgentRecord` (E5) |
| `agent.model.provider/model/thinking` | PEW `ModelSpec` on `AgentRecord.model` (`types.d.ts:170,372`) | existing | claim-till-joined to PEW `AgentRecord` (E5) |
| `worktree.branch` | PEW `WorkflowWorktreeReference.branch`; mailbox `branch` (`mailbox.mjs:1055`) | existing | claim-till-joined to git porcelain + PEW ownership (E4) |
| `worktree.path` | PEW `WorkflowWorktreeReference.path` (`types.d.ts:352`); mailbox has no `path` field | existing in PEW / FUTURE mailbox echo | claim-till-joined to git porcelain + PEW ownership (E4) |
| `worktree.owner` | PEW `worktreeOwner` / `ownership.json` (`types.d.ts:367`; audit-core-dynamics §1) | existing | claim-till-joined to PEW ownership record (E4) |
| `candidate` | mailbox `candidate` (`mailbox.mjs:1076`), Git commit | existing | claim until recomputed from Git objects (E4/E7) |
| `checks[]`, `requiredChecks` | mailbox `checks`, `required_checks` (`mailbox.mjs:1058-1059`) | existing | checks: worker claim, hash-stored; requiredChecks: stamped master preset, caller union only (E7) |
| `evidenceRef` | mailbox `evidence_ref` (`mailbox.mjs:1060`) | existing | claim until hash recomputed by verifier (E7) |
| `review.task`, `review.run`, `review.candidate`, `review.provider`, `review.status`, `review.ref`, `review.receipt`, `review.reason`, `review.version`, `review.config_digest`, `review.output_digest`, `review.file_hashes`, `review.deleted_files[].path`, `review.deleted_files[].diff_hash`, `review.scope_digest`, `review.findings[].path`, `review.findings[].start_line`, `review.findings[].end_line`, `review.findings[].snippet` | mailbox `evidence_binding.review.*` (`mailbox.mjs:142`) - every field the mailbox copies for review evidence appears in the schema with the mailbox shape: `file_hashes` maps paths to 64-hex sha256 (`mailbox.mjs:184`), `deleted_files` is `[{path, diff_hash}]` with `diff_hash` 64-hex (`mailbox.mjs:187,257-259`), `findings` is `[{path, start_line, end_line, snippet}]` (`review-contract.mjs:159-189`), `receipt`/`reason` are strings copied when present (`mailbox.mjs:142`). For `status=PASS` the schema `allOf` if-then requires `version`, `config_digest`, `output_digest`, `file_hashes`, `deleted_files`, `scope_digest` and `findings`, mirroring `validateEvidenceBinding` PASS checks (`mailbox.mjs:181-199`); `receipt`/`reason` are not PASS-required in mailbox and stay optional here | existing | claim until provider receipt matches (E7/E8); reviewer identity attested via E3-joined reviewer report, not schema fields (F11) |
| `budget.workflowBudget` | PEW `RunRecord.budget` + `budgetVersion` (`types.d.ts:455`); typed in schema as the four dims (`tokens`, `costUsd`, `durationMs`, `agentLaunches`), each `{soft, hard}` (`types.d.ts:73-82`) (F12) | existing | PEW-stamped; PEW sole budget authority (E6) |
| `budget.workflowUsage` | PEW `RunRecord.usage` / `AgentAccounting` (`types.d.ts:315,460`) | existing | PEW-stamped accounting (E6) |
| `budget.runBudget`, `budget.usage` (echo) | mailbox `run_budget`, `usage`, `budget_block` (`mailbox.mjs:1067-1069`) | existing | worker/mailbox claim; advisory echo only, never vetoes PEW (E6) |
| `state` | mailbox `state` (`mailbox.mjs:20`); derived `lifecycle` (`deriveLifecycle`, `mailbox.mjs:29-35`) and PEW-internal `phase` are not schema properties (F12) | existing | stamped by mailbox supervisor transition |
| `seq`, `eventId` | mailbox `seq`, `message_id` (`mailbox.mjs:1050-1051`) | existing | stamped by producing component; `seq` mailbox events only (F14) |
| `override` | No field today (grep absent) | FUTURE (mailbox, section 5 shape) | operator claim recorded before use; supervisor-stamped at issuance (E9) |
| Event envelope `timestamp` | PEW `WorkflowEventBase.timestamp` (`types.d.ts:124`); mailbox `updated_at` | existing | stamped by producing component |
| Event `producer` | PEW in-process events carry no producer field; mailbox carries `agent`/`identity` claims. Tie-breaker (F3): mailbox events stamped `mailbox-supervisor` at ingress; PEW events stamped `piworkflow-runtime` by the runtime (upstream candidate, section 8) | FUTURE (stamped by the emitting component, ORCH-05) | stamped by producing component, never the reporter |

## 7. Threat and failure model

| Threat | Boundary that stops it / honest residual risk |
|---|---|
| Forged provenance (worker invents run/session/role ids) | No store named here is worker-unforgeable (F5): PEW journal/state/ownership and the mailbox task file are plain JSON on the same filesystem, same OS user, and PEW agents have shell/file tools; `orch_report` passes caller params verbatim (`extensions/index.mjs:91-200`), and a worker can write `<task>.json`/`events.jsonl` directly. Honest claim: **not writable through the normal report APIs; writable by any local shell.** The property that holds is content-addressed evidence: hashes recomputed by the verifier against the candidate tree. |
| Spoofed source (#282 pattern) | Provenance recorded by the creating component at creation (PEW stamps role/session/worktree), never matched against a caller-supplied string. Residual: upstream PEW CLI provenance bug remains until fixed upstream; this contract does not weaken it, it stops depending on it. |
| Duplicate execution on retry/restart | One active execution per task (invariant 1); PEW retry lineage (`parentRunId`/`retry`) makes attempts explicit; journal replay short-circuits completed structural paths. Residual: crash between PEW launch and mailbox bind — ORCH-05 admission must bind before launch (E1/E2), ORCH-09 recovery owns the residue. |
| Stale review after new commits | PASS bound to `candidate`+`scope_digest`; candidate change clears checks/PASS (`mailbox.mjs:928-929`). Residual: review of uncommitted tree — mailbox already requires immutable commit for terminal PASS. |
| Reviewer = developer confusion | When an agent reviewer is used, distinct `sessionId`+`agentId` required and PEW-joined (invariant 8 as scoped, F10/F11 — *not enforced today*). The reviewer's own report is joined to the PEW `AgentRecord` after the E3 stamp; the E3->E8 order dependency is explicit. Provider-only review (mailbox reruns GGA/gentle itself) needs no second agent. Residual until ORCH-05: prompt-level only. |
| Budget exhaustion mid-run | **PEW budget is the sole budget authority (F15).** PEW hard-exhausts to `budget_exhausted`, recoverable in place by `workflow_resume` with a raised budget via `BudgetApprovalRequest` (same runId, invariant 2 level b). The mailbox `budgetExceeded` ceiling (`mailbox.mjs:681,1040`) and any mailbox override path must not compete: ORCH-05 demotes the mailbox ceiling to an advisory echo and excludes budget from overrides, so a PEW-raised budget can never dead-end against a stale mailbox ceiling (or vice versa). |
| Quota/provider failure | Adopt PEW/Pi upstream policy by reference (F16): provider-error recovery (abort/retry/switch model) and provider pause happen IN-RUN; an agent-attempt error (`AgentAttemptSummary.error`) is not immediately task-terminal. Only when that upstream recovery is exhausted does the failure escalate: settled-failed after recovery -> BLOCKED/FAILED, or a new run attempt (invariant 2 level c) — never inline master implementation (invariant 13). |
| Lost/stale/out-of-order events | Mailbox `seq` is assigned at write time in arrival order (`mailbox.mjs:1050`), so out-of-order rejection via the API cannot trigger; `persistEntry` renames the entry then appends `events.jsonl` (`mailbox.mjs:762-785`) — a crash between loses the event with no gap detection (F14). PEW events have no `seq` (`types.d.ts:118-125`) and are keyed `(runId, structuralPath, attempt)`, recoverable by journal replay. Residual: in-process PEW events have no cross-process delivery guarantee — envelope is file/mailbox-backed, not a bus. ORCH-05 must add gap detection or accept this explicitly. |
| Worktree hijack (second writer, wrong branch) | One task+run owns branch+path; branch is the stable join key from git porcelain (worktree-factory.mjs:36-38). Residual: git itself does not lock worktrees against a determined local process. |
| Provider/verifier outage (Engram, GGA) | Engram or GGA unavailable => `unverified` => BLOCKED with **no contract exit except provider repair** while invariants 9/10/12 are non-waivable (F16). Retry/escalation ownership: the master owns provider repair and re-report; workers never bypass. ORCH-05 may propose decoupling `memory` from `verified` (F1) — a future explicit decision, not current semantics. |
| Forged verifier command / injected verifier (F6) | Verifier commands come from env (`ORCH_GGA_VERIFY_COMMAND`/`ORCH_GENTLE_VERIFY_COMMAND`/`ORCH_ENGRAM_VERIFY_COMMAND`, `mailbox.mjs:383,440`): a worker invoking the CLI with a fake binary manufactures a provider receipt. `report()` also accepts an injected `providerVerifier` callback (`mailbox.mjs:468-472`), trivially forgeable via direct module import. **Contract requirement: ORCH-05 runs provider verification in the supervisor process with pinned absolute verifier paths, never the reporter's env/import context.** Residual (honest): files remain locally writable (F5). |
| Stale worktree at verification | Verification requires HEAD == candidate AND a clean tree in the reporter's checkout (`mailbox.mjs:367-372`) — an operational precondition, often missed. Recovery: check out the candidate clean in its own worktree and re-report. Ownership reclaim: bound run terminal in the PEW journal => master may release worktree ownership (invariant 4), else a crash locks the worktree forever (F16). |
| Master death / successor takeover | `pending_ask`/BLOCKED tasks have no live owner after master death. Successor takeover uses the state-protocol `handoff` message shape (exact resume point + durable memory reference, state-protocol.md Message directions) — the successor master adopts the task record, never edits it inline. |
| Override abuse | Operator-only issuance, one invariant, one task, one-shot, expiry, recorded before use (invariant 14). Residual: operator is trusted by definition; audit trail is the control, not prevention. |

## 8. Upstream / local ownership split (preliminary, feeds ORCH-11 #294)

| Category | Owner | Rationale |
|---|---|---|
| Generic execution: run/agent lifecycle, journal, budget primitives, event types | **Upstream candidate** (PEW) | Already PEW's; contract only joins them |
| Role persistence (role name + provenance stamp at preparation) | **UNVERIFIED — probe required (F17)** | `AgentRecord` has no `role`, but `PreparedAgentConfiguration` incl. `settings` IS persisted (`LaunchSnapshot.agentConfigurations`, `store.saveAgentConfiguration`), a namespace `pi-ext-roles` already writes: a local stamp may work today. One-run runtime probe before classifying. Fallback if the probe fails: upstream `AgentRecord.role`. Either way the stamp must not be trusted via the declared-`source` check PEW's host path still uses after load errors (`agent-execution.js:1144-1153`; #282 pattern) |
| Nesting-depth cap primitive (configurable max depth, records-recomputed check) | **Upstream candidate** | Generic; LOCAL policy value (2) stays here |
| Event envelope identity (`eventId`, producer stamp) at PEW event emission | **Upstream candidate** for PEW events; **local** for mailbox events | Producer is stamped by the emitting component (F3 tie-breaker, section 6): PEW runtime stamps `piworkflow-runtime` on its events; the mailbox supervisor stamps `mailbox-supervisor` at ingress. Neither side stamps the other's events |
| Ticket binding, mailbox gates, evidence binding | **Local** (this repo) | GitHub/mailbox semantics are ours; PEW must not know tickets |
| Worktree governance (branch policy vs `dev`, one-writer rule) | **Local** | Repo branch model is local policy over PEW's generic `withWorktree` |
| Model Fit evidence, alias/effort *policy* | **Local** (evidence + routing) | `pi-model-fit` owns availability evidence; PEW owns resolution mechanics |
| Herdr supervision (tabs, liveness, pane identity) | **Local** | Herdr is our transport surface, not PEW core |
| Override records | **Local** (mailbox) | Exception authority is an operator policy of this control plane |

License constraint (exactly what was verified in this ticket): the installed
`pi-extensible-workflows@6.4.0` package at
`/root/.pi/agent/npm/node_modules/pi-extensible-workflows/package.json` declares
`"license": "MIT"`, and a listing of that installed package root shows no `LICENSE` or
`LICENSE.*` file. No broader legal claim is made here. Working constraint until upstream
ships the file: **do not copy PEW source into this repo**; depend on its public
API/subpath exports only.
`pi-ext-roles@0.2.1` declares MIT in `package.json` — UNVERIFIED whether it ships a LICENSE file
(not checked in this ticket; treat the same way until verified).

## 9. Acceptance-test handoff

### For ORCH-04 (#287, routing templates)

ORCH-04 templates must consume from this contract, verbatim: (a) template id =
`LaunchSnapshot.metadata.name` / `workflowName`; (b) role chain = ordered `agent.role` values with
the persistence requirement stated honestly (F17): the local settings-stamp route is probe-pending
and the upstream `AgentRecord.role` fallback is unbuilt, so a template may name the role but must
not assert persistence until the probe/ORCH-05 lands — the draft's "unimplementable" claim was
downgraded for exactly this reason; (c) caps: nesting depth **2** (invariant 6, computed from records at verification — never a
stored claim), budget dimensions `tokens/costUsd/durationMs/agentLaunches` (PEW, sole authority,
F15) with mailbox `run_budget` `agent_launches/wall_ms/tokens/cost_usd` as advisory echo only
(section 6); (d) ticket-type -> role-chain mapping is
ORCH-04's to decide, the *fields* it binds are fixed here.

### For ORCH-05 (#288, enforcement)

Enforcement points: **E1** mailbox admission (one active execution/task binding) · **E2** PEW
run join (`runId`/`parentRunId`/`sourceRunId`/state vs task, invariant 2's three levels) · **E3**
agent join (session, parent, role, depth computed from records — E3 stamps agent->session and
MUST land before E8) · **E4** worktree/candidate join (branch+path+owner, immutable commit
recompute, ownership reclaim when the bound run is journal-terminal) · **E5** model join
(alias -> `ModelSpec`+thinking vs launch snapshot) · **E6** budget admission (PEW sole authority;
typed PEW budget present upstream; mailbox echo advisory only and never vetoing a PEW-raised
budget; budget exceptions only via PEW approval) · **E7** terminal gate (reported-checks gate —
hash-stored claims, execution truth from CI/master rerun (F8); binding; provider verification run
in the supervisor process with pinned absolute verifier paths, never the reporter's env or an
imported callback (F6); idempotent closure) · **E8** review gate (scoped per invariant 8:
distinct PEW-joined reviewer when an agent reviewer is used, attested by the reviewer's own
report joined after E3 — never free fields in the developer's binding; candidate + scope binding;
invalidation) · **E9** fallback/override gate (no inline implementation; override record
validation, budget and closure excluded).

ORCH-05 slice 2 (#288, landed) implements the E1/E2/E4 subset of the above: a supervisor-pinned
PEW journal reader (`pew-run-reader.mjs`, raw JSON only) validates claimed `pew_run_id`s;
`bindTask` (supervisor-only) stamps `pew_binding {runId,parentRunId,sourceRunId,state,branch,worktreePath,owner}`
before launch, and bound reports must claim that run (successor allowed only when the bound run is
journal-terminal AND the new run cites it as retry source/parent), including across sibling mailbox
runs under `orchestrator/`. Candidates on bound tasks are recomputed locally against the bound
worktree HEAD/branch. Residuals, explicitly not closed by this slice: unbound legacy reports
(no `bindTask`) keep the pre-slice behaviour except the session-conflict and FAILED-terminal
checks; `pr-follow` still passes the PEW runId as the mailbox `run` namespace (F4); a pane-only
identity change on an unbound active task is still admitted.

ORCH-05 slice 3 (#288) implements E3/E5-lite/E6-demotion/E8-guard: the journal reader
(`pew-run-reader.mjs`) exposes state-agent `parentId`/`structuralPath`/`label`/`model`/
`requestedModel`/attempt `sessionId`s plus run `budget`/`budgetVersion` and snapshot
`modelAliases`/`agentConfigurations{label,model,settingsRole}` (role extracted only, per the
no-payload rule, and only from the supervisor stamp namespace
`settings["pi-herdr-orchestrator"].role` — a caller-claimed
`settings["pi-ext-roles"].role` entry is a claim, not a stamp, and reads
absent; malformed/absent snapshot reads empty, never a pass). Admission (report,
ask/reply, bind) recomputes the agent graph from records when a binding exists or on terminal
reports — every `parentId` must exist in-run, acyclic, depth edges <= 1 (root depth 1, child
depth 2; `structuralPath` is script nesting, never depth) — a supplied reporter session must
match an AgentRecord attempt session in the claimed run, and `expectedRole`/`expectedAgentId`
pinned by the supervisor at `bindTask` are enforced against that matched record.
When the supervisor pins no `expectedRole`, `bindTask` pins it from the bound
agent's journal settings stamp (selected by claimed `expectedAgentId`, else
claimed session, else a sole agent record) so later reports are checked
against the bind-time journal; an absent stamp records the residual and
imposes no role check, while a caller-pinned role still fails closed on an
absent stamp. When bind cannot select an agent (no claimed session/`expectedAgentId`
over zero or multiple agent records), the binding records `rolePinPending: true`
instead of silently leaving the role unset: at the first report or interaction
carrying a claimed session, the agent is selected through the E3 session join,
`expectedRole` is pinned from that agent's stamp (only the
`pi-herdr-orchestrator` namespace; duplicate same-label configurations with
different stamps disambiguate through the selected agent's record model) into
the stamped binding, and a caller-pinned role is still checked fail-closed
(mismatch or absent stamp refuses). If the selected agent has no stamp and no
caller pin, `rolePinPending` is cleared with no role check — the declared
pre-stamp residual, reached via the binding state. Stamp tampering after the
pin (at bind or deferred) mismatches the pinned role and is refused. The mailbox
budget ceiling is demoted to an advisory recorded echo (`run_budget`/`budget_block`): it no
longer drives any state transition, so a PEW-raised budget (`workflow_resume`/
`budget_exhausted`, same runId) can never be vetoed by a stale mailbox ceiling. E5 is
contradiction-only (requested alias target vs record model, matched configuration model vs
record model); strict alias equality is deferred (`requestedModel` is usually absent and
config-to-agent exact join is impossible from state+snapshot alone). E8 is an allowlist guard: `validateEvidenceBinding` rejects any key
outside the fields `evidencePart` emits, on the review and memory objects
and recursively in nested objects (a nested reviewer object, a free
identity field in any spelling, extra finding/deletion keys) — BLOCKED,
never silently dropped; provider-only evidence carrying only allowlisted
fields still stands on the supervisor rerun. Full distinct-reviewer
enforcement remains deferred because no reviewer-report link field
exists yet. Typed-budget-at-bind is now enforced (invariant 7):
`bindTask` refuses fail-closed, persisting nothing, when the journal
record's `budget` is missing/untyped or `budgetVersion` is not a finite number
>= 1 (strings such as `"1"` or `"v9-x"`, zero, negatives, NaN and Infinity are
refused). A
probe of 2230 local journal `state.json` records found a typed budget
in 3, `budgetVersion` in 2165, and both in only 3 — default launches
genuinely record `budget: null` — so this is a real migration effect:
bound launches must now supply a typed PEW budget at launch (the
in-repo dispatch templates and `pr-follow` launch rule were updated
accordingly; test fixtures carry a typed budget by default), and
unbudgeted default launches are refused at bind until ORCH-04 templates
always pass one. The mailbox ceiling stays an advisory echo and never
substitutes for the typed PEW budget. F17:
the one-run probe DISPROVED any role stamp in existing runs (no role key in 300 recent
snapshots) while PROVING the persistence channel (preparation-hook settings round-trip
through `snapshot.json` verbatim); slice 3 therefore adds a local post-roles preparation
hook (`extensions/role-stamp.mjs`, priority 20, stamps `settings["pi-herdr-orchestrator"] =
{role}` only when the roles hook resolved the role first, never trusting declared `source`).
Residual UNVERIFIED: role equality for runs launched before this hook (and any run without
the stamp) remains a claim — with `expectedRole` pinned, admission fails closed on the
absent stamp rather than trusting the brief; the upstream PEW `AgentRecord.role` fallback
is still unbuilt. Unbound legacy progress reports keep pre-slice behaviour except the
existing session-conflict/FAILED checks (pr-follow preservation).

Each invariant -> the concrete negative test that proves it (mutation-style: tamper exactly one
join, expect BLOCKED/FAILED/refusal, never READY):

| Invariant | ORCH-05 negative test |
|---|---|
| 1 one active execution | Launch a second run for a task with a live run -> admission refused |
| 2 attempts explicit | Three-level checks: agent retry stays in-run; `workflow_resume` keeps runId with raised PEW budget; run retry without `sourceRunId`/`parentRunId` lineage -> join refused |
| 3 role applied | Brief names `developer`, hook resolves another/none (or local stamp absent/mismatched after the F17 probe; a caller-claimed `pi-ext-roles` settings entry is not a stamp) -> BLOCKED; no caller pin but a journal stamp at bind -> bind-time stamp pinned and later drift BLOCKED, absent stamp -> recorded residual, no check; bind cannot select an agent -> `rolePinPending` recorded, first session report/interaction pins the selected agent's stamp (same-label duplicates disambiguated by session selection), selected agent unstamped -> pin cleared, no check, stamp tampered after the pin -> BLOCKED |
| 4 worktree ownership | Report `branch` of a worktree owned by another task -> BLOCKED |
| 5 parent-child | Agent record with unknown `parentId` -> refused (PEW `UNKNOWN_AGENT` exists) |
| 6 depth cap 2 | Spawn depth-3 agent (depth recomputed at verification from the `parentId` chain only — root depth 1, child depth 2, grandchild refused; `structuralPath` is script nesting and never depth, env hint lying, no stored depth claim) -> refused |
| 7 budget admission | Launch with no typed PEW budget -> refused at `bindTask` fail-closed, nothing persisted (missing/untyped `budget` or `budgetVersion` not a finite number >= 1, e.g. `"1"`/`"v9-x"`, in the journal record); PEW-raised budget via `workflow_resume` is never vetoed by the mailbox echo ceiling; mailbox override of budget -> refused (PEW approval only) |
| 8 distinct reviewer | Agent-reviewer path: reviewer session == developer session, or any key outside the evidence allowlist on review/memory (reviewer identity in any spelling or nesting) in the developer's binding without an E3-joined reviewer report -> PASS void, BLOCKED. Provider-only path: mailbox provider rerun receipt verifies with no second agent -> PASS stands |
| 9 review bound to candidate | Replay PASS attestation against a different commit -> `verifyBindingChain` blocked |
| 10 review invalidation | Push new commit after PASS, report READY with old binding -> BLOCKED, checks cleared |
| 11 terminality | Kill agent after `agent_end`, before settle -> FAILED/BLOCKED, never READY |
| 12 fail-closed provenance | Delete/forge the PEW session join -> BLOCKED (unverified), never READY |
| 13 no inline fallback | Fail the worker run; assert master produced no commit and task is BLOCKED/FAILED |
| 14 override abuse | Present expired / second-use / worker-issued override -> transition refused |
| 15 idempotent closure | Replay the closing `message_id` -> no state advance, no double close; CLOSED reopen and any override of closure -> refused; replay-path `messageId` reassignment (`mailbox.mjs:961-965`) behaves as documented in invariant 15 |
| 16 local task | Run a no-GitHub task end-to-end under the same gates with `task.ref = null` |

## 10. Open policy decisions for the operator (max 3, with recommendations)

1. **Nesting cap value.** Evidence: Gentle bans nesting mechanically (depth 1);
   tintinweb defaults 2, Herdsman `maxAgentDepth` defaults 2, subagentura defaults 3
   (COMPARISON.md:47; audit-subagents.md summary matrix). PEW has no cap today.
   **Recommendation: cap = 2** (dispatched agent depth 1, its child depth 2, depth 3 refused),
   recomputed from durable records at launch. It matches two of three capped Pi-native
   implementations, allows the one legitimate nested shape (worker -> bounded helper), and keeps
   the developer/reviewer pair siblings at depth 1 rather than nested. Ratify or pick 1/3;
   ORCH-04/05 consume the number, they do not re-derive it.
2. **Override authority scope.** **Recommendation:** operator-issued only (master session acting on
   operator instruction), one invariant per record, one-shot + mandatory expiry, stored in mailbox
   before use; invariants 9, 10, 12 (candidate-bound review, review invalidation, fail-closed
   provenance) are **non-waivable** — an override may relax admission caps (depth, missing
   capability) but never manufacture evidence. Budget is excluded from overrides entirely (it
   routes only through PEW `BudgetApprovalRequest`/`workflow_resume`, invariant 7) and **CLOSED
   reopen is never overridable** (invariant 15). Consequence stated explicitly (F16): with 9/10/12
   non-waivable, an Engram/GGA outage has no override exit — BLOCKED until provider repair, with
   retry/escalation owned by the master. Rationale: #282 shows a waivable provenance gate becomes
   decorative; #296 shows the strict chain is workable.
3. **Mandatory workflow for trivial / no-code tasks.** Existing routing already requires workflow
   dispatch for ticket work, with a documented direct fallback only when PiWorkflow is genuinely
   unavailable (routing.md conflict rules; state-protocol.md transport note). **Recommendation:**
   no triviality exemption — every ticket and local task gets workflow + role + mailbox +
   candidate-bound review (for no-code results this is explicitly a no-work-unit outcome: no new local
   commit is created, the candidate is the unchanged HEAD commit and the PASS
   attestation says so); the direct fallback is an explicit operator override under
   invariant 14, recorded `NOT APPLICABLE`, never silent. Rationale: an exemption decided by the
   master in the moment is exactly the unverifiable discretion ORCH-05 exists to remove. This
   recommendation is ratified WITH the invariant-8 distinction explicit (F10): "candidate-bound
   review" means the mailbox provider rerun (GGA/gentle) at minimum; a distinct agent reviewer
   is required only where ORCH-04 templates call for judgment review per ticket type — the
   no-triviality rule governs evidence, not a mandatory second agent.

## UNVERIFIED

- Whether run `34d82656`'s PEW journal still exists on disk to re-verify the #296 chain fields
  end-to-end (cited from PR #296 body, not re-read from the journal in this ticket).
- `pi-ext-roles` LICENSE file presence (package.json declares MIT; file not checked).
- Whether PEW preparation-hook output (`ResolvedRole`) is retained anywhere in the launch snapshot
  beyond `agentConfigurations` — checked `AgentRecord`/`LaunchSnapshot` types only; runtime
  behaviour not executed. **F17 probe still required: the one-run runtime probe of the local
  settings-stamp route (role name into the persisted `PreparedAgentConfiguration` settings
  namespace) has NOT been run; role persistence stays UNVERIFIED until it is.**
- Herdr pane identity as a verification source (boundary doc: not verified live, `docs/pi-herdsman-boundary.md:73`).
- All ORCH-02 audit claims are source-read only; no test suite was run for this ADR.

## Appendix: Oracle challenge log (F1-F17)

Disposition of the ORCH-03 oracle second opinion (SOUND-WITH-FIXES). Every finding was applied;
none was rejected.

- F1 [applied] Engram listed as a required terminal verifier with outage semantics (sections 1, 2, 7, invariant 12); decoupling deferred to an explicit ORCH-05 proposal.
- F2 [applied] DEVELOPMENT = non-terminal insufficiently-verified state, alternative to READY (sections 2, 4; lifecycle graph).
- F3 [applied] Tie-breakers named per doubled row: session (PEW wins), worktree (factory creates, PEW owns), budget (PEW sole authority), producer (emitting component stamps), `requiredChecks` (master preset wins, caller union only).
- F4 [applied] Schema property renamed `run.id` -> `run.mailboxRunId`; mailbox's own field name untouched.
- F5 [applied] "Worker-unforgeable"/"cannot forge" struck everywhere; honest property stated (not writable through normal report APIs, writable by any local shell; integrity by hash recompute).
- F6 [applied] Contract requires supervisor-process provider verification with pinned absolute paths; env/injected-callback forge routes named (section 3, section 7, E7).
- F7 [applied] Schema stated to validate shape only; per-field Trust column added to section 6 and the schema companion.
- F8 [applied] `checks` reworded to reported-checks gate; execution truth from CI/master rerun (sections 2, 3, E7).
- F9 [applied] `candidate` required only for READY/CLOSED via schema `allOf` if-then.
- F10 [applied] Invariant 8 scoped to agent-reviewer use; provider-only review needs no second agent; section 10.3 ratified with the distinction explicit.
- F11 [applied] E3->E8 order dependency stated; reviewer attestation producer defined (reviewer's own E3-joined report); reviewer free fields cut from the schema.
- F12 [applied] Cut or wired per field: `provenance.*` cut, `payloadRef` cut, envelope `type` enum-wired, stored `agent.depth` cut (computed at verification), stored `lifecycle` cut (derived), `phase` cut, `budget.workflowBudget` typed four dims, `run.sourceRunId` added and `run.attempt` cut from the run header.
- F13 [applied] Invariant 2 rewritten as three levels (agent attempt / run resume / run retry) with the mailbox binding rule per level.
- F14 [applied] FAILED terminal-for-attempt, DEVELOPMENT exits, paused/awaiting_input/waiting_for_child + 10-minute stall threshold, CLOSED never overridable, `seq` scoped to mailbox events, PEW key `(runId, structuralPath, attempt)`, persistEntry crash gap and `messageId` reassignment recorded as-is.
- F15 [applied] PEW sole budget authority; mailbox ceiling advisory echo; budget excluded from overrides (PEW approval only).
- F16 [applied] Provider/quota/reviewer outage semantics, PEW in-run provider recovery adopted by reference, stale-worktree precondition + recovery, ownership reclaim, master-death handoff (state-protocol shape).
- F17 [applied] Role persistence downgraded from UPSTREAM-only to UNVERIFIED with the local settings-stamp candidate; one-run probe required; declared-`source` trust explicitly forbidden (sections 2, 3, 5, 8, 9).
