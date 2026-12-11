# EAHG-09 evaluation: benjitaylor/skills (Stageshow)

| Field | Value |
| --- | --- |
| Candidate identity | `benjitaylor/skills` — https://github.com/benjitaylor/skills ; registry package name: **none published by the candidate** — `stageshow/package.json` is `"private": true` at the pin `[source]` |
| Pinned revision | `299140fafd08df55a9c234e610c3f64af3f45531` (default branch `main` HEAD) + observed 2026-12-11T10:44Z–10:47Z `[source]` |
| Report ticket | #320 `Evaluate benjitaylor/skills under the EAHG-09 protocol` |
| Prior coverage | none dedicated. EAHG-08 #308 register row only; the #320 filing spot-check (existence only) is superseded by this report `[independent-measurement]` |
| Online tools used | `gh` (authenticated, all GitHub state), `npm view` (registry view only, one call). `exa` / `web_search` / `rich_fetch`: not used; no claim depends on them `[runtime]` |
| Authorizations in force | Install / execute / configure: **no**. No candidate code was installed or run; no clone was kept; no push, merge, tag, or issue edit `[runtime]` |
| Template | EAHG-09 #309, `docs/agent-harness-governance/research/eahg-09-benchmark.md` §§2, 4 (sections embedded by reference, not restated) |
| Path note | Ticket #320 names `research/repositories/benjitaylor-skills.md`; this report lands at `research/evaluations/benjitaylor-skills.md` per the executing brief. Layout owner (EAHG-13) to reconcile `[doc]` |

## S1. Purpose

Upstream claim: "Skills I use with coding agents for design and motion work" — one skill, **Stageshow**: make faux product UI that looks like the real product (stills, feature cards, cursor demos, bento grids) in React `[doc]` (`README.md` at pin). The plural repo description ("Skills for AI coding agents.") overstates the contents: the tree contains exactly one skill folder `[source]` (S3). Local problem in this ecosystem's terms: no installed skill ships a copyable React faux-UI kit plus an automated filming/verification gate for marketing illustrations `[source]` (S5).

## S2. Architecture

- One Pi-style skill folder: `stageshow/SKILL.md` (frontmatter `name: stageshow`, `version: 1.1.1`) with 15 reference docs under `stageshow/references/` `[source]`.
- Copy-in React/TypeScript/CSS kit: `stageshow/kit/` (Stage/Window/Phone frames, `Act` choreography API, motion parts, brand registry) imported from `kit/index.ts`; components import their own CSS `[source]`.
- ~60 authored example scenes under `stageshow/examples/` (gold scenes, real-product studies, specimen sheets) and bad/good pairs under `stageshow/teaching/` `[source]`.
- Verification tooling: `stageshow/scripts/` — `film.mjs` (Playwright contact-sheet capture + `--gate` verdict), `browser.mjs` (launches locally installed Chrome via `playwright-core`, `CHROME_PATH` override), `dev.mjs` (spawns Vite or `portless`, `shell: false`), plus layout/class-clash/jumps/motion check cores `[source]` (sampled files only; see S8 limits).
- Playground viewer: `stageshow/playground/` (Vite app; README: `http://stageshow.localhost:1355` on macOS/Linux) `[doc]`.
- Runtime model: no daemon, no MCP server, no Pi extension entrypoint. The skill is prose + copyable source; execution happens in the host React project and, for filming, in a headless Chrome the operator already has `[source]`.

## S3. Pinned source and commits

