# Cleanup gate decision

Status: decision artifact for GitHub issue #143. It resolves the cleanup policy for the #138 lifecycle map; it is not a production cleanup command or final operator documentation.
Parent map: #138, Branch, Worktree, Session, Agent and Ticket Lifecycle Map.

## Decision

Cleanup is **never automatic**. A child agent may request cleanup, but only the master session may approve and execute it. A passing test, a terminal worker state, a `READY` report or a TaskView display never grants cleanup authority.

Worktree removal and branch deletion are separate decisions. Neither uses `--force`. Remote branch deletion is outside this ticket and requires a separate authorization.

## Required evidence before approval

The master records one cleanup decision containing:

- ticket identity and repository;
- branch name and absolute worktree path;
- accountable worker/session/agent identity, or an explicit recorded reason that the task is no longer live;
- candidate commit SHA and verified base ref;
- acceptance checks, exact commands and PASS/FAIL/BLOCKED/NOT RUN results;
- current mailbox/graph state and pending-question result;
- whether the candidate was merged, retained or abandoned;
- cleanup actor, authorization source and reason;
- pre-cleanup and post-cleanup Git/worktree evidence paths.

Missing, contradictory or unverified identity is a stop condition, not permission to continue.

## Approval paths

### Path A: merged candidate

The candidate may be removed only when all of these are true:

1. The master has recorded explicit approval after acceptance and authorized integration.
2. The target ref contains the candidate commit or merge commit.
3. The worktree is clean, including no untracked files.
4. No task, graph node, pending ask, live agent, live session or active pane still owns the worktree.
5. The worktree is not the repository root and is not referenced by active configuration.
6. The branch and worktree evidence has been recorded before removal.

The master runs the non-forced removal command, then records the post-removal inventory. Branch deletion remains a separate explicit step and is skipped when retention is useful for audit or rollback.

### Path B: verified but not merged

The default is **retain**. A verified branch with no merge or push proof is not disposable.

The master may approve abandonment only when the candidate, checks and reason are preserved in the ticket/work log and the branch reference is intentionally retained as the recovery record. The worktree can then be removed only after the same cleanliness, liveness, configuration and evidence checks as Path A. The branch is not deleted by this ticket.

### Path C: blocked, failed or incomplete

Do not remove the worktree. Record the blocker or failure, preserve the branch and name the next action. Cleanup can be reconsidered only after the master resolves the ownership and evidence decision.

## Verification commands

Run these from the repository root and target worktree before removal:

```bash
git worktree list --porcelain
git -C <worktree> status --porcelain=v1 -uall
git -C <worktree> rev-parse --verify HEAD
git -C <worktree> rev-parse --abbrev-ref HEAD
git -C <worktree> rev-list --count <target-ref>..HEAD
git -C <repo> merge-base --is-ancestor <candidate> <target-ref>
git -C <repo> worktree prune -n -v
git -C <worktree> diff --check
node scripts/mailbox.mjs status --run <run-id> --json true
herdr agent list   # inventory only; correlate every entry with the target
```

`herdr agent list` is a global inventory, not liveness evidence for the target worktree. Before removal, correlate each agent identity with the target branch, worktree path, session or pane and record that correlation; an entry that cannot be tied to the target leaves ownership unknown and blocks cleanup.

When a persisted graph is part of the run, also capture the native `orch_graph_status({ run: <run-id> })` result. The mailbox status and graph result must show no pending ask, active task ownership or unresolved graph node for the target before removal.

For a merged candidate, `<target-ref>` must contain the exact candidate. The rev-list baseline is the same target ref the candidate is expected to be contained in: `origin/dev` for an integrated task and `origin/main` for the release baseline. `merge-base --is-ancestor` is the authoritative containment proof; the rev-list count only shows what the worktree adds on top of that ref. For a retained or abandoned unmerged candidate, the ancestry check is expected to fail and must be recorded as the reason the branch remains. A failed or ambiguous command blocks cleanup.

Use repository-specific tests and checks from the ticket before the Git checks. `git worktree remove <worktree>` is permitted only after the master has approved the recorded result and only without `--force`.

## Stop conditions

Stop and retain both branch and worktree when any condition is true:

- tracked or untracked changes exist;
- the candidate SHA does not match the evidence;
- the target ref does not contain a candidate that is required to be merged;
- a mailbox task, graph node, pending ask, agent, session or pane is still active;
- liveness or ownership is unknown;
- the worktree is root, configuration-referenced, locked or shared;
- a required check is FAIL, BLOCKED or NOT RUN;
- cleanup approval is missing or comes from a child, external view or inferred terminal state;
- the branch contains unique work and no retention or abandonment decision is recorded.

## Resulting authority model

| Actor | May request | May approve | May execute removal | May delete branch |
| --- | --- | --- | --- | --- |
| Child agent | Yes | No | No | No |
| Chief or reviewer | Yes | No, may recommend | No | No |
| TaskView or external view | No authority | No | No | No |
| Master session | Yes | Yes | Yes, after evidence | Only with a separate explicit decision |

This decision preserves the #138 rule that Git and the ticket tracker are authoritative, while TaskView and other external views remain projections.

## Boundary

This file defines a decision and evidence contract only. It does not remove the #142 or #143 worktrees, delete branches, merge, push, close GitHub issues, change host state or alter runtime behavior.
