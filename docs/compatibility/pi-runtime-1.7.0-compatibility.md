# Pi runtime compatibility (1.7.0 installed, 1.8.0 probed)

Read-only audit of the runtime installed on this host, recorded on 2026-12-03 against
`dev` at `fbc10eb` (`pi-herdr-orchestration` 1.8.7), plus an isolated forward-compatibility
probe of Pi 1.8.0. The managed Pi installation remained on 1.7.0; no project package,
lockfile or Pi release was upgraded, and no third-party package was modified.

This supersedes [compatibility-simulation-20261122.md](../evidence/compatibility-simulation-20261122.md)
for the installed runtime; that file stays as the 2026-11-22 probe record. The raw command
output behind this audit, the issue wave and the global install scan is recorded in
[release-cycle-evidence-20261203.md](../evidence/release-cycle-evidence-20261203.md).

## Installed baseline

| Component | Observed value | Evidence |
| --- | --- | --- |
| Pi CLI | 1.7.0 | `pi --version` |
| Pi release tree | `/root/.pi/agent/install/releases/1.7.0` | `ls /root/.pi/agent/install/releases/` |
| Host packages | `@earendil-works/pi-coding-agent` 1.7.0 | `install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/package.json` |
| Node | v22.23.4 | `node -v` |
| `pi-herdr-orchestration` (default parent profile) | 1.8.7 | module resolution plus package manifest assertion |
| `pi-herdr-orchestration` (dev project scope) | 1.8.7 | module resolution plus package manifest assertion |
| `typebox` from the npm root | 1.4.7 | `node --input-type=module -e 'console.log(import.meta.resolve("typebox"))'` |

## Global installation of 1.8.7

The user settings pin the package to an exact version:

```text
$ node -p "require('/root/.pi/agent/settings.json').packages.filter(p => String(p).includes('pi-herdr-orchestration'))"
[ 'npm:pi-herdr-orchestration@1.8.7' ]
```

Resolved module path, not just `pi list`:

```text
$ cd /root/.pi/agent/npm && node --input-type=module -e 'console.log(import.meta.resolve("pi-herdr-orchestration"))'
file:///root/.pi/agent/npm/node_modules/pi-herdr-orchestration/skills/pi-herdr-orchestrator/scripts/check-environment.mjs

$ cd /root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm && node --input-type=module -e 'console.log(import.meta.resolve("pi-herdr-orchestration"))'
file:///root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm/node_modules/pi-herdr-orchestration/skills/pi-herdr-orchestrator/scripts/check-environment.mjs
```

Both resolved files sit under a `package.json` with `"version": "1.8.7"`.

### Scope scan

Pi resolves configured package sources from `globalSettings.packages` and
`projectSettings.packages` (`dist/core/package-manager.js:754-762`). It also discovers direct
user and trusted-project extensions (`dist/core/package-manager.js:2186-2231`; installed Pi
docs `extensions.md:123-134`). The package scan below therefore proves the configured
`pi-herdr-orchestration` copy for the default parent process; the direct-extension inventory
is recorded separately below.

| Candidate path | Version | Load state |
| --- | --- | --- |
| `/root/.pi/agent/npm/node_modules/pi-herdr-orchestration` | 1.8.7 | user scope, loaded in directories without a project pin |
| `<repo>/.pi/npm/node_modules/pi-herdr-orchestration` | 1.8.7 | project scope, wins dedupe and is the one copy loaded here |
| `/root/.pi/agent/node_modules/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/extensions/node_modules/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/packages/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/git/github.com/darkrei08/pi-herdr-orchestration` | 1.8.0 | no, not in any `packages` list |

`/root/.pi/agent/git/github.com/darkrei08/pi-herdr-orchestration` is a stale cache clone of a
`git:` source that no settings file configures any more. It is not a load source, but it is
the one older copy on disk; a future `pi install git:github.com/darkrei08/pi-herdr-orchestration`
would reuse it until `pi update --extensions` reconciles it.

The project-scope declaration duplicates the global one at the same version. Pi identifies
npm packages by package name and normally lets the project entry replace the personal entry
(installed Pi docs `packages.md:149-151`), so exactly one configured copy loads in this
worktree. #219 showed that a second scope could load a second extension copy; the 1.8.5
idempotence fix covers the case where dedupe does not collapse the sources, and
`pi --agent-dir /root/.pi/agent --help` confirms no duplicate-hook failure. Pi records a
package changelog version on a fresh interactive launch (`docs/packages.md`, Show a
changelog), so the absent `@1.8.7` key in `extensionChangelogVersions` does not affect
loading.

