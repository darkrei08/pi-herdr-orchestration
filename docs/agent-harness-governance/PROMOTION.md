# EAHG evidence promotion provenance (IMP-01)

Promoted 2026-12-11 from local research branches by file content only
(no research-branch history merged or pushed). Source branches and commits
are indexed in `research/index.md` (EAHG-13) and
`research/eahg-14-preservation-manifest.md`. A verified local Git bundle remains the offline fallback (operator host-local):
20 refs at promotion time (14 `research/eahg-*` + 6 `research/eval-*`),
regenerated after promotion to also include this promotion branch.
`research/eahg-14-preservation-manifest.md` records the earlier 14-ref
snapshot; this file supersedes its count. Regenerate with
`git bundle create <name> research/eahg-* research/eval-* docs/eahg-promote-evidence`
and verify with `git bundle verify`.

## Exclusions and sanitization

- `research/eahg-05-inventory.md` (original) is NOT promoted: live-host
  inventory, classified PRIVATE. Only `eahg-05-inventory.SANITIZED.md`
  (absolute host paths generalized, process identifiers redacted) is included.
  The `research/eahg-05-inventory` branch must never be pushed or merged.
- All promoted files had absolute host path prefixes generalized
  (`/root/...` -> `~/...` / `$WT/...`) during promotion; claims, SHAs, and
  evidence references are unchanged.
- Secret scan at preservation time: clean (2 reviewed false positives).

Registry generator scripts (`research/build-registry.mjs`,
`research/check-references.mjs`) are provenance tools: they read sibling
research worktrees and are not runnable from this promoted tree alone for
EAHG-05 rows (original stays private). Post-promotion, EAHG-05 evidence
references in the JSON resolve to `eahg-05-inventory.SANITIZED.md` with
line numbers shifted by the 2-line banner.

## Registry reconciliation

`extension-dependencies.json` holds 61 edges; the EAHG-06 source report
claims 63. The delta of 2 is recorded in the EAHG-13 index discrepancies
and was not invented away. `installed-components.json` rows whose owner
could not be resolved carry explicit null/BLOCKED_UNVERIFIED markers.

## Ratification state at promotion

The decision table (`research/eahg-14-decision-table.md`, authored before
ratification) records only EAHG-10 D01 as ratified. Superseding that state:
on 2026-12-11 the operator ratified the tabled recommendations for
EAHG-07 D01-D14 (#307), EAHG-10 D02-D07 (#310, D01 already ratified), and
EAHG-12 N01-N04 (#312); #307/#310/#312 are closed with those ratification
comments. Enactment runs through IMP-02..IMP-11 (#328-#337) with per-unit
authorization. This promotion changes documentation only: no workflows,
branch protection, live configuration, or installed components.
