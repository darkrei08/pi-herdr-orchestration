# ORCH-02 comparative audit: taskbus-herdsman-beacon group (#285)

- Group: `taskbus-herdsman-beacon` (assigned subset only; other inventory groups are out of scope here)
- Method: source inspection only. Each repo was cloned with `git clone --depth 1` into `/tmp` and read at the
  recorded default-branch HEAD. README claims were not used as evidence; where a dimension is absent, the entry
  says "not found in source" instead of guessing.
- Baseline for classification ("here"): `darkrei08/pi-herdr-orchestration` in this worktree plus its control
  plane as recorded in `docs/pi-herdsman-boundary.md` (PiWorkflow `workflow` tool as the only delegation and
  execution scheduler, run-scoped mailbox under `<git-common-dir>/orchestrator/<run>/`, one isolated worktree
  and branch per ticket, Herdr panes as the session surface). Classification labels: `already implemented (here)`,
  `dependency-available` (usable as a package/dependency as-is), `public API` (documented/typed surface to call),
  `upstream-contributable` (fix/feature belongs upstream), `local-adapt` (take the mechanism, re-implement locally),
  `redundant` (already covered here), `incompatible` (conflicts with the boundary/scheduler model), `unproven`
  (source exists but evidence is insufficient).

## Audited revisions

| Repo | Default branch HEAD (full SHA, audited) | Package | License (source file) |
| --- | --- | --- | --- |
| `Moonhalf383/pi-taskbus` | `d40e9b2a25d73dd143341a705faf77b1c34e09a7` | `pi-taskbus@0.1.4` | MIT (`LICENSE`) |
| `boadij/pi-herdsman` | `b737c1a880b998ea90799395c263bc27f826a912` | `pi-herdsman@0.58.6` | Apache-2.0 (`LICENSE`) |
| `Asymptote-Labs/agent-beacon` | `96c65547ff54872c380733a89412c6ddba037085` | root `agent-beacon` (private); Pi plugin `@asymptote-labs/pi-beacon` (private, `plugins/pi-beacon/package.json`) | MIT (`LICENSE`) |

All three SHAs match the starred inventory (`research/workflow-first/starred-inventory.md`) exactly.

---

## 1. Pi Taskbus — `Moonhalf383/pi-taskbus` @ `d40e9b2`

