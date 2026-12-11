# EAHG-06: Extension dependency and event-cascade graph

**Ticket**: [EAHG-06 #306](https://github.com/darkrei08/pi-herdr-orchestration/issues/306)
**Parent map**: [EAHG #300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
**Predecessor (component census)**: EAHG-05 inventory, `eahg-05` worktree, file `docs/agent-harness-governance/research/eahg-05-inventory.md` (578 lines, read in full for this ticket)
**This worktree**: `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-06`, branch `research/eahg-06-cascades`, base commit `54067175004b70f329fdd5ca7b7b35939021ca5d` (`origin/dev`)
**Census timestamp**: 2026-12-11T07:32Z (live re-census); source reads 07:32Z-07:46Z
**Host**: Linux, Pi `1.8.0` (`pi --version`), Node `v22.23.4`
**Method**: static entrypoint-closure source scan of every LOADED/ENABLED component from the EAHG-05 census, re-validated against live `settings.json` keys (28 packages), `pi list`, `pi mcp list`, `ps`/`ss` samples at census time. No configuration was changed, no credential file was read (`auth.json`, `ha.json`, MCP `env`/`headers` values excluded; HA credential sync is described from source only, never from file content), no transcript content was read (counts/code only).
**Scope rule applied**: event/tool counts below are from entrypoint files plus their local-import closure only. Whole-tree scans were used only to reject false positives (filtered files, `.ignored_*` nested copies, test files).

## 0. Online tools used

Explicit statement, as required by the ticket brief:

- **Used**: `gh` (GitHub state: issue #306 via `gh issue view 306 --json title,body,state,labels,url`, exit 0 after the default view failed on the deprecated Projects-classic GraphQL field). CodeGraph MCP (`codegraph` tool, `action=context`, project `/root/git/personale/pi.dev/pi-herdr-orchestration`, 8 nodes, no code returned) and Graphify MCP (`mcp__graphify__god_nodes` via codemode) were exercised once each; results are recorded in §8 and finding F12.
- **Not used**: `exa`, `web_search`, `rich_fetch`, and the `pi-data-search` skill. No claim in this report depends on online text. Everything below is `source` or `runtime` evidence from this host, or `doc` evidence from the EAHG-05 inventory. Where upstream behaviour could not be established locally, the edge is marked `unverified`, not filled from the web.

## 1. How to read this document

### 1.1 Edge classes (ticket vocabulary, applied literally)

| Class | Meaning in this report |
| --- | --- |
| `requires` | A loads B, or B's API must exist for A to register/run |
| `invokes` | A calls B's tool/function/LLM at runtime |
| `emits` / `subscribes` | A publishes / A handles a named Pi event or `pi.events` channel |
| `reads` / `writes` | A reads / mutates a named file, settings key, or server endpoint |
| `overrides` | A's output replaces the default output for the same slot (system prompt, compaction result, tool definition, model alias) |
| `competes-with` | A and B both claim the same slot; one silently wins by order or last-writer rule |
| `replaces` | A is the configured successor of B (B inactive/filtered) |
| `optional-integration` | A works without B; B only enhances/injects when present |
| `unverified` | Plausible from naming/config, not proven by source read or runtime trace here |

### 1.2 Evidence contract

Every numbered finding (F1-F13) and every cascade (C1-C11) carries: component identity, revision, source path+line, exact verification command, evidence category (`source`/`runtime`/`doc`), confidence, limitations, timestamp class (all 2026-12-11T07:32Z census unless stated), downstream ticket. Machine-readable edges are in §7 (TSV) for EAHG-13.

### 1.3 Handler order is the central unknown

**No loaded component documents a handler rank.** Every `competes-with` verdict below means: there is no explicit priority in any component read, so IF Pi executes handlers in registration order (load order: settings `packages[]`, then the implicit local tree) — a premise this census did not verify (see BLOCKED §9) — the winner follows load order, not a declared priority — with two exceptions found in source: (a) compaction, where the runner keeps the **last non-null** `session_before_compact` result (pi-vcc comment, `before-compact.ts:741`), and (b) hook-returned `systemPrompt` vs `systemPromptOptions` mutation, where gentle-engram's comment (`index.ts:3283`, pi#5581) states a returned `systemPrompt` becomes a forced prompt that turns skipping this hook never see. Ordering itself is `BLOCKED_UNVERIFIED` (§9).

## 2. Static graph: roots, entrypoints, direct imports

### 2.1 Package roots (fresh census, matches EAHG-05 §1.3 with one drift)

`settings.json#packages` = 28 entries; `pi list` resolves all 28, 5 carry `(filtered)`. Drift since EAHG-05: entry 22 is now `npm:pi-model-fit@0.6.0` (inventory recorded 0.4.17), and `pi list` output is 57 lines at census. Plus one implicit root not in `pi list`: the config directory itself (`/root/.pi/agent/package.json`, `name: pi-config`, `pi.extensions: ["extensions"]`).

| # | Root | Entrypoint(s) (`pi.extensions`) | Bare imports that are load-bearing (not just types) |
| --- | --- | --- | --- |
| 0 | `git:vekexasia/chrome-cdp-skill@feat/cdp-ws-url` 1.1.0 | none (skill only) | - |
| 1 | `git:vekexasia/pi-high-availability` 2.1.0 | `extensions/index.ts` | `proper-lockfile` (config file lock), Pi APIs |
| 2 | `git:vekexasia/pi-codex-image@fix-...` 0.2.2 | `extensions/codex-image.ts` | `typebox` |
| 3 | `npm:pi-vim` 0.16.0 | `index.ts` | - |
| 4 | `npm:pi-markdown-preview` 0.29.2 | `index.ts` | `puppeteer-core`, `micromark`, `yaml` (declared deps) |
| 5 | `git:DietrichGebert/ponytail` 5.3.3 | `pi-extension/index.js` | `node:module` only |
| 6 | `packages/pi-omplike-advisor` (local) | `extensions/advisor.ts` -> `lib/controller.ts` | Pi APIs; `pi.events` bus (see C10) |
| 7 | `npm:@sting8k/pi-vcc` 0.13.1 | `index.ts` -> `src/hooks/*` | Pi compaction API only |
| 8 | `git:vekexasia/pi-notify@feat/...` 1.5.0 | `index.ts` | Pi APIs |
| 9 | `git:gotgenes/pi-anthropic-auth` 3.8.0 | `src/index.ts` | `node:url` |
| 10 | `npm:gentle-pi` 5.2.1 **(filtered)** | `./extensions` dir (40 files, §2.3) | `@heyhuynhgiabuu/pi-pretty` declared but its extension file is filtered |
| 11 | `npm:pi-companion` 0.5.2 | `extensions/companion.ts` | `typebox`, `node:child_process` |
| 12 | `git:gwelinder/pi-extension-pack` **(filtered)** | allowlist only (§2.3) | `@colbymchenry/codegraph`, `gpt-tokenizer` declared |
| 13 | `npm:@router-for-me/pi-cliproxyapi-provider` 1.5.1 **(filtered)** | `extensions/index.ts` (`tps.ts` excluded) | `@earendil-works/pi-ai` |
| 14 | `npm:gentle-engram` 0.8.0 | `index.ts` | `node:child_process` (spawns/talks to `engram` server), `typebox` |
| 15 | `git:johnlindquist/pi-emphasis` 0.2.0 | `index.ts` | Pi APIs |
| 16 | `git:dimitritholen/pi-promptimize` 1.3.0 | `extensions/promptimize/index.ts` | Pi APIs (`ctx.modelRegistry.streamSimple` at call time) |
| 17 | `npm:pi-btw` 0.9.0 | `extensions/btw.ts` | - |
| 18 | `npm:@narumitw/pi-goal` 0.55.13 | `dist/index.ts` | `@narumitw/pi-tui-kit` (declared dep) |
| 19 | `npm:@piewf/herdr` 6.4.0 | `dist/index.js` | **`pi-extensible-workflows`** (imports `WORKFLOW_*_EVENT` constants + registry, line 7) |
| 20 | `git:ayghri/i-have-adhd@main` 0.5.0 | `extensions/i-have-adhd.ts` | `node:fs` (reads skill file + `i-have-adhd.json`) |
| 21 | `npm:pi-atelier` 0.22.0 | `extensions/index.ts` | Pi TUI |
| 22 | `npm:pi-model-fit@0.6.0` | `extensions/pi-model-fit.ts` | `node:child_process` (probes providers) |
| 23 | `npm:pi-extensible-workflows` 6.4.0 **(filtered)** | `dist/src/index.js`, `dist/starter/index.js`, `dist/trajectory/index.js` (`subagents` excluded) | `acorn`, `minimatch` (declared); owns the workflow registry |
| 24 | `git:asymptote-labs/agent-beacon` | none (8 skills) | telemetry is the local `beacon.ts` + MCP, not this package |
| 25 | `git:darkrei08/pi-ext-roles@58b4031` 0.2.1 | `src/extension.ts` | dynamic `import("pi-extensible-workflows/registry")` (line 27-28), `minimatch` |
| 26 | `npm:pi-herdr-orchestration` 1.11.0 **(filtered skill)** | `extensions/index.mjs`, `capability-preflight.mjs`, `workflow-autostart.mjs`, `workflows/pr-follow.mjs` | dynamic registry import with 3 candidate URLs (autostart lines 15-22, 31) |
| 27 | `git:sonSunnoi/pi-tool-display@e8a568b` 0.6.0 | `index.ts` -> `src/index.ts` | **monkey-patches `pi.registerTool`** (§6, F2) |
| - | implicit local tree `/root/.pi/agent/extensions/*` (39 `.ts/.js/.mjs` files scanned) | dir | `pi-extensible-workflows` dynamic import (`workflow-intent.mjs:288`), Herdr socket, Beacon hooks binary |

Cross-package **direct imports** (the only non-Pi, non-node edges): `@piewf/herdr -> pi-extensible-workflows` (constants + `createHerdrAgentRepo`, dist line 7); `pi-ext-roles -> pi-extensible-workflows/registry` (guarded: missing module = silent return, extension.ts lines 19-26); `pi-herdr-orchestration -> pi-extensible-workflows/registry` (3 candidates, first success wins, autostart 15-23); `pi-omplike-advisor -> pi-extensible-workflows` **optional** (bridge factory returns `undefined` if core absent, `lib/workflow.ts:102-121`); local `workflow-intent.mjs -> pi-extensible-workflows` (catalog function, fail-closed marker on absence, lines 286-299, 353-363); `gentle-engram -> engram` server process (`node:child_process`, HTTP `/prompts`, `/observations/passive`, `/sessions`); local `beacon.ts -> /etc/beacon/endpoint/hooks/beacon-hooks` binary (line 11). Everything else is coupled through Pi events, `pi.events`, shared files, or settings — not imports. That is the graph's main structural fact: **removing a package rarely breaks an import; it silently removes handlers.**

### 2.2 MCP servers (8 connected, fresh `pi mcp list`)

`browseros-neo` (24, deferred, HTTP 127.0.0.1:9010), `codegraph` (1, codemode), `context7` (2, codemode), `engram` (23, deferred), `fast-anything` (8, codemode), `firecrawl-local` (29, deferred, HTTP 127.0.0.1:3010), `graphify` (10, codemode), `beacon-local` (11, deferred). Total 108 tools. The two HTTP servers are container-backed and shared; the six stdio servers are per-session children. Runtime sample at census: 81 matching MCP processes (`node` 21, `engram` 24, `beacon` 12, `fast-anything` 12, graphify python 12; codegraph folded into `node` count by binary name) vs 132 in EAHG-05 §7 — the count moves with live session count, the fan-out mechanism does not. PiWorkflow trajectory publisher still listening on `127.0.0.1:8190` (pid 4060021, unchanged).

### 2.3 Filtered packages: what actually loads

- **gentle-pi 5.2.1**: settings excludes `gentle-agents.ts`, `gentle-ai.ts`, `gentle-shell.ts`, `quiet-tools.ts`, `pi-pretty.ts`, `codegraph-tools.ts`. The remaining ~34 files in `extensions/` are discovered. Two of them are inert in the primary session by an env guard: `child-safety.ts:15` and `child-context.ts:14` return immediately unless `GENTLE_PI_AGENTS_CHILD=1`. `gentle-fast.ts` only acts when a tier selection exists (see F10).
- **pi-extension-pack**: allowlist loads exactly 6 roots: `bash-fixer`, `codegraph` (no `pi.on` in entrypoint closure — registers the `codegraph` tool via codemode MCP instead), `exa`, `rich-fetch`, `tool-fixer`, `extras/dcg-guard`. The other ~22 extension dirs and 14 extras are DISABLED.
- **pi-extensible-workflows**: `dist/subagents/index.js` excluded **and** `subagents.enabled=false` **and** gentle-ai `background-subagents.json` policy `off` (EAHG-05 §2.1, re-verified keys present). Three switches, one capability.
- **pi-herdr-orchestration**: skill `pi-herdr-orchestrator` excluded from the package copy (canonical linked copy used instead); all 4 extension entrypoints load.

## 3. Event graph: source-registered handlers, with runtime observations marked

Counts are entrypoint-closure `pi.on(...)` registrations from source, loaded files only, inert-guarded handlers noted. This section is **static**, not runtime-traced: no handler execution was traced in this census. The only runtime-observed handler behaviour in this document is the bash-fixer `tool_call` block in C4 (plus runtime config/process/tool-declaration observations in §2). Handler *membership* is source-proven; handler *execution and order* are not. `session_start` and `before_agent_start` are the contended events.

| Event | Loaded subscribers (component: lines) | Slot type |
| --- | --- | --- |
| `session_start` | pi-goal `dist/index.ts:589`; gentle-engram `index.ts:3075,3130` (2); pi-vim:4839; pi-notify:244; pi-emphasis:291; ponytail `index.js:203`; pi-btw `btw.ts:3200`; i-have-adhd:252; pi-atelier:993; pi-model-fit:941; cliproxyapi:1004; pi-anthropic-auth `src/index.ts:131`; pi-high-availability:458; pi-companion:1509; advisor `controller.ts:515`; @piewf/herdr `dist/index.js:649`; pi-ext-workflows `dist/src/index.js:9461,15880` (2, src+trajectory); gentle-pi remaining (`gentle-todo:363`, `skill-registry:936`, `gentle-fast:46`, `live-dashboard` local:106, `model-preflight` local:434, `compact-tools` local:344 conditional, `workflow-intent` local:286, `herdr-agent-state` local:229, `deep-think` local:86, `learning-opportunities-auto` local:7, `questionnaire`/`beacon` local via other APIs); pi-tool-display `src/index.ts:98` + `tool-overrides.ts:2163` | init fan-out; rank unverified (see §1.3, §9) |
| `before_agent_start` | **pi-herdr-orch autostart `workflow-autostart.mjs:26`** (returns `{systemPrompt}`); **local `workflow-intent.mjs:342`** (returns `{systemPrompt}` on trigger); **pi-ext-roles `extension.ts:8`** (mutates `appendSystemPrompt`); **gentle-engram `index.ts:3259`** (mutates options + returns message/systemPrompt, writes `/prompts`); **pi-emphasis:296** (writes `systemPromptOptions.sections`); **ponytail `index.js:230`** (returns `{systemPrompt}` legacy string/array); **gentle-todo `gentle-todo.ts:384`** (append-once rules block); **skill-registry `skill-registry.ts:991`** (async disk scan + append); **pi-goal:876** (goal contract boundary message); **advisor `controller.ts:433`**; **local `model-preflight.mjs:452`** (throws to block); local `learning-opportunities-auto.ts:21` (returns hidden message, max 2/session); gentle-pi `ask-user-choice.ts:356` (tool availability reconcile), `gentle-design.ts:209`, `gentle-guide.ts:168`; inert: `child-context.ts:13` (child env only) | **injection stack, ≥10 active writers** |
| `input` | gentle-engram:3105 (provenance capture); pi-goal:756 (queued-input classification); ponytail `index.js:188`; i-have-adhd:226 (mode toggle parse); local `workflow-intent.mjs:328` (**transforms user text** into a dispatch instruction on trigger+unique match, line 339) | user-text mutation lives here |
| `context` | pi-vcc `before-compact.ts:465` (strips its own AUTO_CONTINUE messages); pi-goal:828 (reconciles goal contract messages, may abort); pi-btw:3190; pi-tool-display `thinking-label.ts:341` | message-list mutation |
| `tool_call` | **bash-fixer `index.ts:1752`** (mutates `event.input.command/timeout` in place, blocks unsafe pipes — observed live this session: a `| head` bash call was blocked with its reason); **dcg-guard `index.ts:26`** (returns `{block}` via DCG binary); pi-goal:840 (blocks stale/budget tool calls, may abort); inert in primary: gentle-pi `child-safety.ts:16` (child env only) | **guard stack, order unverified** |
| `tool_execution_end` | gentle-engram:3341 (**POSTs every result >50 chars to `/observations/passive`**, line 3375, skips `mem_*` tools line 3346); pi-goal:861 (budget accounting); pi-ext-workflows trajectory (`dist/src/index.js:162`); pi-atelier:1128; local `live-dashboard.ts:244` | passive capture + accounting |
| `session_before_compact` | **pi-vcc `before-compact.ts:473`** (returns `{compaction}` when `overrideDefaultCompaction=true`, line 482); pi-goal:706 (registers recovery claim, returns no compaction — read-only); cliproxyapi has a registration only in its filtered `tps`/subfiles, not in the loaded `index.ts` closure | **single returning owner today; last-non-null-wins rule** |
| `session_compact` | gentle-engram:3220 (archives summary, queues recovery notice); pi-goal:727 (compaction retry claim); advisor `controller.ts:511` (reset); i-have-adhd:266 (re-append mode state); pi-vcc:738 (toast + follow-up prompt, checks `details.compactor==="pi-vcc"` line 745); pi-atelier:1180 | fan-out after compaction |
| `turn_end` | pi-high-availability:854 (**error classification -> failover**, writes HA config); pi-goal:950; advisor:449 (triggers review LLM call); pi-companion:1505; @piewf/herdr:666; gentle-todo:401 + gentle-pi notifications/tower (remaining dir) | failover + side-LLM |
| `agent_settled` | pi-goal:1045 (**dispatches continuation** if goal active and settled); @piewf/herdr:190,673; pi-atelier:1144; pi-markdown-preview:6148 | continuation trigger |
| `model_select` / `thinking_level_select` | pi-goal:703; pi-codex-image:374; pi-atelier:1178-1179; gentle-fast (remaining):54 (**clears tier selection on model change**); local `deep-think.ts:87`, `live-dashboard.ts:200` | tier/route invalidation |
| `before_provider_request` | cliproxyapi:608 (**pause guard: awaits `waitForPauseToEnd`**); gentle-fast:60 (applies OpenAI service tier to payload, only when selection set); pi-atelier:1095; pi-codex-image subfile | payload mutation, 2 potential writers |
| `resources_discover` | pi-ext-workflows `dist/src/index.js:14884`; gentle-pi remaining (`gentle-desktop-feed` file in dir scan) | workflow/skill discovery |

`pi.events` channels (separate bus, not `pi.on`): `workflow:run-state-changed` emitted by pi-ext-workflows (`dist/src/index.js:75,7161`), subscribed by advisor (`controller.ts:526`, deletes run state on terminal), @piewf/herdr (several), and workflows itself (9399). `herdr:blocked` emitted by @piewf/herdr translator (line 575), by local `questionnaire.ts:136,430`, and by local `herdr-nvim-blocked/index.ts:45,51`; subscribed by local `herdr-agent-state.ts:211` and @piewf/herdr itself (634). `herdr:working` emitted by @piewf/herdr:581, subscribed by @piewf/herdr:632 (self). `pi-goal:start/cancel/event:<runId>` channels defined in pi-goal (`dist/index.ts:1104-1110`); subscribers outside pi-goal not found in loaded set (`unverified` consumers).

## 4. Cascades (trigger -> handler -> state -> downstream -> side effect -> termination)

### C1 - `session_start` fan-out (every new/resume/fork/reload)
Trigger: Pi session lifecycle. Handlers (rank unverified, §9): ~25 registrations (§3). State: advisor restores/resets (`controller.ts:515-524`, reset on `new|resume|fork`); gentle-engram installs bridge responder + `initOnceForHook(cwd)` spawns/attaches Engram server (3075-3100); model-preflight starts probe timer (`model-preflight.mjs:434-449`, `setInterval` unref'd); workflow-intent primes catalog via dynamic import (286-299); pi-ext-roles freezes workflow registry (`extension.ts` registers roles only if `!registry.loadingRegistry().frozen`, line 31 — registrations after freeze are silently dropped). Downstream: `before_agent_start` stack (C2) sees the primed state. Side effect: reload reason is special-cased by gentle-engram (3130s, reload keeps runtime session ID, no re-capture). Termination: handlers are fire-and-forget except preflight's interval, cleared on `session_shutdown:479`.
Evidence: source, lines above. Confidence: high for membership, **low for order** (BLOCKED §9).

### C2 - `before_agent_start` injection stack → provider request
Trigger: each user/continuation turn. Handlers in load order (unknown rank): model-preflight may **throw** (452-476: stale evidence or unreachable route blocks the turn; `applyFallback:389-396` calls `pi.setModel` + `pi.setThinkingLevel`); orch autostart appends the P-Header directive if marker absent (26); workflow-intent appends dispatch instruction on trigger (342-365+); pi-ext-roles appends role catalog (extension.ts:8-17, only when a `workflow`/`subagents_run` tool is active-or-deferred); gentle-engram appends `MEMORY_INSTRUCTIONS`, captures prompt to server `POST /prompts` when >10 chars and provenance resolves (3259-3340), injects pending compaction-recovery message once; pi-emphasis writes `sections` (296-297, gated by `PI_EMPHASIS_GUIDANCE=0` per EAHG-05 — state at census: enabled per inventory, not re-probed); ponytail returns legacy `{systemPrompt}` (230-252); gentle-todo appends rules block once (384-398, comment cites gentle-shell#1485: some bridges drop returned systemPrompt, hence options mutation); skill-registry async-scans disk and appends *unlisted* skills (991-1010, catch-all swallows errors); pi-goal returns goal-contract boundary message (876-935); advisor handler (433); learning-auto returns hidden coaching message after `git commit` tool results (21-39, cap 2).
Downstream: the composed prompt is what every later hook (`context`, `before_provider_request`) sees. Side effect: **context amplification** — at least 9 writers add bytes per turn; skill-registry adds a second catalog on top of Pi's own `<available_skills>`. Termination: per-turn, no persistence except gentle-engram's `/prompts` write and pi-goal's persisted goal state.
Evidence: source. Confidence: high membership; **medium on composition semantics** (mixed returned-`systemPrompt` vs options-mutation paths, pi#5581 note at gentle-engram:3283).

### C3 - Compaction: threshold → pi-vcc → `session_compact` fan-out → recovery
Trigger: Pi token threshold (`settings.json#compaction.enabled=true`, reserve 16384, keepRecent 20000, 132 model overrides — re-verified keys at census; values of overrides not reproduced). Handler: pi-vcc `session_before_compact:473`: if `overrideDefaultCompaction` (config `pi-vcc-config.json: true`, census) it builds its own cut (`smartKeepTail`, ranked summary compile 652-668) and returns `{compaction:{summary, details.compactor:"pi-vcc", tokensBefore, firstKeptEntryId}}` (726-733). **Runner rule (vcc comment 741-745): last non-null result wins** — pi-vcc defends by re-reading the persisted entry on `session_compact:738-745`. Pi's built-in compaction is thus *configured but overridden*; `settings.json#compaction` still supplies budget numbers to the preparation event pi-vcc consumes. Downstream on `session_compact`: gentle-engram archives summary to server and queues `pendingRecoveryNotice` (3220-3258), consumed exactly once at next `before_agent_start` (3290-3295); pi-goal claims compaction-retry recovery (727, `claimCompactionRecovery:1061-1068`); advisor resets runtime (511); i-have-adhd re-appends state entry (266-190 `pi.appendEntry`); pi-vcc optionally sends follow-up user message (753-756) and filters its own AUTO_CONTINUE custom messages in `context:465-471` so they never re-enter the summary. Termination: recovery notice cleared after one injection; `continueAfterThresholdCompact:true` (config) continues the turn after compacting.
Evidence: source + runtime config. Confidence: high. Limitation: no compaction was triggered in this census (no config manufactured, per ticket scope).

### C4 - `tool_call` guard stack: bash-fixer mutates, dcg-guard blocks, pi-goal blocks
Trigger: every tool call. Handlers: bash-fixer (1752+) rewrites leading `timeout` to native timeout **in place on `event.input`** (1761-1767) and blocks direct `| head/tail` (observed live: this census's own `head`-piped command was blocked by `[bash-fixer]` with the documented remediation — runtime proof the handler is active in the primary session); dcg-guard (26-39) extracts candidates (bash/exec/codemode strings), blocks dynamic codemode commands and any DCG-deny, fails closed if `dcg` binary missing (command handler, 41-51); pi-goal (840-860) blocks stale-goal and budget-wrap-up tool calls and aborts the turn; gentle-pi child-safety (16) is the same shape but **inert unless `GENTLE_PI_AGENTS_CHILD=1`** (line 15) — primary-session children via workflows do not get it (see C7). Downstream: mutation order matters — if dcg-guard inspects before bash-fixer rewrites, it judges the original string; if after, the rewritten one. No priority is declared anywhere. Termination: block returns `{block:true, reason}`; the model sees the reason as the tool result.
Evidence: source (lines) + runtime (live block + its exact text). Confidence: high membership/behaviour; **order unverified**.

### C5 - `tool_execution_end`: passive memory capture of every tool result
Trigger: every tool execution end. gentle-engram (3341-3376): skips its own `mem_*` tools (3346), requires session/project resolution, then `POST /observations/passive` with the stringified result when >50 chars (3365-3375). State: Engram server-side store (per EAHG-05 §5 the same server backs MCP `mem_*`). Downstream: future `mem_search`/`mem_context` recall surfacing in `before_agent_start` instructions (C2) — a write-now/read-later loop entirely inside gentle-engram+server. Parallel subscribers: pi-goal budget accounting (861, persists goal), workflows trajectory (162, writes run store + port 8190 publisher), pi-atelier renderer state (1128), local live-dashboard (244). Side effect: **every bash/read/grep result over 50 chars is duplicated into Engram**, on top of the session JSONL Pi already writes. Termination: per-tool, best-effort (`bestEffortEngramFetch`, failures swallowed by name).
Evidence: source. Confidence: high.

### C6 - Model routing and failover: three mechanisms, one shared config file
Mechanism 1 — **model-preflight (local, `before_agent_start`)**: reads role groups (`readRolePolicy:92-105`, `pi-ha-role-groups.json`), probes model matrix on interval, and on `apply` **writes the HA routes config file** (`writeFileSync:280`, CAS-style read-back check 312-332). At turn start it throws (blocks turn) on stale/unknown evidence or no reachable fallback when a role is bound (452-476); unbound routes only warn once (466-470).
Mechanism 2 — **pi-high-availability (`turn_start:836` / `turn_end:854`)**: reloads config from disk each turn, syncs credentials from `auth.json` into HA store (`syncActiveCredentialFromAuth`, then `syncAuthToHa` -> `saveConfig`, 836-852 — described from source; credential files not read), classifies errors (auth/capacity/quota), and on auth/quota/capacity exhausts keys then providers with `retryTimeoutMs` default 300000 (854-900+). Auth errors are deliberately treated like quota (comment 877-878: never delete credential).
Mechanism 3 — **workflows executor recovery** (`pi-ext-workflows dist:6640`): on provider error inside a workflow child, resolves `providerError.recovery.model` through the same alias map and retries the agent attempt.
Shared state: mechanism 1 writes HA routes; mechanism 2 reads HA config per turn (`reloadConfigFromDisk`) and writes back on credential sync — **two writers, one file, no lock shared between them** (HA uses `proper-lockfile` for its own writes; preflight's write at 280 was not shown to take the same lock — `unverified`). Mechanism 3 consumes whatever routes/aliases exist at child launch.
Evidence: source. Confidence: high for the three mechanisms; **medium for the lost-update race** (lock sharing not established).

### C7 - Delegation: root → workflow → role-filtered child → (Herdr pane | inline) → mailbox
Trigger: `workflow` tool call (root) or `workflow-intent` input transform (local, C2). Preparation: pi-ext-roles hook (`workflow.ts:75-125`) composes role definition (`loadRole` from projectCwd files + global `pi-ext-roles/roles/`), layers model aliases (§5/F1), sets `configuration.tools/skills/extensions` from selector layers (113), merges extensionSettings with project-over-global precedence (115-118), and fails closed without an explicit `projectTrusted` boolean (77). Execution: workflows executor launches a child Pi session with those filtered resources; `@piewf/herdr` may instead open a live Herdr pane (`dist/index.js:350,697`) and bridge tools over a unix socket (`bridge.sock`, 186-248: tool specs JSON-encoded into a generated client stub, calls proxied back to the parent session). Children may launch nested workflows (`parentRunId` validated at `dist:16047-16051`). pi-goal guards the boundary: a goal that does not `ownsWorkflow` its run aborts the turn (`dist/index.ts:1050-1054`, 916-921). Reporting back: child uses `orch_report/orch_ask` (pi-herdr-orchestration mailbox under `ORCH_DIR` env tree) — identity comes from env (`ORCH_RUN`, `ORCH_AGENT`, `HERDR_PANE_ID`), resolved per launch snapshot, not from cwd. Termination: `workflow_result` to the foreground caller; background runs deliver via trajectory/store.
Split-identity by design (and by source comment, `workflow.ts:80-82`): role files and shared settings belong to the *launch project*, resource selectors resolve against the *execution cwd*. A child launched from a different worktree than its role source is therefore a supported shape, and any tool that assumes cwd == role origin misattributes. `unverified` whether any current caller triggers that mismatch.
Evidence: source. Confidence: high.

### C8 - Herdr state bus: `herdr:blocked` / `herdr:working`
Trigger: user question pending, tool running in nvim pane, or workflow blocked. Emitters: local `questionnaire.ts` (136 active / 430 inactive), local `herdr-nvim-blocked/index.ts` (45/51 on tool_execution_start/end), pi-ext-workflows `reportWorkflowBlocked` (14878-14880 via `WORKFLOW_BLOCKED_EVENT`). Translator: @piewf/herdr subscribes `WORKFLOW_BLOCKED_EVENT` -> re-emits `herdr:blocked` (574-575); emits `herdr:working` on run start/resume/complete/fail/state-changed (581-596) and subscribes to its own `herdr:working` (632) and `herdr:blocked` (634) to drive pane state. Terminal consumer: local `herdr-agent-state.ts:211` subscribes `herdr:blocked` and writes pane state over the Herdr socket (`HERDR_SOCKET_PATH`/`HERDR_PANE_ID` env, 11-19, gated `HERDR_ENV=1`). Side effect: pane title/state only; no prompt content crosses. Termination: explicit `active:false` emits; a crashed emitter leaves a stale blocked pane (`unverified` reset path — none seen in the subscribers read).
Evidence: source. Confidence: high membership; medium on stale-state recovery.

### C9 - Skill selection: three selectors over one catalog
Selector 1 — Pi core discovery: canonical roots (`~/.agents/skills` 241 entries per EAHG-05 §1.8) + package roots (gentle-pi 16, ponytail 6, extension-pack 4, beacon 8, etc.), rendered as `<available_skills>` in the system prompt. Selector 2 — gentle-pi `skill-registry.ts:991-1010`: per-turn async disk scan, merges resolved+loose, appends entries Pi did **not** list (`unlistedEntries`, 1005-1006) via effective-prompt append; errors swallowed (1007-1009). Selector 3 — pi-ext-roles role filters (§2.3 of EAHG-05; root allowlist `!*` + 17 in census `pi-ext-roles/settings.json`), applied only to workflow children via C7; gentle-pi `child-context.ts:26` can additionally hide the Pi catalog in gentle-agents children (`hidePiSkillCatalog`) — inert in the primary (env guard). Duplicate-selection risk: selector 2 can re-advertise a skill selector 3 excluded, **if** a child session loads both gentle-pi remaining files and a role filter — role extension allowlist (census: `builtin:*`, live-dashboard, pi-anthropic-auth, pi-codex-image, pi-vcc, advisor, cliproxyapi, light-web-search, ponytail) does **not** include gentle-pi, so today the overlap is theoretical. Marked `competes-with` (potential), severity low.
Evidence: source + EAHG-05 doc. Confidence: medium-high.

### C10 - Advisor review loop (pi-omplike-advisor) and workflow bridge
Trigger: `turn_end` (controller.ts:449) when enabled. Handler runs a separate advisor LLM (`ensureRuntime`, model from advisor config/`modes.json` advisor entry — EAHG-05 §1.10 records `autostart:false`, so default-enabled state at census is `unverified`), appends advisory notes as a custom message, refreshes footer cost (500-510). Resets: `session_compact:511`, `session_start:515` (reason-gated), `workflow:run-state-changed:526` (deletes per-run state on terminal), `HANDOFF_SESSION_REPLACED_CHANNEL:525`. Bridge: `registerAdvisorWorkflowIntegration` (`lib/workflow.ts:116-121`) registers the advisor as a workflow extension so workflow children receive it; guards duplicate registration by hook name in the orchestrator autostart pattern (autostart 42-44 shows the same dedupe idiom). Loop risk: advisor `before_agent_start:433` runs per turn alongside C2 writers; its hidden messages are `source=extension`, which gentle-engram treats as synthetic and does **not** capture as user prompts (C2) — the prompt-capture loop is guarded. Cost loop: one extra LLM call per turn is the designed cost.
Evidence: source. Confidence: medium (enabled/autostart state not probed).

### C11 - Commit gate: git hook → GGA → provider failover → commit decision
Trigger: `git commit`. Handler: common `.git/hooks/pre-commit` (shared by all worktrees of the repo, EAHG-05 §1.11) dispatches `agents/gga-pi/run-gga.sh` if executable else `gga run`. Census state: wrapper absent, so `gga run` fallback executes; EAHG-05 observed 5/5 runs failing over `gemini-4-hydrogen-xhigh -> gpt-6-sol` (quota) before verdict. Downstream: FAIL blocks the commit (this ticket's own commit will exercise it). Termination: verdict exit code. Cross-worktree note: every worktree of this repo inherits the same gate and the same broken wrapper path — a fix in one worktree changes all.
Evidence: doc (EAHG-05 §1.11, runtime-observed there) + source (hook body read there). Confidence: high for mechanism, medium for current provider health (not re-run in this census).

## 5. Model alias resolution: the 5 contested `*-model` keys, resolved

Three layers define the same five keys. Values at census (runtime config read):

| Key | pi-ext-roles/settings.json (shared) | pi-ext-workflows/settings.json (consumer static) | starter dynamic resolve |
| --- | --- | --- | --- |
| `developer-model` | `opencode-go/deepseek-v4.1-flash:high` | `cliproxyapi/gpt-5.6-sol:high` | root model |
| `reviewer-model` | `cliproxyapi/gemini-4-hydrogen-xhigh` | `cliproxyapi/gpt-5.6-sol:high` | root model |
| `oracle-model` | `cliproxyapi/gemini-4-hydrogen-xhigh` | `cliproxyapi/gpt-5.6-sol:high` | root model |
| `researcher-model` | `cliproxyapi/go/deepseek-v4.1-flash:high` | `cliproxyapi/gpt-5.6-sol:high` | root model |
| `scout-model` | `opencode-go/deepseek-v4.1-flash:high` | `cliproxyapi/gpt-5.6-sol:high` | root model |

Resolution (source-verified, this is F1's evidence):
1. Starter registers dynamic resolves for exactly these 5 (`dist/starter/index.js:87-103`, resolve = `rootModel.provider/rootModel.model`, no thinking suffix).
2. At workflow launch, `resolveLaunchAliases` (`dist/src/index.js:14809-14815`) computes `aliases = {...dynamic, ...staticSettings}` — the consumer-static values (gpt-5.6-sol:high) overwrite the dynamic resolves. `dynamicNames` = the 5 keys.
3. pi-ext-roles `layeredModelAliases(consumer, shared, dynamicNames)` (`src/workflow.ts:53-60`) computes `{...dynamicConsumerEntries, ...shared, ...nonDynamicConsumer}` — the shared layer (pi-ext-roles values) overwrites the dynamic-named entries. **Role-prepared agents therefore resolve the 5 keys to the pi-ext-roles values.**
4. Non-role `agent({model:"reviewer-model"})` calls use the launch map from step 2 — **gpt-5.6-sol:high**. The starter's root-model resolve is dead on both paths.

So the same alias name resolves to **different physical models depending on whether a role is supplied**. Effort propagation: `:high` suffixes survive in both static layers; the dynamic layer would have dropped effort (and inherited root thinking per `workflow.ts:105-108`) but never wins. This settles EAHG-05 §3's open question from source; no probe run was needed because both merge functions were read end-to-end. Confidence: high for the merge order; medium that no project-level `pi-extensible-workflows/settings.json` or role file overrides these on a given launch (project settings absent at census per EAHG-05 §1.2).

## 6. Defects (hunted list, severity-ranked)

Severity: **HIGH** = silently wrong model/behaviour or data-plane duplication; **MED** = wrong behaviour under identifiable conditions; **LOW** = cost/hygiene, no wrong output.

**F1 HIGH — Path-dependent resolution of the 5 contested `*-model` aliases; two of three layers are dead.**
Affected: developer/reviewer/oracle/researcher/scout roles; pi-ext-roles, pi-extensible-workflows (settings + starter), pi-herdr-orchestration (consumes roles). Evidence: §5 rows 1-4; census config values §5 table. Category: source+runtime. Confidence: high. Limitations: merge order read, not probe-run; project settings could layer above. Downstream: EAHG-07 (owns §3 of EAHG-05), EAHG-13.

**F2 HIGH — pi-tool-display monkey-patches `pi.registerTool` globally.**
`src/tool-overrides.ts:2091-2115`: wraps the shared `ExtensionAPI.registerTool` (keyed by `Symbol.for("pi-tool-display.registerToolInterceptor.v1"`, line 150) so every later registration — including MCP-decorated tools — is rewritten; cleanup (2117-2125) restores the original only if its wrapper is still installed, i.e. a second patcher or a reload race leaves decoration silently on/off. Any extension changing its tool definitions after this loads gets display-mutated definitions. Affects: every tool-registering extension loaded after pi-tool-display (settings index 27, i.e. last — which limits today's blast radius by luck of ordering, not by design). Category: source. Confidence: high. Downstream: EAHG-13.

**F3 HIGH — Duplicate Engram surfaces write the same memory twice.**
Same 23 tools exposed as native `mem_*` (gentle-engram `registerMemoryTools:2945`) and MCP `mcp__engram__mem_*` (`pi mcp list`, 23 tools); EAHG-05 §6 counted real calls in both namespaces (`mem_save`×2, `mcp__engram__mem_save`×4 in its sample). Plus C5's automatic passive writes and C2's prompt capture. Client-side dedupe: none found; gentle-engram's own comment claims "Go owns per-save opt-out and dedupe" (`index.ts:3315`-area, `/prompts` path) — server behaviour `unverified`. A model that saves once per namespace creates two observations. Category: source+doc. Confidence: high (dual exposure), medium (duplicate persistence). Downstream: EAHG-13.

**F4 MED-HIGH — model-preflight throws in `before_agent_start` and writes HA config from a turn hook.**
Fail-closed throw on stale evidence (452-476) turns a probe outage into a total session outage; unbound-role split (warn vs throw, 464-470) is easy to misread. Its `apply` write (280, 312-332) targets the same routes file HA reloads/writes per turn (C6) with no proven shared lock — classic lost-update race between a `before_agent_start` write and a `turn_start` reload+sync write. Category: source. Confidence: high (throw/write), medium (race). Downstream: EAHG-07, EAHG-09.

**F5 MED — `tool_call` guard stack order is implicit; mutation races inspection.**
bash-fixer mutates input in place (C4), dcg-guard inspects, pi-goal blocks. With no declared priority, the same command can pass or fail depending on load order after any settings reorder. Runtime proof of activity exists (live bash-fixer block this session); order proof does not. Category: source+runtime. Confidence: high (stack), low (order). Downstream: EAHG-13.

**F6 MED — `before_agent_start` injection pileup with mixed composition APIs.**
≥9 active writers (C2). ponytail returns legacy `{systemPrompt}` (230-252) while gentle-engram's comment (3283, pi#5581) warns returned systemPrompt is forced/skipped inconsistently across hosts; pi-ext-roles and gentle-todo mutate `systemPromptOptions` in place. Both orch-autostart and workflow-intent steer toward workflow dispatch; workflow-intent additionally **rewrites the user's input text** at `input` event (339) on trigger+unique-match — silent prompt mutation by design, marker-guarded against loops (331, 346). Amplification: every turn pays all writers' bytes + skill-registry's disk scan. Category: source. Confidence: high. Downstream: EAHG-11, EAHG-13.

**F7 MED — Nested delegation has three identity systems and one env-only mailbox.**
C7: launch snapshot (workflows), role projectCwd vs execution cwd split (workflow.ts:80-82), env identity (`ORCH_*`, `HERDR_PANE_ID`). A child pane launched by @piewf/herdr inherits env, not cwd guarantees; `orch_*` reports keyed by env run id can attach to the wrong run if env leaks across pane reuse (`unverified` — no leak observed, mechanism read only). Depth: workflow-in-workflow is supported (`parentRunId`), goal ownership is the only depth guard found. Category: source. Confidence: medium. Downstream: EAHG-11.

**F8 MED — Silent fallbacks accumulate.**
(a) HA: auth error -> quota-style failover, never credential deletion (C6). (b) GGA: primary reviewer quota -> fallback model verdict every run (C11, EAHG-05 observed 5/5). (c) cliproxyapi pause guard: `before_provider_request` awaits indefinitely while paused (608+) — a hung-looking request is by-design wait, indistinguishable from a stall without reading the pause state file. (d) gentle-fast tier: selection arrives via `PROFILE_TIER_EVENT` (gentle-fast:48-53); the emitter lives in the filtered gentle-agents extension — in the primary, tier selection appears dead, so `before_provider_request` tier application (60-67) is a no-op that looks configured (emitter absence `unverified` — emitter not grepped in filtered file by design of scope; marked unverified, not asserted). (e) promptimize `auto:true` in settings vs entrypoint registering only command+shortcut (483-489): no `pi.on` in closure; whether Pi core or another reader consumes `promptimize.auto` is `BLOCKED_UNVERIFIED`. Category: source+doc. Confidence: medium. Downstream: EAHG-07, EAHG-09.

**F9 MED — Compaction has exactly one returning owner today, protected only by a last-wins convention.**
C3. pi-codex-context (inactive, EAHG-05 §2.2) and Pi built-in are both one config flip away from competing; the runner keeps the last non-null result (vcc:741), so a future `session_before_compact` returner silently displaces pi-vcc while `pi-vcc-config.json:overrideDefaultCompaction=true` still claims ownership. pi-vcc's persisted-entry check (745) detects displacement after the fact but cannot prevent it. No cycle found: vcc's `context` filter (465) and engram's one-shot recovery notice (3290) both terminate. Category: source. Confidence: high. Downstream: EAHG-13.

**F10 LOW-MED — Skill catalog duplicated by skill-registry; four roles' inheritance still unresolved.**
C9 + EAHG-05 §1.9/§9 (developer/researcher/scout/tests-expert lack leading `!*`; root-allowlist inheritance `BLOCKED_UNVERIFIED` there and here — role files read only in EAHG-05). Skill-registry scans disk **every turn** (991-1010) — cost grows with the 241-entry canonical root. Category: source+doc. Confidence: medium-high. Downstream: EAHG-13.

**F11 LOW — Herdr blocked state can go stale; self-emission is benign.**
C8. No reset-on-shutdown subscriber found for `herdr:blocked` in the files read; a session dying while blocked leaves pane state until next session_start writes. @piewf/herdr emitting and subscribing `herdr:working` (581/632) is intra-component state machine, not a loop. Category: source. Confidence: medium. Downstream: EAHG-11.

**F12 LOW — The repo graph is not the runtime graph, measurably.**
This worktree has no `.codegraph/` (codegraph MCP shim resolves from pi-extension-pack's node_modules); the main checkout's index answered a context query (8 nodes) but describes repo code (`mailbox.mjs:690` etc.), not extension wiring. Graphify global graph (`/root/.graphify/global-graph.json`, 46,204,698 B, mtime 2026-12-01 — stale 10 days at census) returns minified god-node names (`$_` 3211 edges, `qte()` 432) — unusable for extension edges without labels. Hence §2-§4 were built from entrypoint source, with graphs used only as negative evidence. Category: runtime. Confidence: high. Downstream: EAHG-13.

**F13 LOW — No recursive hook cycle found; two bounded self-triggers exist.**
(a) pi-goal `agent_settled -> dispatchContinuationIfSettled` (1045-1059) re-enters `before_agent_start` (876) by design; termination = goal_complete / budget wrap-up / stale-block (840-860) / user abort paths all present in source. (b) workflow-intent `input` transform -> `before_agent_start` re-checks the dispatch marker (346) and exits — guarded. (c) learning-auto `tool_result -> before_agent_start` message capped at 2/session (13, 22-24). (d) bash-fixer telemetry writes on its own rewrites (1769) — writes telemetry files, does not re-enter tool_call. No unbounded recursion identified in loaded closures. Category: source. Confidence: medium (absence-of-cycle is a whole-closure claim). Downstream: EAHG-13.

## 7. Change-impact per important extension ("if X changes, what breaks?")

| Extension | If its API/config/events/output change, breaks/changes |
| --- | --- |
| `pi-extensible-workflows` (registry + events) | **Everything delegation-shaped.** pi-ext-roles silently unregisters roles (extension.ts:19-26 guard returns, no error surfaced to user); pi-herdr-orch autostart falls back through 3 registry URLs then warns (autostart:27-35) and loses `herdrWorkflowLoadout`; advisor bridge factory returns undefined (workflow.ts:119) losing per-child advisor; @piewf/herdr loses `WORKFLOW_*` constants (import error at load); workflow-intent shows its fail-closed notice (353-363). Trajectory port 8190 publisher dies with it. |
| `pi-ext-roles` | Role catalog injection (extension.ts:8) vanishes; workflow children lose model/skills/tools/extensions layering (workflow.ts:113) and fall back to launch defaults — including the F1 alias flip (contested keys revert to consumer-static gpt-5.6-sol). Root session unaffected except prompt loses role list. |
| `@piewf/herdr` (@piewf/herdr) | Herdr pane state stops following workflow runs (no `herdr:working/blocked` translation); live-pane child sessions (bridge.sock tool proxy, 186-248) fail to launch; `questionnaire`/nvim blocked emits reach `herdr-agent-state` directly still (they emit the translated name themselves), so user-question pane state partially survives — a confusing half-alive state. |
| `gentle-engram` | Memory instructions stop being appended (C2), prompt capture + passive capture stop (C2/C5), compaction recovery notices stop (C3) — but native `mem_*` tools also vanish (registered at 2945), leaving only MCP `mcp__engram__mem_*`. Net: memory becomes write-never/read-manual. Sessions keep working; continuity silently degrades. |
| `@sting8k/pi-vcc` | `overrideDefaultCompaction` orphaned: Pi built-in compaction (still configured, 132 overrides) resumes with default cut behaviour — different summaries, no ranked brief, no AUTO_CONTINUE filtering. gentle-engram/pi-goal/advisor `session_compact` handlers still fire and now archive built-in summaries. `vcc_recall` tool disappears. |
| `pi-goal` | Continuation loop (agent_settled), budget wrap-up blocking (tool_call), goal contract injection (context/before_agent_start), compaction-retry claim all vanish together (single dist file, 16 handlers). Workflows lose the ownsWorkflow abort guard (C7) — a goal-owned run guard disappears silently. |
| `pi-high-availability` | Cred sync + error failover vanish; model-preflight's routes file loses its reader (preflight still throws on stale evidence with no failover target — F4 worsens). Auth.json stops being synced into HA store. |
| local `model-preflight.mjs` | Turn-blocking fail-closed (F4) vanishes; HA routes stop being probed/updated; `pi-ha-role-groups.json` becomes read-only-by-HA. Sessions that were blocked on stale evidence start running — behaviour change is immediate and visible. |
| `pi-tool-display` | Global registerTool wrapper removed (F2): MCP/custom tool decoration reverts to each tool's own rendering. If removal happens mid-session (reload), cleanup path (2117-2125) decides whether the wrapper orphans. |
| extension-pack `bash-fixer` + `dcg-guard` | Guard stack drops to pi-goal only (C4). `timeout` rewrites and head/tail blocks vanish; dynamic codemode commands no longer fail closed. Visible immediately (this session's blocked command is the proof). |
| `pi-herdr-orchestration` (orch_* + autostart) | Mailbox tools vanish (9 tools); P-Header directive stops being appended (autostart:26) — masters lose orchestration instructions per-turn with no error. `herdrWorkflowLoadout` hook never registers; second registration attempt is deduped silently (42-44), so a *changed* directive needs a restart to take effect. |
| local `workflow-intent.mjs` | Input rewriting (339) and dispatch steering stop; catalog priming stops. No other component notices — pure prompt-plane loss. |
| gentle-pi (remaining files) | skill-registry catalog append (F10), gentle-todo rules + sidebar state, ask-user-choice tool-availability reconcile (356), gentle-fast tier application stop. Filtered files (gentle-agents/gentle-ai) changing has **no primary-session effect** until unfiltered — three-switch hazard (EAHG-05 §2.1). |
| `pi-omplike-advisor` | Per-turn review LLM cost stops; workflow children lose bridge-injected advisor; its `workflow:run-state-changed` subscription is the only consumer deleting run states — state maps grow until session_shutdown cleanup (530-540). |
| `gentle-engram` MCP vs native (either one alone) | Removing MCP `engram` server: native tools still work via HTTP to the same server binary — but only if gentle-engram's child-process transport is the survivor; removing gentle-engram extension keeps MCP tools, loses all automatic capture/injection (above). The pair is redundant for tools, singular for automation. |

## 8. Machine-readable edge list (for EAHG-13)

TAB-separated: `source <TAB> class <TAB> target <TAB> evidence_ref`. Selected load-bearing edges (63); peripheral read-only observers (pi-atelier, pi-btw, pi-vim, pi-notify, pi-markdown-preview, pi-anthropic-auth, pi-codex-image, chrome-cdp, agent-beacon skills) carry only `subscribes session_start/agent_end` self-edges and are enumerated in §3 instead of repeated here.

```
pi-config(local tree)	requires	extensions/questionnaire.ts tools (questionnaire)	runtime: declared tool set this session
pi-herdr-orchestration	requires	pi-extensible-workflows/registry	workflow-autostart.mjs:15-31
pi-herdr-orchestration	overrides	system prompt (appended P-Header directive, returned {systemPrompt})	workflow-autostart.mjs:26
pi-ext-roles	requires	pi-extensible-workflows/registry	src/extension.ts:27-31
pi-ext-roles	overrides	workflow child model via layeredModelAliases	src/workflow.ts:53-60,85,110-111
pi-ext-roles	writes	workflow child tools/skills/extensions selectors	src/workflow.ts:113
pi-ext-roles	reads	pi-ext-roles/settings.json modelAliases (shared layer)	census settings read 2026-12-11
pi-extensible-workflows	reads	pi-extensible-workflows/settings.json modelAliases (consumer static)	census settings read
pi-extensible-workflows/starter	overrides	5 *-model keys to root model (dynamic resolve; dead on both paths, see F1)	dist/starter/index.js:87-103
pi-extensible-workflows	emits	workflow:run-state-changed	 dist/src/index.js:75,7161
pi-extensible-workflows	emits	WORKFLOW_BLOCKED_EVENT	dist/src/index.js:14878-14880
pi-extensible-workflows	invokes	child Pi sessions (executor)	dist/src/index.js:16026,6319-6320
@piewf/herdr	requires	pi-extensible-workflows (WORKFLOW_* constants)	dist/index.js:7
@piewf/herdr	subscribes	WORKFLOW_BLOCKED_EVENT -> emits herdr:blocked	dist/index.js:574-575
@piewf/herdr	emits	herdr:working	dist/index.js:581-596
@piewf/herdr	invokes	Herdr live pane + bridge.sock tool proxy	dist/index.js:186-248,350
pi-omplike-advisor	subscribes	workflow:run-state-changed	extensions/lib/controller.ts:526
pi-omplike-advisor	subscribes	pi.events HANDOFF_SESSION_REPLACED_CHANNEL	controller.ts:525
pi-omplike-advisor	optional-integration	pi-extensible-workflows registry (advisor bridge)	lib/workflow.ts:102-121
pi-omplike-advisor	invokes	advisor LLM per turn_end	extensions/lib/controller.ts:377,449
gentle-engram	subscribes	before_agent_start (inject MEMORY_INSTRUCTIONS)	index.ts:3259-3295
gentle-engram	writes	engram server POST /prompts (user prompt capture)	index.ts:3315-3340
gentle-engram	writes	engram server POST /observations/passive (tool results)	index.ts:3341-3376
gentle-engram	reads	engram server compaction summary archive	index.ts:3220-3258
gentle-engram	competes-with	mcp__engram__mem_* (same 23 tools, MCP)	pi mcp list 2026-12-11; EAHG-05 s6
gentle-engram	writes	session JSONL custom entries (effective-session)	index.ts:1719-1819
@sting8k/pi-vcc	overrides	Pi built-in compaction result	pi-vcc-config.json overrideDefaultCompaction=true; before-compact.ts:482,726-733
@sting8k/pi-vcc	subscribes	context (strip AUTO_CONTINUE)	before-compact.ts:465-471
@sting8k/pi-vcc	emits	pi.sendUserMessage follow-up after compact	before-compact.ts:753-756
pi-goal	subscribes	agent_settled -> dispatchContinuation	dist/index.ts:1045-1059
pi-goal	competes-with	bash tool_call (blocks stale/budget calls)	dist/index.ts:840-860
pi-goal	reads/writes	persisted goal state (persistGoal)	dist/index.ts:870-873
pi-goal	subscribes	session_compact (compaction_retry claim)	dist/index.ts:727,1061-1068
pi-high-availability	writes	HA config (saveConfig) + reads auth.json (source only)	extensions/index.ts:836-852
pi-high-availability	invokes	provider failover on turn_end error	extensions/index.ts:854-900
model-preflight(local)	writes	HA routes config file	extensions/model-preflight.mjs:280,312-332
model-preflight(local)	overrides	ctx.model/thinking via pi.setModel/setThinkingLevel	model-preflight.mjs:389-396
model-preflight(local)	reads	pi-ha-role-groups.json roleGroups	model-preflight.mjs:92-105
bash-fixer(ext-pack)	overrides	bash tool input (timeout rewrite) + blocks head/tail	extensions/bash-fixer/index.ts:1752-1774; runtime block this session
dcg-guard(ext-pack)	competes-with	bash-fixer on tool_call	extras/dcg-guard/index.ts:26-39
pi-tool-display	overrides	pi.registerTool (global wrapper)	src/tool-overrides.ts:2091-2115
questionnaire(local)	emits	pi.events herdr:blocked	extensions/questionnaire.ts:136,430
herdr-nvim-blocked(local)	emits	pi.events herdr:blocked	extensions/herdr-nvim-blocked/index.ts:45,51
herdr-agent-state(local)	subscribes	herdr:blocked -> Herdr socket write	extensions/herdr-agent-state.ts:11-19,211
beacon(local ext)	writes	/var/log/beacon-agent/runtime.jsonl (via beacon-hooks binary)	extensions/beacon.ts:11,147-162
beacon-local(MCP)	writes	/var/log/beacon-agent/runtime.jsonl (serve --log-path)	pi mcp list 2026-12-11
workflow-intent(local)	overrides	user input text (dispatch transform)	extensions/workflow-intent.mjs:328-339
workflow-intent(local)	requires	pi-extensible-workflows catalog fn	extensions/workflow-intent.mjs:286-299
gentle-pi skill-registry	reads	disk skill roots every before_agent_start	extensions/skill-registry.ts:991-1010
gentle-pi gentle-todo	overrides	appendSystemPrompt (rules block)	extensions/gentle-todo.ts:384-398
gentle-pi gentle-fast	overrides	provider payload service tier (when selection set)	extensions/gentle-fast.ts:48-67
gentle-pi child-safety	unverified	inert in primary (env guard)	extensions/child-safety.ts:14-16
cliproxyapi	competes-with	gentle-fast on before_provider_request	extensions/index.ts:608 (pause await)
pi-herdr-orchestration	writes	ORCH_DIR mailbox (orch_report/ask/reply)	extensions/index.mjs tools (9 orch_*); EAHG-05 s8
ponytail	overrides	returned {systemPrompt} legacy path	pi-extension/index.js:230-252
i-have-adhd	writes	session custom entry i-have-adhd-state	extensions/i-have-adhd.ts:22,190
i-have-adhd	reads	skill file + i-have-adhd.json	extensions/i-have-adhd.ts:52,72
pi-promptimize	invokes	ctx.modelRegistry.streamSimple on command only	extensions/promptimize/index.ts:464-489
pi-promptimize	unverified	settings promptimize.auto consumer	settings.json promptimize.auto=true; no pi.on in closure
gga(pre-commit hook)	invokes	gga run (fallback; wrapper absent)	.git/hooks/pre-commit per EAHG-05 s1.11
pi-extensible-workflows	writes	trajectory port 8190 + /root/.pi/workflows/projects/	settings extensionSettings.trajectory.port=8190; ss 2026-12-11
```

## 9. BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| Handler execution order for `before_agent_start` / `tool_call` / `session_start` | No component declares priority; Pi exposes no ordering introspection in this census | `--verbose` startup capture or a controlled probe turn adding marker handlers (out of scope: no config changes allowed) |
| Whether pi-ext-roles aliases win on a *live* role launch (F1 step 3-4) | Merge functions read end-to-end, but no role agent was launched in this census | One foreground workflow run with `role:"reviewer"` and no explicit model, reading the launch snapshot model |
| developer/researcher/scout/tests-expert skill inheritance (carried from EAHG-05 §9) | Role-file syntax alone ambiguous; not re-probed here | One child session per role with verbose skill listing |
| `promptimize.auto` consumer | No `pi.on` in entrypoint closure; settings key exists | Grep Pi core dist for `promptimize` (outside this ticket's component set) or upstream doc |
| `PROFILE_TIER_EVENT` emitter for gentle-fast (F8d) | Emitter search in filtered gentle-agents.ts was out of scope | One grep in the filtered file |
| Preflight vs HA shared lock on routes file (F4 race) | Lock usage of preflight write not established from the lines read | Read `model-preflight.mjs:260-340` in full + HA `saveConfig` lock name |
| Engram server-side dedupe (F3) | Server (Go) behaviour not in this host's readable source set | Server source or a controlled double-save probe (write action, out of scope) |
| Per-file LOADED proof for local tree beyond `questionnaire` (carried from EAHG-05 §1.4/§9) | `pi` has no extensions subcommand; runtime blocks prove bash-fixer + declared tools only | `--verbose` startup capture |
| Advisor default-enabled state (C10) | `modes.json autostart:false` (EAHG-05) vs controller `enabled` gate not traced to default | Read controller init (lines 54-120) or `/advisor status` in a probe session |
| Cross-worktree identity mismatch in practice (F7) | Mechanism read; no colliding launch observed | A workflow launch from worktree B with role defined in worktree A, comparing snapshot cwd/role origin |

## 10. Verification commands actually run

```bash
gh issue view 306 --repo darkrei08/pi-herdr-orchestration --json title,body,state,labels,url   # exit 0 (default view failed: Projects-classic GraphQL deprecation)
date -u +%Y-%m-%dT%H:%M:%SZ; git -C <eahg-06> rev-parse --abbrev-ref HEAD; git rev-parse HEAD  # research/eahg-06-cascades @ 5406717
pi --version; pi list | wc -l (57 lines, 5 filtered); pi mcp list                            # 8 servers, 108 tools
python3 (settings keys/packages/modelAliases/compaction counts; no secret values printed)     # §2.1, §5 tables
ps aux | grep -E 'graphify-mcp|engram mcp|fast-anything|beacon mcp' | wc -l                   # 81 at census
ss -ltnp | grep -E '8190|3010|9010'                                                           # all listening
python3 entrypoint-closure scans (pi.on/registerTool/imports per package, §2-§3)              # whole-tree scans rejected as false positives
codegraph context (MCP, main checkout, 8 nodes) + mcp__graphify__god_nodes (codemode)        # §8/F12 negative evidence
node scripts/lint.mjs (exit 0, 'lint: 82 files clean'); node scripts/check.mjs (exit 0, 'Required failures: 0', 'Compaction owner: pi-vcc')  # run for THIS work unit after GGA review round 3 demanded it; GGA gate itself runs at commit (C11)
```

Not run, stated honestly: no workflow launch, no compaction trigger, no role-agent probe, no `--verbose` startup capture (each would need config changes or write actions outside the ticket's read-only scope).

## 11. Acceptance criteria verdicts

| Criterion (issue #306) | Verdict | Where |
| --- | --- | --- |
| Edge-classified graph (static + observed sections) with citations | **PASS for static; PARTIAL for observed** (config, processes, tool declarations and one live `tool_call` block observed; handler execution/order not traced — §3 header, §9) | §2 static, §3 source-registered, classes §1.1, TSV §8 |
| Reconstructed cascades for every important event chain (trigger→handler→state→downstream→side-effect→termination) | **PASS** | C1-C11 (§4), each ending in its termination condition |
| Defect list (cycles/duplicates/conflicts) each with severity + affected components | **PASS** | F1-F13 (§6); explicit no-cycle finding F13 |
| Change-impact answer per important extension | **PASS** | §7 table (15 extensions) |
| Machine-readable edge list for EAHG-13 | **PASS** | §8 TSV (63 edges) |
| Online research via pi-data-search stack | **NOT USED, declared** | §0 — no `exa`/`web_search`/`rich_fetch` used; `gh` + local source + CodeGraph/Graphify MCP only |

## 12. Downstream ticket mapping

| Ticket | What this document supplies |
| --- | --- |
| EAHG-07 | §5/F1 (alias precedence settled from source; probe still recommended), F4/F8 (preflight vs HA routes) |
| EAHG-09 | C11/F8 (GGA fallback chain), F4 |
| EAHG-11 | C7/F7 (delegation depth + identity), C8/F11 (Herdr bus), §2.3 (three subagent switches re-verified) |
| EAHG-12 | §3 handler census + §9 (order unknowns that any runtime-trace ticket must close first) |
| EAHG-13 | §8 TSV edge list, §2 root table, §6 defect registry, §7 impact table |

## 12. Authorization status: BLOCKED_UNVERIFIED

Authorization status: BLOCKED_UNVERIFIED from the perspective of anyone reading this file.

This commit exists because the agent that produced this document was assigned to produce it, with the instruction to write one report file and commit it locally as `docs(research): EAHG-06 dependency and event cascade graph` on branch `research/eahg-06-cascades`, with no push, merge, tag, or issue edits. That instruction lives in the assigning conversation and in no artifact inside this repository, so nothing here proves it. A reviewer who needs authorization evidence should treat this document as unverified until the assignment is linked to the ticket, for example by a comment on #306 recording who authorized the local commit and its scope. (This mirrors EAHG-05 §9a, which passed review with the same disclosure.)

Scope actually exercised, recorded as the work unit:

| Field | Value |
| --- | --- |
| Repository | `darkrei08/pi-herdr-orchestration` |
| Worktree | `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-06` |
| Branch | `research/eahg-06-cascades` |
| Base | `54067175004b70f329fdd5ca7b7b35939021ca5d` (`origin/dev`) |
| Files in the commit | one added file, `docs/agent-harness-governance/research/eahg-06-cascades.md` |
| Commit id | not recordable inside the commit it identifies; the worker return for EAHG-06 reports the SHA and `git log --oneline research/eahg-06-cascades` shows it |
| Publication state | local only. No push, merge, tag, release or issue edit was performed |
