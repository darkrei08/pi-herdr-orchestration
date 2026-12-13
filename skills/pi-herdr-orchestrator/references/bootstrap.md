# Bootstrap, capability discovery, and repository initialization

Inspect the actual machine before planning. The setup process consists of two distinct stages:

1. **System & Skills Bootstrap (`bootstrap-dependencies.mjs`):** Installs missing agent runtimes, CLI utilities, and adds the required skill suites (Engineering Excellence, Matt Pocock, Gentle AI, and Pi Herdr Orchestration).
2. **Per-Repository Initialization (`init-repository.mjs`):** Initializes and verifies all integrated tools for the specific repository or project.

From a checkout or project root, use this flow:

```bash
# 1. Install or update the orchestration skill
npx skills add darkrei08/pi-herdr-orchestration --skill pi-herdr-orchestrator --agent pi --global

# 2. Bootstrap missing system runtimes and required skill suites
node skills/pi-herdr-orchestrator/scripts/bootstrap-dependencies.mjs
node skills/pi-herdr-orchestrator/scripts/bootstrap-dependencies.mjs --apply

# 3. Initialize and bootstrap one existing Git repository with origin/main
node skills/pi-herdr-orchestrator/scripts/init-repository.mjs --check
node skills/pi-herdr-orchestrator/scripts/init-repository.mjs
node skills/pi-herdr-orchestrator/scripts/init-repository.mjs --apply --bootstrap

# Or initialize every deduplicated repository under a bounded parent directory
node scripts/init-repositories.mjs --parent /path/to/repos
node scripts/init-repositories.mjs --parent /path/to/repos --apply --bootstrap
```

The bootstrap defaults to a read-only dry run. `--apply` is required for mutations. `--check` is a read-only verification mode with deterministic exit codes (0 initialized-ok, 1 pending/conflicting/misconfigured, 2 blocked-unverified such as a missing `git` probe, an explicitly requested missing optional binary, a held/stale bootstrap lock, or an interrupted journal) and a `CODE:` line naming the reason. `--check` and dry-run are exempt from the Git-baseline block that still gates `--apply`, so both run from any task branch or linked worktree. Apply writes are journaled (`<git-common-dir>/bootstrap-journal.jsonl`), locked (`<git-common-dir>/bootstrap.lock`, stale dead-pid locks are stolen and the run resumes), and performed as temp-file plus rename; a leftover unfinished journal entry makes `--check` report `CODE INTERRUPTED` (exit 2) until an `--apply` rerun resumes it. Broken symlinks at any managed target path are a coded failure (`CODE BROKEN_SYMLINK`) in every mode and are never followed or overwritten; valid symlinks count as operator-managed and are never rewritten through. It prints a compact plan, detects commands and configuration before installing, inherits stdio for real installers, and exits nonzero only for an apply-time command failure or required postcondition failure. It covers Gentle AI/Engram, Guardian Angel and Herdr in addition to the context and reduction tools. It refuses the full Wizard-AI setup when Gentle or PiWorkflow already owns an overlapping responsibility.

## Mandatory Per-Repository Initialization

Every repository managed by Pi Herdr Orchestrator must be initialized using `init-repository.mjs --apply`. This script provisions:

- **Git Baseline:** A checkout is on the baseline when its branch is main, or its HEAD is detached at refs/remotes/origin/main; anything else is not the baseline and is refused before mutation. That refusal gates `--apply`; dry-run prints the block and still reports the full plan, and `--check` ignores the block. Non-Git directories are initialized on branch `main`; existing Git repositories report the actual branch or commit when refused. Creates `.worktrees/` after this baseline check.
- **Gitignore Policies:** Ensures `.worktrees/`, `.codegraph/`, and `.atl/` are excluded from Git.
- **Engram Memory Identity:** Establishes `engram-project-identity.json` in the git common dir (`--git-common-dir`) with a dedicated UUID and project name so memories are strictly scoped and every linked worktree of the repository resolves the same identity. A per-worktree identity that differs from the canonical file is reported as `CODE IDENTITY_DIVERGENT` and is never created, overwritten or deleted automatically.
- **Guardian Angel Gate:** Generates `.gga` configuration and baseline repository `AGENTS.md` guidelines.
- **CodeGraph:** Optionally creates a worktree-local `.codegraph` index when explicitly requested.
- **Token Compression:** Deploys local `sqz` and `rtk` hooks to compress terminal and tool outputs.
- **Herdr Workspace:** Registers a named Herdr workspace pointing to the repository path and uses it for ordered workflow dispatch when fully inspectable mode is active.
- **PiWorkflow + Herdr transport:** Writes trusted `.pi/pi-extensible-workflows/settings.json` with `extensionSettings.herdr.enableFullyInspectableMode: true`, preserving existing settings so workflow agents launch as ordered numbered tabs. Invalid existing settings block `--bootstrap` without rewriting them. An explicitly present `extensionSettings.herdr.enableFullyInspectableMode` value other than `true` is misconfigured and blocks initialization before any mutation; an absent value is enabled during initialization. A runtime that reports sibling panes or local sessions keeps that identity and makes no ordering claim.
- **Workflow ownership:** Writes `.pi/workflow-owner.json` only when absent; the shared first-session bootstrap also checks this marker, and a conflicting or invalid existing owner is `BLOCKED` and remains unchanged until manual takeover approval.
- **First-session bootstrap (`--bootstrap`):** Requires an existing Git repository with an `origin` remote and resolvable `origin/main`; it fails closed before mutation when that baseline is missing. With a valid baseline, it creates or reuses a `dev` checkout from `origin/main` (including an existing external Git worktree when the baseline is valid, but never the repository root), creates or reuses the `<repository-slug>-dev` tab with `--focus`, starts or reuses the repository-specific Pi lead, rechecks tab/workspace/pane/agent identity after prompting, verifies `pwd` and `git branch --show-current`, and checks the pane for the exact marker `↓ Jump to latest message · Ctrl+End`. The successful result records the `dev` branch, absolute worktree path, current worktree commit and publication state `NOT PUBLISHED`. A root tab created by this bootstrap is closed only after all checks pass; existing workspace tabs remain untouched, and a failed check is reported as `BLOCKED`.
- **Skill Registry:** Renders `.atl/skill-registry.md` to catalog all accessible agent skills using the project-relative path and the current user's home directory, rather than a Linux-specific absolute path. An existing registry is completed to that catalog: a catalog row with a non-portable path is rewritten to the portable locator, missing catalog skills are appended after the existing table, and rows the operator added stay verbatim and in place. The status line reports how many paths were rewritten and how many skills were appended; a registry that already matches is left untouched.

