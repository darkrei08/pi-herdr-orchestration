# Event cascades (pointer stub)

Status: **PROPOSAL-PENDING-OPERATOR** (seeded from EAHG-06; handler order BLOCKED_UNVERIFIED there).

| Content | Canonical source |
| --- | --- |
| Registered handlers per event (`session_start`, `before_agent_start`, `tool_call`, compaction, ...) | EAHG-06 s3 (line 94) |
| Cascades C1-C11 (trigger -> handler -> state -> downstream -> side effect -> termination) | EAHG-06 s4 (line 116), C1 at line 118 |
| Defects F1-F13 (alias path-dependence, registerTool patch, duplicate Engram surfaces, guard order) | EAHG-06 s6 |
| Machine-readable edges | `extension-dependencies.json` in this directory (converted from EAHG-06 s8 TSV, line 255) |
| Unknowns (handler execution order, live alias winner, role inheritance) | EAHG-06 s9 (line 318) - BLOCKED_UNVERIFIED |

Evidence contract:

- Identity: EAHG-06 (#306) extension dependency and event-cascade graph.
- Branch + commit: `research/eahg-06-cascades` @ `cee8f252ef0939472c4d2da3e8f6b711d04a75b1`.
- Source path+line: `docs/agent-harness-governance/research/eahg-06-cascades.md:94` (s3), `:116` (s4), `:255` (s8 TSV start), `:318` (s9).
- Verification command: `node docs/agent-harness-governance/research/build-registry.mjs --worktrees-root /root/.herdr/worktrees/pi-herdr-orchestration --force` -> `edges=61 claimed=63` (exit 0); count discrepancy recorded in `extension-dependencies.json`.
- Category: doc pointer to source/runtime report. Confidence: high for membership; low for handler order (EAHG-06 s1.3/s9).
- Limitations: the converted JSON holds 61 edges, not the claimed 63 (see registry discrepancy field); no runtime trace exists.
- Timestamp: 2026-12-11T08:46Z census (EAHG-06 census 2026-12-11T07:32Z). Downstream: EAHG-12 lifecycle decision; EAHG-13 registry updates.