- HEAD `299140fafd08df55a9c234e610c3f64af3f45531`, committer date 2026-11-05T03:24:25Z, "Stageshow 1.1.1: fix playground shake…" `[source]` (`gh api repos/benjitaylor/skills/commits/main`, exit 0).
- History is **3 commits total** (2026-10-26 creation → 2026-11-05 last push): `802057409787` "Add Stageshow" (2026-10-31), `ccb6a382ae0b` 1.1.0 (2026-11-04), `299140fafd08` 1.1.1 (2026-11-05) `[source]` (`gh api …/commits?per_page=10`, exit 0).
- Releases (2): `stageshow-v1.1.0` 2026-11-04, `stageshow-v1.1.1` 2026-11-05 `[source]` (`gh api …/releases?per_page=10`, exit 0). No other release cadence exists to sample.
- Version triple-split: `stageshow/package.json` `0.1.0` + `private: true` vs `SKILL.md` metadata `1.1.1` vs release tag `stageshow-v1.1.1` `[source]`. Govern on the release/SKILL metadata (1.1.1); the manifest version is stale.
- Registry: `npm view stageshow version license repository.url description maintainers` (exit 0, single untimed run) → `0.0.0`, `MIT`, no `repository.url`, empty description, maintainer `benjitaylor` `[source]`. This is a name-holding placeholder, **not** the candidate package (the candidate manifest is `private: true`); the two must not be conflated.
- Size: 377 blobs / 2,676,221 bytes total; `stageshow/` holds 372 blobs / 2,360,669 bytes `[independent-measurement]` (`gh api …/git/trees/main?recursive=1`, exit 0). Repo `size`/`diskUsage`: 1172 KB `[source]`.

## S4. Integration points

- Skill root only: canonical `/root/.agents/skills/stageshow/` via the dotenv linker (`link-skills.mjs` + `skills.manifest.json`), beside `gentle-design`, `impeccable`, `hyperframes` `[source]` (EAHG-05 §1.8; roots re-listed 2026-12-11). The upstream install command is `npx skills add benjitaylor/skills --skill stageshow` `[doc]` (root `README.md`); that channel is **not** this ecosystem's owner path.
- Role allowlists: `product-designer` currently allows `impeccable, design-taste-frontend, phantom-ui, engineering-excellence`; `visual-designer` allows `image-generation, impeccable, design-taste-frontend` `[source]` (`/root/.pi/agent/pi-ext-roles/roles/{product-designer,visual-designer}.md`, read 2026-12-11). `stageshow` would sit beside those, opt-in.
- Selector: `pi-skill-fit` (installed, `/root/.agents/skills/pi-skill-fit`, MIT, bin `pi-skill-fit`) would need a trigger override to route "faux UI / product demo illustration" to `stageshow` instead of `gentle-design`/`hyperframes` `[source]` (S7).
- Kit integration: copied into a host React project (`import { Stage, Window, type Act } from './kit'`) `[doc]` (`stageshow/README.md`). No `pi.extensions`/`pi.skills` package surface, no MCP registration, no settings keys `[source]` (`stageshow/package.json` has no `pi` field).

## S5. Same-problem incumbents

From EAHG-05 §1.8 and a 2026-12-11 re-listing of the skill roots `[runtime]` (all INSTALLED + LOADED as skills; INVOKED state per EAHG-05, not re-probed):

| Incumbent | Root / size (`SKILL.md`) | Same problem? |
| --- | --- | --- |
| `gentle-design` (gentle-pi `design/`) | 13,029 B | Design directions/mockups as HTML artboards in `design/<slug>/` — adjacent, different medium `[source]` |
| `gentle-ui-design`, `impeccable`, `design-taste-frontend`, `emil-design-eng`, `apple-design` | 2,740–28,257 B | Frontend design quality + motion guidance; no copyable faux-UI kit, no film gate `[source]` |
| `hyperframes` (+`hyperframes-registry`, `brag`) | 7,682 B SKILL; 81 files / 1,179,880 B | HTML-to-video rendering and launch videos — downstream of, not instead of, authored scenes `[source]` |
| `phantom-ui` | 5 files / 53,716 B | Skeleton loading states only `[source]` |
| `animation-vocabulary` | 13,363 B | Naming motion effects; no building `[source]` |
| `pi-skill-fit` selector + dotenv linker | 15 files / 66,059 B | Owns skill selection/routing and canonical placement (S4) `[source]` |

No installed incumbent provides a React faux-UI kit with gold examples and a Playwright film gate `[source]`. Named incumbent for any future benchmark: `gentle-design` (HTML mockup path) for output quality, `hyperframes` (render path) for time-to-artifact.

