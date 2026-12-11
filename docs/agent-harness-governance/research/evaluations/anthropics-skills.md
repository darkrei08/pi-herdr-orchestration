# EAHG-09 evaluation: anthropics/skills

## Header block

| Field | Value |
| --- | --- |
| Candidate identity | `anthropics/skills` — https://github.com/anthropics/skills [source] (`gh repo view anthropics/skills --json nameWithOwner,url`, 2026-12-11T10:45:20Z) |
| Package name as published | No npm package found: `npm view anthropics-skills version license repository.url` exit 1, E404; `npm view @anthropic/skills version` exit 1, E404 [independent-measurement]. Distribution is the Claude Code plugin marketplace `.claude-plugin/marketplace.json` (`name: anthropic-agent-skills`, `metadata.version: 1.0.0`) at the pinned revision [source] |
| Pinned revision | `c82f95bc9d46711013adb11f692bcd915f559ce0` (`main` HEAD, committer date 2026-12-04T17:28:56Z, "Update claude-api skill: harness audit, vision, and SDK examples (#2335)") [source] (`gh api repos/anthropics/skills/commits/main --jq '.sha, .commit.committer.date, .commit.message'`) |
| Observation window | 2026-12-11T10:45:20Z to 2026-12-11T10:52:00Z [independent-measurement] |
| Report ticket | #321 "Evaluate anthropics/skills under the EAHG-09 protocol" (`gh issue view 321 --repo darkrei08/pi-herdr-orchestration`) [independent-measurement] |
| Prior coverage | #308 (EAHG-08 register row for `anthropics/skills`; no dedicated candidate ticket with a recorded verdict before #321, per #321 body) [independent-measurement]; EAHG-09 pilots (`mobile-next/mobile-mcp`, `FedericoCasarella/code-maxxer-2`) are template pilots, not this candidate [doc] |
| Online tools used | `gh` (authenticated) for all GitHub state [independent-measurement]; `npm view` (view-only, two E404 results above) [independent-measurement]. `exa` attempted in the EAHG-09 template session and failed there (`Missing EXA_API_KEY`); not used for candidate claims here [doc]. `web_search` / `rich_fetch`: not used; no claim depends on them [independent-measurement] |
| Authorizations in force | Install / execute / configure: **no** [independent-measurement] (#321 "Allowed scope": read-only research, no installs; brief for this evaluation: "NO installs, no activation"). Reads were bounded to `gh` metadata, tree listing, `README.md`, `LICENSE.txt` files, and sampled `SKILL.md` / script files at the pinned SHA, fetched via `gh api .../contents/<path>?ref=<SHA>` into `/tmp` (outside the worktree) [independent-measurement] |
| Host | Linux herdr 7.0.14-30-pve x86_64 GNU/Linux; 38512 MB total RAM, 11626 MB available at benchmark time; `gh` 2.46.0, node v22.23.4, npm 12.2.3, `pi` 1.8.0 [runtime] (`uname -a`, `free -m`, `--version` probes, 2026-12-11T10:47Z) |
| Report path note | This brief directs `docs/agent-harness-governance/research/evaluations/anthropics-skills.md` and commit `docs(research): evaluate anthropics-skills under EAHG-09 protocol`. #321 body and EAHG-09 §2 name `docs/agent-harness-governance/research/repositories/<slug>.md` (layout owned by EAHG-13). Both namings recorded here; the brief path is used. No template content is restated or forked [doc] |

Confidence key: **high** = direct `gh` output at the pinned SHA or direct local filesystem read in this session; **medium** = sampled files (12 of 19 `SKILL.md`, 18 of 18 present `LICENSE.txt`) read at the pinned SHA; **low** = inferred from sampled frontmatter only. Limitations are stated per section.

## S1. Purpose

Upstream: "Public repository for Agent Skills" / "Skills are folders of instructions, scripts, and resources that Claude loads dynamically to improve performance on specialized tasks" [doc] (`README.md` at `c82f95b`, `gh repo view` description). It demonstrates what is possible with Claude's skills system and ships the document creation/editing skills behind Claude's file capabilities as reference implementations [doc] (`README.md`, "About This Repository").

Local problem: this ecosystem has no dedicated skill for reading, creating, validating, or editing Office/PDF documents (`.docx`/`.pptx`/`.xlsx`/`.pdf`) with bundled validators; the installed skill set covers business workflows and code workflows but not document pipelines [independent-measurement] (canonical root listing, §S5).

## S2. Architecture

- Runtime model: **static skill collection, no daemon, no server, no entrypoint binary** [source] (recursive tree at `c82f95b`: 469 blobs; 158 `.md`, 74 `.py`, 2 `.js`; no `package.json`, no `pyproject.toml` in tree). Skills are loaded by the host (Claude Code / Claude.ai / Claude API upstream) from a folder containing `SKILL.md` [doc] (`README.md`, "Creating a Basic Skill").
- Structure [source] (`gh api repos/anthropics/skills/git/trees/c82f95b...?recursive=1`):
  - `skills/<name>/SKILL.md` × 19: `academy-guide`, `algorithmic-art`, `brand-guidelines`, `canvas-design`, `claude-api`, `discernment-nudge`, `doc-coauthoring`, `docx`, `frontend-design`, `internal-comms`, `mcp-builder`, `pdf`, `pptx`, `skill-creator`, `slack-gif-creator`, `theme-factory`, `web-artifacts-builder`, `webapp-testing`, `xlsx`.
  - `skills/<name>/LICENSE.txt` × 18 (all except `doc-coauthoring`) [source] (tree listing; §S9).
  - Bundled Python under `skills/docx/scripts/`, `skills/pdf/scripts/`, `skills/pptx/scripts/`, `skills/xlsx/scripts/` (Office OOXML helpers, XSD schemas, `validate.py`, `soffice.py`), `skills/mcp-builder/scripts/connections.py` + `requirements.txt`, `skills/webapp-testing/scripts/with_server.py`, `skills/skill-creator/{agents,assets,eval-viewer,references,scripts}` [source] (tree listing + sampled files, §S8).
  - `.claude-plugin/marketplace.json` grouping the 19 skills into 5 plugins: `document-skills` (xlsx, docx, pptx, pdf), `example-skills` (12 skills), `claude-api`, `academy-guide`, `discernment-nudge` [source] (pinned `marketplace.json`, fetched via `gh api`).
  - `spec/agent-skills-spec.md` is a 87-byte pointer to https://agentskills.io/specification [source]; `template/SKILL.md` is a minimal `name`/`description` frontmatter template [source].
- Data flow: host model reads `SKILL.md` instructions on activation, then optionally runs bundled scripts with host-supplied file paths/commands [doc] (`README.md`; sampled `skills/webapp-testing/scripts/with_server.py` docstring: server command and port are host arguments) [source]. No network endpoint is hardcoded in the sampled scripts (§S8).
- External services contacted: none by the skill folders themselves [source] (sampled scripts import only stdlib + `mcp`/`defusedxml`, §S8). Upstream host services (Claude Code plugin marketplace, Claude.ai, Claude API) are distribution channels, not runtime dependencies of the folders [doc] (`README.md`, "Try in Claude Code, Claude.ai, and the API").

## S3. Pinned source and commits

| Item | Value | Tag / command |
| --- | --- | --- |
| Default branch | `main` | [source] `gh repo view anthropics/skills --json defaultBranchRef` |
| HEAD SHA | `c82f95bc9d46711013adb11f692bcd915f559ce0`, 2026-12-04T17:28:56Z | [source] `gh api repos/anthropics/skills/commits/main --jq '.sha, .commit.committer.date'` |
| Latest release | **none**: `latestRelease: null`; `gh api repos/anthropics/skills/releases/latest` → HTTP 404; `releases?per_page=5` → length 0 | [independent-measurement] |
| Manifest version | No root `package.json`; marketplace `metadata.version: 1.0.0` [source]. No release-tag vs manifest discrepancy is computable because there are no tags/releases | [source] |
| Repo size | `diskUsage: 6003` KB (~6.0 MB) | [independent-measurement] `gh repo view --json diskUsage` |
| npm | E404 for both `anthropics-skills` and `@anthropic/skills` (exit 1 each) | [independent-measurement] `npm view ...` (§Header) |
| Maintenance cadence (commits, not releases) | Last 10 commits span 2026-09-29 to 2026-12-04; 5 commits since 2026-11-04 (`commits?per_page=100&since=...` → 5) | [independent-measurement] `gh api repos/anthropics/skills/commits?per_page=10` |
| Notable recent commit | `2c5958e` (2026-11-06) "Move Office skills to the Apache 2.0 license (#2146)" — the document skills' Apache grant is dated ~5 weeks before the pin | [independent-measurement] (same commits listing) |

Release cadence: `BLOCKED_UNVERIFIED` as a release cadence (no releases exist); commit cadence above is the substitute signal. Confidence: high for SHA/releases/size; high that the Office license change is recent (single dated commit subject).

## S4. Integration points

Pi integration surface for skills is a directory containing `SKILL.md` under a discovered skill root [independent-measurement] (EAHG-05 §1.8: canonical `/root/.agents/skills` 241–243 entries, Pi-only `/root/.pi/agent/skills`, package-provided roots; §1.9 role allowlists). Candidate `SKILL.md` files use the same `name` + `description` frontmatter shape [source] (sampled 12 frontmatters: `name`, `description`, most with `license: Complete terms in LICENSE.txt`; `skill-creator` and `doc-coauthoring` lack a `license` key).

| Surface | Candidate fit | Incumbent beside it | Tag |
| --- | --- | --- | --- |
| Canonical skill root `/root/.agents/skills/<name>/` (single physical copy, linked into harness roots per AGENTS.md skill-layout rule) | 19 folders are drop-in shaped; README install path is Claude-specific (`/plugin marketplace add anthropics/skills`) [doc], **not** a Pi install path | 242-entry canonical root incl. SMB skills and `skill-creator` [independent-measurement] (local listing) | [source] + [independent-measurement] |
| Pi-only root `/root/.pi/agent/skills/` | Must **not** be used for these (AGENTS.md: Pi-only root holds only Pi-exclusive skills; a shared skill there is a duplicate the linker removes) [doc] | 9 Pi-only skills (§S5) | [doc] |
| Role allowlists (`pi-ext-roles` settings/roles, EAHG-05 §1.9) | No candidate name is in the root 17-entry allowlist [independent-measurement]; `developer`/`researcher`/`scout` roles declare no `!*` bound, inheritance `BLOCKED_UNVERIFIED` in EAHG-05 | `image-generation`, `engineering-excellence`, `skill-creator` absent from root list as `gentle-ai-skill-creator` pattern shows naming discipline [independent-measurement] (EAHG-05 §1.9) | [independent-measurement] |
| `pi.skills` package declaration | No `package.json` / `pi` manifest in candidate [source] (tree); would need a local package wrapper or plain root copy — plain root copy matches incumbent procedure (canonical root is read directly) | `/root/.pi/agent/package.json` `pi.skills: ["skills"]` [independent-measurement] (EAHG-05 §1.4/§1.8) | [source] |
| MCP registration | Candidate includes **no MCP server**; `mcp-builder` is instructions + a client helper script [source] (`connections.py` imports `mcp.client.*`) | `builtin:mcp` incumbents (codegraph, browseros-neo, firecrawl-local) [doc] (EAHG-09 §4.3) | [source] |
| CLI on PATH | None; bundled scripts are invoked by the model/host per `SKILL.md`, e.g. `scripts/with_server.py --server ... --port ...` [source] | `pi`, `gh`, `herdr` CLIs [runtime] (§S13) | [source] |

"No integration point found" is false for the skill-root surface; it is true for package/MCP/CLI surfaces. Confidence: high for shape match (sampled frontmatter + EAHG-05 root inventory); **medium** for load behaviour — no Pi load probe was authorized (§S13 waiver), so "Pi discovers and activates these folders unchanged" is `BLOCKED_UNVERIFIED` until the §S13 probe runs.

## S5. Same-problem incumbents

From EAHG-05 inventory (verified against local filesystem 2026-12-11):

| Incumbent | Load state / version | Overlap with candidate | Tag |
| --- | --- | --- | --- |
| Anthropic Small Business skills in canonical root: 41 spot-checked names (`ad-manager`, `ap-processor`, `business-pulse`, `cash-flow-snapshot`, `crm-autopilot`, `inbox-manager`, `invoice-chase`, `lead-finder`, `lead-triage`, `month-end-prep`, `proposal-builder`, `report-builder`, `smb-router`, `tax-prep`, …) all present, 0 missing of 41 checked | INSTALLED in `/root/.agents/skills` (243 entries total at observation); LOADED as available skills in this session | Business-ops problem (ads, AP, payroll, CRM, leads). **No name overlap** with the 19 candidate skills; nearest neighbours are `internal-comms`≈`inbox-manager`/`proposal-builder` (writing), `brand-guidelines`≈`brand-style` (different problem: Anthropic brand vs owner brand) [independent-measurement] (local `ls` + spot-check script) | [independent-measurement] |
| Pi adapter `anthropic-small-business-pi` | Present only in the governance worktree `skills/anthropic-small-business-pi/SKILL.md`; **absent** from `/root/.agents/skills` and `/root/.pi/agent/skills` [independent-measurement] (`ls` both roots) | Router/contract for the SMB set; not a candidate equivalent | [independent-measurement] |
| Canonical `skill-creator` (`/root/.agents/skills/skill-creator`, `license: Apache-2.0`, author `gentleman-programming`, 2 files, 7410 B total) | INSTALLED, LOADED (listed in available skills) | **Direct name collision** with candidate `skill-creator` (33,168 B `SKILL.md` alone, plus `eval-viewer/`, `scripts/`, `references/`) [independent-measurement] (local read + pinned sample) | [independent-measurement] + [source] |
| Gentle `gentle-ai-skill-creator` (`npm:gentle-pi` → `./skills`, 3230 B) | INSTALLED, LOADED, ENABLED (package-provided root; renamed to avoid the collision above) | Same problem as candidate `skill-creator`; the rename is the incumbent precedent for collision handling [independent-measurement] (EAHG-05 §1.8; local read) | [independent-measurement] |
| Matt Pocock / Gentle writing & review skills: `writing-for-agents`, `code-review`, `tdd`, `research`, `grilling`, `cognitive-doc-design` (canonical / `.claude/skills`) | INSTALLED, LOADED | Overlap candidate `doc-coauthoring` (structured co-authoring workflow) and `internal-comms` functionally; no name overlap [independent-measurement] (canonical listing) | [independent-measurement] |
| Frontend incumbents: `impeccable` (64 files, 24,224,389 B), `design-taste-frontend`, `phantom-ui`, `emil-design-eng`, `apple-design` | INSTALLED in canonical root | Overlap candidate `frontend-design` (9390 B sampled) and `canvas-design`/`theme-factory` (design-output skills); no name overlap [independent-measurement] (local `ls`/sizes) | [independent-measurement] |
| Web testing incumbents: `chrome-cdp` skill, `container-test-matrix` (Pi-only), BrowserOS neo MCP | INSTALLED / LOADED (EAHG-05 §1.8, §4.3) | Overlap candidate `webapp-testing` (Playwright + `with_server.py`); different mechanism (local Playwright vs browser profile / containers) [source] (pinned `webapp-testing` frontmatter + script) | [source] |
| Document skills (`docx`/`pdf`/`pptx`/`xlsx`) | **None installed by name** in canonical, Pi-only, `.claude`, or `.codex` roots [independent-measurement] (name-intersection script: canonical hits = `skill-creator` only) | This is the gap (§S6). Adjacent: `report-builder`/`proposal-builder` (SMB) produce documents via connectors/CSV, they do not edit OOXML/PDF files [independent-measurement] | [independent-measurement] |

Baseline rule (§4.3): incumbents above are the paired baselines for §S13; no empty baseline is used. Confidence: high for presence/absence by name (direct local listing); medium for functional-equivalence judgements (based on descriptions/frontmatter, not execution).

## S6. Unique advantage

Falsifiable claim: **"The candidate's `document-skills` subset (`docx`, `pdf`, `pptx`, `xlsx`) can read, create, edit, and validate Office/PDF files using bundled Python OOXML validators (`scripts/office/validate.py`, `soffice.py`, XSD schemas — 74 `.py` files in tree), which no installed incumbent skill provides by name or by bundled-validator mechanism."** [source] (tree listing; sampled `docx/SKILL.md` script references `scripts/office/soffice.py`, `scripts/office/validate.py`; name-intersection = no incumbent, §S5).

Secondary, weaker advantages recorded as [upstream-claim] only and **not** counted as deciding advantage: candidate `skill-creator` ships an eval loop (`eval-viewer/`, `scripts/`) larger than the incumbent's (33,168 B vs 4,038 B `SKILL.md`) [source] (pinned sample vs local read); candidate `claude-api` is a 114,980 B API/SDK reference [source] (pinned sample). Both are blocked by collision/context cost (§S7, §S10) regardless of quality.

## S7. Cascade and conflict risks

| # | Risk | Collides with | Evidence / tag |
| --- | --- | --- | --- |
| 1 | **`skill-creator` name collision (hard blocker for whole-repo copy)** — identical skill `name:` in canonical root, gentle-pi package (renamed `gentle-ai-skill-creator` precisely to avoid this), and candidate | Canonical `skill-creator`; `gentle-ai-skill-creator` | [independent-measurement] (frontmatter reads) + [source] (pinned frontmatter `name: skill-creator`) |
| 2 | Canonical-copy violation if copied to both `/root/.agents/skills` and `/root/.pi/agent/skills` (or into `.claude`/`.codex` as real dirs instead of links) — AGENTS.md: one physical copy, linker places it; Pi-only root duplicates are removed by the linker | Skill-layout rule; existing 104 symlinks in `/root/.claude/skills` | [doc] (AGENTS.md skill layout; EAHG-05 §1.8 counts) |
| 3 | Linker prerequisite missing on this host: `/root/git/personale/dotenv/` (AGENTS.md's `agents/link-skills.mjs` home) does not exist at observation; consistent with EAHG-05 §1.11 dangling `~/.gga` into the same absent checkout | Install procedure for any new canonical skill | [independent-measurement] (`ls` → No such file or directory) |
| 4 | Bundled scripts execute host commands: `webapp-testing/scripts/with_server.py` runs a host-supplied server command via `subprocess` [source]; `docx/pptx/xlsx` scripts invoke LibreOffice (`soffice.py`) [source] (sampled references). Activation of these skills is therefore code execution, not prose-only | Approval/checkpoint policy for shell execution; `container-test-matrix` discipline | [source] |
| 5 | Context bloat if all 19 skills are loaded: sampled `SKILL.md` sizes sum to 245,822 B for 12 skills alone (`claude-api` 114,980 B, `skill-creator` 33,168 B, `pptx` 28,365 B) | Prompt/context budget (276k compaction trigger) | [source] (pinned samples, byte counts) |
| 6 | Trigger-description collisions (functional, not nominal): candidate `frontend-design` vs `impeccable`/`design-taste-frontend`; `webapp-testing` vs `chrome-cdp`; `internal-comms` vs `inbox-manager` — both may claim the same user request | Named incumbents §S5 | [independent-measurement] (descriptions) |
| 7 | No event-handler / port / daemon collisions: candidate registers no extension, hook, or server [source] (tree: no extension entrypoints) | — | [source] |

Confidence: high for risks 1–3, 7 (direct reads); medium for 4–6 (sampled scripts/descriptions, not executed).

## S8. Security, privacy, and supply-chain

- Transports/endpoints: sampled scripts import stdlib plus `mcp` (`mcp-builder/scripts/connections.py`: `mcp.client.sse`, `stdio`, `streamable_http`) [source] and `defusedxml` (`docx/scripts/office/validate.py`) [source]. No hardcoded URL, host, or credential key was found in the sampled scripts; connection targets are host/configuration-supplied in `connections.py` by design [source] (sampled 4,875 B file). Exact endpoint surface for the remaining ~70 `.py` files: `BLOCKED_UNVERIFIED` (bounded sampling; full enumeration required before any activation).
- Credential surfaces: none observed in sampled frontmatter/scripts [source] (sampled 12 `SKILL.md` + 3 scripts). `claude-api` skill documents Anthropic API keys by topic [upstream-claim] (description/frontmatter only, body not audited line-by-line) — `BLOCKED_UNVERIFIED` for key-handling instructions until read.
- Install scripts: none — no `package.json`, hence no `preinstall`/`postinstall` [source] (tree listing). Python deps are declared only in `skills/mcp-builder/scripts/requirements.txt` and `skills/slack-gif-creator/requirements.txt` [source] (tree); contents not sampled → `BLOCKED_UNVERIFIED`.
- Dependency provenance: distribution is git-clone-from-GitHub or Claude plugin marketplace, **not** a registry tarball with lockfile integrity [doc] (`README.md` plugin flow). `THIRD_PARTY_NOTICES.md` (46,162 B) attributes bundled third-party components under BSD 2-Clause, GPL v3.0, MIT-CMU (HPND), and OFL 1.1 headings [source] (pinned file headings).
- Update channel: manual re-copy/re-clone at a new pinned SHA; no auto-update mechanism in the folders [source] (no manifest/updater in tree). Upstream disclaimer applies: "provided for demonstration and educational purposes only… Always test skills thoroughly" [doc] (`README.md`, "Disclaimer") — recorded as the upstream's own risk statement, not adopted as a local verdict.

## S9. Maturity and license

| Signal | Value | Tag |
| --- | --- | --- |
| Repo license metadata (`gh repo view --json licenseInfo`) | `null` | [independent-measurement] |
| License API (`gh api repos/anthropics/skills/license`) | HTTP 404 (no root `LICENSE` file; root tree = `.gitignore`, `README.md`, `THIRD_PARTY_NOTICES.md` only) | [independent-measurement] + [source] |
| Per-skill `LICENSE.txt` | 18 of 19 skills carry a full Apache-2.0 text (11,345 B typical; `Copyright 2026 Anthropic, PBC` on most; Office four carry the unfilled `[yyyy] [name of copyright owner]` template) [source] (all 18 present `LICENSE.txt` fetched at the pin and read) | [source] |
| `doc-coauthoring` | **No `LICENSE.txt`, no `license:` frontmatter key** — the only unlicensed skill; default all-rights-reserved reading governs (§1 rule 3: restrictive reading wins) [source] (tree + sampled frontmatter keys `name, description` only) | [source] |
| `frontend-design` LICENSE.txt | Apache-2.0 text without a `Copyright ...` line (10,174 B; ends at "END OF TERMS AND CONDITIONS") [source] (tail read) | [source] |
| `skill-creator` (candidate) | Has `LICENSE.txt` (Apache-2.0) but **no** `license:` frontmatter key [source] | [source] |
| README claim | "Many skills in this repo are open source (Apache 2.0)… document skills… are also open source (Apache 2.0)" [doc] — consistent with per-skill files for 18/19; the repo-level `null` is **not** a contradiction but a missing root license, recorded as disagreement between metadata (null) and per-skill files (Apache-2.0) | [doc] + [source] |
| History | Office skills moved to Apache-2.0 on 2026-11-06 (`2c5958e`, #2146) — grant is ~5 weeks old at the pin [independent-measurement] | [independent-measurement] |
| Created / pushed / archived | Created 2025-09-22T15:53:31Z; pushed 2026-12-04T17:29:03Z; `isArchived: false`; default branch `main` | [independent-measurement] (`gh repo view`) |
| Open issues | 485 (`issues.totalCount`) — display/maintenance signal only, never evidence for classification | [independent-measurement] |
| Stars / forks | 206,938 / 24,239 — display metadata only (EAHG-09 §1 rule 1) | [independent-measurement] |

Maturity judgement: actively maintained (monthly-scale commits Sep–Dec 2026, §S3), large issue backlog, no releases/tags. Confidence: high for license facts (every present `LICENSE.txt` read); the `doc-coauthoring` absence is high-confidence from the recursive tree.

## S10. Install, runtime, and context costs

- Upstream install path (Claude): `/plugin marketplace add anthropics/skills`, then install `document-skills@anthropic-agent-skills` or `example-skills@anthropic-agent-skills` [doc] (`README.md`). **Not a Pi command.** Pi install path (proposed, unexecuted): single canonical copy under `/root/.agents/skills/<name>` + linker propagation — currently `BLOCKED_UNVERIFIED` because the linker checkout is absent on this host (§S7 risk 3). Subscription/prerequisite for Claude.ai path: paid plans [doc] (`README.md`) — irrelevant to the Pi path.
- Disk: repo `diskUsage` 6003 KB [independent-measurement]; sampled `SKILL.md` bytes: `claude-api` 114,980, `skill-creator` 33,168, `pptx` 28,365, `doc-coauthoring` 15,815, `mcp-builder` 11,129, `xlsx` 9,770, `frontend-design` 9,390, `pdf` 8,058, `docx` 7,488, `webapp-testing` 3,913, `brand-guidelines` 2,235, `internal-comms` 1,511 (12 sampled, 245,822 B total) [source] (pinned samples). The other 7 `SKILL.md` sizes: `BLOCKED_UNVERIFIED` (not sampled). Installed-tree size after a Pi copy: `BLOCKED_UNVERIFIED` (no install authorized).
- Runtime cost: no resident process (static folders) [source]; script runtime (Python + LibreOffice for Office skills) [upstream-claim] (`SKILL.md` instructions; `soffice.py` presence) — measured runtime: `BLOCKED_UNVERIFIED` (§S13 waiver).
- Context/token cost: Pi-injected tokens per skill `BLOCKED_UNVERIFIED` (no load probe; byte lengths above are the proxy, not a tokenizer count).
- Platform prerequisites for Office scripts: Python 3 and LibreOffice (`soffice`) [source] (script names/references); installed-version check on this host: `BLOCKED_UNVERIFIED` (not probed — out of bounded scope).

## S11. Workflow stages

| Stage | Candidate service | Stage owner |
| --- | --- | --- |
| implement / verify (document production) | `document-skills` subset: create/edit/validate `.docx/.pptx/.xlsx/.pdf` deliverables and PR attachments | `developer` role (exists; skill allowlist inheritance unresolved, §S4) [independent-measurement] |
| implement (design) | `frontend-design`, `canvas-design`, `theme-factory`, `brand-guidelines` — overlaps installed design incumbents (§S5), not proposed for integration | `product-designer` / `visual-designer` roles (exist) [doc] (EAHG-05 §1.9) |
| verify (web) | `webapp-testing` — overlaps `chrome-cdp`/`container-test-matrix`; reference only in this evaluation | `qa` role [doc] |
| spec / review | `doc-coauthoring`, `internal-comms` — overlap Matt/Gentle writing skills; `doc-coauthoring` also unlicensed (§S9) | `technical-writer` role [doc] |
| discovery / chart | none | — |

A candidate serving no stage would be `REFERENCE_ONLY`/`REJECT`; the document subset serves the implement/verify document-production stage, which no incumbent serves (§S6). Confidence: medium (stage mapping by description, not execution).

## S12. Candidate owner

Owner repository: **`darkrei08/pi-herdr-orchestration`** (this repository; #321 "Owner repository" and brief) [doc]. Sub-owner inside it: pinned skill copies under `skills/<name>` in this repo, installed **once** to the canonical root `/root/.agents/skills/<name>` and propagated by the linker/symlink procedure — never duplicated into `/root/.pi/agent/skills` (AGENTS.md skill-layout rule) [doc]. Named integration scope: `document-skills` plugin subset only (`docx`, `pdf`, `pptx`, `xlsx`). Excluded from the owner scope: candidate `skill-creator` (incumbent canonical/gentle owners retain the name, §S7 risk 1) and `doc-coauthoring` (no license, §S9). Human confirmation of this sub-owner naming is an open question in §S14; until confirmed, treat the naming as a proposal, not an approval [doc] (EAHG-09 §2 S12: "TBD" blocks ADOPT — this evaluation does not claim ADOPT).

## S13. Benchmark method and results

**Candidate runtime: NOT RUN — waived.** Installation/execution is not authorized for this evaluation (§Header), so per EAHG-09 §4.5 the candidate-runtime benchmark is waived with reason (no-install authorization in #321 scope) and the exact proposed commands are recorded **UNEXECUTED** below. No candidate runtime number is fabricated. Metadata-level microbenchmarks (gh network path) and incumbent-side CLI timings were executed as labelled feasibility probes; they measure the evidence-fetch path and incumbent CLIs, **not** candidate runtime performance.

### Executed probes ([local-benchmark], 2026-12-11T10:47:39Z–10:47:50Z, cwd `/tmp`, timeout 20 s/run, 5 runs/metric)

Reproducibility fields: host Linux herdr 7.0.14-30-pve x86_64, 38512 MB RAM (11626 MB available); `gh` 2.46.0, node v22.23.4, npm 12.2.3, `pi` 1.8.0; candidate pin `c82f95bc9d46711013adb11f692bcd915f559ce0`; incumbent `skill-creator` canonical copy read from `/root/.agents/skills/skill-creator/SKILL.md` (4038 B). Raw log: session script `/tmp/bench321.py` output (5 runs each, all exit 0, 0 failures).

| # | Metric (label) | Exact command | Runs (ms) | Median / min (ms) | Exit |
| --- | --- | --- | --- | --- | --- |
| 1 | Candidate metadata fetch — **network path only, not candidate runtime** | `gh repo view anthropics/skills --json nameWithOwner,defaultBranchRef,pushedAt` | 721.0, 569.8, 622.7, 608.1, 586.5 | 608.1 / 569.8 | 0 ×5 [local-benchmark] |
| 2 | Control: same command against `darkrei08/pi-herdr-orchestration` (network-path control, **not** a same-problem incumbent) | `gh repo view darkrei08/pi-herdr-orchestration --json nameWithOwner,defaultBranchRef,pushedAt` | 653.0, 528.9, 724.0, 679.3, 629.7 | 653.0 / 528.9 | 0 ×5 [local-benchmark] |
| 3 | Incumbent CLI cold start (incumbent-side) | `gh --version` | 279.8, 339.0, 255.0, 196.6, 155.4 | 255.0 / 155.4 | 0 ×5 [runtime] |
| 4 | Incumbent CLI cold start (incumbent-side) | `pi --version` | 657.8, 652.4, 733.2, 706.4, 604.0 | 657.8 / 604.0 | 0 ×5 [runtime] (“1.8.0”) |
| 5 | Incumbent local skill read (incumbent-side, paired content-size baseline) | `python3 -c "import pathlib; print(len(pathlib.Path('/root/.agents/skills/skill-creator/SKILL.md').read_bytes()))"` | 91.1, 69.7, 63.5, 85.4, 61.0 | 69.7 / 61.0 | 0 ×5 [runtime] (4038) |

Reading: rows 1–2 show the `gh` network path dominates (~0.6 s either repo); rows 3–5 are incumbent-side only. **No row compares candidate vs incumbent runtime**, because candidate runtime requires installation. Complexity metric (§4.2 #9) from source: 469 blobs, 19 skills, 158 `.md`, 74 `.py`, 2 `.js`, 18 `LICENSE.txt`, 0 `package.json` [source] (tree listing, §S2). CPU/RSS per run: `BLOCKED_UNVERIFIED` (not instrumented with `resource.getrusage`/`/usr/bin/time -v` in this probe; wall time + exit code only). Token overhead: `BLOCKED_UNVERIFIED` (§S10).

### Proposed post-authorization commands — UNEXECUTED

```bash
# 1. Stage the pinned revision OUTSIDE the worktree (temp clone, delete after)
git clone --depth 1 https://github.com/anthropics/skills /tmp/anthropics-skills-probe
git -C /tmp/anthropics-skills-probe checkout c82f95bc9d46711013adb11f692bcd915f559ce0
# 2. Stage ONLY the scoped subset into a throwaway Pi agent dir and load-probe discovery
mkdir -p /tmp/pi-probe/skills
cp -R /tmp/anthropics-skills-probe/skills/docx /tmp/anthropics-skills-probe/skills/pdf \
      /tmp/anthropics-skills-probe/skills/pptx /tmp/anthropics-skills-probe/skills/xlsx /tmp/pi-probe/skills/
PI_CODING_AGENT_DIR=/tmp/pi-probe pi --version   # incumbent CLI control, timed ×5 (cf. row 4: 657.8 ms median)
# 3. Fixed-fixture quality check (pass/fail per fixture, §4.2 #8): validate a known-good .docx
python3 /tmp/pi-probe/skills/docx/scripts/office/validate.py <fixed-fixture.docx>   # expect exit 0
python3 /tmp/pi-probe/skills/docx/scripts/office/validate.py <corrupt-fixture.docx> # expect non-zero, first stderr line recorded
# 4. Token overhead: byte length of Pi-injected skill listing block with/without the 4 staged skills (BLOCKED_UNVERIFIED until measured)
# 5. Cleanup: rm -rf /tmp/anthropics-skills-probe /tmp/pi-probe
```

## S14. Recommendation

**`INTEGRATE`** — scoped to the `document-skills` subset (`docx`, `pdf`, `pptx`, `xlsx`) only, alongside (not replacing) the installed incumbents, via a single canonical copy (§S12). The other 15 candidate skills are reference material in this evaluation and are not part of the integration scope.

Deciding evidence:

- §S6 [source]: bundled-validator document pipeline is a capability no installed incumbent provides (name-intersection + script inventory) — the only falsifiable unique advantage.
- §S9 [source]: the scoped four all carry Apache-2.0 `LICENSE.txt` at the pin (grant dated 2026-11-06); repo-level metadata `null` is a missing root license, not a conflicting grant for these files.
- §S4 [source]/[independent-measurement]: skill-folder shape matches Pi discovery roots (EAHG-05 §1.8) — source-level contract for `INTEGRATE` per EAHG-09 §3; runtime load remains `BLOCKED_UNVERIFIED` (§S13 waiver), which is why this is not `ADOPT`.
- §S7 risk 1 [independent-measurement]: candidate `skill-creator` is excluded — direct name collision with canonical + gentle incumbents; whole-repo copy would break the canonical-copy rule.
- §S9 [source]: `doc-coauthoring` is excluded — no license file or frontmatter grant; restrictive reading governs.
- §S13 [local-benchmark]: metadata/network probes executed and recorded; candidate runtime waived (no install authorized) with exact UNEXECUTED probe commands — `INTEGRATE` rests on the source-level contract, not on fabricated runtime numbers. `REPLACE_EXISTING`/`ADOPT` would require the §S13 head-to-head probe and are not claimed.

Open questions a human must decide (S14 authorizes nothing):

1. Confirm §S12 sub-owner naming (`pi-herdr-orchestration` → `skills/<name>` → canonical root) and restore/locate the linker procedure (§S7 risk 3) before any copy.
2. Authorize the §S13 load probe (temp clone outside worktree, throwaway Pi dir, fixed docx fixtures) — this settles Pi discovery, script execution policy (§S7 risk 4), and token overhead.
3. Approve per-skill script review for the scoped four (full `.py` enumeration and the §S8 `BLOCKED_UNVERIFIED` items, including `requirements.txt` contents and Office-script imports beyond the sampled `validate.py`).
4. Decide candidate `skill-creator` disposition separately (rename per `gentle-ai-skill-creator` precedent, or `EXTEND_EXISTING` on the incumbent) — not part of this verdict.
5. Re-evaluation trigger for the excluded set: a root `LICENSE` or a `doc-coauthoring/LICENSE.txt` at a new pin, plus the §S13 probe result.

Classification enum check: exactly one value (`INTEGRATE`) from EAHG-09 §3 [doc].
