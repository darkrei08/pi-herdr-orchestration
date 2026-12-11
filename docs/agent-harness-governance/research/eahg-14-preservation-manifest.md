# EAHG evidence preservation manifest (2026-12-11)

Local recoverable backup: Git bundle `eahg-research-20261211.bundle` (1.3 MB,
`git bundle verify` exit 0, 14 research branches), kept outside the repository
in the operator host's local backup area alongside `manifest.json`. The paths
are deliberately host-local and not committed; regenerate with
`git bundle create <name> research/eahg-*` from any clone holding the branches,
and verify with `git bundle verify` + `git bundle list-heads` before relying on it.

## Branches, commits, sensitivity

| Branch | Commit | Report | Worktree | Checks | Publication state | Sensitivity | Publication destination |
|---|---|---|---|---|
| research/eahg-01-ownership | cefa8f6 | eahg-01-ownership.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-01 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE (owned repos, public sources) | this repo `docs/agent-harness-governance/research/` after sanitization pass |
| research/eahg-02-contract | 901fd85 | eahg-02-contract.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-02 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-03-scaffold | 355b2d4 | eahg-03-scaffold-audit.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-03 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE (2 regex hits reviewed: `NPM_TOKEN` absence note, `id-token: write` permission name; no secret values) | same |
| research/eahg-04-bootstrap | e82ab71 | eahg-04-bootstrap.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-04 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-05-inventory | 199b8ec | eahg-05-inventory.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-05 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | **PRIVATE — DO NOT PUBLISH AS-IS**: live host paths, process counts, config topology | sanitized derivative only (strip absolute host paths/process details); full report stays in local bundle + private destination TBD by operator |
| research/eahg-06-cascades | cee8f25 | eahg-06-cascades.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-06 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE with path review (host install paths cited) | same, after path scrub |
| research/eahg-07-skill-matrix | e806137 | eahg-07-skill-matrix.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-07 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-08-campaign | 63ea58d | eahg-08-register.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-08 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-09-benchmark | 26ac519 | eahg-09-benchmark.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-09 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same; this SHA is the EAHG-09 template re-pin source for #320-#325 |
| research/eahg-10-cireview | e958e32 | eahg-10-cireview.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-10 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-11-relay | eb335c5 | eahg-11-relay.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-11 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-12-lifecycle | cddda01 | eahg-12-lifecycle.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-12 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |
| research/eahg-13-registry | 74bccf3 | JSON registry + scripts | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-13 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE (derived from above; inventory rows inherit EAHG-05 sensitivity — review before publish) | same |
| research/eahg-14-handoff | 37d1635 + manifest commit (pending at authoring; SHA in #314 checkpoint comment) | eahg-14-handoff.md | /root/.herdr/worktrees/pi-herdr-orchestration/eahg-14 | commit exists + tree state master-verified 2026-12-11; worker lint/GGA per ticket evidence comment | LOCAL-ONLY, not pushed | PUBLIC-SAFE | same |

## Secret scan

Pattern scan (sk-, ghp_, github_pat_, AKIA, private-key headers, key=value assignments)
over all report files: clean except 2 reviewed false positives in EAHG-03 (see table).
No credentials, tokens, private transcripts, or auth metadata found in reports.

## Working-tree state

- eahg-01, eahg-02, eahg-05 worktrees: dirty only in harness-managed `.gga`
  symlink + `.gga.bak-pre-rs-20261210` untracked file. Not report content;
  left untouched, excluded from evidence claims.
- All other EAHG worktrees clean at the commits above.
- No orphaned EAHG worktrees found (14 worktrees = 14 branches).

## Publication plan (requires separate explicit authorization)

1. Sanitize: scrub absolute host paths in EAHG-05 (publish derivative or withhold),
   path-review EAHG-06/13 derivatives.
2. Promote reports + registry into `dev` via reviewed PR(s) from NEW isolated
   promotion branches (one per work unit, e.g. `docs/eahg-promote-NN`, created
   from current `origin/dev` and carrying only the reviewed/sanitized files —
   never the research branches themselves): first verify each branch's `origin/dev` baseline, rebase onto
   current `origin/dev`, then merge only after branch checks pass (GGA gate +
   repo test suite), per AGENTS.md branch rules.
3. Promotion is file-by-file into `dev` through new reviewed commits — never
   by pushing research branches wholesale and never by merging
   `research/eahg-05-inventory`. That branch's history contains the original
   private host inventory; pushing or merging it would publish that history
   even if the tip file were later scrubbed. EAHG-05 full report stays
   bundle-only (plus any operator-chosen private destination); only a
   sanitized derivative, authored fresh, may enter `dev`.
   Bundle remains the offline fallback for every branch.
4. Re-pin EAHG-09 template SHA in #320-#325 after promotion.
