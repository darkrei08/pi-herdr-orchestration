# EAHG evidence promotion provenance (IMP-01)

Promoted 2026-12-11 from local research branches by file content only
(no research-branch history merged or pushed). Source branches and commits
are indexed in `research/index.md` (EAHG-13) and
`research/eahg-14-preservation-manifest.md`. A verified local Git bundle of
all 20 source branches remains the offline fallback (operator host-local;
regenerate with `git bundle create <name> research/eahg-* research/eval-*`).

## Exclusions and sanitization

- `research/eahg-05-inventory.md` (original) is NOT promoted: live-host
  inventory, classified PRIVATE. Only `eahg-05-inventory.SANITIZED.md`
  (absolute host paths generalized, process identifiers redacted) is included.
  The `research/eahg-05-inventory` branch must never be pushed or merged.
- All promoted files had absolute host path prefixes generalized
  (`/root/...` -> `~/...` / `$WT/...`) during promotion; claims, SHAs, and
  evidence references are unchanged.
- Secret scan at preservation time: clean (2 reviewed false positives).

## Registry reconciliation

`extension-dependencies.json` holds 61 edges; the EAHG-06 source report
claims 63. The delta of 2 is recorded in the EAHG-13 index discrepancies
and was not invented away. `installed-components.json` rows whose owner
could not be resolved carry explicit null/BLOCKED_UNVERIFIED markers.

## Ratification state at promotion

EAHG-07 D01-D14, EAHG-10 D01-D07 (D01 ratified 2026-12-11, rest ratified
with the consolidated table), and EAHG-12 N01-N04 are ratified operator
decisions; enactment runs through IMP-02..IMP-11 (#328-#337) with per-unit
authorization. This promotion changes documentation only: no workflows,
branch protection, live configuration, or installed components.