Shape: one Pi extension, 8 source files in `src/` (2,154 lines total: `model.ts` 851, `index.ts` 451,
`view.ts` 420, `config.ts` 111, `renderers.ts` 106, `attribution.ts` 100, `manage-renderers.ts` 60,
`recovery.ts` 55). It organizes the *current* Pi session's work into a task tree gated by checkpoints; it does
not start agents.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | None of its own. Work tools must be called through the model-only `task_run` gateway (`src/index.ts`, `RunSchema {taskId, checkpointId, tool, args}`), which executes the target tool in-process via `ctx.executeTool`. Direct top-level work calls are blocked in the `tool_call` hook (`src/attribution.ts` `gate()`). |
| Agent session creation | Not found. No subprocess, pane, or session creation; it lives inside the host Pi session and persists into it. |
| Role resolution | Not found. No roles, agent definitions, or routing of any kind. |
| Workflow generation/execution | No workflow engine and no scheduler. The tree is created imperatively by the model/operator through `task_manage` actions; `availableWork()` (`src/model.ts`) only *answers* what is available/blocked. Execution remains model-driven turn by turn. |
| Task ownership | Single-session by construction: the store lives in one Pi session journal. There is no owner/agent field on tasks or checkpoints. Within the session, a leaf with active work is locked against mutations (`assertUnlocked`, `assertMutationSafe` in `src/model.ts`): any mutation touching the leaf, its ancestors, or its prerequisite evidence is rejected while a `task_run` root for it is active. |
| Parent-child relationships | `BranchTask.childIds` / `LeafTask.parentId` tree; `task_split` converts a leaf to a branch and moves each checkpoint to exactly one child. Checkpoints belong to exactly one leaf (`boundCheckpoint`). Children inherit the parent's page and ancestor dependencies also gate descendants. |
| Parallel / sequential execution | `task_manage` is registered `executionMode: "sequential"`. Concurrent in-process `task_run` roots are isolated per call-id ancestry (`Attribution` roots/calls maps), so parallel tool calls in one turn are supported — but there is no cross-task parallel scheduler; `available()` is advisory for whoever drives execution. |
| Dependency handling | Typed edges `{id, kind: "strict" \| "soft"}` on tasks and checkpoints, inherited from ancestors. Strict prerequisites must stay certain and cleanly done; soft must stay non-ignored and done. Cycle detection (`validateGraph`, including ancestor edges and child-completion edges), duplicate-edge rejection, and dirty propagation: any prerequisite change marks dependents dirty until per-node `refresh` (with explicit `keep`/`reopen` for done checkpoints). Splits retain old edges as repair blockers. |
| Nested delegation | Nested in-process tool calls inherit the root `task_run` attribution via the `parentToolCallId` chain; only executed leaf calls count 1 effort unit, ancestors with an executed descendant count 0 (`src/attribution.ts` `end()`). Independent subagents "count only the delegation call" (system-prompt text, `src/index.ts`) — the subagent's internal work is not attributed. Management/`task_run` calls nested under a work tool are blocked. |
| Background execution | Not found. The only timer is an in-process `setTimeout` (`timer.unref()`) that expires countdowns; countdowns pause while the agent is idle (`countdowns_paused`/`countdowns_resumed` shift all deadlines by the idle span). |
| Checkpoint / recovery | "Checkpoint" here is a budgeted unit of work (`pending`/`done`/`archived`/`timed_out`), not an execution snapshot. Recovery is journal-based: an append-only `Envelope {version:1, semantics:7, revision, timestamp, event, snapshot?}` written via `pi.appendEntry("pi-taskbus.event.v1", ...)` into the session branch, snapshot every 50 revisions, replayed and revision-checked in `TaskStore.restore`. A write-ahead sidecar (`WorkRecovery`, `<agentDir>/taskbus-recovery/<sha256(sessionFile\|sessionId)>.json`, mode `0600`) preserves `work_recorded` events when the session append fails; replay dedupes by revision+`callId`+`checkpointId`, otherwise throws and demands `/taskbus recover` on the original branch. Persist-before-publish: a persistence error aborts the transition. |
| Cancellation / timeout semantics | Per-checkpoint wall-clock budget, `budgetSeconds` (config `maxBudgetSeconds`, default 300). The first admitted `task_run` starts the budget (`budget_started`); expiry moves the checkpoint to `timed_out` and blocks further work until `budget_extend` (adds seconds, multiplies confidence by `0.6^(t/900)`) or a user forced countdown (`t` / `Alt+t`). Timeout does **not** abort a running tool: admission is checked at the gate, and "late results still count towards effort" (`work_recorded` handling). Cancellation of the underlying call is only the host `AbortSignal` passed through `executeTool`. |
| Event contracts | Internal event union of 21 types (`initialized`, `task_created`, `checkpoint_completed`, `work_recorded`, `checkpoints_expired`, …) in `src/model.ts`, journaled as envelopes above. No external/public event bus, webhook, or subscription API found; notices are strings returned inline to the model. |
| Model / effort selection | Model selection: not found. "Effort" is not model effort: it is a count of executed leaf tool calls. Granularity confidence = `decay^effort * 0.6^(budgetPenaltySeconds/900)` (default `decay 0.95`), with configurable reminder thresholds that inject "split this checkpoint" prompts into the conversation. |
| Token / cost accounting | Not found. `task_run` explicitly returns `usage: undefined` with the comment that Pi aggregates nested usage onto `task_run`; Taskbus keeps no token or cost totals of its own. |
| Worktree isolation | Not found. No git/worktree code. |
| Context propagation | A `<taskbus>` section is injected into the system prompt on every `before_agent_start`, including current `metrics()` JSON; pages/ancestor dependencies are inherited structurally. No cross-session propagation mechanism found. |
| UI rendering | Pi TUI: widget above the editor (`setWidget("taskbus")`), full-tree overlay via `/taskbus` (`jk`/`hl` navigation, `t` timer), shortcuts `alt+t/j/k/h/l`, custom call/result renderers for both tools. Requires TUI mode for the tree; `/taskbus json\|history` works headless. |
| Extension compatibility | Pi extension (`pi.extensions: ["./src/index.ts"]`), peers `@earendil-works/pi-coding-agent: *`, `@earendil-works/pi-tui: *`, `typebox: *`; node `>=22.19.0`. It depends on newer host APIs: tool loadouts (`prepareLoadout` hides all work tools behind `task_run`), `ctx.executeTool`, `pi.getAllTools()`. Model-only tools are explicitly unsupported without "a dedicated adapter" (thrown error in `execute`). |
| Test coverage | 14 test files under `test/` (`model`, `dependencies`, `view-dependencies`, `recovery`, `attribution`, `countdown`, `extension`, `sdk`, `tui`, `pages`, `renderers`, `manage-renderers`, `view`, `config`), run with `tsx --test`. E2E: none found (no `e2e` paths, no browser/live-Pi harness). |
| Performance overhead evidence | No benchmarks found. Source-level overhead is visible: every transition `structuredClone`s the whole state (`transition()` in `src/model.ts`), and `assertMutationSafe` stringifies evidence subtrees for comparison on mutations during active work. Unmeasured. |
| Failure handling | Clone-first transitions: validation failures leave committed state intact. Persistence failure aborts the transition and flips the extension into a `failure` state that blocks all tools (`ready()` throws) until `/taskbus recover`. Timer/persistence errors notify via `ctx.ui.notify`. |
| License compatibility | MIT. Compatible with this repo's MIT license with no constraints. |

### Taskbus focus points

