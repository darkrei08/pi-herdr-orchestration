# ORCH-06 (#289): Can Pi Taskbus represent existing PiWorkflow runs without becoming a competing source of truth?

- Question: can Pi Taskbus represent existing PiWorkflow (PEW) runs (parent-child,
  dependencies, tool-call association, progress, checkpoints, recovery, ownership,
  event sync, dedup) as an interoperability layer without becoming a competing
  scheduler, and is a narrow adapter or a mandatory dependency justified?
- Method: source inspection only, re-verified against current source. No Taskbus
  installation, no runtime exercise, no test-suite run in this ticket. Claims from
  the prior audit were treated as claims to re-verify, not facts.
- Contract baseline: `docs/architecture/adr-001-execution-contract.md` section 2
  (ownership matrix), section 3 (trust), section 4 (five state spaces), section 5
  invariants 1, 2, 15, section 6 (field mapping). Note: ADR-001 places the
  invariant list in section 5; section 9 is the acceptance-test handoff that
  consumes invariants 1, 2 and 15.

## 1. Identity block

| Field | Value |
| --- | --- |
| Canonical repo | `Moonhalf383/pi-taskbus` — https://github.com/Moonhalf383/pi-taskbus (`gh repo view`, retrieved 2026-12-11) |
| Default branch | `main` |
| Audited SHA (re-resolved today) | `d40e9b2a25d73dd143341a705faf77b1c34e09a7` ("Release v0.1.4 with budget extensions and pausable timers", 2026-12-01; `gh api repos/Moonhalf383/pi-taskbus/commits/main`, retrieved 2026-12-11; also `git rev-parse HEAD` of a fresh `gh repo clone --depth 1` into `/tmp`) |
| Package | `pi-taskbus@0.1.4` (`package.json:2-3` @ `d40e9b2`) |
| License | MIT, declared in `package.json:11` and shipped as `LICENSE` @ `d40e9b2` |
| Latest GitHub Release | none (`gh repo view --json latestRelease` returned `null`; `gh api .../releases` returned an empty list. Versioning is by commit/`CHANGELOG.md` `## [0.1.4]`, not by GitHub Release) |
| Retrieval date | 2026-12-11 |
| Delta vs prior audit | **zero.** The prior audit (`origin/research/workflow-first-orchestration:research/workflow-first/audit-taskbus-herdsman-beacon.md`, ORCH-02) recorded the same SHA `d40e9b2a25d73dd143341a705faf77b1c34e09a7`, the same package `pi-taskbus@0.1.4` and the same MIT license. Every Taskbus mechanism re-checked below (2,154 lines in `src/`: `model.ts` 851, `index.ts` 451, `view.ts` 420, `config.ts` 111, `renderers.ts` 106, `attribution.ts` 100, `recovery.ts` 55, `manage-renderers.ts` 60) is unchanged from that audit; this document re-verifies each cited line at the same SHA rather than inheriting the audit's conclusions. |

Shape in one line: one Pi extension (`package.json` `pi.extensions: ["./src/index.ts"]`,
Node `>=22.19.0` at `package.json:45`) that organises the host Pi **session's** work
into a paged task tree gated by checkpoints. It starts no agents, creates no
sessions, resolves no roles, owns no worktrees, and has no scheduler (`availableWork`
only answers what is available; execution stays model-driven turn by turn).

Verdict terminology used in section 2:

- **native** — Taskbus has a typed field/mechanism with semantics compatible with
  the ADR-001 owner for that row.
- **adapter-needed** — the field is absent or partial; an adapter outside the
  Taskbus store could synthesise a projection. The adapter must synthesise the
  named mapping; PEW/mailbox/GitHub remain the sole writers of the ADR field.
- **impossible without competing ownership** — a faithful representation *inside*
  Taskbus requires Taskbus's own in-session transitions (gate, completion,
  timeout, ignore/refresh, split) to write that field, so PEW or the mailbox
  would cease to be sole writer; or the value is cross-session and the
  single-session journal cannot hold it at all.

No ADR-001 section 2 row is fully **native** to Taskbus semantics. The two
closest shapes (session-local `T-N` task identity and in-session parent-child)
still live in the wrong namespace and the wrong store, as marked below.

## 2. Field-by-field mapping (ADR-001 section 2 rows)

Citation shorthand: `tb@<sha>` = `Moonhalf383/pi-taskbus@d40e9b2a25d73dd143341a705faf77b1c34e09a7`.
Absence claims are grep-verified over `src/` at that SHA (e.g. no `github`,
`worktree`, `sessionId`, `candidate`, `parentRunId`, `attempt` strings in `src/`).

