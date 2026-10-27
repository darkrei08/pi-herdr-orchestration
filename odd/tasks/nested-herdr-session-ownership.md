Feature: nested-herdr-session-ownership
Objective: Fix duplicate or disconnected Herdr tabs by using native PiWorkflow parent-child ownership for MASTER -> CHIEF -> WORKFLOW -> SUBWORKFLOW -> WORKER, while preserving resumable state and isolated worktrees.
Branch: feat/nested-session-ownership; worktree: /root/.herdr/worktrees/pi-herdr-orchestration/nested-session-ownership

## Specs
1. S1: "Investigate and fix the current behavior where Herdr opens duplicate or disconnected tabs: one named after a role and another executing the actual workflow."
2. S2: "Research Herdr native hierarchical/nested session support from installed source, upstream documentation, and relevant APIs."
3. S3: "Implement correct parent-child ownership:\nMASTER -> CHIEF -> WORKFLOW -> SUBWORKFLOW -> WORKER."
4. S4: "Every child must appear nested under its originating Pi Master session using supported Herdr mechanisms."
5. S5: "Every subworkflow must run in its own isolated Git worktree and visible Herdr pane."
6. S6: "Close completed child panes and clean eligible worktrees only after successful verification and preservation of results. Preserve failed, interrupted, and resumable sessions."
7. S7: "Maintain accurate lifecycle, cancellation, checkpoint, and status propagation."
8. S8: "Eliminate duplicate tabs, orphan sessions, and uncontrolled spawning."
9. S9: "Add regression coverage for duplicate tabs, nested ownership, worktree/pane isolation, cleanup only after success, failure preservation, cancellation/checkpoint/status propagation, and no uncontrolled spawn."
10. S10: "Run focused tests first, then the package check/test suite, and a real orchestration smoke scenario. Record PASS/FAIL/BLOCKED/NOT RUN with exact commands."
11. S11: "Inspect git diff and git status before committing. Make one focused local Conventional Commit only after successful validation. Do not push, merge, open a PR, or delete unverified resources."

## Tasks
- T1 | S1-S2 | Reproduce the duplicate/disconnected tab behavior and document native PiWorkflow/Herdr ownership facts | route: research | commit: bd42e31
- T2 | S3-S8 | Implement the smallest ownership/dispatch contract fix using supported nested agent and workspace APIs | route: implementation | commit: bd42e31
- T3 | S9 | Add deterministic regression and real-API boundary smoke coverage for hierarchy, isolation, cleanup, preservation, propagation, and spawn bounds | route: tests | commit: bd42e31
- T4 | S10-S11 | Run focused and package checks, real orchestration smoke, self-review, and one focused local commit | route: verification | commit: bd42e31

## Log
- L1: "You are the dedicated Pi worker for TASK 1 in the master orchestration mission."
- L2: "You are the dedicated Pi worker for TASK 1 in the master orchestration mission."
- L3: Initial repository state was clean on feat/nested-session-ownership at cc7fc05. Existing project settings enable `extensionSettings.herdr.enableFullyInspectableMode: true`; current skill guidance still mixes native PiWorkflow dispatch with manual Herdr agent-start instructions, which is a suspected duplicate-tab source.
- L4: Installed PiWorkflow 6.3.0 and @piewf/herdr 6.3.0 expose nested children through the parent agent tool. Child identity carries parent spawn paths; fully inspectable Herdr uses one workflow-owned workspace per run and opens child tabs through the same workspace manager. Labels are presentation only.
- L5: Deterministic boundary smoke using the installed Herdr extension reproduced the defect: independent role/workflow run IDs created workspaces `w1` and `w2`; reusing one run ID created one workspace with three tabs. The root cause is mixing separate workflow roots or manual Herdr launches with the native run-owned workspace.
- L6: Native nested children inherit their parent worktree. Therefore each isolated subworkflow must own a `withWorktree` scope at the workflow layer, with all nested workers sharing that subworkflow worktree; no child may invent a second worktree or pane.
