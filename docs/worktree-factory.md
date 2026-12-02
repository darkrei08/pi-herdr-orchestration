# Worktree factory rules

## Baseline

Task worktrees start from `origin/dev`, the integration baseline every Pi session shares. Branch from `origin/dev`, never from a local `dev` or `main`: a local branch may be stale, and reconciling it is a separate deliberate act, not part of starting work. `origin/main` is the release baseline: it is the containment reference for cleanup and the source of hotfix branches, never the start of ordinary task work.

## Repository-wide development worktree

Initialize a repository with `node scripts/init-repo.mjs --apply --bootstrap` (or initialize every deduplicated repository under an explicitly bounded parent with `node scripts/init-repositories.mjs --parent <directory> --apply --bootstrap`). The initializer creates or reuses `.worktrees/dev` on the shared `dev` branch from `origin/main`, enables fully inspectable Herdr transport, writes `.pi/workflow-owner.json`, and verifies the `<repository-slug>-dev` Pi tab. Creating the `dev` worktree from `origin/main` is what establishes the integration branch; it is not a task baseline and does not relax the rule that task work starts from `origin/dev`. It rejects a `dev` branch checked out in the repository root; an external `dev` worktree is accepted only when `origin/main` is an ancestor. The focused tab label is `<repository-slug>-dev`; the bootstrap check is blocked unless the current lead response reports `pwd` and `git branch --show-current` between a fresh nonce pair, the agent identity matches the verified pane/tab/workspace/cwd, and the pane contains the exact marker `↓ Jump to latest message · Ctrl+End`. A root tab created by this bootstrap is closed only after all checks pass; an existing workspace's active tab is never treated as that disposable root tab. Invalid PiWorkflow settings block `--bootstrap` without rewriting them. Recursive discovery deduplicates Git worktrees by common Git directory, prefers a `main` checkout over an external `dev` checkout for the initializer target, and skips managed `.worktrees` directories. Windows and Proxmox/LXC verification require their own authorized runtime checks and are not implied by this command.

Task worktrees start from `origin/dev`, the shared integration baseline:

```bash
npm run worktree:create -- runtime-fix
npm run worktree:status -- runtime-fix
```

Promotion is explicit and requires `--apply`; the command never pushes:

```bash
npm run worktree:promote -- --source worktree/runtime-fix --target dev --apply
npm run worktree:promote -- --source dev --target main --apply
npm run worktree:promote-check
```

## One unit, one worktree

One ticket or agent session gets:

1. one isolated branch named `worktree/<slug>`;
2. one directory under `.worktrees/<slug>`;
3. one Pi/Herdr session with that directory as `cwd`.

Create it before the first write:

```bash
npm run worktree:create -- runtime-fix
# task branches start from origin/dev, the shared integration branch; use --base origin/main only for a deliberate hotfix or baseline fork
```

Then create or assign the dedicated Pi/Herdr session with this worktree as its `cwd`; pass its session and pane IDs to `status --session <id> --pane <id>`. The script verifies the base ref exists and delegates to `git worktree add -b ... dev` by default; pass `--base origin/main` only for a deliberate baseline fork. Never write into the root worktree or into another agent's worktree.

## Before merge or discard

- Run the relevant tests, `git diff --check`, and the repository checks from inside the worktree.
- Commit the reviewable unit; do not mix unrelated tickets.
- Before cleanup, confirm every commit is contained in `origin/main`; publication and push remain separate authorized actions.
- Remove a worktree only when it is clean, has no ignored local files, has zero commits ahead of `origin/main`, is an ancestor of `origin/main`, and is not referenced by live configuration.
- Use `git worktree remove <path>` without `--force`. Keep the branch when in doubt; deletion of branches with unique commits is out of scope.
- Worktrees referenced by `/root/.pi/agent/settings.json` are active installations, not disposable.

## Audit

```bash
npm run worktree:audit
```

The audit prints `git worktree list --porcelain`. For each path also check `git status --porcelain` and `git rev-list --count origin/main..HEAD`.

