# ORCH-01/02 synthesis: workflow-first comparative audit (#284, #285)

Sources: `starred-inventory.md` (578 starred, 82 relevant), `audit-gentle.md`,
`audit-subagents.md`, `audit-taskbus-herdsman-beacon.md`, `audit-core-dynamics.md`.
All audits are source-only; no test suite was run and no README claim was used as
evidence. "Here" = PiWorkflow (`pi-extensible-workflows@6.4.0`) + `pi-ext-roles@0.2.1`
+ this repo's mailbox/worktree/graph layer, with Gentle subagent delegation disabled
by local settings.

## 1. Executive verdict

Current stack already implements the deterministic core: journal/replay background runs,
typed budgets with hard exhaustion, role preparation hooks, mailbox supervision with
evidence binding, branch-policy worktrees, and an advisory execution-graph projection.
Largest genuine gaps for workflow-first enforcement: (1) delegation triggers elsewhere are
prompt-only and nothing here mechanically proves a ticket ran via workflow+role+worktree+
independent review before closure; (2) dependencies are `await`/pipeline order or advisory
readiness, never an executing typed-edge scheduler; (3) no explicit nesting-depth limit exists
in the current stack, only concurrency/budget bounds; (4) no cross-process event/wire contract
(PiWorkflow events are in-process, mailbox events are files, Herdr is polled); (5) task-level
recovery is master-discretion, not automatic resume, and none of the failure modes is
failure-injection-verified. Sandbox isolation and measured orchestration overhead are also absent.
Highest-leverage reuse candidate: Herdsman's records-over-hints ownership/depth re-verification
at launch (`boadij/pi-herdsman@b737c1a`), local-adapted into the ORCH-05 launch/closure gates.

## 2. Comparison matrix

Legend (short SHA = audited default-branch HEAD): current = `vekexasia/pi-extensible-workflows@a8c3e73`
+ `darkrei08/pi-herdr-orchestration@2883ffc` (worktree) + `pi-ext-roles@0.2.1`; gentle =
`Gentleman-Programming/gentle-shell@60adce7` (+ `gentle-ai@00e3c72` installer);
tintinweb = `tintinweb/pi-subagents@3ebbb5f`; subagentura = `lmn451/pi-subagentura@ab0b0a8`;
taskbus = `Moonhalf383/pi-taskbus@d40e9b2`; herdsman = `boadij/pi-herdsman@b737c1a`;
beacon = `Asymptote-Labs/agent-beacon@96c6554`; core-ext = Sandcastle@e6ec1e2 / AG-UI@e7a89e1 /
Rustrak@245f93c / herdr-sessions@0579927; skill/ext = the 10 non-Pi-runtime subagent-group repos
and Loopy/autoresearch/SoL-Pi. Cells cite the audited source; "not in source" = searched, absent.

