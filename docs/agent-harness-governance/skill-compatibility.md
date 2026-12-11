# Skill compatibility (pointer stub)

Status: **PROPOSAL-PENDING-OPERATOR**. This file is an index, not a second copy of the matrix.
Canonical text lives in the EAHG-07 report until a promotion decision says otherwise.

| Area | Canonical source | Status |
| --- | --- | --- |
| Compatibility matrix (Matt suite, Gentle AI, Engineering Excellence, custom Pi skills, cross-cutting rows) | EAHG-07 s2 (line 36) | PROPOSAL-PENDING-OPERATOR |
| Three competing selectors; pi-skill-fit extension inactive | EAHG-07 s2.5, F01/F05; EAHG-06 C9 | PROPOSAL-PENDING-OPERATOR |
| pi-skill-fit active-role visibility verdict (REFUTED) | EAHG-07 s3 (line 104) | PROPOSAL-PENDING-OPERATOR |
| Repository Governance skill verdict (ruled unnecessary) | EAHG-07 s4 (line 117) | PROPOSAL-PENDING-OPERATOR |
| Exact operator choices D01-D14 (duplicates, triage owner, alias source, role inheritance, writer gating) | EAHG-07 s5 (line 131) | PROPOSAL-PENDING-OPERATOR |
| Contested `*-model` aliases (path-dependent winner) | EAHG-06 s5 / F1; EAHG-07 F03 | PROPOSAL-PENDING-OPERATOR |

Evidence contract:

- Identity: EAHG-07 (#307) skill compatibility and workflow applicability matrix.
- Branch + commit: `research/eahg-07-skill-matrix` @ `e806137065df97361052d38ad483712f79a513a3`.
- Source path: `docs/agent-harness-governance/research/eahg-07-skill-matrix.md` (s2 line 36, s5 line 131).
- Verification command: `git -C /root/.herdr/worktrees/pi-herdr-orchestration/eahg-07 log -1 --format=%H` (exit 0 at census).
- Category: doc (pointer to a source/runtime report). Confidence: high that the pointer is correct; the proposals themselves are unapproved.
- Limitations: no matrix row is restated here; BLOCKED_UNVERIFIED items inside EAHG-07 (duplicate-copy precedence, role inheritance, per-skill tool needs) stay BLOCKED there.
- Timestamp: 2026-12-11T08:46Z (EAHG-13 census). Downstream: operator decision on D01-D14; then EAHG-10/EAHG-12/EAHG-13 updates.
