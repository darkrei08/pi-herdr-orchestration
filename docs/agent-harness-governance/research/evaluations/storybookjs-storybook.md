# EAHG-09 evaluation: storybookjs/storybook

## Header block

| Field | Value |
| --- | --- |
| Candidate identity | `storybookjs/storybook` — https://github.com/storybookjs/storybook `[source]`; published package `storybook` (registry `storybook@11.0.5`, `repository.url` `https://github.com/storybookjs/storybook.git`) `[source]`; monorepo root package `@storybook/root` (private) `[source]` |
| Pinned revision | Default branch `next` HEAD `b54c4377da508ecb861e424bceba5e18042117f2` (committer `2026-12-11T10:16:39Z`, "Merge pull request #38210") `[source]`; verified unchanged at `2026-12-11T11:19:07Z` `[runtime]` |
| Observation window | `2026-12-11T11:16:45Z` to `2026-12-11T11:19:07Z` UTC `[runtime]` |
| Report ticket | #324 (`darkrei08/pi-herdr-orchestration`) |
| Prior coverage | None dedicated. EAHG-08 filing search found only #308 `[doc]` (ticket #324 Evidence); EAHG-12 s3.2 records the candidate as pending this ticket, path GAP, proposed owner `pi-product-engineering` `[doc]` |
| Online tools used | `gh` (authenticated) — all GitHub state `[source]`; npm registry view-only (`npm view`) `[source]`; `exa` / `web_search` / `rich_fetch` — not used, no claim depends on them. Failures recorded: `npm view storybook time` returned `{}` for the probed keys `[runtime]`; the EAHG-09 template file is not yet on `dev` (`gh api .../contents/...eahg-09-benchmark.md?ref=dev` → 404, exit 1) `[runtime]`, so the template was read from the EAHG-09 worktree file and is embedded by reference below, not forked |
| Authorizations in force | Install / execute / configure: **no**. Read-only research only (`gh` + npm registry views, pinned-source sampling). No clone was needed; no candidate code was installed or run |
| Report path note | Brief path for this evaluation is `docs/agent-harness-governance/research/evaluations/storybookjs-storybook.md`; ticket #324 Expected deliverables name `research/repositories/storybookjs-storybook.md`. Brief path wins (same discrepancy recorded for #322); EAHG-13 registry owner confirms the canonical home when both land |

Host for all `[runtime]` / `[local-benchmark]` rows: `Linux herdr 7.0.14-30-pve #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`, 38,512 MB RAM total / 11,996 MB available (`free -m`, 2026-12-11T11:16Z), Node `v22.23.4`, npm `12.2.3`, gh `2.46.0` `[runtime]`.

## S1. Purpose

Storybook is a frontend workshop for building UI components and pages in isolation, with documentation and testing of those components `[doc]` (repo description: "industry standard workshop for building, documenting, and testing UI components in isolation"; README: "Build, test & document components"). Ecosystem problem it would solve: this harness has design-mockup skills and page browsing but no versioned catalog that renders a target web repo's real components in isolation for development and visual review (S5).

## S2. Architecture

Bounded sampling only (the monorepo was not crawled, per brief). What the pin shows:

- Monorepo root package `@storybook/root`, `private: true`, `packageManager: yarn@4.18.0`, workspaces present `[source]` (`package.json` at pin, sampled fields).
- `code/core/package.json`: published package name `storybook`, `bin: ./dist/bin/dispatcher.js`, version `11.1.0-alpha.0` on branch `next`, MIT, 5 runtime dependencies / 143 devDependencies in that manifest `[source]`.
- `code/` layout at pin: `core`, `addons`, `builders`, `frameworks`, `renderers`, `presets`, `lib`, `sandbox`, `e2e-internal`, `e2e-sandbox` `[source]` (directory listing).
- `code/frameworks/` at pin lists 16 framework packages including `react-vite`, `nextjs`, `nextjs-vite`, `vue3-vite`, `angular`, `svelte`, `sveltekit`, `tanstack-react`, `web-components-vite` `[source]`.
- `code/addons/` contains `mcp`, `docs`, `a11y` (sampled by name filter) `[source]`.
- Runtime model, from README `[doc]`: installed per target project; the MCP addon "serves the same tools from your dev server"; Chromatic can publish a hosted MCP server at `https://<branch>--<app-id>.chromatic.com/mcp`. Data flow: target-repo component source + stories → Storybook dev server in the target repo → browser and/or agent CLI/MCP tools. Exact dev-server port and asset pipeline at the pin: `BLOCKED_UNVERIFIED` (not enumerated in this bounded sample).

