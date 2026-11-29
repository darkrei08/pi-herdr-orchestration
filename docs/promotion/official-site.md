# Official-site draft (issue #131)

Status: **DRAFT, NOT DEPLOYED**. This file stores draft content in the repository before any deployment and reuses the #130 [copy pack](copy-pack.md). It does not authorize a live site change ([README delivery boundaries](../../README.md#delivery-boundaries), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

## Evidence-verified target and publishing path

| Item | Value | Evidence |
| --- | --- | --- |
| Official target | **NOT VERIFIED / BLOCKED** — no authoritative official-site target was identified | No official-site repository/path ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| Publishing path | **NOT VERIFIED / BLOCKED** — no site repository, path, account, or credential path was approved | No official-site repository/path or sponsorship approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| Verified adjacent route | npm/GitHub publishing route **PASS** is a package/release route, not a site route | [README release](../../README.md#release), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124) |
| Draft storage location | This file and the #130 [copy pack](copy-pack.md) on branch `docs/issue130-131-promotion`, before deployment | [copy pack](copy-pack.md), [channel matrix](channel-matrix.md) |
| Alignment sources | Corrected README and attribution page, including the no-endorsement and licence-evidence boundaries | [README](../../README.md), [attribution](../attribution.md) |

No target URL, site repository, or publishing path is invented where #124 recorded none ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

## Draft page section

The text below reuses the [copy pack](copy-pack.md) verbatim so the official-site draft and #130 copy stay aligned ([copy pack](copy-pack.md)).

### Short description

> Pi Herdr Orchestration is a Pi coding-agent skill and Node.js toolkit that splits a backlog into bounded tasks, runs write work in isolated Git worktrees, collects structured evidence, and keeps merge and publication decisions with the operator ([README](../../README.md), [SKILL.md](../../skills/pi-herdr-orchestrator/SKILL.md)).

### Long description

> - The controller owns the task graph, routing, reservations, integration decision, and cleanup; it never implements code in the master session ([README scope table](../../README.md#what-this-repository-provides)).
> - Write tasks use a dedicated branch, Git worktree, and session when delegation is available; a missing runtime uses the documented fallback instead of a claimed parallel run ([README scope table](../../README.md#what-this-repository-provides), [worktree factory](../worktree-factory.md)).
> - Agents report through the `repo-orchestrator/v1` envelope, with large logs and diffs stored as content-addressed `ref:sha256:...` evidence ([README scope table](../../README.md#what-this-repository-provides), [state protocol](../../skills/pi-herdr-orchestrator/references/state-protocol.md)).
> - Checks are reported as `PASS`, `FAIL`, `BLOCKED`, or `NOT RUN`; an unrun check is never treated as passing ([README scope table](../../README.md#what-this-repository-provides), [local factory run](../local-factory-run.md)).
> - Commits, merges, package publication, and deployment require separate explicit authorization; no agent state authorizes delivery ([README delivery boundaries](../../README.md#delivery-boundaries), [production lifecycle](../../skills/pi-herdr-orchestrator/references/production-lifecycle.md)).
> - Optional runtimes, extensions, and skill suites are detected before use, and plain Git with one agent is the documented fallback ([README](../../README.md), [dependencies](../../skills/pi-herdr-orchestrator/references/dependencies.md)).
> - Technical integration is not endorsement, sponsorship, or upstream support; canonical sources and licence-evidence boundaries are recorded separately ([README optional integrations](../../README.md#optional-integrations), [attribution](../attribution.md)).
> - The repository does not provide model access, run CI, publish packages, deploy sites, replace GitHub Issues, or grant third-party skill access ([README](../../README.md)).
> - The npm/GitHub publishing route is recorded as PASS in #124, while the official agent store and external promotion remain BLOCKED ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124), [channel matrix](channel-matrix.md)).

### Release note

> Draft release note, not published: documentation-only correction of the README scope and verified commands, plus a new attribution page that records canonical sources, required/optional/discovered status, and licence-evidence boundaries ([README](../../README.md), [attribution](../attribution.md), [README attribution section](../../README.md#attribution--integration-sources)). The package version in this checkout is `1.7.5`, and release tags must match it ([package.json](../../package.json), [README release](../../README.md#release)). This note makes no runtime, benchmark, endorsement, or deployment claim ([README optional integrations](../../README.md#optional-integrations), [attribution evidence boundary](../attribution.md#evidence-boundary), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

### Screenshot or demo reference

> **NOT AVAILABLE.** No screenshot or demo asset is referenced by the corrected README or the attribution page ([README](../../README.md), [attribution](../attribution.md)); the only committed screenshot status found marks Windows UI screenshot and click as **NOT RUN** ([context-window role delegation record](../../odd/tasks/context-window-role-delegation.md)). Do not substitute a fabricated image or demo; a real asset would need to be added and the final copy re-approved before any channel use ([channel matrix hard gate](channel-matrix.md#hard-gate-and-send-record)).

## Link and claim verification

- Relative links in these three draft files resolve against this checkout; the bounded local-link check command and result are recorded in the work-unit handoff and were run before the commit ([channel matrix](channel-matrix.md), [copy pack](copy-pack.md)).
- Every factual claim above cites repository evidence or the supplied #124 owner verdict ([README](../../README.md), [attribution](../attribution.md), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).
- All external `https` links, including the #124 issue URL, npm, GitHub, and upstream source URLs, are **NOT VERIFIED** in this work unit: no network fetch, account access, credential use, or live-site request was performed ([channel matrix](channel-matrix.md), [README delivery boundaries](../../README.md#delivery-boundaries)).
- No benchmark or endorsement claim is used ([README optional integrations](../../README.md#optional-integrations), [attribution evidence boundary](../attribution.md#evidence-boundary)).

## Deployment record

`deployment: NOT RUN` — result **NOT RUN**, URL **NONE**, timestamp **NONE** ([README delivery boundaries](../../README.md#delivery-boundaries), [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

| Field | Value |
| --- | --- |
| Deployment result | NOT RUN |
| Deployment URL | NONE |
| Deployment timestamp (UTC) | NONE |
| Final-copy approval | NONE ([channel matrix hard gate](channel-matrix.md#hard-gate-and-send-record)) |
| Per-channel approval | NONE ([channel matrix hard gate](channel-matrix.md#hard-gate-and-send-record)) |

## Hard gate

No live site change, credential use, sponsorship purchase, push, publication, or issue closure is authorized without explicit approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124), [README delivery boundaries](../../README.md#delivery-boundaries)). This work unit only adds the repository draft files listed above ([copy pack](copy-pack.md), [channel matrix](channel-matrix.md)).
