# Project context

> Source of truth for what this project **is**. Keep it current; an agent reads
> this first. One screen is enough — link out for detail.

## Purpose

`pi-herdr-orchestration` (package v1.9.0) is a deterministic multi-agent repository
orchestration layer for Pi, Herdr, and AI coding agents. It builds a work inventory
and dependency graph, then dispatches one session per independent unit of work
(Herdr panes, Pi sessions, isolated worktrees), with evidence-based validation, safe
merge and verified cleanup.

## Architecture & structure

- `skills/pi-herdr-orchestrator/` — the main skill. Entry sequence in `SKILL.md`;
  role prompts in `agents/`; runtime config in `config/`; behaviour references in
  `references/`; scripts in `scripts/` (incl. `check-environment.mjs`, the
  `package.json` `main`).
- `skills/anthropic-small-business-pi/` — Pi compatibility contract for Anthropic's
  Small Business skills.
- `skills/dev-flow/` — selects one development route (Chart, Spec, Implement,
  Verify, Review, Deliver, Close).
- `scripts/` — control-plane entrypoints: `check.mjs` (wraps `check-environment.mjs`),
  `lint.mjs`, `test-all.mjs`, `worktree-factory.mjs`, `mailbox.mjs`, `bootstrap.mjs`,
  `init-repo.mjs` / `init-repositories.mjs`, `docker-matrix.mjs`, `fast-anything.mjs`,
  `flow-glossary.mjs` (+ `flow-sources-check.mjs`).
- `rust/orchestrator-core/` — Rust core for graph planning (built via `cargo`,
  `check:rust` / `test:rust` scripts).
- `extensions/` — Pi extensions: `index.mjs`, `capability-preflight.mjs`,
  `workflow-autostart.mjs`.
- `workflows/pr-follow.mjs` — PiWorkflow workflow.
- `schemas/` — JSON contracts: `repo-orchestrator-graph-v1.json`,
  `repo-orchestrator-loop-v1.json`.
- `config/context-window.json` — context-window policy.
- `docs/` — design and decision documents.
- `odd/tasks/` — operator requests quoted verbatim (may be non-English; never translated).
- `reports/` — generated artifacts.

## Tech stack

Node.js with ES modules (`"type": "module"`), standard-library-first, no runtime
dependencies (peer dependencies only: `@earendil-works/pi-*`, `typebox`). A Rust core
lives under `rust/orchestrator-core/`. Orchestration is scripted via `package.json`
scripts rather than an installable binary.

## Boundaries & non-goals

Only `pi-extensible-workflows` (the `workflow` tool), `pi-ext-roles` roles and this
package's control plane delegate. `pi-herdsman` agent tools and `gentle-ai` delegation
are outside the supported path.

## External dependencies & services

GitHub/GitLab issue+PR provider CLI (`gh`/`glab`), Herdr (terminal multiplexer),
Docker/Compose (test matrix), Engram (gentle-engram, memory), Guardian Angel (gga,
review gate), PiWorkflow (execution scheduler). All detected read-only at discovery;
never assumed present.

## Where memory lives

- `.ai/CONTEXT.md` — this file (architecture & structure)
- `.ai/conventions.md` — conventions adopted
- `.ai/decisions/` — ADRs (decisions + rationale)
- `.ai/changelog.md` — notable changes & refactors
- `.ai/problems.md` — problems encountered + solutions
- `.ai/reviews/` — review outcomes
- `.ai/todo.md` — TODO, tech debt, open work
- `.ai/directives.md` — repo-specific operator directives

`.engram/` (Engram local cache) is git-ignored and regenerated from `.ai/` on a fresh
clone via `aimem bootstrap`. See `skills/pi-herdr-orchestrator/references/memory.md`.
