# Workflow stage matrix (pointer stub)

Status: **PROPOSAL-PENDING-OPERATOR / PENDING #312**. No standalone stage-matrix report
exists yet; stage assignments below point at their sources and are not decided here.

| Stage (candidate) | Source pointer | Status |
| --- | --- | --- |
| Plan (wayfinder, to-spec, to-tickets, triage) | EAHG-07 s2.1 stage-candidate rows; master-only construction noted there | PROPOSAL-PENDING-OPERATOR (D05) |
| Design (improve-codebase-architecture, teach, prototype, design skills) | EAHG-07 s2.1/s2.2 stage-candidate rows | PROPOSAL-PENDING-OPERATOR |
| Implement (tdd, implement-spec) | EAHG-07 s2.1 complementary-pair row | PROPOSAL-PENDING-OPERATOR (D03) |
| Verify (diagnosing-bugs, container-test-matrix) | EAHG-07 s2.1/s2.4 stage-candidate rows | PROPOSAL-PENDING-OPERATOR |
| Review (code-review, GGA gate) | EAHG-07 s2.1 code-review row; EAHG-06 C11 | PROPOSAL-PENDING-OPERATOR |
| Deliver (branch-pr, chained-pr, work-unit-commits) | EAHG-07 s2.2 stage-candidate rows | PROPOSAL-PENDING-OPERATOR (D01) |
| Close (handoff, retro, learning-opportunities) | EAHG-07 s2.1/s2.4 stage-candidate rows | PROPOSAL-PENDING-OPERATOR |
| Unified lifecycle / stage transitions (decided) | EAHG-12 (#312) - **pending, see `architecture.md`** | BLOCKED_UNVERIFIED |

Evidence contract:

- Identity: workflow-stage assignments proposed in EAHG-07 (#307) s2; lifecycle decision owned by EAHG-12 (#312).
- Branch + commit: EAHG-07 `research/eahg-07-skill-matrix` @ `e806137065df97361052d38ad483712f79a513a3`; EAHG-12 pending at `bd17d610a5d5c349451e792d73c5dacb03e5928a`.
- Source path+line: `docs/agent-harness-governance/research/eahg-07-skill-matrix.md:36` (s2 matrix start).
- Verification command: `git -C /root/.herdr/worktrees/pi-herdr-orchestration/eahg-07 log -1 --format=%H` (exit 0).
- Category: doc. Confidence: medium (EAHG-07 rates invoked/stage tags medium where based on role files); stage order itself is unapproved.
- Limitations: BLOCKED_UNVERIFIED for the decided lifecycle (EAHG-12) and for role-inheritance semantics (EAHG-07 F04/D12).
- Timestamp: 2026-12-11T08:46Z. Downstream: #312 decision; operator choices D01-D14.