### Alternate profile remains on 1.8.1

The 1.8.7 assurance is not machine-wide. The usable profile at
`/root/git/personale/dotenv/pi/agent` still pins
`npm:pi-herdr-orchestration@1.8.1` in `settings.json:73`, `pi-packages.txt:61` and the
`check-config.sh:145` expectation. That profile is live: `pi --agent-dir
/root/git/personale/dotenv/pi/agent --version` answers 1.7.0, and `... list` reports
`npm:pi-herdr-orchestration@1.8.1` with **no resolved path**, because
`pi/agent/npm/node_modules` does not exist there. A session on that profile is therefore
configured for 1.8.1, not the audited 1.8.7, and no 1.8.7 copy is installed for it. The
installed CLI reference says `--agent-dir` replaces settings, auth, models and resources and
takes precedence over `PI_CODING_AGENT_DIR` (`docs/cli.md:100-101`). `setup_env.sh:306-318`
keeps an existing live `settings.json` ("an already provisioned machine owns its own model
matrix, aliases, subagent policy and local pins"), so updating the template alone would not
reconcile existing profiles.

This cross-repository change is **outstanding and not authorized**. Owner: operator for
`/root/git/personale/dotenv`; executor: that repository's maintainer after approval. Nothing
under `/root/git/personale/dotenv` was edited by this task. The exact authorized action is:

```bash
cd /root/git/personale/dotenv
python3 - <<'PY'
from pathlib import Path
for name in ("pi/agent/settings.json", "pi/agent/pi-packages.txt", "check-config.sh"):
    path = Path(name)
    text = path.read_text()
    assert text.count("pi-herdr-orchestration@1.8.1") == 1
    path.write_text(text.replace("pi-herdr-orchestration@1.8.1", "pi-herdr-orchestration@1.8.7"))
PY
pi --agent-dir "$PWD/pi/agent" install npm:pi-herdr-orchestration@1.8.7
test "$(node -p "require('$PWD/pi/agent/npm/node_modules/pi-herdr-orchestration/package.json').version")" = 1.8.7
PI_CODING_AGENT_DIR="$PWD/pi/agent" ./check-config.sh
pi --agent-dir "$PWD/pi/agent" --help >/tmp/dotenv-pi-help.log 2>&1
test "$(grep -c 'Failed to load extension' /tmp/dotenv-pi-help.log)" = 0
```

The `install` step is the mechanism verified in this audit on a throwaway profile
(`pi --agent-dir /tmp/pi-alt-profile-probe install npm:pi-herdr-orchestration@1.8.7`
installed 1.8.7 into `<dir>/npm/node_modules/pi-herdr-orchestration` and `list` printed it
with that path; the directory was removed afterwards). It was **not** run against the dotenv
profile, because that edit is not authorized. Existing profiles that preserve their own
`settings.json` require the same pin reconciliation; none was changed here.

### Installed content matches `dev`

```text
$ diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/extensions extensions   # no output
$ diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/skills skills          # no output
$ diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/workflows workflows    # no output
```

`pi --agent-dir /root/.pi/agent --help` exits 0 and prints no
`Failed to load extension` line.

### Delegated-child boundary

The repository's supported routed-child loadout resets extensions with `!*` and selects only
`builtin:codemode`, `builtin:tool-search` and `builtin:mcp` (`README.md:269`, examples at
`README.md:284,291`). PiWorkflow resolves the discovered extensions and applies those
selectors before it builds the child (`pi-extensible-workflows/dist/src/agent-execution.js`,
discovery and `selectResourcesByLayers` at lines 338 and 341). The child's recorded
`resourceSelectors.extensions` is therefore the authority for what a child loads, not the
parent's npm module resolution.

A live Pi 1.7.0 run of exactly that supported loadout (role `scout`, the two routed skills,
the three built-ins, no extra extension) completed and recorded:

```text
run_id=f1f7c0d4-03d5-4d14-8a14-57a30c23bf02
state=completed
extensions=["builtin:codemode","builtin:tool-search","builtin:mcp"]
skills=["engineering-excellence","pi-herdr-orchestrator"]
result="CHILD_OK"
```

Routed children therefore intentionally exclude `pi-herdr-orchestration`: the 1.8.7
module-resolution proof belongs to the parent process, and a child that needs the package has
to select it explicitly. When the child model itself needs an extension the loadout does not
select, the run fails before extension resolution: the audited production combination
(`cliproxyapi/gpt-5.6-sol` with the same three built-ins) recorded an empty extension list
and `error.code=UNKNOWN_MODEL`, and the identical run with only the CLIProxyAPI provider
extension added completed with `CHILD_OK`. The supported loadout is not runnable with a
provider that lives in an unselected extension; that is the existing child selector/provider
gap, not an install failure. The evidence file pastes all three runs.

## What Pi 1.7.0 changes for this repository

Source: `install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/CHANGELOG.md`
and the 1.6.x sections it supersedes.

- **Breaking, telemetry only**: `getEnableInstallTelemetry()` / `setEnableInstallTelemetry()`
  and the `PI_TELEMETRY` environment variable are removed. Nothing in this repository or
  in the loaded extensions imports those APIs.
- **Hooks**: no hook API change in 1.7.0. `after_provider_response` (changed in 1.6.1) now
  also fires for HTTP 4xx/5xx and for each retried attempt, which matters to any extension
  that reads status or `retry-after`. This repository registers no such hook.
- **Tool registration**: no tool-registration breaking change. 1.7.0 adds codemode image
  generation (`models.generateImages()` third argument, Radius) and 1.6.1 adds
  `full_output_error` to bash output. Neither changes how extensions register tools.
- **Extension UI**: `ctx.ui.select()`, `confirm()` and `input()` accept `blockedKind`
  (1.6.1); `render()` now returns `readonly string[]` and `Container` returns a cached
  array (1.6.0 breaking). Extensions that mutate `super.render()` output in place must copy
  first. No loaded extension in this inventory calls `super.render()`, and this repository
  does not implement TUI components.
- **Subagents and workflows**: 1.7.0 adds `--agent-dir` as the CLI form of
  `PI_CODING_AGENT_DIR`, and the OSC 7577 resume command now repeats `--agent-dir` and the
  restriction/resource flags (`--tools`, `--no-extensions`, `-e`, `--skill`, and similar).
  A delegated session started with a separate profile therefore resumes with the same
  settings and tool surface. The CLI contract is explicit at installed
  `docs/cli.md:100-101`; commands below pass `/root/.pi/agent` instead of relying on the
  caller's environment.

## Pi 1.8.0 forward-compatibility probe

Pi 1.8.0 was installed only in a temporary directory with `pnpm`; the managed release tree
still contains only 1.6.0 and 1.7.0. The temporary binary reported 1.8.0, and its startup
probe left `/root/.pi/agent/settings.json` byte-for-byte unchanged (SHA-256 before and after):

```text
version_exit=0
version=1.8.0
help_exit=0
failed_to_load_lines=0
settings_unchanged=true
```

The 1.8.0 `README.md:15-17` retains the extension model, and its `docs/extensions.md:127-136`,
`docs/settings.md:165-167` and `docs/cli.md:100-101` retain the same discovery, built-in
selector and `--agent-dir` contracts used by this audit. Its changelog records three
breaking changes (`CHANGELOG.md:13-17`):

| Pi 1.8.0 change | Repository/installed-extension result |
| --- | --- |
| Windows `getShellConfig()` may use `commandTransport: "env"` | no match in this repository or the 90 enabled extension files; Windows execution was not tested |
| `SessionManager.open(path)` without `sessionDir` changes where later `/new`, `/fork` and `/clone` sessions are stored | `pi-extensible-workflows` and `pi-companion` pass an explicit directory; `pi-herdsman` and `@piewf/herdr` omit it (`@piewf/herdr` passes `undefined`), so their session-creation/resume paths remain unexercised |
| OpenRouter chat-image API renamed to `openrouter-chat-images` | no `openrouter-images` reference in this repository, the active settings/models files or enabled extension files |

A live Pi 1.8.0 run of the same supported routed-child loadout completed through PiWorkflow
and Herdr, again with no `pi-herdr-orchestration` in the child:

```text
run_id=d421608b-223d-4238-b0d2-66be853aa915
state=completed
extensions=["builtin:codemode","builtin:tool-search","builtin:mcp"]
result="CHILD_OK"
```

A diagnostic child that added only the CLIProxyAPI provider extension to that loadout also
completed (`run_id=b6a7cb65-67f0-44f2-9f8a-1fedd68cea2e`), and the production combination
whose provider lives in an unselected extension failed before inference with `UNKNOWN_MODEL`
(`run_id=9d17710e-e7f6-4000-9f92-14886594b182`), matching 1.7.0. That is the existing
child-selector/provider gap, not a 1.8.0 regression.

**Pi 1.8.0 verdict:** parent startup and the supported delegated-child loadout are
compatible. Full compatibility is not established for Windows, TUI/hooks, the
implicit-directory Herdr/herdsman session paths, or the production child combination whose
provider extension the loadout does not select.

## Per-extension verdict

The package inventory comes from `pi --agent-dir /root/.pi/agent list`. Pi also auto-loads
direct user extensions and trusted-project extensions; installed `README.md:15-17` defines
Pi as extension-based, `dist/core/package-manager.js:2212,2229-2230` supplies those two
sources, `docs/extensions.md:123-134` lists the locations, and
`docs/configuration.md:3-9` defines the selected agent directory. `pi --agent-dir
/root/.pi/agent --help` loaded the package and direct-extension inventory with zero
`Failed to load extension` lines. That is a startup verdict only. For npm packages the
installed version equals the latest published version; every git package is at its tracking
ref (`git rev-list --count HEAD..@{u}` = 0).

| Extension | Version | Pi peer range | Startup verdict |
| --- | --- | --- | --- |
| `pi-herdr-orchestration` | 1.8.7 | `*` | compatible in the parent process on 1.7.0 and 1.8.0 |
| `pi-extensible-workflows` | 6.4.0 | `>=0.99.0` | compatible (`dist/subagents/index.js` filtered) |
| `@piewf/pi-ext-roles` (local + npm) | 0.2.1 | `*` | compatible; duplicate declaration, optional cleanup |
| `@piewf/herdr` | 6.4.0 | `>=0.99.0` | startup compatible; Pi 1.8.0 implicit-directory session paths unverified |
| `gentle-pi` | 5.1.0 | `>=1.2.0` | compatible (five extensions excluded by settings) |
| `gentle-engram` | 0.8.0 | `*` | compatible |
| `@sting8k/pi-vcc` | 0.12.1 | `>=0.74.0 <2.0.0` | compatible |
| `@narumitw/pi-goal` | 0.55.12 | `*` | compatible |
| `@router-for-me/pi-cliproxyapi-provider` | 1.5.1 | `>=0.82.0` | compatible |
| `@capyup/pi-codex-image` | 0.2.2 | `*` | compatible |
| `pi-herdsman` (local fork) | 0.37.0 | `*` | startup compatible; Pi 1.8.0 implicit-directory session paths unverified |
| `pi-model-fit` (local path) | 0.4.11 | none declared | compatible |
| `pi-atelier` | 0.22.0 | `>=0.84.0` | compatible |
| `pi-btw` | 0.8.1 | `>=0.85.1 <2` | compatible |
| `pi-companion` | 0.5.2 | `*` | compatible |
| `pi-vim` | 0.16.0 | `*` | compatible |
| `pi-markdown-preview` | 0.29.2 | `*` | compatible |
| `pi-extension-pack` | 0.1.0 | `*` | compatible |
| `pi-high-availability` | 2.1.0 | none declared | compatible |
| `pi-chrome-cdp` | 1.1.0 | none declared | compatible |
| `pi-notify` | 1.5.0 | none declared | compatible |
| `@dietrichgebert/ponytail` | 5.3.3 | none declared | compatible |
| `pi-promptimize` | 1.3.0 | none declared | compatible |
| `@gotgenes/pi-anthropic-auth` | 3.7.0 | `>=0.86.0` | compatible |
| `pi-emphasis` | 0.2.0 | `>=1.5.0 <2` | compatible |
| `i-have-adhd` | 0.4.1 | none declared | compatible; one inert `PI_TELEMETRY` assignment in `scripts/check_pi_extension.py` |
| `pi-tool-display` | 0.5.0 | `^0.74.0 ... ^0.80.0` | needs a code change upstream: peer range excludes 1.x, no newer release |
| `pi-omplike-advisor` (local package) | 0.1.0 | `^0.80.0` | needs a code change in that package: peer range excludes 1.x |

No extension is classified "needs update": every npm source is already at its latest
published version and every git source is at its tracking ref.

### Direct operator extensions

`DefaultPackageManager.resolve()` (`dist/core/package-manager.js:649`, called with
`cwd=<worktree>` and `agentDir=/root/.pi/agent`) found 24 enabled user-auto extensions and
zero enabled trusted-project auto extensions in this worktree:

`agent-usage/index.ts`, `answer.ts`, `cli-anything/index.ts`, `command-artifacts.ts`,
`compact-tools.ts`, `deep-think.ts`, `fork-out.ts`, `heeler-session.js`,
`herdr-agent-state.ts`, `herdr-nvim-blocked/index.ts`, `learning-opportunities-auto.ts`,
`light-web-search.ts`, `live-dashboard.ts`, `model-preflight.js`, the six
`pi-ha-role-groups/*.ts` entries, `questionnaire.ts`, `show-system-prompt.ts`,
`tmux-progress.ts`, and `vim-editor.ts`.

| Source | Startup verdict on Pi 1.7.0 | Runtime coverage |
| --- | --- | --- |
| 24 enabled user-auto entries above | loaded by `--help`; no load error | hooks, commands, tool execution and TUI paths not exercised |
| `deep-think.ts` | tool and handlers registered at load | renderer and thinking-level UI unexercised |
| `command-artifacts.ts` | `ls` and `grep` registrations accepted | replacement tool execution unexercised |
| `model-preflight.js` -> `model-preflight.mjs` | adapter loaded; startup handlers accepted | session/model preflight hooks unexercised |
| `workflow-intent.mjs` | **not loaded**: direct `.mjs` is not a Pi 1.7.0 auto-discovery entry and no adapter selects it | no compatibility verdict |

The last row corrects the earlier assumption that every file under the user extension
directory was active. Pi 1.7.0 documents direct global files as `*.ts` or `*.js` and
one-level `index.ts`/`index.js` or manifest entries (`docs/extensions.md:127-136`).

## Opening a session per repository

Every command first fetches `origin`, verifies that local `dev` contains `origin/dev`
(`git merge-base --is-ancestor`), checks for a clean tree, then switches to `dev`, so a
session never starts from another branch, from a stale baseline, or with uncommitted work
carried across. It then opens Pi with the explicit default profile. Every repository below
already carries `dev`; the checks stop the command on a stale or dirty checkout.

```bash
# pi-herdr-orchestration (integration checkout; create a task worktree for edits)
cd /root/.herdr/worktrees/pi-herdr-orchestration/dev && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
# pi-ext-roles
cd /root/.herdr/worktrees/pi-ext-roles/dev && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
# pi-herdsman
cd /root/git/fork/boadij/pi-herdsman && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
# pi-model-fit (reuse the existing dev worktree; the primary checkout has main)
cd /root/.herdr/worktrees/pi-model-fit/dev && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
# pi-extensible-workflows
cd /root/git/personale/pi.dev/pi-extensible-workflows && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
# pi-companion
cd /root/git/personale/pi.dev/pi-companion && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
# dotenv (Pi host package and skill linking)
cd /root/git/personale/dotenv && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi --agent-dir /root/.pi/agent
```

`pi-model-fit` is the one repository whose `dev` is already checked out in a worktree: its
primary checkout has `.git/HEAD` = `ref: refs/heads/main` and
`.git/worktrees/dev/HEAD` = `ref: refs/heads/dev`, so a `git switch dev` there is refused
with `fatal: 'dev' is already used by worktree at
'/root/.herdr/worktrees/pi-model-fit/dev'` (exit 128). The command above uses that worktree
instead. Its cleanliness guard is real: at audit time the worktree carried uncommitted
changes, so the chain stops before `pi` starts until they are committed or stashed.

For repository work, keep `dev` clean and create an isolated worktree from `origin/dev`:
`git fetch origin && git worktree add <path> -b <branch> origin/dev`.

## Not verified

- No interactive TUI session was started; extension startup, not rendering, was checked.
- The supported delegated-child loadout completed on 1.7.0 and 1.8.0 with only the three
  built-ins; the production combination failed before inference with `UNKNOWN_MODEL` and a
  diagnostic child with the provider extension added completed. No normal production
  workflow was exercised.
- Operator-extension hooks, commands, tool execution and UI paths were not exercised.
- The runtime UI paths of `pi-tool-display` and `pi-omplike-advisor` were not exercised, so
  their stale peer ranges remain an unproven risk rather than a confirmed failure.
- Windows and macOS were not tested; the Pi 1.8.0 Windows shell-transport change therefore
  has source-scan evidence only.
- Pi 1.8.0 `pi-herdsman`/`@piewf/herdr` session creation, fork, clone and resume paths were
  not exercised.
- The stale 1.8.0 git cache clone, duplicate project-scope declaration and alternate 1.8.1
  profile were left in place; no external profile, cache or package was changed.
