# ORCH-02 comparative audit — subagents group (issue #285)

- Date (UTC): 2026-12-10
- Scope: `tintinweb/pi-subagents` plus every repo in the inventory `subagents`
  grouping (`research/workflow-first/starred-inventory.md`, Groups > subagents:
  11 starred + 1 mandatory non-starred). Only **2 of the 12 are Pi subagent
  implementations** (`tintinweb/pi-subagents`, `lmn451/pi-subagentura`); the
  other 10 were audited because the inventory groups them as subagent /
  multi-agent implementations, and each is classified below as skill-only,
  external-host, or separate-runtime. `boadij/pi-herdsman` and
  `nicobailon/pi-subagents` are **not** in this group (herdsman is mandated to
  taskbus-herdsman-beacon, nicobailon is reference-only with no group).
- Method: `git clone --depth 1` of each repo into `/tmp/audit285-sub/<owner>_<name>`,
  source inspection only. No README claim was used as evidence; README/plugin
  manifests were read only to identify entrypoints, which were then verified in
  code. Test counts = files whose basename matches `test|spec`
  (case-insensitive), excluding `.git`, `node_modules`, `target`; "e2e-named" =
  path contains `e2e`. Counts are a coverage *presence* signal, not a pass claim:
  no test suite was executed in this audit.
- Compatibility reference: `pi-extensible-workflows` **6.4.0** as installed from
  the workspace package (`pi-extensible-workflows-workspace@6.4.0`,
  default-branch SHA `a8c3e7384031316e14fa38a633d78a607023e9b5` per inventory;
  local installed copy `~/.pi/agent/npm/node_modules/pi-extensible-workflows/package.json`
  reports version `6.4.0`). Facts used about it, all from its installed source:
  it registers the tool **`workflow`** plus `workflow_respond|status|resume|retry|stop|catalog`
  (`src/host.ts:70,1317`, `INTERNAL_WORKFLOW_TOOLS`), an optional separate
  subagents extension registering **`subagents_run|inspect|steer|stop|retry`**
  (`subagents/src/index.ts:78-139`), spawns child sessions via
  `createAgentSession` (`src/agent-execution.ts:487`), and **already filters the
  tintinweb tool names `agent`, `get_subagent_result`, `steer_subagent` out of
  child custom tools** when the child tool list does not include `agent`, while
  providing its own internal `steer_subagent` for workflow children
  (`src/agent-execution.ts:1017,1154,1661`). "Already implemented (here)" below
  means implemented in that 6.4.0 stack (this repo's orchestration layer on top
  of PEW), not in the audited repo.

Audited default-branch HEADs (full SHA, `git rev-parse HEAD` in each clone):

| repo | branch | audited SHA | license (LICENSE file head) |
|---|---|---|---|
| tintinweb/pi-subagents | master | `3ebbb5ff04600191ed0ce5438a8a2836aca7b36f` | MIT |
| lmn451/pi-subagentura | master | `ab0b0a883c35b30c89bb1beb03e1833ece28a42d` | MIT |
| AgriciDaniel/claude-seo | main | `b209a0976b2bf5b1363c537c2505a53c2680316f` | MIT |
| ArjunKheni/autonomous-software-agency | main | `b107d2bac6aa0d5d972cff518eb2d9b69ecef1ac` | MIT |
| google/elephant-goldfish-model | main | `449cda076143fca87b6696bab59ca2c65d9f309a` | Apache-2.0 |
| iOfficeAI/AionUi | main | `e108b6b56b1a6eb99a00904878d0582f657b2908` | Apache-2.0 |
| obra/superpowers | main | `22f0b463e7a5e579904dd6211a520321035526f7` | MIT |
| SpinaBuilds/goodcode | main | `0d83a959edea3c44ffa92a89348c577fbd2e3f35` | MIT |
| stablyai/orca | main | `9b53e3706d1c6c95840f7706e92dd4f9b506c975` | MIT |
| Tencent/teamai-cli | main | `9d1879839a503565c20de2ee4aa731595ac678c1` | MIT (custom prologue + MIT text) |
| tinyhumansai/openhuman | main | `206a1402743cf1601faaa0ffa5b600c0fd656090` | GPL-3.0 |
| vxcontrol/pentagi | main | `bfe9bf15a5748c71d265cad6c1ef8eab293ce98b` | MIT (plus separate `EULA.md`) |

Classification legend: **already implemented (here)** = PEW 6.4.0 stack has it;
**dependency-available** = installable npm/CLI dependency as-is;
**public API** = reusable protocol/interface, not a Pi extension;
**upstream-contributable** = small patch could land upstream;
**local-adapt** = concept worth porting into this stack, code not reusable;
**redundant** = duplicates PEW 6.4.0 for co-install purposes;
**incompatible** = cannot co-install / wrong host / license block;
**unproven** = present in source but no executed evidence in this audit.

## Summary matrix

