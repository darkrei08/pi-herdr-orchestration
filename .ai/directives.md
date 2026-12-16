# Repo-specific directives

> Operator directives and preferences that apply **only** to this repository.
> Global directives live in the agent's installed setup; these override or refine
> them here. Keep them imperative and testable.

## Always

- Run the documented checks relevant to each change (`npm run lint`,
  `node scripts/check.mjs`, `npm test`) and report blocked checks honestly as
  `NOT RUN`.
- Keep changes narrowly scoped to the requested behaviour; preserve unrelated user
  changes, untracked files, hooks, and local configuration.
- Start task work from `origin/dev` in an isolated worktree and dedicated branch.

## Never

- Never commit, push, merge, or publish without explicit authorization.
 Inside an authorized mission, only the mission's listed permitted operations for its listed repositories are pre-authorized while it is active and unexpired; `merge_to_main` and `publish` always require explicit authorization.
- Never delegate via `pi-herdsman` agent tools or `gentle-ai` delegation. Only
  `pi-extensible-workflows` (the `workflow` tool), `pi-ext-roles` roles and this
  package's control plane delegate.
- Never commit `.engram/` chunks (git-ignored local cache) or any secret.

## Preferences

- Keep local commit creation and remote publication as separate phases; record
  branch, worktree path, commit, checks, and publication state per work unit.
- Prefer the smallest working solution; deletion beats addition.

## Language

- English for code, comments, tests, commit messages and documentation. `odd/tasks/*.md`
  quote the operator verbatim, including non-English text; those quotations are
  evidence and are never translated.