## Lifecycle status and cleanup

The lifecycle commands extend, but do not replace, `create` and `audit`:

```bash
npm run worktree:status -- runtime-fix
npm run worktree:status -- runtime-fix --base origin/main
npm run worktree:status -- runtime-fix --session <session-id> --pane <pane-id>
npm run worktree:merge-check -- runtime-fix --base origin/main
npm run worktree:cleanup -- runtime-fix --base origin/main
npm run worktree:cleanup -- runtime-fix --base origin/main --reason "verified merge; temporary repository test" --apply
npm run worktree:cleanup -- runtime-fix --base origin/main --reason "verified merge; branch deletion authorized" --publication CONTAINED --apply --delete-branch
```

`status` and `merge-check` do not mutate the worktree, branch or remote, but refresh the sidecar inventory at `<git-common-dir>/orchestrator/worktrees/<slug>.json`. The inventory records the branch, worktree path, current commit, phase checks, verification fields and publication state. `status` reports four phases (`creation`, `development`, `merge`, `cleanup`), tracked/untracked dirt, ignored local files, pending state, ancestry, live-settings references and session identity. `merge-check` reports whether `git merge-tree --write-tree` accepts the candidate.

`cleanup` is dry-run by default and always uses `origin/main` as its containment baseline. `--apply` removes the worktree only when it is clean, has no ignored local files, has zero commits ahead of the baseline, is an ancestor of the baseline, and is not referenced by the checked settings file. `--apply` requires `--reason` describing scope and verification. The cleanup command rechecks status, branch identity and commit alignment immediately before removal, and rejects any other `--base` value, including the worktree's own branch or commit. Dry runs and refused cleanups preserve an existing `CONTAINED` decision only when the current containment check still passes; otherwise they record `UNPUBLISHED`. Successful cleanup records `CONTAINED` only when that publication decision is supplied explicitly. `--delete-branch` additionally requires the separate `--publication CONTAINED` decision. The command never uses `git worktree remove --force`, never runs `git worktree prune`, and never deletes a remote branch.

Assumptions from the current code:

- A `Master session` owns creation, assignment and cleanup. A task `agent` owns only its assigned work.
- The repository Git worktree is the source of truth for branch and worktree state. TaskView and Herdr App are projections.
- Session and pane creation/teardown and identity validation are host-owned; this repository records the supplied `--session` and `--pane` values but does not start, stop or validate sessions.
- `promote --apply` is the authorized local fast-forward operation from `worktree/<slug>` to `dev` and from `dev` to `main`; it rejects non-ancestor targets immediately before applying and never pushes. `promote-check` remains the read-only `git merge-tree --write-tree origin/main dev` check. Remote publication and any merge to a remote-tracking ref remain external.
- Live settings default to `/root/.pi/agent/settings.json`; pass `--settings PATH` for another file.

The lifecycle tests create temporary Git repositories and verify dry-run, refusal, worktree removal, local branch retention, local branch deletion and session identity without touching a real remote.

## 2026-11-22 cleanup

Removed after verifying clean status and zero commits ahead of `origin/main`:

- `.worktrees/fix-v1.3.1` (`dc2a7ad`, branch retained)
- `.worktrees/loop-graph-research` (`dc2a7ad`, branch retained)
- `.worktrees/p2-capabilities` (`b13c8a8`, branch retained)
- `.worktrees/p3-evidence` (`a56841a`, branch retained)
- `.worktrees/release-v1.3.0-final` (`ab207e4`, detached)

Kept deliberately:

- root worktree: user-owned uncommitted changes;
- `.worktrees/workflow-autostart`: referenced by live `settings.json`;
- `.worktrees/wt-agents`, `.worktrees/wt-research`, `.worktrees/wt-sync`, `pi-herdr-pr`: unique or unpushed commits;
- `/root/.herdr/worktrees/...` registrations with unique commits or local changes.

No branch was deleted. No `git worktree prune --force` was run.
