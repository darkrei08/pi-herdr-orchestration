# Unified execution, context and observability mission
Repository control plane: `/root/git/personale/pi-herdr-orchestration`.
Scope: evidence-based audit and smallest justified implementation across Pi Herdr Orchestration, Pi Extensible Workflows, Pi Ext Roles, Data Research Stack and selected public integrations.
Status: authorized local work only; no push, PR, merge, release or upstream publication without a later explicit decision.

## Specs

- **S1**: "Conduct an evidence-based architecture audit and implement a unified human/agent visualization, context-retrieval and workflow-observability system for my Pi ecosystem."
- **S2**: "Use separate Pi sessions, nested Herdr panes and isolated Git worktrees. Discover actual local repository paths and installed versions before executing."
- **S3**: "Use my Data Search stack and official online documentation."
- **S4**: "Distinguish three graph types" and evaluate independently "A. EXECUTION GRAPH", "B. KNOWLEDGE GRAPH", and "C. PRESENTATION GRAPH".
- **S5**: "Never treat a generated diagram as authoritative runtime state."
- **S6**: "Investigate a structured, versioned execution graph" with "Stable run, task, session and parent IDs", "Nodes for Master, Chief, Workflow, Subworkflow and Worker", "Explicit dependency and ownership edges", "Worktree and repository associations", "Timestamps, lifecycle events and statuses", "Cancellation, retry, failure and recovery semantics", "Links to commits, tests, logs and artifacts", and "Machine-readable JSON exports".
- **S7**: "Pi Herdr Orchestration owns supervisory policy." 
- **S8**: "Pi Extensible Workflows owns deterministic workflow execution." 
- **S9**: "Pi Ext Roles owns role resolution." 
- **S10**: "Delegation backends own their supported child execution mechanisms." 
- **S11**: "Do not introduce competing schedulers or duplicate session registries."
- **S12**: "Implement the most appropriate supported solution" for a "Live or near-live execution DAG", "Expandable Master → Chief → Worker hierarchy", "Workflow dependency visualization", "Current task and blocker highlighting", "Agent/session/worktree inspection", "Timeline and execution history", "Completed-task summaries", "Exportable HTML, SVG or Markdown reports", and "Accessible desktop and mobile viewing".
- **S13**: "Separate the read-only visualization from the execution control plane." 
- **S14**: "Do not allow a diagram renderer to mutate task state implicitly." 
- **S15**: "Use bounded event streams or snapshots instead of injecting entire execution logs into model context." 
- **S16**: "Improve agent context retrieval" only where it measurably improves "Exact-first source discovery", "Bounded semantic retrieval", "Evidence provenance", "Search pagination", "Context relevance", "Deduplication", "Token efficiency", "Persistent decision retrieval", and "Reliable source freshness".
- **S17**: "Avoid indexing secrets or leaking private project information." 
- **S18**: "Respect software licenses and distinguish API integration from source-code reuse." 
- **S19**: "Do not assume that a knowledge graph or embeddings automatically improve reasoning." 
- **S20**: "Select one authoritative delegation mechanism per execution path." 
- **S21**: "Preserve useful capabilities while preventing Gentle Shell or other extensions from silently overriding my canonical orchestration, roles or model policies." 
- **S22**: "Verify conflicts through actual runtime tests before changing configuration." 
- **S23**: "Do not advertise unimplemented features." 
- **S24**: "Generate diagrams from verified architecture metadata where practical." 
- **S25**: "Use isolated worktrees, explicit dependencies and bounded concurrency." 
- **S26**: "Establish the baseline", "Prove a real missing capability", "Select integrate, adapt, extract pattern or reject", "Implement the smallest justified change", "Add automated tests", "Test real nested multi-agent execution", "Verify workflow and role compatibility", "Benchmark retrieval, latency and token use where relevant", "Review the complete diff", and "Commit validated changes locally".
- **S27**: "Do not push, open PRs or merge without authorization." 
- **S28**: "The final demonstration must show one Master delegating to Chiefs and Workers, each with correct role, worktree, parent association, lifecycle status and evidence." 
- **S29**: "The same structured execution data must power the visual report and the context summaries consumed by agents." 
- **S30**: "Do not generate a decorative graph and call the task complete." 

## Tasks

