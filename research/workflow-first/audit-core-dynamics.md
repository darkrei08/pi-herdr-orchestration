# ORCH-02 comparative audit: core-dynamics group (#285)

- Group: `core-dynamics` (assigned subset only; `gentle`, `subagents` and
  `taskbus-herdsman-beacon` groups from `starred-inventory.md` are out of scope here).
- Method: source inspection only. Each external repo was cloned with
  `git clone --depth 1` into `/tmp/audit285/` and read at the recorded
  default-branch HEAD; the two current-stack repos were read in place
  (installed package under `/root/.pi/agent/npm/node_modules/` and this
  worktree). README claims were not used as evidence; where a dimension is
  absent the entry says "not found in source" instead of guessing.
- Classification basis ("here"): `darkrei08/pi-herdr-orchestration` in this
  worktree plus installed `pi-extensible-workflows@6.4.0` and
  `@piewf/pi-ext-roles@0.2.1`. Labels: `already implemented (here)`,
  `dependency-available`, `public API`, `upstream-contributable`,
  `local-adapt`, `redundant`, `incompatible`, `unproven`.

## Scope decision (screening of the 61 core-dynamics starred repos)

The brief narrows core-dynamics to: the two named current-stack repos, plus
starred repos classified under **dynamic workflow generation / task graphs /
durable execution / event buses** that are not in another group. Screening the
61 core-dynamics entries in the inventory against those four mechanisms gives:

| Mechanism | Audited here | Why nothing else |
| --- | --- | --- |
| Dynamic workflow generation | `vekexasia/pi-extensible-workflows`, `Forward-Future/loopy`, `davebcn87/pi-autoresearch`, `NVlabs/SoL-Pi`, `mattpocock/sandcastle` | These are the core-dynamics entries whose inventory relevance names dynamic workflows, autonomous loops, scaling loops, or sandboxed agent orchestration in code. |
| Task graphs | none remaining | The three task-graph repos (`Moonhalf383/pi-taskbus`, `croffasia/itsaplan`, `paperclipai/paperclip`) sit in the `taskbus-herdsman-beacon` group and are excluded by the brief. This is a finding, not an omission: no unassigned task-graph repo remains. |
| Durable execution | `inlet/herdr-sessions`, `miskiewiczm/ccsessions` (session resume/history) | The remaining durable-execution candidates are likewise in the taskbus group or are the current stack itself (PiWorkflow journal/replay, §1-2). |
| Event buses / contracts | `ag-ui-protocol/ag-ui`, `rustrak/rustrak` | Protocol/ingest contracts; both are observability-side, not schedulers (see §7-8). |

Screened out explicitly: `n8n-io/n8n` (`18088e0d499c610249efa6c9747ca9e90fca299a`, default branch `master`)
- generic workflow automation, inventory itself marks it "not agent-native";
auditing its ~1k-package monorepo would not answer any mission dimension for
Pi agents. All other core-dynamics entries (Herdr clients, providers, routing,
TUI widgets, cost dashboards, worktree CLIs) fall under supervision/UI/routing/
worktree groups of the wider issue, not under these four mechanisms, and were
not audited here.

## Audited revisions

| Repo | Default branch HEAD (full SHA, audited) | Package | License (source) |
| --- | --- | --- | --- |
| `vekexasia/pi-extensible-workflows` | `a8c3e7384031316e14fa38a633d78a607023e9b5` | workspace `pi-extensible-workflows-workspace@6.4.0`; core package `pi-extensible-workflows@6.4.0` (installed copy identical version, see §1) | `package.json: "license": "MIT"` but **no `LICENSE` file found** in repo or installed package (gh `licenseInfo` is also null) |
| `darkrei08/pi-herdr-orchestration` | default `main@609d36cdc7acac16418814d7accbc7c86c12ab69`; **this worktree** `2883ffcb2d265620da05dc567ae26a4f23e8fe7b` (branch `pi-extensible-workflows/5c85a279-0ace-4503-af35-967764c84853/6fbda690cb00088e`, 2 snapshot commits on top of `609d36c`) | `pi-herdr-orchestration@1.11.0` | MIT (`LICENSE`, `package.json`) |
| `Forward-Future/loopy` | `75966cbd572a4185064971c9fe5e9c52e8f8456d` | no root `package.json`; Agent Skill (`skills/loopy/SKILL.md`) + Loop Library Cloudflare worker (`loop-library/worker/package.json`) | MIT (`LICENSE`) |
| `davebcn87/pi-autoresearch` | `da4de3e3b1d68b5421494e521f681bfb6d83cee4` | `pi-autoresearch@2.4.0` | MIT (`LICENSE`) |
| `NVlabs/SoL-Pi` | `097fad0105181dd93003eb4948a0d649a550bfe2` | `sol-pi@0.1.1` (private) | MIT (`LICENSE`, SPDX headers) |
| `mattpocock/sandcastle` | `e6ec1e239d1f39adb928be860a96d941c2942a88` | `@ai-hero/sandcastle@0.19.0` | MIT (`LICENSE`) |
| `ag-ui-protocol/ag-ui` | `e7a89e1d02d1c4986125d56321c8984b70986b08` | monorepo (`spec/`, `sdks/{typescript,python,dotnet,community}`) | MIT (`LICENSE`) |
| `rustrak/rustrak` | `245f93c81a683d79b282ed27da8323ca4c778d94` | private root; pnpm/turbo + Rust server (`apps/server`) | **AGPL-3.0** (`LICENSE`, `LICENSING.md`) |
| `inlet/herdr-sessions` | `05799276a663bc34fdf4100d1b636f6138cf2ec4` | no root `package.json`; Herdr mod (`mods/sessions-history/`) | MIT (`LICENSE`) |
| `miskiewiczm/ccsessions` | `c461004c1798c982195173f87e2b489c5d233c71` | Python package (`pyproject.toml`) | MIT (`LICENSE`) |

Test counts below use one method for every repo: files matching `*.test.*`
or `test_*.py`, excluding `node_modules/` and `.git/`. E2E = a directory
named `*e2e*` exists in source.

---

## 1. PiWorkflow — `vekexasia/pi-extensible-workflows` @ `a8c3e73` (installed `6.4.0`)