## S3. Pinned source and commits

| Item | Value | Tag |
| --- | --- | --- |
| Default branch | `next` (read from `gh repo view`, never assumed) | `[source]` |
| HEAD SHA | `b54c4377da508ecb861e424bceba5e18042117f2`, `2026-12-11T10:16:39Z` | `[source]` |
| Latest GitHub release | `v11.0.4`, published `2026-12-10T14:12:06Z` | `[source]` |
| Last 5 releases (tag, date) | `v11.0.4` 2026-12-10; `v11.0.3` 2026-12-07; `v11.0.2` 2026-12-03; `v11.0.1` 2026-12-02; `v11.1.0-alpha.0` 2026-12-01 | `[source]` |
| Registry package | `storybook@11.0.5`, license `MIT`, tarball `https://registry.npmjs.org/storybook/-/storybook-11.0.5.tgz`, unpacked size 16,163,548 B, 313 files | `[source]` |
| Core manifest at pin | `code/core/package.json` name `storybook`, version `11.1.0-alpha.0` | `[source]` |

Discrepancies recorded, not resolved by assertion: (1) npm `11.0.5` is ahead of the latest GitHub release tag `v11.0.4` at observation time `[source]`; (2) the `next`-branch core manifest is a prerelease line (`11.1.0-alpha.0`) ahead of both `[source]`. Root manifest has no version (private monorepo root) `[source]`. Repo `diskUsage` 1,170,667 KB via `gh` `[source]` (display scale only; the monorepo was deliberately not cloned or crawled).

## S4. Integration points

No Pi-package surface was found in the bounded sample: root `package.json` sampled fields are a private Yarn workspaces monorepo (`@storybook/root`), and `storybook` is not on this host's PATH (`command -v storybook` → exit 1) `[source]` / `[runtime]`. Integration, if ever adopted, is per **target web repo**, not in this harness repo:

| Surface | Where it lands | Incumbent beside / replacing |
| --- | --- | --- |
| Dev dependencies `storybook` + framework package (e.g. from the 16 in S2) | Target repo `package.json` + lockfile `[doc]` (install command in S10) | None — target repo's own app deps |
| `.storybook/` config + stories files | Target repo, beside component source `[doc]` | None today (no catalog in any sampled target) |
| CLI `storybook tools docs list|show`, `stories changed`, `test run`, `review create` | Target repo `node_modules/.bin` `[doc]` (README AI table) | Manual component inspection + BrowserOS neo page viewing (S5) |
| MCP addon serving the same tools from the dev server | Agent MCP registration would point at the target repo dev server `[doc]`; loopback only if the dev server is local | `browseros-neo` MCP pattern (EAHG-05 s1.5: HTTP loopback `9010`, LOADED) |
| Agent skills written into the target repo | `npx storybook automigrate skills` `[doc]` | `gentle-design` / `gentle-ui-design` skill cluster (S5, S7 conflict) |

## S5. Same-problem incumbents