- **A** — Pi Herdr Orchestration: canonical execution graph schema, event/snapshot ingestion, report/export contract; route: isolated worktree; depends on baseline audit; commit: pending.
- **B** — Pi Extensible Workflows: audit existing run/trajectory/export events and implement only a compatibility adapter or no-op evidence; route: isolated worktree; depends on A schema decision; commit: pending.
- **C** — Pi Ext Roles: audit role metadata propagation and compatibility; implement only metadata adapter/tests if a real gap exists; route: isolated worktree; depends on A schema decision; commit: pending.
- **D** — Data Search and Engram: benchmark exact-first, bounded semantic, provenance, pagination and freshness; implement only justified adapter; route: isolated worktree; depends on A schema decision; commit: pending.
- **E** — Visualization and repository documentation: read-only HTML/JSON/Markdown rendering from canonical data plus affected documentation; route: isolated worktree; depends on A and B evidence; commit: pending.
- **F** — Independent QA and architectural review: verify baseline, nested workflow, exports, retrieval benchmark, compatibility and complete diff; route: isolated worktree; depends on A-E; commit: none unless explicitly assigned.
- **M** — Master: supervision, dependency graph, integration decision, local commits and final report.

## Log

- **L1**: "/skill:pi-herdr-orchestrator

Act as MASTER CHIEF. Conduct an evidence-based architecture audit and implement a unified human/agent visualization, context-retrieval and workflow-observability system for my Pi ecosystem.

Use separate Pi sessions, nested Herdr panes and isolated Git worktrees. Discover actual local repository paths and installed versions before executing.

1. Research and compare

Inspect source code, documentation, licenses, releases and compatibility of:

* https://github.com/lightsifter/sift-light
* https://github.com/tt-a1i/archify
* https://github.com/nicobailon/pi-subagents
* https://github.com/tintinweb/pi-subagents
* https://github.com/gotgenes/pi-packages
* https://github.com/Gentleman-Programming/gentle-ai
* https://github.com/Gentleman-Programming/engram
* https://github.com/Gentleman-Programming/gentleman-guardian-angel
* https://github.com/Gentleman-Programming/Gentleman-Skills
* Gentle Shell and its actual Pi integration
* My existing Pi Herdr Orchestration, Pi Extensible Workflows, Pi Ext Roles, Pi Model Fit and Data Search stack

Use my Data Search stack and official online documentation.

Identify existing functionality, overlaps, integration APIs, maintenance risks and reusable engineering patterns.

2. Distinguish three graph types

Evaluate independently:

A. EXECUTION GRAPH — Actual agent hierarchy, task dependencies, workflow states, retries, checkpoints, worktrees and results.

B. KNOWLEDGE GRAPH — Relationships between code, decisions, memory, documents, evidence and project requirements.

C. PRESENTATION GRAPH — Interactive diagrams for documentation, architecture explanation and end-of-task summaries.

Never treat a generated diagram as authoritative runtime state.

3. Implement one canonical execution model

Investigate a structured, versioned execution graph with:

* Stable run, task, session and parent IDs.
* Nodes for Master, Chief, Workflow, Subworkflow and Worker.
* Explicit dependency and ownership edges.
* Worktree and repository associations.
* Timestamps, lifecycle events and statuses.
* Cancellation, retry, failure and recovery semantics.
* Links to commits, tests, logs and artifacts.
* Machine-readable JSON exports.

Pi Herdr Orchestration owns supervisory policy.

Pi Extensible Workflows owns deterministic workflow execution.

Pi Ext Roles owns role resolution.

Delegation backends own their supported child execution mechanisms.

Do not introduce competing schedulers or duplicate session registries.

4. Visualize actual execution

Evaluate Archify and alternative graph-rendering approaches.

Implement the most appropriate supported solution for:

* Live or near-live execution DAG.
* Expandable Master → Chief → Worker hierarchy.
* Workflow dependency visualization.
* Current task and blocker highlighting.
* Agent/session/worktree inspection.
* Timeline and execution history.
* Completed-task summaries.
* Exportable HTML, SVG or Markdown reports.
* Accessible desktop and mobile viewing.

Separate the read-only visualization from the execution control plane.

Do not allow a diagram renderer to mutate task state implicitly.

Use bounded event streams or snapshots instead of injecting entire execution logs into model context.

5. Improve agent context retrieval

Evaluate sift-light against my existing Data Search stack, ripgrep, source-navigation tools and Engram.

Implement or adapt only capabilities that measurably improve:

* Exact-first source discovery.
* Bounded semantic retrieval.
* Evidence provenance.
* Search pagination.
* Context relevance.
* Deduplication.
* Token efficiency.
* Persistent decision retrieval.
* Reliable source freshness.

