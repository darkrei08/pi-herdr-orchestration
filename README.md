# Pi Herdr Orchestration

[![npm version](https://img.shields.io/npm/v/pi-herdr-orchestration.svg)](https://www.npmjs.com/package/pi-herdr-orchestration)
[![Latest release](https://img.shields.io/github/v/release/darkrei08/pi-herdr-orchestration)](https://github.com/darkrei08/pi-herdr-orchestration/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Pi Herdr Orchestration is a Pi coding-agent skill and Node.js toolkit for coordinating repository work. It helps a controller split a backlog into bounded tasks, run write tasks in isolated Git worktrees, collect structured status and evidence reports, and keep merge or publication decisions with the operator.

It does not provide model access, run CI, publish packages, deploy sites, replace GitHub Issues, or grant access to third-party skills. Optional runtimes, extensions, and skill suites are detected before use; plain Git with a single agent is the documented fallback. See [dependencies](skills/pi-herdr-orchestrator/references/dependencies.md) and [capability fallback](skills/pi-herdr-orchestrator/references/coordination.md#capability-fallback).

## Table of Contents

- [What this repository provides](#what-this-repository-provides)
- [Quick start](#quick-start)
  - [Install the skill](#install-the-skill)
  - [Bootstrap dependencies](#bootstrap-dependencies)
  - [Initialize a repository](#initialize-a-repository)
  - [Verify the environment](#verify-the-environment)
- [How orchestration works](#how-orchestration-works)
  - [Dispatch contract](#dispatch-contract)
  - [Supervision and failure states](#supervision-and-failure-states)
  - [Delivery boundaries](#delivery-boundaries)
- [Optional integrations](#optional-integrations)
- [Reference paths](#reference-paths)
- [Release](#release)
- [Attribution & Integration Sources](#attribution--integration-sources)
- [License](#license)

## What this repository provides

| Concern | Repository behavior | Reference |
| --- | --- | --- |
| Scope control | The controller owns the task graph, ownership reservations, routing, integration decision, and cleanup. It never implements code in the master session. | [SKILL.md](skills/pi-herdr-orchestrator/SKILL.md) |
| Isolated work | Write tasks use a dedicated branch, Git worktree, and session when delegation is available; a missing runtime uses the documented direct fallback instead of a claimed parallel run. | [worktree factory](docs/worktree-factory.md), [execution](skills/pi-herdr-orchestrator/references/execution.md) |
| Structured reporting | Agents report through the `repo-orchestrator/v1` envelope. Large logs and diffs are stored as content-addressed `ref:sha256:...` evidence and referenced by hash. | [state protocol](skills/pi-herdr-orchestrator/references/state-protocol.md), [reporting](skills/pi-herdr-orchestrator/references/reporting.md) |
| Verification | Repository scripts report checks as `PASS`, `FAIL`, `BLOCKED`, or `NOT RUN`. A check that did not run is never treated as passing. | [local factory run](docs/local-factory-run.md), [quality](skills/pi-herdr-orchestrator/references/quality.md) |
| Delivery gates | Commits, merges, package publication, and deployment require separate explicit authorization. Terminal agent states are coordination, not delivery authority. | [production lifecycle](skills/pi-herdr-orchestrator/references/production-lifecycle.md), [review model](skills/pi-herdr-orchestrator/references/review-operating-model.md) |

## Quick start

Prerequisites: Node.js, Git, and a Pi-compatible host for the native tools. Herdr, PiWorkflow, and third-party skill suites are optional and are detected before dispatch.

### Install the skill

Install from GitHub for supported agent runtimes:

```bash
npx skills add darkrei08/pi-herdr-orchestration \
  --skill pi-herdr-orchestrator \
  --agent codex claude-code antigravity antigravity-cli pi \
  --global
```

Or install from a local clone:

```bash
npx skills add . \
  --skill pi-herdr-orchestrator \
  --agent codex claude-code antigravity antigravity-cli pi \
  --global
```

The Skills CLI installs skill definition files; it does not install third-party dependencies. The source and licence status of each installer and integration are listed in [attribution](docs/attribution.md).

### Bootstrap dependencies

Run a read-only plan first, then apply it with explicit approval:

```bash
npm run bootstrap          # or: node scripts/bootstrap.mjs
npm run bootstrap:apply    # or: node scripts/bootstrap.mjs --apply
```

The bootstrap inspects runtimes and skill suites, then installs only the approved missing pieces. See [bootstrap](skills/pi-herdr-orchestrator/references/bootstrap.md).

### Initialize a repository

Every repository managed by the orchestrator must be initialized before task execution:

```bash
npm run init-repo          # or: node scripts/init-repo.mjs
npm run init-repo:apply    # or: node scripts/init-repo.mjs --apply
```

To target another checkout and explicitly opt in to project-local indexing and hooks:

```bash
node scripts/init-repo.mjs --dir /path/to/my-repo --apply --codegraph --sqz
```

Initialization creates the worktree directory, trusted PiWorkflow settings, Engram project identity, Guardian Angel configuration, optional CodeGraph and sqz configuration, and the skill registry. It does not grant third-party connector access. See [repository configuration](skills/pi-herdr-orchestrator/references/dependencies.md).

### Verify the environment

The npm commands below are defined in [`package.json`](package.json) and [docs/releasing.md](docs/releasing.md); `git diff --check` is a Git whitespace check:

```bash
npm test
npm run lint
npm run check:strict
git diff --check
```

Additional read-only reports:

```bash
npm run check:json                 # JSON capability report
npm run check:anthropic-small-business
npm run flow:sources:check
npm run factory                    # aggregate deterministic gates
```

`npm run check:strict` exits nonzero when required runtimes or compaction ownership conflict. `npm run factory` records live Herdr and model dispatch as `NOT RUN` because it starts no session. See [local factory run](docs/local-factory-run.md).

## How orchestration works

The controller discovers the backlog, analyses pairwise dependencies, reserves file ownership, and dispatches only tasks whose scope and capabilities are verified. Workers report state and evidence back through the mailbox; the controller reconciles those reports with Git and live agent liveness before deciding whether work is `READY`, `DEVELOPMENT`, `BLOCKED`, or `FAILED`.

A missing required capability is `BLOCKED` before dispatch. An optional capability that is unavailable is reported as `NOT APPLICABLE`; the repository does not simulate a tab, a child process, or a review that did not occur.

### Dispatch contract

PiWorkflow, when available, is the only execution scheduler. A named workflow uses `foreground: true`, direct `agent(...)` children, stable numbered labels, verified `pi-ext-roles` role selectors, and an isolated worktree for every write-capable child:

```javascript
const reports = await parallel("repository-audit", {
  scout: agent("Map the repository.", {
    role: "scout",
    label: "#1 [CHIEF/SCOUT] Discovery",
    skills: ["!*", "pi-herdr-orchestrator"],
    extensions: ["!*", "builtin:codemode", "builtin:tool-search", "builtin:mcp"],
    worktree: "scout",
  }),
  tests: agent("Define and run focused checks.", {
    role: "tests-expert",
    label: "#2 [CHIEF/QUALITY] Tests",
    skills: ["!*", "pi-herdr-orchestrator", "engineering-excellence"],
    extensions: ["!*", "builtin:codemode", "builtin:tool-search", "builtin:mcp"],
    worktree: "tests",
  }),
});
return reports;
```

`timeoutMs` is omitted so the runner installs no timer. Native `subagents_run` is not an orchestration fallback. See [dispatch](skills/pi-herdr-orchestrator/references/dispatch.md) and [routing](skills/pi-herdr-orchestrator/references/routing.md).

### Supervision and failure states

The controller reconciles mailbox reports with live agent liveness. Unknown liveness fails closed to `DECIDE` instead of assuming success; a `READY` report without a bound candidate and fresh evidence is persisted as `BLOCKED`. Labels shown in Herdr panes are presentation only.

A branch that ends without a terminal report is classified as `MODEL`, `CAPABILITY`, `HERDR`, `TIMEOUT`, or `UNKNOWN`. A run with a timed-out branch returns `PARTIAL` with every completed sibling result preserved, and a bounded retry only re-dispatches branches without observed side effects. See the [Terminal failure envelope](skills/pi-herdr-orchestrator/references/supervision.md) and [supervision](skills/pi-herdr-orchestrator/references/supervision.md).

### Delivery boundaries

Production delivery or live runtime verification follows the ordered [production lifecycle](skills/pi-herdr-orchestrator/references/production-lifecycle.md): immutable candidate promotion, a fresh runtime smoke, explicit approval gates, post-deployment health evidence, and a rollback decision. Documentation-only work records the inapplicable stages. The controller recommends; the operator approves. No agent state or README edit authorizes a push, pull request, publication, deployment, or issue closure.

## Optional integrations

The orchestrator detects optional capabilities instead of assuming they are installed. Technical integration does not imply endorsement, sponsorship, or upstream support. Canonical sources, required/optional/discovered status, and licence evidence are centralized in [docs/attribution.md](docs/attribution.md); they are not duplicated here.

| Area | Repository reference |
| --- | --- |
| PiWorkflow and role loadouts | [workflow routing](skills/pi-herdr-orchestrator/references/routing.md) |
| Herdr panes and live supervision | [supervision](skills/pi-herdr-orchestrator/references/supervision.md) |
| Host agent roster | [agent roster diagnostic](scripts/agent-roster-diagnostic.mjs) |
| Memory and review suites | [memory](skills/pi-herdr-orchestrator/references/memory.md), [guardian angel](skills/pi-herdr-orchestrator/references/guardian-angel.md) |
| Context and graph tools | [execution graph](skills/pi-herdr-orchestrator/references/execution-graph.md), [compatibility evidence](docs/compatibility-simulation-20261122.md) |
| Issue and PR follow-through | [ODD workflow](skills/pi-herdr-orchestrator/references/odd-workflow.md), [PR follow](docs/pr-follow-workflow.md) |
| Optional Rust graph core | [rust core](docs/rust-core.md) |

## Reference paths

| Topic | Document |
| --- | --- |
| Installation and dependency policy | [bootstrap](skills/pi-herdr-orchestrator/references/bootstrap.md), [dependencies](skills/pi-herdr-orchestrator/references/dependencies.md) |
| Discovery and task graph | [discovery](skills/pi-herdr-orchestrator/references/discovery.md), [integration](skills/pi-herdr-orchestrator/references/integration.md) |
| State, evidence, and reporting | [state protocol](skills/pi-herdr-orchestrator/references/state-protocol.md), [reporting](skills/pi-herdr-orchestrator/references/reporting.md) |
| Verification and cycle dashboard | [local factory run](docs/local-factory-run.md), [quality](skills/pi-herdr-orchestrator/references/quality.md) |
| Release and npm trusted publishing | [releasing](docs/releasing.md) |
| Docker compatibility matrix | [docker matrix script](scripts/docker-matrix.mjs) |
| Attribution and third-party sources | [attribution](docs/attribution.md), [skill source reliability](docs/skill-source-reliability.md) |

## Release

Release tags must match the version in [`package.json`](package.json). Run the repository checks before tagging:

```bash
npm test
node scripts/check.mjs
npm pack --dry-run
git diff --check
```

The maintainer then tags and pushes the release candidate:

```bash
VERSION=$(node -p "require('./package.json').version")
git tag -a "v$VERSION" -m "Release v$VERSION"
git push origin "v$VERSION"
```

The GitHub Actions workflow validates the tag/version pair and publishes through npm Trusted Publishing with OIDC. No long-lived `NPM_TOKEN` is used for steady-state releases. The one-time package bootstrap, `npm login`, `npm trust`, 2FA configuration, and package verification commands are in [docs/releasing.md](docs/releasing.md).

## Attribution & Integration Sources

See [Attribution and integration sources](docs/attribution.md) for canonical upstream links, required/optional/discovered status, licence evidence, and the boundary between technical integration and endorsement. A source marked **NOT VERIFIED** is intentionally not a licence claim.

## License

This project is licensed under the [MIT License](LICENSE).
