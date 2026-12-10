# Lifecycle runbook prototype

Status: reviewable prototype for GitHub issue #142. Not final operator documentation.
Parent map: #138, Branch, Worktree, Session, Agent and Ticket Lifecycle Map.

## Purpose

Show the smallest reviewable path from ticket assignment to an isolated implementation, verification, cleanup decision and evidence record. The prototype does not authorize branch deletion, worktree removal, merge, push, deployment or issue closure.

## Lifecycle shape

```text
Ticket assigned
    |
    v
Select dependencies and verified base (origin/dev)
    |
    v
Reserve one branch + one worktree + one task session
    |
    v
Dispatch the accountable worker
    |
    +--> BLOCKED / FAILED: report reason and preserve the worktree
    |
    v
Implement in the isolated worktree
    |
    v
Verify: tests, diff check, repository checks, candidate identity
    |
    +--> NOT READY: record the failing or missing evidence; remain in DEVELOPMENT
    |
    v
Create a local reviewable candidate commit
    |
    v
Candidate report to the master
    |
    +-----------------------------+
    |                             |
    v                             v
Retain for more work              Authorized integration
(DEVELOPMENT / BLOCKED)            (merge or other approved delivery)
    |                             |
    +--------------+--------------+
                   v
        Cleanup decision and evidence gate
                   |
          +--------+--------+
          |                 |
          v                 v
       Retain            Remove only after the
       with reason       approved cleanup checks pass
```

## Operator runbook shape

### 1. Before dispatch

Record the ticket, dependencies, verified base, owner, branch and worktree path. Confirm that the base resolves, reserve the new worktree, then verify its initial cleanliness:

```bash
git rev-parse --verify origin/dev
git worktree list --porcelain
test ! -e <worktree>
git worktree add -b <branch> <worktree> origin/dev
git -C <worktree> status --porcelain=v1 -uall
```

Do not start a worker when a dependency, capability or ownership check is unresolved.

### 2. During implementation

The worker writes only inside its assigned worktree. The worker reports phase changes and stops with a factual reason when blocked. The worker does not merge, push, close the issue, delete the branch or remove the worktree.

Minimum record:

- ticket and repository identity;
- branch and absolute worktree path;
- task session and agent identity when available;
- current lifecycle state;
- changed files and next action;
- candidate commit SHA, exact check outcomes and publication state;
- blocking question or failure, if any.

### 3. Before declaring a candidate

Run the checks required by the ticket and record their exact results. The common evidence shape is:

```bash
git -C <worktree> status --porcelain=v1 -uall
git -C <worktree> rev-parse --verify HEAD
git -C <worktree> rev-list --count origin/dev..HEAD
git -C <worktree> diff --check
git -C <worktree> add -- <changed files>
git -C <worktree> diff --cached --check
git -C <worktree> commit -m "<reviewable work unit>"
```

Add the repository test and check commands that apply to the changed files. The local commit creates the candidate identity used in the report; it does not authorize push, publication or integration. A passing check is evidence only; it does not authorize publication or integration.

### 4. Master decision

The master compares the candidate, checks and acceptance criteria with the ticket. It records one of these outcomes:

- `DEVELOPMENT`: more implementation or verification is required;
- `BLOCKED`: an external dependency, approval or missing evidence stops progress;
- `READY`: candidate-bound evidence is complete and the delivery decision is still separate;
- `CLOSED`: acceptance and the required closure evidence are complete.

The prototype uses the repository's existing state vocabulary; it does not introduce a new lifecycle enum.

### 5. Cleanup decision

The cleanup gate is governed by the #143 decision artifact, `research/04-prototype-runbook/cleanup-gate-decision.md`. Cleanup still requires a recorded master decision; until one exists, retain the branch and worktree. Never infer cleanup permission from a worker's terminal state, a passing test, or a `READY` report alone.

When cleanup is eventually authorized, record the actor, reason, checks, candidate/merge identity, retained branch decision and evidence path before any destructive command. If a check fails or ownership is uncertain, retain the resource and report the blocker.

## Review questions for #142

1. Does the diagram show every handoff without implying that workers can integrate or delete work?
2. Are branch, worktree, session and candidate identity visible at the points where they matter?
3. Is the distinction between verification and authorization clear?
4. Does the prototype leave the exact cleanup gate to #143 rather than deciding it prematurely?
5. Can this shape be turned into final documentation without making TaskView or another external view the source of truth?

## Evidence boundary

This artifact is a local prototype only. It is not a final runbook, does not change runtime behavior and does not claim live Herdr, TaskView, provider, Windows or deployment validation.