## Ownership and managers

- `pi-codex-context` in `~/.pi/agent/packages/pi-codex-context` is the sole Pi compaction owner under Vekexasia's dotenv model. The bootstrap reports Pi VCC as intentionally skipped and never installs `@sting8k/pi-vcc`.
- PiWorkflow is manager-owned when an existing Pi package or configuration is present. Otherwise use the official `pi install npm:pi-extensible-workflows` command.
- Wizard-AI manages TOON/LEA and its graphifyy/LLMLingua context stack. There is no standalone LEA installer. When Wizard-AI is missing, use the official setup command:

```bash
npx --no-cache -y @darkrei08/wizard-ai-cli@latest setup --verbose
```

If Wizard-AI remains present but graphify or LLMLingua is missing, use the documented manager commands rather than guessing another package:

```bash
uv tool install --force 'graphifyy[all]'
uv pip install --python <Wizard-AI-venv-python> llmlingua
```

The capability report detects Wizard-AI venv imports without printing environment contents or secrets.

## Gentle AI and Engram

On POSIX, when no existing `gentle-pi`, `gentle-engram` or PiWorkflow owner is detected, the bootstrap runs the official Gentle AI installer and then installs its Pi integration only when that integration is missing:

```bash
curl -fsSL https://raw.githubusercontent.com/Gentleman-Programming/gentle-ai/main/scripts/install.sh | bash
gentle-ai install --agent pi
```

An existing Gentle owner is manager-owned; the bootstrap does not add a duplicate memory/workflow stack. No official compatible Windows installer is documented for this row, so Windows is reported as `BLOCKED`. After updating `gentle-pi`, restart every Pi session and Herdr pane; a `package-local-binary-missing` warning naming an older Gentle AI version indicates stale in-memory code, not a missing current install. The Vekexasia dotenv rule remains unchanged: `pi-codex-context` owns compaction and Pi VCC is never installed.

## Guardian Angel and Herdr

GGA is installed as an executable only. On POSIX, the bootstrap uses the already-installed Homebrew command when available, otherwise the official repository clone and installer:

```bash
brew install gentleman-programming/tap/gga
tmpdir="$(mktemp -d)" && trap 'rm -rf "$tmpdir"' EXIT && git clone --depth 1 https://github.com/Gentleman-Programming/gentleman-guardian-angel "$tmpdir/gga" && (cd "$tmpdir/gga" && ./install.sh)
gga version
```

The two GGA installation choices are alternatives. The bootstrap never runs `gga init` or `gga install`, because those mutate repository hooks/config. No official compatible GGA installer is documented for Windows, so Windows is reported as `BLOCKED`.

Herdr uses the official installer and verifies the command without enabling integrations or plugins:

```bash
# macOS/Linux
curl -fsSL https://herdr.dev/install.sh | sh
herdr --version
```

```powershell
# Windows PowerShell
irm https://herdr.dev/install.ps1 | iex
herdr --version
```

Missing `curl`, `sh`, `bash`, `git`, `mktemp` or PowerShell prerequisites are reported as `BLOCKED`; the bootstrap does not silently fall back.

## Official standalone installers

RTK and sqz remain independently verifiable. Run only missing rows:

```bash
# POSIX
curl -fsSL https://raw.githubusercontent.com/rtk-ai/rtk/master/install.sh | sh
rtk init --global
curl -fsSL https://raw.githubusercontent.com/ojuschugh1/sqz/main/install.sh | sh
sqz init --global
```

```powershell
# Windows
winget install rtk-ai.rtk
rtk init -g
irm https://raw.githubusercontent.com/ojuschugh1/sqz/main/install.ps1 | iex
sqz init --global
```

On Windows the bootstrap uses PowerShell for the documented pipelines and reports `BLOCKED` when PowerShell or WinGet is unavailable. On POSIX it reports `BLOCKED` when `curl` or `sh` is unavailable. It does not silently substitute another installer.

## Capability discovery

Run the read-only report when a checkout is available:

```bash
node skills/pi-herdr-orchestrator/scripts/check-environment.mjs --json
node skills/pi-herdr-orchestrator/scripts/check-environment.mjs --strict
```

It checks Pi, PiWorkflow, Gentle/Engram, the GitHub CLI, Docker and Docker Compose, the Engineering Excellence, Matt Pocock and Gentle AI skill families, Wizard-AI, TOON/LEA, graphify/graphifyy, LLMLingua, CodeGraph, RTK, sqz, Guardian Angel, Herdr, skill roots, the Vekexasia `pi-codex-context` package path, and the active compaction owner. Missing optional tools select documented fallbacks; overlapping owners are `incompatible`.
