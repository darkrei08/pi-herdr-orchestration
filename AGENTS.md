# Repository Guidelines

- Keep changes narrowly scoped to the requested repository behavior.
- Preserve unrelated user changes, untracked files, hooks, and local configuration.
- Prefer Node.js standard-library APIs and existing dependencies; avoid unnecessary additions.
- Keep code, comments, tests, and repository documentation in English. Exception: `odd/tasks/*.md` quote the operator's original request and specs verbatim, including non-English text; those quotations are evidence and are never translated.
- Run the documented checks relevant to each change and report blocked checks honestly.
- Do not commit, push, merge, or publish without explicit authorization.
 Inside an authorized mission (`schemas/repo-orchestrator-mission-v1.json`), the master-issued mission record pre-authorizes only its listed permitted operations for its listed repositories while active and unexpired; protected operations, including `merge_to_main` and `publish`, always require separate explicit master authorization.
- Only `pi-extensible-workflows` (the `workflow` tool), `pi-ext-roles` roles and this package's control plane delegate. `pi-herdsman` agent tools and `gentle-ai` delegation are outside the supported path.
- Herdsman/run boundary: [docs/pi-herdsman-boundary.md](docs/pi-herdsman-boundary.md) states which Herdsman-managed Leads may take part in a run.

## Deferred publication

Local commit creation and remote publication are separate phases. Create one clean isolated worktree per reviewable work unit, commit locally after that unit's checks pass, and defer push, pull request creation, merge, and issue closure until a later explicit publication decision.
 Inside an authorized mission, a listed permitted operation (`push`, `create_pr`, `merge_to_dev`) may proceed without a separate publication decision only while the mission is active and unexpired and its required checks pass; `merge_to_main` and `publish` are never granted by a mission alone. Outside a mission this rule is unchanged.

Record the branch, worktree path, commit, checks, and publication state for each work unit. Preserve unrelated dirty trees, worktrees, hooks, and local configuration. This inventory must support later review of commits, PRs, and issues without requiring immediate push or merge.

## Branch, worktree and release policy

Every Pi session, including one started from Herdr, starts from the `dev` integration baseline. Work happens in a separate worktree on a task branch; nothing is committed straight onto `dev` from a shared checkout.

1. `main` never contains a commit absent from `dev`. A non-empty `git log dev..main` is a defect, not a difference of opinion.
2. Every task starts from `origin/dev` in its own worktree and its own branch. No branch is ever checked out in two worktrees.
3. A task branch is rebased on `origin/dev` before merge. A released commit is never rebased and a published tag is never moved.
4. A task branch merges into `dev` only after that branch's checks pass, and `dev` requires a baseline that contains `origin/dev`.
5. `dev` reaches `main` only by fast-forward or by an explicit `--no-ff` merge commit. Never squash and never rebase-merge `dev` into `main`.
6. `main` and `dev` are protected: required checks, no force push, no deletion.
7. The version bump and the `CHANGELOG.md` entry are made on `dev` before the release merge, never on `main`.
8. A release tag is annotated, named `vX.Y.Z`, created on `main` after the merge, and equal to `package.json`. The release workflow verifies the pair.
9. Publishing runs only from the tag-triggered workflow. A normal release never runs a local `npm publish`; the single documented exception is the one-time package bootstrap for a package npm does not know yet, described in `docs/releasing.md`.
10. An urgent fix on `main` is merged back into `dev` in the same session, and `git log dev..main` is asserted empty afterwards.

Local commit creation and remote publication stay separate phases: a task branch is committed locally once its checks pass, and push, pull request, merge to `dev`, merge to `main` and issue closure happen only on an explicit publication decision. A session that is told to publish performs the merges in that order and verifies each one before the next.
 Inside an authorized mission the mission record pre-authorizes only its listed permitted operations, and a protected operation is refused even when also permitted; outside a mission this paragraph is unchanged.

## Master orchestration

When coordinating repository work, act as `[MASTER] Pi Herdr Orchestrator` and use GitHub issue #90 as the work map. Keep the master worktree control-only: do not write code there. Start every mapped ticket from `origin/dev` by creating an isolated worktree, a dedicated branch, and one child Pi session for that ticket. Every worker brief must include the ticket ID, scope, allowed files, forbidden files, verification commands, and an explicit report-back clause.

### Goal ticket execution

When Goal-based targeted execution is requested, create one child `P agent` for each approved ticket. Put the exact `Pain Header` in every P agent brief and state that the work is measured against `dev`. Give each ticket its own worktree and dedicated branch created from `origin/dev`; keep the branch in `DEVELOPMENT` with the next action `waiting for explicit merge authorization` after verification. The master records the ticket, agent, branch, worktree and checks. A P agent never merges, publishes, deletes its branch or removes its worktree; merge happens only after a separate explicit authorization.
 Only the master issues, suspends, or revokes a mission; a mission-mode bind without `--mission-id` is refused, and a suspended, revoked, or expired mission cannot bind or rebind.

<!-- BEGIN sqz-agents-guidance (auto-installed by sqz init; remove this block to disable) -->

## sqz — Token-Optimized CLI Output

