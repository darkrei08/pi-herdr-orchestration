# Native nested Herdr ownership

PiWorkflow and `@piewf/herdr` already provide the supported parent-child transport. The orchestrator must use that transport as one ownership tree instead of creating role panes beside workflow panes.

## Ownership tree

```text
MASTER (current Pi session)
└── CHIEF (direct agent child of the named workflow)
    └── WORKFLOW (nested agent spawned by the Chief)
        └── SUBWORKFLOW (nested agent spawned by the Workflow)
            └── WORKER (nested agent spawned by the Subworkflow)
```

The exact labels are presentation only. The parent agent identity, workflow run ID, persisted agent node, mailbox assignment and Git worktree are the authorities.

## Supported dispatch path

1. The Master starts one named `workflow` run. It does not open a role-only Pi session, Herdr tab or second workflow run for the same assignment.
2. The workflow script uses direct `agent(...)` calls, `parallel(...)` or `pipeline(...)` for its direct Chiefs, with stable labels and the required skills/extensions.
3. A Chief, Workflow or Subworkflow creates its children only through its own native `agent` tool. Children remain in the same workflow run and are rendered in the run-owned Herdr workspace with parent breadcrumbs.
4. A subworkflow that writes gets its own `withWorktree("<stable-subworkflow-name>", callback)` scope at the workflow layer. Agents spawned inside that callback inherit the scope and must not create another worktree or change `cwd`.
5. The workflow run returns compact results through `workflow_result`; mailbox reports and evidence references remain the durable cross-session contract.

A nested child inherits its parent's worktree. That is intentional: isolation belongs to the subworkflow root, while its descendants are single-writer members of that isolated scope. Creating a separate Herdr pane or a second workflow run for a descendant breaks ownership and produces the duplicate/disconnected-tab symptom.

## Prohibited mixed transport

When `extensionSettings.herdr.enableFullyInspectableMode` is true, never use these commands to launch workflow-owned children:

- `herdr agent start`
- `herdr workspace create`
- `herdr agent rename` or a role-only tab created before the workflow agent
- a second `workflow` invocation to represent a child
- a direct `pi` process or live-session handoff for an agent already owned by the workflow

`herdr agent list`, `get`, `read` and `wait` remain observation and supervision APIs. `herdr agent prompt` remains a best-effort directive or wake-up channel after a child already exists; it is not a child-creation API.

If PiWorkflow or fully inspectable Herdr is unavailable, use the direct-session fallback exclusively for that assignment. Do not mix fallback panes with native workflow panes, and report tab transport as `NOT APPLICABLE` or `BLOCKED` when it cannot be verified.

## Lifecycle and cleanup

- Persist the child result, mailbox report, checkpoint state and memory handoff before closing a successful child.
- Close the run-owned child pane/workspace only from terminal successful workflow lifecycle events. Clean a subworkflow worktree only after the Master verifies the result, Git state and preservation or integration evidence.
- Keep failed, interrupted, cancelled, budget-exhausted and resumable runs, panes and worktrees. `workflow_status`, `workflow_retry` and `workflow_resume` are the recovery path; never replace them with a fresh child that loses the original identity.
- Cancellation must flow from the workflow tree to descendants. A checkpoint must pause the owning run and preserve its children; status must derive from persisted workflow and mailbox state, not pane labels.
- Bound child creation through explicit static `agent` call sites, stable keys, and the workflow `agentLaunches` budget. Children must not recursively dispatch outside their parent contract.
