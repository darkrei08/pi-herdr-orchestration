# ADR-001: Minimum canonical execution contract (ticket to closure)

- Status: PROPOSED (architect draft for ORCH-03, issue #286; oracle/operator ratification pending)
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
4. No new database, broker, framework, or second scheduler. Engram is never authoritative.
   Beacon, Taskbus, and the TUI are read-only projections (see section 2).
5. Trust rule: a worker supplies claims, never provenance (section 3). Verification reads the PEW
   journal, the session registry, Git objects, and mailbox transitions written by the supervisor.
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
| GitHub ticket binding | GitHub (external); binding recorded by master in mailbox | `task` string convention `I#42` / issue ref (state-protocol.md canonical envelope, `skills/pi-herdr-orchestrator/references/state-protocol.md:41`); mailbox has no typed GitHub ref field | recorded-not-verified | E1 |
| Local task identity without GitHub | This repo mailbox (local) | `task` (same field; `kind` in envelope is `progress`/`result`, `mailbox.mjs:1046`) | enforced | E1 |
| Workflow template identity | PEW registry / catalog | `workflowName` (`WorkflowEventBase`, `pi-extensible-workflows@6.4.0 dist/src/types.d.ts:118-125`); `LaunchSnapshot.metadata.name` (`types.d.ts:467`) | recorded-not-verified | E2 |
| Workflow run identity | PEW `RunStore` journal | `RunRecord.id` (`types.d.ts:435-442`); event `runId` (`types.d.ts:118`); `RunStore.runId` (`dist/src/store.d.ts:16`) | enforced (journal-owned) | E2 |
| Parent run + attempt / retry lineage | PEW `RunStore` | `RunRecord.parentRunId` (`types.d.ts:442`); `RunRecord.retry` = `WorkflowRetryProvenance {sourceRunId, lineageRootRunId, completedPaths, incompletePaths, namedWorktrees}` (`types.d.ts:403-410,443`) | enforced in PEW; not joined to mailbox task | E2 |
| Agent session identity | PEW agent records + Pi session registry | `AgentRecord.id` (`types.d.ts:355`); `AgentRecord.attemptDetails[].session` = `WorkflowAgentSessionReference {transport, sessionId, locator}` (`types.d.ts:335-343,566`); `RunRecord.agentSessions` (`types.d.ts:441`); mailbox `identity {pane, session}` (`mailbox.mjs:89,1077-1080`) | recorded-not-verified (mailbox identity is worker-supplied, live-checked only in status) | E3 |
| Resolved role | `pi-ext-roles` preparation hook (resolution); PEW (persistence gap) | `ResolvedRole.name` (`@piewf/pi-ext-roles@0.2.1 dist/roles.d.ts:46`); role option consumed by hook (`dist/workflow.d.ts:55`); **no `role` field on `AgentRecord`** (`types.d.ts:355-390`) and **no `role` field in mailbox** (grep: absent, `mailbox.mjs`) | absent (recorded nowhere durable) — G1 | E3 |
| Worktree identity + ownership | PEW worktree scope / `ownership.json`; this repo worktree factory for local creation | `WorkflowWorktreeReference {path, branch}` (`types.d.ts:350-354`); `WorkflowWorktreeCreatedEvent {owner, branch, path, base}` (`types.d.ts:345-350`); `AgentRecord.worktreeOwner` (`types.d.ts:355`); mailbox `branch` (`mailbox.mjs:1055`), no `path` field; factory plan `{branch, path}` (`scripts/worktree-factory.mjs:70-78`) | recorded-not-verified (branch carried, path/owner not joined to task) | E4 |
| Repository + commit identity | Git objects | `candidate` (full commit id, mailbox `mailbox.mjs:923,1076`); verified immutable via `git rev-parse --verify <candidate>^{commit}` (`mailbox.mjs:275-279`); repo root via git-common-dir (`mailbox.mjs` run dir) | enforced for terminal evidence | E4 |
| Model provider / alias / actual model | PEW launch snapshot + agent record; alias resolution in host settings / `pi-ext-roles` | `LaunchSnapshot.modelAliases` (`types.d.ts:467`); `AgentRecord.requestedModel` + `AgentRecord.model: ModelSpec` (`types.d.ts:355,375-376`); `ModelSpec {provider, model, thinking}` (`types.d.ts:170-174`) | recorded-not-verified (alias drift warns on resume, per audit-core-dynamics) | E5 |
| Reasoning effort | PEW / Pi `thinking` level | `ModelSpec.thinking` (`types.d.ts:170-174`); `THINKING_LEVELS ["off","minimal","low","medium","high","xhigh","max"]` (`types.d.ts:36`); `AgentSetupSummary.model` (`types.d.ts:325-330`) | recorded-not-verified | E5 |
| Allocated budget | PEW (execution); mailbox echo (local ceiling) | PEW `WorkflowBudget` dims `tokens, costUsd, durationMs, agentLaunches`, each `{soft, hard}` (`types.d.ts:73-82`); `RunRecord.budget`, `budgetVersion` (`types.d.ts:455-456`); mailbox `run_budget` dims `agent_launches, wall_ms, tokens, cost_usd` (`mailbox.mjs:26,1068`) | enforced in PEW (hard throw); mailbox ceiling blocks transition (`budgetExceeded`, `mailbox.mjs:681,1040`) | E6 |
| Consumed budget / accounting | PEW `AgentAccounting`; mailbox accumulation | PEW `AgentRecord.accounting: AgentAccounting {input, output, cacheRead, cacheWrite, cost, speed}` (`types.d.ts:315,382`); `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:460`); mailbox `usage {agent_launches, tokens, cost_usd, wall_ms, phases, last}`, unknown-never-zero (`mailbox.mjs:656-680,1067`) | enforced in PEW; mailbox echo recorded-not-verified | E6 |
| Execution phase + terminal state | PEW run state machine (workflow); mailbox state (task) | `RUN_STATES ["queued","running","pausing","paused","awaiting_input","completed",...]` (`types.d.ts:3`); mailbox `STATES ["ASSIGNED","WORKING","READY","DEVELOPMENT","BLOCKED","FAILED","CLOSED"]` (`mailbox.mjs:20`) | enforced in each owner; the join is absent | E2, E7 |
| Artifact / test evidence | This repo mailbox evidence store + Git | `checks [{name, status}]` statuses `PASS/FAIL/BLOCKED/NOT RUN` (`mailbox.mjs:81,1058`); `required_checks` (`mailbox.mjs:1059`); `evidence_ref` = `ref:sha256:<hash>` (`mailbox.mjs:1060`); `candidate` | enforced for `READY`/`CLOSED` (checks pass gate, `mailbox.mjs:1025-1033`) | E7 |
| Independent review | Reviewer session (separate agent) + GGA/gentle provider attestation verified by mailbox | `evidence_binding.review {task, run, candidate, provider, status, ref, version, config_digest, output_digest, file_hashes, deleted_files, scope_digest, findings}` (`mailbox.mjs:142,179-199`; state-protocol.md:102-118); `verifyBindingChain` (`mailbox.mjs:527`) | enforced for candidate binding + provider receipt; **reviewer-session distinctness NOT enforced** | E8 |
| Closure authorization | Master session (decision) gated by mailbox terminal rules | Mailbox refuses `READY`/`CLOSED` without verified binding + provider verification (`mailbox.mjs:1019-1042,1073-1075`); `CLOSED` cannot be reopened (`mailbox.mjs:920,953`) | enforced (mailbox); master decision recorded only as report text | E7, E9 |
| Exception / override records | This repo mailbox (proposed, section 5) | **Absent today.** No override field anywhere in `mailbox.mjs` (grep: no `override`). Adjacent: PEW `BudgetApprovalRequest {proposalId, runId, consumed, previous, proposed, budgetVersion}` (`types.d.ts:103-112`) and checkpoint decisions are the only auditable-exception records upstream | absent | E9 |

