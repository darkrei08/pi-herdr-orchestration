# EAHG-02: Canonical Repository Engineering Contract (evidence extraction)

- Ticket: [EAHG-02 #302](https://github.com/darkrei08/pi-herdr-orchestration/issues/302), parent map #300.
- Worker: Worker B (independent of EAHG-01 #301).
- Evidence collected: 2026-12-10T18:11Z (all `gh api` reads at that time).
- Status of the contract below: **PROVISIONAL**. Final ownership and placement of the contract file is owned by EAHG-01 (#301) and is not decided here.
- Read-only: no sibling workflow, tag, release or npm state was changed.

## 1. Revisions and identity

| Identity | Revision used | How verified |
| --- | --- | --- |
| `darkrei08/pi-herdr-orchestration` worktree `eahg-02` | branch `research/eahg-02-contract`, base `origin/dev` = `9c30b5f42c42b00caae5a83c26e6c422525044f8` | `git rev-parse HEAD` in worktree |
| `darkrei08/pi-herdr-orchestration` release branch | `origin/main` = `609d36cdc7acac16418814d7accbc7c86c12ab69`, package `1.11.0` | `git rev-parse origin/main`, `package.json` |
| `darkrei08/pi-herdr-orchestration` tag `v1.11.0` | annotated tag object `98c6ac5`, commits to `609d36c` | `git ls-remote --tags`, `git rev-parse v1.11.0^{commit}` |
| `darkrei08/pi-model-fit` clone `/root/git/personale/pi.dev/pi-model-fit` | local HEAD `5780649f` (stale, on `main`); all file claims read from `origin/main` = `a59e0b06871b4ee3ae83b300e2fb13110759d303`, package `0.4.17` | `git rev-parse origin/main`, `git show origin/main:<path>` |
| `darkrei08/pi-model-fit` integration branch | `origin/dev` = `a4c5f0bf43a34f4a90fd597a8ecaa057eb0dbc3e` | `git rev-parse origin/dev` |
| `darkrei08/pi-model-fit` tag `v0.4.17` | commits to `a59e0b0` | `git ls-remote --tags`, `git rev-parse v0.4.17^{commit}` |

The pi-model-fit local clone was **not** fetched or rebased (read-only). Where the clone `HEAD` and `origin/main` differ, only `origin/main` content is cited.

## 2. Current-state comparison (actual effective process)

Every row is verified from source at the revision above or from `gh`/npm runtime state. Evidence ids are in §7.

| Dimension | pi-herdr-orchestration (effective) | pi-model-fit (effective) | Evidence |
| --- | --- | --- | --- |
| Integration branch | `dev`; PR base `dev` (25 of 30 recent merged PRs), release merges to `main` (5) | `dev` exists and is used (15 of 27 recent merged PRs, incl. `#121 from dev`), but `CONTRIBUTING.md` says branch from **`main`** | E-01, E-02, E-03 |
| Branch protection | `main` **and** `dev`: required checks `test (ubuntu-latest)`, `test (macos-latest)`, `test (windows-latest)`; `main` `strict=true`; no required reviews; admins bypass (`enforce_admins=false`) | **none**: `GET /branches/main/protection` and `/branches/dev/protection` both `404 Branch not protected`; `GET /rulesets` empty | E-04, E-05 |
| Required checks that exist | `Validate` workflow (3-OS matrix) is the only check-producing workflow | **no validation workflow at all**; only `publish.yml` and `pages.yml` are registered | E-06, E-07 |
| Local gate (documented) | `npm test && npm run lint && npm run check`, `git diff --check`; the same list is machine-readable in `.github/pr-contract.json` `gate.commands` | `npm test`, `git diff --check` only | E-08, E-09 |
| Packaging gate | none: `npm test` and `scripts/check.mjs` run, no `npm pack`, no install of the packed tarball | `package-check.mjs` validates `files` **statically** (membership/exclusions); no `npm pack`; `scripts/tarball-smoke.test.mjs` exists **only on `dev`**, so the released tree `0.4.17` has no tarball smoke | E-10, E-11, E-12, E-13 |
| Issue templates | `.github/ISSUE_TEMPLATE/{bug.md,scope.md}` | none (`.github` has only `pull_request_template.md`, `pages/`, `workflows/`) | E-14, E-15 |
| PR policy machine-readable | `.github/pr-contract.json` (base `dev`, branch pattern, gate, evidence, labels, review config, CODEOWNERS) | none; prose only | E-08 |
| Review automation | PR-Agent on a self-hosted runner (`[self-hosted, pr-agent]`) via `workflow_run` after `Validate`; GGA pre-commit config `.gga` | GGA config `.gga` present; **no CI reviewer** workflow | E-16, E-17 |
| Commit convention | Conventional Commits in practice (`ci(validate):`, `chore(release):`, `docs(research):`) plus merge commits; not enforced by a hook in the repo | same in practice (`feat(state):`, `test(package):`) | E-18, E-19 |
| Changelog | `CHANGELOG.md`, Keep-a-Changelog, `## [x.y.z]` sections; publish workflow extracts the section by version | `RELEASE_NOTES.md` with `# vX.Y.Z` headings; **no `CHANGELOG.md`**, so the Herdr extraction pattern does not apply | E-20, E-21 |
| Version/tag consistency check | enforced in the workflow (`TAG == v$VERSION`, strict `vX.Y.Z` regex) | **not enforced**: `publish.yml` has no tag/version assertion; `package-check.mjs` only checks semver shape | E-22, E-23 |
| Publish trigger | tag `v*` **and** `workflow_dispatch` with a free-text `tag` input | tag `v*` only | E-22, E-24 |
| Checkout used for publish | default ref of the run; no `ref:` for the dispatch path | tag ref (only trigger) | E-22 |
| GitHub Release vs npm ordering | Release created/updated **before** `npm publish` | Release created **after** `npm publish` (`if` publish succeeded or was skipped) | E-22, E-25 |
| Release notes source | `CHANGELOG.md` section, fallback `git log -10` | GitHub `--generate-notes` | E-22, E-25 |
| Provenance | `npm publish --access public --provenance` | `npm publish --access public` (**no** `--provenance`) | E-22, E-25 |
| Trusted-publishing environment | **no** `environment:` key (root `AGENTS.md` scaffold expects `npm-publish`) | `environment: name: npm-publish` | E-22, E-25, E-26 |
| Registry-availability handling | `npm view pkg@ver` failure is read as "not published" | same pattern | E-22, E-25 |
| Post-publish verification | `curl` the tarball URL, 12 × 30 s retries, fail the run if it never materialises | none | E-22 |
| Idempotency | workflow re-runs skip an already-published version and re-edit the release; a **failed** run leaves the release and the missing version in place and is never retried (v1.8.3) | a failed `Verify package` step stops before publish **and** before release, so no half-published state exists (v0.4.12) | E-27, E-28, E-29 |
| Published artifacts (npm) | 33 versions, `1.8.3` **absent**; `1.8.6` present | 13 versions, `0.4.2`, `0.4.3`, `0.4.4`, `0.4.10`, `0.4.12` absent | E-30, E-31 |
| Artifact ↔ source match | `gitHead` equals the peeled tag commit for `1.8.5`, `1.8.6`, `1.10.0`, `1.11.0`; tarball files byte-identical to the `v1.11.0` tree for README, CHANGELOG, docs, skills, scripts, extensions | `gitHead` equals `a59e0b0` for `0.4.17`; tarball byte-identical to `v0.4.17` for SKILL, README, extension, scripts | E-32, E-33 |
| Trusted publishing / OIDC proof | attestation URL present for every sampled version (provenance published) | attestation URL present for sampled versions | E-32, E-33 |
| Local init/bootstrap | `scripts/bootstrap.mjs`, `scripts/first-session-bootstrap.mjs`, `scripts/init-repo.mjs`, `scripts/init-repositories.mjs` | none of these; `.ai/` memory kit + `aimem sync` | E-34, E-35 |
| `dev..main` release-branch containment | `git log origin/dev..origin/main` = **0 commits**, and `git diff --stat origin/dev origin/main` shows only the post-release Rust-CI step (3 lines) | `git log origin/dev..origin/main` = **3 merge commits** (`#110`, `#117`, `#121`) that carry no content absent from `dev`; content diff is `dev`-ahead (unreleased work) | E-36, E-37 |

## 3. Verified practices (runtime-proven, adopt as contract)

1. **Tag-driven publish on push is correct and exact.** For `v1.11.0` the workflow checked out the tag commit, published `1.11.0`, and the published tarball is byte-identical to the `v1.11.0` tree; npm `gitHead` equals the peeled tag commit. Same shape for pi-model-fit `0.4.17`. E-32, E-33.
2. **Annotated SemVer tags resolve to the release merge commit.** `v1.11.0` is an annotated tag object that peels to `609d36c` on `main`; `v0.4.17` peels to `a59e0b0` on `main`. E-38, E-39.
3. **Required-check gating works where protection is configured.** Herdr `main`/`dev` require the three-OS `test (...)` contexts, and `Validate` supplies exactly those names on Ubuntu, macOS and Windows. E-04, E-06.
4. **`CHANGELOG.md` section extraction produces usable release notes.** `v1.11.0` and `v1.8.3` release bodies are the version sections of `CHANGELOG.md`. E-40.
5. **Provenance + OIDC publishing is real** where `--provenance` runs: attestations exist for herdr `1.8.5`–`1.11.0`; for pi-model-fit the attestation exists without the flag in the workflow, so the flag is **not** proven to be the source (see §7 limitations). E-32, E-33.
6. **Publish-after-verify ordering prevents half-published versions.** pi-model-fit `v0.4.12` failed in the package-verify step and left neither an npm version nor a GitHub Release. E-28, E-31.
7. **`dev` as integration branch matches practice**, in both repos, regardless of what pi-model-fit's `CONTRIBUTING.md` says. E-01, E-02, E-03.
8. **Machine-readable PR policy beats prose**: Herdr's `.github/pr-contract.json` is referenced by `CONTRIBUTING.md` as the authority when the two disagree, and states the base branch, branch pattern, gate commands and required evidence. E-08, E-09.

## 4. Existing defects (separate from any rule)

These are observations about the two repositories at the cited revisions. They are **not** part of the proposed contract.

### D-1 (pi-herdr-orchestration, HIGH) Release exists for a version that never reached npm

- `v1.8.3` GitHub Release created 2026-12-03T12:35:55Z; the run's `Publish to npm` step failed 5 s later; `npm view pi-herdr-orchestration versions` has no `1.8.3`.
- The release workflow puts `Ensure GitHub Release` **before** `Publish to npm`, so the failure cannot roll back the release.
- The repository documents this state in `CHANGELOG.md` (`> Tagged, never published: ... E415 ... Hard link is not allowed`), so the outcome is known and accepted rather than repaired.
- Evidence: E-27, E-29, E-30, E-41. Downstream: EAHG-03, EAHG-04.

### D-2 (pi-herdr-orchestration, MEDIUM) Post-publish tarball verification is a false-negative gate

- Run 47142624541 (`v1.8.6`): `Publish to npm` succeeded, `Verify npm tarball is downloadable` ran 15:47:04 → 15:53:04 (exactly 12 × 30 s) and failed; the run is red although `1.8.6` is on npm and the tarball is downloadable today.
- Root cause of the 6-minute 404 is not recoverable: the run's log artifact returned empty and the annotations endpoint is `404`. E-42.
- Effect: a red release run that published successfully, which invites either ignoring the signal or re-tagging.
- Evidence: E-42, E-43. Downstream: EAHG-04.

### D-3 (pi-herdr-orchestration, MEDIUM) No packaging gate before publish

- `publish.yml` runs `npm test` and `node scripts/check.mjs` only; `scripts/check.mjs` is 20 lines and contains no `npm pack`; `scripts/lint.mjs` has none either.
- `v1.8.3`'s `E415 ... Hard link is not allowed` was produced by a `files` entry (`rust` directory) that entered the tarball after `check:rust` created cargo output. `npm pack --dry-run` is documented in `docs/releasing.md` as a **manual** step and is not in the workflow.
- Evidence: E-10, E-22, E-41. Downstream: EAHG-04, EAHG-12.

### D-4 (pi-model-fit, HIGH) No CI gate and no branch protection

- No validation workflow is registered, `main` and `dev` are unprotected, and the merged-PR base is `dev` while `CONTRIBUTING.md` instructs branching from `main`.
- Consequence, verified on the same release line: `0.4.16` fixed a crash that shipped in the npm package because `files` excludes `references/gateway-sync` and `readdirSync` threw in the installed layout; the local suite passed.
- Evidence: E-05, E-07, E-44, E-45. Downstream: EAHG-03, EAHG-04.

### D-5 (pi-model-fit, MEDIUM) Release workflow has no tag/version assertion and no provenance flag

- `publish.yml` publishes `package.json`'s version under whatever tag triggered the run; nothing compares `GITHUB_REF_NAME` to `v$VERSION`. A mismatched tag silently publishes the wrong version number under a tag name.
- `npm publish --access public` runs without `--provenance`, yet attestations exist on the registry, so the flag is not the source of the attestation.
- Evidence: E-23, E-25, E-32. Downstream: EAHG-04.

### D-6 (both, LOW) Release notes and changelog are not one format

- Herdr extracts a `CHANGELOG.md` section; pi-model-fit has no `CHANGELOG.md` and uses `--generate-notes` plus a hand-maintained `RELEASE_NOTES.md` with `# vX.Y.Z` headings.
- Evidence: E-20, E-21, E-22, E-25. Downstream: EAHG-10.

### D-7 (pi-herdr-orchestration, LOW) Documented workflow snippet drifts from the workflow and from the org scaffold

- `docs/releasing.md` states the workflow must contain `permissions: contents: read` and omits `environment:`; the actual workflow sets `contents: write` (needed for `gh release`) and the root `AGENTS.md` scaffold expects `environment: npm-publish`, which neither the snippet nor the workflow has.
- Evidence: E-26, E-46. Downstream: EAHG-10, EAHG-12.

### D-8 (pi-model-fit, MEDIUM) `dev..main` is not empty by ancestry

- Three merge commits exist on `main` and not on `dev` (`#110`, `#117`, `#121`). Their content is already on `dev`, so the content rule holds while the ancestry rule does not; the containment assertion (`git log origin/dev..origin/main` empty) fails on `main` today.
- Remedy per C-03: merge `main` back into `dev` in the same session as the release, or release by fast-forward.
- Evidence: E-36, E-37. Downstream: EAHG-03.

### D-9 (pi-herdr-orchestration, LOW) Documented hotfix path contradicts the documented task-start rule

- `docs/releasing.md` hotfix section: "Cut the fix in its own worktree from `origin/main`. This hotfix is the one task type that starts from the release baseline instead of `origin/dev`".
- `AGENTS.md` rule 2: "Every task starts from `origin/dev` in its own worktree and its own branch". Rule 10 covers only the back-merge after an urgent fix on `main`.
- The two statements cannot both hold for a hotfix; `AGENTS.md` does not name the exception and `docs/releasing.md` does not amend rule 2. Recorded as a document conflict, not resolved in this report.
- Evidence: E-47, E-50. Downstream: EAHG-03, EAHG-10.

## 5. Verdicts on the five documented inconsistencies

| # | Claim under test | Verdict | Evidence |
| --- | --- | --- | --- |
| 1 | Herdr `workflow_dispatch` contradicts its documented tag-driven publish policy | **DEFECT (latent, unexercised)**. `AGENTS.md` rule 9 states publishing runs only from the tag-triggered workflow; `publish.yml` accepts `workflow_dispatch` with a free-text `tag` input. The 30 publish runs returned by `gh run list --workflow=publish.yml --limit 30` (2026-11-22 → 2026-12-10, the whole published window of this repository's current workflow) are all `ev=push`; no dispatch publish appears in that window, and older runs predate the workflow. pi-model-fit has no dispatch trigger, so it matches its own policy. | E-22, E-47, E-48 |
| 2 | A manually requested tag resolves to the exact checked-out commit and package contents | **PASS for the tag path, DEFECT for the dispatch path.** Tag path: `v1.11.0` tarball == `v1.11.0` tree (6/6 sampled files byte-identical), `gitHead` == peeled tag commit. Dispatch path: `actions/checkout` has no `ref:`, so it checks out the ref chosen in the UI (default `main`), while `TAG` comes from the input; `npm publish` publishes that checkout. Nothing asserts the checkout commit equals the tag. | E-22, E-32, E-49 |
| 3 | Herdr creates the GitHub Release before npm publish succeeds | **DEFECT, confirmed on a real release.** `v1.8.3`: release created 12:35:55Z, npm publish failed 12:36:22Z, `1.8.3` absent from the registry and never remediated. `v1.8.6` shows the mirror case: publish succeeded, the *later* verification step failed and the run is red. pi-model-fit orders publish before release and has no such artifact (v0.4.12: verify failed → no publish, no release). | E-27, E-29, E-30, E-42, E-28 |
| 4 | "Registry unavailable" is confused with "version unpublished" | **DEFECT (source-level, both repos), with a confirmed consequence in Herdr.** Both workflows treat a non-zero `npm view pkg@ver` as "not published" (`if npm view ... >/dev/null 2>&1; then skip; else publish`), so a registry outage or auth/network failure routes into `npm publish`. In Herdr that publish is attempted *after* the release was created, converting an outage into a permanently inconsistent release. pi-model-fit at least fails before creating the release. Neither distinguishes exit status or error text. | E-22, E-25, E-27 |
| 5 | Existing npm artifacts match the intended source/version | **PASS for the sampled versions, with gaps recorded.** herdr `1.8.5`, `1.8.6`, `1.10.0`, `1.11.0`: `gitHead` == peeled tag commit; `1.11.0` tarball byte-identical to the tag tree for README, CHANGELOG, `docs/pi-herdsman-boundary.md`, `skills/dev-flow/SKILL.md`, `scripts/check.mjs`, `extensions/index.mjs`; tarball `package.json` version `1.11.0`. pi-model-fit `0.4.17`: `gitHead` == `a59e0b0`; tarball byte-identical for `SKILL.md`, `README.md`, `extensions/pi-model-fit.ts`, `scripts/context-policy.mjs`, `scripts/package-check.mjs`; version `0.4.17`. Recorded gaps: herdr `1.8.3` has a release and no artifact; pi-model-fit `0.4.12`, `0.4.10`, `0.4.4`, `0.4.3`, `0.4.2` have neither artifact nor release (their runs failed before both steps). | E-30, E-31, E-32, E-33 |

## 6. Proposed canonical Repository Engineering Contract (PROVISIONAL pending EAHG-01)

Each item covers one bullet of the ticket's allowed scope, is derived from verified behaviour above, and names which sibling currently satisfies it. "Side that wins" is stated per item.

### 6.1 Branch lifecycle

- **C-01 Integration branch.** `dev` is the integration branch and the default target of every task PR. `main` is the release branch. *Winner: Herdr (documented and enforced); pi-model-fit uses `dev` in practice but documents `main` in `CONTRIBUTING.md` — fix the doc, do not add a second integration branch.*
- **C-02 Release merge shape.** `dev` reaches `main` at a commit `main` keeps; never squash, never rebase-merge, because both rewrite the commits `main` is supposed to contain. Fast-forward is the default. An explicit `--no-ff` release merge is allowed only together with C-03's back-merge, so ancestry never drifts. *Winner: Herdr (`AGENTS.md` rule 5 plus the hotfix back-merge in rule 10).*
- **C-03 Containment assertion, ancestry form, no exemption.** `git log origin/dev..origin/main` must print nothing, and `git diff --quiet origin/dev origin/main` must pass at the release commit. After a `--no-ff` release merge the merge commit is by construction absent from `dev`, so the same session merges `main` back into `dev` and re-runs the assertion; a fast-forward release satisfies it directly. A non-empty `git log origin/dev..origin/main` is a defect to reconcile before tagging, never a shape to be exempted. *Winner: Herdr rule 1; pi-model-fit's three release merge commits are D-8 and must be reconciled by a back-merge.*
- **C-04 No direct pushes to a protected branch.** Feature work reaches `dev` through a PR so the required checks run on the commit. Administrators keep the bypass only for the documented release fast-forward. *Winner: Herdr (`docs/releasing.md` line 57 records the one observed bypass and its local-evidence justification).*
- **C-05 Protection is enforced by the host, not by habit.** `main` and `dev` both require the portable check set, forbid force push and deletion, and keep `enforce_admins` as an explicit documented decision. *Winner: Herdr; pi-model-fit has no protection at all (D-4).*

### 6.2 Isolated worktrees

- **C-06 One task, one worktree, one branch, created from `origin/dev`.** No branch is ever checked out in two worktrees; `dev` is never edited from a shared checkout. *Winner: Herdr (`AGENTS.md` rules 2, 3; `scripts/worktree-factory.mjs` implements the lifecycle). The repository's hotfix paragraph in `docs/releasing.md` starts a hotfix branch from `origin/main`, which this rule does not permit; the two documents contradict each other and the contradiction is recorded as D-9 for EAHG-03, not resolved here.*
- **C-07 A task branch is rebased on `origin/dev` before merge.** A released commit is never rebased; a published tag is never moved or deleted. *Winner: Herdr.*

### 6.3 Local vs remote publication (phase separation)

- **C-08 Local commit and remote publication are separate phases.** A branch is committed locally once its checks pass; push, PR, merge to `dev`, merge to `main` and issue closure happen only on an explicit publication decision, in that order, each verified before the next. *Winner: Herdr.*
- **C-09 Steady-state publishing happens only from the tag-triggered workflow.** The single exception is the one-time npm package bootstrap for a package the registry does not know yet, documented and performed once. No `NPM_TOKEN`; no local `npm publish` on a normal release. *Winner: Herdr as written policy; its workflow trigger violates it (inconsistency 1) and the workflow is what must change.*
- **C-10 The publish workflow has no trigger that can name a tag other than the one it publishes.** Any `workflow_dispatch` publish path is rejected, including one that re-resolves the input into a tag checkout: an input that renames the tag is not a publish path, and rotating the tag's meaning at dispatch time is how a manual tag stops resolving to the exact checked-out commit. *Winner: pi-model-fit (tag-only trigger); Herdr's dispatch input is the defect in inconsistency 1 and is removed, not repaired.*

### 6.4 Developer and reviewer gates

- **C-11 A PR carries one coherent change, references its issue, and records every gate command with its exit status and every command not run with the reason.** *Winner: Herdr (`.github/pr-contract.json` `evidence.required`).*
- **C-12 The PR policy is machine-readable and authoritative over prose.** A contract file states base branch, branch pattern, gate commands, required evidence, labels and review configuration; the prose file names it as the tie-breaker. *Winner: Herdr.*
- **C-13 Exactly one `type:*` label; `ready-for-agent` only for a self-contained ticket.** *Winner: Herdr (`pr-contract.json`).*
- **C-14 An automated reviewer runs in CI and never contributes the approval that publishes.** It reads the diff through the API, runs from the base-branch definition, and does not execute PR code. *Winner: Herdr (`pr-agent-review.yml`, `workflow_run`-gated after `Validate`).*
- **C-15 A local pre-commit review (GGA) is additive, never a substitute for the CI gate.** Both repos carry `.gga`; only Herdr has the CI counterpart. *Winner: Herdr.*
- **C-16 Maintainers own merges, versions, tags, releases and credentials.** Contributors never publish or bump versions. *Winner: identical in both (`CONTRIBUTING.md` "Release ownership").*

### 6.5 Commit conventions

- **C-17 Conventional Commit subjects (`type(scope): summary`) are the norm** and are verified in the recent history of both repos; enforcement is not required because the release notes are generated from `CHANGELOG.md`, not from commit subjects. *Winner: tie; adopt as a convention, not a gate.*

### 6.6 Required checks: unit, integration, packaging, cross-platform

- **C-18 One portable required-check set, identical on `main` and `dev`:** unit + integration suite, linter, environment check, and the Rust/build check for repositories that ship compiled code, on Ubuntu, macOS and Windows. The workflow's job name must equal the required-context string. *Winner: Herdr (`Validate`; `test (ubuntu-latest|macos-latest|windows-latest)`).*
- **C-19 A packaging gate is mandatory before publish and is not satisfied by metadata checks**: `npm pack --dry-run` must be clean **and** the packed tarball must be installed into an empty directory and exercised through its declared entrypoint. Static `files` validation is insufficient: it passed while `0.4.16` shipped a crash and while `1.8.3` shipped an `E415` hard link. *Winner: neither repo; new rule from D-3 and D-4.*
- **C-20 The test count is guarded against silent loss.** A change that deletes or skips tests must not leave the suite green. *Winner: Herdr (`scripts/test-all.mjs` + `scripts/test-count-baseline.json`).*
- **C-21 The gate is identical locally and in CI.** The documented local command list is the list the workflow runs, so a green local run means the required checks already passed. *Winner: Herdr (`CONTRIBUTING.md` states the equivalence and names `pr-contract.json` as the source).*

### 6.7 Cross-platform CI

- **C-22 Every required check runs on Linux, macOS and Windows** when the repository ships scripts, a CLI entrypoint or an installer. Distribution-level container matrices stay a separate, non-required job. *Winner: Herdr.*

### 6.8 Version and changelog consistency

- **C-23 The version bump and the changelog entry are made on `dev` before the release merge, never on `main`.** *Winner: Herdr rule 7.*
- **C-24 One changelog artefact per repository, in one format.** Keep-a-Changelog `## [x.y.z]` sections are the reference format because the release workflow can extract them by version. pi-model-fit's `RELEASE_NOTES.md` may remain as long as the publish workflow extracts `# vX.Y.Z` from a file it declares, or the repository adopts `CHANGELOG.md`. *Winner: Herdr; pi-model-fit must pick one (D-6).*
- **C-25 The publish workflow asserts `tag == v<package.json version>` with a strict `vMAJOR.MINOR.PATCH` regex and fails otherwise.** *Winner: Herdr; pi-model-fit lacks it (D-5).*

### 6.9 Tags

- **C-26 Release tags are annotated, named `vX.Y.Z`, created on `main` at the release commit, and equal to `package.json`.** A published tag is never moved or re-pushed with different content. *Winner: Herdr (documented and verified by artifact hashes).*
- **C-27 A tag re-push is treated as a new release attempt, not a repair**: the workflow must detect an existing npm version and an existing release and skip both, and a version mismatch must fail loudly. *Winner: partly both; Herdr's `gh release edit` path and skip-if-published cover it, pi-model-fit's `--verify-tag` + skip covers it.*

### 6.10 npm Trusted Publishing (OIDC) and provenance

- **C-28 Publishing runs through GitHub OIDC with `permissions: contents: write` (or `read` when no release is created) plus `id-token: write`, and no workflow file in the repository references an `NPM_TOKEN` or a committed `.npmrc`.** The registry-side trusted-publisher registration is audited separately with `npm trust list` and recorded; it is not inferable from the workflow source. *Winner: both, on the workflow source; Herdr's `contents: write` is required by `gh release`.*
- **C-29 `npm publish --access public --provenance` is mandatory** in the workflow, regardless of registry-side attestation defaults. *Winner: Herdr; pi-model-fit omits the flag (D-5).*
- **C-30 The publishing job declares the npm trusted-publisher environment** (`environment: npm-publish`) and the `npm trust github` setup names the same environment, so the OIDC subject matches the configured trusted publisher. *Winner: pi-model-fit; Herdr lacks the environment entirely (D-7).*
- **C-31 npm 11.15+ is installed explicitly before publishing** because trusted publishing needs it. *Winner: Herdr (`npm@^11.15.0`); pi-model-fit pins `npm@11.5.1` in `action.yml`, below the documented floor, and must raise it.*

### 6.11 GitHub Releases

- **C-32 The GitHub Release is created or updated only after the npm artifact is verifiably published.** Ordering is: verify gate → publish → verify artifact → release. A release that exists without its artifact is a defect that must be repaired, not narrated. *Winner: pi-model-fit's ordering; Herdr's ordering is D-1.*
- **C-33 The release body comes from the changelog section for that version**, with a documented fallback. It never silently publishes an unrelated `git log -10` as the release body without marking it as a fallback. *Winner: Herdr (extraction), minus the silent fallback.*
- **C-34 Release creation is idempotent**: `gh release view` then `create`/`edit`, `--verify-tag`, never a second tag object for the same version. *Winner: both, merged.*

### 6.12 First-time bootstrap

- **C-35 A brand-new package bootstraps one version outside the workflow** (npm cannot grant a trusted publisher to a non-existent package), with `npm pack --dry-run`, `npm publish --access public`, `npm view`, then `npm trust github --file publish.yml --repo <owner/repo> --allow-publish --environment npm-publish`. The bootstrap is documented as a one-time exception and never repeated. *Winner: Herdr `docs/releasing.md` (procedure), amended with C-30's environment and C-29's provenance.*
- **C-36 The repository scaffold for a new product repository exists before product code lands**: publishing workflow, changelog, release ownership and the package identity. §8 is the minimal version. *Winner: root `AGENTS.md` scaffold, adapted per §8.*

### 6.13 Release idempotency

- **C-37 Every publish step is safe to re-run**: skip-if-published on an exact version, release create-or-update, no tag mutation, concurrency group that serialises publishes and does not cancel in progress. *Winner: Herdr (concurrency `publish-${{ github.ref }}`, `cancel-in-progress: false`); pi-model-fit serialises globally (`group: npm-publish`) which is stricter and acceptable.*
- **C-38 A failed release run leaves a state the next run can complete**, and the recovery path is documented: publish the missing version, then verify, then update the release. The `v1.8.3` state (release without artifact) must not be reachable by design; when reached, repairing it is a required follow-up, not a changelog footnote. *Winner: pi-model-fit's ordering; new rule.*

### 6.14 Artifact integrity verification

- **C-39 After publish, verify the artifact, not the intent**: fetch the published tarball, assert its `package.json` version and that `gitHead` equals the tag commit, and fail on mismatch. *Winner: neither (Herdr fetches only for existence); new rule, cheap, replaces Herdr's 12 × 30 s `curl` loop whose false negative is D-2.*
- **C-40 A verification step that depends on registry propagation must be bounded and must not turn a good publish into a red release run without a distinct signal.** Either retry with backoff and report `VERIFIED`/`UNVERIFIED` separately from pass/fail, or verify via the registry API (`gitHead`, `dist.integrity`) which is available immediately after publish. *Winner: neither; from D-2.*
- **C-41 Distinguish "registry unavailable" from "version unpublished"** by testing the registry's health separately (`npm ping` or an unversioned `npm view <pkg> name`) and aborting with a distinct failure instead of falling through to `npm publish`. *Winner: neither; from inconsistency 4.*

### 6.15 Partial-failure recovery

- **C-42 Every publishable state has a named recovery**: (a) version published, release missing → create release; (b) release created, version missing → publish the version or delete the release, decide once and record it; (c) tag pushed, gate red → fix forward with a new patch version, never move the tag. *Winner: neither documents more than case (c); from D-1, D-2.*

### 6.16 Least-privilege Actions permissions

- **C-43 Workflow permissions are minimal and declared per workflow.** Validation: `contents: read`. Publish: `contents: write` (release) plus `id-token: write`. Review: `contents: read`, `issues: write`, `pull-requests: write`, `checks: write` only where the reviewer needs them. `persist-credentials: false` on checkouts that never push. `NPM_TOKEN` is referenced by no workflow file; repository secret existence is audited separately, never assumed from source. *Winner: Herdr documents/declares per workflow; the review workflow's permissions are the widest and are justified in-file.*
- **C-44 Third-party actions are pinned where the workflow runs with secrets or on a self-hosted runner**, and the reviewer runs from the base-branch definition so a PR cannot execute its own copy. *Winner: Herdr.*

## 7. Evidence register

Category: S = source in the repository at the cited revision; R = runtime state from `gh`/npm; D = repository documentation stating intent; U = BLOCKED_UNVERIFIED. Confidence is about the claim as written, not about the tool.

| Id | Repo | Revision | Path / command | Category | Confidence | Limitation |
| --- | --- | --- | --- | --- | --- | --- |
| E-01 | herdr | `9c30b5f` | `gh pr list --state merged --limit 30 --json baseRefName` → `dev=25 main=5` | R | high | last 30 merged PRs only |
| E-02 | model-fit | `a59e0b0` | same command → `dev=15 main=12` | R | high | same window |
| E-03 | model-fit | `a59e0b0` | `CONTRIBUTING.md` "Branch from `main`", `git switch -c <type>/... origin/main` | S | high | contradicts practice (E-02) |
| E-04 | herdr | `609d36c` | `gh api repos/.../branches/{main,dev}/protection` | R | high | rulesets endpoint empty; protection API only |
| E-05 | model-fit | `a59e0b0` | `gh api repos/darkrei08/pi-model-fit/branches/{main,dev}/protection` → `404 Branch not protected`; `gh api .../rulesets` → `[]` | R | high | — |
| E-06 | herdr | `9c30b5f` | `.github/workflows/validate.yml` (push `main`, `pull_request`; matrix ubuntu/macos/windows; `npm test`, `cargo test --locked`, `npm run lint`, `node scripts/check.mjs`) | S | high | — |
| E-07 | model-fit | `a59e0b0` | `gh api repos/darkrei08/pi-model-fit/actions/workflows` → `pages.yml`, `publish.yml` only | R | high | — |
| E-08 | herdr | `9c30b5f` | `.github/pr-contract.json` `gate.commands`, `baseBranch: dev` | S | high | — |
| E-09 | herdr | `9c30b5f` | `CONTRIBUTING.md` lines 5, 9-11, 22-26, 37, 50 | S | high | — |
| E-10 | herdr | `9c30b5f` | `scripts/check.mjs` (20 lines), `scripts/lint.mjs` (81 lines), no `npm pack` | S | high | static reading only |
| E-11 | model-fit | `a59e0b0` | `scripts/package-check.mjs` validates `files` membership/exclusions; no `npm pack` | S | high | — |
| E-12 | model-fit | `a59e0b0` | `git ls-tree -r --name-only origin/main scripts` (no `tarball-smoke`), `git diff --stat origin/dev origin/main` shows `scripts/tarball-smoke.test.mjs` only on `dev` | S | high | smoke test unreleased |
| E-13 | model-fit | `a59e0b0` | `package.json` `scripts.test` = `node --test scripts/*.test.mjs` | S | high | `tests/` holds fixtures only |
| E-14 | herdr | `9c30b5f` | `.github/ISSUE_TEMPLATE/{bug.md,scope.md}` | S | high | — |
| E-15 | model-fit | `a59e0b0` | `gh api repos/darkrei08/pi-model-fit/contents/.github` → `pages`, `pull_request_template.md`, `workflows` | R | high | — |
| E-16 | herdr | `9c30b5f` | `.github/workflows/pr-agent-review.yml` lines 7-37 (`workflow_run` on `Validate`, `runs-on: [self-hosted, pr-agent]`, `permissions` 18-22) | S | high | `CHANGELOG.md` §1.8.3 describes the original `pull_request_target` design; the current definition triggers on `workflow_run`, which is the stricter form |
| E-17 | both | `9c30b5f` / `a59e0b0` | `.gga` (patterns, `RULES_FILE=AGENTS.md`, `STRICT_MODE=true`) | S | high | provider is machine-local and unset in the repo file |
| E-18 | herdr | `9c30b5f` | `git log --oneline -12 origin/dev` | R | high | sample |
| E-19 | model-fit | `a4c5f0b` | `git log --oneline -12 origin/dev` | R | high | sample |
| E-20 | herdr | `9c30b5f` | `CHANGELOG.md` (`## [1.11.0]`, `## [Unreleased]`) | S | high | — |
| E-21 | model-fit | `a59e0b0` | `RELEASE_NOTES.md` (`# v0.4.17`), no `CHANGELOG.md` in `git ls-tree origin/main` | S | high | — |
| E-22 | herdr | `9c30b5f` | `.github/workflows/publish.yml` lines 3-12 (triggers), 14-16 (permissions), 26-29 (checkout, no `ref`), 46-70 (tag==version), 72-95 (changelog), 97-110 (release), 112-122 (publish), 124-139 (tarball retry loop) | S | high | — |
| E-23 | model-fit | `a59e0b0` | `scripts/package-check.mjs` line 38 semver-shape check only | S | high | — |
| E-24 | model-fit | `a59e0b0` | `.github/workflows/publish.yml` lines 3-6 (`push: tags: v*` only) | S | high | — |
| E-25 | model-fit | `a59e0b0` | `.github/workflows/publish.yml` lines 8-10 (permissions), 12-14 (concurrency), 19-20 (`environment: npm-publish`), 22-26 (`uses: ./`), 28-38 (`npm view`), 40-42 (`npm publish --access public`), 44-52 (release after publish, `--generate-notes --verify-tag`) | S | high | — |
| E-26 | herdr | `9c30b5f` | `docs/releasing.md` lines 129-143 (required workflow snippet: `contents: read`, no `environment`) vs `.github/workflows/publish.yml` 14-16 (`contents: write`), no `environment:` key | S | high | — |
| E-27 | herdr | run 47107209402 (`v1.8.3`) | `gh api .../runs/47107209402/jobs` step 8 `Ensure GitHub Release` success 12:36:15→12:36:17Z; step 9 `Publish to npm` failure 12:36:17→12:36:22Z; step 10 skipped | R | high | step log artifact empty; cause from D (E-41) |
| E-28 | model-fit | run 48256723421 (`v0.4.12`) | `gh api .../runs/48256723421/jobs` step 3 `Verify package` failure; steps 4-6 skipped | R | high | log artifact empty |
| E-29 | herdr | `gh release view v1.8.3` | created 2026-12-03T12:35:55Z, `isDraft=false` | R | high | — |
| E-30 | npm | — | `npm view pi-herdr-orchestration versions --json` (33 versions, no `1.8.3`); `npm view pi-herdr-orchestration dist-tags` → `latest: 1.11.0` | R | high | registry snapshot at collection time |
| E-31 | npm | — | `npm view pi-model-fit versions --json` (no `0.4.2/3/4/10/12`); `dist-tags` → `latest: 0.4.17` | R | high | same |
| E-32 | herdr | tags | `npm view pi-herdr-orchestration@{1.8.5,1.8.6,1.10.0,1.11.0} --json` `gitHead` matched `git ls-remote --tags` peeled refs (`c629a83`, `47f716f`, `9a314f0`, `609d36c`); attestation URLs present; tarball `1.11.0` (1.7 MB) extracted, 6/6 sampled files sha256-identical to `v1.11.0` tree; tarball `package.json` version `1.11.0`; tree 236 files vs tarball 143 (expected: `files` filter) | R | high | 6 files sampled, not the full tree |
| E-33 | model-fit | tags | `npm view pi-model-fit@{0.4.16,0.4.17}` `gitHead` = `fac3213`, `a59e0b0` (= `v0.4.17` peeled ref); tarball `0.4.17` (1.9 MB) extracted, 5/5 sampled files sha256-identical to `v0.4.17`; version `0.4.17`; tree 327 files vs tarball 162 | R | high | same limitation; attestation present although the workflow lacks `--provenance` |
| E-34 | herdr | `9c30b5f` | `scripts/{bootstrap,first-session-bootstrap,init-repo,init-repositories}.mjs` + `package.json` scripts | S | high | not executed (read-only scope) |
| E-35 | model-fit | `a59e0b0` | no equivalent scripts; `.ai/` + `aimem` documented in `AGENTS.md` | S | high | — |
| E-36 | herdr | `609d36c`/`9c30b5f` | `git log --oneline origin/dev..origin/main` → empty; `git diff --stat origin/dev origin/main` → `validate.yml \| 3 ---` | R | high | snapshot |
| E-37 | model-fit | `a59e0b0`/`a4c5f0b` | `git log --oneline origin/dev..origin/main` → 3 merge commits; `git diff --stat` → 31 files, `dev` ahead | R | high | snapshot |
| E-38 | herdr | `v1.11.0` | `git ls-remote --tags` → tag object `98c6ac5`, peeled `609d36c`; `git rev-parse v1.11.0^{commit}` | R | high | — |
| E-39 | model-fit | `v0.4.17` | `git rev-parse v0.4.17^{commit}` → `a59e0b0` | R | high | — |
| E-40 | herdr | releases | `gh release list` shows `v1.11.0: Multi-Agent Orchestration Release` for every `v1.7.x`-`v1.11.0`; body of `v1.8.3` is the `CHANGELOG.md` section | R | high | bodies sampled, not all |
| E-41 | herdr | `9c30b5f` | `CHANGELOG.md` §1.8.4 first bullet (`E415 ... Hard link is not allowed`; `rust` directory in `files`) and §1.8.3 note `Tagged, never published` | D | high | maintainer's own account of the cause |
| E-42 | herdr | run 47142624541 (`v1.8.6`) | `gh api .../runs/47142624541/jobs` step 9 success 15:46:59→15:47:04Z, step 10 failure 15:47:04→15:53:04Z; `gh run view --log-failed` returned an empty artifact; `.../runs/47142624541/annotations` not retrieved (404 on the adjacent run) | R | high for the state, **U** for the root cause | propagation cause unverified |
| E-43 | npm | — | `curl -fsSL --max-time 60 .../pi-herdr-orchestration-1.8.6.tgz` → 200 today | R | high | today's state, not 2026-12-03 |
| E-44 | herdr | `9c30b5f` | `docs/releasing.md` lines 50-57 (protection rules; the 2026-12-08 `dev` bypass `918cc00`) | D | high | — |
| E-45 | model-fit | `a59e0b0` | `RELEASE_NOTES.md` §v0.4.16 (installed package crashed because `references/gateway-sync` is excluded by `files`) | D | high | — |
| E-46 | root | `~/.pi/agent/AGENTS.md` | "New repository scaffolding" scaffold: `publish.yml` on `v*` + `workflow_dispatch`, `environment: npm-publish`, `npm publish --access public --provenance`, tag==version, skip-if-published | D | high | operator policy file, not a repository |
| E-47 | herdr | `9c30b5f` | `AGENTS.md` lines 18-33 (rules 1-10, phase separation) | D | high | — |
| E-48 | herdr | runs | `gh run list --workflow=publish.yml --limit 30 --json event` → every run `ev=push`; no `workflow_dispatch` publish ever | R | high | last 30 publish runs (all of 2026-11-22 → 2026-12-10) |
| E-49 | herdr | `9c30b5f` | `.github/workflows/publish.yml` 26-29 `actions/checkout@v7 fetch-depth: 0` with no `ref:` | S | high | GitHub's documented default is the dispatched ref |
| E-50 | herdr | `9c30b5f` | `docs/releasing.md` lines 105-107 (hotfix: "Cut the fix in its own worktree from `origin/main`") vs `AGENTS.md` rule 2 ("Every task starts from `origin/dev`") | D | high | the contradiction is recorded, not resolved |

## 8. Release-workflow acceptance criteria

A publish workflow is acceptable when every line below holds on a real release (not a dry run), and each line is checkable from the run page, `gh`, or npm.

1. Trigger set is `push: tags: v*` only. No input can rename the tag being published.
2. The workflow asserts `GITHUB_REF_NAME` matches `^v[0-9]+\.[0-9]+\.[0-9]+$` and equals `v<package.json version>`; mismatch fails before any side effect.
3. The checkout is the tag's commit; the workflow may assert `git rev-parse HEAD == git rev-parse <tag>^{commit}`.
4. Gate before side effects: the same command set as the required CI checks, plus a packaging gate that packs the tarball and exercises its declared entrypoint from an empty install directory.
5. Registry availability is probed separately from version existence; an unreachable registry produces a distinct failure and never reaches `npm publish`.
6. `npm publish --access public --provenance` runs under GitHub OIDC with `id-token: write` and a declared `environment` that matches the configured npm trusted publisher. No token secret.
7. Publish is skipped only when the exact version is already on the registry (checked by exact version, not `latest`).
8. The artifact is verified from the registry: `gitHead` equals the tag commit, version equals the tag, tarball is downloadable. A propagation-dependent check reports `VERIFIED`/`UNVERIFIED` rather than silently turning a good publish into a red run.
9. The GitHub Release is created or updated **after** step 8, idempotently, from the changelog section for that version.
10. Re-running the workflow on the same tag changes nothing and reports success.
11. A failed run leaves no state that a later run cannot complete, and the recovery action for each failure point is documented.
12. Permissions are declared per workflow and minimal; the publishing job has no `NPM_TOKEN`.

Checks against today's repos (criterion → Herdr / pi-model-fit): 1 tag-only → FAIL / PASS; 2 tag==version assertion → PASS on the tag path, FAIL on the dispatch path / FAIL; 3 tag commit checked out → PASS / PASS; 4 packaging gate → FAIL / FAIL; 5 separate registry probe → FAIL / FAIL; 6 provenance + declared environment → FAIL (`environment` absent) / FAIL (`--provenance` absent), each passes the half the other fails; 7 skip-if-published by exact version → PASS / PASS; 8 artifact verified from the registry → FAIL / FAIL; 9 release after publish → FAIL / PASS; 10 idempotent re-run → PASS / PASS; 11 recovery for every failure point documented and complete → FAIL / partial (fail-before-publish only); 12 minimal declared permissions, no `NPM_TOKEN` referenced → PASS / PASS (secret existence itself is BLOCKED_UNVERIFIED).

## 9. Minimal pi-product-engineering publication scaffold

A specification for a new product repository, derived from the same evidence. It is deliberately smaller than either sibling.

**Package and metadata**

1. `package.json`: `name`, `version: 0.0.0` (or `0.1.0`), `private: false`, `publishConfig.access: public`, `repository`, `engines.node >= 22`, `files` listing only runtime assets, and the `pi` block when the package is a Pi package.
2. `CHANGELOG.md` with `## [Unreleased]` from the first commit (the release workflow reads it).
3. `LICENSE`, `README.md`, `.gitattributes` pinning LF with CRLF for `*.ps1`, `*.cmd`, `*.bat`.

**Branches and protection**

4. `main` (release) and `dev` (integration). Protection on both: the portable check set as required contexts, no force push, no deletion, `enforce_admins` set deliberately and documented.
5. One `Validate` workflow with a 3-OS matrix that produces exactly the required context names.

**Human and machine policy**

6. `CONTRIBUTING.md` (short) plus `pr-contract.json` as the machine-readable authority: base `dev`, branch pattern, gate commands, required evidence, one `type:*` label, `ready-for-agent` semantics, review config.
7. `.github/pull_request_template.md` with summary, linked issue, gate commands and their results, pending-validation statement.
8. `.github/ISSUE_TEMPLATE/` (bug, scope) and `CODEOWNERS`.

**Publishing**

9. `.github/workflows/publish.yml` implementing §8: tag-only trigger, tag/version assertion, gate + packaging gate, environment `npm-publish`, `--provenance`, artifact verification via registry metadata, release after publish, concurrency without cancellation.
10. `docs/releasing.md`: the one-time bootstrap (`npm pack --dry-run`, `npm publish --access public`, `npm view`, `npm trust github ... --environment npm-publish`), the normal release (version + changelog on `dev`, gate, containment assert, release merge, annotated tag), the hotfix paragraph naming the branch a hotfix starts from and the back-merge that closes it, the recovery table from C-42, and the protection audit commands.
11. No `NPM_TOKEN`, no `.npmrc`, no committed credentials.

**Explicitly out of scope for the scaffold**: PR-Agent/self-hosted reviewers, Rust/build toolchains, distribution container matrices, Engram/`.ai` memory, orchestrator control plane. Those are additions a product repo adopts when it needs them, not defaults.

## 10. Blocked or unverified

- **BLOCKED_UNVERIFIED** Root cause of the `v1.8.6` tarball-verification failure: the run's log artifact downloads empty and GitHub returned 404 for the annotations endpoint on the adjacent run. The observable facts (6 minutes of retries, publish succeeded, tarball downloadable today) are recorded; the mechanism is not.
- **BLOCKED_UNVERIFIED** npm-side trusted-publisher configuration (which workflow file, which environment, which repository is registered) is not readable without npm account access. Provenance attestations exist for both packages; that does not prove OIDC trusted publishing rather than a token publish. `docs/releasing.md` documents the intended configuration for Herdr only.
- **BLOCKED_UNVERIFIED** Rulesets: both `GET /rulesets` responses are empty, so the protection data cited comes from the legacy branch-protection API. A ruleset added later would not appear in this evidence.
- **BLOCKED_UNVERIFIED** Both failed-run step logs (Herdr 47107209402, 47142624541, pi-model-fit 48256723421) returned zero bytes via `gh run view --log-failed`. All failure attributions above come from per-step conclusions and timings plus repository documentation, never from log text.
- **Limitation** Artifact integrity was sampled (6 files for Herdr `1.11.0`, 5 for pi-model-fit `0.4.17`), not exhaustively diffed. Tarball file counts differ from tree counts by design (`files` filter), so a count delta is not evidence of loss.
- **Limitation** pi-model-fit's local clone was not fetched; `origin/main` was already at `a59e0b0` in the clone. A newer remote commit after 2026-12-10T18:11Z is not covered.
- **Limitation** Merged-PR base distribution used the last 30 PRs per repository.
- **Not investigated (out of scope by ticket)**: the `pi-extensible-workflows` release process, `pi-dotenv`, and any third repository. Other owned repos are cited only where this report reuses their documented scaffold (E-46).

## 11. Downstream tickets

| Ticket | What this report hands it |
| --- | --- |
| EAHG-01 (#301) | PROVISIONAL ownership/placement of `docs/agent-harness-governance/repository-engineering-contract.md`; the contract content here is ready to move, not to re-derive |
| EAHG-03 | C-01…C-06 (branch lifecycle, containment assertion, task-start rule), D-8, D-9 |
| EAHG-04 | D-1, D-2, D-3 (release ordering, packaging gate, artifact verification), §8 acceptance criteria |
| EAHG-10 | C-24, C-33, D-6 (single changelog artefact and release-note source), plus the prose/scaffold drift in D-7 |
| EAHG-12 | §9 scaffold: publication flow before product code, `npm trust` bootstrap with environment, least-privilege permissions |

## 12. Skills and capabilities used

- `pi-data-search`: **not used**. No capability under that name was registered in this session; the research was done with `gh`, `git`, `npm view`, and the local clones, which the ticket's verification commands specify.
- `pi-model-fit`: **not used as a skill**. The repository was read as evidence (it is one of the two subjects); no provider inventory or model recommendation was needed for a read-only extraction.
- `pi-skill-fit`: **not used**. Routing was fixed by the ticket brief.
- Used instead: `gh` (all GitHub state), `git` (`ls-remote`, `rev-parse`, `show`, `diff`, `log`), `npm view` + registry tarball fetch for artifact comparison, `sqz compress` for long shell output.
