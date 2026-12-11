# EAHG-07: Skill compatibility and workflow applicability matrix

**Ticket**: [EAHG-07 #307](https://github.com/darkrei08/pi-herdr-orchestration/issues/307) (wayfinder:grilling)
**Parent map**: [EAHG #300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
**Inputs**: EAHG-05 inventory (`eahg-05` worktree, `docs/agent-harness-governance/research/eahg-05-inventory.md`, 578 lines) and EAHG-06 cascades (`eahg-06` worktree, `docs/agent-harness-governance/research/eahg-06-cascades.md`, 387 lines). Both read this session; live disk wins on conflict.
**This worktree**: `$WT/pi-herdr-orchestration/eahg-07`, branch `research/eahg-07-skill-matrix`, created this session from local `origin/dev` = `bd17d610a5d5c349451e792d73c5dacb03e5928a` (the brief named the worktree; it did not exist at start, `git worktree list` had no `eahg-07` entry. No `git fetch` was run, so `origin/dev` freshness is taken from the local ref only).
**Census timestamp**: 2026-12-11T08:19:59Z (`date -u` at start). Pi 1.8.0 install tree at `~/.pi/agent/install/releases/1.8.0/`.
**Scope bound**: in-scope = Matt Pocock suite found on disk under `~/.claude/skills`, Gentle AI skills in `gentle-pi/skills`, Engineering Excellence canonical copy, and custom Pi skills in `~/.pi/agent/skills`. The ~241-entry canonical bulk under `~/.agents/skills` is out of scope except where EAHG-05/06 cite it (cascade writers, duplicate names) or a role allowlist names it. Grouped rows are used only for homogeneous suite members; every decision-relevant skill named in the brief has its own row.
**Non-goals honoured**: no role allowlist bypassed, no second selector proposed, no skill disabled/removed/edited, no live config changed, no issue edited. Every operator choice is `DECISION-PENDING-OPERATOR` with the exact choice text. Nothing here is operator consent.

## 0. Tools used (exact statement)

- **Used**: `gh` (`gh issue view 307 --repo darkrei08/pi-herdr-orchestration --json title,body,state,labels,url`, exit 0; the default view fails on the deprecated Projects-classic GraphQL field, same failure EAHG-06 recorded). Local `read`/`bash` (python3 `os.path.getsize`/JSON loads, `grep -n` equivalents via python line scans, `git worktree add`). Engram `mem_context` + `mem_search` (query `EAHG-07 skill matrix pi-skill-fit`, match_mode any) before any save.
- **Not used**: `exa`, `web_search`, `rich_fetch`, CodeGraph (no `.codegraph/` in this worktree, verified absent), Graphify, `codemode`. No claim below depends on online text; evidence categories are only `source`, `runtime`, `doc`. Zero rows are `online-upstream-claim`.
- **Note on `codemode`/parallel batch**: step-1 reads were issued as parallel direct tool calls (bash/read/mem_*), not inside `codemode`; this does not change evidence content, and is recorded here rather than claimed otherwise.

## 1. Evidence contract (findings F01-F12)

All findings: identity as shown; branch+commit at research time = `research/eahg-07-skill-matrix` @ `bd17d610a5d5c349451e792d73c5dacb03e5928a` (this report's own commit is the deliverable commit; its SHA is returned by the worker, per EAHG-05 §9a convention); timestamp 2026-12-11T08:19:59Z unless a line is quoted from EAHG-05 (2026-12-10T18:13Z) or EAHG-06 (2026-12-11T07:32Z census); downstream = ticket(s) named per row (EAHG-10/12/13 are the blockers named in #307's body; their issue numbers were not verified via `gh` this session and are not invented).

| ID | Finding (one line) | Source path+line | Exact verification command | Category | Confidence | Limitations |
|---|---|---|---|---|---|---|
| F01 | Three selectors already compete over one catalog: Pi core discovery, gentle-pi `skill-registry` (per-turn disk scan, appends unlisted), pi-ext-roles role filters (children only) | EAHG-06 `eahg-06-cascades.md:155` (C9); EAHG-05 `eahg-05-inventory.md:200` (§1.8) | `grep -n "C9 - Skill selection" $WT/pi-herdr-orchestration/eahg-06/docs/agent-harness-governance/research/eahg-06-cascades.md` | doc | high (membership), medium (overlap severity today: EAHG-06 C9 rates it theoretical because role extension allowlist excludes gentle-pi) | EAHG-06 source read, not re-traced this session |
| F02 | `>=9` active `before_agent_start` writers compose the prompt per turn (EAHG-06 counts ≥10 including guarded ones); mixed returned-`systemPrompt` vs options-mutation APIs | EAHG-06 `eahg-06-cascades.md:122` (C2), `:206` (F6) | `grep -n "before_agent_start.*injection stack" $WT/pi-herdr-orchestration/eahg-06/docs/agent-harness-governance/research/eahg-06-cascades.md` | doc | high membership; medium composition semantics | Handler order BLOCKED_UNVERIFIED in EAHG-06 §9; not re-probed |
| F03 | 5 `*-model` alias keys are defined in two loaded files with different values; role path resolves to pi-ext-roles values, non-role path to workflows static values (gpt-5.6-sol:high) | EAHG-06 `eahg-06-cascades.md:191` (F1) and §5 table; live `~/.pi/agent/pi-ext-roles/settings.json` `modelAliases` (python json load this session: developer=`opencode-go/deepseek-v4.1-flash:high`, researcher=`cliproxyapi/go/deepseek-v4.1-flash:high`, others as in EAHG-06 §5) | `python3 -c "import json;print(json.load(open('~/.pi/agent/pi-ext-roles/settings.json'))['modelAliases'])"` | source+runtime | high for merge order (EAHG-06 read both merge functions); medium that no project settings override per launch | Not probe-run; env override masks root session |
| F04 | Root role allowlist is `!*` + 17 positives; most role files start `skills: ["!*", ...]`, but `developer`, `researcher`, `scout` have no leading `!*` and `companion`/`oracle`/`tests-expert` declare no list | Live `~/.pi/agent/pi-ext-roles/settings.json` (keys `skills`, `tools`, `modelAliases`, 21 aliases; python json load) and `~/.pi/agent/pi-ext-roles/roles/*.md` frontmatter (`reviewer.md:8`, `developer.md:6`, `researcher.md:6`, `scout.md:7`, `architect.md:8`); EAHG-05 `eahg-05-inventory.md:219` (§1.9) | `grep -n "^skills:" ~/.pi/agent/pi-ext-roles/roles/*.md` | source+runtime | high for file contents; **whether the no-`!*` roles inherit the root allowlist is BLOCKED_UNVERIFIED** (EAHG-05 §9, EAHG-06 F10 `:218`) | Inheritance semantics not established by any file read; needs one `--verbose` session per such role |
| F05 | pi-skill-fit extension clone exists on disk but is INACTIVE: no `packages[]` entry; only its skill remains live | `~/.pi/agent/git/github.com/darkrei08/pi-skill-fit` @ `a82257cd82ee77e909162ecd80a9341beae68a6f` (`git rev-parse HEAD` this session); EAHG-05 `eahg-05-inventory.md:315` | `git -C ~/.pi/agent/git/github.com/darkrei08/pi-skill-fit rev-parse HEAD` | source+runtime | high | Clone could be installed later; state is as-of census |
| F06 | pi-skill-fit hook explicitly cannot apply a role allowlist: "the active role is not exposed by the hook context" | `~/.pi/agent/git/github.com/darkrei08/pi-skill-fit/src/extension.js:77-79`, registered `:100`; limitation also `README.md:54-56` | `grep -n "active role" ~/.pi/agent/git/github.com/darkrei08/pi-skill-fit/src/extension.js ~/.pi/agent/git/github.com/darkrei08/pi-skill-fit/README.md` | source | high | Statement is the author's NOTE; independently checked against Pi types in F07 |
| F07 | Pi 1.8.0 `BeforeAgentStartEvent` has **no role field**: base = `systemPrompt` + `systemPromptOptions` only; user variant adds `messageType/prompt/images`, custom variant adds `messageType/message` | `~/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:748-770`; docs `docs/extensions.md:615` (section) and `:622` (handler signature listing the same fields) | `sed -n '748,770p' ~/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts` | source+doc | high | `systemPromptOptions` includes `.cwd`, `.skills` (loaded skills) and `.appendSystemPrompt` (docs `:638-641` area) — indirect signals, not an active-role identity; see §3 |
| F08 | Duplicate skill names exist across roots with different sizes (same name, different bodies): `skill-creator` 4038 vs 3230 B, `skill-improver` 3086 vs 2891 B, `work-unit-commits` 3965 vs 5254 B, `chained-pr` 3178 vs 6749 B, `judgment-day` 3715 vs 6454 B, `cognitive-doc-design` 2378 vs 2388 B (agents canonical vs gentle-pi) | Sizes measured this session (`os.path.getsize`); roots per EAHG-05 `eahg-05-inventory.md:200-215` | `wc -c ~/.agents/skills/skill-creator/SKILL.md ~/.pi/agent/npm/node_modules/gentle-pi/skills/skill-creator/SKILL.md` (repeat per name) | runtime | high for sizes; **which copy wins at selection time is BLOCKED_UNVERIFIED** (no precedence read) | Bodies not diffed this session; size difference proves non-identity, not which is newer |
| F09 | `gentle-ai` skill is reachable twice: package root (`gentle-pi/skills`, 5862 B) and a symlink in the Pi-only root pointing at the same directory | EAHG-05 `eahg-05-inventory.md:215`; live: `~/.pi/agent/skills/gentle-ai` is a symlink (`os.path.islink` true, size 5862 = target) | `ls -la ~/.pi/agent/skills/gentle-ai; wc -c ~/.pi/agent/skills/gentle-ai/SKILL.md` | source+runtime | high | Same body both ways, so cost is catalog duplication, not content divergence |
| F10 | Gentle-AI delegation surface is disabled by three independent switches (filtered `gentle-ai.ts`/`gentle-agents.ts`, `subagents.enabled=false`, background-subagents policy `off`), while its skills still instruct delegation-shaped workflows | `~/.pi/agent/settings.json:39` (`-extensions/gentle-ai.ts` in packages[10], python json load this session); EAHG-05 §2.1 table; EAHG-06 C7/F8 | `grep -n "gentle-ai.ts\|gentle-agents.ts" ~/.pi/agent/settings.json` | source+doc | high for switches; medium for per-skill instruction text (gentle-ai SKILL.md not line-read this session) | Which gentle skills actually call the disabled tools: `BLOCKED_UNVERIFIED` per-skill; grouped row only |
| F11 | Context cost is dominated by a few skills: `graphify` 48480 B, `pi-model-fit` 35680 B, `pi-herdr-orchestrator` 23126 B, `tigerstyle` 19562 B vs suite median ~3-7 KB (all `SKILL.md` bytes, invocation cost upper bound) | Measured this session (`os.path.getsize`, full table in §2 commands) | `wc -c ~/.pi/agent/skills/graphify/SKILL.md ~/.agents/skills/pi-model-fit/SKILL.md` | runtime | high for bytes; **token cost not measured** (no tokenizer run) | Bytes ≠ tokens; catalog description cost (always in prompt) not separated from body cost |
| F12 | 12 dangling SDD skill symlinks remain in `.claude`/`.codex` roots (residue of removed pipeline); they pollute enumeration but are outside the four in-scope groups | EAHG-05 `eahg-05-inventory.md:217` | `python3 -c "import os;print([p for p in os.listdir('~/.claude/skills') if os.path.islink('~/.claude/skills/'+p) and not os.path.exists('~/.claude/skills/'+p)])"` | doc | high (as recorded 2026-12-10); not re-counted this session | Re-count not run; treat as EAHG-05-dated |

## 2. Compatibility matrix

Tags are the ticket vocabulary, applied literally: `invoked` (observed/expected joint use), `co-selected` (selected together by a selector), `complementary`, `duplicate`, `contradictory`, `requires-unavailable-tool`, `context-cost`, `role-specific-candidate`, `stage-candidate`, `disable-or-consolidate candidate`. Proposal is one of KEEP / ROLE-SCOPE / STAGE / CONSOLIDATE / DISABLE. **Every proposal is a recommendation for the grilling decision, not an enacted change.** Invocation evidence this session is limited: EAHG-05 §6 tool-call sample shows no skill-invocation counts (skills load via prompt, not tool calls), so `invoked` rows rest on role-file/frontmatter co-location and EAHG-06 cascade membership, confidence medium unless stated.

### 2.1 Matt Pocock suite (all under `~/.claude/skills/<name>/SKILL.md`, sizes measured)

| Skill (bytes) | Tags | Proposal | Evidence (short) |
|---|---|---|---|
| `wayfinder` (12408) | stage-candidate (plan/grill stage), role-specific-candidate (master only: absent from root allowlist `!*`+17 and every role file read) | STAGE (master planning stage) + ROLE-SCOPE (root/master, never workflow child) | F04; this ticket itself is a wayfinder grilling ticket (#307 body) |
| `to-spec` (3043), `to-tickets` (5775) | stage-candidate (spec/ticket stage), complementary chain wayfinder→to-spec→to-tickets | STAGE (plan stage, master) | F04 (absent from role allowlists) |
| `triage` (6558) | duplicate (vs `issue-ops` Pi-only 4358 B and gentle `issue-creation` 9822 B: all three claim issue categorisation/brief writing; fronts read: triage "state machine of triage roles... write agent-ready briefs", issue-ops "Author, label, triage, and close... unattended", issue-creation "Create and triage... from repository evidence") | CONSOLIDATE (pick one owner per stage: see D02) | Frontmatter descriptions read this session (python scan of first 15 lines) |
| `handoff` (940), `retro` (4369) | stage-candidate (close stage), complementary | STAGE (close) + ROLE-SCOPE (master) | F04 |
| `implement` (652), `implement-spec` (2835) | duplicate (vs each other: spec-driven implement twice; `implement` is a 652 B stub pointing at the same job) | CONSOLIDATE (keep `implement-spec` for spec'd work; `implement` only as redirect stub) | Sizes this session; bodies not diffed — confidence medium |
| `grill-me` (157), `grill-with-docs` (247), `grilling` (2077) | duplicate (three entrypoints, one activity; two are sub-300 B stubs) | CONSOLIDATE (one canonical `grilling`, others as aliases or removed by operator decision D03) | Sizes this session |
| `ask-matt` (12594) | complementary (router over the suite), context-cost (largest Matt body after wayfinder) | KEEP (master router) | Frontmatter in session prompt; size measured |
| `setup-matt-pocock-skills` (7526) | stage-candidate (install-time only), requires-unavailable-tool **unverified** (may write harness roots; not read this session) | STAGE (one-time setup, operator-run) | BLOCKED_UNVERIFIED for tool needs |
| `improve-codebase-architecture` (6028), `teach` (9733), `prototype` (2931), `domain-modeling` (3346), `codebase-design` (6446) | complementary cluster (design-learning), stage-candidate (design stage) | STAGE (design) + ROLE-SCOPE (architect/product-designer candidates) | F04: none in root 17 except via canonical copies (`writing-for-agents` is) |
| `writing-for-agents` (10886; canonical copy also `~/.agents/skills/writing-for-agents/SKILL.md`, in root allowlist and `technical-writer` role) | invoked + co-selected (root + technical-writer role) | KEEP + ROLE-SCOPE (technical-writer) | F04 (`technical-writer.md` skills list) |
| `research` (832, canonical `~/.agents/skills/research`) | duplicate (vs `pi-data-search` stack and market-researcher role flow), co-selected (root allowlist, researcher/market roles) | KEEP as thin router stub; CONSOLIDATE content into pi-data-search route (D04) | F04; 832 B proves stub, not content |
| `tdd` (3629), `diagnosing-bugs` (8664) | complementary pair (implement/verify stages); tdd co-selected via root + developer/data-engineer roles | STAGE (tdd=implement, diagnosing-bugs=verify) | F04 role lists |
| `code-review` (6721) | duplicate (vs GGA gate `gga run` and `nextjs-ubs-review` Pi skill in reviewer role) | STAGE (review stage) + ROLE-SCOPE (reviewer) | F04 (`reviewer.md:8`); EAHG-06 C11 gate |

Suite-level fact: **no Matt skill is in the root 17 allowlist under its Matt name** except where a canonical `.agents` copy exists (`writing-for-agents`, `tdd`, `code-review`, `research`). Workflow children therefore do not receive Matt planning skills (`wayfinder`/`to-spec`/`to-tickets`/`triage`/`handoff`/`retro`) under any list read this session, including the no-`!*` lists (`developer`/`researcher`/`scout`, F04) — qualification: for the three list-less roles (`companion`/`oracle`/`tests-expert`) receipt is BLOCKED_UNVERIFIED with inheritance (F04/D12). Subject to that caveat: ROLE-SCOPE (master) by construction today, whether or not it was intended. Decision D05 asks the operator to ratify or change that boundary explicitly.

### 2.2 Gentle AI (`~/.pi/agent/npm/node_modules/gentle-pi/skills/*/SKILL.md`, sizes measured; package filtered per F10)

| Skill (bytes) | Tags | Proposal | Evidence |
|---|---|---|---|
| `gentle-ai` (5862) | requires-unavailable-tool (delegation instructions vs three disabled switches, F10), duplicate-discovery (F09 symlink) | ROLE-SCOPE (master advisory only until delegation switches change; strip/qualify delegation steps in a separate authorized unit) | F09, F10 |
| `issue-creation` (9822) | duplicate (triage cluster, §2.1) | CONSOLIDATE (D02) | Frontmatter read |
| `branch-pr` (10025), `chained-pr` (6749) | duplicate (`chained-pr` also canonical 3178 B, F08; `pr` skill exists in `.agents` bulk) + stage-candidate (deliver) | STAGE (deliver) + CONSOLIDATE duplicates (D01) | F08 sizes |
| `work-unit-commits` (5254 vs canonical 3965) | duplicate (F08), co-selected (root allowlist + developer role carry the canonical name) | CONSOLIDATE (D01: one canonical copy wins) | F04, F08 |
| `skill-creator` (3230 vs 4038), `skill-improver` (2891 vs 3086), `skill-registry` (2698) | duplicate (F08) for creator/improver; `skill-registry` name collides conceptually with the gentle-pi `skill-registry.ts` extension selector (F01) but is a skill about registries | CONSOLIDATE (D01); rename disambiguation is operator choice in D01 | F01, F08 |
| `judgment-day` (6454 vs canonical 3715), `comment-writer` (2533), `cognitive-doc-design` (2388 vs 2378) | duplicate (F08 diverged sizes = diverged bodies) | CONSOLIDATE (D01) | F08 |
| `design` (13029) + `gentle-ui-design` (2740) | complementary pair (directions + UX quality) but duplicate cluster vs `impeccable`/`design-taste-frontend`/`phantom-ui` (root allowlist, product/visual-designer roles) | ROLE-SCOPE (product-designer/visual-designer) + STAGE (design) | F04 role lists |
| `tui-design` (3406) | stage-candidate (design, terminal niche), complementary | STAGE (design) | — |
| `provider-defect-report` (9416) | requires-unavailable-tool **BLOCKED_UNVERIFIED** (consent handoff via gentle-ai defect flow; body not read) | KEEP pending read (D06) | Not read this session; do not guess |
| `rdd-defect-workflow` (4079) | requires-unavailable-tool **BLOCKED_UNVERIFIED** (RDD machinery not inventoried here) | KEEP pending read (D06) | Not read this session |

### 2.3 Engineering Excellence (canonical `~/.agents/skills/engineering-excellence/SKILL.md`, 3160 B)

| Skill | Tags | Proposal | Evidence |
|---|---|---|---|
| `engineering-excellence` | invoked + co-selected everywhere: root allowlist and **every** role file that declares a list (architect, data-engineer, debugger, developer, market-*, marketing, product-designer, researcher, reviewer, scout, security, technical-writer, verifier all name it — F04 session read; the three list-less roles (`companion`/`oracle`/`tests-expert`) are BLOCKED_UNVERIFIED for inheritance, so "every role" means every role file that declares a list, not every role unconditionally); complementary as the shared floor; contradictory tension: its frontmatter claims an "SDD/TDD workflow" while `dev-flow`-style routing (present in this repo's skill set, EAHG-05 §2.3 legacy row) says pick one route and do not combine competing SDD pipelines — the two texts were not line-diffed this session, so contradiction severity is **BLOCKED_UNVERIFIED**, overlap is certain | KEEP (shared floor for all roles) + STAGE qualifier: apply its workflow claims only where the selected route allows (D07) | F04; frontmatter first line read this session |

### 2.4 Custom Pi skills (`~/.pi/agent/skills/*/SKILL.md`, sizes measured)

| Skill (bytes) | Tags | Proposal | Evidence |
|---|---|---|---|
| `issue-ops` (4358) | duplicate (triage cluster), co-selected: present in `developer.md:6` and `reviewer.md:8` skills lists; `scout.md:21` cites its method in prose but `scout.md:7` list does not name it | KEEP + ROLE-SCOPE (developer/reviewer; add scout explicitly or not — D05 pattern) | Role lines above (`grep -n "^skills:" roles/*.md` this session) |
| `tigerstyle` (19562) | context-cost (3rd largest Pi-only), duplicate-tension vs `engineering-excellence` (both claim discipline floor; tigerstyle present in most role lists, EngEx in all: children carry both = co-selected always) | ROLE-SCOPE stays; CONSOLIDATE overlap into EngEx floor or keep as stricter tier (D07) | F04; F11 |
| `container-test-matrix` (4472) | stage-candidate (verify), requires-unavailable-tool **conditionally** (needs Docker/containers; brief for this class of change says run it where scripts/installers change) | STAGE (verify, only when scripts/packaging touched) | Frontmatter: "running the actual commands... in Docker containers" |
| `anything-suite` (2423) | stage-candidate (security/profiling on demand) | KEEP (explicit-invocation only) | Frontmatter trigger text in session prompt |
| `graphify` (48480) | context-cost (largest skill on host, ~15x EngEx), invoked only via MCP primarily (EAHG-06 F12: global graph stale/unusable for edges) | ROLE-SCOPE (researcher/architect on demand); DISABLE-candidate for always-on catalog if operator prefers (D08) | F11; EAHG-06 F12 |
| `learning-opportunities` (9942) + local `learning-opportunities-auto.ts` extension | complementary (post-work coaching); extension side is a `before_agent_start` hidden-message writer capped 2/session (EAHG-06 C2/F13) | STAGE (close) | EAHG-06 C2 line for `learning-opportunities-auto.ts:21` |
| `sleepytoken-overnight` (1933) | stage-candidate (overnight batch), requires-unavailable-tool **unverified** (sleepytoken CLI presence not probed) | KEEP (explicit only) pending CLI probe (D06) | Not probed this session |
| `orient` (12596) | complementary (session start), context-cost moderate | KEEP (master start) | Size measured; body not read — medium confidence |
| `gentle-ai` symlink (5862) | duplicate-discovery (F09) | DISABLE-candidate for the symlink only (package copy remains): removes double catalog entry, zero content loss (D09) | F09 |

### 2.5 Cross-cutting rows (selectors, cascades, aliases)

| Row | Tags | Proposal | Evidence |
|---|---|---|---|
| Three live selectors (Pi core, skill-registry extension, pi-ext-roles filters) + inactive pi-skill-fit extension would be a fourth | duplicate (selector), co-selected risk inverted: role filters restrict, skill-registry re-advertises (EAHG-06 C9: today theoretical because role extension allowlist excludes gentle-pi) | **Do not enable the pi-skill-fit extension and do not add any selector.** Keep pi-skill-fit CLI-only (explicit `--role`). Proposal class: DISABLE (extension entrypoint) / KEEP (skill+CLI) | F01, F05, §3 |
| `>=9` `before_agent_start` writers (F02) | context-cost (every turn pays all writers + skill-registry disk scan over 241-entry root) | STAGE-gate writers by trigger where source allows (operator decision D10; implementation is a separate unit, EAHG-13 downstream) | F02; EAHG-06 F6/F10 |
| 5 contested `*-model` aliases (F03) | contradictory (same name, two values, path-dependent winner) | CONSOLIDATE to one definition file (D11: pi-ext-roles as single source, per Engram decision `pi-ext-roles-single-source` 2026-11-28) | F03 |
| Four roles without leading `!*`/list (F04) | role-specific-candidate ambiguity | ROLE-SCOPE decision D12 (probe `--verbose` per role, then record inheritance) | F04 BLOCKED_UNVERIFIED |

## 3. pi-skill-fit active-role visibility: verdict

**Verdict: REFUTED** — the documented limitation is still real on Pi 1.8.0. The active role is **not** safely available inside `before_agent_start`:

1. The event type carries no role: `BeforeAgentStartEventBase` = `systemPrompt` + `systemPromptOptions` (`types.d.ts:748-754`); user variant adds `messageType/prompt/images` (`:756-762`), custom variant adds `messageType/message` (`:764-768`). Docs agree (`extensions.md:615`, fields enumerated `:622-641`).
2. `ctx` in that hook exposes session/prompt accessors (`ctx.getSystemPrompt()`, `ctx.sessionManager...`, docs `extensions.md:1308` area) — session cwd/id/name, not a pi-ext-roles role name. A grep for `activeRole|currentRole|roleName` over the types file and docs returned no hits this session.
3. pi-skill-fit's own NOTE says the same (`src/extension.js:77-79`) and its CLI already implements the only sound path: explicit `--role <name>` → `readRoleSkills()` (`src/role.js:18-40`) → `filterByRole` applies only an explicit `!*` (`src/role.js:42-47`).
4. Indirect signals do **not** make it safe: `systemPromptOptions.skills` (loaded skills, already filtered by the workflows executor for role children per EAHG-06 C7) and `.cwd` could *hint* at a role, but reconstructing an allowlist from loaded names is guessing — for the primary session every skill is loaded, so the hint is empty exactly where a selector would run. Refuted means: enabled-by-default role filtering inside the hook is not supported by the API as documented/typed in 1.8.0. It does not prove a future Pi version cannot add the field.

Consequences (proposal only): keep pi-skill-fit **CLI-only** with explicit `--role`; do not register its extension (it is currently inactive, F05 — registering it would add a fourth selector that cannot honour role allowlists, violating the ticket non-goal). If the operator wants hook-side filtering later, the honest routes are (a) upstream Pi API request for an active-role/context field, or (b) executor-side filtering (already the pi-ext-roles path). Both are `DECISION-PENDING-OPERATOR` D13; neither is proposed as a bypass.

Confidence: high. Limitations: docs+types read, no runtime probe with a role-bound child was run (would show the same absence, but absence-of-field is a type-level fact); `systemPromptOptions` full type not line-read beyond the docs enumeration.

## 4. Repository Governance skill: verdict

**Verdict: RULED UNNECESSARY as a new standalone skill at this time** — with reasons, and a scoped fallback if the operator disagrees:

1. The coverage it would duplicate already exists in pieces: issue lifecycle (`triage`/`issue-ops`/`issue-creation`, triage cluster §2.1), ticket decomposition (`to-tickets`, `wayfinder`), generic engineering standard (`engineering-excellence`, §2.3, co-selected by every role file that declares a list), repo memory contract (`project-memory` skill; its `.ai/` files are absent in this worktree — §6 — so that coverage is skill-level only here, not file-level), and orchestration/state protocol (`pi-herdr-orchestrator`, 23126 B, in root allowlist and most role lists).
2. The actual gaps EAHG-01 found (owner-per-capability, bootstrap split) are **records**, already produced as EAHG-01/02/05/06/07 reports in this repo — a skill embedding them would rot against the reports it summarises. Ticket #307 itself requires "no embedded ecosystem inventory" for any such skill, which leaves a thin procedural shell whose content is already carried by the five skills above.
3. A new skill would enter the same duplicate-selector/catalog surface (F01/F08) that this ticket is trying to shrink.

Fallback outline (only if operator chooses B in D14 — progressive disclosure, no embedded inventory, owned by `pi-herdr-orchestration`):
- L0 trigger/when-not: use when deciding "which repo owns X / which branch / what evidence closes this"; not for writing issues (→ triage/issue-ops) or code standards (→ engineering-excellence).
- L1 rules (one page): owner lookup by capability → link to the owning repo's report, never copy it; every task starts on `dev`, feature work branches from `origin/dev` in its own worktree and merges back to `dev` (never `main`/`master` directly); evidence contract fields (identity/branch+commit/path+line/command/category/confidence/limitations/timestamp/downstream); `BLOCKED_UNVERIFIED` instead of invented facts.
- L2 references (linked, not embedded): EAHG-01 ownership, EAHG-02 contract, EAHG-05 inventory, EAHG-06 cascades, EAHG-07 this matrix.
Creation remains an operator decision; this ticket changes no skill.

## 5. DECISION-PENDING-OPERATOR table (exact choices; no consent fabricated)

| ID | Choice needed (exact) | Options |
|---|---|---|
| D01 | Canonical copy for diverged duplicates (`skill-creator`, `skill-improver`, `work-unit-commits`, `chained-pr`, `judgment-day`, `cognitive-doc-design`): F08 | A: canonical `.agents` copy wins, gentle-pi copies suppressed per-root · B: gentle-pi copy wins · C: diff bodies first, merge, then pick |
| D02 | Issue-lifecycle owner among `triage` / `issue-ops` / `issue-creation` (§2.1) | A: `issue-ops` (Pi, unattended) canonical, others master-only pointers · B: `triage` canonical · C: keep all three, split by stage (triage=master, issue-ops=AFK execution, issue-creation=authoring) |
| D03 | `grill-me`/`grill-with-docs`/`grilling` and `implement`/`implement-spec` stub pairs | A: consolidate to one canonical each · B: keep stubs as documented aliases |
| D04 | `research` 832 B stub vs pi-data-search route content | A: stub stays a pure router · B: fold route content into `research` |
| D05 | Ratify Matt planning skills (`wayfinder`,`to-spec`,`to-tickets`,`triage`,`handoff`,`retro`) as master-only (today's construction, §2.1) | A: ratify master-only · B: add named skills to specific role files (list them) |
| D06 | Read-before-decide set: `provider-defect-report`, `rdd-defect-workflow`, `setup-matt-pocock-skills`, `sleepytoken-overnight` tool needs | A: commission reads/probes as separate unit · B: accept BLOCKED_UNVERIFIED and keep as-is |
| D07 | Discipline floor overlap: `engineering-excellence` (all roles) vs `tigerstyle` (most roles) | A: EngEx is floor, tigerstyle is opt-in stricter tier named per role · B: merge tigerstyle rules into EngEx, retire tigerstyle copy · C: keep both co-selected (status quo) |
| D08 | `graphify` skill (48480 B, largest) catalog presence | A: keep explicit-invocation · B: ROLE-SCOPE to researcher/architect only · C: DISABLE-candidate (remove from catalog roots) |
| D09 | `gentle-ai` Pi-only symlink duplicate (F09) | A: remove symlink (package copy remains, zero content loss) · B: remove package-root exposure instead |
| D10 | `before_agent_start` writer pileup (F02): gate/trigger-scope writers | A: accept EAHG-13 implementation unit to stage-gate writers · B: accept per-turn cost as-is |
| D11 | Single source for the 5 contested `*-model` aliases (F03) | A: pi-ext-roles settings only (delete workflows static copies) · B: workflows settings only · C: leave path-dependent behaviour documented |
| D12 | Role-allowlist inheritance for `developer`/`researcher`/`scout` (no `!*`) and list-less `companion`/`oracle`/`tests-expert` (F04) | A: probe one `--verbose` session per role, then record semantics · B: add leading `!*` to those files now (behaviour change, separate unit) |
| D13 | pi-skill-fit role visibility (§3, REFUTED): | A: keep CLI-only with explicit `--role`, extension stays unregistered · B: file upstream Pi API request for active-role field · C: both |
| D14 | Repository Governance skill (§4, ruled unnecessary) | A: accept ruling, no skill · B: create it per fallback outline (separate authorized unit) |

## 6. Limitations and not-verified list

- No runtime skill-invocation counts: skills are prompt-loaded, EAHG-05 §6 counted tool calls only; `invoked`/`co-selected` tags rest on role files + frontmatter + cascade membership (medium confidence where marked).
- Duplicate-body precedence (which copy of F08 names actually loads) BLOCKED_UNVERIFIED; bodies not diffed.
- Role inheritance semantics for no-`!*` roles BLOCKED_UNVERIFIED (F04/D12); `origin/dev` freshness not fetched; EAHG-10/12/13 issue numbers not verified via `gh` (named only as in #307 body).
- Per-skill tool requirements for `provider-defect-report`, `rdd-defect-workflow`, `setup-matt-pocock-skills`, `sleepytoken-overnight` BLOCKED_UNVERIFIED (D06); EngEx-vs-route contradiction severity BLOCKED_UNVERIFIED (D07, overlap certain, text not line-diffed).
- Token costs not measured (bytes only, F11); catalog description cost not separated.
- `.ai/` memory files: absent in this worktree (`ls` this session), so no `.ai/` update or `aimem sync` was run; Engram save is attempted separately from this file and reported by the worker return, not claimed here.
- Cross-platform/container verification: not applicable, docs-only change, no script touched.
- GGA pre-commit gate will run on commit (EAHG-06 C11); a FAIL there blocks the commit by design and is reported, never bypassed with `--no-verify`.

## 7. Verification commands run for this report

- `gh issue view 307 --repo darkrei08/pi-herdr-orchestration --json title,body,state,labels,url` — exit 0.
- `date -u +%FT%TZ` → `2026-12-11T08:19:59Z`; `git worktree add -b research/eahg-07-skill-matrix .../eahg-07 origin/dev` → HEAD `bd17d610a5d5c349451e792d73c5dacb03e5928a`, clean status.
- Size/frontmatter/roles/settings measurements: python3 `os.path.getsize` + `json.load` over the paths in §1-§2 (commands per finding).
- `sed -n '748,770p' .../types.d.ts`; docs grep over `docs/extensions.md` for `before_agent_start`.
- `node scripts/lint.mjs` — exit 0 (`lint: 82 files clean`, this worktree); `git diff --check` — exit 0; cited-path existence spot-check 8/8.
- Not run: repository test suite (docs-only), `node scripts/check.mjs` (environment probe; EAHG-05 recorded it passing 2026-12-10 on its tree — not claimed for this tree), any `--verbose` Pi probe.