| repo | spawn mechanism | Pi extension? | nesting | background | worktree | steer | PEW 6.4.0 verdict |
|---|---|---|---|---|---|---|---|
| tintinweb/pi-subagents | in-process `createAgentSession` | yes (`src/index.ts`) | yes, depth default 2 | yes, pools | yes, `git worktree` temp + branch | yes (`session.steer`) | **redundant + collision-aware**: its own `workflow` stand-down triggers on PEW's `workflow` tool |
| lmn451/pi-subagentura | in-process `createAgentSession` (inMemory) + real `pi` CLI in multiplexer panes | yes (`src/subagent.ts`) | yes, depth default 3 | yes, async jobs | **not found in source** (cwd param only) | interactive-pane only | **incompatible co-install**: registers tool named `workflow`, PEW's exact tool name |
| AgriciDaniel/claude-seo | none (host Task tool) | no (Claude Code plugin) | not found in source | host-provided | not found in source | not found in source | incompatible (no Pi manifest) |
| ArjunKheni/autonomous-software-agency | `subprocess.run(["claude","-p",…])` | no | roster hierarchy in prompts only | no (blocking subprocess) | not found in source | not found in source | incompatible; patterns local-adapt |
| google/elephant-goldfish-model | none (host subagent spawn per persona prompt) | no (multi-host plugin, no Pi runtime) | partition recursion in prompt text | host-provided | not found in source | not found in source | incompatible as runtime; **local-adapt** partition rule |
| iOfficeAI/AionUi | ACP external CLI agents as conversations | no (Electron/web app) | team leader/teammate model | app-managed sessions | SCM display only, not per-agent isolation | chat send-box per conversation | incompatible; ACP is **public API** |
| obra/superpowers | none (Pi extension injects skill text only) | yes, bootstrap-only (`.pi/extensions/superpowers.ts`) | skill procedure only | not found in source | skill (`using-git-worktrees`) procedure only | not found in source | **compatible by design**: explicitly adapts to whatever Pi subagent tool exists |
| SpinaBuilds/goodcode | none (SKILL.md procedure) | no | host-dependent, sequential fallback stated | host-dependent | host-dependent (Cursor row only) | not found in source | **local-adapt** procedure; runtime-agnostic |
| stablyai/orca | external agent CLIs in PTY terminals (`node-pty`) | no (Electron fleet app) | subagent rosters surfaced via hooks | terminal sessions | yes, worktree-first workspaces | terminal input | incompatible as dependency; UI/worktree UX **local-adapt** |
| Tencent/teamai-cli | own workflow engine/drivers over host sessions | no (own CLI harness) | workflow drives + nested steps | workflow engine runs | clone/worktree helpers in workflow drivers | workflow controls | incompatible direct; fan-out limits **local-adapt** |
| tinyhumansai/openhuman | `tokio::spawn` subagent turns in own Rust harness | no | subagent progress events, depth not found | async tasks | not found in source (test literals only) | chat turns | **incompatible: GPL-3.0** + wrong host |
| vxcontrol/pentagi | Go flow service, primary-agent + subtaskers over DB flows | no (server + web UI) | task/subtask hierarchy in DB | flow runs in goroutine | not found in source | `submit_flow_input` tool | incompatible (pentest domain, no Pi) |

---

## 1. tintinweb/pi-subagents @ `3ebbb5f` — `@tintinweb/pi-subagents@0.26.3`, MIT

The only audited repo that is a complete, Pi-native *alternative* to PEW's
orchestration core: same-host in-process sessions, its own dynamic workflow
runtime, nested delegation, scheduling and an event bus. 292 files,
26,632 LOC in `src/**/*.ts`; 146 test-named files (134 `test/*.test.ts` +
`test/e2e/*.e2e.test.ts`), plus `test/perf/*.bench.ts`.

- **Spawn mechanism (tool/session API):** Pi extension (`package.json`
  `pi.extensions: ["./src/index.ts"]`, peer `>=1.1.0` pi-ai/pi-coding-agent/pi-tui).
  Registers tools `Agent`, `SubagentWorkflow`, `get_subagent_result`,
  `steer_subagent` (`src/agent-runner.ts:38-43`, registrations in
  `src/index.ts:1757,2761,3126,3228`). A spawn is an **in-process**
  `createAgentSession(...)` call (`src/agent-runner.ts:1373`) with a
  `SessionManager` that is persistent-by-default or `SessionManager.inMemory()`
  (`:1333-1341`); resume reopens via `SessionManager.open` / `forkFrom`
  (`:863-867`). No subprocess/CLI spawn in `src/`: grep for `child_process|execFile`
  finds only `pi.exec` git calls in `src/worktree.ts`.
- **Agent session creation:** `AgentManager.spawn/spawnAndWait/resume`
  (`src/agent-manager.ts:549,1214,1315`); session options built in
  `runAgent` (`src/agent-runner.ts:1333-1373`) with `DefaultResourceLoader`,
  per-type tool allowlists, excluded own-tool names, optional
  codemode/mcp/tool-search inline extensions, memory blocks, preloaded skills.
- **Role resolution:** built-in types (`src/default-agents.ts`) plus custom
  agents loaded per call from `.pi/agents/*.md` (project, authoritative),
  `.agents/agents/*.md` (workspace, read-only), `$PI_CODING_AGENT_DIR/agents/*.md`
  (global), and pi-package-declared agents (`src/custom-agents.ts:53-57`,
  `src/package-resources.ts`). Type = frontmatter `name:` or filename
  (`custom-agents.ts:71,136`). Frontmatter carries `model`, `thinking`,
  `maxTurns`, tools, background default (`src/types.ts:66-86`).
- **Workflow generation/execution:** model-written JS executed in a
  `node:worker_threads` `Worker` (`src/workflow/runtime.ts:743`,
  `worker-source.ts`); primitives `agent()`, `parallel()`, `pipeline()`,
  `phase()` (`runtime.ts`), JSON-Schema structured output compiled
  pre-spawn (`runtime.ts:465`), saved/parameterised workflows
  (`src/workflow/saved.ts`). This is a second dynamic-workflow engine beside
  PEW's, not a layer on it.
- **Task ownership / parent-child:** every record carries `parentAgentId`,
  `depth` (top-level subagent = 1, `src/agent-manager.ts:320`), `rootSessionId`;
  nested tools are built scoped to one parent instance and refuse records
  not owned by that parent (`src/nested-tools.ts:120-180`). Ownership is
  enforced in code, not prompt text.
- **Parallel/sequential:** tools run parallel calls concurrently; workflow
  `parallel()`/`pipeline()` in the Worker runtime; concurrency caps:
  `maxConcurrent=10` (background pool), `maxConcurrentForeground=0` (unbounded
  foreground), `maxConcurrentNested=10` (`src/settings.ts:19-58,477-479`).
- **Dependency handling:** workflow script sequencing via awaits in Worker
  code; no declarative dependency graph/DAG type found in `src/` — sequencing
  is imperative JS. **not found in source** as a graph construct.
- **Nested delegation:** yes. Children get scoped `Agent`/`get_subagent_result`/
  `steer_subagent` tools (`src/nested-tools.ts:28-42`). Hard ceiling
  `maxSubagentDepth` default **2** (main=0, subagent=1, grandchild=2; 0/1
  disables nesting), set from `subagents.json`, applied to sessions built
  after the change (`nested-tools.ts:31-42`).