## S6. Unique advantage

`stageshow` can do **X**: build a believable faux-product-UI scene in React from a copyable kit (`Stage`/`Window`/`Phone`, `Act` cursor choreography), starting from a gold example, then **film it headlessly and gate it** (`node scripts/film.mjs '<url>' --select '.your-demo' --gate` → contact sheet + layout/motion findings) `[source]` (`stageshow/SKILL.md` workflow steps 4–7, `scripts/browser.mjs:15`, `scripts/film.mjs`). No incumbent in S5 ships that kit-plus-gate combination; `gentle-design` produces HTML artboards reviewed by eye, `hyperframes` renders HTML to video without a faux-UI component kit `[source]`. Falsifier: an installed skill that contains a copyable React UI-frame kit and a film/contact-sheet verification script — none found in the S5 re-listing `[independent-measurement]`.

## S7. Cascade and conflict risks

1. **Trigger collision (top conflict).** Stageshow's description fires on "fake or mocked UI, product demo, hero illustration, animated cursor" `[source]` — the same intent space as `gentle-design` (mockup), `impeccable`/`design-taste-frontend` (frontend design), `hyperframes`/`brag` (launch video). Without a `pi-skill-fit` override, two skills claim one request and the loser is silent context cost.
2. **License fragmentation.** Root repo: no `LICENSE`, GitHub license `null` `[source]`. Folder: `stageshow/LICENSE` MIT + `package.json` `"license": "MIT"` `[source]`. `stageshow/NOTICE.md` carves out app-icon artwork (not MIT), brand SVGs (SVGL MIT / payment-icons Apache-2.0 / Crypto Icons CC0 / official marks), CC0 photos `[doc]`. Only the `stageshow/` folder is adoptable; copying kit assets without `NOTICE.md` + per-file `SOURCES.md` would breach the carve-outs.
3. **Maintenance burst.** 3 commits in 10 days, then silent 2026-11-05 → observation 2026-12-11 (36 days) `[source]`. Single author. Adoption inherits a bus-factor-of-one skill with no issue history to speak of (3 open issues, display metadata) `[source]`.
4. **Runtime supply chain in the host project.** Playground needs `npm install` (react, vite, typescript) + optional `portless` (README: "installed automatically on supported platforms") `[doc]`; filming needs `playwright-core` + local Chrome `[source]`. `film.mjs:136` self-respawns via `spawnSync(process.execPath, …)` guarded by `FILM_CHILD=1` `[source]`. None of this runs under Pi; all of it runs in the user's project when the skill is invoked — an opt-in skill must say so.
5. **Owner-path break (incumbent-side).** The canonical install route (`~/git/personale/dotenv/agents/link-skills.mjs`) does not exist on this host `[runtime]` (also EAHG-05 §5 GGA gap). Any adoption is blocked on that checkout independently of this candidate.
6. No event-handler, port, or tool-name collision: the candidate registers no Pi extension, tool, or handler `[source]` (contrast EAHG-05 §8). Skill name `stageshow` is unique in the searched roots `[independent-measurement]`.

## S8. Security, privacy, and supply-chain

- Sampled at pin (read-only via `gh api …/contents`, exit 0): `scripts/browser.mjs` launches Chrome via `playwright-core` (`channel: 'chrome'` or `CHROME_PATH`) `[source]`; `scripts/dev.mjs` spawns local `vite`/`portless` shims with `shell: false` `[source]`; `scripts/film.mjs` writes capture JSON/contact sheets to disk and self-respawns once `[source]`; `scripts/verification.mjs` sampled, no network/process surface in the import scan `[source]`.
- Endpoints: only localhost viewer URLs in sampled docs (`stageshow.localhost:1355`, `127.0.0.1:5173`) `[doc]`; NOTICE.md states the playground fetches no external fonts/photographs at runtime `[doc]`. Remaining scripts (`class-clash*`, `jumps*`, `layout-core`, `motion-watch`, `film-checks`) were **not** enumerated line-by-line — `BLOCKED_UNVERIFIED` for a full endpoint/credential surface; what settles it: a complete source read at an adoption pin.
- Install scripts: candidate `package.json` scripts are `dev`/`typecheck`/`build`/`check:css` only — no `preinstall`/`postinstall` `[source]`. Provenance: git clone at pinned SHA (repo channel) or `npx skills add`; `package-lock.json` present in `stageshow/` `[source]`. Optional dependency `portless` is the one auto-install surprise to disclose at adoption.
- Credentials: none requested in sampled files; no `env`/`headers` keys observed `[source]` (sample boundary above applies).