- **Task-tree model**: roots → pages (`P-N`) → branch/leaf tasks (`T-N`) → checkpoints (`CP-N`), never deleted (ignore/archive/split instead). Completion/certainty/dirty state is *derived* (`nodeState`), not stored.
- **Parent-child**: only via `task_split` (leaf → branch with checkpoint groups) or `task_created` under an existing branch; a leaf cannot directly gain children.
- **Dependencies**: as above — strict/soft edges with certainty invariants, cycle rejection, and forced refresh-after-change. This is the most formally specified dependency semantics in this group.
- **Tool-call association**: the `Attribution` class. `task_run` begins a root binding `{taskId, checkpointId}`; nested calls join via `parentToolCallId`; `tool_result`/`tool_execution_end` prove execution and produce `work_recorded {callId, tool, units, isError, durationMs}`. Duplicate root call ids throw; every nested call re-validates the target (eligibility, deps, timeout) at the gate.
- **Progress/checkpoint/recovery events**: progress is the `work_recorded` effort counter plus derived `metrics()` (completed/total, weighted confidence, used/total ms, unknown-time count). Recovery events are journal envelopes + the WAL sidecar described above.
- **Ownership**: session-local; the mutation lock on active leaves/subtrees is the only ownership-like mechanism. There is no cross-session or cross-agent ownership record.
- **Duplicate-execution prevention**: duplicate `task_run` call ids are rejected, `available()` flags a leaf with active work as unavailable, and gate re-validation blocks a second call whose prerequisites/timeout changed. Note the limit found in source: `begin()` does not itself reject a second concurrent root bound to the *same* leaf — prevention there relies on the advisory `available()` answer plus mutation locking, not a hard admission lock.
- **Event sync**: single-writer by construction (one session journal). `session_start`/`session_tree` rebuild state from the branch's custom entries; concurrent writers/sessions are not handled and not found.

### Classification (Taskbus capabilities vs. here)

| Capability | Class | Rationale |
| --- | --- | --- |
| Task tree with typed strict/soft dependencies, certainty/dirty propagation, refresh | `local-adapt` | Semantics are well-specified and test-covered, but the store is session-journal-bound; adopting them here means porting the model into the run mailbox/PiWorkflow graph, not installing the extension alongside (boundary: PiWorkflow is the only scheduler). |
| Tool-call → checkpoint attribution gate (all work through one gateway, nested-call inheritance) | `local-adapt` / `unproven` | Mechanism is sound in-process, but here work runs in separate Pi sessions/panes; in-process nested attribution does not transfer. Would need a cross-session protocol. |
| Budget countdowns, timeout states, budget extension with confidence penalty | `local-adapt` | The state machine (`pending→timed_out→extended`, pause-on-idle) is portable; the confidence-decay interpretation is Taskbus-specific opinion. |
| Journal replay + WAL sidecar for work accounting | `redundant` (here) / `local-adapt` (pattern) | Here durability already lives in the run mailbox and Pi session files; the persist-before-publish + sidecar-dedupe pattern is worth copying if accounting is added. |
| TUI tree widget/overlay | `redundant` | Here supervision UI is Herdr panes + mailbox status; a second in-session tree would compete with the boundary rule. |
| Granularity-confidence thresholds/reminders | `unproven` | No evaluation evidence that effort-count decay detects hidden work; would need measurement before adoption. |

---

## 2. Herdsman — `boadij/pi-herdsman` @ `b737c1a`

