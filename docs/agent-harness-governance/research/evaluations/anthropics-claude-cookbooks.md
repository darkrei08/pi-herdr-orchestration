# EAHG evaluation: anthropics/claude-cookbooks

| Field | Value |
| --- | --- |
| Candidate identity | `anthropics/claude-cookbooks` — https://github.com/anthropics/claude-cookbooks `[source]` |
| Package name(s) exactly as published | Python manifest name `anthropic-cookbook` version `0.1.0` at the pinned revision, commented in-source as a dummy build package (`pyproject.toml`, hatch wheel target) `[source]`; no npm package exists under `anthropic-cookbook` or `claude-cookbooks` (registry 404, S13) `[local-benchmark]` |
| Pinned revision | `5484c267fba9131143ec5490643ad424faba18b4` (default branch `main` HEAD, committer date 2026-12-09T16:30:25Z) `[source]` |
| Observation timestamp | 2026-12-11T10:45Z to 2026-12-11T10:47Z (measurement window) `[local-benchmark]` |
| Report ticket | EAHG-08 child ticket #322 `[source]` (`gh issue view 322 --repo darkrei08/pi-herdr-orchestration`) |
| Prior coverage | #308 register row only; the ticket's recorded search (`gh issue list --search "claude-cookbooks" --state all`, 2026-12-11) returned only #308 `[source]`; no dedicated candidate ticket or verdict exists |
| Online tools used | `gh` (authenticated, all GitHub state), `npm view` (view-only existence probes, S13), local `python3` timing harness. `exa` / `web_search` / `rich_fetch`: not used; no claim depends on them, no failure to record |
| Authorizations in force | Install / execute / configure: **no**. Read-only research only (ticket #322 allowed scope; worker brief). No issue edits, no pushes, merges, or tags |

Template and protocol: EAHG-09 sections 2 and 4 in `eahg-09/docs/agent-harness-governance/research/eahg-09-benchmark.md` (read directly in the EAHG-09 worktree) `[source]`. The template's merged-commit pin is not yet on `origin/dev` (`bd17d61`, this worktree's base); ticket #322 records the provisional reference and its re-pin gate `[source]`. Confidence on section wording: high (read in full); on pin stability: `BLOCKED_UNVERIFIED` until EAHG-09 lands on `dev`. Report path note: ticket #322 names `research/repositories/<slug>.md`; the worker brief for this evaluation overrides the path to `research/evaluations/anthropics-claude-cookbooks.md` and the commit message to `docs(research): evaluate anthropics-claude-cookbooks under EAHG-09 protocol`. The brief governs this file's location; the discrepancy is recorded here rather than silently resolved `[doc]`.

## S1. Purpose

Upstream purpose, in its own docs: "The Claude Cookbooks provide code and guides designed to help developers build with Claude, offering copy-able code snippets that you can easily integrate into your own projects" (`README.md` at pin) `[doc]`, and "A collection of Jupyter notebooks and Python examples for building with the Claude API" (`CLAUDE.md` at pin) `[doc]`. Local problem sentence: in this ecosystem the candidate could only serve as comparison evidence for Claude-API-specific agent patterns, because the installed harness already owns research routing, orchestration, and skills through other components (S5) `[independent-measurement]` (EAHG-05 inventory sections 1.5-1.9).

## S2. Architecture