| Dimension | Current stack | Gentle Shell | tintinweb | subagentura | Taskbus | Herdsman | Beacon | Core-ext / Sandcastle+AG-UI | Skill-only & external hosts |
|---|---|---|---|---|---|---|---|---|---|
| Delegation | `agent()` in script, `types.ts:243`; repo adds hooks only (`workflow-autostart.mjs`) | `subagent_run`, `gentle-agents.ts:3461-3517` | `Agent` tool, `agent-runner.ts:38-43`, `index.ts:1757` | `subagent_*` tools, `tools/in-process.ts:592-2192` | No spawner; model-only `task_run` gateway, `src/index.ts` | `delegate_agent`/`delegate_work`, mailbox bootstrap (`agent-controller.ts`) | Not in source; observer-only, handlers return undefined (`beacon.ts`) | Sandcastle: one CLI per iteration, `AgentProvider.ts`; AG-UI: not in source | Host Task tool only, e.g. `claude-seo@b209a09 agents/seo-flow.md:1-7` |
| Session creation | `createAgentSession`, `agent-execution.ts:487`; lease `session-lease.ts` | `pi --mode rpc` child, `agents-runner.ts:448-469,989ff` | In-process `createAgentSession`, `agent-runner.ts:1373` | In-process `inMemory()` `helpers.ts:1045-1055`; CLI in multiplexer panes `multiplexer-herdr.ts:12` | Not in source (lives in host session) | Real `pi` in Herdr pane, handshake-verified (`herdr.ts`) | Reads existing session only (`beacon.ts` `getSessionId()`) | Sandcastle: CLI subprocess in sandbox, `SessionStore.ts` | `claude -p` subprocess (`autonomous-software-agency@b107d2b llm.py:14-72`) or none |
| Role resolution | Not in PEW core; `pi-ext-roles` preparation hook + preflight (`capability-preflight.mjs`) | `.md` frontmatter, precedence builtin &lt; agent-home &lt; project, `agents-config.ts:197-223,232-240` | `.pi/agents/*.md` etc., `custom-agents.ts:53-57`, `types.ts:66-86` | Prompt contracts + router tool `orchestrator-router.ts:186`; no `.md` loader found | Not in source | Agent definitions frontmatter (`agent-definitions.ts`), binding verified at launch | Not in source; harness name recorded only | Sandcastle: provider factories, no roles (`AgentProvider.ts`) | Frontmatter per host; agency `reports_to` org chart (`.claude/agents/*.md`) |
| Workflow gen/exec | Authored JS + frozen `LaunchSnapshot`, `validation.ts`; catalog `defineWorkflowFunction` | No engine; model tool calls into capped queue, `agents-runner.ts:874-881`; `orchestrator-tracking.md:7` forbids a harness | Worker JS `agent/parallel/pipeline/phase`, `workflow/runtime.ts:743` | Own `workflow` tool + worker RPC, `workflow-tool.ts:774ff` | No engine; `availableWork()` advisory only (`model.ts`) | No DAG engine; LLM owner sequences (`supervision.ts`) | Not in source | Sandcastle: imperative TS loop, no DAG; AG-UI: presentation events only | Prose procedures (Loopy `SKILL.md`, superpowers skills); no executable graph |
| Ownership | `ownership.json` per run (`paths.ts`); mailbox single-writer lock (`lock.mjs`, this repo) | `parentSessionId`, `agents-protocol.ts:158`; per-session store | `parentAgentId/rootSessionId`, scoped tools refuse foreign records, `nested-tools.ts:120-180` | `parentJobId/depth/rootSessionId`, `in-process.ts:172-183`; lineage env `spawn-tree-context.ts:30` | Session-local journal; active-leaf mutation lock (`model.ts` `assertUnlocked`) | `ProjectAssignment` records + locks, `supervision.ts`; re-verified at launch | `session.id/cwd` only; no owner field | Sandcastle: one sandbox+worktree per run (`createSandbox`) | Prompt-level org chart only (agency); no runtime owner |
| Parent-child | `AgentIdentity{structuralPath,parentBreadcrumb}`, direct-parent scoping `agent-execution.ts:1545,1580` | One level: parent session → RPC child (`agents-runner.ts:292`) | Tree records, `depth` top=1, `agent-manager.ts:320` | Job tree across processes (`spawn-tree-context.ts:199-259`) | `BranchTask.childIds/LeafTask.parentId`; split only (`model.ts`) | Chief→Manager→Lead→Agent→sub-Agent (`supervision.ts`) | Schema `parent_span_id` only; Pi plugin does not populate it | Sandcastle: iterations are siblings; `forkSession` forks session not agents | Roster hierarchy in prompts (agency); mailbox: master/worker only, no parent field |
| Parallel/seq | `parallel()/pipeline()`; fair scheduler 1-16, default 8/run (`host.ts:135`) | Queue, `max_concurrency` default 5, `agents-config.ts:123,366` | Caps `maxConcurrent=10` bg, nested=10, `settings.ts:19-58` | Async jobs fan out; group joins (`in-process.ts:619-629`) | `task_manage` sequential; parallel in-turn calls via attribution roots (`attribution.ts`) | Parallel panes by default; sequence = owner await | N/A; ordering = timestamp + per-writer sequence (`event.go`) | Sandcastle: sequential iterations; parallel = concurrent `run()` by caller code | Host-dependent (claude-seo, goodcode `SKILL.md` sequential fallback) |
| Dependencies | Implicit `await`/pipeline order; graph-supervisor `waits-for` readiness is advisory, never executes (this repo) | Not in source; prompt text only | Imperative awaits in Worker; no DAG type found (`runtime.ts`) | Completion-group barriers `in-process.ts:619-629`; no DAG scheduler found | Typed strict/soft edges + certainty/dirty propagation + cycle check (`model.ts`) — strongest found | Not in source as typed edges; briefs/awaits only | Not in source | Sandcastle/AG-UI: not in source | Not in source (skill procedures sequence specialists) |
| Nesting | No max-depth constant found; bounded by concurrency + `agentLaunches` budget only | Mechanically banned: `GENTLE_PI_AGENTS_CHILD=1`, `agents-runner.ts:292`, `gentle-agents.ts:335-339` | Yes, default depth 2, `nested-tools.ts:31-42` | Yes, default depth 3, `in-process.ts:439`, `settings.ts:60` | Nested calls inherit attribution; subagent internals not attributed (`attribution.ts`, `index.ts`) | Yes, default `maxAgentDepth=2`, recomputed from records (`config.ts`) | Not in source on Pi path | Sandcastle: provider-internal subagents only tracked (`listClaudeSubagentSessionsInSandbox`) | Prompt recursion only (elephant-goldfish partition prose) |
| Background | Default background; delivery `attached/pending/delivered` (`host-delivery.ts`); widget max 10 rows | Policy chain project>global>env>default-on, `background-subagents-policy.ts:89-139,124` | `backgroundByDefault`, pool+queue, cron spawns (`settings.ts:66-80`, `schedule.ts`) | Async default `in-process.ts:619-642`; pane jobs persist; no cron found | Not in source; idle-paused `setTimeout` countdowns only | Core feature: unattended panes, leases, inbox drain (`supervision.ts`) | Collector long-lived; Pi events fire-and-forget spawn (`beacon.ts`) | Sandcastle: awaited Effects, no bg registry; AG-UI: transport bindings, no store | Host-provided (claude-seo); none (agency blocking subprocess) |
| Checkpoint/recovery | Journal structural-path replay + snapshot (`store.ts`); `RESUME_INCOMPATIBLE` on drift. Mailbox: evidence only, no task replay (this repo) | Restore reconciles in-flight to `failed`, `gentle-agents.ts:2374-2389`; `continue` resumes finished only `:3593-3615` | Journal prefix replay `workflow/journal.ts:29`, `runtime.ts:637-652`; completion outbox redelivery | `inMemory()` = no restart recovery `helpers.ts:1046`; panes re-attachable; workflow replay not found | Journal envelopes + WAL sidecar, snapshot/50 revs (`recovery.ts`, `TaskStore.restore`) | Mailbox v5 + `recoverRuntimes`, session resume (`mailbox.ts`) | Offline collector cursor over session JSONL (`pisession/collect.go`) | Sandcastle: session resume/fork `SessionStore.ts`; AG-UI: snapshot = wire format only | Host session persistence consumed by herdr-sessions/ccsessions readers |
| Cancellation/timeout | `timeoutMs` (null=unbounded), `cancelTree` cascade, `budget_exhausted` distinct terminal (`types.ts`, `budget.ts`) | Cancel aborts (`agents-runner.ts:781-791`); stall watchdog 4min/30min `agents-config.ts:120-121`; legacy `timeout_ms` inert `:358-359` | Abort cascade `agent-manager.ts:719-721`; `maxTurns` steer-then-abort `agent-runner.ts:774-796`; no wall-clock timeout found | Cascade `helpers.ts:1110-1115`; wait `timeoutMs` stops wait, not job, `in-process.ts:1552-1555` | `budgetSeconds` expiry blocks admission, does not abort running tool (`model.ts`) | `stop_agent` cascade abandons; steer cooperative, ack≠settled (`agent-controller.ts`) | 2,000ms spawn cap then event dropped (`beacon.ts` `sendTimeoutMs`) | Sandcastle: idle 600s + grace 60s, `raceAbortSignal` — richest found | Agency: 900s/call `llm.py:65`; others host-defined |
| Events | `workflow:*` typed set `types.ts:18-28`, in-process only; mailbox `events.jsonl` file (this repo) | Typed deltas `agents-protocol.ts:23-110`; `gentle-agents.result` bus `gentle-agents.ts:99-101` | `pi.events.emit` lifecycle bus `index.ts:515-619` + cross-extension RPC `cross-extension-rpc.ts:5-26` | No `pi.events` bus found; manifests/notifications (`notifications.ts`) | 21-type internal union journaled (`model.ts`); no external bus | Mailbox v5 typed records + receipts, size limits (`supervision.ts`, `mailbox.ts`) | 7 Pi events → normalized `Event 1.0`/`TraceBundleV1` (`beacon.ts`, `trace.go`) | AG-UI: ~35-type frozen union `spec/1.0/schema.json`; Rustrak: ingest envelope, server-owned | Internal/file formats only; no bus (pentagi GraphQL/WS server surface) |
| Model/effort | Alias resolvers + thinking `off..max`; roles: thinking rides `provider/model:thinking` (pi-ext-roles) | Chain profile→definition→default→session `agents-config.ts:518-531`; fallback+cooldown `agents-runner.ts:1130-1169` | `resolveModel` exact+fuzzy `model-resolver.ts:36-48`; frontmatter pin beats caller | Per-call `model`+`thinkingLevel`, `in-process.ts:124-126,606-611` | Model: not in source; "effort" = executed leaf-call count (`attribution.ts`) | Per-definition/override with allowlist (`agent-model-overrides.ts`); mismatch fails startup | Captures `provider/id` only (`beacon.ts`) | Sandcastle: per-provider factory defaults (`DEFAULT_MODEL`) | Frontmatter model/maxTurns (claude-seo `seo-flow.md:1-7`) |
| Accounting | Enforced: `AgentAccounting` + budget dims tokens/costUsd/durationMs/agentLaunches, hard throw (`budget.ts`) | Per-event tokens/cost, breakdown at settle (`agents-protocol.ts:483-491`); reporting, no gate | Lifetime USD cost from priced usage (`usage.ts:1-40`) | Tokens/turns per job (`usage.ts`); USD cost not found | `usage: undefined` by design (`src/index.ts`); host aggregates | `collectSessionUsage` tokens+`cost.total` rollup (`agent-controller.ts`); no enforcement found | `GenAIUsageInfo.cost_usd` only when runtime reported it (`pkg/asymptoteobserve`) | Sandcastle: `IterationUsage` parsed, accounting only; AG-UI: not in source | Agency: `total_cost_usd` parsed `llm.py:52-72`; most: not in source |
| Worktree isolation | `withWorktree(name,cb)` scoped+inherited; this repo `worktree-factory.mjs` enforces `dev` branch policy | Selection only, same-clone verified (`session-worktree-registry.ts:40-50`); no `worktree add` found | Opt-in temp worktree+branch commit, `worktree.ts:1-90` | Not in source; `cwd` param only `in-process.ts:703` | Not in source | Herdr worktree topology + gated `remove_worktree`/`integrate_branch` (`git-worktree.ts`) | `cwd` field only; never creates/scopes | Sandcastle: provider matrix (Docker/Podman/bwrap/seatbelt/cloud) + branch strategies — deepest found | Skill procedure only (`using-git-worktrees`); Orca: worktree-first workspace UX (external app) |
| Context | Frozen prepared config per launch; content-addressed `evidence()` digests survive resume | Prompt+`context` appended `gentle-agents.ts:2678ff`; child context stripped `child-context.ts:13-26` | `buildParentContext` opt-in `context.ts:16-20`; ALS isolation `child-context.ts` | `with_context` vs `isolated` split `in-process.ts:592,1036` | `<taskbus>` system section every turn (`index.ts`); ancestor inheritance structural | Mailbox brief (size-limited) + file handoff (`mailbox.ts`) | Captures, never propagates (`beacon.ts`) | Sandcastle: prompt args + host↔sandbox session transfer; SoL-Pi: lossless archive/recall (inverse direction) | Skill-text injection only (superpowers Pi bootstrap) |
| UI | Bg widget, `/workflow` picker, `/agents`, trajectory server; this repo: `/orch` + Herdr panes | Widget card `gentle-agents.ts:2572-2576`, rows `agents-widget.ts:8-11`; 400ms coalesce `:1167-1175` | Widget/fleet/tree/viewer `src/ui/*`; `/agents` `index.ts:4064` | Pane is the surface; `workflow-tree-ui.ts`, supervisor UI | `setWidget("taskbus")` tree overlay (`view.ts`) | Status widget + pane presentation tokens (`presentation.ts`) | Go dashboard lenses; Pi renders nothing | Sandcastle: Clack CLI display; Rustrak: React dashboard (2nd surface) | Host TUI / Electron apps (AionUi, Orca); Loopy static site |
| Compatibility | PEW subpath exports + peers `>=0.99.0` (`package.json`); repo hard-depends on registry resolution | Self-disables next to legacy `pi-subagents-j0k3r`, `gentle-agents.ts:343-358,795-800` | Intentional stand-down vs PEW `workflow`, `workflow/collisions.ts:47-51`; PEW strips its tools `agent-execution.ts:1017,1154` | Registers tool `workflow` (`workflow-tool.ts:775`) = PEW's exact name → silent first-wins shadow; incompatible co-install | Peers `*`; needs `executeTool`/loadouts; model-only tools unsupported without adapter (`index.ts`) | Boundary: must not co-schedule in a run (`docs/pi-herdsman-boundary.md`); pins Herdr 0.9.5 (`package.json`) | Single dependency-free file for jiti install (`beacon.ts`); peer `*` | Sandcastle: plain npm lib, Pi is 1 of 6 providers; AG-UI: no Pi packaging, needs producer adapter | No Pi manifest (host plugins/apps); superpowers Pi bootstrap registers no tools, compatible by design |
| Tests | PEW 99 files, Herdr e2e env-gated/skipped; this repo 39 + Rust, no e2e dir. Counted, not run | gentle-ai 1,377 Go files; gentle-shell 662 test files. Counted, not run | 146 test-named incl. e2e + perf benches. Counted, not run | 172 incl. terminal e2e (tmux/zellij/herdr/cmux) | 14 unit files; no e2e found | 64 files, large units + live-runtime smokes | 1,021 Go + 47 TS + 30 spec; Pi plugin = 1 test file | Sandcastle 159; AG-UI 879 by audit count (spec harness+SDK) | claude-seo 206 py; AionUi 212 e2e-named; goodcode 0 |
| Overhead | Bench code, no recorded results (`bench/*.mjs`); journal rewrites per transition (`store.ts`) | Backstop "20-40% less, ~30% faster" comment only, `context-backstop.ts:11-13`; no data file — unproven | `test/perf/*.bench.ts` exists; no numbers executed — unproven | No bench files found | `structuredClone` per transition (`model.ts`); no bench found — unmeasured | No bench found; FS-watch/polling structural | ≤2s/event worst case stated (`beacon.ts`); Go perf ratchet elsewhere; no Pi e2e measurement | Rustrak ingest bench harness; Sandcastle/AG-UI: no agent-overhead numbers | Unproven/not in source for all skill-only repos |
| Failure handling | Typed `WorkflowError` codes (27); refuse resume on drift (`RESUME_INCOMPATIBLE`) | Closed error taxonomy `agents-protocol.ts:63-75`; fallback chains `agents-runner.ts:1130-1169`; malformed policy → off | Typed spawn errors; partial output kept (`status-note.ts`) | Typed spawn stages `in-process.ts:242-261`; cancellation snapshots | Clone-first; persist failure blocks all tools until recover (`model.ts`, `recovery.ts`) | Quarantine, typed diagnostics, bounded retries w/ cancel (`supervision.ts`) | Fail-open: log+swallow, EPIPE handled (`beacon.ts`) | Sandcastle: typed `SandboxError` (`errors.ts`); Rustrak: spool 503 backpressure | Host-defined (skill repos); agency quota failover `providers.py:1-60` |
| License | PEW: MIT declared, **no LICENSE file**, gh null — ambiguous. This repo: MIT | MIT (both repos) | MIT | MIT | MIT | Apache-2.0 | MIT | Sandcastle/AG-UI: MIT; Rustrak: **AGPL-3.0** incompatible | openhuman: **GPL-3.0** incompatible; pentagi: MIT + unreviewed `EULA.md`; rest MIT/Apache-2.0 |