Shape: a large Pi extension (19k+ lines of non-test TypeScript under `extension/`, largest files
`lead-runtime.ts`, `agent-controller.ts`, `supervision.ts`, `herdr.ts`, `mailbox.ts`) that turns one Pi
session into a supervision hierarchy (Chief → Manager → Lead → managed Agents) running real Pi processes in
Herdr panes, coordinated through durable file mailboxes. This is also the repo already governed by
`docs/pi-herdsman-boundary.md` in this worktree (see §4).

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Tool-based, asynchronous. A root/Lead calls `delegate_agent` (or `delegate_work` at Lead level); the controller creates a bounded assignment, writes a mailbox bootstrap, launches the child, and returns immediately. Results arrive later via mailbox/inbox and can be consumed with `await_owner` / result refs (`read_evidence`). `resume_agent`/`resume_work` continue historical sessions. |
| Agent session creation | Real subprocesses in Herdr: the controller creates/reuses workspace, tab, and pane (`spawnPlacement` config, default `"subtree"`), then starts `pi` in the pane (`extension/herdr.ts` startup paths), under a startup deadline, and verifies the child's identity, model, and thinking level during a managed-runtime handshake before accepting it as live. |
| Role resolution | Agent *definitions* (markdown frontmatter: `model`, `thinking`, tools, skills; `extension/agent-definitions.ts`) resolved per delegation — assignment override > definition > inherited. Coordinator roles (Chief/Manager/Lead) are resolved from supervision records and leases; a definition binding is verified (`verifyAssignedLeadDefinition`) so a Lead cannot silently run a different definition than assigned. |
| Workflow generation/execution | No workflow graph/DAG engine found. Sequencing is emergent: an LLM owner delegates, steers, and awaits; there are no typed task-dependency edges between assignments (see below). |
| Task ownership | Assignment authority is durable and checked: `ProjectAssignment` records (Manager→Lead per project; `extension/supervision.ts` read/write/list/find/retire), per-assignment mailbox state with `ownerSessionId`, proper-lockfile assignment/delegation locks (30 s lock-wait deadline in `agent-controller.ts`), and launch-time re-verification against the durable ownership chain. `PI_HERDSMAN_DEPTH` is explicitly only a startup hint that must agree with the records (`agent-controller.ts` depth verification); records win. |
| Parent-child relationships | Strict tree: root controller → Lead(s) → Agent → sub-Agent. Children know their owner (`await_owner`, `notify_owner` tools in managed agents); owners message only *direct* children/agents (`reply_agent` answers the exact pending `await_owner` question). `stop_agent` cascades to all owned descendants. Peer Leads can also message each other (`message_peer`, `list_peers`) outside the tree. |
| Parallel / sequential execution | Parallel by default: many panes/agents concurrently, placement configurable. Sequentiality is whatever the owning LLM enforces by awaiting; no scheduler serializes independent assignments. Duplicate/overlapping work is prevented only by uniqueness of assignment/evidence ids and locks, not by a graph. |
| Dependency handling | Not found as typed edges. Prerequisites travel in the brief/files ("file handoff" guidance) and via owner awaits. This is the sharpest contrast with Taskbus and with PiWorkflow here. |
| Nested delegation | Yes, bounded: `maxAgentDepth` config (default **2** = a root-started Agent may delegate to leaf Agents only; `extension/config.ts`). Depth is recomputed from durable records at delegation time; depth mismatch or unverifiable depth blocks delegation with typed diagnostics (`agent_depth_*`). |
| Background execution | Core feature: agents run unattended in panes; supervision watches presence/leases, an inbox scheduler drains coordination messages, result/ask delivery retries with cancellation of pending retries on stop. |
| Checkpoint / recovery | Durable mailbox v5 per run (`runtime/mailboxes-v5/`, UUID `runId`, validated in `extension/mailbox.ts`), managed-session state files, `recoverRuntimes`/`reconcilePendingStarts` on controller startup, `resume_agent`/`resume_work`/`resume_manager` from saved Pi sessions, context-retirement gating of continuations. Malformed mailbox records are quarantined/cleaned (dedicated tests). |
| Cancellation / timeout semantics | `stop_agent`: stops the agent and its descendant cascade, abandoning unfinished assignments; saved history may later be explicitly continued; it "does not complete or automatically restart the work." `interrupt_agent`: requests cancellation + replacement direction, delivered cooperatively at a steering boundary; acknowledgement explicitly "is not proof of settlement or continuation." `steer_agent`: queued cooperative correction, never preempts the current operation. Timeouts exist for startup deadlines, lock waits, and delivery acknowledgements (5 s ack timeout "does not prove non-delivery"). A per-assignment wall-clock budget/timeout field: not found in source. |
| Event contracts | Typed mailbox protocol v5 records (`runId`, `ownerSessionId`, `workspaceId`, `agentLabel`, `paneId`, request/ask/result kinds with byte limits, e.g. result ≤ 4 MiB, coordination messages ≤ 8 KiB in `supervision.ts`); Chief/Manager/Lead coordination messages with digests and delivery receipts; Herdr event surface (`worktree.created/opened/removed`, agent presence with presentation tokens) consumed in `herdr.ts`. |
| Model / effort selection | Per-definition and per-delegation: `--model`/`--thinking` launch args resolved from definition frontmatter or gated overrides (`allowAgentModelOverrides`, `allowedAgentModels` allow-list; `extension/agent-model-overrides.ts` resolves against the child catalog, exact-token and fuzzy rules, strict/clamp thinking modes). Child startup model/thinking mismatch fails verification. "Effort" beyond thinking levels: not found. |
| Token / cost accounting | Yes, observational: `collectSessionUsage` (`agent-controller.ts`) parses Pi session entries (`usage`, compaction/branch-summary usage, tool-result usage) into per-model breakdowns of input/output/cache tokens and `cost.total`, rolled up per Lead/Agent. Accounting only — no budget enforcement found. |
| Worktree isolation | Yes: git worktree support via `herdr worktree list` group topology (`worktreeGroupScope*` in `herdr.ts`), `git-worktree.ts`, Lead tools `remove_worktree` (pending-approval gated unless the repo is preauthorized) and `integrate_branch` (Manager merge setting: boolean or `"divergent"`). |
| Context propagation | Brief + bootstrap payload through the mailbox (size-limited), file-handoff guidance, inherited model/thinking/depth, transcript reading (`read_agent_transcript`), and coordination messages injected into the owner's inbox. Cross-machine peer federation exists (`peer-transport.ts`, `bin/peer-bridge`). |
| UI rendering | Pi tool call/result renderers for all coordination tools, a status widget (`statusWidgetMaxRows` config, `presentation.ts`), `/manager`-family commands, and Herdr pane presentation tokens (labels/state parsed from `herdr agent list`). |
| Extension compatibility | Pi package (`pi.extensions: ["./dist/index.js"]`, built artifact), peers `pi-ai`/`pi-coding-agent`/`pi-tui: *`, node `>=22.19.0`, one runtime dependency (`proper-lockfile`). Hard external pins in `package.json`: Herdr `0.9.5` with per-platform SHA-256. Much of the surface only activates in the right role (root vs managed agent vs Lead/Manager/Chief). |
| Test coverage | 64 test files: 49 under `extension/` (incl. `lead/`, very large unit suites — `commands.test.ts` ≈ 23.5k lines, `controller-lifecycle.test.ts` ≈ 16.4k) plus 13 under `scripts/` and 2 peer/container tests. E2E-style smoke runners exist (`chief-manager-smoke`, `role-switching-smoke`, `active-stop-smoke`, `container-smoke`, `smoke-runner.test.ts`) but they exercise a live Herdr/Pi runtime; no browser-style E2E harness found. |
| Performance overhead evidence | No benchmarks found in source. Overhead is structural (FS-watched mailboxes, presence/lease polling, a `pi` subprocess + pane per agent); unmeasured in-repo. |
| Failure handling | Extensive: typed action diagnostics, startup diagnostics, lock handoff protocol, result/ask retry loops with explicit cancellation, malformed-record quarantine, lease publication errors as `AggregateError`, "partial or blocked results are evidence execution may remain" semantics in hierarchy stopping. |
| License compatibility | Apache-2.0. Compatible with this MIT repo (permissive; keep attribution/NOTICE obligations if code is copied). |