- **Background execution:** yes, first-class. `backgroundByDefault: true`
  (Claude-Code semantics, overridable per call/agent file,
  `src/settings.ts:66-80`); background pool with queue (`agent-manager.ts:38-82,1175`);
  a live foreground run can be handed to background mid-run
  (`sendToBackground`, `:1266-1292`); scheduled (cron) spawns via `croner`
  (`src/schedule.ts`, `schedule-store.ts`).
- **Checkpoint/recovery:** persistent session files + reopen/fork resume
  (`agent-runner.ts:863-867`); workflow **journal prefix replay**:
  `resumeFromRunId` replays a journaled prefix and refuses to strand later
  resumes (`src/workflow/journal.ts:29`, `runtime.ts:637-652`); agent-level
  `opts.resume` continues a labelled child conversation (`runtime.ts:491-493,816-845`);
  completion outbox re-delivers undelivered background results at turn end
  (`src/completion-outbox.ts`, `index.ts:1489-1490` `agent_end`/`agent_settled`).
- **Cancellation/timeout:** parent `AbortSignal` wired per record; abort
  cascades transitively to owned children (`agent-manager.ts:719-721,1119-1121`);
  `maxTurns` enforcement = steer once at the limit, hard-abort after grace
  turns (`src/agent-runner.ts:774-796`). **No wall-clock timeout option found
  in `src/types.ts`/`settings.ts`** — the only timeouts are internal
  disposal races (`agent-manager.ts:375-393`).
- **Event contracts:** `pi.events.emit` lifecycle bus — `subagents:created`,
  `started`, `completed`, `failed`, `usage`, `steered`, `compacted`, `ready`,
  `disposed`, `settings_changed`, `scheduler_ready` (`src/index.ts:515-619,764,847,1163,3255-3261,3973`);
  cross-extension RPC on the same bus with per-request reply channels
  (`src/cross-extension-rpc.ts:5-26,151-159`); completion delivered as
  `pi.sendMessage` task notifications (`index.ts:445-481`). Payloads are
  `toSubagentInfo(record)` + full pi `Usage` objects (`src/usage.ts`).
- **Model/effort selection:** `resolveModel` exact `provider/modelId` then
  fuzzy match over auth-configured models (`src/model-resolver.ts:36-48`);
  frontmatter pin beats caller `model:`; optional enabled-model scope
  hard-errors caller-supplied out-of-scope models (`src/model-scope.ts`,
  `settings.ts:91-109`); `thinking` levels mirror pi-ai
  `EXTENDED_THINKING_LEVELS`, clamped by pi to model support
  (`src/types.ts:18-32`); prompt-cache retention setting per spawn
  (`src/cache-retention.ts`).
- **Token/cost accounting:** lifetime accumulator on `message_end`:
  input/output/cacheWrite plus cacheRead and USD `cost` summed from pi's
  priced usage; unpriced models report tokens with cost 0/omitted
  (`src/usage.ts:1-40`). Emitted on `subagents:usage` and in tool results.
- **Worktree isolation:** opt-in per spawn (`isolation: "worktree"` /
  `"off"`): temp `git worktree` created via async `pi.exec` (explicitly not
  `execFileSync`, to avoid serialising the TUI loop), agent cwd remapped to
  the worktree's equivalent subpath, on completion a branch is committed if
  changes exist and the copy is removed; project-wide kill-switch
  `worktreeIsolation` (`src/worktree.ts:1-90`). E2E:
  `test/worktree-isolation-e2e.test.ts`.
- **Context propagation:** `buildParentContext(ctx)` extracts parent
  conversation text for opt-in inheritance (`src/context.ts:16-20`,
  `inheritContext` in `nested-tools.ts:54`); `AsyncLocalStorage` child-session
  context isolates the in-process sessions (`src/child-context.ts`);
  completed background children are re-injected into the parent as a
  follow-up prompt batch (`nested-tools.ts:formatChildCompletions`,
  `agent-runner.ts:738`).
- **UI rendering:** TUI widget, fleet list, agent tree, conversation viewer,
  workflow progress card/menus (`src/ui/*`, 12 files); `/agents` command
  (`index.ts:4064`).
- **Extension compatibility:** designed for co-existence with other
  extensions: child sessions load other extensions selectively (allowlist by
  canonical name/package name, `agent-runner.ts:66-120`), its own tools are
  excluded from children by default. **PEW 6.4.0 overlap is handled
  explicitly:** `src/workflow/collisions.ts` lists foreign workflow tool
  names `{SubagentWorkflow, Workflow, workflow}` (`:47-51`); PEW registers
  exactly `workflow`, so with both installed tintinweb's unpinned default is
  to stand its `SubagentWorkflow` tool down for the session, keeping `Agent`
  fully functional; `workflowsEnabled: true` in `.pi/subagents.json` pins it
  and keeps both orchestrators (with a printed two-orchestrator warning).
  From the PEW side, 6.4.0 already strips tintinweb's
  `agent`/`get_subagent_result`/`steer_subagent` from workflow children
  (`agent-execution.ts:1017,1154`) and names its own tools distinctly
  (`subagents_*`), so there is no tool-name collision except the deliberate
  semantic one (two workflow tools). **Verdict: redundant as a second
  orchestrator beside PEW (already implemented here), dependency-available
  standalone (MIT, npm), upstream-contributable collision pattern.**
- **Test coverage / performance:** 146 test-named files incl. print-mode E2E
  (`test/*-e2e.test.ts`), nested-delegation E2E, steering-scheduling E2E,
  workflow E2E (`test/e2e/workflow.e2e.test.ts`); perf benchmarks exist
  (`test/perf/spawn.bench.ts`, `widget.bench.ts`, `ab.mjs`) but no numbers
  were executed or extracted in this audit — performance overhead **unproven**
  here. Failure handling: startup/session errors typed, partial output
  preserved with status notes (`src/status-note.ts`), fallback model handling
  (`test/fallback-subagent-wiring.test.ts`).
- **Classification:** dependency-available; **redundant** against PEW 6.4.0
  for workflow orchestration; **local-adapt** for the workflow-collision
  stand-down, scoped nested-tool ownership, and steer-then-abort turn limit
  (all three are small, self-contained patterns PEW does not state this way).

