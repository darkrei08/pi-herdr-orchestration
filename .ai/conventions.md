# Conventions

> The rules this project follows. An agent must respect these over generic
> defaults. Record the convention **and** the reason when non-obvious.

## Code style

- JavaScript/TypeScript-free: `.mjs`/`.js` only; Rust under `rust/`.
- `scripts/lint.mjs` is the enforced linter (`npm run lint`). It flags: trailing
  whitespace, tab indentation, CRLF line endings, duplicate consecutive lines,
  multiple statements on one line, unresolved work markers (`TODO`/`FIXME`/`XXX`/`HACK`),
  and loose equality (`==`/`!=`). It also runs `node --check` (syntax) on every file.
- English for code, comments, tests and documentation. Exception: `odd/tasks/*.md`
  quote the operator's original requests verbatim and are never translated.

## Architecture patterns

- Prefer Node.js standard-library APIs and existing dependencies; avoid additions.
- Keep changes narrowly scoped, surgical and self-contained. No speculative features,
  premature abstractions, generic wrappers, or broad rewrites.
- Do not add docstrings, type annotations, or error handling outside the changed
  behaviour.

## Testing

- `node --test` based, colocated `.test.mjs` files next to the module they test.
- `npm test` runs `scripts/test-all.mjs` (the whole suite). `npm run lint` and
  `node scripts/check.mjs` are separate verification steps.
- Test-first (TDD) is the default for feature and bug work per the engineering
  workflow; the GGA pre-commit hook runs on top (never `--no-verify`).

## Git & delivery

- Branch model: `dev` is the integration baseline; task work happens in isolated
  worktrees branched from `origin/dev`; a task branch is rebased on `origin/dev`
  before merge; `dev` reaches `main` only by fast-forward or `--no-ff` (never
  squash/rebased). Version bump + `CHANGELOG.md` entry happen on `dev` before release.
- Conventional Commits; one commit per reviewable work unit; tests and docs travel
  with code.
- Guardian Angel (gga) review gate runs after tests and before `READY`.
- Deferred publication: local commit and remote publication (push, PR, merge, issue
  close) are separate phases.

## Documentation

- Design and decision docs live in `docs/`; skill behaviour references live in
  `skills/pi-herdr-orchestrator/references/`; memory lives in `.ai/` (authoritative)
  and Engram (local cache).
