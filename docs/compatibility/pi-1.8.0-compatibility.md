# Pi Agent 1.8.0 compatibility matrix

Date: 2026-12-04
Repository baseline: `origin/dev` `91b84a3`

## Result

Pi Agent was upgraded locally from `1.7.0` to `1.8.0` with the managed updater. The host now reports:

```text
$ pi --version
1.8.0

$ pi update --self --no-approve
Updating managed pi installation...

added 122 packages in 5s
Updated pi from 1.7.0 to 1.8.0
```

The orchestration package request has a registry blocker, not a compatibility failure:

```text
$ npm view pi-herdr-orchestration@1.8.10 version
npm error 404 No match found for version 1.8.10

$ npm view pi-herdr-orchestration dist-tags version
 dist-tags = { latest: '1.8.7' }
 version = '1.8.7'
```

There is no published `1.8.10` tag or npm version. Both loaded orchestration copies therefore remain on the highest published and downloadable version, `1.8.7`.

The effective startup proof was run after the upgrade from the orchestration dev project:

```text
$ pi list
User packages:
  npm:pi-herdr-orchestration@1.8.7
    /root/.pi/agent/npm/node_modules/pi-herdr-orchestration
Project packages:
  npm:pi-herdr-orchestration@1.8.7
    /root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm/node_modules/pi-herdr-orchestration

$ cd /root/.herdr/worktrees/pi-herdr-orchestration/dev
$ pi --help >/tmp/pi-help-dev-180.log 2>&1
help_exit=0
load_warning_count=0
error_lines=0
```

The `pi list` excerpt proves both scopes; the startup probe is the effective load check. Optional commands and interactive UI paths are not implied by this probe.

## Pi 1.8.0 changes that affect this installation