Explicit non-owners: Engram is semantic memory only, never authoritative for any row (its
`evidence_binding.memory` entry is a persistence receipt, `mailbox.mjs:204-210`, not a state owner).
Agent Beacon, Taskbus, and the TUI consume records; they write no authoritative field. Herdr owns
pane identity/transport only ("a label, its number or a tab position is never authority",
state-protocol.md:130; boundary doc enforcement status, `docs/pi-herdsman-boundary.md:73`).

Name collision that must not be "fixed" by renaming: mailbox `run` is the `ORCH_RUN` directory
namespace (`mailbox.mjs:734-735`), while PEW `runId` is the workflow run (`types.d.ts:118`).
They are different identifiers that happen to share a word. The contract keeps both names and
never equates them (section 6).

## 3. Trust-boundary matrix

Rule (from issue #282, generalised): **provenance is recorded by the component that performed the
act, at the moment it performed it, in a store the claiming worker cannot forge. A self-declared
string (source, path, role name, session id, run id) supplied by a worker is a claim, not proof.**
This adopts two studied mechanisms, not whole orchestrators: Herdsman's records-over-hints
re-verification at launch (`origin/research/workflow-first-orchestration:research/workflow-first/audit-taskbus-herdsman-beacon.md:103,107`:
env hints distrusted, depth/ownership recomputed from durable records, typed refusal) and Gentle
Shell's admission gates + settled semantics (`.../audit-gentle.md`: writer admission rejects without
valid surfaces/Spec/Risk at `bounded-writer-admission.ts`; `agent_settled`, not `agent_end`, is terminal).