When running shell commands whose output may be long (directory listings,
git log/diff, test runners, build logs, `docker ps`, `kubectl get`, etc.),
pipe the output through `sqz compress` to reduce token consumption.

`sqz` is a stdin-to-stdout compressor, not a command wrapper. The correct
usage is to pipe the command's output into `sqz compress`:

```bash
# Instead of:     Use:
git status        git status 2>&1 | /usr/local/bin/sqz compress
cargo test        cargo test 2>&1 | /usr/local/bin/sqz compress
git log -10       git log -10 2>&1 | /usr/local/bin/sqz compress
docker ps         docker ps 2>&1 | /usr/local/bin/sqz compress
ls -la            ls -la 2>&1 | /usr/local/bin/sqz compress
```

The `2>&1` captures stderr too, which is useful for commands like `cargo
test` where diagnostics go to stderr. `sqz compress` filters and compresses
the combined output while preserving filenames, paths, and identifiers.
It typically saves 60-90% tokens on verbose commands.

Do NOT pipe output for:
- Interactive commands (`vim`, `ssh`, `python`, REPLs)
- Compound commands with shell operators (`cmd && other`, `cmd > file.txt`,
  `cmd; other`) — run those directly
- Short commands whose output is already a few lines

If `sqz` is not on PATH, run commands normally.

The `sqz-mcp` MCP server is also available — Codex reads it from
`~/.codex/config.toml` under `[mcp_servers.sqz]`. It exposes
`compress` (the default pipeline), `passthrough` (return text
unchanged — the escape hatch below), `expand` (resolve a
`§ref:HASH§` token back to the original bytes), `sqz_recall`
(full-text search over everything sqz has compressed — recover
context lost to compaction), and `sqz_read_file` / `sqz_grep` /
`sqz_list_dir` (file access with a dedup cache: a repeat read of an
unchanged file costs ~13 tokens, and a ranged re-read via `offset` /
`limit` of a file you already have in full returns a
`§ref:HASH:L40-80§` line-range reference). Prefer those three over
`cat`, `grep` and `ls` for anything you might read more than once.

## Escape hatch — when sqz output confuses you

If you see a `§ref:HASH§` token and can't parse it, or compressed
output is leading you to make lots of small retries instead of one
big request, use one of these:

- **`/usr/local/bin/sqz expand <prefix>`** — resolve a dedup ref back to the
  original bytes. Accepts bare hex (`sqz expand a1b2c3d4`) or the full
  token pasted verbatim (`sqz expand §ref:a1b2c3d4§`).
- **`SQZ_NO_DEDUP=1`** — set this env var for one command to disable
  dedup: `SQZ_NO_DEDUP=1 git status 2>&1 | sqz compress`. You'll get
  the full compressed output with no `§ref:…§` tokens.
- **`--no-cache`** — same opt-out as a CLI flag:
  `git status 2>&1 | sqz compress --no-cache`.
- **`SQZ_NO_ABBREV=1`** (or **`--no-abbrev`**) — disable n-gram phrase
  abbreviation, which rewrites repeated phrases to `«A1»` symbols and
  keeps only the first occurrence. Use it when output is full of
  SHAs/paths/URLs you'll copy-paste verbatim:
  `SQZ_NO_ABBREV=1 git log 2>&1 | sqz compress`.

If you're using the MCP server, the `passthrough` tool returns raw
text and the `expand` tool resolves refs — call them when you need
data sqz hasn't touched.

<!-- END sqz-agents-guidance -->

<!-- BEGIN sqz-zed-guidance (auto-installed by sqz init; remove this block to disable) -->

## sqz — Token-Optimized Output (Zed Agent)

When running terminal commands whose output may be long (git log/diff,
test runners, build logs, `ls -la`, `docker ps`), pipe the output
through `sqz compress` to cut token consumption:

```bash
git status 2>&1 | /usr/local/bin/sqz compress
cargo test 2>&1 | /usr/local/bin/sqz compress
```

Do NOT pipe interactive commands (REPLs, `ssh`), compound commands with
shell operators (`&&`, `>`, `;`), or output that is already short.

The `sqz` MCP server is registered in Zed's `settings.json` under
`context_servers`. Prefer its tools when they fit:

- `sqz_read_file` / `sqz_grep` / `sqz_list_dir` — file access with
  caching; repeat reads of unchanged content cost ~13 tokens.
- `compress` — compress a blob of text you already have.
- `passthrough` — return text unchanged (escape hatch).
- `expand` — resolve a `§ref:HASH§` token back to the original bytes.
  `§ref:HASH:L40-80§` means lines 40-80 of content you already have in
  full; `expand` on it returns just those lines.
- `sqz_recall` — full-text search over everything sqz has compressed
  (recover context lost to compaction).

If you see a `§ref:HASH§` token you can't parse, run
`/usr/local/bin/sqz expand <prefix>` or set `SQZ_NO_DEDUP=1` on the command.
If a `«A1»` symbol replaced a value you need verbatim, re-run with
`SQZ_NO_ABBREV=1` (or `--no-abbrev`).

<!-- END sqz-zed-guidance -->