## 2. lmn451/pi-subagentura @ `ab0b0a8` — `pi-subagentura@4.5.2`, MIT

The other Pi implementation, and the most divergent: it spawns subagents
*two* ways — in-process ephemeral sessions, and real interactive `pi`
sessions inside terminal-multiplexer panes (tmux/zellij/herdr/cmux/wezterm/rex/orca)
that a human can attach to. 333 files, 44,381 LOC in `src/**/*.ts|tools/*.ts`;
172 test-named files, 17 e2e-named (terminal E2E under `tests/terminal-e2e/`).

- **Spawn mechanism:** Pi extension (`pi.extensions: ["./src/subagent.ts"]`).
  In-process path: `createAgentSession({ sessionManager: SessionManager.inMemory(), … })`
  in `src/helpers.ts:1045-1055`. Interactive path: `node:child_process`
  `execFile/spawn` launching the `pi` CLI inside panes per multiplexer
  (`src/multiplexer-*.ts`, e.g. `multiplexer-herdr.ts:12`,
  `multiplexer-zellij.ts:774`). Tools: `subagent_with_context`,
  `subagent_isolated` (in-process), `subagent_interactive`, `get_subagent_status`,
  `get_subagent_result`, `cancel_subagent`, `prune_subagent_jobs`,
  `cleanup_subagent_artifacts`, `list_available_models`, `workflow`,
  `get_workflow_status`, `get_workflow_result`, `send_interactive_subagent_message`,
  `read_subagent_artifact`, `list_subagent_artifacts` (`src/tools/in-process.ts:592-2192`,
  `src/tools/interactive.ts:548-1685`, `src/workflow-tool.ts:774-1520`).
- **Role resolution:** orchestrator + child-coordination system prompts as
  shipped markdown (`ORCHESTRATOR_*.md`, `CHILD_COORDINATION_SYSTEM_PROMPT.md`),
  `resolve_orchestrator_route` / `list_orchestrator_agents` tools
  (`src/tools/orchestrator-router.ts:186`); agent definitions are prompt
  contracts, spawn is parameterised per call (model, thinking, cwd, tools)
  rather than by per-agent files — no custom-agent `.md` loader found in `src/`.
- **Workflow generation/execution:** own `workflow` tool with imperative
  JS phases calling `agent()`-style worker RPC (`src/workflow-tool.ts`,
  `src/workflow-rpc.ts`, `src/workflow-worker-protocol` tests); in-process
  jobs plus interactive jobs share a completion coordinator/manifest/ledger
  (`src/completion-*.ts`).
- **Task ownership/parent-child:** job records with `parentJobId`, `depth`,
  `rootSessionId` resolved at spawn (`src/tools/in-process.ts:172-183,809-855`);
  lineage bootstrap env `PI_SUBAGENTURA_LINEAGE_BOOTSTRAP` propagates spawn
  tree across processes (`src/spawn-tree-context.ts:30,199-259`); child
  artifact ownership tracked (`src/child-artifact-ownership.ts`).
- **Parallel/sequential:** multiple async jobs fan out; dependents join via
  `completionPolicy: "group"` + `completionGroupId` (coordinated completion
  resumes the parent when all group members are terminal,
  `in-process.ts:619-629`); workflow phases sequence imperatively.
- **Dependency handling:** completion groups encode join dependencies;
  no general DAG scheduler found in `src/` — dependencies are group/phase
  barriers, not a graph executable.
- **Nested delegation:** yes, capped. `SUBAGENTURA_MAX_ORCHESTRATION_DEPTH`
  env/flag, **default 3**; over-deep spawns are refused with a structured
  depth-limit result and the child is told to do the work itself
  (`in-process.ts:439,629,736-739`; `src/settings.ts:60,131-147`).
- **Background execution:** in-process jobs are async by default
  (`async: true` default, `jobId` returned immediately, `in-process.ts:619-642`);
  interactive jobs live in panes until cancelled/pruned. No cron/scheduling
  found in `src/`.