| Field group | Created by | Modifiable by | Verified by | Persisted where | Recovered how | Agent-suppliable? | Missing / contradictory evidence |
|---|---|---|---|---|---|---|---|
| `task`, ticket binding | Master at dispatch | Master (re-dispatch only) | Mailbox collision guard (`mailbox.mjs:747`) | Mailbox record `<git-common-dir>/orchestrator/<run>/<task>.json` | Mailbox record re-read; terminal replay (`mailbox.mjs:538-539`) | No (dispatch-time) | Collision throws; no second record |
| `runId`, `parentRunId`, `retry`, run state | PEW runtime | PEW runtime only | Journal replay / `RESUME_INCOMPATIBLE` on drift (audit-core-dynamics §1) | `RunStore` dir: `journal.json`, `state.json`, `snapshot.json`, `ownership.json` (`store.d.ts:20-60`) | Structural-path journal replay | No | Unknown run -> PEW `RUN_NOT_FOUND`/`RUN_OWNED` codes (`types.d.ts:19`) |
| `agentId`, `sessionId`, attempt | PEW agent execution | PEW only | `AgentAttemptSummary.session` vs Pi session registry (`types.d.ts:335-343`) | PEW `AgentRecord.attemptDetails` + session files | `agentSessionFiles()` lineage map (`store.d.ts:52`) | **Yes, in mailbox `identity` only — claim** | Mailbox identity mismatch downgrades to BLOCKED path; never proves the PEW session |
| `role` | `pi-ext-roles` hook at preparation | Hook only | `ResolvedRole` + preparation result; ORCH-05 must read hook output, not the brief | FUTURE on PEW `AgentRecord` (section 6) | Launch snapshot `agentConfigurations` | **Yes — claim (prompt text)** | Absent role proof -> BLOCKED (fail-closed), never "named therefore applied" |
| `branch`, `path`, worktree owner | PEW `withWorktree` / local factory | Creating component only | `workflow:worktree-created` event (`types.d.ts:345`); `git worktree list` porcelain join on branch (`scripts/worktree-factory.mjs:39-65`) | PEW `ownership.json`; git itself | `parseWorktreeEntries` re-derives path from branch | Path/branch in a report: **claim** | Branch/path mismatch -> BLOCKED; never edit master worktree as fallback |
| `candidate` (commit) | Git (developer commits) | Nobody (content-addressed) | `git rev-parse --verify` + full-tree hash recompute (`mailbox.mjs:271-324`) | Git object store | Recompute from candidate tree | Candidate string: **claim until recomputed** | Non-commit / uncovered file -> BLOCKED (`mailbox.mjs:279,297`) |
| `checks`, `evidence_ref` | Worker (runs checks) | Worker, per report | Mailbox: hash-addressed store, required-checks-pass gate (`mailbox.mjs:1025`) | Mailbox `evidence/<sha>.txt` + entry | `readEvidence` hash verification (`mailbox.mjs:820-835`) | **Yes — claim until hash + candidate binding verified** | Missing/failed required check -> BLOCKED, not READY |
| Review attestation | Reviewer session + GGA/gentle provider | Provider only | Mailbox `verifyBindingChain` + provider verifier seam, scope digest rebuilt from candidate (`mailbox.mjs:345-435`) | Mailbox evidence files (`ref:sha256:`) | `replayTerminalEvidence` (`mailbox.mjs:537-539`) | **Yes — claim until attestation content matches** | Any mismatch -> BLOCKED/unverified (`mailbox.mjs:162-218`) |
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
| 3. Task integration readiness | Mailbox | `STATES`: ASSIGNED, WORKING, READY, DEVELOPMENT, BLOCKED, FAILED, CLOSED (`mailbox.mjs:20`); derived lowercase `lifecycle` (`mailbox.mjs:29-35`) | CLOSED (irreversible, `mailbox.mjs:920`) |
| 4. Review state | Mailbox evidence binding | `REVIEW_STATUSES`: PASS, FAIL, BLOCKED, NOT RUN, UNVERIFIED (`mailbox.mjs:91`); binding status verified/blocked/unverified (`mailbox.mjs:162-218`) | PASS bound to exact `candidate` |
| 5. GitHub issue state | GitHub | open/closed + labels (external; never written by PEW/mailbox) | closed (only by explicit publication decision) |

