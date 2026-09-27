# Publish dependency bootstrap

## Goal
Publish the dependency bootstrap and make every README-managed software capability use its official OS-compatible installer when missing.

## Scope
- Extend the bootstrap to cover Gentle AI/Engram, Guardian Angel and Herdr in addition to Wizard-AI, PiWorkflow, TOON/LEA, RTK/sqz, Serena, graphify and LLMLingua.
- Preserve Vekexasia dotenv ownership: pi-codex-context owns compaction and Pi VCC remains skipped.
- Keep the Skills CLI limitation explicit: `skills add` installs files; the explicit bootstrap applies missing installers.
- Verify the final published branch and current Pi global installation.

## Acceptance checks
- Official installers are selected per POSIX/Windows where documented; unsupported OS paths fail closed.
- Existing capabilities are detected and skipped; no duplicate compactor, memory, workflow or repository hooks are installed automatically.
- README sources and bootstrap instructions are current.
- Local syntax, dry-run, strict report, container matrix and remote Skills CLI tests pass.
- Commit and push the coherent feature branch after checks.

## Status
- [x] Extend official installer coverage.
- [x] Verify locally.
- [ ] Commit and push the coherent feature branch.

## Evidence
- `bootstrap-dependencies.mjs` now detects and installs missing Gentle AI/Engram, Guardian Angel and Herdr using the documented POSIX/Windows branches, verifies postconditions, and leaves GGA repository setup commands manual.
- The Skills CLI cannot run third-party post-install hooks, so the contract remains `skills add` followed by the explicit `bootstrap-dependencies.mjs --apply` command.
- Vekexasia dotenv ownership is preserved: `pi-codex-context` owns compaction and Pi VCC is never installed.
- `node --check skills/repository-orchestrator/scripts/bootstrap-dependencies.mjs`: passed.
- `node --check skills/repository-orchestrator/scripts/check-environment.mjs`: passed.
- `node skills/repository-orchestrator/scripts/bootstrap-dependencies.mjs --help`: passed.
- `node skills/repository-orchestrator/scripts/bootstrap-dependencies.mjs`: passed dry run with existing Gentle Pi, Wizard-AI, GGA and Herdr detected; no installer ran.
- `node skills/repository-orchestrator/scripts/check-environment.mjs --json` and `--strict`: passed with 0 required failures.
- Debian 13, Ubuntu 24.04, Fedora latest, Arch latest, openSUSE Tumbleweed and Alpine latest container rows passed the syntax and strict capability checks.
- The exact public `npx skills add darkrei08/repository-orchestrator --skill repository-orchestrator` command exited 0 in an isolated project, but fetched the previously published revision before this branch; the current branch still needs publication.
- `git diff --check`: passed.
- No network installer was run; commit and push are authorized but pending this work-unit commit.
