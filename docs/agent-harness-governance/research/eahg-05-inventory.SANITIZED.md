> SANITIZED DERIVATIVE (IMP-01, 2026-12-11): host-absolute paths generalized to ~/... and process identifiers redacted. The original live-host inventory (research/eahg-05-inventory @199b8ec) is PRIVATE, bundle-only, and intentionally NOT promoted; its branch must never be pushed or merged. Component identities, versions, lifecycle states, and evidence structure are preserved.

# EAHG-05: Live host component inventory

**Ticket**: [EAHG-05 #303](https://github.com/darkrei08/pi-herdr-orchestration/issues/303)
**Parent map**: [EAHG #300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
**Observed at**: 2026-12-10T18:13Z
**Host**: Linux, 37 GiB RAM, Node v22.23.4, npm 12.2.3, bun 1.4.4
**Method**: read-only inspection of the live host. No configuration was modified. No credential file was read (`auth.json`, `ha.json`, `mcp-auth.json`, `cliproxyapi.json`, `models-store.json` values, and MCP `env`/`headers` values were excluded by policy).
**Evidence base**: `pi list`, `pi mcp list`, `pi --version`, filesystem reads, `git rev-parse`, `ps`/`ss` sampling, bounded aggregation over the 40 newest session files.

## 0. How to read this document

Every component row carries the same lifecycle vocabulary. A component can hold several facts at once; each fact needs its own evidence.

| State | Meaning | Evidence required |
| --- | --- | --- |
| INSTALLED | Bits present on disk | path exists, version resolvable |
| LOADED | Runtime registered the component in this session | `pi list`, `pi mcp list`, a registered tool or event, or the declared tool set |
| ENABLED | Configuration permits it (not filtered out, not switched off) | settings key, absence from an exclusion list |
| INVOKED | Observed use | tool-call counts in session metadata |
| INACTIVE | Present but nothing loads it | installed on disk, absent from every discovery root |
| DISABLED | Explicitly switched off by configuration | negative glob, `false` flag, policy file |
| UNKNOWN | Insufficient access to decide | recorded as `BLOCKED_UNVERIFIED` |

Evidence categories: `runtime` (observed behaviour of a running process), `source` (file content), `doc` (repository documentation), `upstream-claim` (third-party README/package metadata).

## 1. Acceptance criterion 1: complete component inventory

### 1.1 Runtime platform

| Field | Value |
| --- | --- |
| Canonical identity | `@earendil-works/pi-coding-agent` (Pi CLI) |
| Installed version | `1.8.0` |
| Entrypoint | `~/.local/bin/pi` → symlink to `~/.pi/agent/bin/pi` (`readlink -f`) |
| Managed install root | `~/.pi/agent/install` (`PI_MANAGED_INSTALL_ROOT`), layout `releases-v1` |
| Releases on disk | `1.7.0` (Nov 30), `1.8.0` (Dec 4, active) |
| Activation path | `install/managed-install.json` declares `entrypoint.type = symlink` |
| Config dir | `~/.pi/agent` (`PI_CODING_AGENT=true`) |
| Runtime config | provider `opencode-go`, model `deepseek-v4.1-flash`, reasoning `high`, HA group `testing` |
| Status | INSTALLED, LOADED, ENABLED, INVOKED |
| Command | `pi --version` → `1.8.0`; `readlink -f ~/.local/bin/pi` |
| Category | runtime |
| Confidence | high |
| Limitation | `~/.pi/agent/bin/pi` target not read (binary shim); `install/releases/1.7.0` retained but not referenced |
| Downstream | EAHG-06, EAHG-07 |

Evidence: `~/.pi/agent/install/current-version` = `1.8.0`; `~/.pi/agent/install/managed-install.json`; `~/.pi/agent/settings.json` key `lastChangelogVersion` = `1.8.0`.

### 1.2 Configuration roots and precedence

| Scope | Path | Status |
| --- | --- | --- |
| User (authoritative) | `~/.pi/agent/settings.json` (16840 B, mtime Dec 10 17:02) | INSTALLED, LOADED, ENABLED |
| Project (Pi) | `~/.pi/settings.json` | ABSENT |
| Project (repo) | `<repo>/.pi/settings.json` | ABSENT (repo `.pi/` holds only `pi-extensible-workflows/settings.json` and `workflow-owner.json`) |
| Extension settings | `~/.pi/agent/pi-extensible-workflows/settings.json` | INSTALLED, LOADED |
| Agent policy | `~/.pi/gentle-ai/background-subagents.json` = `{"policy":"off"}` | ENABLED (denies background subagents) |
| Caller context | `~/.pi/agent/AGENTS.md`, `~/AGENTS.md`, repo `AGENTS.md` | LOADED |

Effective user settings keys (values of secrets never read; the file contains no credential fields): `defaultProvider`, `defaultModel`, `defaultThinkingLevel`, `defaultTools`, `modelThinkingLevels` (9), `theme`, `packages` (28), `hideThinkingBlock`, `tuiMode`, `promptimize.auto`, `compaction` (`enabled`, `reserveTokens`, `keepRecentTokens`, `modelOverrides` with 132 entries), `extensionChangelogVersions` (27 historical keys), `notices` (4 flags), `retry.enabled=false`, `enabledModels` (12).

Resolution order verified: exactly one settings file is effective for package and hook configuration. No project-scope file exists, so no precedence conflict is possible today. A future project `.pi/settings.json` would silently shadow the user file for its keys but cannot remove user packages.

| Field | Value |
| --- | --- |
| Status | INSTALLED, LOADED, ENABLED |
| Command | `for f in ~/.pi/settings.json ~/.pi/agent/settings.json; do test -f ...` |
| Category | runtime |
| Confidence | high |
| Limitation | Precedence semantics beyond "file present/absent" taken from CLI help and observed behaviour, not from a precedence test with two conflicting files |
| Downstream | EAHG-06, EAHG-09 |

### 1.3 User packages (28 declared, 28 resolved)

Command: `pi list`. Every declared source resolves to an on-disk path. 5 entries carry the `(filtered)` marker meaning a resource allowlist excludes part of the package.

Git packages are exact clones; the revision is `git rev-parse HEAD` in each clone. npm packages carry no git revision, so identity is the registry tarball plus lockfile integrity (`~/.pi/agent/npm/package-lock.json`, `lockfileVersion 3`, all 16 lock entries carry `integrity`).

| # | Package / source | Version | Revision (git) or lock | Path | Provides | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | `git:github.com/vekexasia/chrome-cdp-skill@feat/cdp-ws-url` | 1.1.0 | `3826614d8f44` | `git/.../chrome-cdp-skill` | skill `chrome-cdp` | INSTALLED, LOADED (skill listed in every prompt), ENABLED |
| 1 | `git:github.com/vekexasia/pi-high-availability` | 2.1.0 | `4e7b963f1087` | `git/.../pi-high-availability` | `extensions/index.ts` | INSTALLED, LOADED, ENABLED |
| 2 | `git:github.com/vekexasia/pi-codex-image@fix-codex-image-generation-output` | 0.2.2 | `aae270f5354b` | `git/.../pi-codex-image` | extension + skill `image-generation` | INSTALLED, LOADED, ENABLED |
| 3 | `npm:pi-vim` | 0.16.0 | tarball | `npm/node_modules/pi-vim` | `./index.ts` | INSTALLED, LOADED, ENABLED |
| 4 | `npm:pi-markdown-preview` | 0.29.2 | tarball | `npm/node_modules/pi-markdown-preview` | `./index.ts` (preview export) | INSTALLED, LOADED, ENABLED |
| 5 | `git:github.com/DietrichGebert/ponytail` | 5.3.3 | `2f9ecb8af28c` | `git/.../ponytail` | extension + `./skills` (6 skills) | INSTALLED, LOADED, ENABLED |
| 6 | `packages/pi-omplike-advisor` | 0.0.0 (no version) | local dir | `packages/pi-omplike-advisor` | `extensions/advisor.ts` + `lib/` | INSTALLED, LOADED, ENABLED |
| 7 | `npm:@sting8k/pi-vcc` | 0.13.1 | tarball | `npm/node_modules/@sting8k/pi-vcc` | `index.ts` compaction engine | INSTALLED, LOADED, ENABLED; INVOKED unproven (see §4) |
| 8 | `git:github.com/vekexasia/pi-notify@feat/customizable-notifications` | 1.5.0 | `a0bb3d81e602` | `git/.../pi-notify` | `index.ts` | INSTALLED, LOADED, ENABLED |
| 9 | `git:github.com/gotgenes/pi-anthropic-auth` | 3.8.0 | `fc7636c5d9b1` | `git/.../pi-anthropic-auth` | `./src/index.ts` | INSTALLED, LOADED, ENABLED |
| 10 | `npm:gentle-pi` **(filtered)** | 5.2.1 | tarball | `npm/node_modules/gentle-pi` | extensions, themes, prompts, `./skills` | INSTALLED, LOADED (filtered), ENABLED (partly DISABLED) |
| 11 | `npm:pi-companion` | 0.5.2 | tarball | `npm/node_modules/pi-companion` | `./extensions/companion.ts` | INSTALLED, LOADED, ENABLED |
| 12 | `git:github.com/gwelinder/pi-extension-pack` **(filtered)** | no version field | `66ffb79bfafb` | `git/.../pi-extension-pack` | 9 extension dirs, 4 skills, 15 extra dirs | INSTALLED, LOADED (6 of ~28 resources), partly DISABLED |
| 13 | `npm:@router-for-me/pi-cliproxyapi-provider` **(filtered)** | 1.5.1 | tarball | `npm/node_modules/@router-for-me/pi-cliproxyapi-provider` | `extensions/index.ts` (tps filtered) | INSTALLED, LOADED, partly DISABLED |
| 14 | `npm:gentle-engram` | 0.8.0 | tarball | `npm/node_modules/gentle-engram` | `index.ts`; Engram provider bridge | INSTALLED, LOADED, ENABLED, INVOKED |
| 15 | `git:github.com/johnlindquist/pi-emphasis` | 0.2.0 | `f884b736c489` | `git/.../pi-emphasis` | `./index.ts` | INSTALLED, LOADED, ENABLED (`PI_EMPHASIS_GUIDANCE=0`) |
| 16 | `git:github.com/dimitritholen/pi-promptimize` | 1.3.0 | `196acf640e97` | `git/.../pi-promptimize` | `extensions/promptimize/index.ts` | INSTALLED, LOADED, ENABLED (`auto:true`) |
| 17 | `npm:pi-btw` | 0.9.0 | tarball | `npm/node_modules/pi-btw` | extension + `./skills` (`btw`) | INSTALLED, LOADED, ENABLED |
| 18 | `npm:@narumitw/pi-goal` | 0.55.13 | tarball | `npm/node_modules/@narumitw/pi-goal` | `dist/index.ts`, 16 event handlers | INSTALLED, LOADED, ENABLED |
| 19 | `npm:@piewf/herdr` | 6.4.0 | tarball | `npm/node_modules/@piewf/herdr` | `dist/index.js`, workflow↔Herdr handoff | INSTALLED, LOADED, ENABLED |
| 20 | `git:github.com/ayghri/i-have-adhd@main` | 0.5.0 | `658a9d0ff51e` | `git/.../i-have-adhd` | extension + skill | INSTALLED, LOADED, ENABLED, INVOKED (ADHD mode active) |
| 21 | `npm:pi-atelier` | 0.22.0 | tarball | `npm/node_modules/pi-atelier` | `extensions/index.ts` | INSTALLED, LOADED, ENABLED |
| 22 | `npm:pi-model-fit@0.4.17` | 0.4.17 | tarball | `npm/node_modules/pi-model-fit` | extension + `./SKILL.md` | INSTALLED, LOADED, ENABLED |
| 23 | `npm:pi-extensible-workflows` **(filtered)** | 6.4.0 | tarball | `npm/node_modules/pi-extensible-workflows` | 4 declared extensions, 1 filtered | INSTALLED, LOADED (3 of 4), partly DISABLED |
| 24 | `git:github.com/asymptote-labs/agent-beacon` | no version field | `96c65547ff54` | `git/.../agent-beacon` | 8 skills; telemetry CLI | INSTALLED, LOADED (skills), ENABLED |
| 25 | `git:github.com/darkrei08/pi-ext-roles@58b4031…` | 0.2.1 | `58b4031932ba` (branch `chore/toolchain-npm12-normalisation`) | `git/.../pi-ext-roles` | `src/extension.ts`, 21 roles, alias table | INSTALLED, LOADED, ENABLED |
| 26 | `npm:pi-herdr-orchestration` **(filtered)** | 1.11.0 | tarball | `npm/node_modules/pi-herdr-orchestration` | 4 extensions/workflows, 3 skills (1 filtered) | INSTALLED, LOADED, ENABLED, INVOKED |
| 27 | `git:github.com/sonSunnoi/pi-tool-display@e8a568b…` | 0.6.0 | `e8a568bed563` | `git/.../pi-tool-display` | `./index.ts` | INSTALLED, LOADED, ENABLED |

Installer of record: `~/.pi/agent/npm/package.json` (`name: pi-extensions`, `private: true`) lists 16 npm dependencies; the 13 git packages (entries 0, 1, 2, 5, 8, 9, 12, 15, 16, 20, 24, 25, 27) and 1 local package (entry 6) exist only in `settings.json#packages`. The remaining 14 entries are npm.

### 1.4 Implicit package: the config directory itself

`~/.pi/agent/package.json` declares `name: "pi-config"`, keyword `pi-package`, `pi.extensions: ["extensions"]`, `pi.skills: ["skills"]`. This is why `~/.pi/agent/extensions/*` loads even though `pi list` shows only the 28 user packages.

Proof of load: the `questionnaire` tool declared to this session is defined at `~/.pi/agent/extensions/questionnaire.ts:458` (`name: "questionnaire"`). `pi list` does not list `.` as a package.

| Local extension file | Bytes | Status |
| --- | --- | --- |
| `extensions/questionnaire.ts` | 15548 | INSTALLED, ENABLED, **LOADED (proven)** — its `questionnaire` tool is declared to this session. Not marked INVOKED: the sample in section 6 records no call to it |
| `extensions/beacon.ts` | 11151 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/light-web-search.ts` | 14943 | INSTALLED, ENABLED (explicitly allowlisted for role `scout`); LOADED unverified |
| `extensions/live-dashboard.ts` | 7996 | INSTALLED, ENABLED (explicitly allowlisted for the `pi-ext-roles` role group); LOADED unverified |
| `extensions/compact-tools.ts` | 11325 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/model-preflight.mjs` | 21500 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/workflow-intent.mjs` | 15545 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/answer.ts` | 8108 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/deep-think.ts` | 2923 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/fork-out.ts` | 2841 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/command-artifacts.ts` | 18340 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/herdr-agent-state.ts` | 6694 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/learning-opportunities-auto.ts` | 1408 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/show-system-prompt.ts` | 498 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/tmux-progress.ts` | 2413 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/vim-editor.ts` | 2649 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/pi-ha-bootstrap.mjs` | 643 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/agent-usage/index.ts` | — | INSTALLED, ENABLED; LOADED unverified |
| `extensions/herdr-nvim-blocked/index.ts` | — | INSTALLED, ENABLED; LOADED unverified |
| `extensions/cli-anything/index.ts` | 7317 | INSTALLED, ENABLED; LOADED unverified |
| `extensions/pi-ha-role-groups/*.ts,*.mjs` | 7 files | INSTALLED, ENABLED; LOADED unverified |
| `extensions/heeler-session.js` | 23094 | INSTALLED; LOADED **UNKNOWN** (not `.ts`/`.mjs`; no `.js` discovery rule confirmed) |
| `extensions/model-preflight.js` | 245 | INSTALLED, superseded by the `.mjs`; not imported by anything observed |
| `extensions/lib/compact-rendering.ts` | 1733 | library, not an extension entrypoint |

LOADED is proven at tree level: the config-dir package contract is in force, and one member (`questionnaire.ts`) provably registers a tool into this session. Per-file membership is not enumerated, because `pi` exposes no `pi extensions` subcommand, so every other row stays at ENABLED with LOADED unverified. The distinction matters: the tree loads, but no evidence here shows that any individual file beyond `questionnaire.ts` did.

### 1.5 MCP servers (8 configured, 8 connected)

Command: `pi mcp list`. Config: `~/.pi/agent/mcp.json` (key `mcpServers`, 8 entries, no `env`/`headers` values present).

| Server | Transport | Endpoint | Tools | Exposure | Status |
| --- | --- | --- | --- | --- | --- |
| `browseros-neo` | HTTP | `http://127.0.0.1:9010/mcp` | 24 | deferred | LOADED, connected |
| `codegraph` | stdio | `codegraph serve --mcp` (1.6.2, `~/.bun/bin/codegraph`) | 1 | codemode | LOADED, connected |
| `context7` | stdio | `npx -y --package=@upstash/context7-mcp@2.2.5 -- context7-mcp` | 2 | codemode | LOADED, connected |
| `engram` | stdio | `engram mcp --tools=agent` (3.7.2, `/usr/local/bin/engram`) | 23 | deferred | LOADED, connected, INVOKED (`mem_save`×4, `mem_judge`×4, `mem_search`×1, `mem_get_observation`×1) |
| `fast-anything` | stdio | `fast-anything mcp` (`~/.bun/bin/fast-anything`) | 8 | codemode | LOADED, connected |
| `firecrawl-local` | HTTP | `http://127.0.0.1:3010/mcp` | 29 | deferred | LOADED, connected |
| `graphify` | stdio | `~/.local/bin/graphify-mcp ~/.graphify/global-graph.json` | 10 | codemode | LOADED, connected |
| `beacon-local` | stdio | `beacon mcp serve --log-path /var/log/beacon-agent/runtime.jsonl` | 11 | deferred | LOADED, connected |

Total registered MCP tools: 108. Two of eight servers reach external network services (`browseros-neo` container, `firecrawl-local` container); both listen on loopback only (`ss -ltnp`: `127.0.0.1:9010`, `127.0.0.1:3010`, both `docker-proxy`).

### 1.6 Services and CLIs on PATH

| Binary | Path | Version | Role | Status |
| --- | --- | --- | --- | --- |
| `pi` | `~/.local/bin/pi` → `~/.pi/agent/bin/pi` | 1.8.0 | agent CLI | LOADED, INVOKED |
| `gga` | `~/.local/bin/gga` | v2.10.1 | Guardian Angel review gate | LOADED (git hook), ENABLED |
| `engram` | `/usr/local/bin/engram` | 3.7.2 | memory server | LOADED, INVOKED |
| `graphify` | `~/.local/bin/graphify` | not probed | graph builder | LOADED via MCP variant |
| `graphify-mcp` | `~/.local/bin/graphify-mcp` | not probed | MCP server | LOADED |
| `codegraph` | `~/.bun/bin/codegraph` | 1.6.2 | semantic index (bun) | LOADED |
| `fast-anything` | `~/.bun/bin/fast-anything` | not probed | profiler MCP | LOADED |
| `herdr` | `~/.local/bin/herdr` | 0.9.5 | terminal multiplexer | INSTALLED, ctx-provided |
| `beacon` | `/usr/bin/beacon` | not probed | trace collector | LOADED |
| `sqz` | `/usr/local/bin/sqz` | not probed | output compressor | INSTALLED, doc-level only |

Service on a port: PiWorkflow trajectory publisher on `127.0.0.1:8190` (`ss -ltnp`, `node` pid <redacted>), from `pi-extensible-workflows/settings.json` → `extensionSettings.trajectory.port = 8190`.

### 1.7 PiWorkflow surface

| Field | Value |
| --- | --- |
| Canonical identity | `npm:pi-extensible-workflows` 6.4.0 + `npm:@piewf/herdr` 6.4.0 (both from `vekexasia/pi-extensible-workflows`, herdr is `packages/extensions/herdr`) |
| Declared entrypoints | `./dist/src/index.js`, `./dist/starter/index.js`, `./dist/subagents/index.js` **filtered**, `./dist/trajectory/index.js` |
| Tool names declared in source | `workflow`, `workflow_catalog`, `workflow_result`, `agent`, `codemode`, `mcp`, `shell`, `steer_subagent`, `get_subagent_result` — read from `dist/src/index.js`, not enumerated from the live runtime. The `workflow`, `workflow_catalog` and `workflow_result` names also appear in the live tool set; the subagent names do not. |
| Delegation scope | Three delegation paths are supported here: the `workflow` tool, `pi-ext-roles` role dispatch, and this package's own control plane (`orch_*` tools). The subagent runtime is an unsupported, disabled runtime, not a fourth path: its entrypoint is filtered (`!dist/subagents/index.js`) and its flag is `false`. `agent`, `steer_subagent` and `get_subagent_result` are therefore registered names in the package source, not an available delegation route in this installation. |
| Event handlers | `tool_execution_start`, `tool_execution_end`, `session_shutdown`×3, `session_start`×2, `resources_discover`, `tool_result` |
| Prompts | `./starter/prompts` |
| Runtime state | `~/.pi/workflows/projects/` (570 entries), `trajectory.lock`, `trajectory.lock.startup` |
| Settings | `~/.pi/agent/pi-extensible-workflows/settings.json`: `herdr.enableFullyInspectableMode=true`, `trajectory.port=8190`, `subagents.enabled=false`; 5 model aliases |
| Status | INSTALLED, LOADED, ENABLED, INVOKED (`workflow`×1, `workflow_catalog`×1 in sample) |
| Category | source + runtime |
| Confidence | high for tools/events, medium for prompt injection ordering |
| Downstream | EAHG-06, EAHG-11 |

Repo-side workflow files (this package): `workflows/pr-follow.mjs` (19736 B) declared in `package.json#pi.extensions`, plus `extensions/index.mjs`, `extensions/capability-preflight.mjs`, `extensions/workflow-autostart.mjs`. Repo `.pi/workflow-owner.json` = `{"workflowOwner":"pi-herdr-orchestrator"}`.

### 1.8 Skills

Discovery roots, counted with `os.listdir` plus `os.path.islink`:

| Root | Entries | Real dirs | Symlinks | Dangling |
| --- | --- | --- | --- | --- |
| `~/.agents/skills` (canonical) | 241 | 241 | 0 | 0 |
| `~/.pi/agent/skills` (Pi-only) | 9 | 8 | 1 | 0 |
| `~/.claude/skills` | 193 | 89 | 104 | **12** |
| `~/.codex/skills` | 66 | 2 | 64 | **12** |

Package-provided skill roots, additionally loaded: `gentle-pi/skills` (16: `branch-pr`, `chained-pr`, `cognitive-doc-design`, `comment-writer`, `design`, `gentle-ai`, `gentle-ui-design`, `issue-creation`, `judgment-day`, `provider-defect-report`, `rdd-defect-workflow`, `skill-creator`, `skill-improver`, `skill-registry`, `tui-design`, `work-unit-commits`), `pi-herdr-orchestration/skills` (3, one filtered), `pi-extension-pack/skills` (4 of 4 selected), `ponytail/skills` (6), `pi-btw/skills` (1), `pi-model-fit/SKILL.md` (1), `agent-beacon/agent-skills/skills` (8), `pi-codex-image/skills` (1), `chrome-cdp-skill/skills` (1), `i-have-adhd/skills` (1).

Pi-only skills in `~/.pi/agent/skills/`: `anything-suite`, `container-test-matrix`, `graphify`, `issue-ops`, `learning-opportunities`, `orient`, `sleepytoken-overnight`, `tigerstyle` plus the symlink `gentle-ai → ../npm/node_modules/gentle-pi/skills/gentle-ai`.

**Symlink finding**: `gentle-ai` is both a package-provided skill (via `npm:gentle-pi` → `./skills`) and a symlink in the Pi-only root pointing at the same directory. The Pi-only root is meant for Pi-exclusive skills; this is a self-referential duplicate of a package resource.

**Dangling symlinks** (12, identical set in both `.claude` and `.codex` roots): `reusable-data-search`, `sdd-apply`, `sdd-archive`, `sdd-design`, `sdd-explore`, `sdd-init`, `sdd-onboard`, `sdd-propose`, `sdd-research`, `sdd-spec`, `sdd-tasks`, `sdd-verify`. All point into `~/.agents/skills/<name>`, which no longer contains them. This is residue of the removed SDD pipeline.

### 1.9 Role-level skill allowlists (`pi-ext-roles` 0.2.1, rev `58b4031932ba`)

Root allowlist `~/.pi/agent/pi-ext-roles/settings.json`:

- `skills`: `!*` then 17 positive entries (`image-generation`, `engineering-excellence`, `pi-extensible-workflows`, `pi-herdr-orchestrator`, `project-memory`, `research`, `code-review`, `tdd`, `work-unit-commits`, `writing-for-agents`, `gentle-ai`, `ponytail*`, `impeccable`, `design-taste-frontend`, `phantom-ui`, `pi-model-fit`, `skillopt-sleep`)
- `extensions`: `!*` then `builtin:codemode`, `builtin:tool-search`, `builtin:mcp`, `live-dashboard.ts`, `pi-anthropic-auth/**`, `pi-codex-image/**`, `@sting8k/pi-vcc/**`, `pi-omplike-advisor/**`, `pi-cliproxyapi-provider/extensions/index.ts`, `light-web-search.ts`, `ponytail/**`
- `tools`: [`tool_search`]
- `modelAliases`: 21 entries, one per role (`<role>-model` → `provider/model[:effort]`)

21 role files in `~/.pi/agent/pi-ext-roles/roles/`, each with `model`, `tools` (all start with `!*`), and most with `skills: ["!*", ...]`. Per-role skill sets observed: `architect` 5, `data-engineer` 3, `debugger` 4, `developer` (open list, no `!*`), `market-researcher` 3, `marketing-strategist` 2, `product-designer` 4, `qa` 2, `release` 2, `researcher` 4 (no `!*`), `reviewer` 7, `scout` 2 (no `!*`), `security` 3, `sre` 2, `summarizer` `["!*"]`, `technical-writer` 3, `tests-expert` (none declared), `verifier` 2, `visual-designer` 3, `oracle` (none), `companion` (none).

`developer`, `researcher`, `scout` and `tests-expert` do **not** start their `skills` list with `!*`, so they declare no role-level bound. Whether they inherit the root `skills` allowlist from `pi-ext-roles/settings.json` or fall through to every discovered skill is not established by configuration alone; recorded under `BLOCKED_UNVERIFIED`.

### 1.10 Companion configuration surfaces

| File | Keys (values redacted where secret-bearing) | Status |
| --- | --- | --- |
| `pi-ha-role-groups.json` | `roleGroups` (21 role→group), `reviewerGroup: reviewer`, `freeRoutes` (4) | ENABLED (`PI_HA_GROUP=testing`) |
| `pi-ha-role-groups` extension dir | `bind.ts/.mjs`, 5 group modules | LOADED |
| `subagents.json` | `default_model`, `default_effort`, 4 `review_profiles` | INACTIVE (subagents disabled) |
| `modes.json` | `modes.advisor` (provider, modelId, thinkingLevel, `autostart:false`) | ENABLED, INACTIVE (autostart off) |
| `pi-goal.json` | `retryUsageLimits:false`, `rpc.enabled:true`, continuation limits (25/3) | ENABLED |
| `pi-vcc-config.json` | `overrideDefaultCompaction:true`, `smartKeepTail:true`, `continueAfterThresholdCompact:true`, `summarizeBranches:true` | ENABLED |
| `models.json` | provider keys `openrouter`, `openai-codex` | INSTALLED |
| `cliproxyapi-models.json` | 90 models, 9 `fastModelIds`, `fastMode`, fetch timestamp | INSTALLED (catalog cache) |
| `trust.json` | 10 trusted project paths | ENABLED |
| `keybindings.json` | 3 rebinds | ENABLED |
| `pi-atelier.json` | present, permissions-restricted; not read | UNKNOWN |
| `npm_list_ignore.txt`, `pi-packages.txt` | legacy lists | INACTIVE |

### 1.11 Git hooks

| Field | Value |
| --- | --- |
| `core.hooksPath` | unset (empty output, exit 1) in the worktree and in `~/git/personale/pi.dev/pi-herdr-orchestration` |
| Active non-sample hooks | `pre-commit` only (265 B, Oct 9), in `~/git/personale/pi.dev/pi-herdr-orchestration/.git/hooks/` |
| Hook body | dispatches `agents/gga-pi/run-gga.sh` if executable, else `gga run` |
| Resolution today | `$repo/agents/gga-pi/run-gga.sh` does not exist in this worktree, so the fallback `gga run` executes |
| Worktree exposure | worktrees share the common `.git/hooks` dir, so every worktree of this repo inherits the GGA gate |
| Status | ENABLED, INVOKED — observed executing five times on 2026-12-10 during the commit attempts of this ticket: four runs returned `STATUS: FAILED` on documentation-accuracy findings, the fifth returned `STATUS: PASSED` and allowed the commit. Every run logged a provider failover, so the gate works but depends on a fallback model. |
| Category | runtime + source |
| Confidence | high for the hook firing and for the fallback path being the one that runs; medium for verdict stability across providers |
| Limitation | `agents/gga-pi/run-gga.sh` was expected under a `dotenv` checkout that no longer exists, so the hook always falls through to `gga run`. All five observed runs needed the `gemini-4-hydrogen-xhigh` → `gpt-6-sol` failover, so verdict quality here is the fallback model's, not the configured reviewer's. |
| Downstream | EAHG-06, EAHG-09 |

### 1.12 Repo-owned environment check (independent corroboration)

`node scripts/check.mjs` in this package is the repository's own capability probe. It is a second, independent inventory view, and it agrees with the findings above while naming components that neither `pi list` nor `pi mcp list` reports.

| Field | Value |
| --- | --- |
| Command | `node scripts/check.mjs` (exit 0, `Required failures: 0`) |
| Runtime components it confirms | `pi 1.8.0`, `gga v2.10.1`, `herdr 0.9.5`, `codegraph 1.6.2`, `sqz 1.9.0`, `skills-cli 1.9.0`, `rtk 0.50.0`, `wizard-ai 0.49.0`, `graphify`, `llmlingua`, `toon-lea`, `docker 26.1.5`, `docker-compose 2.26.1`, `cargo 1.100.1`, `rustc 1.100.1`, `gh 2.46.0`, `node v22.23.4`, `git 2.47.3` |
| Pi-side components it confirms | `pi-extensible-workflows 6.4.0`, `gentle-pi 5.2.1`, `gentle-engram 0.8.0`, `@sting8k/pi-vcc 0.13.1`, `@piewf/pi-ext-roles 0.2.1`, `pi-codex-context 0.1.0` |
| Components only this probe names | `herdr-core` (`hc 0.1.22`), `herdr-protocol`, `heeler-plugin` (0.13.0), `heeler-host-helper` (0.5.23), `pi-compaction-owner`, `rust-orchestrator-core`, `gentle-pi-package-binary`, the `skill-*` and `skills-*` link sets, `project-skill-collisions`, and the temp-space probe |
| Declared MISSING | `@adamjen/pi-vcc`, `herdr-app` |
| Compaction verdict | `Compaction owner: pi-vcc`, an independent confirmation of section 4 |
| Status | RUN, exit 0 |
| Category | runtime (repo-owned probe) |
| Confidence | high for presence; medium for the `heeler` and `herdr-core` identities, whose install paths this probe does not print |
| Limitation | the probe reports presence, not load state. Its `pi-codex-context (0.1.0)` INSTALLED line agrees with section 2.2, where that package is INACTIVE as a Pi package |

Three components in this list appear in no other source checked here: `heeler-plugin 0.13.0`, `heeler-host-helper 0.5.23` and `herdr-core hc 0.1.22`. The local file `extensions/heeler-session.js` (23094 B) is the only other trace of a `heeler` component on this host. Their install paths and activation mechanism are UNKNOWN and recorded in section 9.

## 2. Acceptance criterion 2: inactive, disabled/excluded and legacy components

### 2.1 Explicitly disabled / excluded by configuration

| Component | Exclusion | Effect | Evidence |
| --- | --- | --- | --- |
| `gentle-pi/extensions/gentle-agents.ts` | `-extensions/gentle-agents.ts` | subagent orchestration extension not loaded | `settings.json#packages[10]` |
| `gentle-pi/extensions/gentle-ai.ts` | `-extensions/gentle-ai.ts` | gentle-ai extension not loaded | same |
| `gentle-pi/extensions/gentle-shell.ts` | `-extensions/gentle-shell.ts` | shell extension not loaded | same |
| `gentle-pi/extensions/quiet-tools.ts` | `-extensions/quiet-tools.ts` | quiet tool rendering not loaded | same |
| `gentle-pi/extensions/pi-pretty.ts` | `-extensions/pi-pretty.ts` | pretty renderer not loaded | same |
| `gentle-pi/extensions/codegraph-tools.ts` | `-extensions/codegraph-tools.ts` | gentle codegraph tools replaced by the `codegraph` MCP server | same |
| `pi-cliproxyapi-provider/extensions/tps.ts` | `-extensions/tps.ts` | TPS meter not loaded | `packages[13]` |
| `pi-extensible-workflows/dist/subagents/index.js` | `!dist/subagents/index.js` | subagent runtime not registered | `packages[23]` |
| `pi-extensible-workflows` `extensionSettings.subagents.enabled` | `false` | second, independent switch | `pi-extensible-workflows/settings.json` |
| gentle-ai background subagents | `{"policy":"off"}` | third, independent switch | `~/.pi/gentle-ai/background-subagents.json` |
| `pi-herdr-orchestration/skills/pi-herdr-orchestrator` (package copy) | `!skills/pi-herdr-orchestrator` | package skill suppressed in favour of the canonical linked copy | `packages[26]` |
| `pi-extension-pack/extensions/codex-ui-gallery` | not in allowlist | not loaded | `packages[12]` allowlist |
| `pi-extension-pack/extensions/duel-deck` | not in allowlist | not loaded | same |
| `pi-extension-pack/extensions/meta-muse` | not in allowlist | not loaded | same |
| `pi-extension-pack/extensions/pi-memory-system` | not in allowlist | not loaded (Engram occupies this role) | same |
| `pi-extension-pack/extras/*` except `dcg-guard` | not in allowlist | 14 of 15 extra dirs excluded: `codex-mode-toggle`, `local-skill-snapshots`, `model-instructions`, `operating-principles`, `process-fixer`, `retired`, `skill-gateway`, `skill-observer`, `skill-update-checker`, `subagent-model-defaults`, `tool-profiles`, `worker-prompt-compiler`, `zz-harness-telemetry`, `zz-tool-output-budget` | same |

Three independent switches all disable subagent delegation. Any one of them is sufficient; the redundancy is what makes the configuration robust against partial reversion, and it is also what makes a partial re-enable silently ineffective.

### 2.2 Installed but INACTIVE (bits on disk, nothing loads them)

| Component | Path | Why inactive | Evidence |
| --- | --- | --- | --- |
| `pi-codex-context` | `~/.pi/agent/packages/pi-codex-context` | not in `settings.json#packages`; superseded by `pi-vcc` | `pi list` omits it |
| git clone `darkrei08/pi-companion` `1014533a4854` | `git/.../pi-companion` | superseded by `npm:pi-companion` | no matching `packages[]` entry |
| git clone `darkrei08/gentle-shell` `e6f8735cd8fe` | `git/.../gentle-shell` | no `packages[]` entry; `gentle-shell.ts` also filtered | same |
| git clone `darkrei08/pi-skill-fit` `a82257cd82ee` | `git/.../pi-skill-fit` | no `packages[]` entry; only the `pi-skill-fit` skill remains under `~/.agents/skills` | same |
| git clone `darkrei08/pi-cockpit-tools-sync` `b7a3d078f897` | `git/.../pi-cockpit-tools-sync` | no `packages[]` entry | same |
| git clone `darkrei08/pi-herdr-orchestration` `662d46497a75` | `git/.../pi-herdr-orchestration` | superseded by `npm:pi-herdr-orchestration` | same |
| `pi-herdsman` state tree | `~/.pi/agent/pi-herdsman/{locks,evidence,results,runtime,evidence-ref-reservations,result-ref-reservations}` | no package, no entrypoint; residual state | `ls`, absence from `pi list` |
| `subagents/` | `~/.pi/agent/subagents` (245 entries) | written by the disabled subagent runtime | `ls`, `subagents.enabled=false` |
| `gentle-agents/` | `~/.pi/agent/gentle-agents/{catalog,presence,sessions,tasks,transport}` | written by the filtered `gentle-agents.ts` | `ls`, negative glob |
| `companion/` | `~/.pi/agent/companion` (19 hash dirs) | companion session cache, populated out of band | `ls` |
| `pi-pretty/fff` | `~/.pi/agent/pi-pretty/fff` | filter target gone | `ls`, negative glob |
| `pi/agent/pi-extensible-workflows` | `~/.pi/agent/pi/agent/pi-extensible-workflows` | stale nested copy | `find` |
| `pi-extensible-workflows/roles.legacy.1791534808/` | 12 role `.md` files | pre-`pi-ext-roles` role set, superseded | `ls` |
| `settings.json.bak-*` (7 files) | `~/.pi/agent/` | snapshots; inert | `ls` |
| `mcp.json.bak-20261209` | `~/.pi/agent/` | identical server set to live config | diff of server names |
| `npm_list_ignore.txt`, `pi-packages.txt` | `~/.pi/agent/` | legacy bookkeeping | `ls` |
| `~/.gga` symlink | `~/.gga → ~/git/personale/dotenv/.gga` | **target does not exist** | `ls -la`, `ls` of target |
| 12 dangling skill symlinks | `~/.claude/skills`, `~/.codex/skills` | SDD pipeline removed | `os.path.islink` + `os.path.exists` |
| `~/.pi/workflows/scripts/*` (7 files) | `~/.pi/workflows/scripts` | one-off Sept 21 migration scripts | `ls` |

A row is absent from this table when its load state is UNKNOWN rather than inactive. `@piewf/pi-ext-roles` 0.2.1 (`npm/node_modules/@piewf/pi-ext-roles`) is installed and resolvable as a transitive dependency of the loaded `@piewf/herdr`, and `pi list` does not show it as a user package; absence from `pi list` does not prove its extension entrypoint is unregistered, so it is recorded as UNKNOWN in section 9 rather than INACTIVE.

### 2.3 Legacy components (superseded design, still present)

| Legacy artefact | Superseded by | Residual risk |
| --- | --- | --- |
| `pi-extensible-workflows/roles.legacy.1791534808/` | `pi-ext-roles/roles/` | two role definitions exist for the same names; a reader can pick the wrong one |
| git clones `pi-companion`, `pi-herdr-orchestration`, `pi-skill-fit`, `gentle-shell`, `pi-cockpit-tools-sync` | npm equivalents or removal | stale code that looks installable and is one `pi install` away from being live |
| `pi-codex-context` package + `extensions/lib/compact-rendering.ts` | `@sting8k/pi-vcc` compaction | two context-reduction implementations on disk, one loaded |
| SDD pipeline (`sdd-*`) | `pi-herdr-orchestrator` / `dev-flow` | 12 dangling symlinks in two harness roots; tooling that enumerates skills will report broken entries |
| `npm_list_ignore.txt`, `pi-packages.txt` | `settings.json#packages` | a hand-maintained list that disagrees with the authoritative file |
| `~/.pi/agent/pi/` nested copy | live config dir | duplicate `MODELS.md` and nested workflows dir |

## 3. Model routing and aliases

| Mechanism | Source | Detail |
| --- | --- | --- |
| Default route | `settings.json` | provider `cliproxyapi`, model `go/deepseek-v4.1-flash`, thinking `high` |
| Session override | env | `PI_PROVIDER=opencode-go`, `PI_MODEL=deepseek-v4.1-flash`, `PI_REASONING_LEVEL=high` |
| `enabledModels` | `settings.json` | 12 patterns: `cliproxyapi/go/*` (3), `cliproxyapi/*` (5), `opencode-go/*` (4) |
| `modelThinkingLevels` | `settings.json` | 9 per-model thinking overrides |
| Role aliases | `pi-ext-roles/settings.json` | 21 `<role>-model` aliases |
| Workflow aliases | `pi-extensible-workflows/settings.json` | 5 aliases (`developer`, `reviewer`, `oracle`, `researcher`, `scout` → `cliproxyapi/gpt-5.6-sol:high`) |
| Subagent profiles | `subagents.json` | `default_model`, 4 review profiles → `cliproxyapi/gemini-4-hydrogen-xhigh` |
| HA role groups | `pi-ha-role-groups.json` | 21 role→group, 4 `freeRoutes` |
| Provider catalog | `cliproxyapi-models.json` | 90 models, 9 `fastModelIds`, `fastMode` |
| Advisor mode | `modes.json` | `cliproxyapi/gpt-6-luna` at `medium`, autostart off |

Alias collision, with both sides shown. Two loaded files define the same five keys and disagree on every one of them:

| Key | `pi-ext-roles/settings.json` | `pi-extensible-workflows/settings.json` |
| --- | --- | --- |
| `developer-model` | `opencode-go/deepseek-v4.1-flash:high` | `cliproxyapi/gpt-5.6-sol:high` |
| `reviewer-model` | `cliproxyapi/gemini-4-hydrogen-xhigh` | `cliproxyapi/gpt-5.6-sol:high` |
| `oracle-model` | `cliproxyapi/gemini-4-hydrogen-xhigh` | `cliproxyapi/gpt-5.6-sol:high` |
| `researcher-model` | `cliproxyapi/go/deepseek-v4.1-flash:high` | `cliproxyapi/gpt-5.6-sol:high` |
| `scout-model` | `opencode-go/deepseek-v4.1-flash:high` | `cliproxyapi/gpt-5.6-sol:high` |

`pi-ext-roles` additionally defines 16 keys the workflow file does not (`architect-model`, `security-model`, `qa-model`, `release-model`, `sre-model`, `verifier-model`, `companion-model`, `data-engineer-model`, `debugger-model`, `market-researcher-model`, `marketing-strategist-model`, `product-designer-model`, `technical-writer-model`, `visual-designer-model`, `tests-expert-model`, `summarizer-model`), so 5 of its 21 keys are contested and 16 are uncontested.

Which value wins for the 5 contested keys is documented in neither package. The observed runtime resolved `opencode-go/deepseek-v4.1-flash` from the environment, which masks both tables. Flagged for EAHG-07.

## 4. Context reduction and compaction

| Engine | Status | Evidence |
| --- | --- | --- |
| Built-in Pi compaction | ENABLED | `settings.json#compaction.enabled=true`, `reserveTokens=16384`, `keepRecentTokens=20000`, 132 per-model overrides |
| `@sting8k/pi-vcc` | LOADED, ENABLED; INVOKED **unproven** | `pi-vcc-config.json#overrideDefaultCompaction=true`; `vcc_recall` tool declared to the session; no `vcc_recall` call appears in the §6 tool-call sample (45 name mentions across 32 sessions are configuration text, not calls) |
| `pi-codex-context` | INACTIVE | installed under `packages/`, absent from `pi list` |
| `extensions/compact-tools.ts` | INSTALLED, ENABLED; LOADED unverified (same qualification as section 1.4) | local extension, 11325 B |
| `extensions/lib/compact-rendering.ts` | library | rendering helper for `compact-tools` |

`overrideDefaultCompaction: true` means the effective compaction path is pi-vcc's, not Pi's built-in one, while `settings.json#compaction` still supplies the token budget and the per-model override table. Two configuration surfaces feed one active engine.

## 5. Integrations: Engram, GGA, Graphify, Beacon, Herdr

| Integration | Surface | Evidence | Status |
| --- | --- | --- | --- |
| Engram | MCP server `engram` (23 tools) + `gentle-engram` extension (7 event handlers) + `engram` 3.7.2 binary + the same 23 tools re-declared as native `mem_*` tools | `pi mcp list`; `gentle-engram/index.ts`; declared tool set | LOADED, ENABLED, INVOKED |
| Engram duplication | the same 23 `mem_*` tools are reachable as `mcp__engram__mem_*` and as bare `mem_*`; both namespaces appear in session metadata (`mcp__engram__mem_save`×4 and `mem_save`×2) | session aggregation | dual exposure, EAHG-06 candidate |
| GGA | `gga` 2.10.1, `~/.config/gga/config` (PROVIDER set, STRICT_MODE, TIMEOUT=900), rules file `AGENTS.md`, repo `.gga` override, git `pre-commit` hook | files + hook body | LOADED, ENABLED, INVOKED per commit |
| GGA gap | `~/.gga → ~/git/personale/dotenv/.gga` is dangling; `agents/gga-pi/run-gga.sh` absent; `agents/link-skills.mjs` referenced by `AGENTS.md` does not exist | `ls` | partially broken |
| Graphify | MCP `graphify` (10 tools from `~/.local/bin/graphify-mcp`) + skill `graphify` + `~/.graphify/global-graph.json` (46.2 MB, Dec 1) + `global-manifest.json` | `pi mcp list`, `ls -la` | LOADED, ENABLED; graph stale by 9 days |
| Beacon | `beacon` CLI at `/usr/bin/beacon`, MCP `beacon-local` (11 tools), package `agent-beacon` (8 skills), local `extensions/beacon.ts`, log `/var/log/beacon-agent/runtime.jsonl` | `pi mcp list`, `ls` | LOADED, ENABLED |
| Herdr | `herdr` 0.9.5 CLI + `@piewf/herdr` 6.4.0 extension (`herdr:blocked`, `herdr:working`, one tool, 6 event hooks) + local `extensions/herdr-agent-state.ts`, `extensions/herdr-nvim-blocked/` | `herdr --version`, source scan, `ls` | INSTALLED, LOADED |

## 6. Observed usage (bounded, redacted)

Method: the 40 newest `*.jsonl` session files under `~/.pi/agent/sessions` (3462 project dirs, 4236 session files, 3.4 GB total), current session excluded, files over 3 MB skipped (34 files scanned). Only counts were retained; no message content was recorded.

Tool invocations in that window:

| Tool | Calls | Tool | Calls |
| --- | --- | --- | --- |
| `bash` | 1490 | `grep` | 20 |
| `read` | 362 | `ls` | 16 |
| `edit` | 137 | `tool_search` | 4 |
| `write` | 72 | `mcp__engram__mem_save` | 4 |
| `workflow_result` | 56 | `mcp__engram__mem_judge` | 4 |
| `codemode` | 27 | `mem_save` | 2 |
| `todo` | 24 | `mem_search` | 1 |
| | | `workflow_catalog` | 1 |
| | | `workflow` | 1 |

Model/provider mentions in the same window: `muse-ember-1.1-free` 896, `deepseek-v4.1-flash` 70; provider `opencode-go` 966.

Component-name mentions (raw substring counts) — useful only as a coarse signal, not as invocation proof: `pi-extensible-workflows` 1049/34 files, `pi-model-fit` 809/24, `pi-ext-roles` 536/34, `pi-herdr-orchestration` 515/25, `ponytail` 286/34, `gentle-pi` 271/34, `beacon` 263/34, `gentle-engram` 174/34, `codex-context` 134/3, `@sting8k/pi-vcc` 45/32.

**Bias to record**: each session preamble contains the full settings and package dump when an agent reads it, and the current session did exactly that. The high counts for `pi-extensible-workflows`, `pi-model-fit` and `pi-ext-roles` are therefore dominated by configuration text, not by invocation. The tool-call table is the reliable INVOKED signal; the name-mention table is not.

Every MCP server appears exactly 36 times per identifier across the 34 files, which is the per-session tool-registration listing, i.e. proof of LOADED and no proof of INVOKED. Only `engram` shows real calls.

## 7. Runtime overhead (measured)

`ps aux` sample, RSS summed per family:

| Family | Processes | Total RSS |
| --- | --- | --- |
| `graphify-mcp` | 20 | 2389 MB |
| `engram mcp` | 39 | 1142 MB |
| `fast-anything mcp` | 38 | 831 MB |
| `codegraph serve` | 16 | 697 MB |
| `beacon mcp` | 19 | 481 MB |
| **MCP subtotal** | **132** | **5540 MB** |

Host memory at sample time: 37 GiB total, 27 GiB used. `graphify-mcp` alone, at roughly 119 MB per process, is the single largest MCP consumer and 20 copies of it are resident at once. Each Pi session spawns its own stdio MCP children; the two HTTP servers (`browseros-neo`, `firecrawl-local`) are container-backed and shared, which is why they do not fan out.

Measurement limitation: RSS double-counts shared pages across `node` processes, and process lifetime is not tracked, so this is an upper bound on resident cost, not an attribution of cost to any one session.

## 8. Preparation for EAHG-06: registered event handlers and shared mutable state

Names and events only.

| Component | Events registered |
| --- | --- |
| `@narumitw/pi-goal` | 16 registrations / 16 distinct: `session_start`, `session_shutdown`, `model_select`, `session_before_compact`, `session_compact_failed`, `session_compact`, `input`, `message_start`, `context`, `tool_call`, `tool_execution_end`, `before_agent_start`, `agent_start`, `turn_end`, `agent_end`, `agent_settled` |
| `gentle-engram` | 8 registrations / 7 distinct: `session_start`×2, `input`, `message_start`, `session_shutdown`, `session_compact`, `before_agent_start`, `tool_execution_end` |
| `pi-extensible-workflows` | 9 registrations / 6 distinct: `tool_execution_start`, `tool_execution_end`, `session_shutdown`×3, `session_start`×2, `resources_discover`, `tool_result` |
| local extensions (10 files scanned) | 20 registrations / 13 distinct: `session_start`×6, `session_shutdown`×2, `agent_start`×2, `before_agent_start`×2, `agent_end`, `model_select`, `turn_end`, `message_end`, `tool_execution_start`, `tool_execution_end`, `input`, `thinking_level_select`, `agent_settled` |
| `@piewf/herdr` | 8 registrations / 6 distinct: `agent_end`, `agent_settled`×2, `agent_start`, `session_shutdown`×2, `session_start`, `turn_end` |
| `pi-herdr-orchestration` | 1: `before_agent_start` (9 `orch_*` tools) |
| `@sting8k/pi-vcc` | 0 via `pi.on` (compaction integration through the compaction API) |

Contention candidates on the same event: `session_start` is handled by at least 4 components (`gentle-engram` ×2, `pi-extensible-workflows` ×2, local ×6, `@piewf/herdr`), `session_shutdown` by 4, `before_agent_start` by 3, `tool_execution_end` by 3, `agent_settled` by 2.

Shared mutable state (paths only). The writer column names only components whose writing can be established from configuration or directory content; `read` and `unknown` mean the inventory did not establish a single owning writer.

| Path | Writers established | Multi-writer? |
| --- | --- | --- |
| `~/.pi/agent/sessions/` | Pi core writes; `@sting8k/pi-vcc` and `beacon` read it | no evidence of a second writer |
| `~/.pi/agent/pi-herdsman/{locks,evidence,results,runtime}` | orchestration evidence and reservation plumbing | unknown, one owning package |
| `~/.pi/agent/pi-extensible-workflows/trajectory.lock` (+ `.startup`) | trajectory publisher, port 8190 | unknown, one owning package |
| `~/.pi/workflows/projects/` | PiWorkflow run state, 570 entries | unknown, one owning package |
| `~/.pi/agent/subagents/` | subagent runtime, disabled today; 245 stale entries | no current writer |
| `~/.pi/agent/gentle-agents/{presence,tasks,transport,sessions}` | gentle-agents extension, disabled today | no current writer |
| `~/.pi/agent/companion/` | `pi-companion` | unknown, one owning package |
| `ORCH_DIR` mailbox tree (env) | `orch_report`, `orch_ask`, `orch_reply` | **yes** — three tools from the same extension write the same tree |
| `/var/log/beacon-agent/runtime.jsonl` | `beacon-local` MCP server and `extensions/beacon.ts` | **yes** — two components, same log path |
| `~/.pi/agent/cache/`, `web-search-cache/`, `rich-fetch-results/` | per-extension caches | one directory per consumer |

Only the two bolded rows have more than one established writer. The rest are single-owner surfaces whose internal locking this inventory did not inspect, and they belong to EAHG-06 as read surface, not as contended state.

Environment variables read by the orchestration layer (names only): `ORCH_DIR`, `ORCH_RUN`, `ORCH_RUN_BUDGET`, `ORCH_AGENT`, `ORCH_MASTER`, `ORCH_PANE_LABEL_SKIPPED`, `ORCH_ENGRAM_VERIFY_COMMAND`, `HERDR_PANE_ID`, `HERDR_STATE`, `HERDR_LOG`, `HERDR_LIST`, `HERDR_AUTOSTART`, `HERDR_WORKSPACE_IDENTITY_CONFLICT`.

## 9. BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| Per-file extension load confirmation for the whole local extension tree (20 top-level `.ts`/`.mjs`/`.js` files, 2 subdir `index.ts`, 7 `pi-ha-role-groups` files, `cli-anything/index.ts`) | `pi` has no `pi extensions` subcommand; only the aggregate declared tool set is observable | a `--verbose` startup capture, or `pi config` output exported to a file |
| `extensions/heeler-session.js` | `.js` in a `pi.extensions: ["extensions"]` root; discovery rule for `.js` unconfirmed | `--verbose` startup log |
| `pi-atelier.json` | file mode 600, deliberately not read | owner decision; not needed for the inventory |
| Alias precedence between `pi-ext-roles` and `pi-extensible-workflows` for the 5 overlapping `*-model` keys | neither package documents merge order; the observed run used an env override, masking both | a controlled probe run with the env override removed |
| `graphify` and `fast-anything` CLI versions | `--version` not probed | `graphify --version`, `fast-anything --version` |
| GGA provider failover behaviour | all five observed runs on 2026-12-10 logged `cliproxyapi/gemini-4-hydrogen-xhigh failed (...); failing over to cliproxyapi/gpt-6-sol`, because the review model's upstream quota (ChatGPT subscription) was exhausted; the gate still returned a verdict each time | a run in which the primary model answers directly |
| `~/.git/personale/dotenv` linkage | the `dotenv` checkout referenced by `AGENTS.md` and by the `~/.gga` symlink does not exist on this host | restore the checkout or drop the references |
| `@piewf/pi-ext-roles` extension entrypoint registration | it is a transitive dependency of a loaded package, so `pi list` omission is not proof of absence | a `--verbose` startup capture listing registered extensions |
| Skills actually resolved into this session's prompt | the prompt shows a filtered list; the full enumeration is not exposed | a `--verbose` startup capture |
| Whether a role without a leading `!*` in `skills` inherits the root `pi-ext-roles` allowlist | the role file syntax alone does not say; both readings are consistent with the file content | run one session per role with `--verbose` and compare the injected skill list |
| Engram backend project/org resolution | `mem_context` was not queried for this ticket | a `mem_context` call, out of scope for a read-only inventory |

## 9a. Verification and authorization

Authorization status: BLOCKED_UNVERIFIED from the perspective of anyone reading this file.

The commit exists because the agent that produced this document was assigned to produce it, with the instruction to write one report file and commit it locally under the message `docs(research): EAHG-05 live host inventory`. That instruction lives in the operating conversation and in no artifact inside this repository, so nothing here proves it. A reviewer who needs authorization evidence should treat this document as unverified until the assignment is linked to the ticket, for example by a comment on #303 recording who authorized the local commit and its scope.

Scope actually exercised, recorded as the work unit:

| Field | Value |
| --- | --- |
| Repository | `darkrei08/pi-herdr-orchestration` |
| Worktree | `$WT/pi-herdr-orchestration/eahg-05` |
| Branch | `research/eahg-05-inventory` |
| Base | `9c30b5f42c42b00caae5a83c26e6c422525044f8` (`origin/dev`) |
| Files in the commit | one added file, `docs/agent-harness-governance/research/eahg-05-inventory.md` |
| Commit id | not recordable inside the commit it identifies. The worker return for EAHG-05 reports the SHA; `git log --oneline research/eahg-05-inventory` shows it |
| Publication state | local only. No push, merge, tag, release or issue edit was performed |

Checks run for this documentation change:

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Repository lint | `node scripts/lint.mjs` | 0 | `lint: 80 files clean` |
| Repository environment check | `node scripts/check.mjs` | 0 | `Required failures: 0`; see section 1.12 |
| GGA pre-commit gate | implicit on `git commit` | 1 then 0 | 5 runs; 4 returned `STATUS: FAILED` on documentation-accuracy findings, 1 returned `STATUS: PASSED`; every run needed the reviewer-model failover |
| GGA through the documented wrapper | `agents/gga-pi/run-gga.sh` | not run | the wrapper does not exist on this host, so the hook fell back to `gga run` |

No unit, integration or Docker matrix check was run: the change adds one Markdown file and touches no script, installer, CLI entrypoint or packaging path, so the `container-test-matrix` triggers do not apply.

Blocked checks:

| Blocked check | Why | Consequence |
| --- | --- | --- |
| GGA via the documented wrapper `agents/gga-pi/run-gga.sh` | the path does not exist in this checkout, so the gate could only run through its `gga run` fallback | the wrapper's own arguments and preflight logic were never exercised; only the fallback path is evidenced |
| Independent, non-AI review of this document | not requested and not performed | the five GGA verdicts are the only review signal, and they came from the fallback reviewer model |

A reader should not read "checks passed" as covering either row: the wrapper is unexercised, and the review came from a fallback model, not the configured one.

## 10. Findings ranked by governance impact

1. **132 MCP child processes, ~5.5 GB resident.** `graphify-mcp` runs 20 copies at ~119 MB each. Every session pays this. This is the largest concrete governance cost found and is invisible to any README inventory.
2. **Three independent switches disable subagents, and four consumers of `session_start` coexist.** Re-enabling delegation requires all three to agree; ordering between the handlers is undocumented.
3. **Five git clones and one npm-installed `packages/` tree sit on disk with no loader**: `pi-companion`, `gentle-shell`, `pi-skill-fit`, `pi-cockpit-tools-sync`, `pi-herdr-orchestration`, plus `pi-codex-context`. One `pi install` turns any of them live.
4. **12 dangling skill symlinks in two harness roots** (`.claude`, `.codex`) from the removed SDD pipeline, plus a dangling `~/.gga` symlink into a checkout that no longer exists.
5. **`gentle-ai` is both a package resource and a Pi-only-root symlink** to the same directory, contradicting the one-physical-copy rule in `AGENTS.md`.
6. **Two role definition sets** (`roles.legacy.1791534808/`, `pi-ext-roles/roles/`) and **two alias tables** for the same five `*-model` keys.
7. **Four roles declare no bounded skill allowlist** (`developer`, `researcher`, `scout`, `tests-expert` omit the leading `!*`). Whether the root `pi-ext-roles` skills allowlist still constrains them is unresolved; if it does not, 241+ canonical skills plus package roots are exposed to those roles.
8. **Engram exposes the same 23 tools twice** (`mcp__engram__mem_*` and bare `mem_*`); both namespaces show real calls in session metadata.
9. **`pi-codex-context` and `pi-vcc` are two context-reduction implementations** on disk; only `pi-vcc` is loaded, and it overrides Pi's default compaction while Pi's `compaction` block still sets the budget.
10. **The config directory is itself an undisclosed pi package** (`pi-config`), so the local extension tree loads without appearing in `pi list`. Any inventory built from `pi list` alone undercounts extensions by roughly half.

## 11. Reproduction commands

```bash
pi --version
pi list 2>&1 | sqz compress
pi mcp list 2>&1 | sqz compress
readlink -f ~/.local/bin/pi
cat ~/.pi/agent/install/current-version
cat ~/.pi/agent/package.json
python3 -c "import json;d=json.load(open('~/.pi/agent/settings.json'));print(len(d['packages']))"
git -C ~/.pi/agent/git/github.com/darkrei08/pi-ext-roles rev-parse HEAD
python3 -c "import json;print(sorted(json.load(open('~/.pi/agent/mcp.json'))['mcpServers']))"
cat ~/git/personale/pi.dev/pi-herdr-orchestration/.git/hooks/pre-commit
git config --get core.hooksPath
git rev-parse --git-dir
ss -ltnp 2>&1 | sqz compress
ps aux 2>&1 | sqz compress
node scripts/check.mjs 2>&1 | sqz compress
gga --version
engram --version
herdr --version
codegraph --version
```

All of the above are read-only. None were persisted to the live configuration.

## 12. Downstream ticket mapping

| Ticket | What this document supplies |
| --- | --- |
| EAHG-06 | Section 8 (event handler ownership, shared mutable state), section 2 (three switches for one capability), section 10 items 2, 8 |
| EAHG-07 | Section 3 (alias collision), section 10 item 6 |
| EAHG-09 | Section 1.11 and 5 (GGA gate, broken symlinks), section 10 item 4 |
| EAHG-11 | Section 1.7 (PiWorkflow surface), section 1.10 (subagent configuration), section 10 item 2 |
| EAHG-13 | Sections 1.3, 1.4, 2.2, 2.3 (the full registry input, including inactive and legacy components) |