| # | ADR-001 section 2 row (owner) | Taskbus representation (exact type/field/mechanism, file:line) | Verdict |
| --- | --- | --- | --- |
| 1 | Engineering task identity (this repo mailbox; `task`, collision guard) | Own session-local ids: `LeafTask.id` / `BranchTask.id` (`model.ts:15-29`), allocated `T-${nextTask++}` (`model.ts:49-63` state, creation in `transition` `task_created`). Store is the host session branch: `pi.appendEntry("pi-taskbus.event.v1", ...)` (`index.ts:77`), restored from `getBranch()` custom entries (`index.ts:151`). No mailbox id, no collision guard across stores. | **adapter-needed** — adapter must synthesize and own an external `mailbox task <-> T-N` map (projection only). Using `T-N` as the task identity would compete with the mailbox. |
| 2 | GitHub ticket binding (GitHub external; master records `I#42` convention, no typed mailbox field) | Absent: no GitHub/issue/ref field anywhere in `src/` (grep empty). Only free text: task `title: string` (`model.ts:18,26`), checkpoint `summary`/`reason` strings (`model.ts:40-43`). | **adapter-needed** — adapter must synthesize the binding externally (map keyed by mailbox `task`, or an unverified title convention). Taskbus cannot verify it (ADR-001 E1 join stays mailbox-side). |
| 3 | Local task identity without GitHub (mailbox `task`, `kind`) | Same `T-N` mechanism as row 1; `Page` roots (`model.ts:5`, `P-N`) group tasks, which is a Taskbus display partition, not a local-task identity rule. | **adapter-needed** — same external map as row 1, with `ref = null` carried outside Taskbus. |
| 4 | Workflow template identity (PEW registry; `workflowName`, `LaunchSnapshot.metadata.name`) | Absent: no template/workflow-name field on `State`, `Task` or `Checkpoint` (`model.ts:15-63`); `workflowName` exists only as a PEW concept. | **adapter-needed** — adapter must synthesize `template <-> page/task-subtree` externally. Encoding the name in a title is a claim, never a join (E2 stays PEW-side). |
| 5 | Workflow run identity (PEW `RunStore`; `RunRecord.id` / `runId`) | Absent: no run id. Closest analogue is `Page.id` (`P-N`, `model.ts:5`) or a root task id — neither is a PEW run. The only run-like identity Taskbus has is the host session itself (branch entries, `index.ts:151`). | **adapter-needed** — adapter must synthesize `PEW runId <-> page/root` externally. A run spanning sessions/panes cannot be represented in one session journal (see section 4). |
| 6a | Parent run (PEW `RunRecord.parentRunId`) | Partial, different tree: `LeafTask.parentId?` / `BranchTask.childIds` (`model.ts:15-29`); children created only under a branch (`model.ts:247`) or via `task_split` (`model.ts:341-363`). This is task-tree parentage inside one session, not run parentage. | **adapter-needed** — adapter must synthesize `parentRunId <-> parent task` externally and keep PEW `structuralPath` as the authority (ADR-001 invariant 5). |
| 6b | Attempt / retry lineage (PEW `RunRecord.retry {sourceRunId, lineageRootRunId, ...}`; invariant 2 levels a-c) | Absent for runs: no `attempt`, `retry`, `sourceRunId` fields (grep empty). In-session analogues only: `Checkpoint.sourceId` / `replacementIds` on split (`model.ts:30-46`, split at `model.ts:300-340`), `checkpoint_reopened` (`model.ts:293-300`), `task_split` retaining the branch id (`model.ts:348-356`). All three levels (agent attempt / in-place resume / new-run retry) collapse into one in-session reopen/split vocabulary. | **impossible without competing ownership** — PEW run retry is a *new* runId in a (possibly new) session; Taskbus cannot hold that lineage without becoming the run journal. Adapter can only project; it must never let `reopen`/`split` stand for a PEW retry (invariant 2). |
| 7 | Agent session identity (PEW `AgentRecord` + Pi session registry win; mailbox `identity` advisory) | Absent as a field: no `sessionId` in `src/` (grep empty). The store is implicitly scoped to the one host session (restore from that session's branch, `index.ts:151-158`; `session_start`/`session_tree` rebuild, `index.ts:170-171`). The session file/id is hashed only to name the recovery sidecar (`index.ts:160`, `recovery.ts:9`). | **adapter-needed** — adapter must synthesize `sessionId <-> host session` externally (the implicit store owner). Cross-session identity (worker panes, reviewer distinctness E3/E8) cannot be represented without a multi-session store that does not exist. |
| 8 | Resolved role (`pi-ext-roles` hook; `ResolvedRole.name`, not persisted on `AgentRecord`) | Absent: no role field/type in `src/` (the only `role` hits are TUI colour helpers in `view.ts`). `task_manage`/`task_run` carry no role parameter (`index.ts:41-60` schemas). | **adapter-needed** — adapter must synthesize role externally (title/brief echo). It can never prove role-applied (invariant 3): Taskbus prompt injection (`index.ts:217-232`) is a claim, exactly the #282 pattern ADR-001 section 3 forbids trusting. |
| 9a | Worktree identity (branch+path; PEW `WorkflowWorktreeReference`, mailbox `branch`, factory `{branch, path}`) | Absent: no `worktree`, git branch or path field in `src/` (grep empty; `branch` hits are `BranchTask` only, `model.ts:23`). | **adapter-needed** (identity strings only) — adapter must synthesize `branch/path <-> task/checkpoint` externally and join against `git worktree list` porcelain (E4 stays local). |
| 9b | Worktree ownership (PEW `ownership.json` wins from launch to terminal; invariant 4) | Absent: no owner field on tasks/checkpoints (grep: `owner` hits are dependency-edge `ownerId` in `view.ts:142-145`). The only ownership-like mechanism is the in-session active-work mutation lock (`assertUnlocked` `model.ts:575-583`, `assertMutationSafe` `model.ts:824-851`), which locks *graph mutations during a `task_run`*, not worktree writes by sessions. | **impossible without competing ownership** — representing "exactly one task+run owns this worktree" inside Taskbus would require Taskbus to become a worktree-ownership writer. Its mutation lock does not transfer to separate worker sessions/panes. |
| 10 | Repository + commit identity (Git objects; mailbox `candidate`, recomputed) | Absent: no repo/commit/candidate/sha field in `src/` (grep empty; the one `sha256` is the recovery-sidecar filename hash, `index.ts:160`). | **adapter-needed** (identity string only) — adapter must synthesize `candidate <-> checkpoint` externally; verification (`git rev-parse --verify`, tree-hash recompute) stays mailbox/Git-side (E4/E7). Taskbus `summary` text must never be treated as the binding. |
| 11 | Model provider / alias / actual model (PEW `LaunchSnapshot.modelAliases`, `AgentRecord.requestedModel`, `ModelSpec {provider, model, thinking}`) | Absent: no model/provider/alias field in `src/` (grep: `model` hits are `model-only` tool exposure and prompt text). `task_run` explicitly returns `usage: undefined` because Pi aggregates nested usage onto it (`index.ts:344`). | **adapter-needed** — adapter must synthesize alias/provider/model externally from the PEW launch snapshot (E5). Taskbus holds nothing to join against. |
| 12 | Reasoning effort (PEW `ModelSpec.thinking`, `THINKING_LEVELS`) | Name collision, different unit: `Checkpoint.effort: number` (`model.ts:42`) counts executed leaf tool calls (`work_recorded` units 0/1, `model.ts:86`; attribution `end()` `attribution.ts:63-77`), feeding granularity confidence `decay^effort * 0.6^(penalty/900)` (`model.ts:136`). It is not a thinking level. | **adapter-needed, with a hard exclusion** — adapter must carry `thinking` externally and must **never** write it into `Checkpoint.effort`; the native field has incompatible semantics and would corrupt confidence (rows 13-14). |
| 13a | Allocated budget (PEW sole authority; `WorkflowBudget` tokens/costUsd/durationMs/agentLaunches `{soft, hard}`) | Partial, one dimension only: per-checkpoint wall-clock `budgetSeconds?` / `extraBudgetSeconds?` / `budgetDeadline?` (`model.ts:35-38`), validated 1..`maxBudgetSeconds` (default cap 300s, `config.ts:20-31`; `validateBudgetSeconds` `model.ts:8-13`), started by first admitted `task_run` (`budget_started`, `model.ts:80,435-442`; committed at `index.ts:329-333`). No tokens/cost/agentLaunches dimensions. | **adapter-needed for wall-time echo only; impossible for the PEW budget** — mapping `durationMs -> budgetSeconds` is a projection, but Taskbus expiry *acts*: `timed_out` blocks admission (`assertNotTimedOut` `model.ts:168-172`) and `budget_extend` (`model.ts:419-434`) is Taskbus's own budget-approval path, competing with PEW `BudgetApprovalRequest` / `workflow_resume` (invariant 7, F15). |
| 13b | Consumed budget / accounting (PEW `AgentAccounting`, `RunRecord.usage`; mailbox echo unknown-never-zero) | Partial: `work_recorded {units, isError, durationMs}` (`model.ts:86`), `elapsedMs` accrual (`model.ts:148-180`), `metrics()` used/total ms (`model.ts:528-565`). Token/cost accounting absent by design: `usage: undefined` (`index.ts:344`). Effort units are call counts, not consumption. | **adapter-needed** — adapter must synthesize token/cost/agent-launch consumption externally from PEW/Pi records (E6). Taskbus elapsed-ms and call-count are at most advisory echoes and must never veto a PEW-raised budget. |
| 14 | Execution phase + terminal state (PEW `RUN_STATES`; mailbox `STATES`; five state spaces, section 4) | Own vocabulary: `Checkpoint.status: "pending" \| "done" \| "archived" \| "timed_out"` (`model.ts:34`) plus derived `nodeState` certainty/completion (`model.ts:656-685`). No queued/running/paused/awaiting_input, no ASSIGNED/WORKING/READY/DEVELOPMENT/BLOCKED/FAILED/CLOSED, no GitHub state. Transitions are Taskbus-owned (`checkpoint_completed` `model.ts:278-292`, `checkpoint_reopened`, `ignore_changed`, `checkpoints_expired`). | **impossible without competing ownership** — mapping a PEW/mailbox terminal into `checkpoint_completed` requires a Taskbus write that can be reopened/ignored independently (`model.ts:293-300,364-372`), i.e. a second terminal authority. ADR-001 section 4 forbids any space's transition implying another's. |
| 15 | Artifact / test evidence (mailbox `checks`, `required_checks`, `evidence_ref: sha256:...`, `candidate`) | Absent as evidence: no checks, refs, or hashes. Text only: `Checkpoint.summary?` set at completion (`model.ts:289`), `NodeFields.review?` reused as the reason string for ignore/refresh/dependency changes (`model.ts:4`, set at `model.ts:372,380,410`). | **adapter-needed** — adapter must keep evidence in the mailbox hash store externally and carry at most an unverified reference string in Taskbus. Taskbus `summary`/`review` text proves nothing (reported-checks gate, F8, stays E7). |
| 16 | Independent review (reviewer session + provider attestation; `evidence_binding.review {...}`; invariants 8-10) | Absent: no reviewer, provider, receipt, scope-digest or candidate binding. `node_refreshed {summary, outcome?: keep\|reopen}` (`model.ts:71,381-418`) lets the *same session* confirm its own prerequisite evidence — the opposite of scoped distinctness. | **impossible without competing ownership** — representing review inside Taskbus makes the producer its own reviewer (refresh keep/reopen). E8 distinctness must be PEW-joined via E3; Taskbus has no second-session concept to join. |
| 17 | Closure authorization (master decision gated by mailbox; `READY`/`CLOSED` require verified binding; CLOSED irreversible) | Absent: no closed/irreversible state. Every terminal-looking state is reversible in-session: done checkpoints reopen (`model.ts:293-300`), refresh can `reopen` a done checkpoint (`model.ts:405-408`), ignored nodes restore (`model.ts:364-372`), splits archive but preserve history. | **impossible without competing ownership** — closure is a mailbox/master gate (invariant 15). Any Taskbus "done" that gates or implies closure competes with it; Taskbus cannot express CLOSED-irreversible at all. |
| 18 | Exception / override records (mailbox FUTURE `override`; invariant 14; budget and closure excluded) | Absent: no override record (the only `override` hit is config merging, `config.ts:80-83`). Taskbus-native exceptions exist instead: `ignore` with reason, forced countdown (`forced_countdown_started/cancelled`, `model.ts:83-84,443-460`), `budget_extend` with confidence penalty (`model.ts:419-434`). | **impossible without competing ownership** — these native exceptions *are* competing override/budget authorities. An adapter must synthesize ADR-001 override records in the mailbox only, and must never let Taskbus `ignore`/`budget_extend`/forced countdown stand for one (invariants 7, 14). |

Reading of the table: Taskbus natively matches the *shape* of a task tree
(identity, parent-child, dependencies) but none of ADR-001's ownership semantics.
Every field that makes this stack trustworthy — run lineage, session/role joins,
worktree ownership, candidate binding, four-dimension budget, evidence hashes,
independent review, irreversible closure, auditable overrides — is either absent
or must be synthesised outside Taskbus, and the fields Taskbus *does* act on
(completion, timeout, ignore/refresh, splits, tool gating) are exactly the ones
where acting inside Taskbus creates a second writer.

## 3. Lifecycle mapping: Taskbus states vs ADR-001's five state spaces

ADR-001 section 4 separates five state spaces; no transition in one implies a
transition in another. Taskbus has one in-session state machine (checkpoint
`status` + derived certainty/dirty/completion). Mapping it onto the five spaces:

| ADR-001 space | Owner / states | Taskbus analogue | Hazard |
| --- | --- | --- | --- |
| 1. Workflow execution | PEW `RUN_STATES` (queued…completed/failed/stopped/interrupted/budget_exhausted) | None. No run states; `budget_started`/`countdowns_paused/resumed` (`model.ts:80-85`) are checkpoint timers. | A Taskbus tree "done" visually implies run completion. It must never be read as Space 1. |
| 2. Worker session | PEW `AGENT_STATES`; settled = completed/failed/cancelled | Only the host session's `agent_start`/`agent_end` pausing countdowns (`index.ts:170-175` handlers; pause/resume commits `index.ts:130-145`). No agent states, no settled semantics. | `agent_end` in Taskbus merely pauses timers; ADR-001 invariant 11 (exit before settle = failed) has no Taskbus counterpart. |
| 3. Task integration readiness | Mailbox `STATES` (ASSIGNED…READY/DEVELOPMENT/BLOCKED/FAILED/CLOSED) | `task_manage` complete/reopen/ignore/refresh/split (`index.ts:233-300`) mutate checkpoint status directly. | **Second writer.** `checkpoint_completed` (summary only, `model.ts:278-292`) requires no candidate, checks or review — if anything treats it as READY, the E7 terminal gate is bypassed. `ignore` silently removes work from `available()` while the mailbox task may still be WORKING. |
| 4. Review state | Mailbox `REVIEW_STATUSES` + binding verified/blocked/unverified | `node_refreshed` with `keep`/`reopen` outcome (`model.ts:381-418`): the producing session re-confirms its own evidence. | **Second writer.** Refresh-clearing dirty is a self-review act; it must never satisfy invariants 8-10. |
| 5. GitHub issue state | GitHub open/closed + labels (never written by PEW/mailbox) | Absent entirely. | No direct hazard, but also no representation: row 2/17 joins stay meaningless inside Taskbus. |

Exact operations that would make Taskbus a second writer if it were installed in
a session that also drives PEW/mailbox work — each commits a Taskbus journal
envelope (`TaskStore.commit`, persist-before-publish, `model.ts:597-607`;
`pi.appendEntry` `index.ts:77`):

1. `task_manage` create/add/rename/split/ignore/dependencies/refresh/complete/
   reopen (`index.ts:280-295`): creates work items and terminal states outside
   mailbox admission (E1) and the terminal gate (E7).
2. `budget_set` / `budget_extend` / forced countdown (`index.ts:286-287,386-391`;
   `model.ts:419-460`): a budget authority parallel to PEW (invariant 7, F15).
3. Timer expiry: `store.expire()` committing `checkpoints_expired` -> `timed_out`
   (`model.ts:590-595`), driven by an in-process `setTimeout` (`index.ts:118-130`).
   A checkpoint can time out and block work that a PEW-raised budget allows.
4. `budget_started` on first admitted `task_run` (`index.ts:329-333`) and
   countdown pause/resume commits on `agent_start`/`agent_end` (`index.ts:130-145`):
   Taskbus rewrites deadlines from session liveness alone.
5. The tool gateway itself: `prepareLoadout` hides every work tool except
   `task_manage`/`task_run` (`index.ts:310-314`) and the `tool_call` hook blocks
   unattributed work (`index.ts:185-189`; `attribution.ts:35-52`). Installed in a
   PEW worker (or the master) session, Taskbus — not PEW/pi-ext-roles — decides
   which tools may run, and model-only tools (including the PEW `workflow` tool
   surface) fail with "a dedicated adapter is required" (`index.ts:319-322`).
6. `work_recorded` accounting via the WAL sidecar (`recovery.ts:28-33`): effort
   and confidence mutate on every executed leaf call, in a store PEW journal
   replay knows nothing about.

Any one of (1)-(6) firing in a run session means two systems append "what
happened" to two journals with no reconciliation protocol. That is the competing
source of truth the issue asks about, and it is structural, not a wiring bug.

## 4. Duplicate-execution analysis (acceptance-critical)

### 4.1 The falsifiable story

> Given one leaf task `T-1` with a pending, dependency-clean checkpoint `CP-1`
> carrying a `budgetSeconds`, and two distinct `task_run` call ids `rootA`/`rootB`
> issued concurrently (parallel tool calls in one turn, or any second submission
> before the first root finishes), Taskbus admits **both**: `Attribution.begin`
> (`attribution.ts:28-32`) calls `validateTarget` (`model.ts:182-185`: bound,
> pending, not timed out, dependencies clean — no check of already-active roots
> for that task/checkpoint) and rejects only a duplicate **call id**
> (`this.roots.has(id)`, `attribution.ts:30`), so `rootA` and `rootB` on the same
> `(T-1, CP-1)` both register, both pass the per-call `gate` re-validation
> (`attribution.ts:45`), both `await ctx.executeTool(...)` (`index.ts:335`), and
> both record `work_recorded` effort — i.e. the same checkpoint's work executes
> twice, violating ADR-001 invariant 1 (one authoritative active execution per
> task) unless the *caller* happens to consult advisory `availableWork` first
> (`model.ts:815` adds "has active work" as a blocker, but the `task_run`
> execution path never calls it) or never issues concurrent calls.
> Falsification test (owed by ORCH-12 if this verdict is ever revisited):
> `begin("a", {T-1, CP-1}); begin("b", {T-1, CP-1})` — or two parallel
> `task_run` executions of a counting tool — must throw/block on the second call;
> current source predicts both succeed. Upstream's own test
> `test/attribution.test.ts:64` ("concurrent gateways isolate checkpoint
> bindings") proves concurrent roots on the same leaf `T-1` (different
> checkpoints) are intended and isolated, and no test asserts same-checkpoint
> mutual exclusion.

Corroborating mechanisms, all re-verified at `d40e9b2`:

- `begin()` is the only admission point on the execution path and contains no
  active-binding check (`attribution.ts:28-32`). `activeTasks()` (`attribution.ts:33`)
  merely lists roots; it is consumed by `availableWork` (advisory, `index.ts:247`)
  and by the mutation lock — never by `begin` or `gate` to refuse a second root.
- The mutation lock is real but answers a different question: `task_manage`
  mutations during active work are refused when they touch the active leaf, its
  ancestors, or its prerequisite evidence (`assertMutationSafe`, called at
  `index.ts:294` before `commit`; `assertUnlocked` `model.ts:575-583`). It stops
  *graph edits* under running work; it does not stop a second *execution* of the
  same work. `test/extension.test.ts:70` and `test/dependencies.test.ts:92,155`
  cover exactly this mutation refusal, not execution dedup.
- `task_manage` is registered `executionMode: "sequential"` (`index.ts:238`), so
  management calls serialise; `task_run` has no sequential mode and `execute`
  awaits the target tool (`index.ts:335`), so parallel tool calls produce
  genuinely overlapping roots (up-stream test `test/attribution.test.ts:64-75`
  ends both roots' calls interleaved).
- Cross-session is worse: two Pi sessions each hold their own Taskbus journal
  (branch-local restore, `index.ts:151`), so even a hypothetical in-session lock
  could not deduplicate work across the worker panes this stack actually runs.
  There is no shared store, lock file, or ownership record to arbitrate.

Conclusion: duplicate-execution prevention for PEW work cannot be delegated to
Taskbus. Invariant 1 must be enforced where ADR-001 puts it — mailbox/PEW
admission (E1/E2) — and no Taskbus adoption changes that.

### 4.2 Capability-by-capability

| Capability (issue list) | Present / absent / partial | Evidence @ `d40e9b2` |
| --- | --- | --- |
| Parent-child | **Present, in-session only.** | `BranchTask.childIds` / `LeafTask.parentId` (`model.ts:15-29`); `task_created` under a branch only (`model.ts:247`); `task_split` converts leaf->branch assigning each checkpoint to exactly one child (`model.ts:341-363`). No PEW `structuralPath`/`parentId` join, no cross-session tree. |
| Dependency tracking | **Present — strongest Taskbus mechanism.** | Typed edges `{id, kind: strict\|soft}` (`model.ts:3`); inherited ancestor edges and transitive blockers (`executionBlockers` `model.ts:780-802`); cycle rejection incl. containment edges (`validateGraph` `model.ts:712-725`); certainty invariants (`model.ts:700-710`); dirty propagation to fixed point + per-node `refresh` with keep/reopen (`model.ts:381-418,726-738`). Semantics are portable (local-adapt candidate), the store is not. |
| Tool-call association | **Present, in-process only.** | `task_run` gateway executes via `ctx.executeTool` (`index.ts:335`); nested calls inherit attribution via `parentToolCallId` (`attribution.ts:35-52`); `end()` counts 1 unit for executed leaves, 0 for wrappers with executed descendants (`attribution.ts:63-77`); independent subagents count only the delegation call (`index.ts:227`), and manual shell/Node-direct work is outside the tool-event chain (`docs/mechanisms.md`, Work attribution). PEW workers run in separate sessions, so this chain does not reach them. |
| Progress events | **Partial.** | `work_recorded` journal events (`model.ts:86`), `metrics()` progress/confidence/effort (`model.ts:528-565`), `task_manage history` (`index.ts:260-263`), countdown notices via `pi.sendMessage` (`index.ts:104-110,200-214`). No external subscription/streaming API; progress is whatever the host session's model reads back via tools. |
| Checkpoints | **Present, but means budgeted work units, not execution snapshots.** | `Checkpoint` (`model.ts:30-46`): pending/done/archived/timed_out with `budgetSeconds`, effort, summary. Split archives source, distributes effort/penalty (`model.ts:300-340`). It cannot snapshot or restore a PEW run's execution state. |
| Recovery / resume | **Present in-session; absent as run recovery.** | Journal replay with revision check + snapshot every 50 revisions (`TaskStore.restore` `model.ts:609-623`; `commit` `model.ts:597-607`); WAL sidecar for `work_recorded` with revision+callId dedupe, else throws demanding `/taskbus recover` on the original branch (`recovery.ts:34-56`); branch restore on `session_start`/`session_tree` (`index.ts:151-171`). No PEW journal replay, no candidate/worktree revalidation, no cross-session resume; a diverged sidecar hard-blocks until manual recovery (`recovery.ts:45`). |
| Ownership transfer | **Absent.** | No owner field or transfer operation in `src/`. The mutation lock (`model.ts:575-583,824-851`) is a temporary in-session guard tied to live roots; `session_shutdown` simply clears attribution and drops the store (`index.ts:175-183`). Nothing transfers, leases, or hands off ownership between sessions/agents. |
| Event synchronization | **Absent.** | Single-writer by construction: events are `Envelope {version, semantics, revision, timestamp, event, snapshot?}` (`model.ts:89-96`) appended to the one session journal (`index.ts:77`). No bus, webhook, file watch, subscription API or peer protocol in `src/` (only exported surface: `ENTRY_TYPE` constant `index.ts:14` and the default extension function `index.ts:67`). Concurrent writers/sessions are unhandled. |

## 5. Overhead evidence

- **No published Taskbus benchmark was found.** Grep for `bench*` over the repo
  (source, docs, `package.json` scripts) finds no benchmark files, harnesses or
  numbers at `d40e9b2`; `docs/verification.md` reports functional verification
  only. Event-sync overhead is therefore **unproven**, per the issue's benchmark
  requirement.
- Structural overhead visible in source (unmeasured): every transition
  `structuredClone`s the whole state (`model.ts:228`) and snapshots are deep
  clones every 50 revisions (`model.ts:601`); `assertMutationSafe` re-runs a
  full `transition` and stringifies evidence subtrees for each active leaf on
  mutations during work (`model.ts:824-851`); countdowns refresh the TUI every
  100 ms while active (`docs/mechanisms.md`, Deadlines). None of this is
  quantified upstream.
- Test evidence is presence, not passes, for this audit: 14 test files under
  `test/` (`model`, `dependencies`, `attribution`, `recovery`, `countdown`,
  `extension`, `sdk`, `tui`, `view`, `view-dependencies`, `pages`, `renderers`,
  `manage-renderers`, `config`), run upstream via `tsx --test`
  (`package.json` scripts). Upstream `docs/verification.md` *claims* "all 111
  tests" pass on Pi 1.5.2 / Node 24.14.1 — an upstream claim, not reproduced
  here (this ticket installed and ran nothing). No e2e/live-provider evidence
  is claimed upstream either (`docs/verification.md` Verification boundaries).

## 6. VERDICT

**(c) reject** — do not adopt Pi Taskbus as an interoperability layer, adapter
host, or dependency for representing PEW runs in this stack. Its dependency/
dirty/refresh *semantics* remain a local-adapt reference for the mailbox graph
(port the model, not the extension), but the extension itself must not be
installed in master or worker sessions.

Justification (from sections 2-5):

1. **No row is native and the store cannot reach the work.** Every ADR-001
   field that carries trust (run lineage, session/role, worktree ownership,
   candidate, 4-dim budget, evidence, review, closure, overrides) is absent or
   must be synthesised outside Taskbus, while the Taskbus store is confined to
   one Pi session's branch journal — PEW runs live across sessions/panes, so the
   representation cannot even be populated where the work happens (rows 5-9,
   section 4.2 ownership/event-sync: absent).
2. **Installed, it necessarily becomes a competing writer/scheduler.** The
   tool gateway hides and blocks work tools (`index.ts:310-314,185-189`), its
   completion/timeout/ignore/refresh/split transitions write terminal and
   budget state in parallel to PEW/mailbox (section 3 operations 1-6), and its
   native exceptions (`budget_extend`, forced countdown, ignore) compete with
   invariant 7 (PEW sole budget authority) and invariant 14 (mailbox overrides).
3. **Dedup — the acceptance-critical property — is advisory only.** `begin()`
   admits concurrent roots on the same task/checkpoint (section 4.1 falsifiable
   story); invariant 1 enforcement must stay at E1/E2 regardless, so Taskbus
   adds a second admission surface that can be wrong independently.

Losing options, with their evidence:

- **(a) Narrow adapter** (Taskbus consumes mailbox/PEW projections read-only, or
  mailbox consumes Taskbus): insufficient on the current upstream surface.
  There is no passive/read-only mode — gating and loadout-hiding are
  unconditional (`index.ts:185-189,310-314`) — no public event/subscription API
  (only the session-journal `ENTRY_TYPE`, `index.ts:14,77`), and no cross-session
  store, so an adapter would have to either (i) write projections *into* a
  session journal via `task_manage`, i.e. become the second writer of section 3,
  or (ii) re-implement the rendering locally, at which point it is no longer
  Taskbus interop. A safe adapter also cannot fix `begin()` dedup from outside.
- **(b) Mandatory dependency**: unjustified. It would invert ADR-001 ownership
  (PEW budget/journal and mailbox terminal gate demoted behind a session-local
  tree), import unproven overhead (section 5: no benchmarks; clone-per-transition
  and evidence-stringify costs unmeasured), and rest on test *presence* (14
  files) with upstream-claimed passes never reproduced here. Nothing in rows
  1-18 requires Taskbus-the-package that PEW+mailbox do not already own.

What would have to change upstream to revisit (any adoption reopens ORCH-06):

1. Hard admission in `begin()`: reject (or serialise) a second concurrent root
   bound to the same task/checkpoint, with a falsifying test at the
   `attribution.ts` level — the section 4.1 story must fail.
2. A multi-session store with an explicit ownership record and transfer
   operation, so PEW runs spanning panes can be represented and arbitrated
   (rows 7, 9b; ownership transfer currently absent).
3. A passive/projection mode: gate, loadout-hiding and budget countdowns
   disable-able, with a typed read API (or event subscription) for external
   projections — i.e. Taskbus able to *consume* a projection without writing
   authoritative transitions.
4. Typed, extensible metadata for the joins (run/template/session/role/
   worktree/candidate/model/thinking, evidence/review refs) stamped by the
   creating component, not free-text titles/summaries (rows 2,4,5,7,8,10,11,15).
5. Published overhead numbers (transition/journal cost at representative tree
   sizes) or a benchmark harness, replacing "unproven" in section 5.

Until then: no Taskbus dependency, no Taskbus adapter code in this repo, and no
Taskbus-side upstream issue is filed by this ticket (upstream ownership per the
issue applies only if an adapter is adopted; master decides filing).

## 7. Feed-forward to ORCH-05 / ORCH-08 / ORCH-11 / ORCH-12

- **ORCH-05 (#288, enforcement):** inherits the negative. E1/E2 dedup and the
  E2 run join must be implemented mailbox/PEW-side with no Taskbus substitute;
  section 4.1 is the ready-made negative test for invariant 1 (second active
  execution refused) and it must not be delegated to any in-session gateway.
  Taskbus `budget_extend`/forced-countdown/`ignore` semantics are explicitly
  *not* precedents for E6/E9: budget exceptions route only through PEW
  approval, overrides only through the mailbox record (rows 13a, 18).
- **ORCH-08 (#291, native-Pi view/TUI):** no Taskbus projection consumer. If a
  tree view is wanted, it renders PEW journal + mailbox projections directly
  (local-adapt of Taskbus's derived certainty/dirty/blocker presentation, e.g.
  `executionBlockers` `model.ts:780-802`, `availableWork` `model.ts:804-822`),
  with every field sourced from ADR-001 owners. A Taskbus-shaped widget that
  writes back through `task_manage`-like operations would reintroduce the
  section 3 second writer.
- **ORCH-11 (#294, upstream/local split):** Taskbus lands as "neither": not a
  dependency, not an upstream-contributable fix *for this stack's needs* until
  upstream items 1-3 of section 6 exist (hard dedup, multi-session ownership,
  passive mode are generic Taskbus gaps if ever pursued). Only the
  dependency-semantics model (strict/soft + certainty/dirty/refresh) is a
  local-adapt candidate into the mailbox graph, consistent with COMPARISON.md
  G5's "store is session-bound, semantics portable" — re-verified here at the
  same SHA.
- **ORCH-12 (verification):** if verdict (c) is ever revisited after upstream
  changes, the dedup falsification test in section 4.1 is owed first, plus a
  cross-session duplicate-execution test (two sessions, same task) and an
  overhead measurement (section 5). Under the current verdict, ORCH-12 owes
  instead the invariant-1 negative test at E1/E2 (ADR-001 section 9) proving
  the mailbox refuses a second live run — Taskbus contributes no test surface.

## 8. Unknowns (not verifiable from source/docs)

Count: **9**.

1. Live runtime behaviour of Taskbus under Pi 1.5.2 (gate/loadout interaction
   with the PEW `workflow` tool, refusals in real panes) — never exercised;
   source-only inference. Unproven.
2. Whether parallel `task_run` roots on the same checkpoint actually execute
   concurrently in the host runtime (depends on host parallel-tool scheduling,
   not in this repo) — the section 4.1 story is source-derived; the falsifying
   runtime test has not been run.
3. All upstream test results (`docs/verification.md` claims 111 passing) —
   presence of 14 test files verified; no suite executed here.
4. Taskbus overhead at any scale (clone-per-transition, snapshot cadence,
   evidence stringification, 100 ms TUI refresh) — no numbers published;
   unproven.
5. Granularity-confidence efficacy (does effort-count decay detect hidden
   work?) — mechanism read, benefit never measured; unproven.
6. Behaviour of Taskbus replay across `semantics` versions 1-7 on real legacy
   journals beyond the tests' synthetic fixtures — source-read only.
7. Whether a future upstream release adds a passive mode, public API, or
   multi-session store — no GitHub Releases exist to signal one; flagged as
   revisit conditions only.
8. Compatibility of Taskbus's required host APIs (`ctx.executeTool`,
   `prepareLoadout`, `pi.getAllTools()`) with the PEW/pi-ext-roles versions in
   this stack at runtime — peer ranges are `*` (`package.json` peerDependencies);
   runtime composition unproven for every pairing.
9. Licence file beyond the shipped `LICENSE` at `d40e9b2` — MIT verified in
   source; no other legal artefact (NOTICE, per-file headers) was assessed.

No files outside this report were modified, nothing was installed into the

harness, and no commit was made.

## Evidence review (independent)

Reviewer spot-checks (2026-12-11, `gh` + fresh `gh repo clone --depth 1` into
`/tmp/orch06-taskbus-check`):

1. **Identity block: PASS.** `gh repo view Moonhalf383/pi-taskbus` returns
   `Moonhalf383/pi-taskbus`, default branch `main`, `latestRelease: null`,
   license MIT; `gh api repos/Moonhalf383/pi-taskbus/releases` returns an
   empty list (length 0); `gh api .../commits/main` returns
   `d40e9b2a25d73dd143341a705faf77b1c34e09a7`, "Release v0.1.4 with budget
   extensions and pausable timers", 2026-12-01T03:16:45Z. The fresh clone's
   `git rev-parse HEAD` is the same SHA; `package.json:2-3` is
   `pi-taskbus@0.1.4`, `:11` is `"license": "MIT"`, `:45` is
   `"node": ">=22.19.0"`, and the shipped `LICENSE` head is MIT. `src/` line
   counts match the report (2,154 total; model 851, index 451, view 420,
   config 111, renderers 106, attribution 100, manage-renderers 60,
   recovery 55). Delta-zero vs the prior audit also spot-verifies: `origin/
   research/workflow-first-orchestration:research/workflow-first/
   audit-taskbus-herdsman-beacon.md:20` records the same SHA, package and MIT.
2. **Mapping completeness: PASS.** ADR-001 section 2
   (`docs/architecture/adr-001-execution-contract.md:44-64`) has 19 mission
   rows (header/separator excluded). The report's section 2 table has 21
   entries: the two combined ADR rows "Parent run + attempt / retry lineage"
   and "Worktree identity + ownership" are split into 6a/6b and 9a/9b, and
   every other row maps 1:1, so no ADR row is missing and none is invented.
   Three sampled cells check out at the cited lines: (a) row 12 - `Checkpoint.
   effort: number` at `model.ts:42` with `confidence` at `model.ts:136`
   (`decay ** effort * 0.6 ** (budgetPenaltySeconds / 900)`), i.e. call-count
   effort, not a thinking level; (b) row 13a - `budgetSeconds?` /
   `extraBudgetSeconds?` / `budgetDeadline?` at `model.ts:35-38`, validated
   1..max at `model.ts:8-13` with default cap 300 at `config.ts:20-23`, and
   `budget_started` committed from `index.ts:329-333` on first admitted
   `task_run`; (c) row 14 - `Checkpoint.status` closed union
   `"pending" | "done" | "archived" | "timed_out"` at `model.ts:34`, with
   transitions at `model.ts:278-292` (complete) and `:293-300` (reopen). Absence
   greps re-run over `src/`: `github`, `worktree`, `sessionId`, `candidate`,
   `parentRunId`, `attempt` all return 0 hits.
3. **Dedup paragraph: PASS (source-level; runtime caveat in check 5).**
   `Attribution.begin` (`attribution.ts:28-32`) calls `validateTarget` then
   rejects only `this.roots.has(id)` (duplicate call id); there is no check
   for an already-active root on the same task/checkpoint. `validateTarget`
   (`model.ts:182-185`) delegates to `validateWorkEligibility`
   (`model.ts:187-192`: pending + `executionBlockers` clean), none of which
   consults active roots. `gate` re-validates the same way (`attribution.ts:
   45`). `availableWork` does add a "has active work" blocker from the
   running set (`model.ts:815`), but the execution path never calls it:
   `task_run` execute calls `attribution.begin` at `index.ts:326` and awaits
   `ctx.executeTool` at `index.ts:335`; `availableWork` is consumed only
   advisorially at `index.ts:247`. `task_manage` is `executionMode:
   "sequential"` (`index.ts:238`); `task_run` (`index.ts:304-350`) has no
   sequential mode, so overlapping roots are not serialised by the
   registration. The mutation lock answers a different question, as the
   report states: `assertUnlocked` (`model.ts:575-583`) plus
   `assertMutationSafe` (`model.ts:824-851`), invoked before commit at
   `index.ts:294`, refuse graph mutations touching active work - they do not
   refuse a second execution. Upstream `test/attribution.test.ts:64-73`
   ("concurrent gateways isolate checkpoint bindings") exercises concurrent
   roots on `T-1` with *different* checkpoints (`CP-1`/`CP-2`) and asserts
   isolation, not same-checkpoint mutual exclusion. The concurrent-root claim
   is therefore confirmed precisely at source level.
4. **Verdict follows from evidence: PASS.** Reject (c) follows from checks
   2-3 plus the section 3 second-writer operations, each spot-verified
   (`index.ts:185-189` tool-call gate, `:310-314` loadout hiding, `:319-322`
   model-only adapter error, `model.ts:419-442` budget-extend/budget-started
   transitions). The losing adapter option is concrete: direction is stated
   both ways (Taskbus consuming PEW/mailbox projections read-only, or the
   mailbox consuming Taskbus), the fields an adapter would have to synthesise
   are enumerated per row (external `task <-> T-N` map, `runId <->
   page/root`, session/role/worktree/candidate/model/thinking joins, evidence
   refs), and ownership stays explicit throughout (PEW sole budget/run
   writer, mailbox sole terminal/override writer, Taskbus projection-only).
   The mandatory-dependency rejection follows from the same rows. Revisit
   conditions 1-4 are falsifiable as stated (1 quotes an exact failing test;
   2-4 name required mechanisms/fields whose absence is checkable in source).
   Caveat, not a contradiction: condition 2 does not name the ownership
   record's fields or lease semantics, and condition 5 (published overhead
   numbers) sets no threshold or tree sizes, so those two are existence tests
   rather than pass/fail performance gates.
5. **Unknowns honesty: PASS.** The method line states source-only with no
   installation, runtime exercise or test run, and section 5/8 keep that
   boundary: 14 test files present in the clone (verified by listing `test/`;
   names match), while "all 111 tests" on Pi 1.5.2 / Node 24.14.1 is quoted
   from upstream `docs/verification.md:5` as an upstream claim, explicitly
   not reproduced - test presence is never presented as a pass. No benchmark
   files/harness were found in the clone (`bench*` absent), supporting the
   "unproven overhead" claim. Section 8 enumerates 9 unknowns, all marked
   unproven/unmeasured where they assert runtime behaviour. Citations are
   canonical: the file's only URL is the canonical repo in the identity
   block; all other evidence is `file:line`, `gh` output, or the `origin/`
   ref - no search-result URLs are used as evidence.

Corrected facts (inline; the researcher's text above is left unchanged):

- Row 1 citation precision: `model.ts:49-63` defines `State` including the
  `nextTask` counter (`:60`); the actual `T-${state.nextTask++}` allocation on
  `task_created` is at `model.ts:253` (also `:352` on split). The claim is
  right; the line range only covers the counter declaration.
- Row 9b grep locations: `owner` hits are not confined to `view.ts:142-145`;
  they also occur as dependency-edge `ownerId` at `model.ts:771,803,818`.
  All are edge-owner identifiers, so the "no worktree ownership" verdict is
  unaffected.
- Section 4.1 wording scope: "both record `work_recorded` effort" is proven
  at source level (admission + execution path), not observed at runtime.
  The report's own unknown 2 discloses this, but section 4.1 should be read
  as a source-derived prediction pending the falsification test it specifies.

Final verdict: **AGREE with reject (c).** The identity, mapping, dedup and
honesty checks all pass on independent spot-checks; no sampled cell refuted
the report, and the three corrections above are citation-precision/scope
notes that do not change any row verdict. Taskbus's session-local store,
unconditional tool gateway, self-owned budget/completion transitions and
advisory-only dedup make it structurally unfit as the PEW representation
layer without competing ownership, and nothing in ADR-001 section 2 requires
the package over PEW+mailbox.

Reviewer's unknowns: live Taskbus/PEW composition in real Pi sessions was not
exercised (source review only, matching the report's boundary); the upstream
test suite was not executed by either author, so the 111-test claim remains
unverified here; only 3 of 21 mapping rows were re-read cell-by-cell plus the
absence greps and dedup chain, so an un-sampled cell-level error cannot be
excluded; future upstream releases could change any of this and were not
predicted.
