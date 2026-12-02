# First-session bootstrap review evidence

Status: DEVELOPMENT. No commit, push, merge, issue closure, or live repository-wide initialization was authorized in this work unit.

## Deferred-publication inventory

- Branch: `dev`.
- Worktree: `/root/.herdr/worktrees/pi-herdr-orchestration/dev`.
- Commit: no work-unit commit exists yet; this work started from baseline commit `6449eea5b4d32da688f938971b36589527203b3a`.
- Checks: see "Authoritative checks" below; earlier counts in this file are superseded.
- Publication: `NOT PUBLISHED`.

## Implementation evidence

- `node --test scripts/first-session-bootstrap.test.mjs scripts/init-repositories.test.mjs scripts/worktree-factory.test.mjs scripts/worktree-lifecycle.test.mjs skills/pi-herdr-orchestrator/scripts/init-repository.test.mjs`: 53/53 passed.
- `npm test` at that point: 297/297 passed (superseded by later runs; see "Authoritative checks").
- `npm run lint`: 69 files clean.
- `npm run check:strict`: exit 0; required failures 0.
- `git diff --check`: exit 0.
- `gga run --no-cache`: exit 0, but no files were staged for review.
- `node scripts/init-repo.mjs --apply --bootstrap` on a disposable Git repository: exit 0. The wrapper imported the repository-root bootstrap, created the `dev` worktree, created the focused repository-specific `<repository-slug>-dev` tab, verified `pwd`, branch, exact marker, tab, pane, agent and workspace identity, and completed successfully. The temporary Herdr workspace and Git worktree were removed afterward.
- `npm run docker:matrix`: exit 2 because all seven pinned images were absent locally and pulls are disabled. No container row ran.

## Bounded initialization evidence

- Applied `node scripts/init-repositories.mjs --parent /root/.herdr/worktrees/pi-model-fit --apply`: both discovered worktrees now have `enableFullyInspectableMode: true` and `.pi/workflow-owner.json` set to `pi-herdr-orchestrator`.
- Repository discovery now skips managed `.worktrees` descendants and deduplicates linked worktrees by common Git directory. A read-only scan of `/root/.herdr/worktrees` now selects 13 repository representatives instead of 45 linked worktrees.
- A live pi-model-fit bootstrap probe now derives `pi-model-fit-dev`, reuses the existing external `dev` checkout, and verifies the current tab/pane identity. The local Herdr pane remained unstable during the bounded response check, so the result stayed `BLOCKED`; no false PASS is claimed.

## Latest review correction evidence

- Recursive discovery now prefers a `main` checkout over a `dev` worktree. A disposable end-to-end test runs `init-repositories --apply --bootstrap` with a fake Herdr transport against a main checkout plus an external dev worktree and verifies the external dev path, derived `repo-dev` label and workflow-owner marker.
- A stale local `dev` branch is rejected before `git worktree add`; a conflicting workflow owner aborts before any `.gitignore`, Herdr or bootstrap mutation, including through the direct shared bootstrap CLI. Existing workspace tabs are preserved, a bootstrap-created root tab is closed only after successful verification, failed verification leaves it intact, and prunable/missing `dev` registrations are rejected.
- Repository-wide discovery now selects a repository only when a checkout is on the baseline: branch `main`, or a detached `HEAD` at `refs/remotes/origin/main`. It prefers `main` over a detached baseline, ignores invalid siblings of the same repository, and skips a repository with no baseline checkout, reporting the real reason. A task-only fixture covers the refusal and the detached baseline acceptance.
- An incomplete skill registry is completed instead of accepted: catalog paths become portable, missing documented skills are appended in place, and operator rows and notes stay verbatim.
- Invalid PiWorkflow settings are preflighted before any `--apply --bootstrap` mutation, including owner markers, `.gitignore`, worktrees, memory, GGA and registry state. The standalone bootstrap CLI uses the same shared settings gate and requires `enableFullyInspectableMode: true`.
- Existing skill registries migrate stale absolute `.agents/skills` paths while preserving their descriptions and other rows. The stale Serena initialization bullet was removed from README; Serena remains capability context tooling, not an initializer mutation.
- The first-session bootstrap captures HEAD and the working-tree state before the lead prompt and re-derives both afterwards. A moved HEAD, a changed tracked or untracked path, an ignored path created during the prompt, or a commit made during the prompt fails the step and reports the changed paths; state that was already dirty before the prompt is not blamed on the lead.
- `npm test` at that point: 299/299 passed (superseded by later runs; see "Authoritative checks").

## Authoritative checks

Final run of this work unit, after every correction in this file. Earlier 297/297, 299/299, 318/318 and 323/323 counts above are superseded intermediates.

- `npm test`: 332/332 passed, 0 failed.
- `npm run lint`: 69 files clean.
- `npm run check:strict`: exit 0, required failures 0.
- `git diff --check`: exit 0.
- `npm run docker:matrix`: exit 2 with all 7 pinned rows `BLOCKED` because image pulls are disabled and images are absent locally.

## Review boundaries still external to this worktree

- Windows native verification was not run on this Linux host.
- Proxmox/LXC verification was not run.
- The separate 131/136 suites and the five historical `mailbox.test.mjs` failures are not part of this repository's current test command and are not claimed here.
- Issue #134's named-session rehearsal remains approval-gated; this file does not claim it complete or close the issue.
- The current implementation does not apply initialization to unrelated repositories automatically. Use `node scripts/init-repositories.mjs --parent <bounded-parent> --apply --bootstrap` only after explicit authorization for those repositories.
- The `/tmp/testrel-151` artifact and external issue #112 migration target were not changed or claimed.
