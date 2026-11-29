# Promotion copy pack (issue #130)

Status: **draft, not approved for send**. This pack is owned by #130 and is reused by #131; it records no send, publication, sponsorship, or account use ([channel matrix](channel-matrix.md), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

All claims below point to repository evidence or the owner verdict supplied from [#124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124). External URLs are canonical references only and were not re-fetched in this work unit. No benchmarks, endorsements, or unverified licence claims are included ([README optional integrations](../../README.md#optional-integrations), [attribution evidence boundary](../attribution.md#evidence-boundary)).

## Short description

Pi Herdr Orchestration is a Pi coding-agent skill and Node.js toolkit that splits a backlog into bounded tasks, runs write work in isolated Git worktrees, collects structured evidence, and keeps merge and publication decisions with the operator ([README](../../README.md), [SKILL.md](../../skills/pi-herdr-orchestrator/SKILL.md)).

## Long description

- The controller owns the task graph, routing, reservations, integration decision, and cleanup; it never implements code in the master session ([README scope table](../../README.md#what-this-repository-provides)).
- Write tasks use a dedicated branch, Git worktree, and session when delegation is available; a missing runtime uses the documented fallback instead of a claimed parallel run ([README scope table](../../README.md#what-this-repository-provides), [worktree factory](../worktree-factory.md)).
- Agents report through the `repo-orchestrator/v1` envelope, with large logs and diffs stored as content-addressed `ref:sha256:...` evidence ([README scope table](../../README.md#what-this-repository-provides), [state protocol](../../skills/pi-herdr-orchestrator/references/state-protocol.md)).
- Checks are reported as `PASS`, `FAIL`, `BLOCKED`, or `NOT RUN`; an unrun check is never treated as passing ([README scope table](../../README.md#what-this-repository-provides), [local factory run](../local-factory-run.md)).
- Commits, merges, package publication, and deployment require separate explicit authorization; no agent state authorizes delivery ([README delivery boundaries](../../README.md#delivery-boundaries), [production lifecycle](../../skills/pi-herdr-orchestrator/references/production-lifecycle.md)).
- Optional runtimes, extensions, and skill suites are detected before use, and plain Git with one agent is the documented fallback ([README](../../README.md), [dependencies](../../skills/pi-herdr-orchestrator/references/dependencies.md)).
- Technical integration is not endorsement, sponsorship, or upstream support; canonical sources and licence-evidence boundaries are recorded separately ([README optional integrations](../../README.md#optional-integrations), [attribution](../attribution.md)).
- The repository does not provide model access, run CI, publish packages, deploy sites, replace GitHub Issues, or grant third-party skill access ([README](../../README.md)).
- The npm/GitHub publishing route is recorded as PASS in #124, while the official agent store and external promotion remain BLOCKED ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124), [channel matrix](channel-matrix.md)).

## Release note

Draft release note, not published: documentation-only correction of the README scope and verified commands, plus a new attribution page that records canonical sources, required/optional/discovered status, and licence-evidence boundaries ([README](../../README.md), [attribution](../attribution.md), [README attribution section](../../README.md#attribution--integration-sources)). The package version in this checkout is `1.7.5`, and release tags must match it ([package.json](../../package.json), [README release](../../README.md#release)). This note makes no runtime, benchmark, endorsement, or deployment claim ([README optional integrations](../../README.md#optional-integrations), [attribution evidence boundary](../attribution.md#evidence-boundary), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

## Screenshot / demo reference

**NOT AVAILABLE.** No screenshot or demo asset is referenced by the corrected README or the attribution page ([README](../../README.md), [attribution](../attribution.md)); the only committed screenshot status found marks Windows UI screenshot and click as **NOT RUN** ([context-window role delegation record](../../odd/tasks/context-window-role-delegation.md)). Do not substitute a fabricated image or demo; a real asset would need to be added and the final copy re-approved before any channel use ([channel matrix hard gate](channel-matrix.md#hard-gate-and-send-record)).

## Claim-to-evidence summary

| Claim area | Evidence |
| --- | --- |
| Scope, fallback, reporting states, and delivery gates | [README](../../README.md), [SKILL.md](../../skills/pi-herdr-orchestrator/SKILL.md), [local factory run](../local-factory-run.md) |
| Optional integrations and no-endorsement boundary | [README optional integrations](../../README.md#optional-integrations), [attribution](../attribution.md) |
| npm/GitHub route and blocked routes | [#124 owner verdict](https://github.com/darkrei08/pi-herdr-orchestration/issues/124), [channel matrix](channel-matrix.md), [releasing](../releasing.md) |
| No screenshot/demo available | [README](../../README.md), [attribution](../attribution.md), [context-window record](../../odd/tasks/context-window-role-delegation.md) |

## Approval and send record

`approved_sends: NONE`; per-channel approval **NONE** and final-copy approval **NONE** ([channel matrix hard gate](channel-matrix.md#hard-gate-and-send-record), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

| Channel | URL | Timestamp (UTC) | Exact text sent | Approval |
| --- | --- | --- | --- | --- |
| NONE | NONE | NONE | NONE | NONE |