- **Checkpoint/recovery:** in-process sessions are `inMemory()` — **no
  cross-restart session recovery for that path** (`helpers.ts:1046`).
  Interactive pane sessions persist as long as the pane process lives and
  are re-attachable; job/artifact state is on disk under per-cwd artifact
  trees (`cleanup_subagent_artifacts`, `rehydrate.ts`). Workflow resume
  semantics: not found in source (no journal/replay module comparable to
  tintinweb's; `src/workflow-jobs.ts` tracks jobs, not replay).
- **Cancellation/timeout:** `cancel_subagent` aborts the job's session and
  **cascades to all descendants** (`cascadeChildAborts`, `helpers.ts:1110-1115`);
  cancellation snapshots capture partial output/tool state
  (`src/cancellation-snapshots.ts`); parent-session shutdown cancels pending
  async registrations (`in-process.ts:385-406`). `get_subagent_result`
  wait `timeoutMs` (default 30s) **only stops the wait, explicitly does not
  cancel the job** (`in-process.ts:1552-1555,1675-1724`). No per-run
  wall-clock kill timeout found.
- **Steering/messaging:** interactive path only — `send_interactive_subagent_message`
  writes to the pane (`interactive.ts:1210`); the in-process path has
  status/result polling but **no steer tool found in source**.
- **Event contracts:** own completion manifests/notifications and telemetry
  pipeline (`src/notifications.ts`, `src/telemetry*.ts`, completion ledger);
  **no `pi.events.emit` lifecycle bus found** in `src/` (only a
  `pi-extension-settings:register` emit, `src/settings.ts:104-105`). Consumers
  must use its tools or artifact files.
- **Model/effort selection:** per-call `model` + `thinkingLevel`
  (`off|minimal|low|medium|high|xhigh|max`) params (`in-process.ts:124-126,606-611`);
  provider-less model names qualified with the parent provider; parent model
  is the default (`:800-808`); `list_available_models` exposes auth-configured
  models. No model-scope allowlist found.
- **Token/cost accounting:** per-job usage (tokens, turns, active tool) in
  live status and result summaries (`src/usage.ts`, `helpers.ts:1117-1130`);
  **USD cost accounting not found in source**.
- **Worktree isolation:** **not found in source.** Spawns take a `cwd`
  parameter only (`in-process.ts:703,781`); interactive panes run in the
  caller's cwd. No `git worktree` creation in `src/`.
- **Context propagation:** `subagent_with_context` vs `subagent_isolated`
  split (with-context inherits parent context; isolated does not,
  `in-process.ts:592,1036`); lineage env bootstrap carries depth/ownership
  into child processes (`spawn-tree-context.ts`); model-visible guidance is
  injected per tool (`src/tool-guidance.ts`).
- **UI rendering:** artifact/status rendering in tool results
  (`src/rendering.ts`, `artifact-read-rendering.ts`), workflow tree UI and
  picker UIs (`src/workflow-tree-ui.ts`, `workflow-picker-ui.ts`),
  interactive supervisor UI (`interactive-supervisor-ui.ts`); multiplexer
  panes are the primary live surface.
- **Extension compatibility / PEW 6.4.0:** **direct tool-name collision.**
  subagentura registers a tool named **`workflow`** (`src/workflow-tool.ts:775`)
  — the exact name PEW 6.4.0 registers (`INTERNAL_WORKFLOW_TOOLS`). Pi tool
  registration is first-wins and silent (the property tintinweb's
  `collisions.ts` documents), so co-installing both yields one shadowed
  workflow tool with no diagnostic either side emits. It also registers
  `get_subagent_result`, the same name tintinweb uses. Its remaining tools
  (`subagent_*`, `get_workflow_*`) do not collide with PEW's `subagents_*`.
  **Verdict: incompatible as a co-installed workflow provider; standalone it
  is dependency-available (MIT).** Its attachable-pane supervision and
  completion-group joins are **local-adapt** candidates; the rest is
  **redundant** against PEW's `subagents_*` manager + `workflow` runtime.
- **Tests/performance:** 148 `tests/*.test.ts` incl. terminal E2E harnesses
  for tmux/zellij/herdr/cmux (`tests/terminal-e2e/`, package scripts
  `test:tmux|zellij|herdr|cmux`), mutation config (stryker). No benchmark
  files found. Failure handling: typed spawn-failure stages with telemetry
  (`in-process.ts:242-261`), structured terminal reasons (timeout/turn/error).

## 3. AgriciDaniel/claude-seo @ `b209a09` — Claude Code plugin, MIT (633 files; 206 test-named Python tests, 0 e2e)

- **Spawn/session/roles:** no runtime code spawns anything. It ships 20
  subagent definitions as markdown with Claude Code frontmatter
  (`agents/seo-*.md`, e.g. `agents/seo-flow.md:1-7`:
  `model: sonnet`, `maxTurns: 15`, `tools: Read, WebFetch, Glob, Grep`) and
  29 skills; the host's Task tool performs spawning. `.claude-plugin/plugin.json`
  declares the plugin for Claude Code only; there is **no root `package.json`
  and no Pi extension manifest**.
- **Nesting/background/worktree/steering/events/model:** model per agent
  file (frontmatter) is the only selection mechanism; `maxTurns` is the only
  bound. Nesting limits, background pool, worktree placement, steering,
  lifecycle events, token/cost accounting: **not found in source** (no such
  code exists). Parent-child = orchestrator skill (`skills/seo/`) instructing
  the model to dispatch specialists; ownership is prompt-level.
- **Workflow/dependencies:** skill procedures sequence specialists
  imperatively; no executable workflow graph.
- **Tests/perf:** 206 Python test files under `tests/` (URL safety, report
  validation, installer containment); no e2e. No perf evidence found.
- **Failure handling:** Python scripts raise/validate; agent-level failure
  semantics belong to the host, not this repo.
- **PEW 6.4.0 compatibility:** incompatible (wrong host; nothing to load).
  The agent-file frontmatter shape (`model`, `maxTurns`, tool allowlist) is
  **local-adapt** only — tintinweb already implements the Pi-side equivalent.
- **Classification:** incompatible (host), local-adapt (frontmatter pattern,
  already covered here).

## 4. ArjunKheni/autonomous-software-agency @ `b107d2b` — Python agency, MIT (997 files)

- **Spawn mechanism:** synchronous subprocess: `run_agent()` shells out to
  `["claude","-p",prompt,"--output-format","json","--max-turns",…,"--allowedTools",…]`
  with a scrubbed environment (only PATH/HOME/ANTHROPIC_* pass; Bash tool
  forbidden for agents) (`orchestrator/llm.py:14-72`). Alternative backends:
  direct provider HTTP chat (OpenAI-compatible) and a deterministic mock.
  No Pi API use anywhere.
- **Roles/ownership:** 100+ role files `.claude/agents/<id>.md` with
  `reports_to` chain-of-command in frontmatter/prompt (e.g. `sup-vp.md`);
  `lib/agents.js` exports the roster to 15+ host formats (Claude Code,
  Copilot, Codex `.toml`, OpenCode `mode: subagent`, Cursor rules, et al.).
  Ownership = org chart in generated prompts; the Python pipeline assigns
  stages explicitly.
- **Workflow/parallel/background:** daily pipeline stages run sequentially
  in `run_daily.py`; no background job model (blocking `subprocess.run`),
  no fan-out executor found — parallelism, if any, is host-side. Nesting:
  prompt-level VP→lead→worker split, no runtime depth cap found.
- **Model/effort/cost:** provider router with quota classification and
  failover to the next provider mid-task (`orchestrator/providers.py:1-60`:
  anthropic→gemini→openrouter→groq→mistral→github→ollama), per-stage model
  override env `AGENCY_MODEL_<NAME>`, cost parsed from Claude CLI JSON
  `total_cost_usd` + token usage (`llm.py:52-72`). Timeout default 900s per
  agent call (`llm.py:65`). No thinking/effort parameter found.
- **Worktree/steering/events/checkpoint:** not found in source (cwd is a
  plain project dir; handoffs are file-protocol blocks `fileproto.py`).
  Ledger/state files under `data/` give restart visibility, not session resume.
- **Tests:** 7 Python test modules under `tests/` incl.
  `test_pipeline_e2e.py` (the 1 e2e-named file); no perf evidence.
- **PEW compatibility:** incompatible (no Pi surface). Local-adapt:
  provider quota classification + failover chain and roster export to many
  agent-file formats.
- **Classification:** incompatible; local-adapt (router/failover, scrubbed-env
  subprocess pattern is the *opposite* of in-process sessions, so adapt the
  classification logic only).

## 5. google/elephant-goldfish-model @ `449cda0` — governance plugin pack, Apache-2.0 (317 files; 55 test-named, 0 e2e)

- **Spawn/roles:** persona prompts only. `agents/bootstrap_orchestrator.md`
  instructs the host model to partition directory trees and "spawn worker
  subagents"; execution modes are prompt rules: parallel swarm for >5
  directories, direct root execution for ≤5 (`bootstrap_orchestrator.md:26-31`).
  Same agent set duplicated per host (`.claude-plugin/agents/`,
  `.cursor-plugin/agents/`, `com.github.copilot/agents/*.agent.md`, `adapters/`).
  No code spawns sessions; no Pi extension (no root `package.json` `pi` key).
- **All runtime dimensions** (nesting caps, background, worktree, steering,
  cancellation, events, model selection, cost, checkpoint): **not found in
  source** — deliberately prompt-only; "recursive partitioning" is prose.
- **Tests:** Python unit tests over docs/style/conformance
  (`tests/unit/test_style_and_boundaries.py` etc.), no e2e, no perf.
- **PEW compatibility:** incompatible as a runtime; the >5-directory
  partition threshold and docs-only scope guard are **local-adapt** prompt
  rules. License Apache-2.0 is compatible if adapted.
- **Classification:** incompatible (no runtime); local-adapt (partition rule).

## 6. iOfficeAI/AionUi @ `e108b6b` — Electron/web multi-agent app, Apache-2.0 (2,347 files; 556 test-named, 212 e2e)

- **Spawn mechanism:** the app launches external agent CLIs and talks to
  them over **ACP** (`@agentclientprotocol/sdk`, conversation platform
  `packages/desktop/src/renderer/pages/conversation/platforms/acp/`);
  `child_process.spawn` is used for its own backend/browser helpers
  (`packages/web-host/src/backend-launcher.ts:690`), not for Pi sessions.
- **Roles/ownership:** teams feature — leader + teammates
  (`packages/desktop/src/common/types/team/teamTypes.ts:8,64-70`:
  `TeammateRole = 'leader'|'teammate'`, `leader_assistant_id`, persisted
  permission mode inherited by newly spawned assistants, IPC spawn events
  `:193`, mailbox/self-wake drain comments `:177`). Parent-child is a team
  membership model in the app DB, not nested tool calls.
- **Parallel/background/steering:** each assistant is a persistent
  conversation the user can send messages to (steering = chat input); agent
  processes run as app-managed sessions. Nesting/depth caps: not found in
  source. Cancellation/timeout semantics: app-level stop via conversation
  lifecycle; no per-agent abort contract found in the searched paths.
- **Worktree:** source-control UI *discovers and displays* linked worktrees
  (`SourceControl/scmRepoTree.ts`, `is_worktree`/`worktree_of` flags); no
  per-agent worktree creation found — placement is the user's workspace.
- **Model/cost/events:** per-assistant model + `cli_path` config
  (`teamTypes.ts:50`); cost/usage not central (no token ledger found in
  searched paths). Events are Electron IPC, not a public event bus.
- **Tests:** large Vitest unit suite + Playwright e2e (`tests/e2e/specs/*`,
  incl. team specs); strongest e2e presence in this group after orca.
- **PEW compatibility:** incompatible (separate Electron app; no Pi
  extension). ACP is a **public API**: relevant as an interop protocol if a
  future ticket wants external-CLI agents under PEW supervision, but nothing
  here is dependency-available inside Pi.
- **Classification:** incompatible; public API (ACP) noted, unproven for Pi use.

## 7. obra/superpowers @ `22f0b46` — skills framework + Pi bootstrap, MIT (236 files; 66 test-named, 0 e2e-named)

- **Spawn mechanism:** **none in code.** The Pi extension
  (`.pi/extensions/superpowers.ts`, declared in `package.json` `pi.extensions`)
  only injects the `using-superpowers` skill text into the `context` event on
  `session_start`/`session_compact`. Its own Pi tool-mapping string states the
  contract explicitly: *"Pi does not ship a standard subagent tool. If a
  subagent tool such as `subagent` from `pi-subagents` is available, use it
  for Superpowers subagent workflows. If no subagent tool is available, do
  the work in this session or explain the missing capability instead of
  inventing `Task` calls."*
- **Workflow/roles:** two skill procedures carry the semantics —
  `skills/dispatching-parallel-agents/` (independent tasks → parallel
  subagents, one per problem domain) and
  `skills/subagent-driven-development/` (fresh subagent per task + two-stage
  review, fix loops, `references/resuming.md`). Worktree isolation exists as
  the `using-git-worktrees` skill procedure, not code.
- **All runtime dimensions** (depth caps, background pools, steering,
  cancellation, events, cost, checkpoints beyond skill-level "resuming"
  prose): **not found in source** — by design; the host subagent tool owns them.
- **Tests:** shell test suites per skill (`tests/*/test-*.sh`) plus
  `tests/pi/test-pi-extension.mjs` covering the bootstrap injection; no e2e.
- **PEW 6.4.0 compatibility:** compatible by construction — it adapts to any
  Pi subagent provider (tintinweb's `Agent`, PEW's `agent()`/`subagents_run`,
  or none). No tool-name collisions (registers no tools). As a *mechanism*
  it is redundant (pure prompt procedure); as a skills library it is
  **dependency-available** and orthogonal to PEW.
- **Classification:** dependency-available (skills), redundant (as delegation
  mechanism), unproven (subagent quality depends entirely on the host tool).

## 8. SpinaBuilds/goodcode @ `0d83a95` — single SKILL.md, MIT (7 files, 0 tests)

- The entire repo is `SKILL.md` + `PRP.md` + `references/`. It defines a
  host-adapter table (Claude Code `Agent`/`Workflow`, Codex subagents,
  Cursor background agents *git-worktree isolated*, OpenCode/OpenHands,
  and a **sequential multi-pass fallback when no spawn mechanism exists**),
  model tiering by prose (orchestrator/worker/baseline tiers), a
  pipeline-vs-barrier fan-out rule, adversarial verification, and a
  loop-until-dry (K≥2 dry rounds) stopping rule.
- Runtime dimensions (session API, depth caps, cancellation, events, cost
  accounting, checkpoints): **not found in source** — there is no code.
  It states this itself: *"A skill cannot orchestrate by itself; it instructs
  the model to call the host's spawn tool"*, and warns deterministic
  guarantees degrade to instructions on model-driven hosts.
- **PEW compatibility:** runtime-agnostic; the skill would drive PEW's
  `workflow`/`agent()` or tintinweb's `Agent` unchanged. Its
  verify-until-dry + completeness-critic procedure is **local-adapt** material
  for this stack's review phases (conceptually already present in this repo's
  judgment-day discipline, so partially redundant here).