## 3. Capability classification rollup

| Capability | Class | Justification (one line) |
|---|---|---|
| Deterministic workflow runtime, journal/replay, enforced budgets (PEW) | implemented here | Installed 6.4.0 is the only delegation path per boundary doc. |
| Role resolution via `pi-ext-roles` hook (PEW + this repo preflight) | implemented here | Installed 0.2.1, verified by `capability-preflight.mjs`. |
| Mailbox supervision, evidence binding, worktree branch policy, graph projection (this repo) | implemented here | `worktree-factory.mjs`, `execution-graph.mjs`, mailbox locks. |
| tintinweb `Agent` toolset standalone (MIT npm) | dependency | Installable as-is; redundant beside PEW but usable alone. |
| gentle-ai installer + review contracts v1/v2 | dependency | Already consumed; Pi runtime value arrives via `npm:gentle-pi`. |
| Beacon normalized `Event 1.0`/`TraceBundleV1` schema + derived IDs | public API | Importable Go package / copyable schema; cheapest interop surface. |
| AG-UI frozen event schema + conformance fixtures | public API | Spec + SDKs exist; no PiWorkflow producer, adapter needed. |
| AionUi ACP agent protocol | public API | Wire protocol for external CLIs; nothing Pi-local to install. |
| Pi RPC usage/`agent_settled` lifecycle semantics | public API | Pi's own surfaces; gentle-shell is a two-sided reference implementation. |
| PEW missing `LICENSE` file behind MIT declaration | upstream | One-file upstream fix; do not vendor around it. |
| tintinweb workflow-collision stand-down pattern | upstream | Generic co-install policy PEW/other extensions could share upstream. |
| Herdsman boundary-doc inaccuracies (see §5 G6) | upstream | Doc lives here; Herdsman-side naming needs clarification, not code. |
| Measured context backstop (150k/15%, throttled, one notice/crossing) | local adapt | ~100 lines, `getContextUsage()`-based (`context-backstop.ts:38-48`); savings claim unproven. |
| Writer admission: allowed-surfaces + disjointness + Spec/Risk gates | local adapt | Hard rejects here are prompt-only; port idea to workflow admission. |
| Fail-closed attributed policy resolver (malformed→off, source returned) | local adapt | Pure resolver, no Pi imports (`background-subagents-policy.ts:5-11`). |
| Herdsman durable ownership + depth re-verification at launch | local adapt | Records-over-env-hints with typed refusals; mirror in dispatch preflight. |
| Taskbus strict/soft deps, certainty/dirty/refresh semantics | local adapt | Best-specified dep model found; store is session-bound, semantics portable. |
| Sandcastle sandbox provider matrix + idle-timeout discipline | local adapt | Fills container gap; library itself bypasses PEW (Effect, own launch path). |
| Loopy loop schema/design rules; autoresearch metric-gated loop | local adapt | Portable workflow patterns; no engine to adopt. |
| Coalesced/digest-memoised rendering (400ms, 1s tick only while running) | local adapt | Pattern transfers; gentle-shell chrome itself is redundant here. |
| tintinweb scoped nested-tool ownership; steer-then-abort turn limit | local adapt | Small self-contained patterns PEW does not state this way. |
| subagentura attachable multiplexer panes + completion-group joins | local adapt | No PEW equivalent; pane supervision via Herdr already partially covers it. |
| Full gentle-shell runner/tool family as dependency | incompatible | One-level-only, no deps graph, no worktree creation, locally disabled. |
| Nested-delegation ban (`GENTLE_PI_AGENTS_CHILD`) as default | incompatible | Contradicts nested-workflow requirement; safety reference only. |
| subagentura co-installed beside PEW | incompatible | Exact `workflow` tool-name collision, silent shadowing. |
| Herdsman fleet as co-scheduler in an active run | incompatible | Boundary doc: one task, one execution owner; separate ids/panes only. |
| openhuman code reuse; Rustrak as dependency | incompatible | GPL-3.0 / AGPL-3.0 against MIT distribution. |
| autoresearch autonomous commit/revert; Loopy Loop Library | incompatible | Violates master-owned worktree/commit and issue/PR surface. |
| tintinweb/subagentura workflow engines beside PEW | redundant | Second dynamic-workflow engine; PEW `workflow` already covers it. |
| Taskbus/herdr-sessions/ccsessions UIs beside Herdr+mailbox | redundant | Inspection surfaces duplicate execution-graph/Herdr panes. |
| Performance claims (gentle backstop %, tintinweb benches, PEW bench code) | unproven | Harnesses/code exist; no recorded results in any audited source. |
| Taskbus granularity-confidence efficacy; SoL-Pi reducer quality | unproven | Mechanisms present, benefit never measured against this stack. |
| teamai-cli resume/cancel contracts; openhuman per-spawn contracts | unproven | Not traced end-to-end in audit; not candidates today. |

