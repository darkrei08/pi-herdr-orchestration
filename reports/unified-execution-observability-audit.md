# Unified Execution Observability Audit

**Decision:** Do not add a scheduler, session registry, role resolver, or retrieval engine. The four READY audits show that the ecosystem already has those execution responsibilities. The smallest justified seam is a versioned, read-only execution snapshot adapter and report contract, produced from existing supervisory metadata and PiWorkflow run/trajectory records.

## Evidence matrix

| Area | Authoritative owner | Existing evidence | Adapter or boundary | Decision |
|---|---|---|---|---|
| Supervisory policy, task ownership, Herdr topology | `pi-herdr-orchestration` | A: `odd/tasks/agent-a-herdr-audit.md`; commit `e21cd16` separates scoped `@piewf/herdr` capability discovery from the project transport setting and preserves existing nested ownership work | Herdr/Pi child backends own their native child sessions; `@piewf/herdr` is transport, not a second scheduler | Keep supervisory policy here; do not duplicate workflow execution |
| Deterministic DAG execution and lifecycle | `pi-extensible-workflows` | B: `odd/tasks/agent-b-workflow-audit.md`; commit `55e578e`. Existing validation, fan-out, retries, checkpoints, cancellation, persistence and recovery are documented at `packages/core/src/{validation,execution,agent-execution,host-recovery,store,host-runtime,io}.ts` | Workflow-to-terminal transport and report readers consume existing run/trajectory state | No runtime change justified |
| Role and model metadata resolution | `pi-ext-roles` | C: `odd/tasks/agent-c-roles-audit.md`; commit `be164ae`. Existing selectors, aliases, thinking metadata, authorization ceilings and optional workflow adapter cover the audited contract | `src/workflow.ts` maps resolved metadata into workflow configuration | Do not add role inheritance, a second sandbox, or independent lifecycle state |
| Retrieval, provenance and agent-engineering guidance | Data Research Stack plus existing memory/search services | D: `reports/agent-d-research-skills.md`, `skills/agent-engineering-research/SKILL.md`; commit `f5c8875`. Existing HTTP, Firecrawl, Playwright/Chromium and BrowserOS routes were used; the added skill is model-agnostic and non-executable | Retrieval services and Engram remain context/memory providers, not execution owners | Reuse bounded, provenance-bearing retrieval; no new retrieval engine |
| Presentation | New downstream read-only consumer | S4/S5/S12-S15 and D's bounded-context guidance require projections, not control-plane state | HTML/SVG/Markdown/JSON renderer reads the canonical snapshot | Keep rendering outside execution and prohibit implicit mutation |

## Canonical boundaries

1. **Execution graph:** PiWorkflow supplies deterministic run state, dependencies, attempts, checkpoints and recovery evidence. Herdr orchestration supplies supervisory ownership and repository/worktree/session associations. The combined view must use stable identifiers and explicit ownership/dependency edges; it must not invent a parallel runtime graph.
2. **Knowledge/context graph:** Retrieval and Engram provide bounded, provenance-bearing context. They may link decisions, documents, source hashes and artifacts to execution records, but they do not become the lifecycle authority.
3. **Presentation graph:** A renderer projects a frozen snapshot into human-readable views. It is read-only, never authoritative, and never allowed to mutate task state or inject an unbounded event log into model context.

## Duplication hazards

- A second DAG scheduler, retry engine, checkpoint store, or session registry in `pi-herdr-orchestration` would compete with PiWorkflow and violate S11.
- A role-inheritance layer, independent effort policy, or new sandbox in `pi-ext-roles` would duplicate Pi/PiWorkflow contracts; C found no justified gap.
- Treating `@piewf/herdr` transport capability as the project execution engine would recreate the ambiguity fixed by A.
- Letting HTML/SVG/Markdown generation write state, or treating generated diagrams as live truth, would violate S5, S13 and S14.
- Copying provider-specific Claude plugins or indexing secrets would violate D's portability and provenance boundary.
- Passing complete trajectories into prompts would exceed bounded-context requirements; use immutable snapshots, event windows and references instead.

## Smallest justified seam

Define one versioned, read-only snapshot/report contract at the orchestration boundary, then implement only adapters to existing producers:

- **Identity:** `schemaVersion`, `runId`, `taskId`, `sessionId`, `parentId`, node kind (`Master`, `Chief`, `Workflow`, `Subworkflow`, `Worker`).
- **Topology:** dependency and ownership edges, repository and worktree identifiers, role/model metadata as resolved facts.
- **Lifecycle:** timestamps, status, bounded event references, retry/cancellation/failure/recovery state, and checkpoint identifiers.
- **Evidence:** commit, test, log and artifact references with provenance and content/hash metadata where available.
- **Outputs:** machine-readable JSON plus read-only Markdown/HTML/SVG projections; context summaries reference the same snapshot rather than re-parsing raw logs.

The first implementation should be a snapshot/trajectory adapter and structural contract test. It should not alter scheduling, role resolution, child-session creation, memory storage, or retrieval behavior. A visualization can follow as a separate consumer once the snapshot contract is stable.

## Validation and open proof gaps

| Check | Result | Evidence or limitation |
|---|---|---|
| Agent A focused/full checks and Linux containers | PASS | A task log: host tests 14/14; Debian, Fedora, Arch, openSUSE and Alpine rows passed |
| Agent B build, focused tests, lint, docs and diff | PASS | B task log; temporary dependency symlink was removed and lockfile was unchanged |
| Agent C build, focused tests, full checks and package/terminal tests | PASS | C task log: focused 42/42 and `npm run check` 63/63 |
| Agent D structural, citation, frontmatter, allowed-surface and Compose checks | PASS | D task/report; no executable behavior was added |
| Full `pi-extensible-workflows` suite in prior QA | FAIL | Prior QA isolated exit 123 in the unchanged base environment: global-skill contamination, worktree timeout and Chromium trajectory failures |
| A Windows/macOS runtime rows | NOT RUN | Linux host; no claim of cross-platform proof |
| A GGA/Kilo validation | UNAVAILABLE | Kilo CLI was not installed |
| B dependency installation | BLOCKED | `npm ci` was rejected by the supply-chain guard; validation used a temporary symlink to the clean base `node_modules` |
| D Exa/Gemini research | BLOCKED | API keys absent; local Firecrawl/Playwright routes supplied the cited evidence |
| D YouTube transcript | BLOCKED | Caption endpoints returned an empty body; report claims page metadata and chapters only, not a transcript |
| D Markdownlint | NOT RUN | Tool unavailable |
| Real nested end-to-end workflow proving the final unified snapshot | NOT RUN | This T2 report consolidates existing audits only; no runtime implementation or new workflow execution was authorized |

## Scope and risk

This report is an evidence consolidation, not an implementation of the unified runtime. It intentionally leaves the canonical snapshot adapter and renderer as follow-up work. **Risk: item 3 (shared execution, role and retrieval boundaries are consumed by multiple repositories; adding an uncoordinated owner would silently diverge state).**
