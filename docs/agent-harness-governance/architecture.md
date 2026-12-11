# Architecture (pointer stub - PENDING #312)

Status: **BLOCKED_UNVERIFIED / PENDING**. This file is intentionally a stub.

The canonical architecture text is to be filled by **#312 (EAHG-12: Decide the unified
lifecycle and integration architecture)**. Until that ticket's report exists and is cited
here by branch + commit, no architecture claim in this registry should be treated as decided.

| Item | Value at EAHG-13 census |
| --- | --- |
| Owning ticket | EAHG-12 (#312), state OPEN (`gh issue view 312 --json title,state`, exit 0) |
| Expected branch / worktree | `research/eahg-12-lifecycle` / `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-12` |
| HEAD at census | `bd17d610a5d5c349451e792d73c5dacb03e5928a` (base merge commit; `git log -1` in that worktree) |
| Report file | `docs/agent-harness-governance/research/eahg-12-*.md` - **absent at census** (`ls` of the worktree research dir: no report) |
| Interim evidence (not the decision) | EAHG-01 s3 capability ownership matrix; EAHG-06 s2/s7 (roots, change-impact) |

Evidence contract:

- Identity: EAHG-12 (#312) unified lifecycle and integration architecture (pending).
- Branch + commit: `research/eahg-12-lifecycle` @ `bd17d610a5d5c349451e792d73c5dacb03e5928a` at census.
- Source path+line: EAHG-01 `docs/agent-harness-governance/research/eahg-01-ownership.md` s3 (capability matrix); EAHG-06 s7 change-impact table.
- Verification command: `git -C /root/.herdr/worktrees/pi-herdr-orchestration/eahg-12 log -1 --format=%H` and `ls /root/.herdr/worktrees/pi-herdr-orchestration/eahg-12/docs/agent-harness-governance/research/` (exit 0; no report file).
- Category: runtime (worktree state) + doc. Confidence: high that no EAHG-12 report existed at census.
- Limitations: BLOCKED_UNVERIFIED - the pending output will replace this stub; handler-order unknowns from EAHG-06 s9 also gate any runtime architecture claim.
- Timestamp: 2026-12-11T08:46Z. Downstream: #312 fills this file; EAHG-13 then re-seeds pointers.