Transition rules:

- Space 1 -> 2: a run in `running` launches agents; agent `completed` does not complete the run.
- Space 2 -> 3: **process exit is not READY.** `agent_end`/exit before settlement = failed
  (Gentle semantics, audit-gentle.md §2: settle only at `agent_settled`; exit before settle is
  failed). A settled `completed` agent may *report* READY; mailbox still gates on checks + binding.
- Space 3: ASSIGNED -> WORKING -> READY/DEVELOPMENT; any -> BLOCKED (pending ask, failed checks,
  unverified evidence, budget block, `mailbox.mjs:1041-1042`); BLOCKED -> WORKING only via a new
  report with fresh binding; READY/CLOSED require verified terminal evidence. DEVELOPMENT is
  "verified, waiting for explicit merge authorization", never merged.
- Space 4: PASS is valid only for the exact `candidate` + `scope_digest` it was issued against.
  A new commit invalidates cached checks (`candidateChanged` clears `checks`, `mailbox.mjs:928-929`)
  and any prior PASS. FAIL/BLOCKED review forces space 3 to BLOCKED.
- Space 5: CLOSED (mailbox) does not close the GitHub issue; publication is a separate explicit act.
- Forbidden: CLOSED -> anything; READY with stale binding; duplicate `message_id` advancing state
  (idempotency via `messageWasSeen`, `mailbox.mjs:105,952-965`); out-of-order `seq` (monotonic per
  task, `mailbox.mjs:1050`); late events after terminal state (rejected unless exact replay).

Event envelope (minimum, cross-boundary): `eventId`, producer identity (verified component, not
free text), correlation (`task`, `runId`), `seq`/ordering, `schemaVersion`, `timestamp`.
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
2. Multiple attempts allowed; only one active at a time; each attempt is a new `runId` with
   `parentRunId`/`retry` lineage, never a mutated old run [PEW journal, E2].
3. Role applied, not merely named: the resolved role (hook output) is persisted and equals the
   brief's role; mismatch/missing -> BLOCKED [pi-ext-roles hook + PEW record, E3].
4. Worktree ownership: `branch`+`path` bound to exactly one task+run; a second writer on the same
   worktree is refused [PEW `ownership.json` + mailbox, E4].
5. Explicit parent-child delegation: every agent has `parentId`/`structuralPath`; orphans refused
   [PEW `AgentRecord`, E3].
