# EAHG implementation ownership and conflict matrix (2026-12-11)

Backlog tickets IMP-01..11 = pi-herdr-orchestration #327-#337. Creation is
tracking only; every enactment needs per-unit explicit authorization.

| Unit | Ticket | Owner repo | Affects | Blocked by (native) | Conflicts / shared surface |
|---|---|---|---|---|---|
| IMP-01 evidence promotion + registry | #327 | pi-herdr-orchestration | docs on dev; #320-#325 re-pin | — | EAHG-05 branch must never be pushed/merged (private history); promotion branches are new from origin/dev |
| IMP-02 PR-Agent required gate (Herdr pilot) | #328 | pi-herdr-orchestration | branch protection (gated), pr-agent workflow | IMP-01 | Shares review surface with IMP-09 (dedup proof first); D03 hardening inside scope if ratified |
| IMP-03 PE release hardening F-1..F-4 | #329 | pi-product-engineering | PE publish workflow, protection | — | PE remote scaffold was created outside EAHG (commits f15c815 lineage): confirm no concurrent actor before editing; never tag before F-1 |
| IMP-04 shared release contract fixes | #330 | pi-herdr-orchestration + pi-model-fit (separate units) | publish workflows both repos | — | Same defect classes as IMP-03 F-1: fix pattern once per repo, no shared workflow copy assumed |
| IMP-05 bootstrap B3 | #331 | pi-herdr-orchestration | init-repository.mjs; step owners unchanged | — | Engram identity resolution touches every worktree; aimem behaviour change is upstream-owned input, not edited here |
| IMP-06 defect remediation F1-F13 | #332 | per-defect (pi-ext-roles, upstream workflows, engram/gentle-pi, local ext) | settings, hooks, tool registration | — | F1 (alias single-source) is the same fix as EAHG-07 D11 in IMP-08: implement once, in pi-ext-roles |
| IMP-07 runtime handler ordering | #333 | pi-herdr-orchestration (measurement only) | none live; fixtures only | — | Feeds IMP-06 F6 and EAHG-07 D10 staging; do not edit production handlers from measurements alone |
| IMP-08 skill consolidation/role-scope | #334 | pi-dotenv (linker), pi-ext-roles (allowlists), pi-skill-fit (CLI) | skill roots, role files | ratified EAHG-07 rows | D01 canonical-copy choice interacts with pi-dotenv linker ownership; D11 overlaps IMP-06 F1 (single fix) |
| IMP-09 review dedup + receipts | #335 | pi-herdr-orchestration procedure + GGA/gentle-pi owners | review routing, receipt store | — | Must not remove a stage before prompt/scope equivalence proven; interacts with IMP-02 required-gate design (same SHA-keying) |
| IMP-10 global AGENTS.md references | #336 | pi-dotenv | managed AGENTS.md | IMP-04, IMP-08 | References only accepted contracts; editing before IMP-04/08 land would freeze wrong text |
| IMP-11 conformance scenario | #337 | pi-herdr-orchestration | disposable fixture repos | IMP-01, IMP-02, IMP-04, IMP-05 | Must simulate PR-Agent/release without real publication; depends on gate semantics from IMP-02 |

## Cross-cutting conflicts

- **Alias single-source (IMP-06 F1 = IMP-08 D11)**: one fix in pi-ext-roles
  settings; workflows static copies deleted there. Do not implement twice.
- **Review dedup vs required gate (IMP-09 vs IMP-02)**: IMP-02 makes PR-Agent
  required (ratified D01); IMP-09 may later remove a redundant stage. Sequence:
  dedup proof (IMP-09 measurement) can run parallel, removal only after proof;
  gate semantics (SHA-bound receipts) shared design.
- **PE external authorship (IMP-03)**: scaffold landed from outside EAHG;
  assign an editor before any PE workflow edit to avoid concurrent-writer races.
- **Evidence promotion (IMP-01) gates re-pin** for #320-#325 evaluations:
  template SHA 26ac519 is local-only until promoted or otherwise pinned.
- **No paid usage**: IMP-02/IMP-09 model spend stays inside existing
  subscriptions/quotas with circuit breakers; no credits purchased.
