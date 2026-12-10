# Ticket-specific branch and worktree cleanup: available commands, preconditions and evidence

Scope: Wayfinder ticket [Which safe branch and worktree cleanup commands and preconditions exist?](https://github.com/darkrei08/pi-herdr-orchestration/issues/140), part of [Branch, Worktree, Session, Agent and Ticket Lifecycle Map](https://github.com/darkrei08/pi-herdr-orchestration/issues/138). This is a fact-finding record: no branch, worktree, file or ref was deleted, and no policy is decided here. Repository evidence comes from the isolated worktree on branch `research/worktree-cleanup` at base `origin/main` `45d825a67df2985ac8c7b3b934627bd6c3147781`. Git behavior is cited to the primary Git documentation listed in [Sources](#sources).

## 1. Repository tooling that exists

### Creation and audit scripts

`package.json:13-14` exposes:

```json
"worktree:create": "node scripts/worktree-factory.mjs create",
"worktree:audit": "node scripts/worktree-factory.mjs audit"
```

`scripts/worktree-factory.mjs:6-13` deterministically plans:

- slug regex `/^[a-z0-9][a-z0-9-]{0,47}$/`;
- branch `worktree/<slug>`;
- path `<repoRoot>/.worktrees/<slug>`;
- Git arguments `["worktree", "add", "-b", branch, path, base]`, with `base` defaulting to `origin/dev`.

`scripts/worktree-factory.mjs:22-31` runs `git -C <root> rev-parse --verify <base>` before `git -C <root> worktree add -b ...`; if the base ref cannot be resolved, `execFileSync` throws and creation stops. `scripts/worktree-factory.mjs:32` implements `audit` as `git -C <root> worktree list --porcelain`. `scripts/worktree-factory.test.mjs:9-26` asserts the exact planned arguments, rejects `../escape` and `bad slug`, and tests the removal predicate.

`docs/worktree-factory.md:16-21` documents `npm run worktree:create -- runtime-fix` and states that the script verifies the base ref and delegates to `git worktree add -b ... origin/dev`. A related fixture, `scripts/isolated-commit-fixture.mjs:25-49`, reuses `buildWorktreePlan` to create a candidate worktree from a fixed baseline while the root stays dirty; `scripts/isolated-commit-fixture.test.mjs:24-43` verifies branch, clean status, one commit ahead, changed files, commit identity and unchanged root bytes.

### No cleanup script exists

`scripts/worktree-factory.mjs:24-34` implements only `create`, `audit` and usage/error output. Its usage text is:

```text
Usage: worktree-factory.mjs create <slug> [--root PATH] [--base REF] | audit [--root PATH]
```

Repository-wide reconnaissance found no executable `git worktree remove`, `git worktree prune`, `git worktree lock/unlock`, `git branch -d/-D` or `git push --delete` command. `git worktree remove <path>` appears only as prose at `docs/worktree-factory.md:29`; `git worktree prune --force` appears only as a historical “was not run” statement at `docs/worktree-factory.md:57`. No cleanup hooks were found: `extensions/capability-preflight.mjs:19-28` registers a capability hook, `extensions/workflow-autostart.mjs:25,39` registers prompt/autostart hooks, and `skills/pi-herdr-orchestrator/references/guardian-angel.md:3` describes an optional review gate. `.github/workflows/validate.yml:1-6` runs on `main` pushes and PRs; `.github/workflows/publish.yml:1-31` handles tag/dispatch publication; neither contains worktree or branch cleanup steps.

One stale description exists: `reports/2026-11-22-fast-anything-scan.md:54` says `scripts/worktree-factory.mjs` “Runs git commands that create or remove worktrees”, which does not match the current script or `package.json` scripts.

## 2. Raw Git commands and their documented preconditions

### Creating a branch and worktree

| Command | Preconditions | Documented failure modes |
| --- | --- | --- |
| `git -C <repo> worktree add -b <branch> <path> origin/dev` | `origin/dev` resolves to a commit-ish; `<branch>` does not exist; `<path>` is not already registered | Invalid start point; branch already exists; path already assigned; stale missing-worktree metadata may require `prune`/`repair` |
| `git -C <repo> worktree add -f -b <branch> <path> origin/dev` | Same, with `--force` overriding duplicate-branch/stale-path safeguards | Can override safeguards; does not by itself remove dirty files |
| `git -C <path> checkout -b <branch> origin/dev` | Existing worktree; branch name absent; start point resolves | Branch exists; local changes conflict; branch checked out in another worktree unless `--ignore-other-worktrees` |
| `git -C <path> switch -c <branch> origin/dev` | Same as `checkout -b`; Git >= 2.23 | Failed checkout caused by local changes or another worktree does not create/reset the branch |
| `git -C <path> checkout -B <branch> origin/dev` | Branch may exist and is reset to `origin/dev` | Refuses reset when the branch is checked out in another linked worktree unless forced/ignored |

Only `git worktree add` creates a linked worktree; `checkout` and `switch` create or switch branches inside an existing worktree.

### Inspecting state

| Command | Fact established |
| --- | --- |
| `git -C <repo> worktree list --porcelain` | Records separated by blank lines: `worktree`, `HEAD`, `branch` or `detached`, `bare`, `locked [reason]`, `prunable [reason]` |
| `git -C <path> status --porcelain=v1 -uall` | Empty means no tracked modifications and no untracked files reported; `??` marks untracked; ignored files appear only with `--ignored` |
| `git -C <repo> branch --list <branch>` / `git branch -vv` | Empty means no local branch with that name; `+` marks a branch checked out in another worktree; `-vv` can show its linked-worktree path |
| `git -C <path> rev-parse --verify HEAD`, `git -C <path> rev-parse --abbrev-ref HEAD`, `git -C <repo> rev-parse --verify refs/heads/<branch>` | Resolved object ID, current short branch name, and local ref existence; `--verify` fails non-zero if resolution fails |
| `git -C <repo> rev-list --count origin/main..HEAD` | Number of commits on HEAD not contained in `origin/main` |
| `git -C <repo> merge-base --is-ancestor <ancestor> <descendant>` | Exit `0` means ancestor, `1` means not ancestor, other non-zero means error |
| `git -C <repo> ls-remote --exit-code --heads --refs origin refs/heads/<branch>` | Exit `0` means the remote branch exists; exit `2` means no matching ref |
| `git -C <repo> worktree prune -n -v` | Dry-run report of stale metadata; no files are deleted |

### Removing a worktree

| Command | Preconditions / effect | Documented failure modes |
| --- | --- | --- |
| `git -C <repo> worktree remove <path>` | Removes a clean linked worktree: no tracked modifications and no untracked files | Dirty or untracked files; submodules present; locked worktree; main worktree; invalid/nonexistent path |
| `git -C <repo> worktree remove --force <path>` | Overrides clean-worktree and submodule safeguards; removes untracked/uncommitted content | A locked worktree still requires a second `--force` |
| `git -C <repo> worktree remove -ff <path>` | Removes a locked linked worktree | Main worktree cannot be removed; invalid path |
| `git -C <repo> worktree prune` | Removes administrative records for worktrees whose directories no longer exist | Does not clean files inside an existing worktree |
| `git -C <repo> worktree lock --reason "<reason>" <path>` / `git -C <repo> worktree unlock <path>` | Lock blocks pruning, moving and removal; unlock reverses it | A locked record remains in `worktree list --porcelain` as `locked [reason]` |
| `git -C <path> clean -n -d` / `git -C <path> clean -f -d` | Preview or delete untracked files/directories; nested untracked Git repositories require `-ff` | Preview is read-only; the deleting form removes untracked content |

### Deleting a branch

| Command | Documented behavior and failure modes |
| --- | --- |
| `git branch -d <branch>` | Deletes only if fully merged into its upstream, or into `HEAD` when no upstream is configured; refuses unmerged branches and branches checked out in any worktree |
| `git branch -D <branch>` | Force-deletes regardless of merge status; still refuses a branch checked out in any worktree |
| `git branch --list <branch>` | Empty output proves no local ref by that name |
| `git rev-parse --verify --quiet refs/heads/<branch>` | Non-zero exit proves the local branch ref is absent |

### Deleting a remote branch

| Command | Facts / preconditions |
| --- | --- |
| `git push origin --delete <branch>` | Deletes the remote ref; equivalent to `git push -d origin <branch>` and `git push origin :refs/heads/<branch>` |
| `git ls-remote --exit-code --heads --refs origin refs/heads/<branch>` | Exit `2` after deletion proves no matching remote ref |
| `gh api --method DELETE repos/OWNER/REPO/git/refs/heads/BRANCH` | GitHub CLI call to the REST delete-reference endpoint; a successful deletion returns HTTP `204` |

Remote deletion can fail because the remote is unreachable, authentication or permissions are insufficient, the branch is protected or is the default branch, a server hook rejects it, or `receive.denyDeletes` / `receive.denyDeleteCurrent` denies the ref deletion.

## 3. Preconditions and constraints stated in this repository

These are repository-documented constraints, recorded as facts rather than adopted as decisions:

- `docs/worktree-factory.md:3-5`: task worktrees start from `origin/dev`, the shared integration baseline; never branch from a local `dev` or `main`, which may be stale.
- `docs/worktree-factory.md:7-12`: one ticket/agent session gets one `worktree/<slug>` branch, one `.worktrees/<slug>` directory and one session; create it before the first write; “Never write into the root worktree or into another agent's worktree.”
- `docs/worktree-factory.md:25-30`: before merge or discard, run relevant tests, `git diff --check` and repository checks from inside the worktree; commit the reviewable unit; confirm the branch is pushed or every commit is contained in `origin/main`; remove a worktree only when it is clean, has zero commits ahead of `origin/main`, is an ancestor of `origin/main` and is not referenced by live configuration; use `git worktree remove <path>` without `--force`; keep the branch when in doubt, because deletion of branches with unique commits is out of scope. Worktrees referenced by `/root/.pi/agent/settings.json` are active installations, not disposable.
- `docs/worktree-factory.md:34-38`: audit with `npm run worktree:audit` (`git worktree list --porcelain`), then check `git status --porcelain` and `git rev-list --count origin/main..HEAD` for each path.
- `docs/local-factory-run.md:5-9`: `npm run factory` and `npm run factory -- --json` are read-only; no push, merge, PR, host-config edit or removal outside OS temp artifacts. `docs/local-factory-run.md:37-42`: after a run, check `git worktree list --porcelain` and `node scripts/mailbox.mjs status --run <run-id>`; neither may list a path or record created by the run.
- `skills/pi-herdr-orchestrator/references/execution.md:9`: one branch and one worktree per independent task, never edit the default branch directly; fallback prefixes are `fix/`, `feat/`, `refactor/`, `test/`, `docs/`; do not push intermediate commits while unstable; publish only with authorization.
- `skills/pi-herdr-orchestrator/SKILL.md:69`: give writing agents a named isolated `worktree`. `skills/pi-herdr-orchestrator/SKILL.md:100`: no automatic merge, push, PR/issue closure, branch deletion or scope broadening without applicable authorization; preserve unrelated work and uncommitted changes.
- `skills/pi-herdr-orchestrator/references/integration.md:14-20`: before cleanup verify merge/publication, target branch, unique commits and uncommitted changes; remove only disposable work, never force-delete valuable work, and persist rationale. `:32-42`: Git worktrees and branch refs are “registered” resources, removable only after commits are pushed or merged and the registry is updated; the repository never deletes outside its own tree; `$TMPDIR` and `~/.pi/**` reclamation is operator-authorized; workflow runs are removed by retention configuration, not by hand; if proof fails, keep the resource and report it; the final report lists removals and retained resources with reasons.
- `skills/pi-herdr-orchestrator/references/coordination.md:19,60`: the master owns integration and cleanup; upstream `remove_worktree` is not implemented here, so worktree removal stays manually confirmed. Chiefs never perform destructive worktree operations without explicit Master confirmation.
- `AGENTS.md:10-14`: local commit creation and remote publication are separate phases; defer push, PR creation, merge and issue closure until a later explicit publication decision; record branch, worktree path, commit, checks and publication state per work unit.
- `README.md:238,241`: terminal `READY`/`CLOSED` states never authorize push, merge, publication or worktree removal; role-derived labels do not grant destructive authority.
- `skills/pi-herdr-orchestrator/scripts/mailbox.mjs:326-345`: provider verification fails closed unless `git rev-parse HEAD` equals the bound candidate commit and `git status --porcelain --untracked-files=all` is empty, then checks bound review metadata.
- `.gitignore:8` ignores `.worktrees/`; `skills/pi-herdr-orchestrator/scripts/init-repository.mjs:88-119` ensures `.worktrees/`, `.codegraph/` and `.atl/` are ignored and creates `.worktrees/`.

## 4. Evidence needed to prove safe cleanup

### Before removal (all read-only)

From the repository root, with `<path>` the worktree and `<branch>` its branch:

```bash
git -C <repo> worktree list --porcelain
git -C <path> status --porcelain=v1 -uall
git -C <path> rev-parse --verify HEAD
git -C <path> rev-parse --abbrev-ref HEAD
git -C <path> rev-list --count origin/main..HEAD
git -C <repo> merge-base --is-ancestor refs/heads/<branch> refs/remotes/origin/main; echo $?
git -C <repo> ls-remote --exit-code --heads --refs origin refs/heads/<branch>
git -C <repo> worktree prune -n -v
```

Interpretation of the outputs, combined with the repository statements in section 3:

- `worktree list --porcelain` identifies the registered path, HEAD and branch, and shows whether the record is `locked` or `prunable`.
- Empty `status --porcelain=v1 -uall` proves no tracked modifications and no untracked files are present; this is the same cleanliness condition checked by `scripts/worktree-factory.mjs:16` and by `mailbox.mjs:336-339`.
- `rev-list --count origin/main..HEAD` run in the target worktree returning `0` plus `merge-base --is-ancestor` exit `0` proves that worktree's tip is contained in local `origin/main`, satisfying the repository's “zero commits ahead” and “ancestor” facts.
- `ls-remote --exit-code ...` exit `0` proves the branch exists remotely; exit `2` proves it does not. Repository docs accept either a pushed branch or commits contained in `origin/main`.
- `git diff --check`, relevant tests and repository checks are the documented verification gates (`docs/worktree-factory.md:25`, `docs/local-factory-run.md:12-22`).
- `worktree prune -n -v` is a preview; absence of a `prunable` record for the target means there is no stale metadata to reconcile.

### After an authorized removal (all read-only)

```bash
git -C <repo> worktree list --porcelain
git -C <repo> branch --list <branch>
git -C <repo> rev-parse --verify --quiet refs/heads/<branch>; echo $?
git -C <repo> ls-remote --exit-code --heads --refs origin refs/heads/<branch>; echo $?
git -C <repo> worktree prune -n -v
```

Expected proof: the target path is absent from `worktree list --porcelain`; `branch --list` is empty and `rev-parse --verify --quiet` exits non-zero if the local branch was deleted; `ls-remote` exits `2` if the remote branch was deleted; no stale `prunable` record remains. A branch intentionally retained remains visible in `branch --list`, as recorded in `docs/worktree-factory.md:40-57`, where removed paths are listed with commit hashes, branch retention is stated, retention reasons are named, and “No branch was deleted. No `git worktree prune --force` was run.” `skills/pi-herdr-orchestrator/references/reporting.md:34` requires the final report to state branches, worktrees, sessions and containers removed plus what was retained and why.

### Evidence observed in this research worktree

Collected without modifying or deleting anything:

| Check | Observed value |
| --- | --- |
| `git branch --show-current` | `research/worktree-cleanup` |
| `git rev-parse HEAD` | `45d825a67df2985ac8c7b3b934627bd6c3147781` |
| `git rev-parse --verify origin/main` | `45d825a67df2985ac8c7b3b934627bd6c3147781` |
| `git status --porcelain --untracked-files=all` | empty |
| `git rev-list --count origin/main..HEAD` | `0` |
| `git merge-base --is-ancestor origin/main HEAD` | exit `0` |
| `git diff --check` | exit `0` |
| `git worktree list --porcelain` entry | `worktree /tmp/wayfinder-research-cleanup`, `HEAD 45d825a...`, `branch refs/heads/research/worktree-cleanup` |

## 5. Sources

Primary Git documentation:

- <https://git-scm.com/docs/git-worktree>
- <https://git-scm.com/docs/git-branch>
- <https://git-scm.com/docs/git-push>
- <https://git-scm.com/docs/git-checkout>
- <https://git-scm.com/docs/git-switch>
- <https://git-scm.com/docs/git-status>
- <https://git-scm.com/docs/git-rev-parse>
- <https://git-scm.com/docs/git-merge-base>
- <https://git-scm.com/docs/git-ls-remote>
- <https://git-scm.com/docs/git-clean>

Version caveats: `git worktree add` is documented from Git 2.5.x and `list --porcelain` from 2.7.x (<https://git-scm.com/docs/git-worktree/2.7.6>); `lock`/`unlock`/`prune` from 2.17.x (<https://git-scm.com/docs/git-worktree/2.17.0>); `git switch` from 2.23 (<https://git-scm.com/docs/git-switch/2.23.0.html>). `status --porcelain=v1` is the stable, configuration-independent format.

GitHub / CLI:

- <https://cli.github.com/manual/gh_api>
- <https://docs.github.com/en/rest/git/refs>

Repository files (all paths relative to `/tmp/wayfinder-research-cleanup`, base `origin/main` `45d825a`): `package.json`, `scripts/worktree-factory.mjs`, `scripts/worktree-factory.test.mjs`, `scripts/isolated-commit-fixture.mjs`, `scripts/isolated-commit-fixture.test.mjs`, `docs/worktree-factory.md`, `docs/local-factory-run.md`, `AGENTS.md`, `README.md`, `.gitignore`, `.github/workflows/validate.yml`, `.github/workflows/publish.yml`, `reports/2026-11-22-fast-anything-scan.md`, `skills/pi-herdr-orchestrator/SKILL.md`, `skills/pi-herdr-orchestrator/references/execution.md`, `skills/pi-herdr-orchestrator/references/integration.md`, `skills/pi-herdr-orchestrator/references/coordination.md`, `skills/pi-herdr-orchestrator/references/reporting.md`, `skills/pi-herdr-orchestrator/references/guardian-angel.md`, `skills/pi-herdr-orchestrator/scripts/init-repository.mjs`, `skills/pi-herdr-orchestrator/scripts/mailbox.mjs`, `extensions/capability-preflight.mjs`, `extensions/workflow-autostart.mjs`.