- Runtime model: collection of Jupyter notebooks and Python examples, not a daemon, CLI, MCP server, or Pi package `[source]` (tree at pin: 726 blobs; 106 `.ipynb`, 164 `.py`, 96 `.md`) `[source]`.
- Entrypoint surfaces: per-directory notebooks with local `uv` environments (`pyproject.toml` per section directory), a dummy root package `anthropic_cookbook/__init__.py`, notebook test harness under `tests/notebook_tests/` and `scripts/test_notebooks.py` `[source]`.
- Principal sections by file count: `managed_agents/` (182 files, 22 notebooks), `capabilities/` (123), `claude_agent_sdk/` (95 files, 11 notebooks), `tool_use/` (35), `skills/` (33), `patterns/` (10 files, 5 notebooks), `evals/` (4) `[source]` (recursive tree listing at pin, single `gh api` call).
- External services contacted by the code paths: Anthropic Claude API (every recipe; prerequisite `ANTHROPIC_API_KEY` in root `.env.example`, key name only) `[doc]`; Claude Managed Agents hosted runtime (`managed_agents/README.md`: "Anthropic's hosted runtime for stateful, tool-using agents") `[doc]`; Claude Agent SDK with bundled CLI (`claude_agent_sdk/README.md`) `[doc]`; third-party integrations present in tree (`third_party/` Pinecone/VoyageAI paths in README table, `pymongo` and `voyageai` dependencies in `pyproject.toml`) `[source]`.
- Pattern reference implementation: `patterns/agents/` holds `basic_workflows.ipynb`, `routing`-family notebooks (`orchestrator_workers.ipynb`, `evaluator_optimizer.ipynb`, `async_multi_agent_orchestration.ipynb`, `latency_multi_agent.ipynb`), a `prompts/` directory, and `util.py`; its README names it the "Reference implementation for Building Effective Agents" `[source]`. Sampled notebook check: `basic_workflows.ipynb` has 7 cells demonstrating prompt chaining, parallelization, and routing over a local `llm_call`/`extract_xml` seam in `util.py` `[source]`.
- Registry: `registry.yaml` (35,828 B at pin) indexes recipes by title, path, authors, date, categories `[source]`.

## S3. Pinned source and commits

- Default-branch HEAD: `5484c267fba9131143ec5490643ad424faba18b4`, 2026-12-09T16:30:25Z, "feat: add PR review cookbooks for the Agent SDK and Managed Agents (#1011)" `[source]` (`gh api repos/anthropics/claude-cookbooks/commits/main`, exit 0).
- Repository pushed-at: 2026-12-10T16:19:04Z; created 2023-08-15T20:23:51Z; not archived; default branch `main` `[source]` (`gh repo view anthropics/claude-cookbooks --json ...`, exit 0).
- Latest release: none. `gh api repos/anthropics/claude-cookbooks/releases/latest` returned HTTP 404, exit 1, and the releases list (per_page=5) returned empty `[source]`. Release cadence: `BLOCKED_UNVERIFIED` in the template's release sense; commit cadence instead from the 5 newest commits: 2026-12-09, 2026-11-20, 2026-11-04 (x2), 2026-11-02 `[source]`.
- Manifest version: `pyproject.toml` `name = "anthropic-cookbook"`, `version = "0.1.0"`, `requires-python = ">=3.11,<3.13"`, with the in-source comment "Dummy package for build system" on the wheel target `[source]`. Manifest-vs-tag discrepancy: not applicable (no tags/releases exist to disagree with) `[source]`; the `0.1.0` string must not be read as a published release version.
- npm identity: no package under either plausible name (S13 probes, exit 1 each) `[local-benchmark]`. This candidate has no registry distribution channel; its distribution unit is the git tree at a pinned SHA plus `uv.lock` (412,014 B at pin) `[source]`.

## S4. Integration points

- Installable Pi surface: **none found**. The tree declares no `pi.extensions`, no `pi.skills`, no MCP server registration, no CLI on PATH; `anthropic_cookbook/` is a dummy package containing only `__init__.py` `[source]`.
- Would-be neighbours if any surface were adopted: documentation/research routing beside the `pi-data-search` skill and `@upstash/context7-mcp` (S5); agent-pattern guidance beside `pi-extensible-workflows` workflow recipes; skill-authoring examples beside the installed skill roots `[source]` (EAHG-05 sections 1.5, 1.7, 1.8).
- Credential surface adoption would require: `ANTHROPIC_API_KEY` (root `.env.example` key name) `[doc]` and, for one SDK recipe, `GITHUB_TOKEN` (`claude_agent_sdk/README.md` step 5, key name only) `[doc]`. No Pi settings key in the EAHG-05 inventory maps to either name `[source]`.

## S5. Same-problem incumbents

From the EAHG-05 inventory (observed 2026-12-10) plus a same-day local read for the brief-named incumbent `[independent-measurement]`:

