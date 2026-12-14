# Integration decisions (pointer stub)

Status: **PROPOSAL-PENDING-OPERATOR**. Decisions are recorded where they were made;
this file only indexes them. Nothing here is enacted by EAHG-13.

| Decision set | Canonical source | Status |
| --- | --- | --- |
| Capability ownership + downstream inheritances (EAHG-02/03/04/05/07/11/12) | EAHG-01 s8 (line 233) | Recorded in EAHG-01; open items handed downstream there |
| `pi-config-supreme` superseded by `pi-dotenv` (+ `setup-ai` installer split) | EAHG-01 s4 | Verdict recorded (high confidence); no EAHG-13 action |
| EAHG-07 operator choices D01-D14 (duplicates, selectors, alias source, governance skill) | EAHG-07 s5 (line 131) | PROPOSAL-PENDING-OPERATOR |
| Relay virtual-model ADR-001 (no new router component; PoC-gated) | EAHG-11 s5 ADR (line 123), verdict line 7 | PROPOSED, not accepted (EAHG-11 line 13) |
| Unified lifecycle + integration architecture | EAHG-12 (#312) | PENDING - see `architecture.md` |
| Registry itself (files, no new DB/graph service) | EAHG-13 (#313) question/evidence; limits in `research/index.md` | PROPOSAL-PENDING-OPERATOR |

Evidence contract:

- Identity: integration decisions across EAHG-01/07/11/12/13.
- Branch + commit: EAHG-01 `research/eahg-01-ownership` @ `cefa8f6aafd1af6563d075969f093d37c32a503c`; EAHG-07 @ `e806137065df97361052d38ad483712f79a513a3`; EAHG-11 `research/eahg-11-relay` @ `eb335c5a462c594fe2753e88a150ad4424853e39`; EAHG-12 pending @ `bd17d610a5d5c349451e792d73c5dacb03e5928a`.
- Source path+line: EAHG-01 `eahg-01-ownership.md:233`; EAHG-07 `eahg-07-skill-matrix.md:131`; EAHG-11 `eahg-11-relay.md:123`.
- Verification command: `git -C <worktree> log -1 --format=%H` per worktree (exit 0 at census).
- Category: doc. Confidence: high for pointer correctness; decision states are as labelled (recorded / proposed / pending).
- Limitations: EAHG-12 row BLOCKED_UNVERIFIED until #312 lands; Engram pointer sync is outside this seed (see index.md).
- Timestamp: 2026-12-11T08:46Z. Downstream: operator decisions; #312.