Explicit statement (ticket #324 requirement): **no installed visual-component catalog or story runner exists on this host** `[independent-measurement]`. Evidence: `command -v storybook` exit 1 `[runtime]` (2026-12-11T11:18Z); EAHG-12 s3.2 marks "UI/UX + Storybook" path `GAP` with proposed owner `pi-product-engineering` `[doc]`; no row in the EAHG-05 inventory (8 MCP servers, s1.5) provides component isolation/cataloging `[source]`.

Adjacent incumbents (same neighbourhood, different problem — baseline for S13 is the manual procedure, per EAHG-09 s4.3):

| Adjacent incumbent | State | Tag |
| --- | --- | --- |
| `gentle-design` (`design`) + `gentle-ui-design` skills | Package skills in `gentle-pi` set (EAHG-05 s1.8) | `[source]` |
| Design-skill cluster `impeccable` / `design-taste-frontend` / `phantom-ui` | Installed skills; duplicate cluster noted at EAHG-12 s3.2 | `[doc]` |
| `browseros-neo` MCP | LOADED, connected, HTTP `127.0.0.1:9010` (EAHG-05 s1.5) — views live pages, does not catalog components | `[source]` |
| `visual-designer` (3 skills) / `product-designer` (4 skills) roles | Role allowlists (EAHG-05 s1.9); no Storybook surface in any role | `[source]` |

Manual procedure today: a design artifact is produced as HTML under `design/<slug>/` and opened on the canvas/browser for review; there is no component-isolation procedure to time. Per EAHG-09 s4.5 ("No incumbent and no manual procedure to time" → waived, classification capped at `WATCH`), S13 records the waiver for candidate runtime plus metadata-level measurements.

## S6. Unique advantage

Falsifiable form: a target web repo that installs Storybook can render each real component in isolation with its docs and story tests, and an agent can enumerate components, show props/usage, list stories changed by uncommitted diffs, run story tests, and create a review via `storybook tools` CLI or the MCP addon `[doc]` (README.md AI section at pin; the `code/addons/mcp` directory exists at pin `[source]`). No adjacent incumbent in S5 provides that: `gentle-design` produces mockup directions, `browseros-neo` views pages as rendered, neither binds a versioned catalog to target-repo component source `[doc]` / `[independent-measurement]` (S5). The agent-tooling part is an `[upstream-claim]` until a pilot runs it locally (S13); the framework/addon breadth in S2 is `[source]`. Marketing breadth ("industry standard", repo description) is recorded as `[upstream-claim]` and counts for nothing in S14.

## S7. Cascade and conflict risks

| Risk | Collides with | Evidence |
| --- | --- | --- |
| Skills written into the target repo by `npx storybook automigrate skills` create a second, candidate-owned skill surface beside the already-duplicated design-skill cluster | `gentle-design` / `gentle-ui-design` / `impeccable` cluster; future PE skill ownership (S12) | `[doc]` README command; `[doc]` EAHG-12 s3.2 duplicate-cluster note |
| A Storybook dev server per target repo is a second long-running HTTP surface beside the target app's own dev server and BrowserOS neo viewing | Target repo dev workflow; port allocation per repo | `[doc]` MCP addon "serves … from your dev server"; exact port `BLOCKED_UNVERIFIED` (S2) |
| `.storybook/` config + stories become a competing component-documentation surface beside any target-repo docs system and `design/<slug>/` artifacts | Target repo docs; gentle-design canvas flow | `[doc]` (S4 surfaces); no target repo sampled |
| Pi event-handler cascade (`session_start`, `tool_execution_end`, EAHG-05 s8): none found — candidate is not a Pi extension in the bounded sample | — (no collision claimed) | `[source]` root manifest sampled (S4); absence beyond the sample is `BLOCKED_UNVERIFIED` |

## S8. Security, privacy, and supply-chain

- License is MIT in metadata, LICENSE file, registry, and core manifest (S9) `[source]` — reuse grant is clear at the pin.
- Published meta-package `storybook@11.0.5`: `npm view storybook scripts --json` returned no output (no install scripts on the meta-package) `[source]`; runtime dependencies are exactly 5 (`esbuild`, `oxc-parser`, `oxc-resolver`, `@storybook/icons`, `@storybook/global`) `[source]`. The monorepo root manifest does declare a `postinstall` script `[source]`, but that is the candidate's own dev root, not the consumer install path.
- Consumer install adds the chosen framework package and addons to the target lockfile; their install scripts, native binaries, and telemetry are `BLOCKED_UNVERIFIED` — not enumerated, because no framework is pinned by any target today (S12 precondition 5).
- Network endpoints: dev server is local to the target repo `[doc]`; the hosted alternative contacts `https://<branch>--<app-id>.chromatic.com/mcp` `[doc]` (README). Credential surface for Chromatic: `BLOCKED_UNVERIFIED` (names only would be required before any pilot; nothing was contacted).
- Provenance: registry tarball `storybook-11.0.5.tgz` with `dist.unpackedSize` recorded (S3) `[source]`; consumer install would be lockfile-pinned in the target repo, never a floating `latest` in CI. Update channel = npm registry `[source]`.

## S9. Maturity and license

License agrees everywhere checked: `gh repo view --json licenseInfo` → `mit` / "MIT License" `[source]`; LICENSE file at pin begins "The MIT License (MIT) — Copyright (c) 2024 Storybook" `[source]`; npm `storybook` license `MIT` `[source]`; `code/core/package.json` license `MIT` `[source]`. No disagreement to record.

Maintenance signals `[source]` (`gh repo view` / `gh api`, 2026-12-11T11:16Z): created `2016-03-18T04:23:44Z`; not archived, not a fork; pushed `2026-12-11T10:52:56Z`; latest release `v11.0.4` 2026-12-10 with patch releases on 2026-12-02, 12-03, 12-07, 12-10 (S3 cadence); `open_issues_count` 1882 per API (this count includes pull requests — recorded with that caveat, not as an issue-quality signal). Primary language TypeScript `[source]`. Stars 91,962 / forks 10,595 recorded as display metadata only; no part of S14 cites them.

## S10. Install, runtime, and context costs

| Cost | Value | Tag |
| --- | --- | --- |
| Consumer install path | `npm create storybook@latest` at an existing project root; agent skills via `npx storybook automigrate skills` | `[doc]` README Getting Started / AI sections at pin |
| Meta-package disk | 16,163,548 B unpacked, 313 files (`storybook@11.0.5`) | `[source]` registry |
| Full consumer install (framework + builders + addons) | `BLOCKED_UNVERIFIED` — depends on the framework a future target pins (16 candidates, S2); measuring it requires an install, which is not authorized | — |
| Repository scale | `diskUsage` 1,170,667 KB | `[source]` `gh` (why this evaluation sampled metadata instead of cloning) |
| Resident processes / RSS / cold-start | `BLOCKED_UNVERIFIED` — candidate was not installed or executed | — |
| Token overhead | 0 tokens injected under this report's use (no surface installed, S4); executed `storybook tools` output cost `BLOCKED_UNVERIFIED` | `[source]` / — |
| Platform prerequisites | A Node.js web target repo; exact Node range `BLOCKED_UNVERIFIED` (root `engines` absent in sampled manifest `[source]`; framework manifests not sampled) | — |

## S11. Workflow stages

Would serve the **specialist UI/UX path** (EAHG-12 s3.2, currently `GAP`): between implement and verify for a web target, as the visual component review stage — a developer/visual-designer role would invoke it inside a future `pi-product-engineering` web workflow `[doc]`. No such stage exists in the current lifecycle today: PE is scaffold-only with no workflow skill (EAHG-12 s3 preamble) `[doc]`, and no role in EAHG-05 s1.9 carries a Storybook surface `[source]`. Serving no live stage today is exactly why S14 is not `ADOPT`; the named future stage is why it is not `REJECT`.

## S12. Candidate owner

Proposed single owner: **`pi-product-engineering`** (EAHG-12 s3.2 table and U10; "accountable once its workflow content lands", EAHG-12 s3 preamble) `[doc]`. Sub-owner (exact package/skill inside PE that would invoke Storybook): `BLOCKED_UNVERIFIED` — no PE workflow content exists to name one in `[doc]`. This blocks `ADOPT`/`INTEGRATE` per EAHG-09 s2.S12 and is a named adoption precondition in S14, not a reason to reject the candidate.

## S13. Benchmark method and results

Waiver first: candidate **runtime** benchmark is waived per EAHG-09 s4.5 — installation is not authorized for this research ticket, and there is no PE web target or manual component-isolation procedure to pair against (S5; s4.5 caps the classification at `WATCH` in this situation). No candidate runtime number is claimed anywhere in this report. What was run: deterministic metadata-level microbenchmarks plus one incumbent-side CLI timing, labelled as such (same pattern as EAHG-09 section 6 and the #322 evaluation).

Reproducibility fields (all runs): host and versions in the header block `[runtime]`; working directory `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-324` `[runtime]`; candidate pin `b54c4377da508ecb861e424bceba5e18042117f2` `[source]`; incumbent `pi` 1.8.0 `[runtime]`; method `python3` `subprocess` + `time.perf_counter()`, per-run UTC start timestamps, timeouts 20 s (metadata/npm) and 60 s (local CLI) per s4.4; max 5 runs per metric. RSS via `ru_maxrss` is a cumulative-max across children (36,768 KB after candidate-metadata runs; 98,336 KB ceiling after incumbent runs; 208,524 KB after the npm run) — recorded as an upper bound only, per the EAHG-09 section 6 caveat `[local-benchmark]`. Raw timing log: `/tmp/eahg324_measure.py` output retained on this host (session artifact, not committed) `[runtime]`.

| # | Metric | Exact command | Runs (ms) | Exits | Median (ok) | Category |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Candidate metadata fetch (network path only — NOT candidate runtime) | `gh api repos/storybookjs/storybook --jq .full_name` x5, timeout 20 s, starts 11:18:09Z–11:18:12Z | 731.1, 725.6, 707.3, 700.3, 787.4 | 0,0,0,0,0 | 725.6 ms (min 700.3) | `[local-benchmark]` |
| 2 | Incumbent cold start (incumbent-side only) | `pi --version` x5, timeout 60 s, starts 11:18:13Z–11:18:16Z, output `1.8.0` | 650.6, 999.3, 608.1, 674.6, 672.6 | 0,0,0,0,0 | 672.6 ms (min 608.1) | `[local-benchmark]` |
| 3 | Registry identity probe | `npm view storybook version license repository.url`, 1 run, timeout 20 s, start 11:18:17Z | 1691.2 | 0 (`11.0.5`, `MIT`) | n/a | `[local-benchmark]` |
| 4 | Absence probe (no incumbent install) | `command -v storybook`, 1 run | n/a | 1 (not on PATH) | n/a | `[local-benchmark]` |

Reading: rows 1–2 measure the evidence-fetch path and the installed incumbent's CLI start; they evidence that re-running this evaluation is cheap and reliable, not that the candidate beats anything. No candidate-vs-incumbent capability comparison is made or implied.

Exact proposed pilot commands, recorded **UNEXECUTED** (require the S14 preconditions): in a disposable clone of a named PE web target with install authorized — `npm create storybook@latest`, then time `npx storybook tools stories changed` and `npx storybook tools test run` (5 runs each, timeout 60 s, s4.4 fields), paired against the manual procedure timed the same way (open the changed component's design artifact + BrowserOS neo inspection, S5). Complexity metric (s4.2 #9) at this pin: repository `diskUsage` 1,170,667 KB `[source]`; meta-package 313 files / 5 dependencies `[source]`; full-tree file/LOC counts `BLOCKED_UNVERIFIED` (monorepo crawl explicitly out of scope).

## S14. Recommendation

**`WATCH`**

Deciding evidence:

- License clear and maintenance active at the pin (S9, `[source]`: MIT in metadata + LICENSE + registry + core manifest; releases 2026-12-02→12-10) — no disqualifying fact, so `REJECT` is not warranted.
- No incumbent proves or disproves value: S5 `[runtime]`/`[doc]` shows no installed component catalog and EAHG-12 s3.2 marks the path `GAP`; the unique capability in S6 is `[doc]`/`[upstream-claim]` for agent tooling, which protocol rule 2 (EAHG-09 s1) bars from supporting `ADOPT`/`INTEGRATE`/`REPLACE_EXISTING`, and S13 contains no candidate runtime measurement (waiver recorded per s4.5).
- No live stage or namable sub-owner today: S11/S12 `[doc]` (PE scaffold-only, sub-owner `BLOCKED_UNVERIFIED`) — the named missing prerequisite that defines `WATCH`.

Adoption preconditions (all required before any re-evaluation above `WATCH`):

1. A named PE web target repo exists (framework pinned from the S2 set) with component source Storybook would catalog.
2. `pi-product-engineering` is ratified as owner (EAHG-12 decision N02) and names the sub-owner package/skill that invokes Storybook (settles S12).
3. The PE UI/UX stage exists in writing, assigning surfaces per S4 (devDep + `.storybook/`, CLI vs MCP addon, skills file) against the gentle-design/BrowserOS neo incumbents (settles S7/S11).
4. Install is authorized for a disposable target pilot and the exact UNEXECUTED commands in S13 are run with full s4.4 fields, paired against the timed manual procedure.
5. At that pilot pin: framework/addon set frozen in the target lockfile, and the S8 `BLOCKED_UNVERIFIED` items (consumer install scripts, telemetry, dev-server port, Chromatic credentials if used) enumerated before any non-disposable use.
6. Version discrepancy resolved at the pilot pin: npm `11.0.5` vs GitHub release `v11.0.4` vs `next` core `11.1.0-alpha.0` (S3) — pilot pins one exact registry version, never `latest` in CI.

Re-evaluation trigger: precondition 1 lands (a PE web target + stage ticket, EAHG-12 U10), or the operator ratifies N02 naming PE owner for this path. Open questions for a human: (a) ratify `pi-product-engineering` as owner now or leave the path unassigned (EAHG-12 N02)? (b) canonical report home: `evaluations/` (this file) vs `repositories/` (ticket #324 text) — EAHG-13 registry owner to confirm. This section records proposals separately from approved execution; nothing here authorizes installation.

## Findings

| # | Identity | Pinned revision | Source path / exact command | Category | Confidence | Limitations | Timestamp (UTC) | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | `storybookjs/storybook` identity + HEAD | `b54c4377da508ecb861e424bceba5e18042117f2` | `gh repo view storybookjs/storybook --json defaultBranchRef,...`; `gh api repos/storybookjs/storybook/commits/next --jq '.sha,.commit.committer.date'` exit 0 | `[source]` | high | Default branch re-read at 11:19:07Z, SHA unchanged | 2026-12-11T11:16Z | Header, S3 |
| F2 | License MIT, all sources agree | `b54c437` | `gh repo view ... --json licenseInfo` → `mit`; LICENSE via contents API at pin ("Copyright (c) 2024 Storybook"); `npm view storybook license` → `MIT`; `code/core/package.json` license `MIT` | `[source]` | high | LICENSE body read in full (21 lines, short file) | 2026-12-11T11:17Z | S9, S14 |
| F3 | Releases / registry skew | `v11.0.4` GH vs `11.0.5` npm vs `11.1.0-alpha.0` core@`next` | `gh api .../releases/latest`; `npm view storybook version dist.tarball dist.unpackedSize dist.fileCount`; contents API `code/core/package.json` | `[source]` | high | Cause of skew not asserted; `npm view time` probe returned `{}` | 2026-12-11T11:18Z | S3, S10, S14 precond. 6 |
| F4 | Bounded architecture sample | `b54c437` | Root `package.json` + `code/` + `code/frameworks/` + `code/addons` listings via contents API; README AI/Getting-Started sections | `[source]` / `[doc]` | high for listings; medium for runtime model | Addons sampled by name (mcp/docs/a11y), not enumerated; dev-server port not sampled | 2026-12-11T11:17Z | S2, S4, S6 |
| F5 | No incumbent catalog; adjacent incumbents | host Pi 1.8.0 | `command -v storybook` exit 1; EAHG-05 s1.5/s1.8/s1.9; EAHG-12 s3.2 | `[runtime]` / `[source]` / `[doc]` | high | Absence is host-local at observation time; PATH only, not every node_modules | 2026-12-11T11:18Z | S5, S13 waiver |
| F6 | Metadata + incumbent timings | n/a (fetch path) | S13 rows 1–4 (`python3`, timeouts 20 s/60 s) | `[local-benchmark]` | medium | Network-path variance expected; RSS is cumulative-max upper bound | 2026-12-11T11:18Z | S13 |
| F7 | Published meta-package surface | `storybook@11.0.5` | `npm view storybook scripts --json` (no output); `npm view storybook dependencies --json` (5 deps) | `[source]` | high | Consumer framework/addon scripts not covered (no framework pinned) | 2026-12-11T11:18Z | S8, S10 |

## Gaps and BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| Candidate runtime cost (install size, cold/warm start, RSS, tokens) | Installation not authorized; no PE web target exists | Authorized disposable-target pilot; exact commands in S13 |
| Consumer install-script / telemetry / port surface | No framework pinned; bounded sample only | Enumerate at pilot pin (S14 precondition 5) before non-disposable use |
| Chromatic credential surface | Hosted MCP mentioned in README only; nothing contacted | Name keys (never values) at pilot design time, only if hosted MCP is chosen |
| PE sub-owner (package/skill) | PE has no workflow content yet (EAHG-12 s3) | EAHG-12 N02 ratification + PE stage ticket (S14 precondition 2) |
| Manual-procedure baseline timing | No component-isolation procedure exists today (S5) | Time design-artifact + BrowserOS procedure at pilot (S13) |
| EAHG-09 template merged pin | Template not on `dev` at observation (`gh` 404, header) | Re-pin report reference when #309 lands on `dev`; layout home (`evaluations/` vs `repositories/`) settled by EAHG-13 |

## Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Repository lint | `node scripts/lint.mjs` (in `eahg-324`) | 0 | `lint: 82 files clean` |
| Whitespace | `git diff --cached --check` | — | recorded at commit time below |
| GGA pre-commit gate | implicit on `git commit` | — | verdict reported by worker return, never `--no-verify` |
| Container test matrix | n/a | — | One Markdown report added; no script, installer, CLI entrypoint, or packaging path touched |

Work-unit record: repository `darkrei08/pi-herdr-orchestration`, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-324`, branch `research/eval-324-storybook`, base `bd17d61` (`origin/dev` at claim time), files in commit: one added file (`docs/agent-harness-governance/research/evaluations/storybookjs-storybook.md`), commit message `docs(research): evaluate storybookjs-storybook under EAHG-09 protocol`. The commit id is not recordable inside the commit it identifies; the worker return reports it and `git log` shows it. Publication state: local only. No push, merge, tag, release, issue edit, install, or configuration change was performed.

Acceptance criteria for #324, self-assessment: (1) all 14 sections present — yes, with `BLOCKED_UNVERIFIED` + settlement path where evidence is absent; (2) exactly one classification (`WATCH`) with deciding evidence by section and tag — S14; (3) S13 waiver with reason and evidence plus metadata-level measurements — yes; (4) license from metadata AND LICENSE file at pin — S9/F2, sources agree; (5) online tools actually used listed with failures — header block.