- **Classification:** local-adapt (procedure only); unproven (no executable
  evidence possible).

## 9. stablyai/orca @ `9b53e3706d1c` — Electron fleet app, MIT (~44.6k files in clone incl. fixtures; 6,300 test-named, 469 e2e-named)

Audited SHA differs from the inventory (`7238ddf` → `9b53e37`): the default
branch moved between inventory collection and this audit; numbers above are
from the clone audited here.

- **Spawn mechanism:** external agent CLIs launched into PTY terminals
  (`node-pty` throughout `src/main/windows/windows-pty-job.ts`,
  `src/shared/shell/launch/agents/`); structured agent-session RPC contracts
  under `src/shared/rpc-contract/agent-launch/` and `agent-session/`.
  Agent identity/catalogs/discovery in `src/shared/agent-session/agent-discovery/`.
  No Pi `createAgentSession` use in the app path — agents are *external
  processes in terminals* that Orca supervises (hooks publish rosters;
  shed subagent rosters on the wire, `src/wsl-guest/agent-hooks/publication/...:13`).
- **Worktree placement:** worktree-first UX — dedicated worktree model,
  git-worktree helpers and renderer slices (`src/shared/git/worktrees/`,
  `src/shared/worktree/`, `src/renderer/src/store/slices/worktrees/`):
  one workspace/worktree per agent terminal is the core layout, the exact
  placement model PEW/tintinweb implement programmatically.