| Incumbent | Version / identity | Load state (EAHG-05) | Overlap with candidate |
| --- | --- | --- | --- |
| `pi-data-search` skill (`/root/.agents/skills/pi-data-search/SKILL.md`, 4,143 B read 2026-12-11) | skill v1.0, license Apache-2.0 in frontmatter `[source]` | INSTALLED, LOADED (canonical skill root) `[source]` | Source discovery, official-docs and GitHub research routing — the candidate's notebooks are not a research-routing component |
| `@upstash/context7-mcp` | 2.2.5 via npx (EAHG-05 1.5) | LOADED, connected | Library/api documentation lookup |
| `exa`, `web_search`, `firecrawl-local` MCP, `browseros-neo` MCP | per EAHG-05 1.5 (firecrawl-local container loopback 3010; browseros-neo loopback 9010) | LOADED | Web discovery and fetch |
| `pi-extensible-workflows` + `@piewf/herdr` | 6.4.0 (EAHG-05 1.7) | INSTALLED, LOADED, ENABLED, INVOKED | Multi-agent orchestration runtime — overlaps `patterns/agents/`, `claude_agent_sdk/`, `managed_agents/` notebook topics |
| `pi-ext-roles` | 0.2.1, rev `58b4031932ba` (EAHG-05 1.9) | INSTALLED, LOADED, ENABLED | Role/skill allowlists — overlaps `skills/` notebook topic |
| Installed skill roots | 241 canonical entries in `/root/.agents/skills` (EAHG-05 1.8) | LOADED | Already embody the SKILL.md progressive-disclosure format the `skills/` notebooks teach |

No incumbent ships Claude-API-specific notebook recipes; equally, no incumbent needs one, because model/provider routing is multi-provider (EAHG-05 section 3: `opencode-go`, `cliproxyapi` routes) `[source]`.

## S6. Unique advantage

Falsifiable form: "`patterns/agents/` ships minimal runnable notebook references for five named workflow shapes — prompt chaining, routing, parallelization, orchestrator-workers, evaluator-optimizer — over a local `llm_call` seam (`util.py`), plus a latency/budget variant (`latency_multi_agent.ipynb`); no installed incumbent in S5 ships these as Claude-API notebook fixtures" `[source]` (directory listing + sampled `basic_workflows.ipynb` cell structure at pin). Secondary, method-level only: `cost_optimization/` and `latency_optimization/` notebooks frame pass-rate-vs-cost Pareto selection and time-to-first-token/task-time/accuracy selection `[doc]` (README table entries) — measurement-method patterns, not runnable advantages here.

What does **not** count as advantage: README superlatives ("fun and effective ways", "comprehensive guide", "production-ready") are `[upstream-claim]` and are excluded by protocol. The `managed_agents/` and `claude_agent_sdk/` recipes' advantage claims depend on Anthropic-hosted SDK/runtime surfaces that S7 shows conflict with installed owners; they are recorded as reference material only.

## S7. Cascade and conflict risks

- Second orchestration/runtime owner: `managed_agents/` targets Anthropic's hosted agent runtime and `claude_agent_sdk/` targets the Claude Agent SDK `[doc]`; adopting either beside `pi-extensible-workflows` 6.4.0 (EAHG-05 1.7, the installed orchestration owner) creates two competing workflow runtimes `[independent-measurement]`.
- Second model-routing surface: recipes hard-assume Claude models and `ANTHROPIC_API_KEY` billing `[doc]`; the installed estate already carries contested `*-model` alias definitions between `pi-ext-roles` and `pi-extensible-workflows` (EAHG-05 section 3, 5 of 21 keys contested). A Claude-only recipe estate would add a third, unprefixed routing assumption `[independent-measurement]`.
- Skill-definition duplication: copying `skills/custom_skills/` examples (3 custom skills at pin) into an installed skill root would collide with the 241-entry canonical root and the linker layout rules (EAHG-05 1.8); the format is already native here `[source]`.
- Event-handler collisions: none possible from reference use — notebooks register no Pi events (no extension entrypoint exists, S4) `[source]`. Any future port of pattern code into a Pi extension would inherit the `session_start`/`before_agent_start` contention already mapped in EAHG-05 section 8 `[independent-measurement]`.
- Environment conflict: `uv` + Jupyter kernel registration (`ipykernel install --user`, SDK README step 3) writes user-level kernel state outside Pi's package model `[doc]`.

## S8. Security, privacy, and supply-chain

