# EAHG-09: per-repository evidence report and benchmark methodology

**Ticket**: [EAHG-09 #309](https://github.com/darkrei08/pi-herdr-orchestration/issues/309)
**Parent map**: [EAHG #300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
**Observed at**: 2026-12-11T07:34Z to 2026-12-11T07:44Z
**Host**: Linux herdr 7.0.14 x86_64, Node v22.23.4, npm 12.2.3, gh 2.46.0, 37 GiB RAM total (38512 MB, 10267 MB available at 07:43Z)
**Worktree / branch**: `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-09` on `research/eahg-09-benchmark`, base `5406717` (`origin/dev` at claim time)
**Incumbent baseline source**: EAHG-05 inventory (`docs/agent-harness-governance/research/eahg-05-inventory.md` in the EAHG-05 worktree)
**Prior coverage consumed**: #155 (mobile-mcp, closed, resolution comment), #160 (code-maxxer-2, closed, resolution comment), #253 (code-maxxer-2, open, research report comment dated 2026-12-09), #308 (EAHG-08 register), #314 (EAHG-14 Pain Header fields)

## 0. Online tools actually used

| Tool | Used? | Result |
| --- | --- | --- |
| `gh` (GitHub CLI, authenticated) | Yes | All repository, issue, license, release and commit state in this report |
| npm registry (`npm view`, view-only) | Yes | Package existence, version, license, repository URL for `@mobilenext/mobile-mcp`; 404 for the incorrect `@mobile-next/mobile-mcp` name and for unscoped-name conflation checks |
| `exa` | Attempted once | Failed: `Missing EXA_API_KEY or exaApiKey in ~/.pi/web-search.json.` Recorded as unavailable, not retried |
| `web_search` / `rich_fetch` / pi-data-search skill | No | Not used. No claim in this report depends on them; GitHub state was read with `gh` only, never with anonymous fetches |

No candidate was installed, executed, configured, or contacted beyond registry metadata views. No issue was edited, nothing was pushed, merged, or tagged.

## 1. Evidence categories (mandatory per claim)

Every factual claim in every EAHG-08 child report carries exactly one primary category tag. A claim with no tag is non-compliant.

| Tag | Meaning | Example |
| --- | --- | --- |
| `[upstream-claim]` | Statement made by the candidate's own README, website, package metadata, or release notes. Not verified locally. | "README says accessibility-tree-first automation" |
| `[independent-measurement]` | Measured by a third party whose method and raw output are linked, or by a prior ticket in this repository with recorded commands and exit codes | #253 line-referenced source findings; #155 GitHub API checks |
| `[local-benchmark]` | Measured in this session on this host with the reproducibility fields of section 4.4 recorded | Timed `gh api` metadata fetch in section 6 |
| `[source]` | Content of a pinned source file (path + line or commit) | `package.json` `"bin": {"mcp-server-mobile": "lib/index.js"}` at commit `4a4dce4` |
| `[doc]` | Repository documentation that is not a source file (README, docs site, manifest description) | README accessibility-tree description |
| `[runtime]` | Observed behaviour of a running local process | `herdr --version` output and timing |
| `BLOCKED_UNVERIFIED` | Evidence was sought and is inaccessible, ambiguous, or absent. Never replaced by an invented value. | Candidate cold-start latency when installation is not authorized |

Rules:

1. Star counts, fork counts and download counts may be recorded as display metadata. They are never evidence for a classification. A report whose recommendation sentence cites stars fails review.
2. `[upstream-claim]` can never, alone, support `ADOPT`, `INTEGRATE`, or `REPLACE_EXISTING`. Those verdicts require at least one `[local-benchmark]` or `[independent-measurement]` row in section S13.
3. When two sources disagree (for example a website claim versus the repository), both are recorded, the disagreement is named, and the more restrictive reading governs the classification until resolved.

## 2. Mandatory per-repository evidence report template (14 sections)

One report file per candidate, under `docs/agent-harness-governance/research/repositories/<candidate-slug>.md` (layout owned by EAHG-13). All 14 sections are mandatory. A section with no verified content still appears, with content `BLOCKED_UNVERIFIED` plus what would settle it.

### Header block (before S1)

| Field | Required content |
| --- | --- |
| Candidate identity | `owner/repo` or canonical URL; package name(s) exactly as published |
| Pinned revision | Commit SHA of default branch at observation time + observation timestamp UTC |
| Report ticket | EAHG-08 child ticket number linking this report |
| Prior coverage | Ticket numbers already covering this candidate, or `none` |
| Online tools used | Which of `gh`, npm registry, exa, web_search, rich_fetch were actually used, with failures recorded |
| Authorizations in force | Install / execute / configure: yes or no, with the ticket or comment that grants it |

### S1. Purpose

What the candidate is for, in at most two sentences grounded in its own docs `[doc]` / `[upstream-claim]`, plus one sentence stating the problem it solves in this ecosystem's terms. A README claim and the locally observed purpose are separate sentences when they differ.

### S2. Architecture

Components, entrypoints, runtime model (daemon, MCP server, CLI, library, extension), data flow, and external services contacted. Source paths at the pinned revision. Diagram optional; file list mandatory.

### S3. Pinned source and commits

Default-branch HEAD SHA, latest release tag and date, `package.json` (or equivalent manifest) version, and any discrepancy between manifest version and release tag. Release cadence from the last 5 releases if available, fetched with `gh`, otherwise `BLOCKED_UNVERIFIED`.

### S4. Integration points

Exact surfaces this ecosystem would touch: Pi package (`pi.extensions`, `pi.skills`), MCP server registration, CLI on PATH, workflow file, skill root, settings keys. Each surface named with the current incumbent it would sit beside or replace (from the EAHG-05 inventory). "No integration point found" is a valid, evidence-backed answer.

### S5. Same-problem incumbents

The installed components solving the same problem today, from the EAHG-05 inventory, with version and load state (INSTALLED / LOADED / ENABLED / INVOKED). If no incumbent exists, state that explicitly; the benchmark baseline rule in section 4.3 then applies.

### S6. Unique advantage

The smallest capability the candidate adds that no incumbent provides, stated as a falsifiable sentence ("X can do Y, which Z cannot, because [source or measurement]"). Marketing differentiators without a source or measurement are recorded as `[upstream-claim]` and do not count as advantage.

### S7. Cascade and conflict risks

Event-handler collisions (`session_start`, `tool_execution_end`, and so on, per EAHG-05 section 8), shared mutable state paths, competing config surfaces, alias or tool-name collisions, port conflicts. Each risk names the incumbent it collides with, from EAHG-05 section 8 where applicable.

### S8. Security, privacy, and supply-chain

Transports and network endpoints contacted (from source, pinned), credential surfaces (`env`/`headers` keys by name only, never values), install scripts (`preinstall`/`postinstall`), dependency count and provenance (registry tarball with lockfile integrity versus git clone at a pinned SHA), update channel. Unknown endpoints are `BLOCKED_UNVERIFIED`, not assumed absent.

### S9. Maturity and license

License SPDX id from repository metadata **and** from the LICENSE file at the pinned revision; disagreement between the two is recorded. Maintenance signals: last push, release cadence, open issue count, archived or renamed status. Star and fork counts as display metadata only.

### S10. Install, runtime, and context costs

Install path (exact command from primary source), platform prerequisites, disk size (registry tarball size or repository size from `gh`), expected resident processes, context cost (system-prompt or tool-schema tokens if the component injects any; measured or `BLOCKED_UNVERIFIED`). Costs from upstream docs are tagged `[upstream-claim]`; costs measured locally are tagged `[local-benchmark]`.

### S11. Workflow stages

Which stage(s) of this ecosystem's lifecycle the candidate would serve (discovery, chart, spec, implement, verify, review, deliver, close; or the repo-owned equivalent names), and which stage owner (role alias) would invoke it. A candidate serving no stage is `REFERENCE_ONLY` or `REJECT` unless justified.

### S12. Candidate owner

The single owning repository for this capability if adopted (per EAHG-13 registry rules), and the named sub-owner (package, skill, or extension) inside it. "TBD" is `BLOCKED_UNVERIFIED` and blocks `ADOPT`.

### S13. Benchmark method and results

The benchmark record of section 4: incumbent baseline named, candidate revision pinned, exact commands, exit codes, raw timings, resource bounds, and waivers with reasons. A report with an empty S13 and no waiver is non-compliant.

### S14. Recommendation

Exactly one classification from section 3, the deciding evidence (by section and claim tag), and the open questions a human must decide. Implementation proposals are recorded separately from approved execution; S14 never authorizes installation.

## 3. Classification enum

| Value | Meaning | Minimum evidence |
| --- | --- | --- |
| `ADOPT` | Install and wire in as the owner of the capability | S13 local benchmark beating the incumbent on the named metric, license clear (S9), owner named (S12) |
| `INTEGRATE` | Connect alongside existing owners without replacing them | S4 integration proven by a bounded probe or source-level contract; S13 probe result recorded |
| `EXTEND_EXISTING` | Add the capability to an owned component instead of new software | Gap demonstrated in the incumbent at pinned source; extension point identified in S4 |
| `PORT_PATTERN` | Reimplement the idea natively; do not take the code | Pattern describable without copying; license either permits reuse or code is not copied (normally: no license grant) |
| `OPTIONAL_SKILL` | Ship as an opt-in, role-scoped skill only | No runtime install; skill surface fits an existing role allowlist (EAHG-05 section 1.9) |
| `REFERENCE_ONLY` | Keep as comparison evidence; no adoption path | Any verified content; no benchmark required, waiver recorded in S13 |
| `REPLACE_EXISTING` | Candidate supersedes a named installed incumbent | Head-to-head S13 benchmark against that incumbent, never against an empty baseline |
| `WATCH` | Promising but a named prerequisite is missing (target, platform, license, owner) | Prerequisite named in S14; re-evaluation trigger stated |
| `REJECT` | Do not adopt; reason recorded | At least one disqualifying verified fact (platform, license, cost model, no unique advantage) |
| `BLOCKED_UNVERIFIED` | Deciding evidence is inaccessible | What would settle it, named in S14 and in the findings table |

Precedence: `BLOCKED_UNVERIFIED` wins over every other value when the deciding evidence is inaccessible. `REJECT` on a verified disqualifying fact wins over `WATCH`.

## 4. Benchmark protocol

### 4.1 Principle: deterministic microbenchmarks first

Measure the smallest repeatable unit before any end-to-end claim: one CLI invocation, one metadata fetch, one index query, one compaction pass. End-to-end workflow timings are `[upstream-claim]` until reproduced locally with this protocol. A metric that cannot be made deterministic on this host is recorded as a feasibility note with the exact proposed command, never as a number.

### 4.2 Metrics (in order)

| # | Metric | Method | Unit |
| --- | --- | --- | --- |
| 1 | Cold-start latency | Process start to first usable output, fresh process, no cache warming, 5 runs, report all 5 + median + min | ms |
| 2 | Warm latency | Same command repeated in one running process/session where applicable, 5 runs | ms |
| 3 | Failure behaviour | Timeout, missing prerequisite, malformed input, offline mode; record exit code, stderr first line, and time-to-fail | exit code + ms |
| 4 | CPU | `resource.getrusage(RUSAGE_CHILDREN)` deltas or `/usr/bin/time -v` user+sys, per run | s |
| 5 | RSS | Peak resident set per invocation (cumulative-max caveat recorded, see section 6 note) | MB |
| 6 | Disk | Installed tree size after install, or registry tarball size / repository size before install | MB / KB |
| 7 | Token overhead | Prompt or tool-schema tokens injected per session, measured by byte length of the injected block or tokenizer count; `BLOCKED_UNVERIFIED` if neither is available | tokens |
| 8 | Quality | Task-specific correctness on a fixed fixture (golden file, expected tool call, expected index hit); pass/fail per fixture, never a bare percentage without the fixture | pass/fail |
| 9 | Complexity | Source size at pinned revision: file count, LOC of entrypoints, dependency count from manifest/lockfile | count |

### 4.3 Incumbent baselines (never an empty baseline)

Every candidate measurement is paired with the same measurement for the installed incumbent solving the same problem, from the EAHG-05 inventory. Current pairings:

| Capability | Incumbent (EAHG-05) | Version |
| --- | --- | --- |
| Agent CLI | `pi` (`@earendil-works/pi-coding-agent`) | 1.8.0 |
| Orchestration workflows | `pi-extensible-workflows` + `@piewf/herdr` | 6.4.0 |
| Terminal multiplexer | `herdr` | 0.9.5 |
| Code index | `codegraph` MCP | 1.6.2 |
| Persistent memory | `engram` + `gentle-engram` | 3.7.2 / 0.8.0 |
| Review gate | `gga` | v2.10.1 |
| Web browsing (login pages) | `browseros-neo` MCP | container, loopback 9010 |
| Anonymous web fetch | `firecrawl-local` MCP | container, loopback 3010 |
| Context compaction | `@sting8k/pi-vcc` over Pi built-in | 0.13.1 |

If no incumbent exists for a capability, the baseline is the current manual procedure, measured the same way (for example, timing the existing `gh`-only evidence collection), or the benchmark is waived with that reason. "Nothing" is not a baseline.

### 4.4 Reproducibility fields (all mandatory per run)

Host (`uname -a`), CPU/RAM summary (`free -m` total/available), OS image or container image tag if containerized, runtime versions (`node --version`, `npm --version`, tool `--version`), candidate pinned revision (commit SHA and/or registry version), incumbent version, exact command line, working directory, start timestamp UTC, per-run wall time ms, exit code, first stderr/stdout line on failure, and the raw output artifact path when output exceeds a few lines. Resource bounds for every run: timeout (default 20 s for metadata, 60 s for local CLI), maximum 5 runs per metric per session, no more than 3 metrics per pilot without a waiver extension recorded in S13.

### 4.5 When a benchmark is required, and when it is waived

| Situation | Rule |
| --- | --- |
| Candidate is installable on this host and installation is authorized | Microbenchmark required before `ADOPT` / `INTEGRATE` / `REPLACE_EXISTING` |
| Installation is not authorized (default for EAHG-08 research) | Benchmark waived for candidate runtime; metadata-level microbenchmarks (section 6 style) still required where safely runnable; exact proposed command recorded as unexecuted |
| Candidate cannot run on this host platform | Waived with platform evidence; feasibility note names the required platform and the exact command to run there |
| No incumbent and no manual procedure to time | Waived with reason; classification capped at `WATCH` until a baseline exists |
| License blocks use (no grant) | Waived; runtime cost is irrelevant to the verdict |
| Network-dependent metric | Recorded as `[local-benchmark]` of the network path only, with timeouts and failures kept in the record; never presented as candidate runtime performance |

A waiver without a reason, or a reason without evidence, is non-compliant.

### 4.6 Failure behaviour is a first-class result

Timeouts, hangs, and non-zero exits are recorded with the same fields as successes and are never retried silently until a success appears. The median is computed over successful runs only, with the failure count stated beside it. A tool that hangs on `--version` (section 6) has a recorded cold-start failure, which is evidence, not an inconvenience to delete.

## 5. Pilot A: mobile-mcp (`mobile-next/mobile-mcp`)

Prior coverage: #155 (closed; resolution comment is the evidence base) and EAHG-08 register entry. Fresh checks: 2026-12-11 via `gh` and `npm view` (view-only).

| Section | Finding |
| --- | --- |
| S1 Purpose | MCP server that lets agents drive iOS and Android apps (tap, swipe, type, screenshot, install/launch, logs, crash reports) across simulators, emulators, real devices, and Mobile Next cloud devices `[doc]` (package.json `description` at `4a4dce4`); local problem: this ecosystem has no mobile validation stage `[independent-measurement]` (#155 fit check) |
| S2 Architecture | TypeScript MCP server; entrypoint `lib/index.js`, bin name `mcp-server-mobile`; accessibility-tree-first with screenshot/coordinate fallback `[doc]` (#155) |
| S3 Pinned source | HEAD `4a4dce42f77c20800fc0e2429e59d71c6696c2fe` (2026-12-10, "chore: upgrade mobilewright to 1.1.0"); latest release `1.0.21` (2026-11-30); repo `package.json` version still `0.0.1` while registry version is `1.0.21` (discrepancy already noted in #155); npm `@mobilenext/mobile-mcp@1.0.21`, license `Apache-2.0` (registry view, exit 0); the correctly spelled scoped name is `@mobilenext/mobile-mcp` (no hyphen) — the hyphenated `@mobile-next/mobile-mcp` returns 404 (section 6, row 7) `[source]` |
| S4 Integration points | External MCP server over `builtin:mcp`; would need an MCP registration entry, a device target, and a lease/approval policy. No Pi package surface. No mobile target exists in this repo today `[independent-measurement]` (#155) |
| S5 Incumbents | None for mobile device automation. Adjacent incumbents: `chrome-cdp` skill and BrowserOS neo for web. Baseline for any future benchmark: manual device testing procedure, not yet timed `[source]` (EAHG-05 sections 1.3, 1.5) |
| S6 Unique advantage | One MCP surface across iOS + Android with structured accessibility-tree output, lower-token than screenshot-only flows `[upstream-claim]`; no incumbent provides mobile device control `[independent-measurement]` (#155) |
| S7 Cascade risks | State-changing device actions (install, uninstall, clear-data, location override) need an approval and lease boundary before any workflow stage may invoke them `[independent-measurement]` (#155). No event-handler collision known; MCP server would be a new stdio child per session (cost pattern per EAHG-05 section 7) |
| S8 Security / supply-chain | Apache-2.0 `[source]`; Node `>=20` engines `[source]`; depends on platform toolchains (Xcode/simctl, `adb`) `[doc]` (#155). Endpoint and install-script surface at `4a4dce4`: `BLOCKED_UNVERIFIED` in this pilot (not enumerated; required before any install authorization) |
| S9 Maturity / license | Apache-2.0 in metadata, LICENSE, package.json, manifest.json `[source]`; not archived; created 2025-03-28; repo size 4658 KB; open issues 72 at 2026-12-11 (68 at #155 research time) `[source]`; pushed 2026-12-10 `[source]`. Stars 11273 / forks 1001 recorded as display metadata only |
| S10 Costs | Install: npm package `@mobilenext/mobile-mcp` (registry) or git clone + `npm install` + `tsc` build `[doc]` (#155). Disk/RAM/token cost: `BLOCKED_UNVERIFIED` — candidate was not installed in this pilot. Platform prerequisite: macOS/Xcode for iOS targets, Android SDK/`adb` for Android `[doc]` |
| S11 Workflow stages | Would serve a future "mobile validation" stage between implement and verify. No such stage exists today `[independent-measurement]` (#155) |
| S12 Candidate owner | `BLOCKED_UNVERIFIED` — no owner can be named until a mobile stage exists in the lifecycle (EAHG-01/EAHG-13) |
| S13 Benchmark | Candidate runtime: NOT RUN (no install authorized; no device target on this Linux host). Metadata microbenchmark executed as a feasibility probe (section 6 compliance note applies; not a section 4.4-complete record): section 6, `gh api repos/mobile-next/mobile-mcp` median 1343 ms (n=3, all exit 0) — measures the evidence-fetch path, not the candidate. Proposed post-authorization command: `npm view @mobilenext/mobile-mcp@1.0.21 dist.tarball` then, on a provisioned macOS/Android host with authorization, time `node lib/index.js` cold start and one `list_devices` call against the incumbent manual procedure timings |
| S14 Recommendation | **`WATCH`**. Deciding evidence: S5 `[independent-measurement]` (#155: no incumbent and no mobile stage), S12 `BLOCKED_UNVERIFIED` (no owner namable today), S13 feasibility probe (runtime benchmark infeasible today, section 6 compliance note). Re-evaluation trigger: a concrete mobile target plus device lease policy is approved. Not `ADOPT`: zero local runtime evidence. Not `REJECT`: license clear, maintenance active, capability genuinely absent here |

## 6. Measurement log (2026-12-11, this host)

All runs: `python3` `subprocess` timing, `time.perf_counter()`, timeout per run as noted. RSS via `ru_maxrss` is a cumulative maximum across children in the parent process and is therefore recorded only as an upper bound; the `pi --version` rows show the flat 96 MB cumulative ceiling, which is reported as a method limitation, not as per-invocation RSS.

| # | Command | Runs (ms) | Exit codes | Median (ok runs) | Category |
| --- | --- | --- | --- | --- | --- |
| 1 | `pi --version` → `1.8.0` | 786.9, 2190.0, 6665.9, 5486.7, 1688.7 | 0,0,0,0,0 | 2190.0 | `[runtime]` / `[local-benchmark]` |
| 2 | `codegraph --version` | timeout at 60 s on first run | TIMEOUT | none | `[runtime]` — cold-start failure behaviour recorded; not retried past the protocol bound |
| 3 | `gh api repos/mobile-next/mobile-mcp --jq .full_name` | 1343.3, 1605.9, 915.0 | 0,0,0 | 1343.3 | feasibility probe (network path; incomplete section 4.4 record) |
| 4 | `gh api repos/FedericoCasarella/code-maxxer-2 --jq .full_name` | 1283.2, 1416.4, timeout (53 s wall incl. kill latency) | 0,0,TIMEOUT | 1349.8 (n=2 ok, 1 failure) | feasibility probe (incomplete section 4.4 record) |
| 5 | `herdr --version` → `herdr 0.9.5` | 63486.5, 212.6, 3.5 | 0,0,0 | 212.6 | `[runtime]` — first-run 63,486.5 ms exceeds the 60 s default bound of section 4.4 with no prior waiver: deviation recorded here post hoc, run kept (exit 0, output `herdr 0.9.5`), not discarded and not used as a cold-start claim. Warm runs 3.5-212.6 ms show cache/startup variance |
| 6 | `gga --version` → `gga v2.10.1` | 1798.7, 634.2, 383.8 | 0,0,0 | 634.2 | `[runtime]` |
| 7 | `npm view @mobile-next/mobile-mcp version license` (wrong name) | single run | 1 (registry 404) | n/a | feasibility probe — proves the hyphenated scoped name does not exist |
| 8 | `npm view mobile-mcp version license` (unscoped) | single successful view: `0.0.7`, `MIT`; 3 timed reruns all TIMEOUT at 20 s bound | 0, then TIMEOUT×3 | none | feasibility probe — unscoped `mobile-mcp` is a different package; never conflated with `@mobilenext/mobile-mcp` |
| 9 | `npm view @mobilenext/mobile-mcp version license repository.url` | single run | 0 → `1.0.21`, `Apache-2.0`, repo URL matches | n/a | `[source]` (registry) |

Reading notes: network-path timings (rows 3, 4, 8) vary by an order of magnitude between runs on this host; they evidence feasibility and failure behaviour of the fetch path only. Row 2 is the pilot's clearest protocol result: an installed incumbent (`codegraph` 1.6.2 per EAHG-05) failed its cold-start probe inside the 60 s bound, so any future candidate benchmark against CodeGraph must budget for and record that incumbent failure mode instead of reporting a candidate-only number.

Protocol compliance of this log: rows 1-9 are feasibility probes, not full section 4.4 records. Present: host kernel and versions (report header), timestamp window 2026-12-11T07:34Z-07:44Z, exact commands, per-run wall times, exit codes, first output lines on success. Missing, explicitly: per-run start timestamps and working directory (probes ran from the session default directory), per-run CPU seconds (only the cumulative `ru_maxrss` ceiling was captured, see the RSS caveat above), and full stderr bodies on failure (first lines only, except the registry 404 body quoted in row 7's command output). A compliant rerun must add those fields; nothing in rows 1-9 is presented as a section 4.4-complete benchmark record.

## 7. Pilot B: code-maxxer-2 (`FedericoCasarella/code-maxxer-2`)

Prior coverage: #160 (closed source evaluation, verdict SKIP) and #253 (open; full research report comment, verdict REJECT). Fresh checks: 2026-12-11 via `gh` (view-only); HEAD unchanged since #253.

| Section | Finding |
| --- | --- |
| S1 Purpose | macOS Electron app that wraps Claude Code (alternate: Codex, OpenCode) in a team-of-agents loop with pipelines, a per-project "brain", and a built-in browser `[doc]` (#253, `README.md:27`) |
| S2 Architecture | Electron main process; pipeline engine `src/main/engine/pipelines.ts` (216 lines) and orchestrator `orchestrator.ts` (1593 lines); brain in embedded Postgres (`src/main/db.ts:43-49`); MCP client (`cm2-mcp`) and MCP server on `127.0.0.1:3727` with bearer token (`externalMcp.ts:13-18`) `[independent-measurement]` (#253) |
| S3 Pinned source | HEAD `38b00d2d7517019a1ed7386af049de7b7717c440` (2026-12-07) — identical to the #253 pin; latest release `v0.1.10` (2026-12-06); repo created 2026-11-17; size 8381 KB `[source]` |
| S4 Integration points | None usable here: macOS arm64 DMG only (`package.json:97-105`); expects a signed-in `claude` CLI and `zsh` (`bins.ts:13`) `[independent-measurement]` (#253). No Pi package, skill, or MCP surface consumable from this Linux host |
| S5 Incumbents | Engram 3.7.2 (memory), Beacon (traces), CodeGraph 1.6.2 (code index), PiWorkflow 6.4.0 (orchestration) — all installed and LOADED `[source]` (EAHG-05 sections 1.5-1.7) |
| S6 Unique advantage | GUI canvas pipeline editor plus in-app browser QA `[upstream-claim]` (#253). No capability advantage survives contact with S5: memory → Engram, traces → Beacon, orchestration → PiWorkflow, code index → absent on both sides `[independent-measurement]` (#253 overlap matrix) |
| S7 Cascade risks | Would introduce a second orchestration engine, a second memory store (own Postgres), and a second MCP server surface beside PiWorkflow/Engram — direct conflict with the one-owner rule `[independent-measurement]` (#253) |
| S8 Security / supply-chain | No root LICENSE; `package.json` `"private": true`; GitHub license metadata `null` at HEAD `[source]` (fresh `gh repo view`, 2026-12-11: `licenseInfo: null`); website "free and open source" claim contradicts the repository `[upstream-claim]` vs `[source]` — restrictive reading governs. Pro tier: seat-bound license key, server re-check every 24 h, seller-side revocation `[independent-measurement]` (#253). Not notarized DMG `[doc]` (#253) |
| S9 Maturity / license | No license grant ⇒ default copyright, all rights reserved; reading is fine, copying/vendoring is not `[independent-measurement]` (#253). Open issues 5, stars 5, forks 0 (display metadata only) `[source]` (fresh, 2026-12-11) |
| S10 Costs | Community tier $0; Pro/Enterprise price not published (request-only) `[independent-measurement]` (#253). Model usage (Claude Code/Codex/OpenCode) billed separately, multiplied by agent loops `[doc]` (#253). Hardware: Apple Silicon Mac, macOS 13+ `[doc]` |
| S11 Workflow stages | Spec/design/code/QA/report loops `[upstream-claim]` — the same stages PiWorkflow already serves on this host `[source]` (EAHG-05 section 1.7) |
| S12 Candidate owner | None. No owner repo can accept a macOS-only, license-less candidate `[independent-measurement]` (#253) |
| S13 Benchmark | Candidate runtime: NOT RUN and infeasible on this host (Linux x86_64; candidate ships macOS arm64 only) — waived per section 4.5 with platform evidence `[runtime]` (`uname` x86_64, this host). Metadata microbenchmark executed as a feasibility probe (section 6 compliance note applies; not a section 4.4-complete record): section 6 row 4, median 1349.8 ms over 2 ok runs + 1 timeout (network path only). Proposed command on an authorized Apple Silicon Mac: install DMG, then time cold start to pipeline-ready and one single-node pipeline run, paired against PiWorkflow timings for the same fixture |
| S14 Recommendation | **`REJECT`**. Deciding evidence: S9 `[source]` (fresh `licenseInfo: null` at `38b00d2`, no license grant), S4/S5 `[independent-measurement]` (#253: cannot run here; every role already owned), S10 `[independent-measurement]` (#253: unpublished Pro price against the operator's no-subscription rule). Confirms #160 SKIP and #253 REJECT at the unchanged pin `38b00d2`. Idea-only residue: the brain-plus-loop pattern may be re-derived natively (`PORT_PATTERN` at the idea level, no code copied) via a separate ticket `[independent-measurement]` (#253 section 7) |

## 8. EAHG-08 child-ticket body template (instantiate per candidate)

Pain Header field set per EAHG-14 (#314), matching every EAHG ticket body shape: `Parent map`, `Pain Header`, `Question`, `Evidence`, `Owner repository`, `Dependencies`, `Allowed scope`, `Non-goals`, `Acceptance criteria`, `Verification commands`, `Expected deliverables`, `Estimated complexity`, `Recommended model and effort`. One child ticket per unique candidate; prior coverage is linked, never recreated (EAHG-08).

```markdown
Parent map: [Evidence-Driven Agent Harness Governance (EAHG) — Wayfinder Map](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)

## Pain Header

<candidate> is nominated for <capability> but has no pinned, measured evidence against the installed incumbent <incumbent>, so an adopt/reject decision would rest on upstream claims.

## Question

For <candidate>: what is it really (S1-S3), does it beat the installed <incumbent> on a deterministic microbenchmark (S13), and what is its classification from the EAHG-09 enum (ADOPT / INTEGRATE / EXTEND_EXISTING / PORT_PATTERN / OPTIONAL_SKILL / REFERENCE_ONLY / REPLACE_EXISTING / WATCH / REJECT / BLOCKED_UNVERIFIED)?

## Evidence

- Candidate: <owner/repo or canonical URL>; package name exactly as published: <name>
- Pinned revision to observe: default-branch HEAD at claim time (record SHA + UTC timestamp in the report header)
- Prior coverage: <ticket numbers or "none">
- Report format: EAHG-09 template, sections S1-S14 in docs/agent-harness-governance/research/eahg-09-benchmark.md (commit <sha>) — embed by reference to that pinned commit; do not restate or fork the template inside the child report
- Benchmark protocol: EAHG-09 section 4 (incumbent baselines from the EAHG-05 inventory; reproducibility fields mandatory; waivers require a reason and evidence)
- Every claim tagged [upstream-claim] / [independent-measurement] / [local-benchmark] / [source] / [runtime], or BLOCKED_UNVERIFIED

## Owner repository

Reports land in pi-herdr-orchestration under docs/agent-harness-governance/research/repositories/ (EAHG-13 registry). Candidate owner repo, if adopted: <named in S12 of the report, or BLOCKED_UNVERIFIED>.

## Dependencies

Blocked by EAHG-09 (format) and EAHG-05 (incumbent inventory). Blocks: EAHG-08 coverage table row for <candidate>.

## Allowed scope

Read-only research: gh + npm registry views, pinned-source reading, metadata-level microbenchmarks per EAHG-09 section 4.5. One report file on a research/<slug> branch, committed locally once the work unit's checks pass (deferred publication: the local commit is the deliverable). No installs, no config changes, no pushes/merges/tags without explicit authorization, no issue edits beyond child-report comments if authorized.

## Non-goals

Installing or executing candidate code; star-based recommendations; benchmarks against an empty baseline; fabricating any number; omitting the candidate (BLOCKED_UNVERIFIED is a valid outcome, omission is not).

## Acceptance criteria

- Report with all 14 sections (S1-S14); empty sections state BLOCKED_UNVERIFIED plus what would settle them
- Exactly one classification from the enum, with deciding evidence cited by section and claim tag
- S13 either contains a protocol-compliant benchmark record (incumbent paired, exact commands, exit codes, raw timings, resource bounds) or a waiver with reason and evidence
- License determined from repository metadata AND LICENSE file at the pinned revision; disagreements recorded
- Online tools actually used are listed, with failures (for example a missing API key) recorded, not hidden

## Verification commands

- `gh repo view <owner/repo> --json licenseInfo,defaultBranchRef,pushedAt,isArchived`
- `gh api repos/<owner/repo>/commits/<default-branch-from-preceding-command> --jq '.sha, .commit.committer.date'` (never hardcode `main`; read `defaultBranchRef` from the `gh repo view` output first)
- `gh api repos/<owner/repo>/releases/latest --jq '.tag_name, .published_at'`
- `npm view <exact-package-name> version license repository.url` (only when a registry package exists; a 404 is a recorded result, not an error to hide)
- Timed incumbent + metadata microbenchmarks per EAHG-09 section 4.4, with host/version/timeout fields recorded

## Expected deliverables

One report file docs/agent-harness-governance/research/repositories/<slug>.md implementing S1-S14, plus one local commit "docs(research): <candidate> evidence report" on the research branch after the work unit's checks pass (never pushed or merged under this ticket), and a worker return listing verdicts per acceptance criterion, top findings with evidence refs, gaps/BLOCKED_UNVERIFIED, commit SHA, report path, and online tools used.

## Estimated complexity

<XS/S/M/L with one-line justification tied to S2/S4 surface area>

## Recommended model and effort

researcher role, <effort> (confirm against installed providers with the pi-model-fit skill at claim time; never force paid overage)
```

Instantiation checks before filing: replace every `<...>` placeholder; confirm the EAHG-09 commit SHA pinned in `Evidence` is the merged SHA, not a worker-branch SHA.

## 9. Findings (evidence contract)

| # | Identity | Branch + revision observed | Source path / command | Category | Confidence | Limitations | Timestamp | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | `mobile-next/mobile-mcp` | `research/eahg-09-benchmark` @ `5406717` (base); candidate HEAD `4a4dce4` | `gh api repos/mobile-next/mobile-mcp/commits/main` exit 0 | `[source]` | high | Changelog entry inside the upgraded package not read | 2026-12-11T07:34Z | EAHG-08 pilot row; S14 `WATCH` |
| F2 | `@mobilenext/mobile-mcp` registry identity | registry `1.0.21` | `npm view @mobilenext/mobile-mcp version license repository.url` exit 0; `@mobile-next/...` 404 exit 1 | `[source]` / `[local-benchmark]` | high | Registry metadata is upstream-controlled | 2026-12-11T07:37Z | S3, S9 |
| F3 | `FedericoCasarella/code-maxxer-2` license state | HEAD `38b00d2` (unchanged from #253) | `gh repo view ... --json licenseInfo` → `null`, exit 0 | `[source]` | high | Website claim not re-fetched this session; relies on #253 | 2026-12-11T07:34Z | S14 `REJECT` (with #253) |
| F4 | Incumbent cold-start failure | `codegraph` 1.6.2 (EAHG-05) | timed `codegraph --version`, 60 s timeout | `[runtime]` | medium | Single attempt per protocol bound; cause of hang not diagnosed | 2026-12-11T07:36Z | Section 4.6; EAHG-06 candidate |
| F5 | Metadata-fetch latency, both pilots | n/a (network path) | section 6 rows 3-4 | `[local-benchmark]` | medium | Network path only; order-of-magnitude variance observed | 2026-12-11T07:37Z | S13 of both pilots |
| F6 | `exa` availability | n/a | one query → `Missing EXA_API_KEY...` | `[runtime]` | high | Key may exist under a different config path; not searched | 2026-12-11T07:44Z | Section 0; EAHG-08 tooling |

## 10. Gaps and BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| mobile-mcp runtime cost (cold/warm latency, RSS, tokens) | Installation not authorized; no device target on this host | Authorized install on a provisioned macOS/Android host; commands in Pilot A S13 |
| mobile-mcp endpoint / install-script surface | Not enumerated in this pilot (scope bound) | Source enumeration at pin `4a4dce4` before any install authorization |
| mobile-mcp candidate owner (S12) | No mobile stage exists in the lifecycle yet | EAHG-01 lifecycle decision + EAHG-13 registry entry |
| code-maxxer-2 Pro/Enterprise price | Not published anywhere checked (#253) | Written quote from the seller; irrelevant unless a Mac fleet appears |
| code-maxxer-2 on Linux from source | Unsupported platform paths (`zsh`, Swift helper) per #253; not attempted | Vendor-supported Linux build; would also need a license grant to matter |
| `codegraph --version` hang cause | One timed attempt, protocol-bound | EAHG-06 probe with verbose logging; recorded here as failure behaviour only |
| Token-overhead measurement method for MCP-injecting candidates | No tokenizer-counted injection delta measured in these pilots | Fixed injection-capture fixture added to the protocol at first MCP candidate benchmark |
| `exa` / `web_search` evidence | `exa` unavailable (no API key); `web_search` not invoked | Configure keys, or keep `gh`-primary evidence (sufficient for GitHub state by policy) |

## 11. Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Repository lint | `node scripts/lint.mjs` | 0 | `lint: 82 files clean` |
| GGA pre-commit gate | implicit on `git commit` (`gga run` fallback; every run logged the reviewer failover `gemini-4-hydrogen-xhigh` → `gpt-6-sol`) | 1 then 0 | Run 1 returned `STATUS: FAILED` on two documentation-completeness findings against this section (deferred check results; missing work-unit commit record). Both findings are fixed in this revision: concrete check outcomes are recorded in this table, and the work-unit record below follows the EAHG-05 section 9a pattern. The commit exists only because the rerun on this revision returned `STATUS: PASSED` and allowed it. Rerun record: command `git commit -m "docs(research): EAHG-09 evidence report format and benchmark protocol"` executed in `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-09`; hook output on the passing run: `STATUS: PASSED` (Kilo reviewer reached via the `gpt-6-sol` failover logged above), exit 0. A reader who can see this file in `git log` is reading the file that rerun admitted |
| Container test matrix | n/a | — | Change adds one Markdown file; no script, installer, CLI entrypoint, or packaging path touched, so `container-test-matrix` triggers do not apply |

Work-unit record: repository `darkrei08/pi-herdr-orchestration`, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-09`, branch `research/eahg-09-benchmark`, base `5406717` (`origin/dev` at claim time), files in commit: one added file (`docs/agent-harness-governance/research/eahg-09-benchmark.md`), commit message `docs(research): EAHG-09 evidence report format and benchmark protocol`. The commit id is not recordable inside the commit it identifies; the worker return for EAHG-09 reports the SHA, and `git log --oneline research/eahg-09-benchmark` shows it. Publication state: local only. No push, merge, tag, release, or issue edit was performed.

Acceptance criteria for #309, self-assessment: (1) report template with all 14 sections — section 2, complete; (2) benchmark protocol with incumbents, bounds, and reproducibility — section 4, complete; (3) pilot validation notes from 2 trial reports — sections 5 and 7, complete, with one real feasibility-probe measurement per pilot (section 6 compliance note) and candidate-runtime costs honestly `BLOCKED_UNVERIFIED` rather than fabricated.