6. Bounded nesting depth: **cap = 2** (master-dispatched agent depth 1, its child depth 2, reject
   depth 3). Rationale in section 10. Depth recomputed from records at launch, env hints ignored
   [preparation hook + PEW, E3].
7. Budget admission: a typed budget exists upstream of launch (PEW `WorkflowBudget`); mailbox
   `run_budget` is an echo ceiling, not a substitute. Cap *values* per ORCH-04/ORCH-10 [PEW + mailbox, E6].
8. Developer and reviewer are distinct sessions (distinct `sessionId` and `agentId`); same-session
   PASS is void [PEW records joined by mailbox, E8].
9. Review PASS bound to exact `candidate` commit + `scope_digest` [mailbox `verifyBindingChain`, E8].
10. Review invalidated on change: new candidate clears checks and prior PASS [mailbox, E7/E8].
11. Terminality != process completion: only settled agent states (completed/failed/cancelled)
    count; exit/agent_end before settle = failed [PEW/Pi lifecycle, E7].
12. Fail-closed on missing provenance: unverifiable join -> BLOCKED/unverified, never READY
    [mailbox terminal gate, E7].
13. No silent inline fallback: worker/run failure -> BLOCKED or FAILED; the master never implements
    the worker's task inline [master policy + mailbox, E9].
14. Overrides are explicit, bounded, auditable operator records (shape below), stored in the
    mailbox entry; a chat claim is not an override [mailbox, E9].
15. Idempotent closure/recovery: duplicate `message_id`/`seq` never re-advances or re-closes;
    CLOSED replay verifies the original binding instead of accepting new state [mailbox, E7].
16. Local tasks without GitHub: `task` id is the identity, ticket binding is `null`, every other
    rule identical [mailbox, E1].

Override record shape (FUTURE mailbox field `override`, section 6): one record per exception —
`{override_id, issued_by: "operator", invariant, task, runId?, scope: "once", reason, issued_at,
expires_at, consumed_at?}`. Constraints: issued only by the operator/master session (never a
worker), names exactly one invariant, binds one task (and run if applicable), is one-shot and
time-bounded (`expires_at` mandatory), and is recorded *before* the excepted transition.
An expired or already-consumed override is void. Recommended non-waivable set: invariants 9, 10,
12 (review binding/invalidation, fail-closed provenance) — see section 10.

## 6. Existing runtime field mapping (no orphan fields)