- **Roles/parallel/steering:** agent catalog with per-agent launch settings
  (`src/renderer/src/runtime/agent-launch-settings/`); steering = terminal
  input to the supervised CLI; fleet overview in the renderer. Depth caps,
  cancellation contracts, token/cost ledger: agent-usage surfaces exist
  (`src/shared/agent-usage/`) but no per-spawn budget contract comparable to
  PEW's was found in the searched paths — state as not found rather than guess.
- **Events:** internal RPC contracts + hook-envelope publication; not a Pi
  extension event bus.
- **Tests:** very large in-tree test corpus (test files co-located under
  `src/`, Playwright configs under `tests/`); counts above are mechanically
  derived and include fixture-adjacent files.
- **PEW compatibility:** incompatible (standalone Electron app, own process
  model). Worktree-per-agent placement and supervised-external-CLI UX are
  **local-adapt** references only.
- **Classification:** incompatible; local-adapt (UX/placement patterns).

## 10. Tencent/teamai-cli @ `9d18798` — own CLI harness + workflow engine, MIT (2,959 files; 1,372 test-named, 335 e2e-named)

- **Spawn/session:** a full standalone agent CLI. Its workflow engine
  (`src/workflow/engine.ts`, `drivers/`, `fleet/`, `fan-out.ts`) runs steps
  over host sessions; `AgentSession.find(ref, {subagents: true})` locates
  subagent sessions (`src/workflow/steps/prompt.ts:217`). Not a Pi extension:
  no `pi` manifest key; it *deploys* agent definitions into other hosts'
  agent dirs (`src/builtin-agents.ts` copies `teamai-recall.md` into
  `~/.claude/agents/` etc. on `teamai pull`, with collision protection).
- **Workflow/parallel/dependencies:** declarative workflow drivers with
  `for_each` + `max_parallel` fan-out limits (`engine.ts:1151`,
  `describe.ts:158`), step-model selection (`step-model.ts`), delivery
  ledger (`delivery-ledger.ts`), limits/admission modules. This is the
  most PEW-like *engine* in the non-Pi set, but closed inside its own CLI.
- **Roles:** team agent files rendered per host format
  (`src/resources/agent-format.ts`); builtin subagent `teamai-recall`.
- **Background/checkpoint/cancel:** engine run records and cache modules
  (`src/workflow/cache.ts`, `records.ts`) provide run visibility; exact
  resume/cancel contracts were not traced end-to-end in this audit —
  **unproven/not found** per-dimension rather than guessed.
- **Model/cost:** per-step model choice among a tool's configured models
  (`confined-place.ts:379`); workspace-level config, no Pi model runtime.
- **Worktree:** workflow clone/place helpers exist (`src/workflow/clone.ts`,
  `confined-place.ts`); per-agent git-worktree isolation contract not
  confirmed from source read here.
- **Tests:** Vitest unit + dedicated e2e config (`vitest.e2e.config.ts`,
  335 e2e-named files). No perf numbers extracted.
- **PEW compatibility:** incompatible direct (separate harness). Fan-out
  limits (`max_parallel` admission) and the delivery ledger are
  **local-adapt** concepts already largely covered by PEW budgets/retention.
- **Classification:** incompatible; local-adapt (engine concepts), unproven
  (resume/cancel semantics not verified in source detail).

## 11. tinyhumansai/openhuman @ `206a140` — Rust/Tauri harness, GPL-3.0 (7,735 files; 2,992 test-named, 211 e2e-named)

- **Spawn/session:** own Rust agent runtime; subagent turns run as spawned
  async tasks (`tokio::spawn`, `ctx.spawn(forward_system_turn_subagents(...))`
  in `crates/openhuman-core/src/web_chat/ops/system_turn.rs:120`) with
  `CoreContext::propagate` carrying task-local context across spawns
  (`crates/openhuman-core/src/web_chat/suggestions.rs:88`).
