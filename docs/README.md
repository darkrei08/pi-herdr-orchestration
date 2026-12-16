# Documentation catalog

ICM catalog (2026-12-13): contracts and runbooks stay at the root; dated
evidence and compatibility records live on their own shelves. One line per
document; follow the link for status and detail.

## Contracts and runbooks (root)

- [context-window-policy.md](context-window-policy.md) — Context window policy.
- [MIGRATION-HANDOFF.md](MIGRATION-HANDOFF.md) — Emergency consolidation and server-migration handoff (recovery refs, verification, portability).
- [RECOVERY-MANIFEST.json](RECOVERY-MANIFEST.json) — Machine-readable inventory of every preserved ref, worktree, stash and backup.
- [development-flow.md](development-flow.md) — Development flow.
- [durable-recovery.md](durable-recovery.md) — Durable recovery matrix (ORCH-09, #292).
- [governance-cli.md](governance-cli.md) — pi-harness-governance CLI — Pi Harness Governance (EAHG).
- [governance-events.md](governance-events.md) — Governance events (SSG initial catalog).
- [pr-agent-gate.md](pr-agent-gate.md) — PR-Agent gate (#328).
- [pr-follow-workflow.md](pr-follow-workflow.md) — PR-following workflow.
- [releasing.md](releasing.md) — Release and npm Trusted Publishing.
- [rust-core.md](rust-core.md) — Rust graph planning core.
- [skill-source-reliability.md](skill-source-reliability.md) — Skill-source reliability.
- [startup-and-gga.md](startup-and-gga.md) — Agent startup and GGA source patterns.
- [worktree-factory.md](worktree-factory.md) — Worktree factory rules.

## Decisions and design records (root)

- [orch-11b-ownership.md](orch-11b-ownership.md) — ORCH-11b final: upstream/local ownership confirmation (#298).
- [pi-herdsman-boundary.md](pi-herdsman-boundary.md) — Pi Herdsman boundary.
- [issue-254-loop-and-lessons-design.md](issue-254-loop-and-lessons-design.md) — Issue #254 design (`status: historical-design`).
- [release-1.7.6-publication.md](release-1.7.6-publication.md) — Release 1.7.6 publication record.

## Evidence shelf

Dated measurements and run records: [evidence/](evidence/).

- [compatibility-simulation-20261122.md](evidence/compatibility-simulation-20261122.md) — Compatibility simulation (2026-11-22).
- [hook-order-measurement.md](evidence/hook-order-measurement.md) — Hook-order runtime measurement (IMP-07 / #333).
- [local-factory-run.md](evidence/local-factory-run.md) — Local factory run.
- [orch-10b-remeasure.md](evidence/orch-10b-remeasure.md) — ORCH-10b re-measurement (#297).
- [orch-12-e2e-lifecycle.md](evidence/orch-12-e2e-lifecycle.md) — ORCH-12 E2E acceptance suite (#295).
- [orch-12-runtime-evidence.md](evidence/orch-12-runtime-evidence.md) — ORCH-12 runtime evidence (#361).
- [release-cycle-evidence-20261129.md](evidence/release-cycle-evidence-20261129.md) — Release cycle evidence 2026-11-29.
- [release-cycle-evidence-20261203.md](evidence/release-cycle-evidence-20261203.md) — Release cycle evidence (2026-12-03, 1.8.7).

## Compatibility shelf

Pi version compatibility records: [compatibility/](compatibility/).

- [pi-1.8.0-compatibility-plan-20261204.md](compatibility/pi-1.8.0-compatibility-plan-20261204.md) — Pi Agent 1.8.0 compatibility plan.
- [pi-1.8.0-compatibility.md](compatibility/pi-1.8.0-compatibility.md) — Pi Agent 1.8.0 compatibility matrix.
- [pi-350-runtime-resolution.md](compatibility/pi-350-runtime-resolution.md) — #350 Pi runtime resolution: local fix and upstream owner.
- [pi-compatibility-audit-338.md](compatibility/pi-compatibility-audit-338.md) — Pi compatibility audit for issue #338 (host 1.8.0 vs latest 1.9.1).
- [pi-runtime-1.7.0-compatibility.md](compatibility/pi-runtime-1.7.0-compatibility.md) — Pi runtime compatibility (1.7.0 installed, 1.8.0 probed).

## Architecture decisions

- [architecture/INDEX.md](architecture/INDEX.md) — ADR catalog (adr-001..003, execution-contract schema, ownership split).

## EAHG harness governance

- [agent-harness-governance/CONTEXT.md](agent-harness-governance/CONTEXT.md) — Entry point: contracts, JSON inventories, and the research shelf (EAHG-01..14).

## Artifacts

- [archify/](archify/) — Generated architecture diagrams (SVG).
- [patches/](patches/README.md) — Factory patch artifacts; see `patches/README.md`.