## S9. Maturity and license

- License: GitHub metadata `licenseInfo: null` / API `license: null` at pin `[source]` vs `stageshow/LICENSE` = MIT (Copyright © 2026 Benji Taylor) and `package.json` `"license": "MIT"` `[source]`; `gh api repos/benjitaylor/skills/license` → 404, root `LICENSE` → 404 (exit 1) `[independent-measurement]`. **Disagreement recorded**: the grant covers `stageshow/` only; root-level files (`README.md`, `AGENTS.md`) carry no license. Restrictive reading governs: adopt the folder, never the repo root.
- Maintenance: created 2026-10-26, pushed 2026-11-05, not archived, not a fork `[source]`; 3 commits / 2 releases (S3) — a 10-day burst, then 36 days silent at observation `[independent-measurement]`. Stars 4,641 / forks 295 / open issues 3 recorded as display metadata only, never evidence `[source]`.

## S10. Install, runtime, and context costs

- Install (upstream): `npx skills add benjitaylor/skills --skill stageshow` `[doc]`, or copy `stageshow/` into the canonical skill root via the linker (blocked on host, S7.5) `[runtime]`. Playground: `cd stageshow && npm install && npm run dev`, Node ≥20.19 `[doc]`.
- Disk: candidate tree 2,360,669 B (`stageshow/`) `[independent-measurement]`; installed-tree size after `npm install`: `BLOCKED_UNVERIFIED` (no install authorized).
- Resident processes: none under Pi `[source]`; filming spawns one headless Chrome + one self-respawned node child `[source]` (sampled).
- Context cost: `SKILL.md` = 19,469 B at pin `[source]` — byte-proxy only; injected **token count `BLOCKED_UNVERIFIED`** (no tokenizer measurement run). Incumbent byte proxies `[runtime]`: gentle-design 13,029 B, hyperframes 7,682 B, emil-design-eng 28,257 B. The 15 reference docs load on demand `[doc]`, so steady-state cost is the SKILL.md body plus whichever references the task pulls.

## S11. Workflow stages

Design stage (mockups / launch visuals), invoked by the `product-designer` and `visual-designer` roles `[source]` (S4 role files). Downstream handoff: filmed stills/contact sheets can feed `hyperframes`/`brag` video work or a marketing page `[upstream-claim]` (`stageshow/README.md` framing). Serves no implement/verify/review stage of the repo lifecycle directly; it is a design-production skill, so it is not `REJECT`-on-no-stage — the design stage exists and is staffed by S5 incumbents.

## S12. Candidate owner

`BLOCKED_UNVERIFIED` on this host: the intended owner is the canonical shared skill root (`/root/.agents/skills`, owned by the dotenv linker + `skills.manifest.json`), sub-owned by the `product-designer`/`visual-designer` role allowlists with a `pi-skill-fit` override `[source]` — but that linker checkout is absent here (S7.5) `[runtime]`, so no verifiable owner path can be named today. What settles it: restore/verify the dotenv checkout, then a manifest entry for `stageshow`.

## S13. Benchmark method and results

**Candidate runtime: WAIVED** per EAHG-09 §4.5 — installation/execution not authorized for EAHG-08 research. No candidate runtime number is claimed anywhere in this report. Exact proposed commands (**UNEXECUTED**): in a temp dir outside this worktree, `npx skills add benjitaylor/skills --skill stageshow`, then in a scratch React host project copy `kit/`, `npm i -D playwright-core`, serve the playground, and time `node scripts/film.mjs '<preview>/?capture=hero-demo' --select '#example' --gate` (5 runs, cold + warm) paired against the incumbent procedures: `gentle-design` HTML mockup production time and a `hyperframes` render of the same scene `[doc]` (commands from `stageshow/README.md`).

