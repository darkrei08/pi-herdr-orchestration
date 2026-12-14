# Pi Herdsman boundary

This document records the ownership boundary between a Herdsman-managed Lead and the Pi Herdr Orchestration control plane. It exists so that an agent or operator running both packages can decide, without opening the ticket, whether a given Lead may take part in an orchestration run.

Source of the decision: issue [#192](https://github.com/darkrei08/pi-herdr-orchestration/issues/192), verdict **adapt**. This repository keeps PiWorkflow as its only delegation and execution scheduler and its own run-scoped mailbox as the only control-plane record. Herdsman remains an external benchmark and an optional outer interactive layer. Package adoption is not required.

## Definitions

- **Herdsman-managed Lead**: a managed-session Pi root that holds a current Manager `ProjectAssignment`. Pane or agent labels such as `Lead`, `Managed Lead`, `Manager` or `Chief` are presentation only and never prove ownership of a run task.
- **Orchestration run**: the fleet addressed by one `ORCH_RUN` id, with its mailbox under `<git-common-dir>/orchestrator/<run>/`.
- **Run master / dispatched worker**: the two roles of the Pi Herdr Orchestration control plane. The master owns the run graph and mailbox, workers report into it.

One task has exactly one execution owner. Ownership is decided by assignment authority, not by Herdr ancestry or pane placement.

## Allowed

A Herdsman-managed Lead may:

- be the operator's outer interactive conversation that launches or observes a run as a whole, without taking a run role;
- own unrelated work in a different repository or worktree group that shares no panes, files or run ids with the run;
- share the same Herdr runtime with the run, as long as panes, agent names, worktrees and run ids stay separate.

Sharing a Herdr runtime is fine. Sharing a run id is not.

## Forbidden

A Herdsman-managed Lead must not, while a Pi Herdr Orchestration run is active in the same runtime or worktree group:

- be registered as **master** or as a **dispatched worker**;
- accept an **orchestration brief**;
- **write the orchestration mailbox**, or claim its run id;
- set `ORCH_RUN`, `ORCH_AGENT` or `ORCH_MASTER`;
- **start Herdsman Agents** inside the run's worktrees, or use pi-herdsman delegation tools there;
- **integrate branches**;
- **remove worktrees**;
- **close panes**, or rename, re-target or otherwise mutate run-owned agents, panes or sessions;
- act as **Manager or Chief** inside a Herdr runtime or worktree group where the run is active, or accept a Herdsman `ProjectAssignment` for work the run already owns;
- call control tools such as `stop_lead`, `stop_hierarchy`, `resume_work`, `steer_agent`, `interrupt_agent` or `integrate_branch` against panes, sessions, branches or worktrees the run owns;
- re-delegate work that is already in the run graph "in parallel for speed".

Its owner and assignment authority stay with its Herdsman Manager. The orchestration master owns only its own PiWorkflow dispatch tree.

## Run-id isolation

The two fleets must not share one run id.

`ORCH_RUN` is only a directory namespace under `<git-common-dir>/orchestrator/<run>/`. Its per-task JSON records, append-only `events.jsonl` and pending ask/reply are addressed by task id and Herdr agent name. No Herdsman session or assignment identity is stored in it.

The Herdsman mailbox is a different store by construction: `~/.pi/agent/pi-herdsman/runtime/mailboxes-v5/<hash>/`, a version-5 managed-agent mailbox whose `runId` must be a UUID. A UUID happens to satisfy the local `RUN_ID` regex, but that is superficial string compatibility, not a shared store.

Sharing one run id would:

- merge both fleets into one status dashboard;
- let one master answer the other's pending question;
- throw `task mailbox collision` when task ids coincide. The mailbox raises `task mailbox collision: <task> maps to a record for <previous task>` because one task id can only map to one record.

If cross-fleet correlation is ever needed, record a reference inside report content, never a shared run id.

## Decision table

| Question | If yes | If no |
| --- | --- | --- |
| Is the Lead only the operator's outer conversation, with no run role, no brief, no mailbox write and no `ORCH_*` env? | It may launch or observe the run as a whole. | Continue. |
| Does it hold a Herdsman `ProjectAssignment`, or is it Manager/Chief in a runtime where the run is active? | It may not take part in the run. | Continue. |
| Will it be registered as master or dispatched worker, or accept an orchestration brief? | It may not take part in the run. | Continue. |
| Will it write the run mailbox or set `ORCH_RUN`/`ORCH_AGENT`/`ORCH_MASTER`? | It may not take part in the run. | Continue. |
| Will it start agents in the run's worktrees, integrate branches, remove worktrees or close panes? | It may not take part in the run. | Continue. |
| Does it share an `ORCH_RUN` id with the run? | It may not take part in the run. Use a separate run id. | Continue. |
| Is its work in another repository or worktree group with no shared panes, files or run ids? | It may proceed independently. | Resolve the overlap before proceeding. |

## Enforcement status

This boundary is a documented operator rule plus a selector-level exclusion for child sessions (`extensions: ["!*", ...]` in the dispatch contract), not a hard technical interlock. Herdsman is installed per Pi agent directory, so having both packages installed can still place Herdsman in a Lead role around the master session, and an operator can still run `/manager` or `/chief` there. The exclusion of the `pi-herdsman` extension in a child session is expressible through the documented selector and has not been verified in a runtime where Herdsman is installed. No live joint run has been exercised.