Every contract field -> existing runtime field, or FUTURE (justified, ORCH-05 adds), or UPSTREAM
(only PEW can persist; #282-class reasoning: the persist-at-creation component must record it).

| Contract field (schema property) | Maps to | Class |
|---|---|---|
| `schemaVersion` | New cross-boundary version string; mailbox already versions records as `v: "repo-orchestrator/v1"` (`mailbox.mjs:1045`) | FUTURE (header only) |
| `task.id` | mailbox `task` (`mailbox.mjs:1050`) | existing |
| `task.source`, `task.ref` | GitHub ref convention `I#42` (state-protocol.md:41); `null` for local tasks | existing (convention) / recorded-not-verified |
| `run` | mailbox `run` = `ORCH_RUN` namespace (`mailbox.mjs:734`) — NOT the PEW run | existing |
| `runId` | PEW `WorkflowEventBase.runId` / `RunRecord.id` (`types.d.ts:118,436`) | existing |
| `parentRunId` | PEW `RunRecord.parentRunId` (`types.d.ts:442`) | existing |
| `attempt` | PEW `WorkflowAgentStateChangedEvent.attempt`, `AgentRecord.attempts`/`attemptDetails[].attempt` (`types.d.ts:140,335,381`) | existing |
| `retry.lineageRootRunId` | PEW `WorkflowRetryProvenance.lineageRootRunId` (`types.d.ts:403`) | existing |
| `workflowName` | PEW `WorkflowEventBase.workflowName` (`types.d.ts:121`) | existing |
| `agent.agentId` | PEW `AgentRecord.id` (`types.d.ts:356`) | existing |
| `agent.sessionId` | PEW `WorkflowAgentSessionReference.sessionId` (`types.d.ts:566`) | existing |
| `agent.parentId` | PEW `AgentRecord.parentId`, event `parentId` (`types.d.ts:145,360`) | existing |
| `agent.role` | `ResolvedRole.name` exists at resolution (`roles.d.ts:46`) but is **not persisted** on `AgentRecord` or in mailbox | **UPSTREAM** (PEW must stamp role+provenance at preparation, created-by-component rule, #282) + FUTURE mailbox echo |
| `agent.modelAlias` | PEW `AgentRecord.requestedModel` (`types.d.ts:375`) | existing |
| `agent.model.provider/model/thinking` | PEW `ModelSpec` on `AgentRecord.model` (`types.d.ts:170,376`) | existing |
| `worktree.branch` | PEW `WorkflowWorktreeReference.branch`; mailbox `branch` (`mailbox.mjs:1055`) | existing |
| `worktree.path` | PEW `WorkflowWorktreeReference.path` (`types.d.ts:352`); mailbox has no `path` field | existing in PEW / FUTURE mailbox echo |
| `worktree.owner` | PEW `worktreeOwner` / `ownership.json` (`types.d.ts:359`; audit-core-dynamics §1) | existing |
| `candidate` | mailbox `candidate` (`mailbox.mjs:1076`), Git commit | existing |
| `checks[]`, `requiredChecks` | mailbox `checks`, `required_checks` (`mailbox.mjs:1058-1059`) | existing |
| `evidenceRef` | mailbox `evidence_ref` (`mailbox.mjs:1060`) | existing |
| `review.*` | mailbox `evidence_binding.review.*` (`mailbox.mjs:142`) verbatim | existing |
| `budget.workflowBudget` | PEW `RunRecord.budget` + `budgetVersion` (`types.d.ts:455`) | existing |
| `budget.workflowUsage` | PEW `RunRecord.usage` / `AgentAccounting` (`types.d.ts:315,460`) | existing |
| `budget.runBudget`, `budget.usage` (echo) | mailbox `run_budget`, `usage`, `budget_block` (`mailbox.mjs:1067-1069`) | existing |
| `state`, `lifecycle`, `phase` | mailbox `state`/`lifecycle`/`phase` (`mailbox.mjs:20,1054-1056`) | existing |
| `seq`, `eventId` | mailbox `seq`, `message_id` (`mailbox.mjs:1050-1051`) | existing |
| `override` | No field today (grep absent) | FUTURE (mailbox, section 5 shape) |
| Event envelope `timestamp` | PEW `WorkflowEventBase.timestamp` (`types.d.ts:124`); mailbox `updated_at` | existing |
| Event `producer` | PEW in-process events carry no producer field; mailbox carries `agent`/`identity` claims | FUTURE (supervisor-stamped at ingress, ORCH-05) |

## 7. Threat and failure model

| Threat | Boundary that stops it / honest residual risk |
|---|---|
| Forged provenance (worker invents run/session/role ids) | PEW journal + session registry are worker-unforgeable (section 3); mailbox identity is a claim until joined. Residual: local code with operator privileges can forge files — cooperative-agent enforcement only. |
| Spoofed source (#282 pattern) | Provenance recorded by the creating component at creation (PEW stamps role/session/worktree), never matched against a caller-supplied string. Residual: upstream PEW CLI provenance bug remains until fixed upstream; this contract does not weaken it, it stops depending on it. |
| Duplicate execution on retry/restart | One active execution per task (invariant 1); PEW retry lineage (`parentRunId`/`retry`) makes attempts explicit; journal replay short-circuits completed structural paths. Residual: crash between PEW launch and mailbox bind — ORCH-05 admission must bind before launch (E1/E2), ORCH-09 recovery owns the residue. |
| Stale review after new commits | PASS bound to `candidate`+`scope_digest`; candidate change clears checks/PASS (`mailbox.mjs:928-929`). Residual: review of uncommitted tree — mailbox already requires immutable commit for terminal PASS. |
| Reviewer = developer confusion | Distinct `sessionId`+`agentId` required (invariant 8, E8 — *not enforced today*). Residual until ORCH-05: prompt-level only, exactly the #296 chain done right by discipline, not yet by gate. |
| Budget exhaustion mid-run | PEW hard budget throws `BUDGET_EXHAUSTED` (distinct terminal, not failure); mailbox ceiling blocks the transition (`budgetExceeded`). Residual: consumed echo in mailbox is worker-reported; PEW accounting is authoritative. |
| Quota/provider failure | Agent attempt error is recorded (`AgentAttemptSummary.error`); settled-failed -> task BLOCKED/FAILED, never inline master implementation (invariant 13). Residual: provider retry policy is PEW/Pi's, unchanged here. |
| Lost/stale/out-of-order events | `seq` monotonic per task, `message_id` idempotency, stale rejected unless master reconciles (state-protocol.md token rules). Residual: in-process PEW events have no cross-process delivery guarantee — envelope is file/mailbox-backed, not a bus. |
| Worktree hijack (second writer, wrong branch) | One task+run owns branch+path; branch is the stable join key from git porcelain (worktree-factory.mjs:36-38). Residual: git itself does not lock worktrees against a determined local process. |
| Override abuse | Operator-only issuance, one invariant, one task, one-shot, expiry, recorded before use (invariant 14). Residual: operator is trusted by definition; audit trail is the control, not prevention. |

## 8. Upstream / local ownership split (preliminary, feeds ORCH-11 #294)

| Category | Owner | Rationale |
|---|---|---|
| Generic execution: run/agent lifecycle, journal, budget primitives, event types | **Upstream candidate** (PEW) | Already PEW's; contract only joins them |
| Role persistence on `AgentRecord` (role name + provenance stamp at preparation) | **Upstream needed** | Only PEW creates the record; #282 rule (#286 section 6, UPSTREAM row) |
| Nesting-depth cap primitive (configurable max depth, records-recomputed check) | **Upstream candidate** | Generic; LOCAL policy value (2) stays here |
| Event envelope identity (`eventId`, producer stamp) at PEW event emission | **Upstream candidate** | PEW emits `workflow:*`; a producer stamp belongs with the emitter |
| Ticket binding, mailbox gates, evidence binding | **Local** (this repo) | GitHub/mailbox semantics are ours; PEW must not know tickets |
| Worktree governance (branch policy vs `dev`, one-writer rule) | **Local** | Repo branch model is local policy over PEW's generic `withWorktree` |
| Model Fit evidence, alias/effort *policy* | **Local** (evidence + routing) | `pi-model-fit` owns availability evidence; PEW owns resolution mechanics |
| Herdr supervision (tabs, liveness, pane identity) | **Local** | Herdr is our transport surface, not PEW core |
| Override records | **Local** (mailbox) | Exception authority is an operator policy of this control plane |

License constraint: PEW declares MIT in `package.json` but ships no `LICENSE` file and GitHub
reports no license (COMPARISON.md license row; audit-core-dynamics §1). Until upstream ships the
file, **do not copy PEW source into this repo**; depend on its public API/subpath exports only.
`pi-ext-roles@0.2.1` declares MIT in `package.json` — UNVERIFIED whether it ships a LICENSE file
(not checked in this ticket; treat the same way until verified).

## 9. Acceptance-test handoff

### For ORCH-04 (#287, routing templates)

ORCH-04 templates must consume from this contract, verbatim: (a) template id =
`LaunchSnapshot.metadata.name` / `workflowName`; (b) role chain = ordered `agent.role` values with
the FUTURE/UPSTREAM persistence requirement (a template naming a role PEW cannot stamp is
unimplementable); (c) caps: nesting depth **2** (invariant 6), budget dimensions
`tokens/costUsd/durationMs/agentLaunches` (PEW) echoed as mailbox `run_budget`
`agent_launches/wall_ms/tokens/cost_usd` (section 6); (d) ticket-type -> role-chain mapping is
ORCH-04's to decide, the *fields* it binds are fixed here.

### For ORCH-05 (#288, enforcement)

Enforcement points: **E1** mailbox admission (one active execution/task binding) · **E2** PEW
run join (`runId`/`parentRunId`/state vs task) · **E3** agent join (session, parent, role,
depth recomputed from records) · **E4** worktree/candidate join (branch+path+owner, immutable
commit recompute) · **E5** model join (alias -> `ModelSpec`+thinking vs launch snapshot) ·
**E6** budget admission (typed budget present upstream; echo ceiling) · **E7** terminal gate
(checks, binding, idempotent closure) · **E8** review gate (distinct reviewer session, candidate
+ scope binding, invalidation) · **E9** fallback/override gate (no inline implementation;
override record validation).

Each invariant -> the concrete negative test that proves it (mutation-style: tamper exactly one
join, expect BLOCKED/FAILED/refusal, never READY):

| Invariant | ORCH-05 negative test |
|---|---|
| 1 one active execution | Launch a second run for a task with a live run -> admission refused |
| 2 attempts explicit | Retry without `parentRunId` lineage -> join refused |
| 3 role applied | Brief names `developer`, hook resolves another/none -> BLOCKED |
| 4 worktree ownership | Report `branch` of a worktree owned by another task -> BLOCKED |
| 5 parent-child | Agent record with unknown `parentId` -> refused (PEW `UNKNOWN_AGENT` exists) |
| 6 depth cap 2 | Spawn depth-3 agent (depth recomputed from records, env hint lying) -> refused |
| 7 budget admission | Launch with no typed PEW budget and no mailbox echo -> refused at admission |
| 8 distinct reviewer | Reviewer `sessionId` == developer `sessionId` -> PASS void, BLOCKED |
| 9 review bound to candidate | Replay PASS attestation against a different commit -> `verifyBindingChain` blocked |
| 10 review invalidation | Push new commit after PASS, report READY with old binding -> BLOCKED, checks cleared |
| 11 terminality | Kill agent after `agent_end`, before settle -> FAILED/BLOCKED, never READY |
| 12 fail-closed provenance | Delete/forge the PEW session join -> BLOCKED (unverified), never READY |
| 13 no inline fallback | Fail the worker run; assert master produced no commit and task is BLOCKED/FAILED |
| 14 override abuse | Present expired / second-use / worker-issued override -> transition refused |
| 15 idempotent closure | Replay the closing `message_id` -> no state advance, no double close; CLOSED reopen -> refused |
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
   provenance) are **non-waivable** — an override may relax admission caps (depth, budget, missing
   capability) but never manufacture evidence. Rationale: #282 shows a waivable provenance gate
   becomes decorative; #296 shows the strict chain is workable.
3. **Mandatory workflow for trivial / no-code tasks.** Existing routing already requires workflow
   dispatch for ticket work, with a documented direct fallback only when PiWorkflow is genuinely
   unavailable (routing.md conflict rules; state-protocol.md transport note). **Recommendation:**
   no triviality exemption — every ticket and local task gets workflow + role + mailbox +
   candidate-bound review (for no-code results the candidate is the unchanged HEAD commit and the
   PASS attestation says so); the direct fallback is an explicit operator override under
   invariant 14, recorded `NOT APPLICABLE`, never silent. Rationale: an exemption decided by the
   master in the moment is exactly the unverifiable discretion ORCH-05 exists to remove.

## UNVERIFIED

- Whether run `34d82656`'s PEW journal still exists on disk to re-verify the #296 chain fields
  end-to-end (cited from PR #296 body, not re-read from the journal in this ticket).
- `pi-ext-roles` LICENSE file presence (package.json declares MIT; file not checked).
- Whether PEW preparation-hook output (`ResolvedRole`) is retained anywhere in the launch snapshot
  beyond `agentConfigurations` — checked `AgentRecord`/`LaunchSnapshot` types only; runtime
  behaviour not executed.
- Herdr pane identity as a verification source (boundary doc: not verified live, `docs/pi-herdsman-boundary.md:73`).
- All ORCH-02 audit claims are source-read only; no test suite was run for this ADR.