Metadata-level microbenchmarks executed (host: Linux herdr 7.0.14 x86_64; Node v22.23.4; npm 12.2.3; gh 2.46.0; 38,512 MB RAM total / 11,490 MB available; cwd = this worktree; timeouts 20 s metadata / 60 s local CLI; Python `time.perf_counter`; RSS is the cumulative `ru_maxrss` ceiling = method limitation, not per-run RSS) `[local-benchmark]` / `[runtime]`, 2026-12-11T10:46:35Z–10:46:39Z:

| # | Command | Runs (ms) | Exit | Median (ok) | Category |
| --- | --- | --- | --- | --- | --- |
| 1 | `gh repo view benjitaylor/skills --json nameWithOwner,defaultBranchRef,pushedAt` (candidate metadata path) | 676.1, 559.1, 536.8 | 0,0,0 | 559.1 | `[local-benchmark]` — network path only, not candidate runtime |
| 2 | `pi --version` (incumbent CLI, 1.8.0) | 941.2, 548.4, 490.2 | 0,0,0 | 548.4 | `[runtime]` incumbent-side |
| 3 | `node /root/.agents/skills/pi-skill-fit/bin/pi-skill-fit.js --help` (incumbent selector) | 157.2, 109.3, 74.9 | 2,2,2 | n/a | `[runtime]` — failure behaviour: `pi-skill-fit: unknown flag: --help`, exit 2 every run; recorded, not retried into a success |

Row 1 measures evidence-fetch feasibility only (EAHG-09 §4.5 network rule). Rows 2–3 are the incumbent-side baselines a future authorized candidate run must be paired with. CPU seconds per run: not captured (cumulative-RSS limitation, stated rather than hidden).

## S14. Recommendation

**`WATCH`** — promising, two named prerequisites missing.

Deciding evidence: S6 `[source]` (kit + film gate is a real capability no incumbent ships), S9 `[source]` (MIT grant verified inside `stageshow/` despite root `null` — folder adoptable, repo root is not), S12 `BLOCKED_UNVERIFIED` (canonical owner/linker path absent on host), S13 waiver (zero candidate runtime evidence; adoption-grade claims need the authorized temp-project probe). Not `ADOPT`/`INTEGRATE`/`REPLACE_EXISTING`: §3 minimums require an S13 local benchmark beating or probing against the named incumbent — none exists. Not `REJECT`: no disqualifying fact — license is clear for the folder, platform is portable (Node ≥20.19, headless Chrome), and the gap in S5/S6 is verified. Not `REFERENCE_ONLY`: the upgrade path is concrete — once prerequisites land, the classification is `OPTIONAL_SKILL` (opt-in for `product-designer`/`visual-designer`, S4), with `NOTICE.md` asset carve-outs carried verbatim.

Re-evaluation trigger (both required): (1) dotenv linker checkout restored and `stageshow` manifest entry verified in the canonical root; (2) authorized runtime probe executed per S13 (film `--gate` timings + one fixed faux-UI fixture judged against `gentle-design`/`hyperframes`), including a full S8 enumeration of the remaining scripts. Human decisions required: approve the temp-project install probe; approve the `pi-skill-fit` trigger override wording so `stageshow` does not shadow `gentle-design` by default; confirm the 36-day-dormant, single-author maintenance risk is acceptable for an opt-in skill.

## Findings

