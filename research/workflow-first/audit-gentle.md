# ORCH-02 comparative audit: gentle group

- Issue: `darkrei08/pi-herdr-orchestration#285` (ORCH-02), group `gentle`
- Method: source audit only. Each repo was cloned with `git clone --depth 1` into `/tmp`
  and read at the audited HEAD; README claims were not used as evidence. No tests were
  run, nothing was installed into the harness, and no files outside this one were written.
- Classification basis: "here" is this project as briefed (deterministic PiWorkflow +
  `pi-ext-roles` roles + Herdr panes/isolated worktrees; local settings disable Gentle
  subagent delegation). Categories: already-implemented-here, dependency-available,
  public-API, upstream-contributable, local-adapt, redundant, incompatible, unproven.

## Audited revisions

| Repo | Default branch | Audited HEAD (full SHA) | Package identity | License (source) |
|---|---|---|---|---|
| `Gentleman-Programming/gentle-ai` | `main` | `00e3c72bbac1aa7ae4b71432d24f772b2fb80a69` | root `package.json` is a stub (`gentleman-ai-installer@1.0.0`, private); the real binary is Go (`go.mod`: module `.../gentle-ai/v5`, go 1.25.10) | MIT (`LICENSE`, Copyright Gentleman Programming) |
| `Gentleman-Programming/gentle-shell` | `main` | `60adce7084e6226b548570e258f5ed75db3668f6` | `gentle-pi@5.3.0` (root `package.json:2`) | MIT (`LICENSE`, Copyright Mario Zechner) |

### How gentle-shell was audited (canonical source)

gentle-shell **is** a Pi package, and it is also a normal git repo. The canonical source
is this repository itself, established from package evidence rather than assumed:

- `package.json:2` names the package `gentle-pi@5.3.0`; `package.json:68ff` declares the
  Pi manifest (`"pi": { "extensions": ["./extensions"], "themes": …, "prompts": …, "skills": … }`).
- `package.json:8` declares the `gentle-shell` bin (`bin/gentle-shell.mjs`, launcher glue
  over `lib/gentle-shell-launcher.ts`, `bin/gentle-shell.mjs:1-6`).
- `package.json:53` (`postinstall: node scripts/install-gentle-ai.mjs`) is the coupling to
  gentle-ai: installing the npm package provisions the gentle-ai binary.

So the audit cloned the GitHub repo at `main@60adce7` and read `extensions/`, `lib/`,
`assets/`, `tests/` directly. The npm tarball (`files:` list, `package.json:21ff`) ships
the same trees; no separate registry-only source was found.

### Relationship between the two repos

gentle-ai is the installer/configurator; gentle-shell (`gentle-pi`) is the Pi runtime.
gentle-ai's Pi adapter installs `npm:gentle-pi` among its managed sources
(`internal/agents/pi/adapter.go:66-71`, install commands `adapter.go:306-312`) and drops
retired companion packages whose replacement ships inside gentle-pi
(`adapter.go:49-64`). For Pi specifically, the orchestrator prompt does **not** come from
gentle-ai's embedded assets: it lives in gentle-shell (`assets/orchestrator.md`) and is
injected by gentle-shell's own `extensions/gentle-ai.ts`. gentle-ai's embedded
`internal/assets/<harness>/orchestrator.md` files serve the non-Pi harnesses.

---

## 1. Gentleman-Programming/gentle-ai — the installer

A Go CLI (`cmd/gentle-ai`) that configures other coding agents (Pi, Claude Code, Cursor,
OpenCode, Codex, …): installs packages, writes agent/skill/persona assets, memory (Engram)
wiring, MCP config, permissions, and an optional bounded review (GGA/native review
contracts). It is not an agent runtime: for Pi it delegates all delegation behaviour to
the installed `gentle-pi` package (above).

### Deep dive: mandatory delegation rules

Exact mechanism: **prompt text in embedded assets, plus an installer-side package swap.**
There is no runtime check, hook, or settings gate in gentle-ai itself for Pi.

- `internal/assets/generic/orchestrator.md:49` — "Use the platform's native bounded
  worker for delegated-direct work."
- `internal/assets/generic/orchestrator.md:53-64` — Delegation Triggers: "Each trigger
  holds only when its condition truly holds, and only then is it mandatory; no trigger
  holds by default, and when in doubt work inline." (evidence-budget, mapping, Write,
  Context, Per-action, Verification rules). The Claude variant is identical in substance
  (`internal/assets/claude/orchestrator.md:49,63-66`).