### Herdsman focus points

- **Async delegation to Herdr panes**: `delegate_agent` → mailbox bootstrap → Herdr workspace/tab/pane → `pi` subprocess → handshake verification → background execution → result delivery by mailbox/inbox → `read_evidence`/`await_owner`. The studied boundary in §4 exists precisely because this stack and the PiWorkflow stack both drive Herdr panes.
- **Lead/worker hierarchy**: Chief (lease-held, cross-project) → Manager (holds `ProjectAssignment`s) → Lead (one project, owns Agents) → managed Agents → sub-Agents to `maxAgentDepth` (default 2). Peer Leads and remote federation sit beside the tree.
- **Background supervision**: presence records, generation-checked peer records, Chief/Manager leases, inbox drain limits (32-message scan cap), delivery receipts, and startup reconciliation.
- **Messaging/steering**: `message_staff`/`inspect_staff` (Manager→Lead), `steer_agent` (cooperative, queued), `interrupt_agent` (cancel + replace, ack ≠ settled), `reply_agent` (exact pending question), `notify_owner`/`await_owner` (child→owner), `message_peer` (Lead↔Lead, incl. remote).
- **Cancellation**: `stop_agent` (cascade, abandoning), `stop_lead`, `stop_hierarchy` (verified children before owners; `all` scope only *requests* graceful Pi shutdown — "only the external runtime can confirm Chief has exited"). No assignment deadlines/budgets found.

### Classification (Herdsman capabilities vs. here)

| Capability | Class | Rationale |
| --- | --- | --- |
| Whole fleet stack (Chief/Manager/Lead/Agents in Herdr panes) | `incompatible` (as co-scheduler here) | Directly governed by `docs/pi-herdsman-boundary.md`: one task, one execution owner; this stack must not register as master/worker, write the run mailbox, or start agents in run worktrees while a run is active. |
| Same stack as outer interactive layer / separate-repo work | `dependency-available` (already the recorded verdict: *adapt*, package adoption not required) | Allowed by the boundary when panes/files/run ids stay separate. |
| Durable ownership chain + depth re-verification at launch | `local-adapt` | Strong, portable pattern: env hints distrusted, records authoritative, typed refusal diagnostics. Worth mirroring in dispatch preflight. |
| Mailbox v5 protocol (typed records, size limits, UUID run ids, quarantine) | `local-adapt` | Concepts map onto this repo's mailbox needs; wire format itself is `redundant`/separate by design (run-id isolation). |
| Cooperative steer/interrupt semantics (ack ≠ settlement) | `local-adapt` | The explicit non-guarantees are a good contract template for any steering added here. |
| Session usage collection (tokens + cost per model/descendant) | `public API`-adjacent / `local-adapt` | Algorithm is readable in `agent-controller.ts` (`collectSessionUsage`); here it would be re-implemented over Pi session files, since no Herdsman runtime is present in run sessions. |
| Manager merge / worktree lifecycle (`integrate_branch`, `remove_worktree` approval gate) | `redundant` | Here, merge/cleanup are master-session, explicit-authorization actions (`AGENTS.md`); a second integration actor is exactly what the boundary forbids. |
| Peer federation / remote Leads | `incompatible` here, `unproven` generally | Cross-fleet messaging surface multiplies ownership ambiguity; no evidence in this audit that it composes with a single-scheduler control plane. |

---

## 3. Agent Beacon — `Asymptote-Labs/agent-beacon` @ `96c6554`

