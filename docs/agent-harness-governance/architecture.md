# Architecture (pointer stub)

Status: canonical text promoted by IMP-01. The decided architecture lives in
`research/eahg-12-lifecycle.md` (EAHG-12 #312, branch `research/eahg-12-lifecycle`
@cddda013aa40f6ef522b348d81fa28b6c11f5835, ratified 2026-12-11 on #312).
This file remains a one-line pointer by registry design.

| Item | Value at EAHG-13 census |
| --- | --- |
| Owning ticket | EAHG-12 (#312), state OPEN (`gh issue view 312 --json title,state`, exit 0) |
| Expected branch / worktree | `research/eahg-12-lifecycle` / `$WT/pi-herdr-orchestration/eahg-12` |
| HEAD at census | `bd17d610a5d5c349451e792d73c5dacb03e5928a` (base merge commit; `git log -1` in that worktree) |
| Report file | `docs/agent-harness-governance/research/eahg-12-*.md` - **absent at census** (`ls` of the worktree research dir: no report) |
| Interim evidence (not the decision) | EAHG-01 s3 capability ownership matrix; EAHG-06 s2/s7 (roots, change-impact) |

Evidence contract:

- Identity: EAHG-12 (#312) unified lifecycle and integration architecture (pending).
- Branch + commit: `research/eahg-12-lifecycle` @ `bd17d610a5d5c349451e792d73c5dacb03e5928a` at census.
- Source path+line: EAHG-01 `docs/agent-harness-governance/research/eahg-01-ownership.md` s3 (capability matrix); EAHG-06 s7 change-impact table.
- Verification command: `git -C $WT/pi-herdr-orchestration/eahg-12 log -1 --format=%H` and `ls $WT/pi-herdr-orchestration/eahg-12/docs/agent-harness-governance/research/` (exit 0; no report file).
- Category: runtime (worktree state) + doc. Confidence: high that no EAHG-12 report existed at census.
- Limitations: BLOCKED_UNVERIFIED - the pending output will replace this stub; handler-order unknowns from EAHG-06 s9 also gate any runtime architecture claim.
- Timestamp: 2026-12-11T08:46Z. Downstream: #312 fills this file; EAHG-13 then re-seeds pointers.
