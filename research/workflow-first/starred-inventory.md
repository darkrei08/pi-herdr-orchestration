# ORCH-01 starred inventory (#284)

- Date (UTC): 2026-12-10
- Total starred repositories (authenticated user `darkrei08`): **578**
- Relevant starred repositories (this inventory): **82**
- Mandatory targets resolved but NOT starred (not counted above): `darkrei08/pi-herdr-orchestration` (this repo), `tintinweb/pi-subagents`. Reference-only, also not starred and not counted: `nicobailon/pi-subagents` (see mandatory section).
- Prior art: issue #202 in this repo (11 ranked candidates at v1.8.2 / `dev@e35727e`) is marked `yes (#202)`; its verdicts are not redone here.

## Commands used (exact)

```bash
gh api user/starred --paginate --jq '.[].full_name'   # complete paginated starred list -> 578 lines
gh api user/starred --paginate                       # same list with metadata, for relevance filtering
gh issue view 202 --repo darkrei08/pi-herdr-orchestration --json title,body,url,state
gh repo view <owner/name> --json nameWithOwner,url,description,licenseInfo,latestRelease,defaultBranchRef,pushedAt,stargazerCount
gh api repos/<owner>/<name>/commits/<defaultBranch> --jq .sha
gh api repos/<owner>/<name>/contents/package.json?ref=<defaultBranch>   # root package identity; 404 = no root package.json
gh search repos "pi-taskbus" --limit 5 --json fullName,description,stargazersCount,url
gh search repos "agent-beacon" --limit 5 --json fullName,description,stargazersCount,url
gh search repos "Agent Beacon agents" --limit 5 --json fullName,description,stargazersCount,url
gh search repos "pi-subagents" --limit 15 --json fullName,description,stargazersCount,url
```

GitHub returned intermittent HTTP 503/504 during metadata collection; affected entries were re-queried until `gh repo view`, branch SHA and package check all succeeded. No retries were left unresolved in the table below.

## Relevance filter

A starred repo is included when its name, description or topics match at least one of: Pi coding-agent extensions/core; subagents / nested delegation; deterministic or dynamic workflows for agents; task graphs / task trees / agent task management / parallel-agent worktrees; multi-agent orchestration / fleets; Herdr integration; agent supervision / observability / dashboards / TUI widgets / session resume; durable execution / checkpoints; model routing / budget / gateway / quota; event or interaction protocols for agents. All 11 #202 repos are starred and are included/marked regardless of the textual filter. When a match was ambiguous the repo is included with an `Unsure:` relevance note.

Excluded by that rule (examples, not counted): generic single-agent harnesses and domain skill/memory packs whose metadata names no orchestration, delegation, fleet, supervision, routing or task-graph mechanism - e.g. `anomalyco/opencode`, `openai/codex`, `anthropics/claude-code`, `NousResearch/hermes-agent`, `addyosmani/agent-skills`, `thedotmack/claude-mem`, `affaan-m/ECC`. This is a stated boundary, not a claim that they are irrelevant to agents in general.

`package` = root `package.json` at the default-branch HEAD (`name@version`), or `no root package.json`. Monorepos may declare packages in subdirectories; those were not searched. `SHA short` = first 7 chars of the default-branch HEAD SHA at collection time.

## Relevant starred repositories

