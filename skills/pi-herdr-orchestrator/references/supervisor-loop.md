# Durable hierarchical supervisor loop

The orchestrator uses a durable Master -> Chief -> Worker loop. PiWorkflow owns deterministic execution and checkpoints, Herdr owns panes and liveness, the mailbox owns durable reports, and Engram stores memory. A pane label is presentation only and never grants authority.

## Directive lifecycle

Each directive is stored under `<git-common-dir>/orchestrator/<run>/directives/<assignment_id>.json` and carries:

- `parent`, `supervisor`, and `worker` identity anchors;
- task, branch, worktree, and narrow `allowed_paths`;
- dependencies and bounded retry budget;
- a SHA-256 `directive_digest`;
- monotonic `sequence`, worker state, parent decision, and parent receipt.

The lifecycle is:

```text
ASSIGNED -> ACKNOWLEDGED -> WORKING -> READY -> ACCEPTED -> CLOSED
                         \-> BLOCKED / FAILED -> REASSIGNED
```

A worker may acknowledge and report only as the exact assigned worker. A parent may decide only for its own child directive. A directive is not closed when the worker says `READY`; it closes only after the parent accepts the matching result and writes a parent receipt.

## Supervision cycle

`runSupervisorLoop` is bounded and resumable. It never owns an unbounded timer or busy-polls:

1. load directives, mailbox reports, Herdr liveness, and Git evidence;
2. produce a deterministic plan;
3. apply only the plan actions through injected adapters;
4. await an external wakeup or checkpoint;
5. repeat for the configured cycle budget.

The planner fails closed for identity drift, missing agents, stale reports after bounded nudges, failed checks, dirty or mismatched Git evidence, and blocked worker questions. It never answers a worker question automatically and never closes work without a parent receipt.

## Chief-scoped report routing

The root Master may pass a complete snapshot to `planSupervisionForChief(chiefId, snapshot)`. The planner partitions assignments by the durable `record.supervisor` field, filters reports, Git evidence, and exact worker identities to that Chief's assignments, and returns a deterministic assignment-id order. A Chief cannot receive or act on another Chief's directive through this planner. `orch_supervise` keeps the legacy whole-snapshot array when `chief` is omitted and returns the scoped plan when it is provided.

Missing or drifting worker identity produces a `worker_lookup` object in the decision. This is diagnostic evidence for the Master; reassignment still requires the parent authority and the bounded retry budget.

## Session and tab identity

`orch_identity` derives the stable workflow label for `[MASTER]`, `[CHIEF/<DEPARTMENT>]`, or `[TASK] <worker>` and returns the options that PiWorkflow should pass to its agent call. The exact agent name is the authority anchor. Tab labels, pane IDs, terminal titles, and liveness are presentation or transport evidence only. The extension reports label drift but never renames a live Herdr session or uses a label as a worker fallback; the native workflow/Herdr transport owns those mutations.

## Native Pi controls

The extension exposes:

- `orch_assign`
- `orch_directive_ack`
- `orch_directive_state`
- `orch_directive_decide`
- `orch_directive_reassign`
- `orch_directive_receipt`
- `orch_supervise`
- `orch_identity`

`orch_supervise` returns a plan only. Workflow code or the Master applies decisions through the directive tools after reconciling the evidence.

## Delivery boundary

Workers may implement, test, review, and prepare local candidates. The Master emits the final delivery report and asks for the human decision before commit, push, PR, merge, issue creation, or deploy. No directive operation grants remote delivery authority.
