# Release 1.7.6 publication record

## Reason

Publish the verified `pi-herdr-orchestration` 1.7.6 package after the Goal P-Agent worktree contract and gated worktree lifecycle CLI were implemented and independently verified. This record is written before pushing the tag that triggers GitHub Release and npm publication.

## Scope

- Version: `1.7.6`.
- Source branch: `release/v1.7.6`.
- Integrated work: Goal P-Agent contract, npm package boundary, worktree lifecycle status, merge check, gated cleanup, local branch deletion gate and CLI safety fixes.
- Remote publication: GitHub tag and Release, then npm registry through the repository OIDC workflow.
- Local installation: global install of the published `pi-herdr-orchestration@1.7.6`.

## Method of verification

1. Full test suite and lifecycle-focused tests in the release worktree.
2. Repository checks: lint, strict environment check, local factory and diff check.
3. End-to-end lifecycle test in temporary Git repositories, covering creation, status, merge check, actual fast-forward merge, audit, cleanup dry-run, worktree cleanup with branch retention, local branch deletion and remote-ref retention.
4. Independent verification of the shared CLI risk; the initial findings were fixed and re-verified as cleared.
5. After publication, verify the GitHub Release, npm registry version and globally installed package version.

## Deferred actions

- No merge into `main` is performed by this publication step.
- No real host branch, worktree, session or remote resource is deleted outside temporary test repositories.
- Live session start/stop and real merge execution remain separately authorized host actions.