| full_name | package | latest release | default-branch SHA short | license | relevance | in-202? |
| --- | --- | --- | --- | --- | --- | --- |
| 0cv/herdr-mobile-relay | — no root package.json | v0.29.3 | 451f970 | other | Approve/monitor Herdr agents remotely (supervision + event relay) | no |
| ag-ui-protocol/ag-ui | ag-ui@0.0.1 | release/2026-12-08 | e7a89e1 | mit | AG-UI agent-user interaction protocol (event/inter-agent communication protocol) | no |
| AgentOps-AI/agentops | — no root package.json | 0.4.21 | f8e907b | mit | AI agent monitoring + LLM cost tracking SDK (supervision/budget) | no |
| AgriciDaniel/claude-seo | — no root package.json | v2.7.1 | b209a09 | mit | Unsure/low: domain skill pack using 20 sub-agents (pattern only) | no |
| alibaba/open-code-review | @alibaba-group/open-code-review@0.0.0 | v1.14.11 | 6bb0753 | apache-2.0 | In-202 prior art only: deterministic agent review scope/bundling | yes (#202) |
| AltanS/collie | collie@1.32.1 | v1.32.1 | 27cfdd1 | mit | Herdr mobile client: monitor/reply to agents (supervision) | no |
| ArjunKheni/autonomous-software-agency | — no root package.json | v1.0.0 | b107d2b | mit | Multi-agent AI software agency with accountable agents + live dashboard (supervision) | no |
| Asymptote-Labs/agent-beacon | agent-beacon | v1.3.76 | 96c6554 | mit | Agent Beacon canonical: cross-harness self-improving memory layer (mandatory) | no |
| boadij/pi-herdsman | pi-herdsman@0.58.6 | v0.58.6 | b737c1a | apache-2.0 | Pi subagents + nested delegation + background supervision in Herdr | yes (#202) |
| cheaper-inference/OmniRoute | omniroute@3.8.56 | v3.8.55 | bbaaa16 | mit | LLM gateway: smart routing, quota-aware fallback, token compression (model routing/budget) | no |
| ChristianLempa/obsidian-pi | pi-agent@0.0.15 | 0.0.15 | f1447c5 | mit | Unsure: Pi-named repo, no description in starred metadata | no |
| croffasia/itsaplan | itsaplan@1.15.0 | v1.15.0 | 790d506 | agpl-3.0 | Project/issue tracker where teams and AI agents work side by side (task graph/management) | no |
| davebcn87/pi-autoresearch | pi-autoresearch@2.4.0 | v2.4.0 | da4de3e | mit | Pi extension: autonomous experiment loop | no |
| dbachelder/pi-btw | pi-btw@0.9.0 | v0.9.0 | de870e2 | mit | Pi extension: no description in starred metadata (unsure, Pi extension by name) | no |
| DeusData/codebase-memory-mcp | — no root package.json | v0.13.0 | 253ed63 | mit | In-202 prior art only: code knowledge graph MCP (test-impact design input) | yes (#202) |
| dimitritholen/pi-promptimize | pi-promptimize@1.3.0 | — none | 196acf6 | mit | Pi extension (generic Pi coding-agent extension) | no |
| drtikov/microbrainsforagents | — no root package.json | — none | ae96f98 | apache-2.0 | Deterministic tool router + runtime hypervisor/safety gate for coding agents (routing/supervision) | no |
| earendil-works/pi | pi-monorepo@0.0.3 | v1.9.0 | 4db1910 | mit | Pi core harness: agent loop + TUI (host for all Pi extensions) | no |
| EL4CTEO/shrink-anything | — no root package.json | v0.5.5 | 49383f3 | mit | In-202 prior art only: verifiable deletion sweep (check-gated cuts) | yes (#202) |
| elidickinson/pi-claude-bridge | pi-claude-bridge@0.13.3 | — none | a9a9b3a | mit | Pi inference provider via Claude Code subscriptions (model routing/access) | no |
| Forward-Future/loopy | — no root package.json | — none | 75966cb | mit | Library/skill for designing repeatable AI-agent workflows (dynamic workflows) | no |
| Gentleman-Programming/engram | — no root package.json | v3.7.2 | 2b5772c | mit | Persistent memory for AI coding agents, MCP/HTTP/CLI/TUI (gentle family) | no |
| Gentleman-Programming/gentle-ai | gentleman-ai-installer@1.0.0 | v5.3.0 | 00e3c72 | mit | Gentle AI suite: configures coding agents incl. Pi, memory/skills/MCP (mandatory) | no |
| Gentleman-Programming/gentle-shell | gentle-pi@5.3.0 | v5.3.0 | 60adce7 | mit | Pi-native workspace: parallel agents, live tasks, memory, permissions (mandatory) | no |
| Gentleman-Programming/gentleman-guardian-angel | — no root package.json | v2.10.1 | 4bf07a3 | mit | Gentleman Guardian Angel: provider-agnostic AI code review (gentle family) | no |
| google/elephant-goldfish-model | — no root package.json | v0.2.0 | 449cda0 | apache-2.0 | Plugin for designing/reviewing software with agents (multi-agent topic) | no |
| gotgenes/pi-anthropic-auth | @gotgenes/pi-anthropic-auth@3.8.0 | v3.8.0 | fc7636c | mit | Pi extension: Anthropic OAuth (provider access) | no |
| hazrid93/pi-diff-panel | pi-diff-panel@0.1.1 | v0.1.1 | e7f9cbf | mit | Pi extension: persistent diff TUI panel | no |
| headroomlabs-ai/headroom | — no root package.json | v0.46.0 | af9f752 | apache-2.0 | Token-compression proxy/library/MCP for coding agents (budget/context, unsure) | no |
| herdrdev/herdr | — no root package.json | v0.9.5 | fc0f99a | apache-2.0 | Herdr runtime your coding agents live on (Herdr integration host) | no |
| herdrdev/herdr-app | herdr-app-scripts | — none | 68723d0 | apache-2.0 | Herdr desktop app (agent supervision surface) | no |
| hrz6976/cpa-plugin-opencode-go-pool | — no root package.json | v0.2.0 | 96f00c8 | mit | CLIProxyAPI plugin: load-balance multiple accounts (model routing/pooling) | no |
| IAI-00-IAI/gentle-companion | @rgaricano/gentle-companion@0.8.0 | v0.8.0 | fd1ee8b | agpl-3.0 | Unsure: gentle-named, no description in starred metadata | no |
| IgorWarzocha/howaboua-agent-stuff | @howaboua/pi-stuff-monorepo@0.0.1 | @howaboua/pi-skill-harness-and-agent-engineering@0.0.11 | a0a2424 | mit | Unsure: monorepo of agent extensions/skills (Pi extension author) | no |
| inlet/herdr-sessions | — no root package.json | — none | 0579927 | mit | Herdr panel for closed agent sessions: branch/cost/resume (supervision + durable resume) | yes (#202) |
| iOfficeAI/AionUi | AionUi@2.2.2 | v2.2.2 | e108b6b | apache-2.0 | Cowork app teaming up 20+ CLI agents incl. ACP (multi-agent supervision/TUI) | no |
| johnlindquist/pi-emphasis | pi-emphasis@0.2.0 | — none | f884b73 | mit | Pi extension: TUI status pills/headings (TUI widget) | no |
| junhoyeo/tokscale | tokscale-monorepo@1.0.0 | v4.25.0 | 292f84c | mit | Track token usage across AI coding agents from terminal (budget/supervision TUI) | no |
| k0valik/pi-blackhole | pi-blackhole@0.5.20 | — none | 72f1d64 | mit | Pi extension: compaction + observational memory, per-worker model config | no |
| lajarre/pi-vim | pi-vim@0.16.0 | v0.16.0 | 3011576 | mit | Pi extension: Vim mode (generic Pi extension) | no |
| langfuse/langfuse | langfuse@4.97.0 | v4.97.0 | b846d73 | other | AI engineering platform: gateway, agent observability, evals, cost (supervision/budget/routing) | yes (#202) |
| leohenon/pi-anthropic-oauth | pi-anthropic-oauth@0.3.11 | — none | 443f24a | mit | Pi extension: Anthropic OAuth (provider access) | no |
| lmn451/pi-subagentura | pi-subagentura@4.5.2 | v4.5.2 | ab0b0a8 | mit | Pi subagents: orchestrator, reusable multi-agent workflows, attachable sub-agents | yes (#202) |
| mattpocock/sandcastle | @ai-hero/sandcastle@0.19.0 | v0.19.0 | e6ec1e2 | mit | Orchestrate sandboxed coding agents (TypeScript) - isolated execution | yes (#202) |
| max-sixty/worktrunk | — no root package.json | v0.84.0 | c508c1f | apache-2.0 | Git worktree CLI designed for parallel AI agent workflows | yes (#202) |
| mex-memory/mex | mex-agent@0.9.0-beta.2.1 | v0.9.0-beta.2.1 | 774cb91 | mit | In-202 prior art only: repo-local notes with staleness detection (context delivery) | yes (#202) |
| michaelmjhhhh/pi-atelier | pi-atelier@0.22.0 | v0.22.0 | 6ebcd02 | mit | Pi extension: status/menu/sidebar TUI widget | no |
| miskiewiczm/ccsessions | — no root package.json | v0.6.0 | c461004 | mit | TUI for browsing/previewing/resuming/managing Claude Code sessions (durable resume + TUI) | no |
| Moonhalf383/pi-taskbus | pi-taskbus@0.1.4 | — none | d40e9b2 | mit | Pi extension: task trees + checkpoints (Pi Taskbus canonical repo) | no |
| n8n-io/n8n | n8n-monorepo@3.6.0 | n8n@3.5.6 | 18088e0 | other | Unsure: generic workflow automation platform with AI (deterministic workflows, not agent-native) | no |
| nesszer/Win-CodexBar | — no root package.json | v0.70.0 | dfd8ea6 | mit | Windows usage stats for Codex/Claude Code (budget supervision) | no |
| NVlabs/SoL-Pi | sol-pi@0.1.1 | — none | 097fad0 | mit | Scaling auto-research loops for agent harnesses (unsure: Pi-adjacent harness loops) | no |
| obra/superpowers | superpowers@7.0.2 | v7.0.2 | 22f0b46 | mit | Agentic skills framework/methodology using subagents (unsure: framework, not Pi-specific) | no |
| opensec-git/Pi-Bolt | pi-monorepo@0.0.3 | bolt-v1.4.1 | 642f5d9 | mit | Pi coding agent compiled to native executable (Pi runtime variant) | no |
| paperclipai/paperclip | paperclip | v2026.1207.0 | f95d441 | mit | Agent task manager + org chart + budgets + runtime app | yes (#202) |
| rohitg00/agentmemory | @agentmemory/agentmemory@0.9.35 | v0.9.35 | d23b2d1 | apache-2.0 | Persistent memory for coding agents incl. Pi (topics: pi) - durable cross-session state, unsure | no |
| router-for-me/Cli-Proxy-API-Management-Center | cli-proxy-webui-react@0.0.0 | v1.29.6 | 34951f8 | mit | Management center/dashboard for CLIProxyAPI (routing supervision) | no |
| router-for-me/CLIProxyAPI | — no root package.json | v8.1.20 | 8aaf875 | mit | CLIProxyAPI proxy for AI subscriptions (model routing/access) | no |
| router-for-me/cpa-plugin-jshandler | — no root package.json | v1.1.0 | 3e22527 | mit | Unsure: CLIProxyAPI plugin, no description in starred metadata (routing ecosystem) | no |
| router-for-me/EasyCLIProxyAPI | cpa-gui | v0.3.142 | edc4d51 | mit | Desktop GUI for CLIProxyAPI, auto-configures AI agents (routing, unsure) | no |
| router-for-me/pi-cliproxyapi-provider | @router-for-me/pi-cliproxyapi-provider@1.5.1 | v1.4.0 | e7b71f1 | mit | Pi provider via CLIProxyAPI (model routing) | no |
| rustrak/rustrak | rustrak | v0.38.2 | 245f93c | agpl-3.0 | Error/performance/logs + AI agent traces (trace contract, unsure) | no |
| sebion7125/pi-protokoll | pi-protokoll@0.9.14 | — none | 8a535e6 | mit | Pi extension: context compaction for long sessions | no |
| sheprd-labs/sheprd | — no root package.json | v20261209.1 | 1a26af2 | apache-2.0 | Native Herdr client: sessions/workspaces/worktrees/agent activity (supervision) | no |
| siteboon/claudecodeui | @cloudcli-ai/cloudcli@1.37.12 | v1.37.12 | 92add90 | agpl-3.0 | Web/mobile UI to manage Claude Code/OpenCode/Codex sessions remotely (supervision) | no |
| SpinaBuilds/agent-discipline | — no root package.json | — none | a3ae7df | mit | Scored audit of a coding agents operating discipline (supervision, unsure) | no |
| SpinaBuilds/goodcode | — no root package.json | — none | 0d83a95 | mit | Host-agnostic multi-agent orchestration Agent Skill (spawn subagents) | no |
| stablyai/orca | orca@1.4.214 | v1.4.304 | 7238ddf | mit | Run a fleet of bot agents (Claude Code/Codex/etc.) desktop/mobile/remote (fleet orchestration) | no |
| stefanoginella/herdr-powertools | — no root package.json | — none | 9ad2e60 | apache-2.0 | Herdr desktop app tooling (Herdr integration) | no |
| steipete/CodexBar | — no root package.json | v0.86.0 | d4cbf11 | mit | Menu-bar usage stats for Codex/Claude Code (budget supervision) | no |
| sting8k/pi-vcc | @sting8k/pi-vcc@0.13.1 | v0.13.1 | 8b5ab22 | mit | Pi extension: lossless session compaction | no |
| Tencent/teamai-cli | teamai-cli@0.22.0 | v0.31.0 | 9d18798 | other | Unsure: 'Make Every Team AI Native' CLI (vague desc) | no |
| themartianapp/herdrup | — no root package.json | — none | 0e0ef3a | apache-2.0 | iOS Herdr client terminal (Herdr integration) | no |
| tinyhumansai/openhuman | openhuman-repo | v0.64.15 | 206a140 | gpl-3.0 | Agent harness claiming 500 agents on a VPS (fleet/durable execution, unsure scale) | no |
| tuxevil/tuxevil-rotator | tuxevil-rotator@4.8.3 | v4.8.3 | 955c756 | mit | Multi-provider AI proxy rotator: per-model routing + quota tracking (model routing/budget) | no |
| vekexasia/pi-config | pi-config@1.0.0 | — none | 57af4e1 | none detected (gh licenseInfo null) | Pi configuration (archived; moved to dotenv) - Pi ecosystem config | no |
| vekexasia/pi-ext-roles | @piewf/pi-ext-roles@0.2.1 | v0.2.0 | a7ab192 | mit | Pi role resolution/launcher (role routing for agents) | no |
| vekexasia/pi-extensible-workflows | pi-extensible-workflows-workspace@6.4.0 | v6.3.0 | a8c3e73 | none detected (gh licenseInfo null) | Deterministic multi-agent workflow orchestration + codemode for Pi (core dynamics) | no |
| vxcontrol/pentagi | — no root package.json | v2.3.0 | bfe9bf1 | mit | Unsure/low: domain multi-agent system (pentesting) - orchestration pattern | no |
| Willxup/cpa-usage-keeper | — no root package.json | v2.2.1 | 5f85ed0 | mit | CLIProxyAPI usage tracker with SQLite + dashboard (budget/supervision) | no |
| XicuM/smart-git | — no root package.json | — none | 97563e2 | mit | Herdr sidebar/diff pane beside agents (Herdr + agent TUI) | no |
| ZingerLittleBee/Heeler | — no root package.json | builds/0.1.27/78 | c34b874 | apache-2.0 | Agent console over Herdr TUI/desktop (supervision) | no |

## Mandatory-targets resolution

### `darkrei08/pi-herdr-orchestration` (NOT starred)

- Resolution: this repo; resolved directly with `gh repo view`.
- URL: https://github.com/darkrei08/pi-herdr-orchestration
- Description: Master and chief orchestration skill for PiWorkflow, Pi, Gentle AI, Engineering Excellence, Wizard-AI and Herdr.
- License: mit | Latest release: v1.11.0 (v1.11.0: Multi-Agent Orchestration Release) | Stargazers: 1 | Pushed: 2026-12-10T12:34:08Z
- Default branch: `main` | Default-branch HEAD SHA (full): `609d36cdc7acac16418814d7accbc7c86c12ab69`
- Package identity (root package.json): pi-herdr-orchestration@1.11.0

### `vekexasia/pi-extensible-workflows` (starred)

- Resolution: resolved directly with `gh repo view` (owner/name as given).
- URL: https://github.com/vekexasia/pi-extensible-workflows
- Description: Deterministic multi-agent workflow orchestration and codemode scripts for Pi
- License: none detected (gh licenseInfo null) | Latest release: v6.3.0 (v6.3.0) | Stargazers: 255 | Pushed: 2026-11-16T18:54:22Z
- Default branch: `main` | Default-branch HEAD SHA (full): `a8c3e7384031316e14fa38a633d78a607023e9b5`
- Package identity (root package.json): pi-extensible-workflows-workspace@6.4.0

### `Moonhalf383/pi-taskbus` (starred)

- Resolution: Pi Taskbus: canonical repo found by `gh search repos "pi-taskbus" --limit 5 --json fullName,description,stargazersCount,url`, which returned exactly one hit, `Moonhalf383/pi-taskbus`. It is also in the starred list.
- URL: https://github.com/Moonhalf383/pi-taskbus
- Description: A Pi extension that organizes work into task trees and checkpoints.
- License: mit | Latest release: none () | Stargazers: 4 | Pushed: 2026-12-01T03:16:55Z
- Default branch: `main` | Default-branch HEAD SHA (full): `d40e9b2a25d73dd143341a705faf77b1c34e09a7`
- Package identity (root package.json): pi-taskbus@0.1.4

### `tintinweb/pi-subagents` (NOT starred)

- Resolution: resolved directly with `gh repo view tintinweb/pi-subagents`; exists, but is NOT in the 578 starred list.
- URL: https://github.com/tintinweb/pi-subagents
- Description: Claude Code like Sub-Agents & Workflow Orchestration for Pi — parallel execution, live widget, fleet view, custom agent types, mid-run steering, claude compatible dynamic workflows and more ...
- License: mit | Latest release: v0.26.3 (v0.26.3) | Stargazers: 1541 | Pushed: 2026-12-10T09:41:52Z
- Default branch: `master` | Default-branch HEAD SHA (full): `3ebbb5ff04600191ed0ce5438a8a2836aca7b36f`
- Package identity (root package.json): @tintinweb/pi-subagents@0.26.3

### `lmn451/pi-subagentura` (starred)

- Resolution: other starred Pi subagent implementation: the only starred repo with `subagent` in its name (checked against the full 578 list); also in #202.
- URL: https://github.com/lmn451/pi-subagentura
- Description: Orchestrator, reusable multi-agent workflows and observable, attachable sub-agents for the Pi coding agent.
- License: mit | Latest release: v4.5.2 (v4.5.2) | Stargazers: 28 | Pushed: 2026-12-10T10:15:21Z
- Default branch: `master` | Default-branch HEAD SHA (full): `ab0b0a883c35b30c89bb1beb03e1833ece28a42d`
- Package identity (root package.json): pi-subagentura@4.5.2

### `boadij/pi-herdsman` (starred)

- Resolution: resolved directly with `gh repo view`; also in #202.
- URL: https://github.com/boadij/pi-herdsman
- Description: Asynchronous Pi subagents and agent fleet orchestration for parallel coding agents with nested delegation, background work, and supervision in herdr.
- License: apache-2.0 | Latest release: v0.58.6 (v0.58.6) | Stargazers: 252 | Pushed: 2026-12-10T15:07:11Z
- Default branch: `main` | Default-branch HEAD SHA (full): `b737c1a880b998ea90799395c263bc27f826a912`
- Package identity (root package.json): pi-herdsman@0.58.6

### `Gentleman-Programming/gentle-ai` (starred)

- Resolution: resolved directly with `gh repo view`.
- URL: https://github.com/Gentleman-Programming/gentle-ai
- Description: Gentle-AI configures the AI coding agents you already use: Claude Code, Cursor, OpenCode, Codex, Pi, and more. Choose persistent memory, Organic-Driven Development, curated skills, MCP servers, personas, and optional bounded review. Open source, no agent lock-in.
- License: mit | Latest release: v5.3.0 (v5.3.0 — Background Subagents On by Default, Steadier Native Review) | Stargazers: 9916 | Pushed: 2026-12-10T15:15:29Z
- Default branch: `main` | Default-branch HEAD SHA (full): `00e3c72bbac1aa7ae4b71432d24f772b2fb80a69`
- Package identity (root package.json): gentleman-ai-installer@1.0.0

### `Gentleman-Programming/gentle-shell` (starred)

- Resolution: resolved directly with `gh repo view`.
- URL: https://github.com/Gentleman-Programming/gentle-shell
- Description: Gentle Shell is a Pi-native workspace for AI-assisted development, bringing parallel coding agents, live tasks, Git diffs, persistent memory, and permission controls into one terminal interface. Powered by Gentle AI and Organic Driven Development (ODD).
- License: mit | Latest release: v5.3.0 (gentle-pi v5.3.0 — Gentle AI 5.3.0, Background Subagents by Default and a Dependable Auto Mode) | Stargazers: 3351 | Pushed: 2026-12-10T15:41:55Z
- Default branch: `main` | Default-branch HEAD SHA (full): `60adce7084e6226b548570e258f5ed75db3668f6`
- Package identity (root package.json): gentle-pi@5.3.0

### `Asymptote-Labs/agent-beacon` (starred)

- Resolution: Agent Beacon: `gh search repos "Agent Beacon agents"` returned [] (exact-phrase search), so the token search `gh search repos "agent-beacon" --limit 5 --json fullName,description,stargazersCount,url` was used; top hit `Asymptote-Labs/agent-beacon` (4413 stars at collection time), also in the starred list. Other hits were unrelated (blockchain/C2 beacons).
- URL: https://github.com/Asymptote-Labs/agent-beacon
- Description: The cross-harness, self-improving memory layer for AI agents. Join our community: https://discord.com/invite/zdNChS2fBu
- License: mit | Latest release: v1.3.76 (v1.3.76) | Stargazers: 4413 | Pushed: 2026-12-10T15:36:02Z
- Default branch: `main` | Default-branch HEAD SHA (full): `96c65547ff54872c380733a89412c6ddba037085`
- Package identity (root package.json): agent-beacon

### `nicobailon/pi-subagents` (NOT starred)

- Resolution: reference only, NOT starred: found by `gh search repos "pi-subagents" --limit 15 ...` as the largest Pi subagent implementation (4333 stars); verified absent from the 578 starred list, so it is not counted as a starred Pi-subagent implementation.
- URL: https://github.com/nicobailon/pi-subagents
- Description: Pi extension for async subagent delegation with truncation, artifacts, and session sharing
- License: mit | Latest release: v0.90.0 (v0.90.0) | Stargazers: 4333 | Pushed: 2026-12-09T05:42:50Z
- Default branch: `main` | Default-branch HEAD SHA (full): `aaddb33d186ade184a7af0fb42c11b902e6e2aa4`
- Package identity (root package.json): pi-subagents@0.90.0

Unresolved mandatory targets: **none**. Every mandatory target above resolved to a canonical `owner/name`; the only non-starred ones are `darkrei08/pi-herdr-orchestration` (this repo) and `tintinweb/pi-subagents`, plus the reference-only `nicobailon/pi-subagents`.

## Groups

### gentle (5 starred + 0 mandatory non-starred)

Gentleman-Programming family plus the gentle-named companion repo. Membership is by owner/name, not by function.

- `Gentleman-Programming/engram` (starred)
- `Gentleman-Programming/gentle-ai` (starred)
- `Gentleman-Programming/gentle-shell` (starred)
- `Gentleman-Programming/gentleman-guardian-angel` (starred)
- `IAI-00-IAI/gentle-companion` (starred)

### subagents (11 starred + 1 mandatory non-starred)

Starred Pi/generic subagent and multi-agent orchestration implementations (excluding `boadij/pi-herdsman`, which sits in the mandated taskbus-herdsman-beacon group, and `#202`'s `paperclipai/paperclip`/`mattpocock/sandcastle`, grouped by their task/execution role below).

- `AgriciDaniel/claude-seo` (starred)
- `ArjunKheni/autonomous-software-agency` (starred)
- `google/elephant-goldfish-model` (starred)
- `iOfficeAI/AionUi` (starred)
- `lmn451/pi-subagentura` (starred) - in #202
- `obra/superpowers` (starred)
- `SpinaBuilds/goodcode` (starred)
- `stablyai/orca` (starred)
- `Tencent/teamai-cli` (starred)
- `tintinweb/pi-subagents` (mandatory, NOT starred)
- `tinyhumansai/openhuman` (starred)
- `vxcontrol/pentagi` (starred)

### taskbus-herdsman-beacon (5 starred + 0 mandatory non-starred)

Pi Taskbus, pi-herdsman, Agent Beacon, and agent task-management apps.

- `Asymptote-Labs/agent-beacon` (starred)
- `boadij/pi-herdsman` (starred) - in #202
- `croffasia/itsaplan` (starred)
- `Moonhalf383/pi-taskbus` (starred)
- `paperclipai/paperclip` (starred) - in #202

### core-dynamics (61 starred + 1 mandatory non-starred)

Everything else relevant: Pi core/extensions, Herdr runtime/clients, deterministic/dynamic workflows, supervision/observability/TUI/cost, routing/budget, worktrees, protocols, and #202-only prior art.

- `0cv/herdr-mobile-relay` (starred)
- `ag-ui-protocol/ag-ui` (starred)
- `AgentOps-AI/agentops` (starred)
- `alibaba/open-code-review` (starred) - in #202
- `AltanS/collie` (starred)
- `cheaper-inference/OmniRoute` (starred)
- `ChristianLempa/obsidian-pi` (starred)
- `darkrei08/pi-herdr-orchestration` (mandatory, NOT starred)
- `davebcn87/pi-autoresearch` (starred)
- `dbachelder/pi-btw` (starred)
- `DeusData/codebase-memory-mcp` (starred) - in #202
- `dimitritholen/pi-promptimize` (starred)
- `drtikov/microbrainsforagents` (starred)
- `earendil-works/pi` (starred)
- `EL4CTEO/shrink-anything` (starred) - in #202
- `elidickinson/pi-claude-bridge` (starred)
- `Forward-Future/loopy` (starred)
- `gotgenes/pi-anthropic-auth` (starred)
- `hazrid93/pi-diff-panel` (starred)
- `headroomlabs-ai/headroom` (starred)
- `herdrdev/herdr` (starred)
- `herdrdev/herdr-app` (starred)
- `hrz6976/cpa-plugin-opencode-go-pool` (starred)
- `IgorWarzocha/howaboua-agent-stuff` (starred)
- `inlet/herdr-sessions` (starred) - in #202
- `johnlindquist/pi-emphasis` (starred)
- `junhoyeo/tokscale` (starred)
- `k0valik/pi-blackhole` (starred)
- `lajarre/pi-vim` (starred)
- `langfuse/langfuse` (starred) - in #202
- `leohenon/pi-anthropic-oauth` (starred)
- `mattpocock/sandcastle` (starred) - in #202
- `max-sixty/worktrunk` (starred) - in #202
- `mex-memory/mex` (starred) - in #202
- `michaelmjhhhh/pi-atelier` (starred)
- `miskiewiczm/ccsessions` (starred)
- `n8n-io/n8n` (starred)
- `nesszer/Win-CodexBar` (starred)
- `NVlabs/SoL-Pi` (starred)
- `opensec-git/Pi-Bolt` (starred)
- `rohitg00/agentmemory` (starred)
- `router-for-me/Cli-Proxy-API-Management-Center` (starred)
- `router-for-me/CLIProxyAPI` (starred)
- `router-for-me/cpa-plugin-jshandler` (starred)
- `router-for-me/EasyCLIProxyAPI` (starred)
- `router-for-me/pi-cliproxyapi-provider` (starred)
- `rustrak/rustrak` (starred)
- `sebion7125/pi-protokoll` (starred)
- `sheprd-labs/sheprd` (starred)
- `siteboon/claudecodeui` (starred)
- `SpinaBuilds/agent-discipline` (starred)
- `stefanoginella/herdr-powertools` (starred)
- `steipete/CodexBar` (starred)
- `sting8k/pi-vcc` (starred)
- `themartianapp/herdrup` (starred)
- `tuxevil/tuxevil-rotator` (starred)
- `vekexasia/pi-config` (starred)
- `vekexasia/pi-ext-roles` (starred)
- `vekexasia/pi-extensible-workflows` (starred)
- `Willxup/cpa-usage-keeper` (starred)
- `XicuM/smart-git` (starred)
- `ZingerLittleBee/Heeler` (starred)

Reference-only, not a group member (not starred): `nicobailon/pi-subagents` - see mandatory section.

## #202 prior-art cross-check

Issue #202 ranked 11 external candidates. All 11 are starred and appear in the table marked `yes (#202)`: DeusData/codebase-memory-mcp, alibaba/open-code-review, inlet/herdr-sessions, langfuse/langfuse, EL4CTEO/shrink-anything, max-sixty/worktrunk, paperclipai/paperclip, lmn451/pi-subagentura, mattpocock/sandcastle, mex-memory/mex, boadij/pi-herdsman. None was re-judged here; their relevance notes above only restate the #202 scope (test impact, review scope, run history, traces, verifiable deletion, worktree UX, dashboards, attach-and-continue, sandboxing, in-tree memory, transport boundary).