Shape: a cross-harness telemetry/observability system (Go CLI + collector + gateway + dashboard, ~3,300 files).
For Pi it ships exactly one relevant artifact: a single-file Pi extension
(`plugins/pi-beacon/src/beacon.ts`, kept byte-identical with the embedded copy the installer writes, enforced
by the plugin's `check` script). The Go side (`cli/beacon/internal/pisession`, `pkg/asymptoteobserve`)
normalizes events into a versioned schema. Beacon observes; it does not delegate, schedule, or gate work.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found. The Pi extension is explicitly observer-only: every handler returns `undefined` so it never blocks a tool call, transforms input, or replaces a message (comment in `createBeaconExtension`). |
| Agent session creation | Not found. It reads the existing Pi session (`sessionManager.getSessionId()`/`getCwd()` per event, so `/new`, resume, and fork are picked up without reloading). |
| Role resolution | Not found for Pi. `harness.name/profile` record *which* harness produced an event; there is no agent-role system. |
| Workflow generation/execution | Not found. No task/workflow model at all on the Pi path. |
| Task ownership | Not found. Events carry `session.id`, `cwd`, endpoint user/host attribution only. |
| Parent-child relationships | Schema-level only: `TraceInfo {id, span_id, parent_span_id}` and `session.handoff` links (a session continued from another harness's session, with source session id/harness) in `pkg/asymptoteobserve` / `pisession/mapper.go`. The Pi live plugin does not populate parent spans; subagent parentage for Pi: not found in source. |
| Parallel / sequential execution | Not applicable / not found. Beacon records whatever the harness emits; ordering uses `timestamp` + per-writer `sequence` (hook adapter is a fresh process per hook, so sequence is per-writer only — documented in `event.go`). |
| Dependency handling | Not found. |
| Nested delegation | Not found on the Pi path (no parent-span population from `plugins/pi-beacon`). |
| Background execution | The collector (`beacon` endpoint) runs as a long-lived local process in the full product, but from the Pi extension's side each event is a fire-and-forget spawn (below). No background *agent* execution. |
| Checkpoint / recovery | Session-file collection is resumable: `pisession` collector keeps a cursor/store over Pi's session JSONL files and emits only changed sessions/lines (`collect.go`). No checkpoint semantics for agent work; nothing to resume/control. |
| Cancellation / timeout semantics | For its own sends: 2,000 ms spawn timeout, then the child is killed and the event dropped (`sendTimeoutMs` in `beacon.ts`). No agent cancellation/timeout semantics: not found. |
| Event contracts | Rich and versioned. Live Pi path: the extension subscribes to exactly 7 events — `session_start`, `session_shutdown`, `input`, `tool_call`, `tool_result`, `user_bash`, `message_end` — lifts `{sessionId, cwd, model: "provider/id", piMode}` onto each, `safeClone`s the payload (depth ≤ 8, cycle/bigint/Error/Date handling), and spawns the `beacon-hooks` binary per event with the JSON on stdin. Go side normalizes into `Event` schema `beacon/endpoint-agent 1.0` (`vendor`, `product`, `event.id/kind/action/category/fidelity`, `session`, `trace`, `prompt`, `turn`, `tool`, `file`, `command`, `mcp`, `approval`, `policy`, `gen_ai.usage`, …) with stable derived event ids, plus `TraceBundleV1` assembly (`pkg/asymptoteobserve/trace.go`, `tracebuild.go`). Deliberately absent for Pi: approval events (Pi exposes no operator-approval decision, so Beacon records none rather than synthesizing one). |
| Model / effort selection | Captures only: `model` as `"provider/id"` string per event. No selection, routing, or effort control from the Pi plugin. |
| Token / cost accounting | Schema and file-path capture: `GenAIUsageInfo {input_tokens, output_tokens, reasoning, cache_creation, cache_read, cost_usd}` mirroring OTel GenAI semconv; `cost_usd` is carried only when the runtime reported it ("never derived from local pricing tables"). The offline `pisession` mapper extracts `message.usage` (incl. cost breakdown) from Pi session transcripts. The live Pi plugin forwards raw `message_end` payloads and does no accounting itself. |
| Worktree isolation | Not found as isolation. Events carry `session.working_directory` (cwd) and the trace schema has repository/branch fields from other collectors; Beacon never creates or scopes worktrees. |
| Context propagation | Captures context, does not propagate it: events record prompts, system-context/skill listings (other harnesses), tool calls/results, and file diffs (truncated/redacted per retention policy: metadata/redacted/full). For Pi, propagation to a supervisor would be via the normalized event log/trace bundle, not via the plugin pushing to one. |
| UI rendering | Separate Go dashboard with versioned "lenses" (`spec/lenses/`), not a Pi TUI widget. The Pi plugin renders nothing. |
| Extension compatibility | Deliberately maximal for Pi: a single dependency-free file with structural (non-imported) Pi types and a lazy `node:child_process` import, because it is installed into `~/.pi/agent/extensions` with no `node_modules` beside it and loaded via jiti. The installer substitutes `__BEACON_ARGV__` / `__BEACON_MANAGED_MARKER__` argv/marker placeholders and refuses environments where the file cannot reach the hook binary (`reachableStatus`). Peer dep: `@earendil-works/pi-coding-agent: *`. |
| Test coverage | Largest in this group: 1,021 Go test files, 47 TS test files, 30 `*.spec.ts` (incl. 20 dashboard lens E2E specs under `cli/beacon/internal/endpoint/dashboard/testdata/lens-e2e/tests/`, browser-extension E2E, `netproxy/e2e/`). The Pi plugin itself has one test file (`beacon.test.ts`) asserting the subscription list and forwarding via a `Symbol.for("beacon.pi.testSender")` seam. |
| Performance overhead evidence | Two kinds, both in source: (1) stated worst case — Pi awaits extension handlers, so each event can add up to the 2 s send timeout to a tool call, and each send is a fresh process spawn; (2) measured areas elsewhere — Go benchmarks + a deterministic perf ratchet (`perf_bench_test.go`, `perf_ratchet_test.go`) covering redaction/dedupe hot paths. No end-to-end Pi overhead measurement found. |
| Failure handling | Fail-open by design: every failure path in `sendToBeacon` logs (only with `BEACON_PI_DEBUG=1`) and swallows; stdin EPIPE is explicitly handled; serialization failures drop the event, never the turn. Privacy/redaction and dedupe run in the Go pipeline before storage. |
| License compatibility | MIT (root and plugin). Compatible with this repo. |

### Beacon focus points

- **Trace/session capture model**: two collection paths converge on one schema — (a) live: Pi extension → spawn `beacon-hooks` per event → normalized `Event`; (b) offline: `pisession` collector tail-reads Pi session JSONL files → `MapSession` → same `Event`s, then `TraceBuilder` assembles `TraceBundleV1` (session, model, events, spans, tools, files, usage, approvals, errors). Stable event IDs are derived from call identity, so live + file paths dedupe.
- **Hooks used (Pi)**: only the 7 extension events listed above. No `tool_execution_end`, no approval hook (none exists for operator decisions), no provider-request/streaming events (deliberately excluded to stay out of the token-streaming path).
- **Events it can feed a supervisor**: the normalized JSONL event stream / trace bundles (session start/handoff, prompts/turns, tool calls+results, commands, file diffs, MCP calls, GenAI usage incl. tokens+cache+reported cost, errors, policy decisions from other harnesses). A supervisor would consume the collector's output files/API, not the Pi plugin — the plugin's only egress is the local `beacon-hooks` binary over stdin.

### Classification (Beacon capabilities vs. here)

| Capability | Class | Rationale |
| --- | --- | --- |
| Normalized cross-harness event schema (`Event` 1.0, `TraceBundleV1`, stable IDs, handoff links) | `public API` (Go `pkg/asymptoteobserve`) / `local-adapt` (schema) | The Go package is importable, but here the cheaper take is the schema design: session/cwd/model lifted per event, per-writer sequence + timestamp ordering, dedupe by derived call id. |
| Pi live extension (7 events, spawn-per-event, 2 s cap, fail-open) | `dependency-available` with caveats | Installable as-is, but per-event process spawn on the awaited handler path is a latency risk on a supervision-critical loop; the offline session-file collector path avoids it. |
| Offline Pi session mapper (usage/cost extraction from transcripts) | `local-adapt` | Directly reusable idea here: derive token/cost and tool evidence from Pi session JSONL instead of adding live hooks to run sessions. |
| Dashboard/lenses, gateway, threat rules | `redundant` for ORCH-02 scope | Valuable product surface, but outside the delegation/scheduler comparison; here supervision is Herdr + mailbox. |
| Approval/policy telemetry for Pi | `unproven` (by Beacon's own statement) | Beacon records no Pi approvals because Pi exposes no operator decision event; any supervisor design must not assume them. |
| Privacy redaction/retention pipeline | `local-adapt` | Relevant if transcripts are ever shipped off-host; on-host supervision here does not need it today. |

---

## 4. Cross-check: `docs/pi-herdsman-boundary.md` vs. Herdsman source @ `b737c1a`

The boundary doc (issue #192, verdict *adapt*) was verified claim by claim against the audited source.

### Confirmed by source

1. **ProjectAssignment is the ownership authority, labels are not.** `extension/supervision.ts` implements
   `read/write/list/find/retireProjectAssignment` with an authority lock, wired through `extension/index.ts`
   and `extension/lead-runtime.ts`; verified definition binding and generation-checked presence records mean a
   pane/agent label alone indeed proves nothing. Matches the doc's definition of a Herdsman-managed Lead.
2. **Mailbox store location and UUID run ids.** `extension/mailbox.ts` sets the root to
   `join(herdsmanDataRoot(), "runtime", "mailboxes-v5")`, `herdsmanDataRoot()` is
   `join(nodeOnlyAgentDir(), "pi-herdsman")` (`extension/storage.ts`), and record validation rejects
   non-UUID `runId`s (`Invalid mailbox UUID`). Matches `~/.pi/agent/pi-herdsman/runtime/mailboxes-v5/<hash>/`
   in substance (the `<hash>` segment is the per-run directory under that root).
3. **The forbidden control tools exist with exactly those names.** `stop_lead` and `integrate_branch` and
   `remove_worktree` (`extension/index.ts`), `stop_hierarchy` (`extension/index.ts`), `resume_work`
   (`extension/index.ts`), `steer_agent` and `interrupt_agent` (`extension/agent-controller.ts`). The doc's
   forbidden list is grounded in real tool surface.
4. **No shared store with this repo.** No `ORCH_RUN`/`ORCH_AGENT`/`orchestrator/` references exist in
   Herdsman non-test source (grep empty at this SHA); its mailbox validation, locks, and leases are entirely
   its own. Run-id isolation as documented is real: the two stores cannot collide by construction, only by
   an operator deliberately pointing both at the same id string.

### Contradicted or needs clarification

1. **`task mailbox collision` is this repo's error, not Herdsman's.** The boundary doc writes: sharing a run
   id would "throw `task mailbox collision` when task ids coincide. The mailbox raises `task mailbox
   collision: <task> maps to a record for <previous task>`…". At the audited SHA that string does **not**
   exist anywhere in Herdsman source (grep empty). It exists in *this* repo:
   `skills/pi-herdr-orchestrator/scripts/mailbox.mjs` raises exactly
   `` `task mailbox collision: ${task} maps to a record for ${prev.task}` `` (covered by
   `mailbox.test.mjs`). Herdsman's own collision handling is different: a reservation/label mechanism
   (`agent-controller.ts` comment: a label "is knowable until a mailbox collision changes it"). So the doc
   sentence is correct about *our* mailbox behavior but misleadingly placed in a list of consequences of
   sharing an id with Herdsman — sharing an id breaks *our* mailbox invariant; Herdsman itself would simply
   run its own fleet under a coincidentally equal UUID. The doc should say so explicitly.
2. **`remove_worktree` is approval-gated upstream, absolute here.** Herdsman allows worktree removal for
   explicitly requested actions, with a pending-approval flow unless the repo is in
   `worktreeRemovalPreapprovedRepos` (`extension/index.ts` guidance + `config.ts`), and warns never to infer
   removal from completion/inactivity. The boundary's "must not remove worktrees" is stricter — a valid
   policy choice for this repo, but it is *not* Herdsman-enforced; an operator running the outer layer could
   still approve a removal. The doc's "documented operator rule, not a hard technical interlock" caveat
   covers this, but the removal case is the clearest example where source behavior and boundary policy diverge.

### Extended by source (boundary is a subset, not wrong)

1. **Hierarchy is richer than Lead/Manager.** Source adds a lease-held **Chief**, **peer Leads**
   (`message_peer`/`list_peers`, presence + generation checks), and **remote peer federation**
   (`peer-transport.ts`, `bin/peer-bridge`). The decision table only asks about a *Lead* taking a run role;
   a Chief or peer Lead holding assignment authority in the same runtime engages the same conflict through
   different tools than the table enumerates.
2. **Forbidden-tool enumeration is incomplete.** Not named in the doc but present and run-affecting:
   `delegate_agent`, `resume_agent`, `reply_agent`, `stop_agent`, `delegate_work`, `message_peer`,
   `prepare_repository`, `open_workspace`. The doc hedges with "such as" and a generic "start Herdsman
   Agents" prohibition, so this extends rather than contradicts — but an operator checklist built only from
   the named tools would miss `delegate_agent`, the primary entry point.
3. **Ownership verification is stronger than "holds a ProjectAssignment".** Depth/ownership is re-derived
   from durable records at every delegation and launch, env hints are distrusted, and model/thinking
   mismatches abort startup. The boundary's single-sentence definition understates how much authority the
   source actually checks — relevant if anyone later proposes a technical interlock.
4. **Cancellation semantics are cooperative-only.** `steer_agent` never preempts; `interrupt_agent` ack is
   explicitly not settlement; `stop_hierarchy`'s `all` scope cannot confirm Chief exit. The boundary's
   "close panes / mutate run-owned agents" prohibition therefore cannot be delegated to Herdsman's own
   stopping guarantees even accidentally — worth stating, since a reader might assume `stop_*` tooling makes
   the outer layer safe.

---

## 5. Group synthesis

- **Three different layers, one overlap.** Taskbus = in-session task accounting with formal dependencies;
  Herdsman = cross-session fleet execution in Herdr panes; Beacon = cross-harness observation. They compose
  conceptually (account → execute → observe) but share no protocol with each other in source: no Taskbus↔
  Herdsman and no Beacon↔either integration found in the audited trees.
- **Dependency semantics**: Taskbus is the only one with typed task dependencies (strict/soft + certainty/
  dirty). Herdsman has none; Beacon has none. Here, PiWorkflow owns the graph — Taskbus's model is a
  `local-adapt` candidate for richer in-flight state (dirty/refresh), not a dependency to install.
- **Ownership**: Herdsman has the strongest durable ownership machinery and is simultaneously the
  `incompatible` co-scheduler under the boundary. Its *patterns* (records-over-hints, launch-time
  re-verification, typed refusal diagnostics) are the most portable artifacts in this group.
- **Recovery**: Taskbus (journal replay + WAL sidecar) and Herdsman (mailbox v5 + session resume) both
  exceed "restart and see"; Beacon's resumable file-cursor collection is the same idea for evidence.
- **Observability gap here**: only Beacon (offline path) and Herdsman's `collectSessionUsage` produce
  token/cost accounting. Taskbus explicitly delegates usage to the host. If run-level cost accounting is
  wanted, the source-supported route is transcript parsing, not new live hooks.
- **Timeouts/budgets**: only Taskbus has per-unit wall-clock budgets with a real state machine — and even
  there, expiry blocks admission rather than cancelling running work. Herdsman has startup/lock/ack
  deadlines only; Beacon has a 2 s send cap. No candidate provides "cancel a running assignment at T" as an
  enforced guarantee.
- **Test evidence**: Herdsman (64 files, large unit suites + live-runtime smokes) and Beacon (1,021 Go
  tests + lens E2E) carry the deepest coverage; Taskbus (14 files, unit-only, no E2E found) is the thinnest.
  None of the three proves cross-harness composition with a PiWorkflow-style scheduler — that remains
  `unproven` for every combination.

No files outside this report were modified, nothing was installed into the harness, and no commit was made.