- Transports/endpoints: Anthropic API over HTTPS is implied by SDK usage in every sampled recipe `[doc]`; per-notebook endpoint enumeration beyond the sampled files is `BLOCKED_UNVERIFIED` (bounded sampling; 106 notebooks not crawled). Third-party data paths named in tree/manifest: Pinecone, Voyage AI, MongoDB (`pymongo` dependency) `[source]`.
- Credential surfaces (names only, never values): `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, `TEST_MODE`, `MAX_TOKENS`, `DEBUG` (root `.env.example`) `[doc]`; `GITHUB_TOKEN` for one SDK recipe `[doc]`.
- Install scripts: root `pyproject.toml` sampled in full for the dependency block — no `preinstall`/`postinstall` hooks exist in the Python manifest sampled `[source]`; per-notebook `%pip install` cells were observed in structure only for one notebook and are `BLOCKED_UNVERIFIED` across the collection.
- Dependency provenance: root manifest lists 15 runtime dependencies (`anthropic>=2.0.0`, `claude-agent-sdk>=0.2.181`, `jupyter`, `pandas`, `voyageai`, `pymongo`, `pyjwt`, others) with a committed `uv.lock` (412,014 B) `[source]`. Distribution is git-tree-at-pin, not a registry tarball (S3), so lockfile integrity is the only provenance anchor `[source]`.
- Secrets hygiene upstream: `scripts/detect-secrets/` directory and `.pre-commit-config.yaml` present at pin `[source]`.
- Update channel: manual re-pin per evaluation; no auto-update surface adopted `[source]` (no package manager entry in `settings.json` packages per EAHG-05 1.3).

## S9. Maturity and license

- License: MIT in repository metadata (`licenseInfo.key = "mit"`) `[source]` **and** MIT in the `LICENSE` file at pin ("MIT License / Copyright (c) 2023 Anthropic", license blob `e0d914d8c81feba1a081620902f8c4877ad6313d`) `[source]`. The two sources agree; no disagreement to record. SPDX id: `MIT`.
- Maintenance signals: pushed 2026-12-10T16:19:04Z `[source]`; five newest commits span 2026-11-02 to 2026-12-09 `[source]`; open issues 417 `[source]` (`gh api repos/anthropics/claude-cookbooks --jq .open_issues_count`); not archived, not a fork `[source]`.
- Size: `diskUsage` 224,448 KB `[source]` (GitHub display size; sampled tree is 726 blobs).
- Display metadata only (never evidence): stars 56,087, forks 6,871 `[source]`.
- License consequence for this evaluation: MIT permits pattern/code reuse with attribution, so license blocks neither `REFERENCE_ONLY` nor a future `PORT_PATTERN`; it does not by itself justify either `[source]` (protocol section 1, rule 2).

## S10. Install, runtime, and context costs

- Install path from primary source: `uv sync --all-extras` plus `cp .env.example .env` with a real `ANTHROPIC_API_KEY` (`CLAUDE.md` Quick Start at pin) `[doc]`; SDK section additionally requires Node and the Claude Code CLI or the bundled SDK CLI (`claude_agent_sdk/README.md` step 1) `[doc]`.
- Platform prerequisites: Python `>=3.11,<3.13` and `uv` or pip `[source]` (`pyproject.toml`, `CONTRIBUTING.md`).
- Disk cost before install: repository `diskUsage` 224,448 KB `[source]`; installed-tree size `BLOCKED_UNVERIFIED` (no install performed or authorized).
- Runtime/process cost under reference-only use: zero resident processes, zero injected prompt/tool-schema tokens (no Pi surface exists, S4) `[source]`. Token overhead of any executed notebook: `BLOCKED_UNVERIFIED`.
- API-billing cost of execution: real mechanism `[doc]` (per-token Claude API billing, upstream-claimed model pricing not measured here) — recorded as cost class only, no number asserted.
- Proposed post-authorization runtime probe (UNEXECUTED): on a disposable host with a dedicated Anthropic key budget, `uv sync --all-extras && uv run python -m pytest tests/notebook_tests -x -q` timed per EAHG-09 section 4.4, paired against the incumbent manual procedure of reading docs via `pi-data-search`/context7 for the same questions. Not run in this evaluation: installation and key use were not authorized `[doc]`.

## S11. Workflow stages

- Served stage under this classification: **discovery** (research/chart reading), invoked read-only by the `researcher`/`scout` roles when a Claude-API-specific pattern question arises `[independent-measurement]` (role names per EAHG-05 1.9 allowlists).
- Explicitly not served: implement, verify, review, deliver, close as runnable code — the notebooks execute against Anthropic surfaces this lifecycle does not own (S7) `[source]`.
- Portable-pattern residue (no stage assigned by this report): the evaluator-optimizer and routing shapes (S6) and the cost/latency Pareto checklists would, if ever ported, serve the verify stage under a workflow-recipe owner. That conversion requires its own ticket with a demonstrated recipe gap; this report does not demonstrate one against `pi-extensible-workflows` pinned source `[doc]`.

## S12. Candidate owner

- Owner repository if adopted as reference: `darkrei08/pi-herdr-orchestration` — the research registry that holds this report `[doc]`.
- Named sub-owner: `docs/agent-harness-governance/research/evaluations/anthropics-claude-cookbooks.md` (this file) as the comparison-evidence record; no package, skill, or extension sub-owner is named, because nothing is installed `[doc]`.
- Runtime owner: none. If a future ticket converts the S11 residue to `PORT_PATTERN`, the sub-owner decision (workflow recipes inside `pi-herdr-orchestration` vs `pi-extensible-workflows`) belongs to that ticket and is `BLOCKED_UNVERIFIED` here `[doc]`.

## S13. Benchmark method and results

Waiver first: candidate **runtime** benchmark is waived per EAHG-09 section 4.5 — installation is not authorized for EAHG-08 research, and execution additionally requires a `uv` environment plus a billed `ANTHROPIC_API_KEY` `[doc]`. The exact proposed command is recorded UNEXECUTED in S10. What was run instead: deterministic metadata-level microbenchmarks (section 4.5 style) plus incumbent-side CLI timings, labelled as such. No candidate runtime number is claimed anywhere in this report.

Reproducibility fields (all runs): host `Linux herdr 7.0.14-30-pve #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux` `[runtime]`; RAM 38,512 MB total / 11,154 MB available (`free -m` at 10:45Z) `[runtime]`; node `v22.23.4`, npm `12.2.3`, gh `2.46.0` `[runtime]`; working directory `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-322` `[runtime]`; candidate pin `5484c267fba9131143ec5490643ad424faba18b4` `[source]`; incumbent `pi` 1.8.0 `[runtime]`. Method: `python3` `subprocess`, `time.perf_counter()`, per-run UTC start timestamps, timeouts 20 s (metadata/npm) and 60 s (local CLI) per section 4.4. RSS: `ru_maxrss` cumulative-max across children (57,364 KB before candidate runs; 97,580 KB ceiling after incumbent runs) — recorded as an upper bound only, per the section 6 caveat in EAHG-09 `[local-benchmark]`.

