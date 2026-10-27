# Master, chiefs and Pi sessions

Use a team model only when the host actually supports multiple Pi sessions, roles or PiWorkflow subagents. The hierarchy is:

```text
[MASTER] Pi Herdr Orchestrator
            │
            ├── [CHIEF/SCOUT] discovery and triage
            ├── [CHIEF/BUILD] implementation and integration
            ├── [CHIEF/QUALITY] tests, grilling and review
            ├── [CHIEF/MEMORY] Gentle hydration and persistence
            └── [CHIEF/AUDIT] final audit
                         │
                         └── [I#…] / [PR#…] / [F] / [REV#…] sessions
```

## Responsibility chain

The master owns repository scope, task graph, priority, dependency order, conflict resolution, placement on the stable or development branch, integration, cleanup and the final stop decision. A chief owns a bounded department and may coordinate several related tasks. An implementation, review or audit session owns only its task contract.

The communication path is explicit:

```text
master directive → chief assignment → named task session
task evidence (orch_report / orch_evidence) → chief report → master decision → next directive
worker question (orch_ask) ↔ master answer (orch_reply)
```

Every report must identify the task, session/tab, branch, worktree, checks, result, risks, memory state and next action. A child cannot promote its own work, close a related Issue or discard a worktree merely because its local task is finished.

## Authority semantics and presentation boundaries

Aligned with upstream Herdsman (`boadij/pi-herdsman`) supervision semantics:

- **Presentation-only tab labels:** Role-derived Herdr tab labels (`Lead`, `Managed Lead`, `Manager`, `Chief`) are presentation only. They never grant authority, supersede assignment checks, or prove task ownership.
- **Manager/Chief boundaries on destructive operations:** Chiefs coordinate and normalize reports within their bounded department; they never perform destructive worktree operations (such as branch deletion, worktree pruning, or force resets) without explicit confirmation from the Master control plane.
- **Workflow evidence vs. terminal coordination:** Generic workflow evidence is stored durably as content-addressed records in the mailbox (`repo-orchestrator/v1` envelope and `ref:sha256:...` evidence files). Terminal coordination (Herdr panes, prompts, and tabs) is ephemeral presentation and execution transport only. Pane liveness does not prove work completion.

A chief supervises its children with the loop in [supervision.md](supervision.md) and forwards only flagged or closed tasks. Use the compact envelope in [state-protocol.md](state-protocol.md) for these reports. The chief forwards a `chief_report`; the master returns a `decision`. This keeps communication machine-readable and avoids injecting transcripts into every parent session. In PiWorkflow environments, `orch_ask` and `orch_reply` seamlessly bridge asynchronous Herdr workers with workflow script checkpoints.

## Tab registry

Keep a small registry in the master context or an authorized workflow artifact:

| Tab | Role | Task | Branch | Worktree | Status |
| --- | --- | --- | --- | --- | --- |
| `[MASTER]` | control plane | repository | default/control | root or control worktree | active |
| `[CHIEF/BUILD]` | department chief | implementation queue | control | chief worktree | active |
| `[I#42]` | implementation | Config loading | `fix/42-config-loading` | `.worktrees/issue-42-config-loading` | working |

For native PiWorkflow children, do not rename or create panes manually: `@piewf/herdr` owns the run workspace, numeric order and labels. Keep the workflow call-site keys and labels stable so replay and visual ordering agree. Close a child only after its session memory, report and Master decision have been recorded. Manual tab naming is reserved for the exclusive direct-session fallback.

PiWorkflow and `@piewf/herdr` provide the runtime implementation for workflow-owned tabs. With fully inspectable mode enabled, the scheduler's admission index is rendered as `#1`, `#2`, ... and the agent's `label` supplies the semantic name. Keep the `parallel` object keys and labels stable so replay and visual ordering agree; never treat the numeric index or a role label as authority. The trusted project setting is created by `init-repository.mjs`; a manual global setting is not required for initialized repositories.

## Capability fallback

If PiWorkflow or Pi cannot create a real child session, preserve the hierarchy in one session with clearly labeled role sections and reports. When the host forbids nested subagents (for example the Gentle AI harness), the master dispatches task sessions directly and chiefs stay report roles. Do not simulate concurrent execution, pretend that tabs were closed, or report a chief handoff that did not occur. The protocol describes coordination; the available tools determine which parts can be executed.