- `internal/assets/generic/orchestrator.md:60` — the ~150k context backstop is explicitly
  "advisory guidance, not mechanically observed or enforced."
- The only hard mechanism is at install time: the Pi adapter removes
  `npm:pi-subagents-j0k3r` (and `@juicesharp/rpiv-todo`, rpiv ask-user) from settings
  because Gentle Agents ships inside gentle-pi ≥2.5.0 (`adapter.go:49-64`, version gate
  `adapter.go:806-810`).

Enforcement, where it exists at all, is entirely in gentle-shell (section 2).

### Dimensions

| Dimension | Finding in source |
|---|---|
| Delegation mechanism | Prompt text only (embedded per-harness orchestrator assets, above). For Pi: installs `npm:gentle-pi` and lets it own delegation (`adapter.go:66-71`). |
| Agent session creation | Not found in source as a runtime. The installer spawns one-shot generation CLIs (`internal/agentbuilder/engine.go`: `claude --print -p …`, `opencode run …`) to generate skills; no persistent agent sessions. |
| Role resolution | Per-harness asset files (`internal/assets/<harness>/agents/*.md`, e.g. Claude `jd-judge-*`, `review-*`; OpenCode adds `gentle-ai-worker/explore/verify`). Pi role/agent definitions are not shipped by gentle-ai; they are discovered by gentle-shell from `~/.pi/agent/agents|subagents` and `<cwd>/.pi/agents|subagents` (gentle-shell `lib/agents-config.ts:232-240`). gentle-ai's Pi adapter only discovers child `.md` files to overlay CodeGraph MCP config (`adapter.go:196-235`). |
| Workflow generation/execution | Generation: `internal/agentbuilder` one-shot skill generation via external CLIs (`engine.go`). Execution: not found — no workflow/task engine. Review lifecycle is contracted, not executed, by JSON schemas under `contracts/review-integration/v1|v2`. |
| Task ownership | Not found in source (installer state only: `internal/state`, managed-asset ownership/backup). |
| Parent-child relationships | Not found in source. Prompt text says triggers "do not pass these rules to child agents as permission to orchestrate" (`generic/orchestrator.md:55`). |
| Parallel/sequential execution | Not found in source (prompt text speaks of launching parallel units together, `generic/orchestrator.md:61`). |
| Dependency handling | Not found in source. |
| Nested delegation | Not found in source beyond the prompt prohibition above. |
| Background execution | Not found in source for Pi (gentle-shell owns it, §2). `internal/assets/generic/orchestrator.md:114` only advises ending the turn for platform background work. |
| Checkpoint/recovery | Installer-side only: snapshots, backup/rollback, mutation journal (`internal/backup`, `internal/components/mutationjournal`, `internal/shellinstaller/*rollback*`). No agent-task checkpointing. |
| Cancellation/timeout semantics | Installer operations only (bounded downloads/setup steps; `docs/ci-performance.md`). No task cancellation semantics. |
| Event contracts | Review-integration JSON schemas (`contracts/review-integration/v1|v2/schemas/*.json`, capabilities/start/status/consent fixtures) and telemetry schemas (`contracts/telemetry/v1`, `runtime/v1`). These contract the review lifecycle, not subagent tasks. |
| Model/effort selection | Installer writes model-routing config for adapters (e.g. Pi `internal/agents/pi/model_routing.go` validates a `gentle-pi-models` package bin). No per-task model selection at runtime. |
| Token/cost accounting | Telemetry runtime parsers aggregate tokens per harness from transcripts (`internal/telemetry/runtime.go:44-49` input/output/cache/reasoning/total; Claude/Codex/OpenCode parsers). Accounting for the upstream collector, not a per-task budget gate. |
| Worktree isolation | Not found in source. The shell installer provisions a separate gentle-shell home (`~/.gentle-shell/agent`, cf. `adapter.go:444-445`); that is install isolation, not per-task worktrees. |
| Context propagation | Prompt-asset injection per harness (orchestrator/persona/skills written into each agent's config dirs). No runtime context propagation between agents. |
| UI rendering | Installer TUI in Go (`internal/tui/`, Bubble Tea per `go.mod`). No agent/task UI. |
| Extension compatibility | Pi adapter manages `settings.json` packages, retires `pi-mcp-adapter` (Pi ≥0.99 ships built-in MCP, `adapter.go:23-30`), and normalises `npm:gentle-pi` pins. Compatibility is managed by removal, not negotiation. |
| Test coverage | 1,377 `*_test.go` files; `e2e/` holds ~130 files (Dockerfiles per distro, `.mjs` suites, `shell-*.md` specs) plus `e2e/organicruntime` real-agent tests behind the `real_agent_e2e` build tag (CI `organic-runtime-e2e` job, 25m timeout). Counted, not run, in this audit. |
| Performance overhead evidence | `docs/ci-performance.md` is candid: a parallel-jobs benchmark trial "did not establish a successful-CI speedup" (fresh baseline 600s; candidates 581s/617s) and was removed. Installer-overhead evidence only. |
| Failure handling | Fail-closed installer behaviour (snapshot/rollback, malformed-config refusal) throughout `internal/shellinstaller`; typed review envelopes refused rather than invented (assets). No task-level failure semantics. |
| License compatibility | MIT. Compatible with this project's MIT licence. |

---

## 2. Gentleman-Programming/gentle-shell (`gentle-pi`) — the Pi runtime

`extensions/gentle-agents.ts` (3,810 lines) registers the `subagent_*` tool family;
`lib/agents-runner.ts` spawns each subagent as an isolated `pi --mode rpc` child;
`lib/agents-protocol.ts` turns the child's RPC stream into typed task events;
`extensions/gentle-ai.ts` (14,282 lines) injects the orchestrator prompt and owns
policies/commands. Tool names intentionally match the retired `pi-subagents` package
"so prompts, skills, and gentle-ai's delegation rules keep working unchanged"
(`extensions/gentle-agents.ts:91-94`).

### Deep dive: mandatory delegation rules — the exact mechanism

Delegation is enforced in **three layers**, and only the second and third are mechanical:

**Layer 1 — prompt text (semantic triggers, model-enforced).**
`assets/orchestrator.md` is injected into the primary session only, from
`before_agent_start` (`extensions/gentle-ai.ts:13207-13329`: primary-session predicate at
`:13210`, generic workflow resolved per prompt build at `:13286-13300`, delivered via
`appendSystemPromptOnce(event.systemPromptOptions, …)` at `:13329` because pi-claude-bridge
drops handler-returned system prompts, `:13326-13328`). The background-policy placeholder
`{{GENTLE_PI_BACKGROUND_POLICY}}` (`assets/orchestrator.md:49`) is substituted at render
with one status line (`extensions/gentle-ai.ts:886-891`). The mandatory language is:

- `assets/orchestrator.md:39` — "each mechanism turns on only when its own trigger
  condition truly holds, and only then is it mandatory; no trigger holds by default"
  (Ask, Evidence-budget, Verification, Track, Writer, Incident, Context backstop `:41-47`).
- `assets/orchestrator-delegation.md:18` — "executing past a fired trigger inline is a
  routing defect even if the work succeeds" (lazy-loaded delegation card, parent only).

Nothing at runtime detects that a trigger fired and the model stayed inline; this layer
is advisory by construction. Full-delegation mode is a prompt variant, not a gate:
`assets/orchestrator-full-delegation.md:1` ("you never implement… never edit a file
yourself"), selected per-prompt from the session profile (`extensions/gentle-ai.ts:13295-13300`).

**Layer 2 — runtime admission gates (hard rejects on launches the model does make).**

- Writers (`gentle-ai-worker`, `worker`, `jd-fix-agent` — `lib/bounded-writer-admission.ts:10`)
  are rejected without a valid `## Allowed edit surfaces` section of narrow
  repository-relative paths (`bounded-writer-admission.ts:12-26,47-82`); the rule is
  restated in the tool description itself (`extensions/gentle-agents.ts:3463`).
- Below the context backstop, organic writers additionally need a
  `Spec: odd/tasks/<existing>.md, T<n>` task reference (or be 2+ disjoint writers alone
  in one message), and `gentle-ai-verify` needs that or a `Risk: item N` line
  (`extensions/gentle-agents.ts:3463`; `assets/orchestrator-verification.md:18`).
- Disjointness is enforced synchronously at admission and rechecked at dequeue before
  spawn: overlapping live writers throw (`lib/agents-runner.ts:683-688`;
  `lib/writer-surfaces.ts:154-161` — "keyed by the realpath Git worktree root",
  `writer-surfaces.ts:115-118`).
- The context backstop that unlocks the exception is **measured**, not estimated:
  `lib/context-backstop.ts:38-48` — threshold = `min(150_000 tokens, 15% of window)`,
  env-tunable (`:14-18`), sampled at most every 5s, one notice per crossing (`:62-82`),
  injected on tool results (`extensions/gentle-ai.ts:13452-13461`).

**Layer 3 — settings gate + runtime default for background mode.**
See "Background-agent policy" below. This layer decides the *mode* of a launch; it does
not decide *whether* to launch.

### Deep dive: agent lifecycle states and settled-state semantics

Task states (`lib/agents-protocol.ts:9-21`):
`queued → running ⇄ waiting → completed | failed | cancelled | timed_out`
(`FINISHED_STATUSES` = the last four). `waiting` is entered on a child dialog ASK and
left on any non-ASK event (`agents-protocol.ts:591,603-604`).

The critical distinction is **`agent_end` ≠ finished** vs **`agent_settled` = finished**:

- `agent_end` only records the candidate result/error and step label
  (`agents-protocol.ts:597-600`); it does not set a terminal status. Pi fires it per
  attempt and may still retry/compact/queue a follow-up.
- The runner settles **only** on `AGENT_SETTLED` (`lib/agents-runner.ts:1439-1445`):
  error present → `failed` (after model-fallback attempt), result present →
  `completed`, neither → `failed` ("assistant settled without a final report").
  A child that exits before `agent_settled` is `failed`
  ("pi exited with … before agent_settled", `agents-runner.ts:1677,1707`).
- Settlement then grants one bounded drain if the child still runs background jobs
  (`settleOrDrain`, `agents-runner.ts:1493-1506`), then orderly stdin-close with
  SIGTERM→SIGKILL escalation (`:1520-1551`).
- Parent side mirrors this: `agent_end` flushes held content but the last attempt's
  messages are **kept until settled** for orchestrator model fallback, and
  `agent_settled` is "the final idle boundary after retries"
  (`extensions/gentle-agents.ts:2073-2115`). The prompt card states the rule to the
  model verbatim: "A child `agent_end` retains its latest answer but is not completion…
  Treat the task as finished only at `agent_settled`"
  (`assets/orchestrator-full-delegation-card.md:54`).

So "settled" is a property of the Pi run lifecycle (no retry/compaction/follow-up can
follow), and task terminality is derived from it — a sound semantic, implemented in two
places (runner + parent extension) that must agree.

### Deep dive: background-agent policy

Exact mechanism: **settings resolution chain + runtime default + prompt status line.**

- Resolver (`lib/background-subagents-policy.ts:89-139`): first hit wins —
  1. project file `<cwd>/.pi/gentle-ai/background-subagents.json`,
  2. global file `<configHome>/background-subagents.json`,
  3. env `GENTLE_PI_BACKGROUND_SUBAGENTS`,
  4. built-in default **`on`** (`:124`).
  Files are strictly decoded (`schema: gentle-pi.background-subagents/v1`, exactly two
  keys, `:42-68`); a present-but-malformed file **fails closed to `off`** and stays
  attributed to that file rather than falling through (`:80-83,117-119`) — as does an
  unresolvable path (`:125-138`). The deciding source is returned with the policy
  (`:22-33`) so UI can say *why*.
- One-time migration: a global `off` left by the old opt-in default is rewritten to `on`
  exactly once, marker-guarded (`migrateBackgroundSubagentsDefaultOn`, `:191-214`).
- The only writers are user-initiated: `/gentle:background-subagents` and the Desktop
  service (`extensions/gentle-ai.ts:14225-14226` — "Pi automation never toggles it,
  apart from the one-time switch…"). `writeGlobalBackgroundSubagentsPolicy` records the
  marker first so an explicit user `off` is never re-flipped (`:175-179`).
- Runtime default: a `subagent_run` with no explicit/agent mode resolves to `background`
  iff policy is on **and** the parent is not single-shot (`extensions/gentle-agents.ts:717-725`);
  `pi -p` / `--mode json` parents are rejected outright (`:705-709`) because the runtime
  is disposed before any result could arrive. Configured `default_mode` still applies
  when policy is off (`lib/agents-config.ts:356`).
- Prompt rendering: the always-on orchestrator prompt carries one line,
  `Background subagent policy: on|off (capability: ready|absent)`
  (`extensions/gentle-ai.ts:889-890`), where capability is probed from the live tool
  registry first, package-presence second (`:872-884`). The card then instructs: omit
  `mode`, end the turn, resume on the `gentle-agents.result` message, never poll
  (`assets/orchestrator-full-delegation-card.md:49-59`).
- Completion is **not durable execution**: "Finished tasks persist across restarts;
  running ones are stopped when pi exits and must be relaunched, never claimed as
  recovered" (`orchestrator-full-delegation-card.md:59`).

### Deep dive: visual rendering implementation

Components (all Pi TUI surfaces; no web UI for agents in the TUI path):

- **Agents card above the editor** — `ui.setWidget("gentle-agents", …)`
  (`extensions/gentle-agents.ts:2572-2576`), rendering `renderAgentsCard`/
  `renderAgentsSection` (`lib/agents-widget.ts:8-11`: one row per task — glyph, agent,
  summary, right-aligned model · effort · tokens · cost · elapsed). Status glyphs/tomines
  per state (`lib/agents-widget.ts:66-74`). The same card doubles as the fullscreen-rail
  section via `sidebarPart` (`gentle-agents.ts:2569-2576`); shell-level chrome (header,
  shell bar, jobs rail) lives in `extensions/gentle-shell.ts` (e.g. `setWidget(HEADER…)`
  `:3038`, shell bar component `:497ff`).
- **Overlays** — `/gentle:agents` and `/gentle:jobs` via `ctx.ui.custom`
  (`gentle-agents.ts:2456ff,3624-3658`); row click opens the overlay, `o` opens the
  transcript in `$EDITOR` (`:3655-3657`).
- **Desktop/RPC/headless** — in interactive-RPC hosts the same state is pushed as
  `setWidget` string arrays (`gentle-agents.ts:3734-3756`); a per-session JSON status
  file (`gentle-shell.agent-status/v1`, `docs/agent-status.md`) serves terminal tools
  without Herdr or a socket.

Event sources and refresh model (push, coalesced — no polling):

- The runner streams child RPC JSON lines → `normalizeRpcEvent`
  (`lib/agents-protocol.ts:422-508`) → `TaskStore` deltas → per-task/summary listeners.
- Summary changes render immediately (`store.subscribeSummary`, `gentle-agents.ts:2546-2553`);
  per-delta renders go through `requestRender`, coalesced to one frame per 400ms
  (`RENDER_COALESCE_MS`, `:139,1167-1175`) "so a chatty child cannot flood the terminal".
- A 1s clock tick runs **only while a task is unfinished** (`:1180-1199`); the rail
  memoises on a digest that includes the clock second only in that case, so an idle or
  finished card never forces a rebuild every second (`:2657-2665`).
- Activity publishes (Herdr/Desktop) are likewise coalesced (`:915-952`).

### Dimensions

| Dimension | Finding in source |
|---|---|
| Delegation mechanism | `subagent_run` tool (`extensions/gentle-agents.ts:3461-3517`) plus `status/result/list_tasks/reply/cancel/send_message/continue/list_agents` (`:3530-3615`, `3454-3459`). Model-issued; admission-gated (§2 deep dive). |
| Agent session creation | One `pi --mode rpc` child process per task, spawned with `--session-dir`, optional `--session <resume>`, `--model provider/id:thinking`, `--tools`, `--append-system-prompt` (`lib/agents-runner.ts:448-469,989ff`). Host never runs subagent work on the TUI thread (`agents-runner.ts:24-27`). |
| Role resolution | Markdown agent definitions with YAML frontmatter (`name, description, model, thinking/effort, mode/subagent_mode, tools`) parsed in `lib/agents-config.ts:197-223`; discovery precedence: builtin package dirs < agent-home `agents/` < `subagents/` < project `.pi/agents/` < `.pi/subagents/` (`:232-240,314-318`); later directory wins by name. Package-owned definitions ship in `assets/agents/` (`gentle-ai-explore/worker/verify`, `jd-*`, `review-*`). |
| Workflow generation/execution | No general workflow engine and no DAG execution found. Execution is model-issued tool calls into a concurrency-capped queue (`lib/agents-runner.ts:874-881`); orchestration order lives in prompt text (ODD steps/triggers). Only one shipped `assets/chains/4r-review.chain.md`; `prompts/` contains a single skill-creation template. `assets/orchestrator-tracking.md:7` explicitly: "do not introduce an ODD CLI, specialized agent, or execution harness." |
| Task ownership | `TaskRecord.parentSessionId` (`lib/agents-protocol.ts:158`); store lists per session (`gentle-agents.ts:1045`); cross-session (foreign) tasks are read/messaged via a session-transport presence registry with per-message human consent (`:3400-3451`); desktop cancel rechecks `parentSessionId` (`:1451`). |
| Parent-child relationships | Strictly one level in the runner: parent session → child RPC process. Child→parent channel is a bounded IPC (`subagent_parent_message`, notification/query, `gentle-agents.ts:414-430`), with query timeout 120s (`lib/agents-messaging.ts:10`). |
| Parallel/sequential | Parallel via queue + `max_concurrency` (default 5, `lib/agents-config.ts:123,366`); excess tasks wait `queued`. Sequential behaviour is the model's choice (launch order/waiting for results); the prompt requires simultaneous launch for parallel writers (`assets/orchestrator-writer.md:7`). |
| Dependency handling | **Not found in source as a mechanism.** No `dependsOn`/DAG in runner/protocol/config. Dependencies are handled only textually ("a delivery that depends on another is not independent", prompt) and by the model sequencing launches; work descriptors (`area/topic/tags/refs`, `gentle-agents.ts:297-311`) are non-authoritative metadata, "not child context… No nested tasks" (`:299`). |
| Nested delegation | Prohibited mechanically: children run with `GENTLE_PI_AGENTS_CHILD=1` (`lib/agents-runner.ts:292`), under which the agents extension registers no `subagent_*` tools — only parent messaging and (opt-in) background-job tools (`extensions/gentle-agents.ts:335-339,775-788`). Agent prompts repeat the ban (`assets/agents/gentle-ai-worker.md:17,53`). Children also get orchestrator context blocks stripped (`extensions/child-context.ts:13-26`) and a destructive-command guard (`extensions/child-safety.ts:13-24`). |
| Background execution | Policy-gated default (deep dive above). Task-mode results return inline; background results arrive as one `gentle-agents.result` custom message per task and wake an idle parent (`gentle-agents.ts:99,729ff`; delivery routing `:1689-1763`). Background dialogs are auto-cancelled except path-consent confirms (`lib/agents-runner.ts:1451-1468`). |
| Checkpoint/recovery | Launch-time persistence: a task hits disk immediately so abrupt parent death leaves a record (`gentle-agents.ts:1209-1217`); finished tasks persist once after child exit (`:1201-1207`), history capped (default 200, `lib/agents-config.ts:124`). On restore, in-flight records are reconciled to `failed` ("interrupted: parent process terminated…", `:2374-2389`) — **recovery is reconciliation, not resumption**. `subagent_continue` resumes a *finished* task in its own session file (`:3593-3615`). |
| Cancellation/timeout semantics | `subagent_cancel` → queued: removed+`cancelled`; live: abort-stop (`lib/agents-runner.ts:781-791`); `cancelAll` on session shutdown (`gentle-agents.ts:3799`). Protest by silence, not deadline: stall watchdog default 4min idle / 30min in-tool, renewable (`lib/agents-config.ts:120-121,352-364`; `agents-runner.ts:1097-1123`); verifier total budget default 60min then verdict-demand + grace → `timed_out` (`agents-config.ts:122`; `agents-runner.ts:860-872`). Legacy `timeout_ms` is accepted but inert (`agents-config.ts:358-359`). |
| Event contracts | Typed delta protocol `lib/agents-protocol.ts:23-110` (text/thinking/tool/turn/agent_end/agent_settled/error/ask/note/usage/response_observation); closed terminal-error categories (`:63-75`) classified from provider text (`:239-248`). Bus channels: `gentle-agents.result/.message/.stale-*` (`gentle-agents.ts:99-101,137-138`), Herdr desktop tasks/jobs, Desktop RPC services, session-presence files, `agent-status/v1` JSON. Steer/interrupt are RPC verbs (`agents-runner.ts:805-846`). |
| Model/effort selection | Resolution chain profile → definition → config default → inherited session model (`lib/agents-config.ts:518-531`; `lib/agent-model-resolution.ts:51-80`), with repository profile pins replacing `modelProfiles` wholesale (`agent-model-resolution.ts:47-57`). Prompt forbids passing `model` to generic subagents unless the user asks (`assets/orchestrator-delegation.md:46`). Fallback chains with cooldown exist (`lib/agents-runner.ts:1130-1169`, applied at settle `:1442`). |
| Token/cost accounting | Per-event usage accumulated on the record (`agents-protocol.ts:483-491,607-608`: `tokens`, `cost`); final-assistant breakdown (input/output/cache/reasoning) released only at settle (`:131-142,179-180`); shown per-row in the card and summed in the rail (`lib/agents-widget.ts:52-57`). No budget/quota gate found — accounting is reporting, not stopping (the verifier budget is time, not tokens). |
| Worktree isolation | Selection, not creation: `workspace_root` must be an existing canonical worktree in the **same clone** (Git `--git-common-dir` identity, `lib/session-worktree-registry.ts:40-50,161`); `repository_root` selects an independent repo and needs interactive session-scoped consent (`gentle-agents.ts:2727,3472-3473`). Registration persists as a session entry (`SESSION_WORKTREE_ENTRY`, `session-worktree-registry.ts:6`). **No `git worktree add` in `lib/` or `extensions/`** — provisioning a per-task worktree is not found in source (only scratch-clone cleanup recognises `worktree add`, `lib/session-scratch.ts:417,515`). Same-worktree parallel writers are instead kept apart by surface disjointness. |
| Context propagation | Task prompt + optional `context` appended (`gentle-agents.ts:2678ff,3468-3470`); agent body via `--append-system-prompt` (`agents-runner.ts:464-468`); `## Skills to load before work` paths passed by the parent and read by the child (prompt contract, `assets/orchestrator-skills.md`); child context files filtered to drop parent-only orchestrator blocks (`extensions/child-context.ts:6-10`); `work` descriptor explicitly not child context (`gentle-agents.ts:299`). No automatic parent-context inheritance beyond the parent's prompt construction. |
| UI rendering | Deep dive above (widget card, rail section, overlays, coalesced push refresh). |
| Extension compatibility | Pi package manifest (`package.json:68ff`); peers `@earendil-works/pi-coding-agent >=1.2.0`, `pi-ai`, `pi-tui`, `typebox` (optional peers, `package.json` peerDependencies). Co-install guard: if legacy `pi-subagents-j0k3r` is present in settings, Gentle Agents disables itself and tells the user to remove it (`extensions/gentle-agents.ts:343-358,795-800`). Children load curated extensions (`child-context.ts`, `child-safety.ts`, `nan-provider.ts`) or the whole injected package (`:227-252`). Render-cache harness hard-pins Pi 1.2.0 private surfaces (`docs/render-cache-performance.md`). |
| Test coverage | 662 top-level `tests/*.test.ts` files (incl. `agents-runner*`, `agents-protocol`, `background-subagents*`, `bounded-writer-admission`, `context-backstop`-adjacent suites), plus maintainer/devbinary suites and `tests/crosslane/`. CI runs `pnpm test`, typecheck, runtime-module check and packed-package test (`.github/workflows/ci.yml`). Counted, not run, here. |
| Performance overhead evidence | Design budgets exist (400-item/16k-char thread caps `agents-protocol.ts:204`; 200-task retention `:210`; 400ms render coalesce; digest memoisation) and a paired-replica render harness is shipped (`docs/render-cache-performance.md`, `scripts/render-cache-performance.mjs`) — but no results data file was found in source. The one quantified claim is a comment: backstop delegation "cost about 20-40% less and ran ~30% faster" in a bench gate (`lib/context-backstop.ts:11-13`) — assertion without committed data: **unproven from source**. Per-child process spawn cost (`pi --mode rpc` per task) is not measured anywhere found. |
| Failure handling | Layered: spawn failures settle only their task (`agents-runner.ts:883-885,1655-1665`); classify-then-fallback model chains with cooldowns (`:1130-1169`); closed error taxonomy (`agents-protocol.ts:63-75`); stderr tail attached to exit failures (`:1677`); delivery failures retry boundedly (3×, `gentle-agents.ts:168-171`) and stale results are marked, not replayed (`:1856-1874`); policy malformation fails closed (§background). |
| License compatibility | MIT (see table). Direct dependency would be licence-compatible; the blocker is architectural, not legal (see classification). |

---

## 3. Classification for this project

| Capability (source) | Class | Rationale from source |
|---|---|---|
| Orchestrator prompt triggers (evidence budget / Writer / Verification rules) | **redundant / local-adapt** | Same conditional-mandatory prompt pattern already used here via gentle-ai assets; gentle-shell's measured context-backstop notice (§2 layer 2) is the only mechanically new part — adapt the *measurement*, not the prose. |
| Measured context backstop (150k / 15%, throttled sampling, one notice per crossing) | **local-adapt** | Small, self-contained (`lib/context-backstop.ts`, 100-ish lines), Pi `getContextUsage()`-based. The 20-40%/~30% benefit claim is comment-only (unproven) — adoptable as a signal, not as proven savings. |
| Writer admission: `## Allowed edit surfaces` + disjointness registry + Spec/Risk gates | **local-adapt** | Hard runtime rejects here are prompt-only. The parser/registry (`bounded-writer-admission.ts`, `writer-surfaces.ts`) is Pi-extension-local code; porting the *idea* to workflow admission fits this project's isolated-worktree model better than the surfaces themselves. |
| Background-subagents policy resolver (project > global > env > default-on, malformed→off, source attribution, one-time migration) | **local-adapt** | Pure resolver, no Pi imports (`lib/background-subagents-policy.ts:5-11`). Pattern (deciding source returned; fail-closed on malformed) is directly reusable for any future background toggle. The default-on choice itself conflicts with local settings (subagents disabled) — the migration writes to user config, so it must not be imported wholesale. |
| `agent_end` vs `agent_settled` completion semantics | **local-adapt** (public-API adjacent) | The distinction is Pi's own lifecycle; gentle-shell's two-sided implementation (runner `:1439-1445`, parent `:2073-2115`) is a reference for any Pi-runtime completion detection. Semantics already implied by Pi; code is the adaptable part. |
| `pi --mode rpc` child runner + `subagent_*` tool family + task store/widget | **incompatible (as a dependency)** | Functionally overlaps this project's PiWorkflow/`pi-ext-roles` path, and locally it is deliberately disabled (settings exclude `gentle-agents.ts`; `subagents.enabled: false`). It also hard-disables itself next to legacy `pi-subagents-j0k3r` (`gentle-agents.ts:795-800`) and forbids nested delegation (`:335-339`), which contradicts this project's nested-workflow requirement. Licence (MIT) is not the obstacle; architecture and local policy are. |
| Nested-delegation prohibition (`GENTLE_PI_AGENTS_CHILD`) | **incompatible** | Mechanical one-level limit (§2). Useful as a safety reference for *unbounded* recursion, wrong as a default here. |
| Dependency/DAG handling | **not found → upstream-contributable gap** | No dependency edges anywhere in runner/protocol/config (§2). If gentle-shell were adopted, edges would have to be built upstream or locally; nothing to adapt. |
| Worktree provisioning | **not found → upstream-contributable gap** | Selects/registers existing worktrees only; no `git worktree add` (§2). This project's per-ticket worktree creation has no counterpart to reuse. |
| Task checkpoint/resume of running work | **incompatible semantics, local-adapt the persistence** | Running tasks are reconciled to `failed` on restore (`gentle-agents.ts:2374-2389`) and the prompt says never claim recovery. The launch-time disk record (`:1209-1217`) is worth adapting for auditability; the semantics must not be copied. |
| Token/cost accounting per task (usage events, final-assistant breakdown at settle) | **local-adapt** | Public Pi RPC usage fields (`agents-protocol.ts:483-491`); reporting-only, no gate. Complements (does not replace) workflow-level accounting. |
| Visual rendering: coalesced push refresh, digest memoisation, 1s tick only while running | **local-adapt** | `gentle-agents.ts:1167-1199,2544-2553,2657-2665`. Pattern transfers to any Herdr/Desktop widget here; components themselves are gentle-shell chrome (redundant). |
| Model/effort resolution chain + fallback/cooldown | **dependency-available / public-API** | Rides public Pi flags (`--model provider/id:thinking`, `agents-runner.ts:460-461`) and Pi message usage. The chain logic overlaps `pi-ext-roles` routing here: redundant as a mechanism, useful as a reference for profile pins. |
| `agent-status/v1` JSON file contract | **public-API** | Documented, versioned, atomic-write file (`docs/agent-status.md`); zero-dependency interop surface — the cheapest thing to interoperate with. |
| gentle-ai installer (managed Pi packages, retired-package removal, assets per harness) | **already-implemented-here / redundant** | This installation already consumes gentle-ai; its Pi-side runtime value arrives via the `npm:gentle-pi` package classified above. The retired-package gates (`adapter.go:49-64`) explain local settings exclusions but add no capability. |
| gentle-ai review-integration contracts (v1/v2 schemas) | **dependency-available (already consumed)** | Schema contracts for the native review lifecycle; relevant only where review tooling is in scope, not to delegation mechanics. |
| Performance claims (backstop savings; render harness) | **unproven** | No committed results data in either repo; gentle-ai's own CI doc records an unproven speedup experiment (`docs/ci-performance.md`). |

## 4. Bottom line for ORCH-02

gentle-ai contributes installation and prompt assets; all runtime semantics live in
gentle-shell. Its genuinely mechanical ideas — measured context backstop, writer-surface
admission, fail-closed attributed policy resolution, `agent_settled` completion
semantics, launch-time task persistence, coalesced/digest-memoised rendering — are
small and local-adaptable. Its core runner is **incompatible** with this project's
chosen path (PiWorkflow + roles + nested delegation + per-ticket worktrees): it is
one-level-only, has no dependency graph, creates no worktrees, reconciles rather than
resumes interrupted work, and is locally disabled by settings. Tests are extensive
(1,377 Go test files; 662 shell test files) but were counted, not executed, in this
audit; performance benefits are asserted in comments/harness docs without committed
measurements.
