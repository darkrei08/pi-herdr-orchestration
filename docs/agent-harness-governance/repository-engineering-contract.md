# Repository engineering contract (pointer stub)

Status: **PROPOSAL-PENDING-OPERATOR**. Canonical text lives in the EAHG-02 report until
promotion; this file does not restate C-01..C-44.

| Range | Canonical source |
| --- | --- |
| C-01 .. C-44 (repository engineering contract clauses) | EAHG-02 report, clauses at lines 140 (C-01) .. 228 (C-44) |
| Scaffold audit against C-01..C-44 | EAHG-03 report (`research/eahg-03-scaffold`) |
| Bootstrap procedure derived from the contract | EAHG-04 report (`research/eahg-04-bootstrap`) |

Evidence contract:

- Identity: EAHG-02 (#302) canonical repository engineering contract (evidence extraction).
- Branch + commit: `research/eahg-02-contract` @ `901fd85be28b19a85418b2c9408b3a46a4c7bfc0`.
- Source path+line: `docs/agent-harness-governance/research/eahg-02-contract.md:140` (C-01), `:228` (C-44).
- Verification command: python3 regex scan for `\bC-(\d\d)\b` over that file -> 44 distinct ids `01`..`44` (exit 0 at census, see `research/index.md`).
- Category: doc. Confidence: high for clause count and endpoints; clause semantics are as written in EAHG-02.
- Limitations: no clause text is copied here; promotion (copying canonical text into this repo's docs tree proper) needs an operator decision.
- Timestamp: 2026-12-11T08:46Z. Downstream: EAHG-03/EAHG-04 consumers; any future promotion unit.