| # | Identity | Pinned revision | Source path / command | Category | Confidence | Limitations | Timestamp (UTC) | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | `benjitaylor/skills` HEAD | `299140fa…5531` | `gh api repos/benjitaylor/skills/commits/main` exit 0 | `[source]` | high | Default branch read from repo view, not hardcoded | 2026-12-11T10:45Z | S3 header |
| F2 | Single-skill contents | `299140fa…5531` | `gh api …/git/trees/main?recursive=1` exit 0; 377 blobs | `[source]` | high | Tree listing only; file bodies sampled per S8 | 2026-12-11T10:45Z | S1–S3 |
| F3 | License split | `299140fa…5531` | `stageshow/LICENSE`, `package.json`; root LICENSE + `/license` API 404 exit 1 | `[source]` / `[independent-measurement]` | high | Root docs unlicensed; folder MIT | 2026-12-11T10:45Z | S9, S14 |
| F4 | Version triple-split + npm placeholder | `299140fa…5531` | `package.json` 0.1.0 private; SKILL 1.1.1; `npm view stageshow` 0.0.0 exit 0 | `[source]` | high | Registry metadata upstream-controlled | 2026-12-11T10:46Z | S3 |
| F5 | Kit + film gate uniqueness | `299140fa…5531` | `stageshow/SKILL.md`, `scripts/browser.mjs:15`, `scripts/film.mjs:136` | `[source]` | high | Runtime behaviour unexecuted (S13 waiver) | 2026-12-11T10:45Z | S6, S14 |
| F6 | Incumbent overlap set | host roots 2026-12-11 | `os.listdir` + SKILL.md sizes under `/root/.agents/skills`, Pi-only, gentle-pi roots | `[runtime]` / `[source]` | medium | Sizes/frontmatter only; incumbent bodies not re-read in full | 2026-12-11T10:46Z | S5, S7 |
| F7 | Role fit | host config | `pi-ext-roles/roles/{product-designer,visual-designer}.md` skills lines | `[source]` | high | Role inheritance semantics per EAHG-05 §1.9 caveat | 2026-12-11T10:46Z | S4, S11, S12 |
| F8 | Linker path absent | host | `os.path.exists(/root/git/personale/dotenv/agents/link-skills.mjs)` → missing | `[runtime]` | high | Checkout may exist elsewhere; not searched | 2026-12-11T10:46Z | S12, S14 |
| F9 | Metadata microbenchmark | n/a (network path) | S13 rows 1–3, timed subprocess, exit codes recorded | `[local-benchmark]` / `[runtime]` | medium | Network path + incumbent CLI only; CPU/RSS per-run not captured | 2026-12-11T10:46Z | S13 |
| F10 | Maintenance burst | `299140fa…5531` | `gh api …/commits?per_page=10`, `…/releases?per_page=10` exit 0 | `[source]` | high | 36-day silence at observation; may resume | 2026-12-11T10:45Z | S9, S14 |

## Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Report present, S1–S14 complete | python regex count of `^## S<n>.` headings in this file | 0 | 14 sections (`S1`–`S14`), 143 lines before this table revision |
| Repository lint | `node scripts/lint.mjs` (in worktree) | 0 | `lint: 82 files clean` |
| GGA pre-commit gate | implicit on `git commit` (`gga run` fallback; run 1 logged reviewer failover `gemini-4-hydrogen-xhigh` → `gpt-6-sol`) | 1 then 0 | Run 1 returned `STATUS: FAILED` on one documentation-completeness finding against this table (deferred check results). Fixed in this revision: concrete outcomes recorded here and the commit/check inventory below. The commit exists only because the rerun on this revision returned `STATUS: PASSED`. No `--no-verify` used |

Work-unit record: repository `darkrei08/pi-herdr-orchestration`, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-320`, branch `research/eval-320-benjitaylor`, base `origin/dev`, one added file (`docs/agent-harness-governance/research/evaluations/benjitaylor-skills.md`), commit message `docs(research): evaluate benjitaylor-skills under EAHG-09 protocol`. Commit id is not recordable inside the commit it identifies; the worker return for #320 reports the SHA and `git log --oneline research/eval-320-benjitaylor` shows it. Checks in this commit: section count (above), `node scripts/lint.mjs` exit 0 (above), GGA gate run 1 FAILED → fixed → rerun PASSED (above). Publication state: local only; no push, merge, tag, or issue edit.