- **Events/ownership:** progress pipeline emits typed subagent events —
  test-asserted event name `subagent_spawned`
  (`crates/openhuman-core/src/web_chat/progress_tests.rs:608`,
  `progress_subagent.rs` module) — feeding its TUI/web-chat presentation
  (`crates/openhuman-tui/src/event_view.rs`).
- **Parallel/nesting/background:** async task model implies parallel
  subagent turns, but a depth cap or pool limit was **not found in source**
  in the searched paths; channel-ops comments note `spawn_subagent` tasks
  deliberately drop certain context (`ops/channel_ops.rs:140`).
- **Worktree/model/cost/checkpoint:** worktree mentions are UI/test
  literals only (`turn_close_tests.rs`); **no per-agent worktree isolation
  found in source**. Model routing and token accounting live in its own
  core crates and were not traced to a per-spawn contract here.
- **Tests:** extensive Rust inline tests + `tests/*_e2e.rs` integration
  files; no perf evidence extracted.
- **PEW compatibility:** incompatible twice over — separate Rust harness,
  and **GPL-3.0 license blocks code reuse** in this MIT stack (concepts
  only, no copying).
- **Classification:** incompatible (license + host).

## 12. vxcontrol/pentagi @ `bfe9bf1` — Go pentest-agent server, MIT + EULA (1,781 files; 495 test-named, 136 e2e-named)

- **Spawn/session:** server-side flow execution. `FlowService.CreateFlow`
  (`backend/pkg/server/services/flows.go:330-374`) creates a DB flow run by
  a primary agent with subtaskers; tool exposure is mediated by
  `flowToolsExecutor` (`backend/pkg/tools/tools.go`), including flow-control
  tools `get_flow_status`, `stop_flow`, `submit_flow_input`,
  `wait_flow_completion`, `patch_flow_subtasks` (asserted in
  `tools_test.go:672-692`). Execution runs under `context` values with
  `WithTimeout`/`WithCancel` in the tool layer (`terminal.go:263`,
  `flow_manager.go:585`).
- **Ownership/dependencies:** flows → tasks → subtasks hierarchy persisted
  in SQL (`backend/sqlc/models/flows.sql`); subtask patching via
  `patch_flow_subtasks` is the dependency-rewrite surface. Nesting beyond
  task/subtask: not found as a delegation-depth construct.
- **Background/cancel:** flow runs execute asynchronously server-side
  (goroutine in `tools.go:706`); timeout is a *flow budget* patched via API
  (`flows.go:531-536` `ReportFlow` with timeout budget).
- **Steering:** `submit_flow_input` — user/agent input injected into a
  running flow; the closest analogue to steering in the non-Pi set.
- **Model/cost:** provider abstraction (`backend/pkg/providers/provider/agents.go`);
  per-flow provider selection at creation. Token/cost ledger: not found as
  a per-agent accounting contract in the searched paths (agent logs exist,
  `agentlogs.go`).
- **Worktree/events/UI:** no worktree isolation found in source. Events are
  GraphQL/websocket server surfaces + web frontend; tests include frontend
  Playwright-style e2e (`frontend/e2e/`, 136 e2e-named incl. docker-compose
  e2e) and Go unit tests.
- **PEW compatibility:** incompatible (domain server, no Pi surface).
  The durable flow/task/subtask DB model is a **local-adapt** reference for
  supervision state, already covered here by PEW run stores.
- **Classification:** incompatible; local-adapt (durable hierarchy concept only).

---

## Cross-cutting conclusions for #285

1. **Only tintinweb and subagentura compete on Pi's own session API.**
   Everything else in the group either delegates spawning to a host
   (claude-seo, egm, superpowers, goodcode), shells out to external CLIs
   (agency, AionUi, orca), or is a self-contained runtime (teamai-cli,
   openhuman, pentagi). None of those 10 can be a Pi dependency; at most
   their patterns (quota failover, ACP, fan-out admission, partition
   thresholds, worktree-first UX) are local-adapt/public-API notes.
2. **tintinweb is the only co-install-aware competitor.** Its
   `decideWorkflowCollision` stand-down (foreign names incl. exact
   `workflow`) was written for precisely the PEW co-install case, and PEW
   6.4.0 reciprocally strips tintinweb tool names from its children. A
   co-install today yields: PEW `workflow` active, tintinweb `Agent` +
   nested/background/steering fully active, tintinweb `SubagentWorkflow`
   stood down unless pinned. That is a *supported* configuration in both
   codebases — classification: redundant (workflow engine), dependency-available
   (the `Agent` tool surface), local-adapt (collision policy, scoped nested
   ownership, turn-limit steer-then-abort).
3. **subagentura is a hard collision, not a compatible neighbour.** Its
   tool is named `workflow`, identical to PEW 6.4.0's; pi's first-wins
   silent registration means one workflow tool silently shadows the other.
   It also lacks worktree isolation and in-process steering, and its
   in-process sessions are inMemory (no restart recovery), but its
   multiplexer-pane interactive sessions and completion groups have no
   equivalent in PEW or tintinweb — those two ideas are the local-adapt core.
4. **Already implemented (here) covers most of both Pi implementations:**
   in-process `createAgentSession` spawning, per-role model/thinking
   selection, worktree placement, background runs with completion delivery,
   structured output, usage accounting, nested-tool scoping, and durable
   subagent records all exist in PEW 6.4.0 (`workflow`, `subagents_*`,
   agent-execution). Neither Pi repo is needed as a dependency for any
   capability in the #285 dimension list; tintinweb's scheduling (cron) and
   subagentura's attachable panes are the only capabilities with no PEW
   equivalent found in source.
5. **License:** all Pi-relevant repos are MIT except AionUi/EGM
   (Apache-2.0, compatible) and openhuman (**GPL-3.0 — incompatible** for
   code reuse in this MIT stack). pentagi is MIT but ships an additional
   `EULA.md`; treat its terms as unreviewed for reuse.
6. **Not verified in this audit:** no test suite was run, no perf benchmark
   was executed (tintinweb's `test/perf` benches exist but produced no
   numbers here), and teamai-cli/openhuman per-dimension contracts marked
   "not found/unproven" above would need a second pass if those repos ever
   become candidate dependencies — they are not candidates today.