Shape: TypeScript Pi package, 4 extensions (core host, starter, subagents
compat, trajectory) + CLI + Herdr extension package
(`packages/core/src/*.ts` ~17.8k lines, largest `store.ts` 892, `validation.ts`
607, `types.ts` 427). The installed copy at
`/root/.pi/agent/npm/node_modules/pi-extensible-workflows/package.json` is
`6.4.0`, matching upstream HEAD's core package version; its `dist/src/`
mirrors upstream `packages/core/src/` filenames 1:1. This is the runtime this
repo delegates through (`workflow` tool, background by default).

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | `agent(prompt, options?)` inside a deterministic JS workflow script (`WorkflowOrchestrationContext.agent`, `types.ts:243`), plus `agent.create()` persistent handles (`AgentHandle.send`, transcript-continuing, sequential per handle). Tool surface: `workflow` (launch), `workflow_status/_resume/_retry/_stop/_respond`. Scripts run sandboxed (`execution.ts`, child process + RPC, `rejectWorktree` guard inside functions). |
| Agent session creation | Real Pi sessions in-process via `createAgentSession` (`agent-execution.ts:487`) with `SessionManager`, model runtime, resource loader; session leasing (`session-lease.ts`, 0700 dirs, pid liveness) prevents two hosts owning one session store. Optional live handoff to a Herdr pane (`LiveSessionHandoff`: `local-running → handoff-pending → herdr-running → returning-local → completed`). |
| Role resolution | **Not in core.** Core resolves `model` strings, `modelAliases` (static settings + extension-registered dynamic resolvers, `WorkflowModelAlias.resolve`), tools/skills/extensions selectors and `agentPreparationHooks`. Roles come from the separate `@piewf/pi-ext-roles@0.2.1` package (installed): markdown frontmatter (`model`, `tools`, `skills`, `extensions`, `contextFiles`, `extensionSettings`; `thinking` rejected as a field - it rides on `provider/model:thinking`), composed at agent-preparation time (hook named `roles`; this repo's `extensions/capability-preflight.mjs` checks for it). Starter package ships example roles (`starter/roles/{developer,oracle,researcher,reviewer,scout}.md`) whose model aliases all resolve to the root model. |
| Workflow generation/execution | Authored JS (inline `script` or `scriptPath`) with static preflight (`validation.ts`: phases, models, tools, schemas referenced before launch), frozen `LaunchSnapshot` (identity version 6: script, args, settings, model aliases, budget, phases, models, tools, agent configurations, schemas). Registered catalog functions (`defineWorkflowFunction`, typed input/output schemas) are globals inside scripts; `invoke()` is journaled like any call. |
| Task ownership | Run-scoped: `RunStore` per run under `~/.pi/workflows/projects/<slug>-<sha12>/sessions/<sessionId>/runs/<runId>/` (`paths.ts`), session lease, `ownership.json` records (`OwnershipRecord {id, parentId, label, state, options}`) persisted by the scheduler; a known-owner check rejects parents from another run (`UNKNOWN_AGENT`). `parentRunId` on a new launch only borrows named worktrees unless it is a retry lineage. |
| Parent-child relationships | Structural identity: `AgentIdentity {structuralPath, callSite, occurrence, parentBreadcrumb, worktreeOwner}`; `AgentRecord.parentId`; children collected only by their direct parent (`result()`/`steer()` scoped to direct children, `agent-execution.ts:1545,1580`); tree projection in `host-phases.ts` (`WorkflowPhaseTreeNode`) and `session-agents.ts`. |
| Parallel / sequential execution | `parallel(name, tasks)` (keyed thunks, keyed results) and `pipeline(name, items, stages)`; sequential is plain `await`. Bounded by a fair scheduler (`FairAgentScheduler`): session limit 1-16 (constructor-validated), per-run limit default 8 (`DEFAULT_SETTINGS.concurrency = 8`, settings-validated 1-16, overridable per run `concurrency: 1..16` in `host.ts:135`). |
| Dependency handling | Implicit only: `await` ordering in script + `pipeline` stage order. No typed dependency edges between agents; a parallel branch waits on nothing but its own thunk. Named `phase()` markers sequence the tree view, they do not gate execution. |
| Nested delegation | Yes, via children: a child agent's own `agent` tool spawns under the parent (`toolsFor(parentId)`, `childIdentity()` with per-label occurrence + spawn generation; children share scope/breadcrumb/worktree but never the parent handle/turn; a retried/resumed parent re-spawns children under new identities). **No explicit max-depth constant found in source** - bounding is by concurrency limit (1-16), `agentLaunches` budget dimension, per-agent `retries`/`timeoutMs`, and journal path identity. Deep nesting is therefore bounded by budget/concurrency, not by a depth rule. |
| Background execution | Default. `foreground: true` waits; otherwise the run continues and terminal delivery arrives as a follow-up message (`host-delivery.ts`: `delivery.mode: foreground\|background`, state `attached\|pending\|delivered`; detached foreground runs are promoted to one follow-up). Detach mid-run (`Move to background`) and background checkpoints (poll loop in `host.ts:969`) exist. Background widget (`background-widget.ts`, max 10 rows) + `/agents` workspace + `/workflow` picker render live runs. |
| Checkpoint / recovery | Two different "checkpoints": (a) `checkpoint({name})` = human approval gate (awaiting/approved/rejected, journaled `decision/<proposalId>`); (b) durability = `journal.json` (`completed`/`awaiting`/`decisions`, serial-lane atomic writes in `store.ts`) + `state.json` + `snapshot.json` + `ownership.json`. Replay: on resume/retry the script re-executes and journaled operations short-circuit by structural path (`replay()`, `replayableOperations()` with retry-lineage merge, source lineage first, own journal last). `workflow_resume` only continues `budget_exhausted` runs (with a raised budget); `workflow_retry` replays a failed/interrupted run into a child run (`WorkflowRetryProvenance`); interrupted runs resume from the interactive picker. Incompatible frozen config on resume fails `RESUME_INCOMPATIBLE` (model/tool/skill drift is re-validated, alias drift only warns). |
| Cancellation / timeout semantics | Run state machine (`RUN_STATES`: queued/running/pausing/paused/awaiting_input/completed/failed/stopped/interrupted/budget_exhausted); stop cascades to the agent tree (`cancelTree`); per-agent `timeoutMs: number \| null` (null = unbounded, `AGENT_TIMEOUT`), `retries`, stall threshold 10 min (`WORKFLOW_AGENT_STALL_THRESHOLD_MS`) feeding widget warnings; shell `timeoutMs`. Budget hard exhaustion is a distinct terminal path, not a failure overwrite (`ExternallyEndedRunState`). |
| Event contracts | Typed Pi events, all `workflow:*` constants in `types.ts:18-28` (`run-started/resumed/state-changed/completed/failed`, `agent-state-changed`, `phase-changed`, `checkpoint-state-changed`, `budget-event`, `worktree-created`, `blocked`) with payload interfaces (`WorkflowEventBase {runId, sessionId, workflowName, cwd, runDirectory, timestamp}`); error codes enumerated (`ERROR_CODES`, 27 codes). In-process/`pi.events` bus only - no external webhook/socket contract found. |
| Model / effort selection | Per-call `model` (alias or `provider/model`), extension `modelAliases` (static + dynamic resolvers with root-model context), thinking levels `off..max` (`THINKING_LEVELS`) carried on the model spec; provider-error recovery can abort, retry, or switch model (`RuntimeAgentProviderRecovery`). No effort knob beyond thinking level found. |
| Token / cost accounting | Yes, enforced: `AgentAccounting {input, output, cacheRead, cacheWrite, cost, speed}` per attempt; run budget dimensions `tokens, costUsd, durationMs, agentLaunches`, each soft/hard (`budget.ts`); soft crossing injects a "finish now" instruction once per agent; hard crossing throws `BUDGET_EXHAUSTED` (checked before launch/turn; final turn settles accounting). Budget adjustments are versioned proposals with approval flow (`BudgetApprovalRequest`). |
| Worktree isolation | `withWorktree(name, cb)` callback scope (`WorkflowWorktreeReference {path, branch}`), `worktreeSetup` settings hooks, `workflow:worktree-created` event, ownership/borrowing across retry lineage (`namedWorktrees`); `agent-worktree.ts` is diff/untracked inspection only (creation lives in host io). Agents inside a worktree scope inherit it (`worktreeOwner` on identity). |
| Context propagation | Prepared agent configuration frozen per launch (system prompt, tools, skills, extensions, context files by scope `global\|project\|cwd`); resource selectors merge global < project < call with parent-skills ceiling; `evidence()` records are content-addressed and journaled by digest so resumed/retried runs recover the same record; session handoff preserves transcript across local/Herdr moves. |
| UI rendering | TUI-first: background widget, `/workflow` phase tree picker, `/agents` workspace (sessions tree, timeline, actions incl. checkpoint review and agent-attempt actions), trajectory overlay + bundled trajectory server (`trajectory/src/server.ts`). Headless runs still emit events and follow-up messages. |
| Extension compatibility | Pi package manifest ships 4 extensions; public subpath exports `./persistence, ./types, ./utils, ./budget, ./validation, ./registry, ./runtime, ./trajectory` (`package.json:exports`); peers `pi-coding-agent >=0.99.0`, `pi-ai/pi-tui/typebox *`; node `>=22.19.0`; deps only `acorn`, `minimatch`. Extension API: `registerWorkflowExtension` (functions, model aliases, preparation/setup hooks, attempt actions). This repo consumes registry + hooks (`extensions/workflow-autostart.mjs`, `capability-preflight.mjs`). |
| Test coverage | 99 test files (`packages/core/test/`, `trajectory/test/`, `subagents/test/`, `packages/cli/test/`, herdr extension tests); `test:herdr` is env-gated (`HERDR_ENV=1`) and explicitly skips otherwise; trajectory e2e exists behind that gate (`trajectory-e2e.test.js`). No browser e2e found. Bench scripts exist (`packages/core/bench/{foreground-update,trajectory-client,trajectory-load}.mjs`) - harness code, no recorded results in source. |
| Performance overhead evidence | Bench *code* only; no benchmark results, timings or budgets found in source. Structural overhead is visible: journal/state/snapshot atomic rewrites per transition (`store.ts` SerialLane), full-run replay on resume, per-agent Pi session creation. Unmeasured in-repo. |
| Failure handling | Typed `WorkflowError` codes end-to-end; failed runs produce a bounded diagnostic (completed siblings, failed path, artifact paths, retry guidance, `host-delivery.ts`); provider errors route through recovery policy; persistence failures refuse resume (`RESUME_INCOMPATIBLE`) rather than guessing; retention settings prune terminal runs (`retention.ts`). |
| License compatibility | **Ambiguous**: `package.json` (root workspace and core) declares MIT, but no `LICENSE` file exists in the repo or the installed package, and gh reports no detected license. Installing/depending is fine in practice; redistributing or vendoring needs the ambiguity resolved - `upstream-contributable` (add the LICENSE file). |

**PiWorkflow focus points (brief-required)**

- `agent()`: signature above; output-schema typed variant returns `Static<Schema>`;
  opts: `label, model, tools, excludeTools, skills, extensions, contextFiles,
  outputSchema, retries, timeoutMs` + extension-forwarded extra JSON keys.
  `agent.create()` handles are the persistent-session variant.
- Roles: not core (see row) - `pi-ext-roles` hook + settings `modelAliases`;
  this repo's dispatch contract names a role per child (Pain Header) and the
  `capability-preflight` hook verifies the roles hook exists before launch.
- `withWorktree(name, cb)`: named, counted, journaled scope; nested agents
  inherit the owner; retry lineage borrows the same named worktrees.
- Journal/replay: structural-path-keyed `completed` map; replay is
  deterministic only because scripts are re-executed from the frozen
  snapshot and every journaled call (agent/shell/tool/function/checkpoint/
  evidence/decision) short-circuits. Side effects outside the journal
  (raw fs/network in script) are not replay-protected - the sandbox exposes
  only the bridged surface.
- Background runs: default launch mode, persisted delivery state, terminal
  follow-up promotion; `workflow_status/resume/retry/stop/respond` are the
  control surface, with `expectedState` optimistic guards on recovery.
- Recursion/depth: unbounded by depth constant; bounded by scheduler
  concurrency (<=16 sessions, <=16/run, default 8), `agentLaunches` budget,
  retries/timeout. Child identity generation increments per parent spawn.

### Classification (PiWorkflow vs. here)

| Capability | Class | Rationale |
| --- | --- | --- |
| Deterministic workflow runtime, journal/replay, budget enforcement | `already implemented (here)` | It *is* the here-stack (installed 6.4.0, this repo's only delegation path per `docs/pi-herdsman-boundary.md`). |
| Roles via `pi-ext-roles` preparation hook | `already implemented (here)` | Installed `@piewf/pi-ext-roles@0.2.1`; verified by capability-preflight hook. |
| Missing `LICENSE` file behind an MIT `package.json` | `upstream-contributable` | One-file fix upstream; do not vendor around it locally. |
| Typed dependency edges between agents | `local-adapt` (here-side) | Not in PiWorkflow; this repo's graph-supervisor (§2) is the local place, as advisory readiness only. |
| Explicit max-depth policy for nested delegation | `local-adapt` | Addable as a preparation-hook/budget dimension here; upstream default is absence. |

---

## 2. This repo — `darkrei08/pi-herdr-orchestration` @ worktree `2883ffc`

Shape: Pi package `1.11.0` (skill + extensions + scripts + Rust core in
`rust/orchestrator-core`). It does not execute agents itself: PiWorkflow owns
execution, this repo owns supervision evidence (run mailbox), worktree
lifecycle, and read-only graph/report projection. `docs/pi-herdsman-boundary.md`
is the contract: PiWorkflow is the only delegation/scheduler, the run mailbox
is the only control-plane record, one task = one execution owner.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | None of its own code: master launches PiWorkflow `workflow` runs (`extensions/workflow-autostart.mjs` appends the Pain Header directive - foreground: true, no budget, omit timeoutMs - via a `agentPreparationHooks` entry at priority `MAX_SAFE_INTEGER-1`). Child sessions are Pi sessions (Herdr panes when pane supervision is requested) whose briefs are mailbox tasks. |
| Agent session creation | Not found as a spawner. `liveAgents()` shells to `herdr agent list` for liveness; pane creation/renaming is operator/Herdr-side (`renamePane` warns and never fails a report). Session creation belongs to PiWorkflow/Pi. |
| Role resolution | Contract-level, preflight-checked: Pain Header names root default `gentle-ai+issue-ops` and per-child `pi-ext-roles` role + skills/extensions loadout; `extensions/capability-preflight.mjs` registers a preparation hook (priority `MAX_SAFE_INTEGER`) that fails closed when the `roles` hook or required capabilities are missing. Mailbox itself stores no role field. |
| Workflow generation/execution | Skills/docs define the master procedure (`skills/pi-herdr-orchestrator/`); executable workflow scripts are PiWorkflow's. `workflows/pr-follow.mjs` is one shipped workflow script. No local workflow engine found. |
| Task ownership | Mailbox task record under `<git-common-dir>/orchestrator/<run>/<task>.json` (never tracked), single writer per task via atomic lock (`lock.mjs` `withLock`, temp-file + rename/link persist in `persistEntry`); identity binding (pane/session UUIDs, evidence hash chains `verifyBindingChain`, replay of terminal evidence) ties a report to the agent that claimed the task. Boundary doc: assignment authority decides ownership, labels never do. |
| Parent-child relationships | Master/worker only, encoded in the mailbox protocol (worker reports, master ask/reply) and the ORCH_RUN namespace; no parent field on tasks found. Grandchildren are PiWorkflow children inside a worker's run, invisible to the mailbox except through reports. |
| Parallel / sequential execution | Parallelism is Herdr panes + PiWorkflow concurrency; sequencing is the master's dispatch order plus graph-supervisor readiness (§2 focus). The repo itself schedules nothing: `graph-supervisor.mjs` `planGraph` computes ready/blocked sets, `stepGraphState` advances node status - advisory state machine, not an executor. |
| Dependency handling | Present but supervisory: `graph-supervisor` node types (run/phase/task/agent/worktree/pr/gate/wait/decision/artifact) + edge types (`contains, delegates, runs-in, checks, waits-for, reports, retries, produces`), `waits-for` readiness (blocked if any dependency blocked/failed, ready if all satisfied), budget normalization (`maxTransitions, maxRetries, maxTokens, maxWallMs`); `execution-graph.mjs` projects `depends_on/dependencies/dependsOn` from mailbox entries into `depends_on` edges. Not found: any code that *executes* a node when its dependencies clear. |
| Nested delegation | Not found in this repo (no depth field, no recursion guard). Nesting depth is whatever PiWorkflow allows (§1); the mailbox sees only the worker's own reports. |
| Background execution | Via PiWorkflow background runs (§1) surfaced through Herdr panes; mailbox `report/ask/reply` are non-blocking (`notifyAgent` non-blocking dispatch, ask does not hang the worker). Pane liveness classification (`classifyLiveness`: live/stale/unknown) joins mailbox state with Herdr. |
| Checkpoint / recovery | Mailbox is append-evidence, not replay: `events.jsonl` per run, hashed evidence files (`storeEvidence/readEvidence`, sha256 refs), terminal-evidence replay verification (`replayTerminalEvidence`). Recovery of in-flight work = PiWorkflow journal replay (§1) + re-dispatch by the master; a dead worker's task stays `WORKING` until liveness classification + master action (no automatic resume found). |
| Cancellation / timeout semantics | No timeout/cancel API for tasks found. Run budget dimensions exist at mailbox level (`agent_launches, wall_ms, tokens, cost_usd`; `budgetExceeded`, `usageSummary` - unmeasured metrics stay `unknown`, never zero); `fanout-retry.mjs` retries failed fan-out steps. Cancellation belongs to PiWorkflow `workflow_stop`. |
| Event contracts | File protocol: per-task JSON records (states `ASSIGNED/WORKING/READY/DEVELOPMENT/BLOCKED/FAILED/CLOSED` + derived lowercase lifecycle), append-only `events.jsonl`, ask/reply with stable message ids (hash-derived when absent, dedupe via `messageWasSeen`); execution-graph schemas `repo-orchestrator/execution-graph/v1` and `execution-report/v1` are the typed projection contracts. No pub/sub bus found. |
| Model / effort selection | `model-fit-evidence.mjs` + Pain Header pin per-ticket model/effort expectations as *evidence requirements*; actual selection is PiWorkflow `agent()` options / roles (§1). Mailbox aggregates per-model usage totals (capped 50 models in projection). |
| Token / cost accounting | Mailbox-level accumulation from reported usage deltas (`accumulateUsage`, dimensions above) with `unknown`-never-zero semantics; execution-graph rolls up per-model totals. Enforcement is PiWorkflow's budget (§1); here it is accounting + breach visibility. |
| Worktree isolation | Yes - `scripts/worktree-factory.mjs` (666 lines): `buildWorktreePlan` (`worktree/<slug>` -> `<root>/.worktrees/<slug>` from `dev`), dev/promotion plans (only `worktree/<slug> -> dev` and `dev -> main` legal), merge-tree promotion checks, settings-contamination checks, `isRemovableWorktree` (all-six-conditions), lifecycle inspect/cleanup with publication receipts. This is stricter than PiWorkflow's `withWorktree` (branch-policy-enforcing). |
| Context propagation | Briefs via mailbox task records + evidence refs (large logs hashed to files, context stays clean); Engram lesson injection at report time (`extensions/index.mjs` `lessonContext`, git-history-bound, memoized); Pain Header system-prompt append (§1 hook). No automatic cross-pane context sync found. |
| UI rendering | Pi tool renderers for `orch_report` etc. (`extensions/index.mjs`, 563 lines) + `/orch` command; pane title = `<task> <LIFECYCLE>`; Herdr remains the supervision surface. Execution-graph report is data (JSON), rendered by callers. |
| Extension compatibility | Declares Pi packaging in `package.json` (`pi` extensions/prompts/skills); hard-depends on `pi-extensible-workflows/registry` resolution (local fork path fallback in `workflow-autostart.mjs:20` - operator-machine-specific, worth noting); Herdsman exclusion is selector-level only and explicitly unverified live (`docs/pi-herdsman-boundary.md` enforcement status). |
| Test coverage | 39 test files (`scripts/*.test.mjs`, `skills/.../scripts/*.test.mjs`, `extensions/*.test.mjs`, `workflows/pr-follow.test.mjs`) + Rust tests under `rust/orchestrator-core`. No e2e directory found; `production-lifecycle.test.mjs` is the closest integration-shaped suite. |
| Performance overhead evidence | Not found (no benchmarks in source). Structural costs: lock+rename per mailbox transition, git subprocesses per graph projection (`gitOutput`, per-file hash spawn in lesson context - memoized per report). |
| Failure handling | Fail-closed identity/evidence verification (mismatched pane/session/hash = rejected report), unknown-state fail-closed, stale-liveness classification instead of silent drops, worktree cleanup refused unless all conditions hold, pane rename failures downgraded to warnings (report already persisted). |
| License compatibility | MIT (`LICENSE` present). |

**Current-stack focus points (brief-required)**

- PiWorkflow delegation: `agent()` + `agent.create()` handles, `parallel`/
  `pipeline`, `withWorktree`, journal/replay resume+retry, budget objects,
  background-by-default delivery, child spawning with generation-scoped
  identity - all §1. This repo adds: preparation hooks (autostart directive,
  capability preflight), mailbox supervision, worktree-factory branch policy,
  execution-graph projection (`execution-graph.mjs`: read-only, bounded
  256 events, model totals capped, nodes `master/chief/workflow/subworkflow/
  worker`, edges incl. `depends_on`), graph-supervisor readiness machine.
- **Mission dimensions with NO implementation today** (verified in source):
  1. No typed, *executing* dependency scheduler - dependencies are projected
     and readiness-computed, never auto-dispatched when satisfied.
  2. No nesting-depth limit anywhere in the stack (PiWorkflow, roles, or
     mailbox) - only concurrency + launch budgets bound recursion.
  3. No generic event bus / external event API - PiWorkflow events are
     in-process Pi events; mailbox events are files. Nothing subscribes
     cross-process except file reads and Herdr CLI polling.
  4. No automatic recovery of a dead worker's task - liveness is classified,
     resumption is a master decision; mailbox state is not replayable into
     execution (PiWorkflow journal replay covers workflow runs, not tasks).
  5. No container/sandbox isolation - isolation is git worktrees on the host;
     no Docker/Podman/E2B/seatbelt provider exists here (§6).
  6. No per-task wall-clock timeout/cancellation in the mailbox - timeouts
     live at PiWorkflow agent/run level only.
  7. No wire protocol for agent/user interaction (no AG-UI-style event
     stream, §7) and no external trace-ingest contract (§8): observability
     is the execution-graph projection + Herdr panes.
  8. No closed-session history/resume browser (§9-10) and no loop catalog,
     metric-gated experiment loop, or context-compaction engine (§3-5) -
     Pi native compaction is used as-is.

### Classification (this repo vs. mission)

Already covered by §1/§2 rows. Summary verdicts on external capabilities are
in §11.

---

## 3. Loopy — `Forward-Future/loopy` @ `75966cb`

Shape: an Agent Skill (`skills/loopy/SKILL.md` + 5 reference flows +
`loop-library` duplicate skill) and a Loop Library publishing site/worker
(`loop-library/worker/src/*.js`, Cloudflare). There is no runtime: a "loop"
is a markdown prompt contract (outcome, verify, steps 3-12, stopping
condition) executed by whatever agent reads it.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found. The skill instructs the hosting agent to run a loop's prompt inline; no subagent spawning code exists. |
| Agent session creation | Not found in source. |
| Role resolution | Not found. `agents/openai.yaml` is skill metadata only. |
| Workflow generation/execution | Generation = interview/craft flow in `SKILL.md` + `references/{discover,audit,run,debrief,publish}.md` (prompt text). Execution = the reading agent following the loop prompt; `references/run.md` defines a bounded run + evidence receipt in prose. The worker only validates/publishes loop documents (`loop-schema.js`: required strings with length caps, 3-digit number, slug/date/category/steps/keywords/related rules). |
| Task ownership | Loop documents carry `author`; project loops saved to `LOOPS.md`. No runtime ownership/locking found. |
| Parent-child relationships | Not found (loops relate via `related` slugs in the catalog schema - metadata, not execution). |
| Parallel / sequential execution | Sequential by construction (prompt steps); parallelism not found. |
| Dependency handling | Not found in source. |
| Nested delegation | Not found. |
| Background execution | Explicitly *not* authorized by the skill text: running a loop "does not authorize a schedule" - cadence is a documented field, scheduling is out of scope. No scheduler code found. |
| Checkpoint / recovery | Run receipts/debriefs as markdown artifacts (`references/debrief.md`); no machine checkpoint/replay found. |
| Cancellation / timeout semantics | Stopping conditions are prose (terminal states in the loop design rules); no timers/abort code found. |
| Event contracts | Catalog JSON schema (`loop-schema.js` + `catalog.json` shape) is the only typed contract; events: not found. |
| Model / effort selection | Not found in code (adaptation may change "tools, cadence, owners, checks" per skill prose). |
| Token / cost accounting | Not found. |
| Worktree isolation | Not found. |
| Context propagation | Loop prompt + verify detail travel inside the loop document (length-capped strings); thread-history discovery is instructed, not mechanized. |
| UI rendering | Static site (`loop-library/site/`) + worker-rendered pages (`render-loops.js`); no agent TUI. |
| Extension compatibility | Skill format (`SKILL.md` frontmatter) for generic agents + `agents/openai.yaml`; not a Pi package (no `pi` manifest found). |
| Test coverage | 3 test files, all for the worker (`worker/test/{index,loop-routes,auth-votes}.test.js`). No e2e. |
| Performance overhead evidence | Not found. |
| Failure handling | Schema validation errors (`LoopValidationError` with field-specific messages) on publish; run-failure handling is prose in the skill. |
| License compatibility | MIT. Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Loop document schema + craft/audit/debrief flows | `local-adapt` | The design rules (bounded loop, verify contract, terminal states, evidence receipt) map cleanly onto this repo's workflow scripts/Pain Headers; the markdown skill itself must not become a second dispatcher. |
| Loop Library catalog/worker | `redundant` / `incompatible` | A public publishing surface competes with issue/PR flow here; local `LOOPS.md` variant is the only portable piece. |
| Execution engine | `unproven` | There is none to adopt - execution is host-agent prose compliance. |

---

## 4. pi-autoresearch — `davebcn87/pi-autoresearch` @ `da4de3e`

Shape: Pi extension (14 files, `index.ts` 4,590 lines of 7,399 total) that
turns one Pi session into a metric-gated experiment loop: the model edits
code, `experiment` runs benchmark+checks, parses `METRIC name=value` lines,
and auto-decides keep/discard/crash/checks_failed, committing on keep and
reverting otherwise. Single-agent by design.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found (no subagent spawning). The loop's "worker" is the same session; tools are `experiment_set` / `experiment` / loop lifecycle (`on\|paused\|off`). |
| Agent session creation | Not found. Lives inside the host session; auto-resume continues the *same* session after tool execution. |
| Role resolution | Not found. |
| Workflow generation/execution | Fixed loop algorithm in code (`loop.ts` 427 lines + index): propose -> run -> measure -> keep/discard -> learnings (`/.auto/`) -> repeat. Multi-objective via geometric-mean knee or full Pareto frontier with git branches (`pareto.ts`). `formal/check.mjs` is an additional model checker (`npm run model`). |
| Task ownership | Session-tree bound: results are session entries; baseline segments (reset on workload change) define best/baseline; ignored runs stay in the audit log but leave all aggregates. No cross-session owner. |
| Parent-child relationships | Not found (Pareto branches are git branches of experiments, not agent children). Tree moves/forks of the session are handled explicitly (`session-tree-moves` behavior in tests/source). |
| Parallel / sequential execution | Sequential experiments (one benchmark at a time); parallel execution not found. |
| Dependency handling | Not found (secondary metrics are *tracked objectives*, not task dependencies). |
| Nested delegation | Not found. |
| Background execution | Auto-resume loop continues unattended within the session, with guards: stops after N consecutive discards/crashes, `maxIterations` cap (hand-set in file, deliberately excluded from rewind), pause state keeps tools available without continuation. |
| Checkpoint / recovery | Session-log reconstruction: state rebuilt by replaying session entries (`session-log.ts`, `projection.ts`); rewind keeps config (except the spending cap) intact; discarded attempts saved before revert; learnings persisted to `.auto/`. This is journal-replay over the Pi session tree - conceptually the same pattern as PiWorkflow's journal, scoped to experiments. |
| Cancellation / timeout semantics | Per-experiment `timeout_seconds` and `checks_timeout_seconds`; loop stop conditions: cap reached, consecutive-failure guard, manual pause/off. No abort-signal plumbing found beyond host session control. |
| Event contracts | Internal: result records `{status: keep\|discard\|crash\|checks_failed, metric, metrics, commit, discardReason}` + `METRIC`/`TIMING` stdout line protocol parsed from benchmark output. No external bus found. |
| Model / effort selection | Not found in source (inherits session model). "Effort" analog = experiment budget (`maxIterations`, min-improvement noise guard). |
| Token / cost accounting | Not found (token accounting claimed nowhere in source; timing lines tracked per experiment for display). |
| Worktree isolation | None - experiments commit/revert on the current branch (`reset_baseline`, keep=commit, discard=checkout last kept). No worktree creation found. |
| Context propagation | Learnings file (`.auto/`) + session entries; compaction hook (`compaction.ts`) preserves loop state across native compaction. Cross-session: not found. |
| UI rendering | Pi TUI: status widget (experiment count, best metric, loop timing), dashboard projections (`projection.ts`), shortcuts (`shortcuts.ts`); landing-page assets are marketing, not runtime UI. |
| Extension compatibility | Pi package (`pi.extensions: ["./extensions"]`), node `>=22`; uses session-entry/tool APIs of current Pi. Conflicts only architecturally: it assumes one session owns the git tree. |
| Test coverage | 23 test files under `tests/` (loop model, auto-resume guards, compaction, pareto, session-tree moves, pi-runtime integration). No e2e directory; integration test drives a real Pi runtime harness in-process. |
| Performance overhead evidence | The *benchmark target* is user code; extension overhead unmeasured in source. Noise guard (min relative improvement) is the only measurement-rigor mechanism. |
| Failure handling | Crash/checks_failed statuses recorded distinctly from discard; auto-resume halt guard; baseline validity rules (first successful run); ignored-run quarantine for broken/noisy measurements. |
| License compatibility | MIT. Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Metric-gated keep/discard loop with baseline segments + noise guard | `local-adapt` | Portable as a *workflow pattern* (PiWorkflow script stage with objective results) for optimization tickets; as an always-on extension it would fight the mailbox/git ownership model. |
| Session-entry replay reconstruction of loop state | `redundant` (pattern) | Same journal-replay idea PiWorkflow already implements generally (§1). |
| Auto-commit/revert on the working branch | `incompatible` | Here, commits happen only in ticket worktrees under master control; an autonomous committer in a worker session breaks the boundary. |
| Pareto/geomean multi-objective selection | `unproven` | Sound math in source, but no evidence it improves orchestration outcomes here; would need a ticket-shaped evaluation first. |

---

## 5. SoL-Pi — `NVlabs/SoL-Pi` @ `097fad0`

Shape: Pi package of context/tool-efficiency extensions - **not** a scaling
or delegation harness, despite the inventory's "unsure" note. Four features
behind config flags (`src/sol-pi/index.ts`): action fusion (`then_run`
chained edit/write), observation pack (archive large tool results outside
context, recall tool), evidence-preserving reducer (LLM-reduce tool results
with a journaled archive), online context compact (plan/state/projection/
economics). Inventory relevance ("scaling auto-research loops") is **not
borne out by source**; recorded here as a negative finding.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found. No agent spawning anywhere in `src/sol-pi/`. |
| Agent session creation | Not found (hooks host sessions only: `session_start`, `context`, `tool_result`). |
| Role resolution | Not found. |
| Workflow generation/execution | Not found (sequential per-turn transforms only). |
| Task ownership | Not found (reducer journal is per-session state, `extensions/evidence-preserving-reducer/journal.ts`). |
| Parent-child relationships | Not found. |
| Parallel / sequential execution | `then_run` chains one follow-up shell action after an edit/write - sequential micro-chaining, not parallel execution. |
| Dependency handling | Not found. |
| Nested delegation | Not found. |
| Background execution | Not found (online compact is an on-message projection, not a background process). |
| Checkpoint / recovery | Observation archive + reducer journal survive native compaction/session resume by design (`observation-pack/index.ts` header: stored session stays intact, recall keeps working after compaction or resume). Recovery of *execution* state: not found. |
| Cancellation / timeout semantics | Not found in source (no timeout fields in the four extensions). |
| Event contracts | Pi hook events only (`tool_result`, `context`, `session_start`); internal journal/archive formats are extension-private. |
| Model / effort selection | Reducer model/provider configurable (`reducerModel/reducerProvider` config) - its only model-selection surface; calls an external "Luna" reducer command and shows savings. |
| Token / cost accounting | Economics-focused: byte/token savings accounting per feature (`online-context-compact/economics.ts`, savings banners in renderers, `cacheWriteReadRatio` input). Accounting of *avoided* tokens, not spend enforcement. |
| Worktree isolation | Not found. |
| Context propagation | This *is* the context-propagation mechanism: provider-context projection replaces archived observations with stubs + recall, keeping the stored session lossless. Direction is the inverse of mailbox evidence (which keeps context clean by hashing evidence out). |
| UI rendering | Savings banners appended to tool renderers; no panels/dashboards found. |
| Extension compatibility | Pi package (`pi.extensions: ["./src/sol-pi/index.ts"]`), peers `pi-agent-core/pi-ai/pi-coding-agent >=0.84.2`; features individually gated by config; `codemode-compat` test exists. |
| Test coverage | 25 test files (per-feature state/projection/plan/economics/recovery + integration). No e2e directory. |
| Performance overhead evidence | Savings accounting is runtime evidence of *context* savings; no wall-clock/throughput benchmarks found. |
| Failure handling | Fail-open resemblance: features check project-trusted before loading user config/commands (`loadSolPiConfig(..., isProjectTrusted())`); reducer failures degrade to unreduced results by construction of the hook shape - exact fallback paths not fully traced here. |
| License compatibility | MIT (SPDX headers). Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Lossless observation archive + recall (context projection) | `local-adapt` / `unproven` | Genuinely different from mailbox evidence-hashing; could cut worker context growth, but needs measurement against PiWorkflow agents before adoption. Belongs to a context group, not core dynamics. |
| Evidence-preserving tool-result reducer | `unproven` | Extra model call per large result; savings are counted, quality risk is not measured in source. |
| Everything delegation/workflow-shaped | `redundant` (absent) | Nothing here overlaps the mission except as context hygiene. |
| Action fusion `then_run` | `local-adapt` (minor) | Micro-chaining already expressible via PiWorkflow shell steps. |

---

## 6. Sandcastle — `mattpocock/sandcastle` @ `e6ec1e2`

Shape: TypeScript library+CLI (`@ai-hero/sandcastle@0.19.0`, Effect-based,
255 source files) that runs coding agents (Claude Code, Codex, Pi, OpenCode,
Cursor, Copilot - `AgentProvider.ts` factories) inside isolated sandboxes
(Docker, Podman, bwrap, seatbelt, E2B, Vercel, Daytona, Modal, Sprites,
Cloudflare, no-sandbox) on git worktrees, with multi-iteration loops until a
completion signal. Dynamic = programmatic composition in TS (`run()`,
`createSandbox()`, `orchestrate()` internal), not a generated DAG.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Single-agent invocation per iteration: `run({provider, prompt, ...})` / `orchestrate()` (Effect) launches one agent CLI process per iteration until completion signal, `maxIterations` (default 1), or limit stop. No agent-to-agent delegation found. |
| Agent session creation | Real CLI subprocess inside the sandbox; session capture/transfer between host and sandbox (`SessionStore.ts`: Claude/Codex session paths mapped host<->sandbox, `transferClaudeSession`, resume/fork), Pi session JSONL parsing for usage (`parsePiUsage`). |
| Role resolution | Provider factories with per-provider config (model defaults e.g. `DEFAULT_MODEL = "opus"`, env/arg builders); no role/skill resolution found - prompt is a string/argument-substituted template (`PromptResolver`, built-in args + shell-expression preprocessing). |
| Workflow generation/execution | Imperative TS API + CLI; iterations are a bounded sequential loop with hooks (`SandboxHooks`, lifecycle sync committing between iterations). No DAG/task-graph engine found. |
| Task ownership | One sandbox+worktree per run (`createSandbox` handle owns container+worktree, `close()` tears both down); preserved-worktree reporting when uncommitted changes remain. No multi-owner record found. |
| Parent-child relationships | Not found (iterations are siblings in one run; `forkSession` forks the *session*, not an agent tree). |
| Parallel / sequential execution | Sequential iterations; parallelism = running multiple `run()` calls concurrently from user code (library-level, no scheduler found). |
| Dependency handling | Not found. |
| Nested delegation | Not found in Sandcastle itself (provider CLIs may spawn their own subagents internally - `listClaudeSubagentSessionsInSandbox` only *tracks* them). |
| Background execution | Not found as a managed mode: runs are awaited Effects; long-lived sandboxes stay warm across calls (`createSandbox` reusable handle) but there is no background-run registry/delivery found. |
| Checkpoint / recovery | Session resume (`resumeSession`, iteration-1 only, mutually exclusive with `maxIterations > 1`), fork-on-resume (`forkSession`, parent JSONL intact), destructor semantics on abandoned closing (`createClosingIfAbandoned`), shutdown registry. No journal replay of *decisions* - recovery is session-state based. |
| Cancellation / timeout semantics | Richest in this audit: `idleTimeoutSeconds` (default 600, `AgentIdleTimeoutError`), completion-signal grace timeout (default 60s, force-complete with buffered output), per-step `Timeouts` (worktree creation 30s, copy 60s, validated >0), `AbortSignal` racing (`raceAbortSignal`), Effect fiber interruption with stream-drain guard so losing execs cannot leak timers. |
| Event contracts | Internal typed stream events (`ParsedStreamEvent`: text deltas, tool calls, `usage`, limit stops) consumed by displays (`ClackDisplay`, `FileDisplay`, `SilentDisplay`) and `AgentStreamEmitter` layer. External bus/webhook: not found. |
| Model / effort selection | Per-provider model config in factories + `LimitStopReason` (`max-turns`, `max-budget` reported by agents); structured-output extraction with bounded retries (`validateOutputOptions`: output requires `maxIterations === 1`). |
| Token / cost accounting | Per-iteration `IterationUsage {inputTokens, outputTokens, cacheRead, cacheWrite}` parsed from agent streams (Claude/Codex/Pi parsers; Claude-only for captured-session parsing), context-window fill reporting. Accounting only - no budget enforcement found. |
| Worktree isolation | Deepest in this audit: branch strategies (`head`, `branch`, `merge-to-head`), git-mount protection (read-only protections, identity mounts), copy-to-worktree paths, sync-out of commits/patches (symlink refusals), preserved-worktree path on dirty success. Sandbox providers multiply isolation beyond worktrees (containers, micro-VMs, OS sandboxes). |
| Context propagation | Prompt arguments/preprocessing per iteration; host<->sandbox session transfer; context-window lines summarized across iterations. Cross-agent propagation: not found (single agent). |
| UI rendering | CLI-first (Clack display service, text-delta buffering, structured log lines); no TUI/next.js UI found. |
| Extension compatibility | Plain npm library + CLI bin (`sandcastle`), no Pi dependency (Pi is one *provider* among six). Effect/Effect-platform is the runtime bet. |
| Test coverage | 159 test files co-located under `src/` (Vitest, incl. `Orchestrator.test.ts`, `run.test.ts`, sandbox/windows-mount suites, `testSandbox.ts` harness). No e2e directory found (integration-shaped unit tests with fake sandboxes instead). |
| Performance overhead evidence | Not found in source (no bench results); structural overhead is container/sandbox startup, mitigated by warm reusable sandboxes. |
| Failure handling | Typed `SandboxError` taxonomy (`errors.ts`, `ErrorHandler.withFriendlyErrors`), `RecoveryMessage` for resume hints, refusal errors for unsafe sync-out (symlinks, protected mounts), preflight errors for unavailable native sandboxes. |
| License compatibility | MIT. Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Sandbox provider matrix (Docker/Podman/bwrap/seatbelt/cloud) around a worktree | `dependency-available` (as external tool) / `local-adapt` (mechanism) | Directly fills gap §2.5 (no container isolation here). As a library it would import Effect + its own agent-launch path, bypassing PiWorkflow - incompatible as-is; the provider/mount/preservation *mechanisms* are adapt-worthy behind worker dispatch. |
| Idle/completion timeout semantics + race-abort discipline | `local-adapt` | Portable semantics for PiWorkflow agent timeouts (idle-based, not just wall-clock) and for worker liveness; code-level race guards are a good test template. |
| Session transfer host<->sandbox + fork-on-resume | `local-adapt` | Maps to Herdr-pane handoff (§1) if pane-isolated workers are ever sandboxed. |
| Multi-iteration completion-signal loop | `redundant` | PiWorkflow scripts already loop (`reviewLoop` starter is the same shape) with journal replay Sandcastle lacks. |
| Git-mount protection / sync-out refusal rules | `local-adapt` | Hardens any future sandboxed worker; here worktrees are host-trusted, so value is conditional on adopting sandboxes. |

---

## 7. AG-UI — `ag-ui-protocol/ag-ui` @ `e7a89e1`

Shape: a *protocol*, not a runtime: frozen JSON-Schema spec (`spec/1.0/schema.json`,
exact objects with anchored `$defs`) + protobuf freeze (`spec/1.0/proto-freeze.txt`)
+ generated/maintained SDKs (TypeScript packages `core/client/encoder/proto/cli/
a2ui-toolkit`, Python, .NET, community ports) + spec harness (generator,
conformance, fixtures). It standardizes the agent<->user/frontend event stream;
agents themselves are out of scope.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found (protocol carries `parent_run_id`/`subagent_run_id` fields - `RunStartedEvent`, `CustomEvent` in proto freeze - but no delegation semantics). |
| Agent session creation | Not found. `thread_id`/`run_id` are identifiers in events, not created sessions. |
| Role resolution | Not found. |
| Workflow generation/execution | Not found. `StepStarted/StepFinished` are presentation events. |
| Task ownership | Not found. |
| Parent-child relationships | Identifier-level only: `parent_run_id`, `parentToolCallId`, `parentMessageId` fields in schema; no tree management. |
| Parallel / sequential execution | Ordering is a *behavioural* receiver rule (schema header comment states ordering/patch rules live in prose, not the validator). No execution. |
| Dependency handling | Not found. |
| Nested delegation | Fields exist (`subagent_run_id`); semantics/mechanism: not found. |
| Background execution | Not found (transport-agnostic event definitions; HTTP/SSE/WebSocket bindings live in SDKs, no durable background-run store found). |
| Checkpoint / recovery | `StateSnapshotEvent` + `MessagesSnapshotEvent` + JSON-Patch delta events carry state snapshots - a *wire* checkpoint format, no persistence/replay engine found. |
| Cancellation / timeout semantics | Interrupt-shaped events exist in outcome types (run outcomes incl. suspended-with-interrupts; "a success with an interrupt still pending would be a contradiction" - schema prose). Transport timeouts: not found in spec. |
| Event contracts | **The core asset.** ~35 event types in one discriminated union (`TextMessage{Start,Content,End,Chunk}`, `ToolCall{Start,Args,End,Chunk}`, `ToolCallResult`, `State{Snapshot,Delta}`, `MessagesSnapshot`, `Custom`, `Run{Started,Finished,Error}`, `Step{Started,Finished}`, thinking/reasoning families, activity deltas). Exact-object validation with three named openness exceptions (compositional fragments, open-by-meaning maps, JSON-Patch ops); minor-version tolerance is a receiver rule stated in prose. Fixtures per event (valid/invalid pairs) + conformance harness in `spec/harness/`. |
| Model / effort selection | Not found in spec (model identity may ride in metadata - open by meaning - but no typed field found). |
| Token / cost accounting | Not found in spec. |
| Worktree isolation | Not found. |
| Context propagation | State/message snapshots + patches are the propagation format; no store. |
| UI rendering | Frontend-oriented by design (it *is* the rendering contract for external UIs); no renderer shipped in core SDKs beyond client helpers. |
| Extension compatibility | Language SDKs + generated models from the one schema IR (`spec/generator/*` for TS/Python/.NET/protobuf). No Pi packaging found - adopting means writing an encoder from PiWorkflow events, not installing into the harness. |
| Test coverage | 879 `*.test.*` files by the audit counting method (spec harness suites: schema/generator/conformance/fixtures/publishing/proto-guards, SDK package tests, `apps/dojo/e2e` present). |
| Performance overhead evidence | Not found (no benchmarks; schema-validated exact objects trade runtime cost for contract strictness - unmeasured here). |
| Failure handling | `RunErrorEvent` + outcome types; invalid-fixture corpus defines rejection behaviour. Retry/resume semantics: not found. |
| License compatibility | MIT. Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Frozen, fixture-tested event schema (runs, steps, tool calls, state snapshots, custom) | `public API` (spec) / `local-adapt` | If an external UI/protocol surface is ever wanted, this is the contract to emit - but here supervision is Herdr panes + mailbox, so value is conditional. Mapping `workflow:*` events onto AG-UI shapes is a bounded adapter. |
| Conformance-fixture method (valid/invalid pairs per event, generated SDKs) | `local-adapt` | Copyable discipline for the execution-graph/mailbox event schemas if they grow a wire format. |
| SDKs/runtime bindings | `incompatible` (as-is) | No PiWorkflow producer exists; shipping SDKs without a producer adds surface, not capability. |

---

## 8. Rustrak — `rustrak/rustrak` @ `245f93c`

Shape: error/performance/log observability platform: Rust ingest server
(`apps/server`, spool dir + Postgres, OpenAPI), TS generated client + plugin
SDK (`packages/client`, `packages/plugin`, `packages/rustrak-plugin`),
dashboard app, benchmarks package. Agents appear as a *trace dimension*
(`/agents/{id}/traces` routes in OpenAPI), not as managed workers.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found. |
| Agent session creation | Not found. |
| Role resolution | Not found (project/user RBAC exists for the platform itself; agent roles: not found). |
| Workflow generation/execution | Not found. Ingest pipeline: spool -> recover pending -> process -> store, with fsync checkpoints (`apps/server/src/ingest/`, `app.rs` recovery on boot). |
| Task ownership | Not found (multi-tenant projects/users own data; no task concept). |
| Parent-child relationships | Trace/span parentage (transactions/spans/`span_v2` models) - telemetry shape only. |
| Parallel / sequential execution | Server-side concurrency only; orchestration semantics: not found. |
| Dependency handling | Not found. |
| Nested delegation | Not found. |
| Background execution | Ingest/worker pipelines run continuously; scheduled uptime checks (`schedule` tests). Agent-work background: not found. |
| Checkpoint / recovery | Spool-based: pending events persisted to ingest dir, `recover_pending_events` on startup, backpressure 503 at `INGEST_MAX_PENDING_EVENTS` (default 100_000) and low-disk guard (`INGEST_MIN_FREE_DISK_MB`, default 64 MiB), checkpoint interval tuned not to stall fsyncs. Durable-ingest pattern, not execution recovery. |
| Cancellation / timeout semantics | Platform timeouts (SSO/provider boot isolation: unreachable provider cannot stop ingest). Agent timeouts: not found. |
| Event contracts | Typed ingest envelope -> stored event models (errors, metrics incl. `trace_metrics` routes, spans/transactions, AI/agent traces) with generated TS client (`packages/client/src/generated/*`, zod schemas) and a Rust plugin event surface (`packages/rustrak-plugin/src/events.rs`). Contract is server-owned; producers conform to it. |
| Model / effort selection | Not found. |
| Token / cost accounting | Agent-trace payloads may carry usage as attributes (not traced to a typed accounting model in source read); typed token/cost accounting: not found. |
| Worktree isolation | Not found. |
| Context propagation | Trace context across services is the propagation mechanism (telemetry-grade, not prompt-grade). |
| UI rendering | Full dashboard app (`apps/dashboard`, React, own e2e dir) - a second supervision surface competing with Herdr panes. |
| Extension compatibility | Not a Pi extension. Client/plugin SDKs target general apps; a Pi producer would be net-new code. |
| Test coverage | 138 test files by audit method (Rust unit suites under `apps/server/tests/unit/` incl. ingest/storage/span/schedule, TS package tests); e2e dirs present (`apps/server/tests/e2e`, `apps/dashboard/e2e`). Benchmarks package exists (`packages/benchmarks/src/*.rs` - ingest load lab, not agent overhead). |
| Performance overhead evidence | Benchmark *harness* for ingest throughput exists; no agent-side overhead numbers found. This is the only repo besides PiWorkflow with bench code aimed at its own pipeline. |
| Failure handling | Quarantine/backpressure/shed-load design (503 over drop), pending-event recovery, provider-failure isolation at boot - mature ingest failure semantics, none of it agent-execution semantics. |
| License compatibility | **AGPL-3.0** (`LICENSE`/`LICENSING.md`). Incompatible with this repo's MIT distribution if linked as a dependency; usable only as an external service with network-use obligations - effectively `incompatible` for vendoring. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Durable ingest spool + recovery + backpressure pattern | `local-adapt` (pattern only) | The pending-event spool/checkpoint discipline is a good pattern if mailbox events ever need cross-process delivery guarantees; the platform itself is not adoptable here. |
| Platform (server/client/dashboard) as dependency | `incompatible` | AGPL-3.0 + a second supervision stack + no Pi producer. |
| Trace/span event model for agent runs | `unproven` | Agent traces exist as routes/models, but no typed accounting/checkpoint contract was found to map PiWorkflow runs onto. |

---

## 9. herdr-sessions — `inlet/herdr-sessions` @ `0579927`

Shape: Herdr mod (6 code files: `main.js`, `ui.js`, `details.js`, `logic.mjs`,
`reader.py`, `summarize.py` + 3 tests) rendering a panel of *closed* Pi/Claude
sessions with branch, cost and resume actions. Read-side supervision only.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found. |
| Agent session creation | Indirect: "resume" opens a pane running the agent CLI with the stored session (Herdr `pane`/agent API calls in `main.js`); creation logic beyond that is Herdr's. |
| Role resolution | Not found. |
| Workflow generation/execution | Not found. `summarize.py` produces per-session summaries (local model/heuristic - summarization, not workflow). |
| Task ownership | Read-only over session files; ownership = filesystem session store, no locks found. |
| Parent-child relationships | Subagent session files are listed/handled (`listClaudeSubagentSessions`-analogous discovery in reader) - display-level parentage only. |
| Parallel / sequential execution | Not found (panel refresh is synchronous reads). |
| Dependency handling | Not found. |
| Nested delegation | Not found. |
| Background execution | Not found (it observes background sessions; it does not run them). |
| Checkpoint / recovery | This is the point: closed-session discovery from on-disk session JSONL (`reader.py` parses Pi/Claude session files, branch/cost extracted), resume via CLI. No checkpoint *creation* - it consumes Pi's own session persistence. |
| Cancellation / timeout semantics | Not found. |
| Event contracts | Herdr mod protocol (`mod.json` manifest + mod API) and session-file formats; no event bus found. |
| Model / effort selection | Not found (cost display parses recorded usage; selection unchanged on resume). |
| Token / cost accounting | Display-grade: per-session cost/token totals parsed from session entries for the panel. No enforcement. |
| Worktree isolation | Branch display per session (`branch.svg` + reader logic) - observational; no worktree creation found. |
| Context propagation | Session summary generation (`summarize.py`) for preview; transcript itself stays in the session file. |
| UI rendering | Herdr sidebar/panel mod (`ui.js`, custom icons, play/history/refresh affordances) - the rendering surface is Herdr itself. |
| Extension compatibility | Herdr mod packaging (not a Pi package); depends on Herdr mod API + local session-file layouts of Pi/Claude Code. |
| Test coverage | 3 test files (`test_reader.py`, `test_summary.py`, `test_logic.mjs`). No e2e. |
| Performance overhead evidence | Not found. |
| Failure handling | Defensive parsing (missing/corrupt sessions skipped - exact policy in `reader.py`); no recovery semantics beyond that. |
| License compatibility | MIT. Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Closed-session history panel (branch/cost/resume) over Herdr | `local-adapt` | Fills gap §2.7 partially: a *reader* over Pi session files fits the read-only posture of `execution-graph.mjs`; resume-via-pane would need master consent semantics first. |
| Session summary generation | `unproven` | No quality evidence in source; summarizer fidelity unmeasured. |

---

## 10. ccsessions — `miskiewiczm/ccsessions` @ `c461004`

Shape: Python TUI/CLI (`ccsessions/{core,ui}`, 17 source files incl. a
Textual-style UI app) for discovering, previewing, resuming and managing
Claude Code (and Pi-shaped) session files on disk, with aliases, cache,
watch and export. Same read-side niche as §9, broader surface.

### Dimensions

| Dimension | Finding (source) |
| --- | --- |
| Delegation mechanism | Not found. |
| Agent session creation | `core/resume.py`: `execute_resume` replaces the process (`os.exec`-shape: "replaces process; does not return on success", `__main__.py:14`) with the resumed CLI+session; `ResumeError` typed failures. Creation beyond exec: not found. |
| Role resolution | Not found. |
| Workflow generation/execution | Not found (watch mode tails session files - `core/watch.py`). |
| Task ownership | Session files on disk + a settings/aliases store (`core/settings.py`, `core/aliases.py`); cache (`core/cache.py`) accelerates discovery. No locking/ownership protocol found. |
| Parent-child relationships | Subagent sessions discovered as related files (`core/discovery.py`); display-level only. |
| Parallel / sequential execution | Not found. |
| Dependency handling | Not found. |
| Nested delegation | Not found. |
| Background execution | Watch mode observes live sessions; executing background work: not found. |
| Checkpoint / recovery | Consumes host session persistence exactly like §9: discovery parses JSONL transcripts (`core/parser.py`, models in `core/models.py`), preview/export/manage (delete/alias) operations, resume by exec. Checkpoint *creation* belongs to the host agents. |
| Cancellation / timeout semantics | Not found (resume failure = `ResumeError`; no timeouts traced). |
| Event contracts | Internal models + file formats; live-session detection via file watching (`core/live.py`, `watch.py`). No bus found. |
| Model / effort selection | Not found (resume replays recorded session). |
| Token / cost accounting | Per-session usage shown from parsed entries (parser/models); no enforcement. |
| Worktree isolation | Not found (operates on session files wherever the host stored them). |
| Context propagation | Preview renders the transcript (`ui/app.py`); export dumps it (`core/export.py`). No injection into new sessions beyond resume. |
| UI rendering | Terminal UI app (`ccsessions/ui/app.py`, 423-line test suite drives it) + CLI subcommands in `__main__.py`. |
| Extension compatibility | Standalone Python package (`pyproject.toml`), no Pi/Herdr dependency - reads Pi *and* Claude session layouts, which is its one structural advantage over §9. |
| Test coverage | 10 test files (`tests/test_{discovery,parser,resume,manage,export,ui,watch,cache,aliases,settings}.py`). No e2e directory. |
| Performance overhead evidence | Cache layer exists (implies discovery cost mattered); no measurements in source. |
| Failure handling | `ResumeError` typing, tolerant parsing of partial transcripts (live files being appended), cache invalidation in watch flow. |
| License compatibility | MIT. Compatible. |

### Classification

| Capability | Class | Rationale |
| --- | --- | --- |
| Cross-harness session discovery/preview/export | `local-adapt` | A read-only session browser complements the execution-graph projection; Claude-format support is irrelevant here, Pi-format parsing is the portable part. |
| Resume-by-exec | `incompatible` (as-is) | Process replacement is operator-terminal UX; inside Herdr panes, resume must go through pane creation + master record (§2), not exec. |
| Aliases/cache/watch mechanics | `redundant` (minor) | Small conveniences; mailbox + Herdr liveness already cover the live cases. |

---

## 11. Cross-cutting synthesis for core dynamics

### Capability verdicts (external vs. here)

| Capability (source repo) | Class | One-line basis |
| --- | --- | --- |
| Deterministic workflow runtime + journal/replay + budgets (PiWorkflow) | `already implemented (here)` | Installed 6.4.0 is the stack (§1). |
| Role resolution hook (pi-ext-roles) | `already implemented (here)` | Installed; preflight-verified (§1-2). |
| Mailbox supervision + worktree branch policy + graph projection (this repo) | `already implemented (here)` | §2. |
| Sandbox provider matrix around worktrees (Sandcastle) | `local-adapt` | Fills container-isolation gap; library itself bypasses PiWorkflow. |
| Idle/completion timeout discipline (Sandcastle) | `local-adapt` | Semantics portable into agent timeouts/liveness. |
| Metric-gated experiment loop (pi-autoresearch) | `local-adapt` | As workflow pattern for optimization tickets, not as extension. |
| Loop schema/design rules (Loopy) | `local-adapt` | Prompt-contract discipline; no engine exists to adopt. |
| Lossless context archive/recall (SoL-Pi) | `local-adapt`/`unproven` | Real mechanism, unmeasured benefit here; context-group decision. |
| Frozen event schema + conformance fixtures (AG-UI) | `public API` + `local-adapt` | Adopt only if a wire/UI surface is commissioned. |
| Durable ingest spool/backpressure (Rustrak) | `local-adapt` (pattern) | Platform itself `incompatible` (AGPL-3.0, second stack). |
| Closed-session history/resume readers (herdr-sessions, ccsessions) | `local-adapt` | Read-side complement to execution-graph; resume needs governance. |
| Autonomous commit/revert loop (pi-autoresearch) | `incompatible` | Violates master-owned worktree/commit boundary. |
| Loop Library publishing (Loopy) | `incompatible` | Public surface vs issue/PR flow. |
| PiWorkflow missing LICENSE file | `upstream-contributable` | Declare-and-ship fix upstream. |
| Explicit nesting-depth limit (absent everywhere audited) | `local-adapt` | No audited repo implements one for nested Pi agents either (Herdsman, another group, does - out of scope here); here it is a policy decision, not an adoption. |

### What the four mechanisms look like across the group

- **Dynamic workflow generation** exists in exactly two real forms in this
  group: authored-code generation (PiWorkflow scripts + catalog functions,
  Sandcastle TS composition) and prose generation (Loopy interview/craft).
  No repo generates a workflow *automatically* from a goal; "dynamic" always
  means "written in code by the operator/model at dispatch time".
- **Task graphs**: none of the audited externals execute a typed task graph.
  The only graph machinery in scope is supervisory (this repo's
  graph-supervisor readiness + execution-graph projection). Sandcastle and
  autoresearch are sequential loops; PiWorkflow dependencies are `await`s.
- **Durable execution**: PiWorkflow's structural-path journal is the strongest
  implementation audited (decision-level replay incl. checkpoints, budgets,
  evidence). Sandcastle offers session-level resume/fork; autoresearch offers
  session-entry replay for experiment state; herdr-sessions/ccsessions only
  *read* durability created by hosts; Rustrak's spool is ingest durability,
  a useful pattern but a different problem; AG-UI snapshots are a format.
- **Event buses**: AG-UI is the only true event contract, and it is
  producer-less here. PiWorkflow's typed `workflow:*` events are the de-facto
  bus (in-process). Rustrak consumes events into a platform; Loopy/Sandcastle
  emit display streams; mailbox `events.jsonl` is a file, not a bus. A
  cross-process event API remains unimplemented everywhere in the stack (§2).

### Performance evidence (group-wide)

No audited repo ships measured overhead numbers for its orchestration layer
in source: PiWorkflow and Rustrak ship bench harnesses without recorded
results; Sandcastle/tests and SoL-Pi economics measure adjacent things
(startup-heavy sandboxes, avoided context tokens). Every adoption above
therefore carries an unmeasured-overhead caveat, stated per repo.

### License summary

MIT everywhere except: PiWorkflow (MIT declared, no LICENSE file -
`upstream-contributable`) and Rustrak (AGPL-3.0 - `incompatible` as a
dependency). No other blocker found.
