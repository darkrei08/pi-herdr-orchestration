# Feature: release-v1.3.0-full-orchestration
Owner: pi-herdr-orchestration, integrating the accumulated orchestration branch into main
Acceptance: merge the authorized accumulated commits into main, pass repository release checks, publish the GitHub/npm release, and verify local installation; preserve unrelated worktree edits

## Specs
1. S1: "Pricedi cn soluzione elegante e pe oritare tuttini commit sul main tetstare e fare rilascio e dinstalalzne locale"
2. S2: Integrate the accumulated `feat/herdr-pane-nesting` history, including the persisted graph supervisor commits `efcb624` and `c2615f2`, into the main release path.
3. S3: Test the integrated candidate with the repository's release checks before delivery.
4. S4: Create the GitHub release and publish the npm package only after the candidate is merged and the release workflow gates pass.
5. S5: Install the released package locally and verify the installed version and package checks.

## Tasks
- T1 | S1-S2 | Create the full integration candidate from `origin/main` and preserve unrelated worktree edits | route: inline | commit: pending
- T2 | S3 | Run repository tests, strict checks, source checks, pack checks, and release review | route: inline | commit: pending
- T3 | S4 | Merge the approved candidate, create the matching tag, and verify GitHub/npm publication | route: inline | commit: pending
- T4 | S5 | Install the released package locally and verify the installed package | route: inline | commit: pending

## Log
- L1: Pricedi cn soluzione elegante e pe oritare tuttini commit sul main tetstare e fare rilascio e dinstalalzne locale
- L2: The graph-only release attempt was rejected by dependency evidence: `efcb624` references accumulated-branch test files absent from `origin/main`. The authorized resolution is to integrate the full accumulated branch rather than force an incomplete cherry-pick.
- L3: Existing unrelated edit `graphify-out/` in the original worktree `.gitignore` is preserved and excluded from release metadata.
