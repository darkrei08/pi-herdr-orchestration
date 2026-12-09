# 0001 — Adopt in-tree `.ai/` memory layout (adapt, not adopt, mex)

- **Status:** Accepted
- **Date:** 2026-12-09
- **Supersedes:** —
- **Superseded-by:** —

## Context

Memory that must travel with the repository (decisions, conventions, gotchas) lived
only in the global Engram database and in `odd/tasks/`, so a fresh clone or a second
machine started without it. The operator-level `AGENTS.md` already specifies an
in-tree `.ai/` layout, but this repository had none (`aimem status` reported
`warn .ai/ missing`). Research on #199 evaluated `mex-memory/mex` as a candidate.

## Decision

Adopt the in-tree `.ai/` layout the operator `AGENTS.md` specifies (`.ai/CONTEXT.md`,
`conventions.md`, `directives.md`, `todo.md`, `decisions/`), scaffolded by the
installed ai-memory-kit 0.1.0 (`aimem init`). Reject mex as a dependency: its
COMPATIBILITY list omits Pi and its beta.2 hooks cover only Claude Code and Codex, so
its staleness-verdict behaviour cannot reach Pi sessions without new integration work.
Take only mex's staleness principle, as a follow-up repo-scripted check.

## Consequences

- A fresh clone carries the durable memory files in-tree.
- `.ai/` Markdown is authoritative and reviewed in PRs; Engram is the local query
  cache (see 0002).
- Follow-up: a deterministic staleness check for `.ai/` entries (not yet built).
