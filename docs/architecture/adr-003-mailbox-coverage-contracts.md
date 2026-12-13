# ADR-003: Mailbox coverage contracts — commit-level READY attestation plus a full-candidate integration gate (#360)

- Status: ACCEPTED (implemented in #360; supervisor-pinned in mailbox admission)
- Date: 2026-12-13
- Scope: D1 enforcement residual of #353. Builds on ADR-001 (execution contract).

## Decision

Two distinct coverage contracts, never conflated:

1. **Commit-level verification (mailbox READY, unchanged).** The E8 evidence
   contract attests the exact candidate commit: `reviewChangedPaths` measures
   parent(s)..candidate, reviewer `file_hashes`/`deleted_files` must cover
   every path in that tip-commit diff, and `scope_digest`/findings rebuild
   from the candidate tree (`mailbox.mjs` `gitCandidateReview`,
   `review-contract.mjs` `changedPaths`). A per-commit GGA receipt is valid
   at replay precisely because this scope is immutable; a mutable dev
   merge-base would make replay non-reproducible. Mailbox READY therefore
   attests the tip commit only — this is a stated property, not a gap.
2. **Full-candidate verification (integration gate).** Whole-branch
   completeness is a merge-gate property: `fullCandidateCoverage({baseCommit,
   candidate, dir})` (exported from `review-contract.mjs`, re-exported with
   bound-record lookup from `mailbox.mjs`) measures `baseCommit..candidate`
   and requires the reviewed set (file hashes + deleted files, or an explicit
   `reviewedPaths`) to cover **every** changed path. In hash-bound mode it
   recomputes SHA-256 of candidate file contents and SHA-256 of
   `baseCommit..candidate` deletion diffs (mirroring `gitCandidateReview`);
   any mismatch fails closed. A tip-only reviewed set that passes contract 1
   fails this gate when an earlier commit on the branch touched files the tip
   commit did not. **Production caller:** the pr-follow MERGE phase
   (`workflows/pr-follow.mjs`, `workflowPorts.fullCoverage` ->
   `mailbox.mjs fullCandidateCoverage({task, dir, candidate})`) runs this
   gate after CI/approval/mergeability and before the merge decision;
   non-verified coverage blocks with `MERGE_BLOCKED` (fail-closed).

Chosen mode: **per-commit receipts + full-candidate gate**, explicitly NOT
squash-only. Squash-only was rejected because it would discard the per-commit
reviewer receipts the evidence chain already binds to immutable commits, and
would force re-review of a synthetic commit no reviewer ever saw.

## baseCommit stamp

`pew_binding.baseCommit` is stamped once at first bind and is the pin the
full-candidate gate measures from. Sound sources, in order: (1) the journal
worktree entry's `base` (the commit the worktree was created from), validated
only inside the journal-recorded worktree — no recorded/existing worktree
leaves it unstamped; (2) HEAD of the bound worktree at FIRST bind only;
(3) the bound branch tip resolved only inside the journal-recorded cwd. It
is never derived from the process cwd of an unrelated checkout. Successor
stamps (including `bindTask` supersede) carry the predecessor's pinned
`baseCommit` unchanged — never the successor's HEAD. Refresh fills a missing
stamp only from a journal-recorded worktree `base` in that worktree; it
never late-fills from a later HEAD/branch tip, and absent stays absent
(blocked downstream, never guessed).

## Invalidation

Coverage is invalidated, and the full-candidate gate fails closed, when:

- `candidate` changes (any new tip commit: re-measure `baseCommit..candidate`
  and re-attest every newly changed path; prior per-commit receipts cover
  only their own commit);
- `baseCommit` changes or is absent on the bound record (re-bind or supply
  the stamp explicitly; a missing base is blocked, never guessed from dev);
- `baseCommit` is no longer an ancestor of `candidate` (rebase/force-push:
  the diff inventory is unavailable and the gate refuses);
- the reviewed set omits any path in `baseCommit..candidate`, including a
  file touched only by an earlier (non-tip) commit.

## Related doctrine resolved here

CLOSED closure (#360) follows the same separation: the default closure path
is a verifier successor run stamping its own commit-level evidence; the
master act remains only as a narrow exception (session joined to the bound
`expectedAgentId` plus a fresh evidence binding). See `state-protocol.md`.