Source: [Pi 1.8.0 official changelog](https://pi.dev/changelog/releases/1.8.0), verified against the installed package `@earendil-works/pi-coding-agent@1.8.0`.

| Surface | Local impact | Decision |
| --- | --- | --- |
| MCP protocol `2026-07-28` and `mcp.json` schema | Orchestration routes MCP through Pi's built-in `codemode`, `tool-search`, and `mcp` extensions. Existing servers remain supported. The live `/root/.pi/agent/mcp.json` has no schema key, but the schema is editor metadata and is not required for runtime. | No code change. Schema addition not applied because it does not change runtime behavior. |
| `pi.appendUsage()` | No installed extension source references this API. | No change. |
| Windows Git Bash `getShellConfig()` and `SHELL_COMMAND_ENV_VAR` | No installed direct extension source references `getShellConfig()`. Linux host proof only; Windows behavior remains unverified. | No code change; Windows is a bounded follow-up. |
| `SessionManager.open(path)` and `getCustomSessionDir()` | No installed direct extension source references these APIs. | No change. |
| OpenRouter image API rename | `pi-codex-image@0.2.2` uses the OpenAI Codex Responses endpoint, not OpenRouter image APIs. No installed source contains `openrouter-images` or `openrouter-chat-images`. | No change. |
| `cross-spawn` and `minimatch` security updates | Applied by the managed Pi 1.8.0 release. No local package vendoring was changed. | Covered by the Pi release. |
| Extension reload/session diagnostics and package update behavior | The effective global and project package lists load without extension warnings under Pi 1.8.0. | PASS for startup; interactive reload and TUI paths remain unverified. |

## Package matrix

The matrix covers every package reported by `pi list` on this host. `Startup PASS` means the package was present in the effective global/project package list and the combined Pi startup probe exited 0 with zero `Failed to load extension` lines. It does not claim that every optional command, UI, MCP server, or provider was exercised.

The exact source-to-path inventory used for the matrix was:

```text
git:github.com/vekexasia/chrome-cdp-skill@feat/cdp-ws-url 1.1.0 /root/.pi/agent/git/github.com/vekexasia/chrome-cdp-skill
git:github.com/vekexasia/pi-high-availability 2.1.0 /root/.pi/agent/git/github.com/vekexasia/pi-high-availability
git:github.com/vekexasia/pi-codex-image@fix-codex-image-generation-output 0.2.2 /root/.pi/agent/git/github.com/vekexasia/pi-codex-image
npm:pi-vim 0.16.0 /root/.pi/agent/npm/node_modules/pi-vim
npm:pi-markdown-preview 0.29.2 /root/.pi/agent/npm/node_modules/pi-markdown-preview
git:github.com/DietrichGebert/ponytail 5.3.3 /root/.pi/agent/git/github.com/DietrichGebert/ponytail
packages/pi-omplike-advisor 0.1.0 /root/.pi/agent/packages/pi-omplike-advisor
npm:@sting8k/pi-vcc 0.12.1 /root/.pi/agent/npm/node_modules/@sting8k/pi-vcc
npm:pi-tool-display 0.5.0 /root/.pi/agent/npm/node_modules/pi-tool-display
git:github.com/vekexasia/pi-notify@feat/customizable-notifications 1.5.0 /root/.pi/agent/git/github.com/vekexasia/pi-notify
git:github.com/gotgenes/pi-anthropic-auth 3.7.0 /root/.pi/agent/git/github.com/gotgenes/pi-anthropic-auth
npm:pi-extensible-workflows 6.4.0 /root/.pi/agent/npm/node_modules/pi-extensible-workflows
npm:gentle-pi 5.1.0 /root/.pi/agent/npm/node_modules/gentle-pi
npm:pi-companion 0.5.2 /root/.pi/agent/npm/node_modules/pi-companion
git:github.com/gwelinder/pi-extension-pack 0.1.0 /root/.pi/agent/git/github.com/gwelinder/pi-extension-pack
npm:@router-for-me/pi-cliproxyapi-provider 1.5.1 /root/.pi/agent/npm/node_modules/@router-for-me/pi-cliproxyapi-provider
npm:gentle-engram 0.8.0 /root/.pi/agent/npm/node_modules/gentle-engram
git:github.com/johnlindquist/pi-emphasis 0.2.0 /root/.pi/agent/git/github.com/johnlindquist/pi-emphasis
git:github.com/dimitritholen/pi-promptimize 1.3.0 /root/.pi/agent/git/github.com/dimitritholen/pi-promptimize
npm:pi-btw 0.8.1 /root/.pi/agent/npm/node_modules/pi-btw
npm:@narumitw/pi-goal 0.55.12 /root/.pi/agent/npm/node_modules/@narumitw/pi-goal
../../git/fork/boadij/pi-herdsman 0.37.0 /root/git/fork/boadij/pi-herdsman
npm:@piewf/herdr 6.4.0 /root/.pi/agent/npm/node_modules/@piewf/herdr
git:github.com/ayghri/i-have-adhd@main 0.4.1 /root/.pi/agent/git/github.com/ayghri/i-have-adhd
npm:pi-atelier 0.22.0 /root/.pi/agent/npm/node_modules/pi-atelier
../../git/personale/pi.dev/pi-model-fit 0.4.11 /root/git/personale/pi.dev/pi-model-fit
npm:pi-herdr-orchestration@1.8.7 1.8.7 /root/.pi/agent/npm/node_modules/pi-herdr-orchestration
../../.herdr/worktrees/pi-ext-roles/dev 0.2.1 /root/.herdr/worktrees/pi-ext-roles/dev
npm:@piewf/pi-ext-roles 0.2.1 /root/.pi/agent/npm/node_modules/@piewf/pi-ext-roles
project:npm:pi-herdr-orchestration@1.8.7 1.8.7 /root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm/node_modules/pi-herdr-orchestration
```

| Package and source | Version | Surface | Result | Evidence / limitation |
| --- | ---: | --- | --- | --- |
| `chrome-cdp-skill` | 1.1.0 | browser skill/package | PASS | Combined startup probe; no Pi 1.8.0-sensitive API token found |
| `pi-high-availability` | 2.1.0 | hooks, model routing | PASS | Combined startup probe; direct source scan found no 1.8.0 breaking API |
| `pi-codex-image` | 0.2.2 | image tool, Codex HTTP | PASS | Combined startup probe; uses Codex endpoint, not renamed OpenRouter API |
| `pi-vim` | 0.16.0 | extension, TUI | PASS | Peer range accepts current Pi; package tests not run from installed package |
| `pi-markdown-preview` | 0.29.2 | extension, TUI | PASS | Combined startup probe; optional preview UI not exercised |
| `ponytail` | 5.3.3 | skills/extension | PASS | Combined startup probe |
| `pi-omplike-advisor` | 0.1.0 | local package | PASS | Combined startup probe; local package-specific tests not run |
| `@sting8k/pi-vcc` | 0.12.1 | extension, context compaction | PASS | Peer range `>=0.74.0 <2.0.0`; combined startup probe |
| `pi-tool-display` | 0.5.0 | tools, TUI | **NEEDS UPDATE** | Runtime startup passed, but peer range ends at Pi `^0.80.0`; no compatible 1.8.0 release was found locally. Third-party package not modified. |
| `pi-notify` | 1.5.0 | notifications | PASS | Combined startup probe |
| `pi-anthropic-auth` | 3.7.0 | auth/provider | PASS | Combined startup probe |
| `pi-extensible-workflows` | 6.4.0 | workflow extension, starter, MCP bridge | PASS | Peer range accepts Pi `>=0.99.0`; packed install has no test directory, so package test suite was not run |
| `gentle-pi` | 5.1.0 | filtered extensions/skills | PASS | Combined startup probe with configured filters |
| `pi-companion` | 0.5.2 | companion extension | PASS | Combined startup probe |
| `pi-extension-pack` | 0.1.0 | filtered extensions/skills | PASS | Filtered configured entries load; full unfiltered package not claimed |
| `pi-cliproxyapi-provider` | 1.5.1 | provider extension | PASS | Combined startup probe; provider calls not exercised |
| `gentle-engram` | 0.8.0 | memory extension | PASS | Combined startup probe; persistence path not exercised |
| `pi-emphasis` | 0.2.0 | extension | PASS | Combined startup probe |
| `pi-promptimize` | 1.3.0 | prompt extension | PASS | Combined startup probe |
| `pi-btw` | 0.8.1 | side conversation extension | PASS | Peer range `>=0.85.1 <2`; combined startup probe |
| `@narumitw/pi-goal` | 0.55.12 | goal extension | PASS | Combined startup probe; goal lifecycle not exercised |
| `pi-herdsman` | 0.37.0 | local transport integration | PASS | Combined startup probe; live Herdr transport not exercised |
| `@piewf/herdr` | 6.4.0 | Herdr transport extension | PASS | Peer range accepts Pi `>=0.99.0`; Herdr integration tests require a Herdr pane |
| `i-have-adhd` | 0.4.1 | skill/extension | PASS | Combined startup probe |
| `pi-atelier` | 0.22.0 | UI/atelier extension | PASS | Combined startup probe; interactive UI not exercised |
| `pi-model-fit` | 0.4.11 | model-fit skill/extension | PASS | Combined startup probe |
| `pi-herdr-orchestration` | 1.8.7 | orchestration extensions | PASS / requested version unavailable | Global and project-local copies are 1.8.7; `1.8.10` is E404 and does not exist in npm or tags |
| local `pi-ext-roles` | 0.2.1 | role extension | PASS | Combined startup probe; role sessions not all exercised |
| npm `@piewf/pi-ext-roles` | 0.2.1 | role extension | PASS | Combined startup probe; role sessions not all exercised |

## Direct user extensions

The effective user extension directory is `/root/.pi/agent/extensions`. The Pi 1.8.0 startup probe loaded the configured directory with no load failures. A source scan found no use of the Pi 1.8.0 breaking surfaces (`getShellConfig`, `SHELL_COMMAND_ENV_VAR`, `SessionManager.open`, `openrouter-images`, `openrouter-chat-images`, or `appendUsage`).

| Direct extension source (version: unversioned local user source) | Result | Test evidence |
| --- | --- | --- |
| `agent-usage/index.ts` | PASS startup | Startup probe; standalone test invocation is blocked by extensionless local TypeScript import under Node's native runner |
| `answer.ts` | PASS startup | Startup probe |
| `cli-anything/index.ts` | PASS startup | Startup probe; its Vitest test dependency is absent from the local workspace |
| `command-artifacts.ts` | PASS startup | Startup probe |
| `compact-tools.ts` | PASS startup | Startup probe |
| `deep-think.ts` | PASS startup | Startup probe |
| `fork-out.ts` | PASS startup | Startup probe |
| `heeler-session.js` | PASS startup | Startup probe |
| `herdr-agent-state.ts` | PASS startup | Startup probe |
| `herdr-nvim-blocked/index.ts` | PASS startup | Startup probe; standalone test invocation is blocked by extensionless local TypeScript import |
| `learning-opportunities-auto.ts` | PASS startup | Startup probe |
| `light-web-search.ts` | PASS startup | Startup probe |
| `live-dashboard.ts` | PASS startup | Startup probe |
| `model-preflight.js` and `model-preflight.mjs` | PASS startup | Startup probe; preflight test subset passed |
| `pi-ha-bootstrap.mjs` | PASS startup | Startup probe; HA test subset passed |
| `pi-ha-role-groups/*` | PASS startup | Startup probe; role-group test subset passed |
| `questionnaire.ts` | PASS startup | Startup probe |
| `show-system-prompt.ts` | PASS startup | Startup probe |
| `tmux-progress.ts` | PASS startup | Startup probe |
| `vim-editor.ts` | PASS startup | Startup probe |
| `workflow-intent.mjs` | PASS startup | Startup probe; workflow-intent test subset passed |

The direct extension test sweep produced `72 tests, 68 pass, 4 fail`. The four failures are test-harness/environment failures: two extensionless TypeScript imports and one missing Vitest dependency, plus the corresponding test file startup; they are not Pi 1.8.0 load failures. The 68 passing tests include HA, preflight, role-group, and workflow-intent coverage.

## Dotenv integration

The `darkrei08/dotenv` `dev` branch was already updated by PR #146 and contains `npm:pi-herdr-orchestration@1.8.7` in all three authoritative locations:

- `pi/agent/settings.json`
- `pi/agent/pi-packages.txt`
- `check-config.sh`

Its prescribed checks previously passed: shell syntax, `ALLOW_LIVE_DRIFT=1 bash check-config.sh`, and 121 Node tests. No dotenv change is justified by Pi 1.8.0 in this pass. Issue #73 remains open because its broader `pi-extension-pack` role-distribution scope is not satisfied by this orchestration pin.

## Unverified limits

- Pi 1.8.0 interactive TUI, Windows Git Bash transport, macOS, and Windows.
- Live MCP server negotiation with protocol `2026-07-28`.
- Herdr-pane integration tests and every optional extension command/UI/provider call.
- A future `pi-herdr-orchestration` 1.8.10 release; it is not published as of this verification.
- `pi-tool-display`'s third-party peer range update for Pi 1.8.0.
