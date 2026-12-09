# 0002 — `.engram/` stays git-ignored; `.ai/` Markdown is authoritative

- **Status:** Accepted
- **Date:** 2026-12-09
- **Supersedes:** —
- **Superseded-by:** —

## Context

ai-memory-kit's model treats `.engram/chunks/` as a versioned machine-readable cache.
This repository's `.gitignore` already excludes `.engram/` (as local runtime state),
and #199 left whether to commit the chunks undecided.

## Decision

Keep `.engram/` git-ignored. `.ai/` Markdown is the authoritative, git-committed,
clone-portable record; Engram (`.engram/` chunks and `~/.engram` DB) is the local
query cache rehydrated from `.ai/` on a fresh clone via `aimem bootstrap`. On
conflict the `.ai/` Markdown wins.

## Consequences

- No Engram chunks are committed; `git ls-files .engram` stays empty.
- A fresh clone gets the memory via `.ai/`, not via a copied Engram DB.
- If cross-machine Engram rehydration is ever required, committing `.engram/chunks/`
  is a separate, explicit decision (recorded as "Someday" in `.ai/todo.md`).