## 4. Gentle Shell deep findings

### 4.1 Delegation enforcement (three layers; only two are mechanical)

1. **Prompt text (advisory).** `assets/orchestrator.md` is injected into the primary
   session only (`extensions/gentle-ai.ts:13207-13329`, predicate `:13210`, delivery
   `:13329`). Mandatory language is conditional: "each mechanism turns on only when its
   own trigger condition truly holds… no trigger holds by default"
   (`assets/orchestrator.md:39`, backstop `:41-47`); "executing past a fired trigger
   inline is a routing defect" (`assets/orchestrator-delegation.md:18`). Nothing detects
   a fired trigger with inline execution. Full-delegation mode is a prompt variant
   (`assets/orchestrator-full-delegation.md:1`), selected per prompt
   (`gentle-ai.ts:13295-13300`). gentle-ai side is the same pattern in embedded assets
   (`generic/orchestrator.md:49,53-64`; 150k backstop "advisory… not mechanically
   observed", `:60`).
2. **Runtime admission gates (mechanical rejects on launches the model makes).** Writers
   (`gentle-ai-worker`, `worker`, `jd-fix-agent`) rejected without valid
   `## Allowed edit surfaces` (`lib/bounded-writer-admission.ts:10,12-26,47-82`, restated
   `gentle-agents.ts:3463`); below backstop, organic writers need `Spec: odd/tasks/<f>.md,
   T<n>` (or 2+ disjoint writers in one message), verifier needs Spec or `Risk: item N`.
   Disjointness enforced at admission and rechecked at dequeue, keyed by realpath worktree
   root (`agents-runner.ts:683-688`, `writer-surfaces.ts:115-118,154-161`). Backstop is
   measured: `min(150_000, 15% of window)`, throttled 5s, one notice per crossing
   (`lib/context-backstop.ts:14-18,38-48,62-82`, injected `gentle-ai.ts:13452-13461`).
3. **Settings gate decides mode, not whether** (see 4.3). The only installer-side hard
   mechanism is removing retired packages at install (`gentle-ai adapter.go:49-64`).

### 4.2 Lifecycle / settled-state semantics

States `queued → running ⇄ waiting → completed|failed|cancelled|timed_out`
(`lib/agents-protocol.ts:9-21`); `waiting` on child ASK (`:591,603-604`). `agent_end`
only records candidate result/step (`:597-600`) — Pi fires it per attempt and may retry.
Settlement happens only on `AGENT_SETTLED` (`lib/agents-runner.ts:1439-1445`): error→
failed (after fallback), result→completed, neither→failed; child exit before settle =
failed (`:1677,1707`). Then one bounded drain (`:1493-1506`) and stdin-close with
SIGTERM→SIGKILL (`:1520-1551`). Parent mirrors it: messages kept until settled for
fallback, `agent_settled` is "the final idle boundary after retries"
(`gentle-agents.ts:2073-2115`; stated to the model in
`assets/orchestrator-full-delegation-card.md:54`). Terminality is derived from Pi's
no-more-retries point, implemented in two places that must agree — the reference
semantics for any Pi-runtime completion detection here.

### 4.3 Background policy

Resolver `lib/background-subagents-policy.ts:89-139`: project file > global file > env
`GENTLE_PI_BACKGROUND_SUBAGENTS` > default **`on`** (`:124`). Strict schema decode
(`:42-68`); present-but-malformed fails closed to **off**, attributed to that file, no
fall-through (`:80-83,117-119,125-138`); deciding source returned (`:22-33`). One-time
migration rewrites legacy global `off`→`on`, marker-guarded (`:191-214,175-179`). Only
user-initiated writers (`gentle-ai.ts:14225-14226`). Runtime: mode-less `subagent_run`
resolves background iff policy on and parent not single-shot (`gentle-agents.ts:717-725`);
`pi -p`/`--mode json` parents rejected (`:705-709`). Prompt carries one status line
(`gentle-ai.ts:886-891`). Not durable: "running ones are stopped when pi exits… never
claimed as recovered" (`orchestrator-full-delegation-card.md:59`).

### 4.4 Rendering / event sources

Surfaces: agents card above editor (`setWidget("gentle-agents")`,
`gentle-agents.ts:2572-2576`; rows model·effort·tokens·cost·elapsed
`lib/agents-widget.ts:8-11,52-57,66-74`), fullscreen rail via `sidebarPart` (`:2569-2576`),
overlays `/gentle:agents|jobs` (`ctx.ui.custom`, `:2456ff,3624-3658`), RPC string-array
push (`:3734-3756`), per-session `agent-status/v1` JSON file. Pipeline: child RPC lines →
`normalizeRpcEvent` (`agents-protocol.ts:422-508`) → `TaskStore` deltas → listeners.
Refresh is push, coalesced: summary immediate (`:2546-2553`), deltas one frame/400ms
(`:139,1167-1175`), 1s clock tick only while a task is unfinished (`:1180-1199`), rail
digest-memoised (`:2657-2665`), Herdr/Desktop publishes likewise coalesced (`:915-952`).
Background results wake idle parents as `gentle-agents.result` messages (`:729ff`,
routing `:1689-1763`); delivery retries 3×, stale marked not replayed (`:168-171,1856-1874`).

## 5. Gaps feeding ORCH-03..ORCH-11

1. **G1 → ORCH-03 (#286):** No single machine-readable execution contract links
   ticket→workflow→role→agent→session→worktree→evidence→review→closure; owners are
   scattered (PEW journal, mailbox with **no role field**, Herdr pane ids) and
   machine-verifiable vs advisory is undecided per field.
2. **G2 → ORCH-03 (#286):** No cross-process event/wire contract. PEW `workflow:*` is
   in-process, mailbox is files, Herdr is CLI polling; AG-UI's frozen schema has no
   producer here (see matrix, Events row).
3. **G3 → ORCH-04 (#287):** No per-ticket-type templates declare role chain, alias/effort
   policy, or depth/concurrency/budget caps; current stack has **no nesting-depth limit**
   (gentle bans it; tintinweb/subagentura/Herdsman cap at 2/3/2), and Model Fit alias
   degradation is still unanswered upstream.
4. **G4 → ORCH-05 (#288):** Workflow-first is not mechanically enforced. Capability
   preflight checks hook *existence*, not that closure rows came from a real workflow
   run + resolved role + isolated worktree + independent review; inline fallback and
   duplicate execution on restart/retry are not hard-rejected. Gentle's admission gates
   (§4.1 layer 2) and Herdsman's launch re-verification are the local-adapt patterns.
5. **G5 → ORCH-06 (#289):** Taskbus interop gaps: attribution is in-process only
   (`attribution.ts`), cross-session ownership absent (session-journal store), and
   `begin()` does not hard-reject a second concurrent root on the same leaf — dedup
   relies on advisory `available()` + mutation lock. No adapter scope is yet justified.
6. **G6 → ORCH-07 (#290):** Herdsman/subagents delta unassessed in one table, and the
   boundary doc needs source corrections: `task mailbox collision` is *this repo's*
   mailbox string (`mailbox.mjs`), not Herdsman's; Chief/peer-Leads/remote federation
   and primary tools (`delegate_agent`, `resume_agent`, `stop_agent`, `message_peer`)
   are outside its forbidden list; `remove_worktree` is approval-gated upstream, absolute
   here. tintinweb cron scheduling and subagentura attachable panes have no PEW equivalent.
7. **G7 → ORCH-08 (#291):** No joined native-Pi view (ticket, run ids, agent+role,
   alias+effort, phase/deps, elapsed, tokens/cost, retries, worktree, review, blocker)
   driven only by real events with bounded refresh. Gentle's coalesced push + digest
   memoisation (§4.4) is the pattern; every field needs a cited event source or be cut.
8. **G8 → ORCH-09 (#292):** Recovery is unverified end-to-end: dead worker's mailbox task
   stays `WORKING` with no automatic resume (PEW journal replay covers runs, not tasks);
   crash/restart/quota/timeout/lost-IPC/concurrent-retry modes have no failure-injection
   tests; gentle-style reconcile-to-failed vs PEW replay semantics are not reconciled here.
9. **G9 → ORCH-10 (#293):** Orchestration overhead is unmeasured in **every** audited
   repo (bench code without results: PEW, tintinweb; comment-only claims: gentle).
   No baseline exists for startup, scheduling latency, context duplication, or cost per
   completed+reviewed ticket from which ORCH-04 caps could be derived.
10. **G10 → ORCH-11 (#294):** Ownership split undecided: PEW lacks a `LICENSE` file
    (upstream-contributable), depth caps and typed dep edges are absent upstream
    (local vs upstream undecided), Sandcastle's sandbox matrix must sit behind worker
    dispatch (external tool vs local mechanism), and AG-UI/Rustrak patterns are
    public-API/local-adapt only while their platforms are incompatible.

## 6. Unknowns (not verifiable from source)

- All test counts are file counts only: no suite was executed in any audit; a green
  count proves presence, not passing. PEW's Herdr e2e is env-gated and skips by default.
- Performance: gentle backstop "20-40% less / ~30% faster" (`context-backstop.ts:11-13`),
  tintinweb `test/perf` numbers, PEW bench results, per-child spawn cost (gentle and
  PEW), Taskbus `structuredClone` overhead, Beacon end-to-end Pi latency — none measured.
- Current-stack enforcement is selector/preflight-level and explicitly unverified live
  (`docs/pi-herdsman-boundary.md`); herdr-sessions summarizer fidelity (unmeasured);
  SoL-Pi reducer quality risk (savings counted, quality not); Taskbus granularity-confidence
  efficacy (no evaluation evidence).
- teamai-cli and openhuman per-dimension contracts (resume/cancel, model/cost) were not
  traced end-to-end; entries marked unproven/not found there need a second pass if ever
  becoming candidates (neither is a candidate today).
- PEW license ambiguity: MIT declared in `package.json`, no `LICENSE` file, gh licenseInfo
  null — redistribution terms unverifiable until upstream ships the file.
- pentagi's additional `EULA.md` terms were not reviewed; cross-combination behaviour
  (any candidate + PEW) is unproven for every pairing except the tintinweb/PEW
  stand-down, which is code-verified but not runtime-verified in this audit.
- Beacon records no Pi approval events because Pi exposes no operator-decision hook;
  any supervisor design assuming them would be unverifiable, not just unproven.
- In-process→cross-session transfer of Taskbus attribution and gentle writer surfaces
  is a design claim, not source evidence; both mechanisms are single-process today.