Avoid indexing secrets or leaking private project information.

Respect software licenses and distinguish API integration from source-code reuse.

Do not assume that a knowledge graph or embeddings automatically improve reasoning.

Benchmark against the current baseline.

6. Audit subagent implementations

Compare nicobailon and tintinweb implementations with my current Herdr/Herdsman/PiWorkflow integration.

Investigate:

* Native nested subagents.
* Parent-child session ownership.
* Fleet views and live status.
* Session resume and steering.
* Delegation limits.
* Worktree isolation.
* Model and role propagation.
* Tool registration collisions.
* Background execution.
* Prompt-cache effects.
* Workflow scheduling overlaps.

Select one authoritative delegation mechanism per execution path.

Extract reusable patterns through public APIs where possible.

Do not install multiple competing orchestration engines simultaneously.

7. Audit the Gentleman AI suite

Inspect Gentle AI, Gentle Shell, Engram, Guardian Angel and Gentleman Skills.

Identify which component controls:

* System prompts and personas.
* Role selection.
* Model selection.
* Delegation.
* Memory.
* Code review.
* Skills.
* Context management.

Detect duplicate handlers, conflicting prompts, redundant reviewers and competing workflow policies.

Preserve useful capabilities while preventing Gentle Shell or other extensions from silently overriding my canonical orchestration, roles or model policies.

Verify conflicts through actual runtime tests before changing configuration.

8. Improve repository presentation

For each affected repository, audit and improve:

* README structure.
* Project purpose and audience.
* Architecture diagrams.
* Installation and prerequisites.
* Dependencies and optional integrations.
* Component responsibility boundaries.
* Example workflows.
* Feature comparison.
* Screenshots or generated diagrams.
* Troubleshooting.
* Contributing documentation.
* Upstream attribution.
* Accessibility and responsive documentation.

Clearly explain what Pi Herdr Orchestration injects into Pi, what PiWorkflow executes, how Pi Ext Roles resolves roles, and which extensions are optional.

Do not advertise unimplemented features.

Generate diagrams from verified architecture metadata where practical.

9. Separate implementation agents

Launch independent agents for:

A. Orchestration and execution graph — Pi Herdr Orchestration.

B. Workflow events and graph export — Pi Extensible Workflows.

C. Role metadata and compatibility — Pi Ext Roles.

D. Search, context and memory — Data Search stack and Engram adapters.

E. Visualization and repository documentation.

F. Independent testing and architectural review.

Use isolated worktrees, explicit dependencies and bounded concurrency.

10. Validate and contribute

For every proposed integration:

1. Establish the baseline.
2. Prove a real missing capability.
3. Select integrate, adapt, extract pattern or reject.
4. Implement the smallest justified change.
5. Add automated tests.
6. Test real nested multi-agent execution.
7. Verify workflow and role compatibility.
8. Benchmark retrieval, latency and token use where relevant.
9. Review the complete diff.
10. Commit validated changes locally.

Prepare focused upstream-compatible contributions for forked repositories.

Do not push, open PRs or merge without authorization.

11. Required deliverables

Produce:

* Capability and overlap matrix.
* Integration decisions with supporting evidence.
* Canonical execution-graph schema.
* Human-readable visual graph.
* Machine-readable execution report.
* Context-retrieval benchmark.
* Gentleman AI compatibility audit.
* Improved repository documentation.
* Tests and regression results.
* Local commits and proposed upstream PRs.
* Before/after demonstration using a real nested workflow.

The final demonstration must show one Master delegating to Chiefs and Workers, each with correct role, worktree, parent association, lifecycle status and evidence.

The same structured execution data must power the visual report and the context summaries consumed by agents.

Do not generate a decorative graph and call the task complete.

Implement verified improvements, reject redundant integrations, and keep the resulting architecture simpler than the collection of tools being evaluated."

