# EAHG-03: pi-product-engineering scaffold audit vs contract C-01..C-44

- Ticket: [EAHG-03 #304](https://github.com/darkrei08/pi-herdr-orchestration/issues/304), parent map #300.
- Subject: `darkrei08/pi-product-engineering`, default branch `dev`, HEAD `f15c8155549ac39b86fd59553fa1d847c8ba1439` (`docs: record first push and GGA gate outcome`); previous commit `85a20b4ba29d` (`chore: scaffold repo, memory suite, GGA/graphify hooks and publication flow`). Only one branch (`dev`), no tags, no releases at audit time.
- Contract: `docs/agent-harness-governance/research/eahg-02-contract.md` in worktree `eahg-02` (C-01..C-44, defects D-1..D-9, section 8 acceptance criteria, section 9 scaffold spec). The contract file is PROVISIONAL pending EAHG-01 (#301); scores below are against it as written.
- Audit time: 2026-12-11T08:22Z. Mode: AUDIT, not greenfield. The remote repo already exists; nothing in it was edited, pushed, tagged or published. All writes are this report in worktree `eahg-03` (`/root/.herdr/worktrees/pi-herdr-orchestration/eahg-03`, branch `research/eahg-03-scaffold`, fast-forwarded to `origin/dev` `bd17d61` before writing).
- Tools actually used: `gh` (all GitHub state, per ticket), `git` on the existing local clone `/root/git/personale/pi.dev/pi-product-engineering` (read-only; its HEAD equals remote `dev` HEAD and every sampled blob SHA matches `gh api .../contents`, see section 3), `npm pack` in a temp copy made with `git archive HEAD` (section 4), `python3` YAML parse, `tar`. Online research tools (`exa` / `web_search` / `rich_fetch`, the pi-data-search stack): **not used**; no upstream claim in the contract needed re-verification for this audit, and GitHub state went through `gh` as instructed. `npm install` into a temp dir was blocked by the local supply-chain guard (pnpm/Bun policy); the tarball smoke therefore used `npm pack` + `tar` extraction, recorded in section 4.

## 1. Identity and evidence contract

| Field | Value |
|---|---|
| Identity | `darkrei08/pi-product-engineering` @ `dev` `f15c8155549ac39b86fd59553fa1d847c8ba1439` |
| Branch + commit | `dev` only (no `main`/`master`); `gh api repos/.../branches` returns one entry; default branch `dev` (`gh repo view --json defaultBranchRef`) |
| Source path + line | Cited per finding in the gap table (section 2) as `path:line` at that commit; blob SHAs verified identical between `gh api` and the local clone for `package.json`, both workflows, `CONTRIBUTING.md`, `AGENTS.md`, `CHANGELOG.md` |
| Verification command | Per finding in section 4 (all read-only; temp-copy pack only) |
| Category | S = source at cited commit; R = runtime (`gh`/npm registry); D = documentation stating intent; U = BLOCKED_UNVERIFIED |
| Confidence | High for every S/R row (direct read at the cited SHA); medium where a contract item is conditional on a future product stack |
| Limitations | No publish run exists to observe (no tag was ever pushed); npm trusted-publisher state is not readable without npm account access (section 5); branch protection is a host setting, verified via API, not from source |
| Timestamp | 2026-12-11T08:22Z |
| Downstream ticket | Fix implementation: EAHG-04 (publish ordering/packaging, D-1..D-3), EAHG-10 (changelog/release notes, D-6/D-7), EAHG-12 (scaffold/bootstrap); this audit hands each gap its exact file-level fix in section 6 |

Headline verdict: the scaffold is real and further along than a greenfield repo (package identity, tag==version check, OIDC provenance, environment, changelog, PR template, 3-file `docs/agents`), but it copied the herdr publish workflow **including its two known defects** (dispatch trigger, release-before-publish) and it has **no `main` branch, no protection, no machine-readable PR policy, no LICENSE, no tests, and no Pi manifest**. It satisfies roughly half of C-01..C-44 today; the rest are gaps with exact fixes prepared in section 6. Nothing has ever been published: `npm view pi-product-engineering version` exits 1 with `E404 Not Found`, and `gh api .../releases` is empty, so C-35 bootstrap is still entirely ahead.

## 2. Gap table vs C-01..C-44

Verdict key: PASS = satisfied at `f15c815`; GAP = required element absent or partial; DEFECT = source/runtime contradicts the contract (not merely missing); BLOCKED_UNVERIFIED where noted. Every contract item gets one row.

| Item | Verdict | Evidence (path:line @ `f15c815`, or runtime) |
|---|---|---|
| C-01 `dev` integration, `main` release branch | **GAP** | `dev` is default branch and integration (`CONTRIBUTING.md:9`, runtime `defaultBranchRef.name=dev`) but `main` does not exist: `git branch -r` shows only `origin/dev`; `gh api .../branches/main/protection` -> `404 Branch not found` |
| C-02 Release merge shape (FF default, `--no-ff` only with back-merge) | **GAP** | No `main` to merge into; no `docs/releasing.md`; `CONTRIBUTING.md:9` says only "verified release merge" |
| C-03 Containment assertion `origin/dev..origin/main` empty | **GAP** (unrunnable) | `git log origin/dev..origin/main` exits 128, `unknown revision` (no `origin/main`) |
| C-04 No direct pushes to protected branch | **DEFECT** | `dev` unprotected: `gh api .../branches/dev/protection` -> `404 Branch not protected`; no rulesets (`[]`) |
| C-05 Host-enforced protection, both branches | **DEFECT** | Same as C-04; neither branch protected, no required contexts exist to require |
| C-06 One task/one worktree/one branch from `origin/dev` | PASS (doc) | `AGENTS.md` branch model ("Herdr and Pi worktrees branch from `dev`"), `CONTRIBUTING.md:8-12` (`git switch -c <type>/... origin/dev`) |
| C-07 Rebase on `origin/dev` before merge; published tag never moved | GAP | Rebase stated (`CONTRIBUTING.md:8`); tag immutability stated nowhere in repo docs/workflows |
| C-08 Local commit vs remote publication as separate phases | GAP | `CONTRIBUTING.md:50` states merge-to-`dev` publishes nothing and the tag publishes, but the ordered phase list (commit -> push -> PR -> merge `dev` -> merge `main` -> tag) is not written anywhere |
| C-09 Steady-state publishing only from tag-triggered workflow | **DEFECT** | Policy text matches (`CONTRIBUTING.md:50`), workflow contradicts it: `workflow_dispatch` with free-text `tag` input (`.github/workflows/publish.yml:15-20`) -- herdr inconsistency 1, copied verbatim |
| C-10 No trigger that can name a different tag | **DEFECT** | `publish.yml:15-20` (input), `:39` (checkout `refs/tags/{input}`), `:64-65` (`TAG="$INPUT_TAG"`). The later HEAD==tag-commit assertion (`:82-85`) makes this safer than herdr's, but C-10 rejects the path outright |
| C-11 PR: one coherent change, issue ref, gate commands+exit status, not-run reasons | GAP | `CONTRIBUTING.md:8,28,33-35` + `.github/pull_request_template.md:3-11` ask for summary/validation/commands/results/pending-validation, but there is no structured linked-issue field and no exit-status-per-command requirement |
| C-12 Machine-readable PR policy authoritative over prose | **GAP** | No `.github/pr-contract.json` in `git ls-files`; prose only (`CONTRIBUTING.md`, `REVIEW_RULES.md`) |
| C-13 Exactly one `type:*` label; `ready-for-agent` only self-contained | GAP | `gh label list` returns GitHub defaults + `needs-triage/needs-info/ready-for-agent/ready-for-human` and **zero** `type:*` labels; the rule is stated in `AGENTS.md` issue/PR method but cannot be applied |
| C-14 Automated CI reviewer, never the publishing approval | GAP (deferred) | No reviewer workflow (`gh api .../actions/workflows` -> only `Check`, `Release & Publish`); contract section 9 explicitly puts PR-Agent out of scaffold scope, so this is a recorded deferral, not a scaffold defect |
| C-15 Local GGA additive, never substitute for CI gate | **DEFECT** | `.gga` and `agents/gga-pi` are committed symlinks to sibling `../pi-dotenv/...` (mode `120000`); in a standalone temp copy both dangle (`test -e` fails, section 4), so a fresh clone has no GGA at all and no CI counterpart exists. Acknowledged at `.ai/todo.md:11` |
| C-16 Maintainers own merges/versions/tags/releases/credentials | PASS | `CONTRIBUTING.md:46-48` ("Release ownership") |
| C-17 Conventional Commit subjects as norm | PASS | `CONTRIBUTING.md:37`; both commits comply (`chore:`, `docs:`) |
| C-18 One portable required-check set, identical `main`/`dev`, job name = required context | **DEFECT** | `.github/workflows/check.yml:17` runs `ubuntu-latest` only, single job `check` (`:16`), no matrix; nothing is a required context (no protection); Node 24 in Check (`:52`) vs Node 22 in Publish (`publish.yml:45`) |
| C-19 Packaging gate: `npm pack --dry-run` clean AND tarball installed+exercised via entrypoint | **DEFECT** | Both workflows stop at pack dry-run (`check.yml:57`, `publish.yml:55`); temp-copy audit confirms the tarball has no entrypoint to exercise (`main=NONE`, section 4) -- exactly the static-only failure D-3/D-4 warn about |
| C-20 Test count guarded against silent loss | GAP | No test files at all (`git ls-files` has none), no baseline script; conditional on a suite existing, but no guard is prepared |
| C-21 Gate identical locally and in CI | GAP | Local gate is `git diff --check` only (`CONTRIBUTING.md:21`); CI adds Node setup + pack dry-run (`check.yml:49-57`); publish adds a third, larger set (`publish.yml:54-102`) |
| C-22 Every required check on Linux/macOS/Windows | GAP | `check.yml:17` ubuntu-only. Conditional in C-22's wording (scripts/CLI/installer), and PE ships none yet -- becomes a DEFECT the day product code lands |
| C-23 Version bump + changelog on `dev` before release merge, never on `main` | GAP | Implied by `CONTRIBUTING.md:50` ("maintainer bumps `package.json`, then pushes a tag") but the on-`dev`-before-merge sequence is unwritten; no `main` exists |
| C-24 One changelog artefact, Keep-a-Changelog `## [x.y.z]` | PASS | `CHANGELOG.md:1-6` (`## [Unreleased]`, extraction contract stated); extracted by `publish.yml:114-119`. Note: `.ai/changelog.md` also exists (memory log) -- the release artefact is unambiguous only because `publish.yml:109` hardcodes `CHANGELOG.md` |
| C-25 Assert `tag == v<version>` with strict `vMAJOR.MINOR.PATCH` regex | GAP | Equality asserted (`publish.yml:72-75`) and HEAD==tag commit (`:82-85`), but no strict regex on the tag/ref name as C-25 requires |
| C-26 Annotated `vX.Y.Z` tags on `main`, never moved | GAP | No tags exist (`gh api .../tags` empty), no `main`; annotated-tag rule unwritten |
| C-27 Tag re-push = new attempt; skip existing npm version + release; mismatch fails loudly | GAP | Skip-if-published (`publish.yml:149-150`), mismatch fails (`:72-75`), release create-or-edit (`:137-143`) -- but `gh release create` (`:139`) lacks `--verify-tag`, so a missing tag would be silently created from the checkout instead of failing |
| C-28 OIDC trusted publishing, `id-token: write`, no `NPM_TOKEN`/`.npmrc` | PASS (source) / BLOCKED_UNVERIFIED (registry) | `publish.yml:22-24` (`contents: write` + `id-token: write`); no `.npmrc` in `git ls-files`, no token reference in either workflow. Registry-side registration: section 5 |
| C-29 `npm publish --access public --provenance` mandatory | PASS | `publish.yml:153` |
| C-30 Declared `environment: npm-publish` matching npm trust config | PASS (source) / BLOCKED_UNVERIFIED (registry) | `publish.yml:33-34`; `.ai/manifest.yml:34-36` and `CONTRIBUTING.md:50` name the same environment |
| C-31 npm 11.15+ installed explicitly before publish | PASS | `publish.yml:50` (`npm install --global 'npm@^11.15.0'`) |
| C-32 Release only AFTER npm artifact verifiably published | **DEFECT** | `publish.yml:130-143` creates/edits the GitHub Release BEFORE `Publish to npm` (`:145-155`) -- herdr defect D-1 reproduced exactly; `CONTRIBUTING.md:50` even documents this wrong order |
| C-33 Release body from changelog section, fallback documented not silent | GAP | Extraction works (`publish.yml:114-119`); fallback `git log -10` (`:123-126`) is written into the release body under a plain heading with no "fallback" marking, and triggers silently whenever the section is missing/empty |
| C-34 Idempotent release creation (`view` then create/edit, `--verify-tag`) | GAP | View-then-create/edit present (`publish.yml:137-143`); `--verify-tag` absent on `gh release create` (`:139`) -- `gh release edit` has no such flag and is guarded by the preceding `view` |
| C-35 One-time bootstrap outside workflow + `npm trust github ... --environment npm-publish`, documented once | GAP / BLOCKED_UNVERIFIED | Prerequisite is named (`publish.yml:7-9`, `CONTRIBUTING.md:50`, `.ai/manifest.yml:35`) but the bootstrap sequence (pack dry-run -> publish -> view -> trust) exists nowhere; package does not exist on npm yet (`E404`), so bootstrap cannot have happened. The `npm trust` half needs npm account access (section 5) |
| C-36 Scaffold before product code (section 9 minimal version) | GAP | Scaffold-only repo (no product code) -- that half passes. Missing section-9 items: `LICENSE` (despite `license: MIT`, `package.json:6`), `pr-contract.json`, `.github/ISSUE_TEMPLATE/`, `CODEOWNERS`, `docs/releasing.md`, `main`+protection, Pi `pi` block (below) |
| C-37 Every publish step safe to re-run; concurrency serialises, no cancel | PASS | `publish.yml:26-28` (`publish-${{ github.ref }}`, `cancel-in-progress: false`), skip-if-published `:149-150`, create-or-edit `:137-143`, no tag mutation. Caveat: the C-41 conflation below can turn a re-run into a wrong publish attempt |
| C-38 Failed run leaves completable state; recovery documented | **DEFECT** | By construction (C-32 ordering) a publish failure leaves release-without-artifact -- D-1's state; no recovery procedure is documented anywhere |
| C-39 Post-publish artifact verification (tarball, version, `gitHead` == tag commit) | GAP | Workflow ends at `publish.yml:155`; no verification step exists |
| C-40 Propagation-dependent check bounded, distinct signal | GAP | Vacuously unmet: no verification step at all (herdr's false-negative loop was not copied, but nothing replaced it) |
| C-41 Distinguish registry-unavailable from version-unpublished | **DEFECT** | `publish.yml:149`: `if npm view "$PACKAGE@$VERSION" ...; then skip; else publish` -- any registry/network/auth failure falls through to `npm publish`, herdr inconsistency 4 verbatim |
| C-42 Named recovery per publishable state (a/b/c) | GAP | No recovery table in any doc (`.ai/todo.md`, `CONTRIBUTING.md`, `REVIEW_RULES.md` all silent) |
| C-43 Least-privilege permissions per workflow; `persist-credentials: false` | GAP | Check is exemplary (`check.yml:8-9` read-only, `:23` no persisted credentials). Publish declares least-needed top-level perms (`publish.yml:22-24`) but its checkout (`:37-40`) does not set `persist-credentials: false` |
| C-44 Third-party actions pinned (secrets/self-hosted); reviewer from base definition | GAP | Both workflows use mutable major tags `actions/checkout@v7` / `actions/setup-node@v7` (`publish.yml:37,43`, `check.yml:21,50`), including in the OIDC publishing job; no reviewer workflow exists to assess |

Scaffold-section extras beyond C-01..C-44 (ticket asks "Pi manifest, skill discovery"):

- **No Pi manifest.** `package.json:1-30` has no `pi` block, no `main`, no `extensions`/`skills`/`prompts`/`themes` fields, yet declares `keywords: ["pi", "pi-package"]` (`:26-29`). The tarball ships 9 documentation files only (section 4). Contract section 9 item 1 makes the `pi` block conditional ("when the package is a Pi package"); PE claims the keyword without the manifest. Verdict: GAP -- either drop the keywords until a Pi surface exists, or add the block with the first real extension/skill.
- **Skill discovery in-repo:** `docs/agents/{domain,issue-tracker,triage-labels}.md` exist and are the tarball's only payload besides root docs; there is no `skills/` directory and no skill is registered anywhere in the repo. Consistent with "no product code yet" (`.ai/CONTEXT.md:5`), recorded so the fix spec (section 6) sequences it with the first stack decision.
- **Stale cross-references in copied `AGENTS.md`:** it points at `docs/resource-discipline.md` and `agents/LINKING.md` (branch/skill-layout sections), neither of which exists in this repo -- copied-global drift, minor GAP.
- **`.gga` symlink portability:** documented tech debt (`.ai/todo.md:11`), scored under C-15.

Count: PASS 9 (C-06, C-16, C-17, C-24, C-28-source, C-29, C-30-source, C-31, C-37 -- C-28/C-30 registry halves BLOCKED_UNVERIFIED), GAP 25, DEFECT 10 (C-04, C-05, C-09, C-10, C-15, C-18, C-19, C-32, C-38, C-41; C-38 follows from C-32). The two herdr defects D-1 (release-before-publish) and the dispatch defect were inherited; D-2 (false-negative verify loop), D-5 (no tag assertion), D-6 (two changelog formats) and D-7 (doc/workflow permission drift) were not.

## 3. Runtime facts (all read-only, 2026-12-11T08:22Z)

| Check | Command | Result |
|---|---|---|
| Repo identity/default branch | `gh repo view darkrei08/pi-product-engineering --json nameWithOwner,defaultBranchRef,isPrivate` | public, `defaultBranchRef.name = dev` |
| Branches | `gh api repos/.../branches?per_page=100` | only `dev` @ `f15c8155549ac39b86fd59553fa1d847c8ba1439` |
| Tags / releases | `gh api .../tags`, `gh api .../releases` | both empty (exit 0, no rows) |
| Workflows registered | `gh api .../actions/workflows` | `Check` (active), `Release & Publish` (active) |
| Workflow runs | `gh api .../actions/runs?per_page=20` | 2 runs, both `Check`/`push`/`dev`/`completed`/`success` (2026-12-10T18:20:57Z, 18:34:07Z); zero publish runs (no tag ever pushed) |
| Protection `dev` | `gh api .../branches/dev/protection` | exit 1, `404 Branch not protected` |
| Protection `main` | `gh api .../branches/main/protection` | exit 1, `404 Branch not found` |
| Rulesets | `gh api .../rulesets` | `[]` |
| Labels | `gh label list --limit 100` | defaults + 4 triage labels; no `type:*`, no `enhancement` replacement set |
| npm existence | `npm view pi-product-engineering version` | exit 1, `E404 Not Found` -- package never created on the registry |
| Local clone identity | `git rev-parse HEAD` in `/root/git/personale/pi.dev/pi-product-engineering` | `f15c815...` == remote `dev` HEAD; `git status --porcelain` empty |
| Remote/local blob identity | `gh api .../contents/<path>?ref=dev` vs `git ls-tree HEAD` | SHA+size match for all 6 sampled files (`package.json` `a6aed80...`/628, `publish.yml` `869ad59...`/5997, `check.yml` `5423992...`/1702, `CONTRIBUTING.md` `feeace1...`/3330, `AGENTS.md` `065265f...`/15781, `CHANGELOG.md` `c353524...`/357) |
| Containment | `git log origin/dev..origin/main` | exit 128, unknown revision (no `main`) |

Category R for this table (runtime `gh`/npm state at audit time); confidence high. Limitation: a protection ruleset added after 08:22Z, or a tag pushed after it, is outside this snapshot.

## 4. Verification runs performed (temp copy only, nothing published)

Temp copy: `git archive HEAD | tar -x -C $TMP` from the local clone (tracked tree only, symlinks preserved as symlinks). Node `v22.23.4`, npm `12.2.3` on the host.

| # | Command (in $TMP unless noted) | Exit | Result |
|---|---|---|---|
| V-1 | `npm pack --dry-run --json` | 0 | `pi-product-engineering@0.1.0`, 9 files, size 13169, unpacked 31838, shasum `52743da5...`; files = `package.json`, `README.md`, `CHANGELOG.md`, `AGENTS.md`, `CONTRIBUTING.md`, `REVIEW_RULES.md`, `docs/agents/*.md` (3) |
| V-2 | `npm pack --pack-destination $TMP/out` | 0 | `pi-product-engineering-0.1.0.tgz` produced in the temp copy only |
| V-3 | `tar -tzf <tarball>` then `tar -xzf` into empty `$TMP/smoke` | 0 / 0 | 9 paths listed and extracted (`package/...`); no code file exists in the tarball |
| V-4 | `node -e "require(package.json); assert version"` on extracted tarball | 0 | `name=pi-product-engineering version=0.1.0 main=NONE pi=NONE` -- **there is no entrypoint to import or run**, so an install+smoke-import test cannot pass today; this is the C-19 finding made concrete |
| V-5 | `python3 -c yaml.safe_load` on both workflows + `.ai/manifest.yml` | 0 | `yaml-ok` (syntax valid; GitHub also accepted them -- Check runs succeeded, section 3) |
| V-6 | `test -e $TMP/.gga` in the standalone temp copy | fail (dangling) | `.gga -> ../pi-dotenv/agents/gga-pi/profiles/reviewer.gga` does not resolve outside the sibling layout; same for `agents/gga-pi` |
| V-7 | `git diff --check HEAD` in the PE clone | 0 | tracked tree clean |
| V-8 | `npm install <tarball>` into empty dir | BLOCKED (not run) | Local supply-chain guard blocks mutating npm installs in this harness (pnpm/Bun policy); V-3/V-4 are the recorded substitute. No network fetch of the package occurred |
| V-9 | `git diff --check` in the `eahg-03` worktree on this report (pre-commit, 2026-12-11) | 0 | No whitespace errors in the audit change itself; GGA pre-commit gate ran on the commit attempt (first attempt FAILED on 4 findings, all fixed in this text: row totals, this check, registry-probe logic in F-1, `--verify-tag` scope) |

Not run, with reasons: `npm test` (no test script exists -- `package.json` has no `scripts` block at all); any publish/tag/release command (out of scope, unauthorised); `npm trust list` / trusted-publisher inspection (needs npm account access, section 5); cross-platform container matrix (no scripts/installers/entrypoints exist to exercise -- C-22 conditional not yet triggered).

## 5. BLOCKED_UNVERIFIED

1. **npm trusted-publisher registration (C-28/C-30 registry half, C-35).** Whether the (not-yet-created) npm package has a Trusted Publisher configured for owner `darkrei08`, repo `pi-product-engineering`, workflow `publish.yml`, environment `npm-publish` is not readable without npm account access (`npm trust list` needs auth). The package returns `E404`, so no registration can exist yet; the first publish requires the C-35 bootstrap by a human with the npm account. Never invent its state.
2. **Publish-workflow end-to-end behaviour.** Zero publish runs exist (no tag ever pushed), so ordering/skip/registry-probe behaviour is scored from source only. A first real tag run is the only proof, and it is also the moment D-1 (release-before-publish) would fire -- which is why the section 6 workflow fix should land before the first tag.
3. **Maintainer intent for `main`.** Whether `main` is planned-but-not-created or deliberately deferred is not stated in `.ai/` or docs; C-01..C-05 fixes assume the contract wins (create `main`). If the operator decides PE is `dev`-only until first release, that decision must be recorded as an ADR and C-01..C-05 rescored as an explicit contract exception -- this audit does not make that call.
4. **`npm install` tarball smoke.** Blocked by the harness supply-chain guard (V-8); extraction-level smoke (V-3/V-4) stands in, and with no entrypoint there is nothing deeper to prove today.

## 6. Prepared fix specification (per gap, one reviewable unit each)

Unit order matters: **F-1 before the first tag** (workflow defects fire on first use), then F-2/F-3. Each unit is independently reviewable; file-level edits are exact. Downstream: F-1 -> EAHG-04, F-2 -> EAHG-12/EAHG-03, F-3 -> EAHG-04/EAHG-10, F-4 -> EAHG-12.

### F-1 -- `publish.yml`: remove dispatch, publish-before-release, registry probe, artifact verification (C-09, C-10, C-25, C-27, C-32, C-33, C-34, C-38, C-39, C-40, C-41, C-43, C-44)

Edit only `.github/workflows/publish.yml` (+ the one wrong sentence in `CONTRIBUTING.md:50`):

1. Delete the `workflow_dispatch` trigger and `inputs.tag` block (lines 15-20); delete the `INPUT_TAG` resolution branch (lines 60-71) so `TAG` derives only from `GITHUB_REF`. Checkout `ref:` (line 39) becomes the default tag checkout (drop the expression, keep `fetch-depth: 0`), and add `persist-credentials: false` (C-43).
2. At the top of `Resolve Release Tag & Version`, add the strict-shape assertion before equality: `[[ "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]` or exit 1 (C-25). Keep the existing equality (`:72-75`) and HEAD==tag-commit (`:82-85`) checks.
3. Move the `Publish to npm` step above release creation, and restructure it into three steps:
   a. **Registry probe** (C-41): `npm ping` first; non-zero exit -> distinct failure message `registry unavailable`, exit 1, publish never attempted. Ping success alone is not sufficient: step b must classify the exact-version lookup by error code -- npm exits non-zero with `E404` in stderr when the version does not exist (the only "unpublished" signal), while any other failure (network, auth, 5xx, timeout) aborts with the same distinct `registry unavailable` failure. Never publish on "view failed for an unknown reason" (C-41).
   b. **Skip-or-publish**: exact-version `npm view "$PACKAGE@$VERSION" version` classified as in 3a -> `E404` means unpublished: `npm publish --access public --provenance` (unchanged flags); found means already published: echo skip and set `published=already`; any other error aborts before publish.
   c. **Verify artifact** (C-39/C-40): `npm view "$PACKAGE@$VERSION" gitHead version --json`; assert version == `$VERSION` and `gitHead` == `TAG_SHA` from the resolve step (pass via step outputs); on mismatch exit 1 before any release step. No curl-retry loop (that was herdr D-2); registry metadata is immediate. If a tarball-download check is kept, bound it (max 5 tries) and report `VERIFIED`/`UNVERIFIED` in the summary without failing an otherwise-good publish on propagation delay alone.
4. Move `Ensure GitHub Release` after step 3, add `--verify-tag` to `gh release create` only (`gh release edit` accepts no `--verify-tag`; its guard is the preceding successful `gh release view` at `publish.yml:137`, i.e. edit only ever runs on an existing release for a tag that exists) (C-27/C-34; the `view`-then-create/edit shape stays).
5. Changelog fallback (C-33): when the extracted section is empty, prepend `<!-- fallback: no CHANGELOG.md section for this version -->` to the notes file so the fallback is marked in the release body, or fail the release step -- pick fail-loudly for a `vX.Y.Z` tag (contract preference) and document it in F-3.
6. Pin actions by full SHA (C-44) for `actions/checkout` and `actions/setup-node` in this workflow (the publish job holds `id-token: write`); record the resolved SHAs in the PR body with the upstream tag each was taken from.
7. `CONTRIBUTING.md:50`: rewrite the publication-flow sentence to the new order (gate -> publish -> verify -> release) and delete "creates/updates the GitHub Release from CHANGELOG.md, and publishes" ordering.

Acceptance: `python3 yaml.safe_load` clean; `npm pack --dry-run` still exit 0 locally; a dry `act`-style local rehearsal is optional -- the real proof is the first tag run, which must show steps in order probe -> publish -> verify -> release (this is stated, not silently assumed; C-38 recovery for a failure between 3b and 4 is "re-run the same tag: probe finds the version, verify passes, release is created", documented in F-3).

### F-2 -- Branch model + protection + machine-readable policy (C-01..C-05, C-07, C-11, C-12, C-13, C-23, C-26)

Host actions (maintainer, one-time) + repo files:

1. Create `main` from current `dev` (`git switch -c main origin/dev && git push -u origin main`), then set branch protection on both `dev` and `main`: required contexts = the F-3 check names, `enforce_admins` decided explicitly and recorded in F-3's `docs/releasing.md`, force-push and deletion forbidden. Verify with the same two `gh api .../branches/<b>/protection` calls used in section 3 (expect 200 with the contexts, not 404).
2. Add `.github/pr-contract.json` (modeled on herdr's): `baseBranch: dev`, branch pattern `type/short-description`, `gate.commands` = the F-3 identical local/CI list, `evidence.required` = [linked issue, gate commands with exit codes, commands not run + reason, pending-validation statement], `labels` = exactly-one-`type:*` rule, `ready-for-agent` semantics, review config (GGA local; CI reviewer deferred per C-14 note). `CONTRIBUTING.md` gains one line naming it the tie-breaker over prose (C-12).
3. Create the missing labels via `gh label create` (host action, recorded in the PR): `type:feat`, `type:fix`, `type:docs`, `type:chore`, `type:refactor`, `type:test` (match `CONTRIBUTING.md:9` prefixes). No code change.
4. Add `.github/ISSUE_TEMPLATE/bug.md` and `scope.md`, `.github/CODEOWNERS` (`* @darkrei08`), and `LICENSE` (MIT text matching `package.json:6`). Add the tag-immutability + annotated-tag + version/changelog-on-`dev` rules (`CONTRIBUTING.md` Release ownership paragraph, C-07/C-23/C-26) -- three sentences, no new files.
5. `CONTRIBUTING.md` PR section: add an explicit "Linked issue: #N" line and "exit code per command" to the template checklist (C-11); mirror the same two fields in `.github/pull_request_template.md` (replace the HTML-comment prompts at lines 3-11 with labelled fields).

### F-3 -- `check.yml` 3-OS + packaging gate + identical local gate + `docs/releasing.md` (C-18, C-19, C-20, C-21, C-22, C-35, C-42)

1. `check.yml`: matrix `os: [ubuntu-latest, macos-latest, windows-latest]`, job id such that contexts read `test (<os>-latest)` (C-18 context naming), Node pinned to one version shared with publish (pick 22, matching `engines`; delete the 24). Steps per OS: checkout (`persist-credentials: false` stays), `git diff --check`, Node setup, then the packaging gate.
2. Packaging gate (C-19), replaces bare `npm pack --dry-run` (`check.yml:57`): `npm pack --dry-run` clean, then `npm pack`, then install the tarball into an empty temp dir and exercise the declared entrypoint. **Blocked today**: `package.json` declares no entrypoint (V-4). The gate lands in the same change that first adds a runtime entry (extension/CLI/skill loader); until then the honest interim is pack+extract+assert-manifest (what V-1..V-4 did), with the install+exercise step added by that stack PR -- the workflow comment must say exactly that, not claim a gate that cannot run.
3. Identical local gate (C-21): `CONTRIBUTING.md:19-22` and `pr-contract.json` `gate.commands` become the one list CI runs, with the same command text in both places: `git fetch origin dev && git diff --check origin/dev...HEAD` (three-dot, so it checks committed PR changes against the merge-base -- a bare `git diff --check` would check only uncommitted changes and is not acceptable in either place), `npm pack --dry-run`, + test command when a suite lands. In CI the same two commands run after `fetch-depth: 0` checkout plus an explicit `git fetch origin dev` step. Test-count guard (C-20) lands with the first suite: a baseline-count assertion in the test runner (herdr `scripts/test-all.mjs` pattern), noted as future work in the workflow comment until then.
4. New `docs/releasing.md` (C-35, C-38, C-42): bootstrap sequence (`npm pack --dry-run` -> `npm publish --access public` -> `npm view` -> `npm trust github --file publish.yml --repo darkrei08/pi-product-engineering --allow-publish --environment npm-publish`, one-time, requires npm account -- human step, section 5 item 1); normal release (bump+changelog on `dev`, gate, containment assert `git log origin/dev..origin/main` empty + `git diff --quiet`, FF/`--no-ff`+back-merge per C-02/C-03, annotated tag); protection audit commands (the section 3 API calls); recovery table (a) published/no-release -> re-run tag workflow, release step completes it; (b) release/no-artifact -> unreachable after F-1, if seen delete the release or publish the version, decision recorded in `.ai/decisions/`; (c) tag with red gate -> fix forward with a new patch version, never move the tag.
5. `publish.yml` gate step (`:54-55`) mirrors the new Check steps (same commands minus the matrix) so publish re-verifies locally-identical gates (contract section 8 item 4).

### F-4 -- Package manifest honesty + GGA portability (C-15, C-19-prereq, C-36 remainder, Pi manifest)

1. `package.json`: either (a) remove `pi`/`pi-package` keywords until a Pi surface exists, or (b) when the first extension/skill lands, add the `pi` block (`extensions`/`skills` paths) and a `main` entrypoint so the F-3 packaging gate has something to exercise. Until one lands, the tarball is docs-only and must be described as such in `README.md` (currently accurate -- keep). Decision recorded as an ADR in `.ai/decisions/` when (b) happens.
2. `.gga`/`agents/gga-pi`: replace the sibling symlinks with a self-contained `.gga` regular file (the `.ai/todo.md:11` payoff already chosen there), or keep symlinks and accept "GGA requires the `pi.dev` sibling layout" as a documented precondition in `CONTRIBUTING.md` -- choose one; today the precondition is undocumented for fresh clones (C-15).
3. `AGENTS.md` copied-global drift: delete or fix the `docs/resource-discipline.md` / `agents/LINKING.md` references that do not exist in this repo.
4. C-14 (CI reviewer) stays deferred per contract section 9; record the deferral in `REVIEW_RULES.md` so the gap is a decision, not an oversight.

## 7. Difference table vs siblings (ticket acceptance)

| Dimension | pi-herdr-orchestration | pi-model-fit | pi-product-engineering (`f15c815`) | Justification for PE's choice |
|---|---|---|---|---|
| Integration/release branches | `dev` + `main`, protected | `dev` used, `main` documented (wrong), unprotected | `dev` only, unprotected, default=`dev` | None yet -- scaffold predates the contract; fix is F-2, not a deliberate difference |
| Required CI | `Validate` 3-OS, required contexts | none | `Check`, ubuntu-only, packs only | Copied herdr's shape at reduced size before the contract existed; F-3 restores the matrix |
| Publish trigger | tag + dispatch (defect) | tag only | tag + dispatch (inherited defect) | Copied from herdr pre-contract; F-1 removes dispatch (model-fit was the contract winner, C-10) |
| Release vs publish order | release first (D-1) | publish first | release first (inherited D-1) | Copied herdr; F-1 adopts model-fit ordering |
| Provenance/environment | `--provenance`, no environment | no flag, `environment: npm-publish` | **both** flag and environment | Deliberate merge of the two winners (C-29 + C-30) -- the one place the scaffold improved on both parents |
| Changelog | `CHANGELOG.md` `## [x.y.z]` | `RELEASE_NOTES.md` `# vX.Y.Z` | `CHANGELOG.md` (herdr format) | Correct choice per C-24; extraction hardcoded to it |
| PR policy | `pr-contract.json` + templates + CODEOWNERS | prose + PR template | prose + PR template only | Partial copy; F-2 adds the machine-readable half |
| Local review | `.gga` + CI PR-Agent | `.gga` only | `.gga` symlink to sibling (dangles standalone) | Shared-profile pattern from the operator's other repos; portability debt recorded at `.ai/todo.md:11`, fix in F-4 |
| Memory suite | scripts-driven bootstrap | `.ai/` kit | `.ai/` kit + `.engram` chunks committed | Kit adopted wholesale; out of contract scope except C-36's explicit "not a default" note -- PE carries it because the operator's repos all do |
| Package surface | code + skills + extensions | code + skill | docs only, no `pi` block, no entrypoint | No product defined (`.ai/CONTEXT.md:5`); keywords claim more than the tarball ships (F-4) |

## 8. Skills and capabilities used

- `pi-data-search` stack (`exa`/`web_search`/`rich_fetch`): **not used** -- stated per brief. No online-upstream claim needed verification; every fact above is `gh`/source/runtime evidence at a pinned SHA, and the contract (EAHG-02) already carries the upstream-verified practices.
- `gh`: all GitHub state (repo, branches, protection, rulesets, workflows, runs, labels, tags, releases, contents blobs).
- `git` (read-only on the existing clone): `rev-parse`, `ls-tree`, `archive`, `diff --check`, `ls-files`.
- `npm pack` (temp copy only, V-1/V-2), `tar`, `node`, `python3` YAML: section 4.
- `sqz compress`: used in the parent session for long shell output; no finding depends on it.
