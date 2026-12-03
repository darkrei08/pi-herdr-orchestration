# Pi runtime compatibility (1.7.0)

Read-only audit of the runtime installed on this host, recorded on 2026-12-03 against
`dev` at `fbc10eb` (`pi-herdr-orchestration` 1.8.7). No package, lockfile or Pi release
was upgraded, and no third-party package was modified.

This supersedes [compatibility-simulation-20261122.md](compatibility-simulation-20261122.md)
for the installed runtime; that file stays as the 2026-11-22 probe record. The raw command
output behind this audit, the issue wave and the global install scan is recorded in
[release-cycle-evidence-20261203.md](release-cycle-evidence-20261203.md).

## Installed baseline

| Component | Observed value | Evidence |
| --- | --- | --- |
| Pi CLI | 1.7.0 | `pi --version` |
| Pi release tree | `/root/.pi/agent/install/releases/1.7.0` | `ls /root/.pi/agent/install/releases/` |
| Host packages | `@earendil-works/pi-coding-agent` 1.7.0 | `install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/package.json` |
| Node | v22.23.4 | `node -v` |
| `pi-herdr-orchestration` (global, loaded) | 1.8.7 | `npm ls pi-herdr-orchestration --prefix /root/.pi/agent/npm` |
| `pi-herdr-orchestration` (project, loaded) | 1.8.7 | `npm ls pi-herdr-orchestration --prefix .pi/npm` |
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

Pi loads package sources only from `globalSettings.packages` and `projectSettings.packages`
(`dist/core/package-manager.js:754-757`), so a directory outside those lists cannot shadow
the loaded copy.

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

The project-scope declaration duplicates the global one at the same version. Pi dedupes by
package identity (`dedupePackages`, npm identity `npm:pi-herdr-orchestration`), and the
project entry wins, so exactly one copy loads in this worktree; any other directory loads
the global copy. #219 showed that a second scope could load a second extension copy; the
1.8.5 idempotence fix covers the case where dedupe does not collapse the sources, and
`pi --help` confirms no duplicate-hook failure. Pi records a package changelog version on a
fresh interactive launch (`docs/packages.md`, Show a changelog), so the absent `@1.8.7` key
in `extensionChangelogVersions` does not affect loading.

### Installed content matches `dev`

```text
$ diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/extensions extensions   # no output
$ diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/skills skills          # no output
$ diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/workflows workflows    # no output
```

`pi --help` exits 0 and prints no `Failed to load extension` line.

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
  settings and the same tool surface instead of the default profile's. Plain `pi` launches
  on this host use the default `PI_CODING_AGENT_DIR=/root/.pi/agent`, so they read the
  global 1.8.7 pin.

## Per-extension verdict

Inventory from `pi list`, resolved from `/root/.pi/agent/settings.json`. `pi --help` loads
every entry below with zero `Failed to load extension` lines. For npm packages the installed
version equals the latest published version; every git package is at its tracking ref
(`git rev-list --count HEAD..@{u}` = 0).

| Extension | Version | Pi peer range | Verdict |
| --- | --- | --- | --- |
| `pi-herdr-orchestration` | 1.8.7 | `*` | compatible |
| `pi-extensible-workflows` | 6.4.0 | `>=0.99.0` | compatible (`dist/subagents/index.js` filtered) |
| `@piewf/pi-ext-roles` (local + npm) | 0.2.1 | `*` | compatible; duplicate declaration, optional cleanup |
| `@piewf/herdr` | 6.4.0 | `>=0.99.0` | compatible |
| `gentle-pi` | 5.1.0 | `>=1.2.0` | compatible (five extensions excluded by settings) |
| `gentle-engram` | 0.8.0 | `*` | compatible |
| `@sting8k/pi-vcc` | 0.12.1 | `>=0.74.0 <2.0.0` | compatible |
| `@narumitw/pi-goal` | 0.55.12 | `*` | compatible |
| `@router-for-me/pi-cliproxyapi-provider` | 1.5.1 | `>=0.82.0` | compatible |
| `@capyup/pi-codex-image` | 0.2.2 | `*` | compatible |
| `pi-herdsman` (local fork) | 0.37.0 | `*` | compatible |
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

## Opening a session per repository

Every command first fetches `origin`, verifies that local `dev` contains `origin/dev`
(`git merge-base --is-ancestor`), checks for a clean tree, then switches to `dev`, so a
session never starts from another branch, from a stale baseline, or with uncommitted work
carried across. It finally opens a separate Pi process with the global configuration
(`PI_CODING_AGENT_DIR=/root/.pi/agent`), which reads the 1.8.7 global pin. Every repository
below already carries `dev`; the checks stop the command on a stale or dirty checkout.

```bash
# pi-herdr-orchestration (integration checkout; create a task worktree for edits)
cd /root/.herdr/worktrees/pi-herdr-orchestration/dev && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
# pi-ext-roles
cd /root/.herdr/worktrees/pi-ext-roles/dev && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
# pi-herdsman
cd /root/git/fork/boadij/pi-herdsman && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
# pi-model-fit
cd /root/git/personale/pi.dev/pi-model-fit && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
# pi-extensible-workflows
cd /root/git/personale/pi.dev/pi-extensible-workflows && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
# pi-companion
cd /root/git/personale/pi.dev/pi-companion && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
# dotenv (Pi host package and skill linking)
cd /root/git/personale/dotenv && git fetch origin && git merge-base --is-ancestor origin/dev dev && test -z "$(git status --porcelain)" && git switch dev && pi
```

For repository work, keep `dev` clean and create an isolated worktree from `origin/dev`:
`git fetch origin && git worktree add <path> -b <branch> origin/dev`.

## Not verified

- No interactive TUI session was started; extension load, not rendering, is what was checked.
- No live subagent or workflow run was executed on 1.7.0.
- The runtime UI paths of `pi-tool-display` and `pi-omplike-advisor` were not exercised, so
  their stale peer ranges remain an unproven risk rather than a confirmed failure.
- Windows and macOS were not tested.
- The stale 1.8.0 git cache clone and the duplicate project-scope declaration were left in
  place; no cache was deleted or reinstalled.