- **L2**: Existing live work from the prior modernization mission remains authoritative until reconciled. Preserve unrelated untracked files, active worktrees and pending native review prompts.
- **L3**: T3 candidate in `/root/.herdr/worktrees/pi-herdr-orchestration/unified-execution-graph` was inspected without speculative rewrites. Focused execution-graph tests passed 3/3, all script tests passed 19/19, `npm test`, `npm run check`, `npm run check:strict`, and `git diff --check` passed. Native Gentle review lineage `review-e26fe3a9a35c3196` resolved the intended-untracked selection, ran readability and reliability reviewers, reached approved closure, and was acknowledged with authority burned. Two independent verifier workflow attempts (`1c0017b4-0204-49f9-a262-cd93872244f9`, `2cbbbb65-74b1-4c5d-80d8-6c430ce2bccf`) were cancelled immediately with zero agent tokens/output, so independent-verifier evidence is unavailable and the T3 candidate remains uncommitted.
- **L4**: Applied only the four exact CLIProxyAPI verifier corrections to T3: mailbox report edges now require `entry.run` and never target `workflow:undefined`; graph/report builders accept explicit null input; `maxEvents: 0` returns no events; and mailbox state/lifecycle merge into trajectory workers with unknown state. Focused tests passed 5/5, `npm test` passed 13/13, `npm run check`, `npm run check:strict`, and `git diff --check` passed. Fresh native review lineage `review-722ecc482e656a88` approved and was acknowledged for corrected target `sha256:3d7cd8893dc60f35908fc09aa791313d23c1adec5cf95e234f9c087744b30d48`. Fresh independent verifier run `5319c66b-6233-4cf4-8db5-dcfbdfb726a1` used `cliproxyapi/gemini-3.8-flash-high:high`, ran read-only, and returned PASS. The corrected candidate is eligible for one local Conventional Commit; no push or publication is authorized.
- **L5**: Completed T4 in `feat/unified-views-context`: added pure bounded HTML/JSON/Markdown views and context summaries consuming `buildExecutionReport`, native `orch_execution_graph` format/summary controls, provenance/source-reference preservation, escaping, deterministic ordering, responsive expandable HTML, empty/error handling, focused tests, and documentation. S# coverage: S5, S12-S15, S17, S23-S24, S29-S30; S28's real nested-workflow demonstration remains outside this task's verification. Focused view+graph tests passed 10/10; `npm test` passed 13/13; `npm run check`, `npm run check:strict`, and `git diff --check` passed; all script tests passed 26/26 in the independent verification. Native Gentle review lineage `review-b9c4c84cc715ca0c` approved and was acknowledged for target `sha256:620253388dec3997828ed4cba79265071fa920a169b1331189c7f675d381539b`. Fresh independent verifier run `519f7e2b-c9e4-4299-b5b1-c9e893ff9f58` used `cliproxyapi/gemini-3.8-flash-high:high` and returned PASS. Commit `c154fd2` (`feat(orchestrator): add bounded execution views`) was created locally; no push, publication, or merge occurred. Known low-risk edges: explicit `null` options are not normalized, and an HTML bound below 15 characters returns the doctype fallback; the existing `npm test` script does not include graph/view tests, which were run explicitly.
- **L6**: Resumed the preserved T3 execution-graph candidate in `/root/.herdr/worktrees/pi-herdr-orchestration/unified-execution-graph`. The candidate was committed locally as `686679a` (`feat(orchestrator): add versioned execution graph report adapter`) with no source changes after verification. Focused execution-graph tests passed 5/5; `npm test` passed 13/13; `npm run check` and `npm run check:strict` passed with zero required failures; an additional bounded determinism/input-immutability probe passed; `git diff --check` passed. The adapter remains read-only, versioned, bounded and provenance-preserving, and does not add scheduling, role resolution, session ownership or mailbox mutation. S6, S13-S15, S20 and S23 are verified; S28 remains a separate real nested-workflow demonstration already evidenced by run `813d8263-8cb3-4f48-94e7-9091b458a491`. No push, publication or merge occurred.
- **L6**: T5 completed a real nested Herdr/Pi path in run nested-demo-t5: Master master_unified_observability (workspace w35, worktree /root/.herdr/worktrees/pi-herdr-orchestration/worktree-green-meadow-f0ab) -> Chief demo_a/T5 (workspace w3T, worktree /root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo) -> Worker t5_worker/T5-WORKER (workspace w3V, pane w3V:p1, isolated worktree /root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo/.demo-worktrees/t5-worker, branch demo/t5-worker). Worker mailbox lifecycle was WORKING seq=1 -> READY seq=2 with identity, worktree, and completion checks PASS; orch_status recorded both T5 and T5-WORKER READY. Canonical orch_execution_graph produced a read-only context with 4 nodes, 4 edges, 1 event; bounded Markdown was 1592 chars and HTML 3872 chars with details/responsive CSS/no controls. npm test, npm run check, npm run check:strict, all script tests 26/26, and git diff --check passed. Child worktree was removed after capture; no publication occurred. Full report: reports/unified-nested-workflow-demo.md.