| # | Metric | Exact command | Runs (ms) | Exits | Median (ok) | Category |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Candidate metadata fetch (network path only — NOT candidate runtime) | `gh api repos/anthropics/claude-cookbooks --jq .full_name` x5, timeout 20 s, starts 10:46:53Z-10:46:56Z | 820.6, 764.3, 706.2, 742.3, 738.0 | 0,0,0,0,0 | 742.3 ms (min 706.2) | `[local-benchmark]` |
| 2 | Incumbent cold start (incumbent-side only) | `pi --version` x5, timeout 60 s, starts 10:46:57Z-10:47:01Z, output `1.8.0` | 824.2, 870.8, 1118.7, 970.4, 907.2 | 0,0,0,0,0 | 907.2 ms (min 824.2) | `[local-benchmark]` |
| 3 | Registry existence probe | `npm view anthropic-cookbook version license repository.url`, 1 run, timeout 20 s | 1780.8 | 1 (`E404`) | n/a | `[local-benchmark]` |
| 4 | Registry existence probe | `npm view claude-cookbooks version license repository.url`, 1 run, timeout 20 s | 1173.1 | 1 (`E404`) | n/a | `[local-benchmark]` |

Raw measurement log retained at `/tmp/eahg322_measurements.log` on this host (session artifact, not committed) `[runtime]`. Complexity metric (section 4.2 #9): 726 blobs, 106 notebooks, 164 Python files, 96 Markdown files, 15 root runtime dependencies at pin `[source]`. Token overhead metric: 0 injected tokens under reference-only use (no surface, S4) `[source]`; executed-notebook token cost `BLOCKED_UNVERIFIED`.

Reading: rows 1-2 measure the evidence-fetch path and the installed incumbent's CLI start; they evidence feasibility of re-running this evaluation, not candidate performance. Row 1 vs row 2 closeness (742.3 vs 907.2 ms medians) says nothing about the candidate beating the incumbent on any capability metric — no such comparison is made.

## S14. Recommendation

**`REFERENCE_ONLY`**

Deciding evidence:

- No installable Pi surface exists (S4, `[source]`: no `pi.extensions`/`pi.skills`/MCP/CLI; dummy package only), so `ADOPT`/`INTEGRATE`/`REPLACE_EXISTING` have no integration point to attach to, and protocol rule 2 bars them on `[upstream-claim]` alone in any case.
- Runnable paths assume Anthropic SDK/hosted runtimes plus a billed API key (S2/S7/S10, `[doc]`), which conflict with the installed owners `pi-extensible-workflows` 6.4.0 and multi-provider routing (S5/S7, `[independent-measurement]`). Taking the code would import a second runtime estate; nothing in this ticket authorizes that.
- Verified transferable content is pattern-level: the five `patterns/agents/` workflow shapes and the cost/latency selection checklists (S6, `[source]`/`[doc]`). MIT license in both metadata and LICENSE file (S9, `[source]`) makes future pattern reuse license-clean, but no incumbent recipe gap was demonstrated against pinned `pi-extensible-workflows` source, so `PORT_PATTERN`/`EXTEND_EXISTING` are not earned by this evidence set.
- Maintenance is active and license is clear (S9, `[source]`), so `REJECT` (which needs a disqualifying verified fact) is not warranted either; the repo remains legitimate comparison evidence.

Open questions for a human:

1. Does a named workflow-recipe gap exist in `pi-extensible-workflows` for evaluator-optimizer/routing recipes? If yes, open a separate ticket to convert the S11 residue to `PORT_PATTERN` with that owner decision (S12).
2. Re-pin timing: this report pins `5484c26` (2026-12-09). Re-evaluation trigger: a new default-branch HEAD cited by a future ticket, or EAHG-09's merged-SHA pin landing on `dev` (header note).
3. Registry/path reconciliation: ticket #322 path (`repositories/`) vs brief path (`evaluations/`) — EAHG-13 registry owner to confirm the canonical home when both land.

This section records proposals separately from approved execution; nothing here authorizes installation (S10 probe remains UNEXECUTED).

## Findings

| # | Identity | Pinned revision | Source path / exact command | Category | Confidence | Limitations | Timestamp (UTC) | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | `anthropics/claude-cookbooks` identity + HEAD | `5484c267fba9` | `gh api repos/anthropics/claude-cookbooks/commits/main --jq '.sha,.commit.committer.date'` exit 0 | `[source]` | high | Default branch read from `gh repo view` first (`main`), per ticket instructions | 2026-12-11T10:45Z | Header, S3 |
| F2 | License MIT, both sources agree | `5484c26` | `gh repo view ... --json licenseInfo` → `mit`; `gh api .../license` → SPDX `MIT`, blob `e0d914d`; LICENSE file head read via contents API | `[source]` | high | Full LICENSE body sampled (8 lines), not byte-compared | 2026-12-11T10:45Z | S9, S14 |
| F3 | No releases; no npm package | registry n/a | `gh api .../releases/latest` 404 exit 1; `npm view anthropic-cookbook ...` E404 exit 1 (1780.8 ms); `npm view claude-cookbooks ...` E404 exit 1 (1173.1 ms) | `[source]` + `[local-benchmark]` | high | npm probes cover the two plausible names only | 2026-12-11T10:47Z | S3, S13 |
| F4 | Tree shape: 726 blobs, 106 notebooks, section counts | `5484c26` | `gh api repos/anthropics/claude-cookbooks/git/trees/5484c26...?recursive=1` summarized locally (one call) | `[source]` | high | Counts are blob counts at pin; directory sizes not byte-summed | 2026-12-11T10:46Z | S2, S13 complexity |
| F5 | Pattern notebooks are minimal references over a local seam | `5484c26` | `patterns/agents/` listing + `patterns/agents/README.md` + cell-structure parse of `basic_workflows.ipynb` (7 cells) via contents API | `[source]` | medium | One notebook cell-parsed; other four pattern notebooks listed, not parsed | 2026-12-11T10:46Z | S2, S6, S14 |
| F6 | SDK/Managed-Agents paths require key + Anthropic runtimes | `5484c26` | `claude_agent_sdk/README.md`, `managed_agents/README.md`, root + section `.env.example` (key names only) via contents API | `[doc]` | high | Per-notebook prerequisite variance not enumerated | 2026-12-11T10:46Z | S7, S8, S10 |
| F7 | Incumbent overlap (research/docs/orchestration/skills owned) | EAHG-05 @ 2026-12-10 | EAHG-05 inventory sections 1.3, 1.5, 1.7-1.9, 3, 8; `/root/.agents/skills/pi-data-search/SKILL.md` read 2026-12-11 | `[independent-measurement]` | high | EAHG-05 load states are 2026-12-10 observations, not re-probed per component today | 2026-12-11T10:46Z | S5, S7, S14 |
| F8 | Metadata fetch median 742.3 ms (network path) | n/a (fetch path) | `gh api repos/anthropics/claude-cookbooks --jq .full_name` x5 timed, timeout 20 s | `[local-benchmark]` | medium | Measures `gh`+network, never candidate runtime; single session, single host | 2026-12-11T10:46Z | S13 |
| F9 | Incumbent `pi --version` median 907.2 ms | `pi` 1.8.0 | `pi --version` x5 timed, timeout 60 s | `[local-benchmark]` | medium | Incumbent-side only; RSS is cumulative-max ceiling (97,580 KB) | 2026-12-11T10:47Z | S13 |
| F10 | Candidate runtime cost/behaviour | `5484c26` | — (installation not authorized; S10 command recorded UNEXECUTED) | `BLOCKED_UNVERIFIED` | n/a | Would settle it: authorized disposable-host run per S10 with its own key budget | 2026-12-11T10:47Z | S10, S13 waiver |

## Gaps and BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| Candidate runtime latency/RSS/token cost (F10) | No install or API-key use authorized | S10 proposed probe on a disposable host with a dedicated key budget |
| Per-notebook endpoints and `%pip` cells across 106 notebooks | Bounded sampling (repo metadata, README/docs, listings, samples) per brief | Full tree crawl in a dedicated security-review ticket |
| EAHG-09 template merged-SHA pin | Template lives on `research/eahg-09-benchmark` (`26ac519`), absent from `origin/dev` `bd17d61`; ticket records the re-pin gate | EAHG-09 landing on `dev`, then re-pin this report's header |
| Workflow-recipe gap for evaluator-optimizer/routing in `pi-extensible-workflows` 6.4.0 pinned source | Not demonstrated in this bounded evaluation (would be needed for `PORT_PATTERN`/`EXTEND_EXISTING`) | Separate ticket reading the installed workflow recipes at pin |
| Report canonical path (`repositories/` vs `evaluations/`) | Ticket #322 and worker brief disagree; brief governed here | EAHG-13 registry decision when both branches land |

## Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Repository lint | `node scripts/lint.mjs` (in worktree `eahg-322`) | 0 | `lint: 82 files clean` |
| GGA pre-commit gate | implicit on `git commit` | recorded at commit time | see commit-worker return |
| Container test matrix | n/a | — | Docs-only change (one Markdown file); no script, installer, CLI entrypoint, or packaging path touched |

Work-unit record: repository `darkrei08/pi-herdr-orchestration`, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-322`, branch `research/eval-322-cookbooks`, base `bd17d61` (`origin/dev`) `[source]` (`git status`/`git log` at claim time). Files in commit: one added file (this report). Commit message: `docs(research): evaluate anthropics-claude-cookbooks under EAHG-09 protocol`. The commit id is not recordable inside the commit it identifies; the worker return reports the SHA. Publication state: local only. No push, merge, tag, release, issue edit, install, or clone into the worktree was performed.
