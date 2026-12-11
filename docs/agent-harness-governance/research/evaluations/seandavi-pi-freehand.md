# EAHG-09 evaluation: seandavi/pi-freehand (ticket #325)

## Header block

| Field | Value |
| --- | --- |
| Candidate identity | `seandavi/pi-freehand`, https://github.com/seandavi/pi-freehand ; npm package exactly as published: `@seandavi/pi-freehand` `[source]` |
| Pinned revision | `c2c0815df22bc0b568b69c2f1e31226875a79354` (default branch `main` HEAD), observed 2026-12-11T11:16:14Z `[source]` |
| Report ticket | #325 "Evaluate pi-freehand under the EAHG-09 protocol" (darkrei08/pi-herdr-orchestration) |
| Prior coverage | none dedicated; #308 (EAHG-08 register) only, per ticket #325 evidence `[independent-measurement]` |
| Online tools used | `gh` (all GitHub state), npm registry view-only (`npm view`). `exa`, `web_search`, `rich_fetch`: not used; no claim depends on them |
| Authorizations in force | Install / execute / configure: **no**. Read-only research only (`gh` + npm view + pinned-source reading via `gh api`). No installs, no activation, no pushes/merges/tags, no issue edits |
| Host | Linux herdr 7.0.14-30-pve x86_64, Node v22.23.4, npm 12.2.3, gh 2.46.0 `[runtime]` |
| Observation window | 2026-12-11T11:16:14Z to 2026-12-11T11:19Z (timings at 11:18:06Z-11:18:16Z) |
| Report path note | Ticket #325 expects `docs/agent-harness-governance/research/repositories/seandavi-pi-freehand.md`; the dispatch brief for this evaluation specifies `docs/agent-harness-governance/research/evaluations/seandavi-pi-freehand.md`. This file follows the dispatch brief; the discrepancy is recorded here, not forked |

Protocol: EAHG-09 report template (§2) and benchmark protocol (§4) in `docs/agent-harness-governance/research/eahg-09-benchmark.md` (eahg-09 worktree). Incumbent baseline source: EAHG-05 inventory (eahg-05 worktree). This report embeds the template by reference and does not restate it.

**Headline correction (deciding fact for incumbent pairing):** the ticket hypothesis category "Product engineering and visual development" is wrong. `pi-freehand` is not a freehand-drawing/canvas tool; "Freehand" is Microsoft Research's minimal agent harness (one bash tool, ~130-word prompt, usage meter). `[source]` `src/index.ts:1-11`, `src/prompt.ts:1-9`; `[upstream-claim]` README title block. There is no excalidraw-class or gentle-design overlap (S5). The same-problem incumbents are the default Pi harness, `pi-ext-roles` role tool allowlists, `@narumitw/pi-goal`, and `@sting8k/pi-vcc`.

## S1. Purpose

Upstream purpose: a FreeHand-style mode for Pi — "bash and your MCP servers, a 130-word prompt, and a meter that also counts the pi runs the model starts on its own" `[upstream-claim]` (README:1-8). Locally observed purpose `[source]` (`src/index.ts:1-11`, `src/prompt.ts:22-24`): an opt-in Pi extension that, when activated, narrows the model-visible tool set to bash + MCP, replaces Pi's prompt preamble with a minimal one, and appends a per-turn usage/cost meter line, including roll-up from nested `pi -p` children spawned through bash. In this ecosystem's terms it solves: "nested Pi runs launched from bash are invisible in the parent's usage/budget accounting, and the default prompt/tool surface is large" — a harness-configuration problem, not a visual-development problem.

## S2. Architecture

- Type: single Pi package extension, in-process, no daemon/server/port `[source]` (`package.json:31-35` `"pi": {"extensions": ["./src/index.ts"]}`; no server/listen code in `src/*.ts`, grep `fetch|http|createServer|WebSocket` at pin matches only comments `[source]`).
- Entrypoint: `src/index.ts` (237 lines) — wiring only; pure modules beside it: `config.ts` (60, env parsing + tool-mask patterns), `prompt.ts` (26, minimal preamble), `tally.ts` (66, usage arithmetic), `pricing.ts` (36, cost fallback chain), `marker.ts` (87, `[freehand:usage]` line format/parse/dedupe), `meter.ts` (39, meter line). Total `src/` 551 lines measured by `wc -l` `[independent-measurement]` (this session, §9 F7). Tests are not shipped in the npm tarball (`files` field, `package.json:23-29`) `[source]`.
- Runtime model: extension factory registers one boolean flag `freehand` and six `pi.on` handlers — `session_start`, `before_agent_start`, `message_end`, `tool_call`, `tool_result`, `session_shutdown` `[source]` (`src/index.ts:29-33,110,135,148,172,193,231`). No tools are registered; no skills are declared `[source]` (`package.json` has no `pi.skills`).
- Data flow: `before_agent_start` sets `event.systemPromptOptions.customPrompt` and deactivates non-kept tools (`pi.setActiveTools`, never activates) `[source]` (`src/index.ts:124-145`). `message_end` tallies assistant usage, updates child-env budgets, and in print mode appends a `[freehand:usage]` JSON marker to stdout (final) and stderr (per-turn partials for depth>0) `[source]` (`src/index.ts:148-170`). `tool_result` extracts child markers from bash output, dedupes by child id/version, replaces them with one summary line per child, records deltas via `pi.appendUsage({kind:"freehand-child"})`, and appends the meter line to the turn's last tool result `[source]` (`src/index.ts:76-100,193-228`). `tool_call` re-masks and can block calls (depth/budget/mask) `[source]` (`src/index.ts:172-191`).
- External services contacted: none from extension code `[source]` (grep above; the only URLs in `src/` are comments). Model/provider calls are made by Pi itself, not by the extension `[source]` (`src/pricing.ts` imports `calculateCost` from `@earendil-works/pi-ai` only).

## S3. Pinned source and commits

| Item | Value | Tag |
| --- | --- | --- |
| Default-branch HEAD | `c2c0815df22bc0b568b69c2f1e31226875a79354`, committer date 2026-12-05T23:37:15Z, subject "Mask pi's tool selection instead of replacing it; keep MCP by default (#3)" | `[source]` |
| Latest release | `v0.2.0`, published 2026-12-05T23:37:21Z | `[source]` |
| All releases | `v0.2.0` (2026-12-05), `v0.1.0` (2026-12-05T17:03:53Z) — 2 releases, same day | `[source]` |
| `package.json` version | `0.2.0` (matches latest release tag; no manifest/tag discrepancy) | `[source]` |
| npm package | `@seandavi/pi-freehand@0.2.0`, license MIT, `repository.url` matches repo, `dist.unpackedSize` 58081 B | `[source]` |
| Commit history | 8 commits total, all 2026-12-05; contributors: `seandavi` (6), `dependabot[bot]` (2) | `[source]` |
| Repo metadata | created 2026-12-05T16:57:48Z, not archived, diskUsage 90 KB, open issues 0, stars 63 / forks 6 (display metadata only) | `[source]` |

Commands: `gh repo view seandavi/pi-freehand --json nameWithOwner,defaultBranchRef,pushedAt,isArchived,licenseInfo,...` (exit 0, 2026-12-11T11:16:14Z); `gh api repos/seandavi/pi-freehand/commits/main --jq '.sha, .commit.committer.date, .commit.message'` (exit 0); `gh api 'repos/seandavi/pi-freehand/releases?per_page=10'` (exit 0); `npm view @seandavi/pi-freehand version license repository.url dist.tarball dist.unpackedSize dependencies peerDependencies engines` (exit 0). Release cadence beyond the two same-day releases: `BLOCKED_UNVERIFIED` (no longer history exists at the pin).

## S4. Integration points

| Surface | Candidate | Incumbent it would sit beside / replace | Tag |
| --- | --- | --- | --- |
| Pi package | `pi.extensions: ["./src/index.ts"]` (`package.json:31-35`); install `pi install npm:@seandavi/pi-freehand` `[upstream-claim]` (README Install) | The 28 installed packages in EAHG-05 §1.3 (e.g. `pi-ext-roles` 0.2.1, `@narumitw/pi-goal` 0.55.13) | `[source]` |
| CLI flag | registers `--freehand` (boolean, default false) `[source]` (`src/index.ts:29-33`) | Pi core flags; **collides by design** with the unscoped npm `pi-freehand` (xiyanzhou), which also registers `--freehand` (S7) | `[source]` |
| Env config | `PI_FREEHAND`, `PI_FREEHAND_TOOLS`, `PI_FREEHAND_DEPTH`, `PI_FREEHAND_MAX_DEPTH`, `PI_FREEHAND_BUDGET_USD`, `PI_FREEHAND_BUDGET_TOKENS`, `PI_FREEHAND_BUDGET_HARD`, `PI_FREEHAND_PRICE_AS` — read in `readConfig` `[source]` (`src/config.ts:42-60`); no settings file, no `pi-*` config JSON | `pi-goal.json`, `pi-vcc-config.json` (EAHG-05 §1.10) — candidate adds 8 env keys to the shared mutable environment instead | `[source]` |
| Tool surface | registers **no tools**; when active it *deactivates* tools via `pi.getActiveTools()/setActiveTools()` keeping `bash`, `mcp__*`, `*mcp_resource*`, `codemode`, `tool_search` by default `[source]` (`src/config.ts:8`, `src/index.ts:124-145`) | Default Pi tool set + all extension tools (`mem_*`, `workflow`, `orch_*`, `codegraph`, …) — candidate masks them out when active (S7) | `[source]` |
| Prompt surface | sets `customPrompt` on `before_agent_start` `[source]` (`src/index.ts:135-145`) | Pi preamble + `SYSTEM.md`/`--system-prompt` (replaced); AGENTS.md/skills/`APPEND_SYSTEM.md` and other extensions' sections are kept `[upstream-claim]` (README "What changes") consistent with `src/index.ts:134-145` comment `[source]` | `[source]` / `[upstream-claim]` |
| Usage accounting | `pi.appendUsage({kind:"freehand-child"})` for child deltas `[source]` (`src/index.ts:93-99`) | Pi footer / `/session` totals (same mechanism, extended) | `[source]` |
| MCP / skills / workflows | none declared; MCP tools pass through the mask by name pattern `[source]` (`src/config.ts:8`) | `builtin:mcp` registration (8 servers, EAHG-05 §1.5) unchanged | `[source]` |

"No Pi skill surface, no workflow file, no MCP server registration" is an evidence-backed answer from `package.json` at the pin `[source]`.

## S5. Same-problem incumbents

Same problem = "configure what the model sees (prompt + tools) and account for token/cost usage, including nested runs". From EAHG-05 inventory (§1.3, §1.5-1.9, §8):

| Incumbent | Version (EAHG-05) | Load state (EAHG-05) | Relation to candidate | Tag |
| --- | --- | --- | --- | --- |
| Pi default harness (`@earendil-works/pi-coding-agent`) | 1.8.0 | INSTALLED, LOADED, INVOKED | Baseline being narrowed: full prompt, default tools `read/bash/edit/write` + extension tools `[upstream-claim]` (candidate README table) | `[source]` (EAHG-05 §1.6) |
| `pi-ext-roles` | 0.2.1 (rev `58b4031`) | INSTALLED, LOADED, ENABLED | Already implements role-scoped tool masking (`tools: ["!*", ...]`) and prompt override per role (e.g. `visual-designer`, `product-designer`) `[source]` (role files read this session) | `[independent-measurement]` |
| `@narumitw/pi-goal` | 0.55.13 | INSTALLED, LOADED, ENABLED | Goal/budget-adjacent; 16 event handlers incl. `tool_call`, `tool_execution_end`; registers `goal_complete/blocked/wait` tools `[source]` (installed `package.json` description + `dist/index.ts` grep this session) | `[independent-measurement]` |
| `@sting8k/pi-vcc` | 0.13.1 | INSTALLED, LOADED, ENABLED; INVOKED unproven | Compaction engine; candidate explicitly leaves compaction to Pi and justifies append-only history by prompt-cache preservation `[source]` (`src/index.ts:5-8`, README "Why no memory editing") | `[source]` (EAHG-05 §8) |
| `gentle-engram` 0.8.0 / `pi-extensible-workflows` 6.4.0 / `@piewf/herdr` 6.4.0 | as listed | INSTALLED, LOADED, ENABLED | Event-handler neighbours contended in S7 (EAHG-05 §8) | `[source]` (EAHG-05 §8) |
| `gentle-design` skill (via `npm:gentle-pi`, EAHG-05 §1.8: `gentle-pi` 5.2.1 filtered, skills incl. `design`) | 5.2.1 at inventory; installed copy since moved to 5.3.0 | INSTALLED, LOADED (filtered) | **Not** a same-problem incumbent: HTML artboards under `design/<slug>/` `[source]` (`gentle-pi/skills/design/SKILL.md`). No overlap with candidate | `[source]` |
| `archify` skill | 3.3 (current session skill list) | INSTALLED (skill) | Validated standalone-HTML diagrams; not inventoried in EAHG-05 §1.3 package table (checked: no `archify`/`excalidraw` match in inventory) `[source]` (grep exit 1) | `[source]` |
| Excalidraw-class canvas | — | — | **None inventoried.** `grep -i excalidraw` over EAHG-05 inventory and `gentle-pi/skills` returned no matches (exit 1) `[independent-measurement]` (this session). No baseline exists to pair against in this category | `[independent-measurement]` |

## S6. Unique advantage

Falsifiable statement: a Pi parent run through the `bash` tool can start a nested `pi -p` child whose token/cost usage rolls up into the parent's meter and Pi usage totals, at any depth, with the remaining budget propagated down through the environment at spawn — `[source]` (`src/index.ts:102-118,148-170,193-214`; `src/marker.ts:1-8,45-87`; `src/tally.ts:30-52`). No named incumbent provides this: `pi-ext-roles` masks tools per role but does not account nested bash-spawned runs `[source]` (role files, S5); `@narumitw/pi-goal` tracks goal completion, not child usage roll-up from bash output `[source]` (S5); PiWorkflow/`orch_*` state tracks workflow runs it launches, which do not pass through the `bash` tool and therefore produce no `[freehand:usage]` markers `[source]` (S4/S2 data flow requires bash output). Confidence: medium — proven at source level only; runtime behaviour **not** executed this session (no install authorized), so the advantage is `[source]`, not `[runtime]`.

Non-advantages recorded as `[upstream-claim]` only: paraphrased Microsoft FreeHand paper results ("beats harnesses that ship long prompts and dozens of tools, on score and on cost", README) and the frontier-model requirement — neither reproduced locally; S13 therefore cannot support `ADOPT`/`INTEGRATE`/`REPLACE_EXISTING` (EAHG-09 §1 rule 2).

## S7. Cascade and conflict risks

When loaded but **not** activated (`--freehand` absent and `PI_FREEHAND` unset), every handler early-returns after the activation check, so the load-time cost is registration only `[source]` (`src/index.ts:110-114,136,149,173,194,232`). When activated, conflicts are direct:

1. **Tool-mask removal of incumbent tools.** Default keep-set is `bash`, `mcp__*`, `*mcp_resource*`, `codemode`, `tool_search` `[source]` (`src/config.ts:8`). Masked out when active: file tools (`read/edit/write/grep/find/ls`), `mem_*` (Engram), `workflow`/`workflow_catalog`/`workflow_result`, `orch_*`, `codegraph`, `questionnaire`, etc. — i.e. essentially the whole EAHG-05 §1.3/§1.5 tool surface except bash/MCP paths. This is intentional, but it means an activated freehand session cannot call the incumbent orchestration/memory tools; `codemode` scripts likewise "can call bash and MCP tools, and nothing the mask removed" `[upstream-claim]` (README Tools). Enforcement is re-checked on every `tool_call` (`mask()` + block) `[source]` (`src/index.ts:172-191`).
2. **Event-handler contention (EAHG-05 §8 names).** Candidate registers `session_start` (≥4 incumbent components already: `gentle-engram`×2, `pi-extensible-workflows`×2, local×6, `@piewf/herdr`), `session_shutdown` (4), `before_agent_start` (3, incl. `pi-herdr-orchestration`'s 9 `orch_*` tools extension and `gentle-engram`), `tool_call` (`@narumitw/pi-goal`), `tool_result` (`pi-extensible-workflows`), `message_end` (local extensions ×1). Handler ordering/precedence among `before_agent_start` contributions (candidate sets `customPrompt`; other extensions contribute sections) is `BLOCKED_UNVERIFIED` — no runtime probe was authorized. `[independent-measurement]` (EAHG-05 §8) + `[source]` (`src/index.ts` handler list).
3. **Sticky activation via environment inheritance.** On `session_start` when active, the extension writes `PI_FREEHAND=1`, `PI_FREEHAND_DEPTH+1`, and remaining budgets into `process.env` `[source]` (`src/index.ts:102-120`); bash children inherit them, so activation propagates to every bash-spawned `pi` descendant, and depth/id survive `/reload`, `/new`, `/fork` in-process via `globalThis.__piFreehandDepth/__piFreehandId` `[source]` (`src/index.ts:24-25,115-116`). In this ecosystem most child agents are launched by PiWorkflow/Herdr, not by bash `pi -p`, so the propagation path is largely inert for incumbent orchestration — but any bash-spawned Pi inherits freehand mode silently. `[source]`; runtime cascade `BLOCKED_UNVERIFIED`.
4. **`--freehand` flag collision.** The unscoped npm package `pi-freehand@0.1.0` (github.com/xiyanzhou/pi-freehand, different implementation: editable JSONL transcript) "also register[s] `--freehand`, so install one or the other, not both" `[upstream-claim]` (candidate README Install note); the other package's existence/version/description were verified `[source]` (`npm view pi-freehand version license repository.url description`, exit 0, 2026-12-11). Which registration wins if both are installed: `BLOCKED_UNVERIFIED` (no install probe).
5. **Shared mutable state.** Mutates `process.env` of the host Pi process (item 3) and keeps an in-memory `Map<childId, MarkerPayload>` per process `[source]` (`src/index.ts:41-46`). Parallel bash children share the parent's budget snapshot taken at spawn; budgets are reconciled only when child markers return `[source]` (`src/index.ts:102-107` comment + `record`). No file state, no ports, no lockfiles `[source]`.
6. **Forged-meter surface.** Markers are parsed from bash/command output; a command can print a forged `[freehand:usage]` line to inflate (not reduce) the meter `[upstream-claim]` (README Security), consistent with `extractMarkers` trusting parsed JSON payloads `[source]` (`src/marker.ts:62-87`). Pi's own accounting still records real usage `[upstream-claim]`.
7. **Version-skew surface.** Peer ranges are unbounded (`"@earendil-works/pi-ai": "*"`, `"@earendil-works/pi-coding-agent": "*"`) `[source]` (`package.json:40-43`), while devDeps pin pi 1.8.0 and `engines.node >=22.19.0` `[source]` (`package.json:18-20,44-52`). Compatibility with the installed pi 1.8.0 is plausible by peer/dev alignment but runtime-unverified.

No port conflicts (no listener) and no tool-name registrations (registers zero tools) `[source]` — the collision surface is subtraction (masking) plus prompt/env, not addition.

## S8. Security, privacy, and supply-chain

- License-bearing prompt derivative: `src/prompt.ts` adapts Microsoft FreeHand `prompt.md` (MIT, © Microsoft Corporation), notice retained in `LICENSE` `[source]` (`LICENSE:27-49`, `src/prompt.ts:1-9`).
- Network/transports from source: none; no `fetch`, sockets, servers, or subprocess spawning in `src/*.ts` (grep at pin: only comment URLs and the word "spawn" in a comment) `[source]`. The model-visible effect is the opposite of a network surface: bash is kept, everything else masked.
- Credential surface: by design, children inherit the parent's full environment "including any API keys" `[upstream-claim]` (README Security), mechanized by bash copying `process.env` `[source]` (`src/index.ts:102,113`). Env keys read/written are named in S4; values never recorded here.
- Install scripts: none — `package.json` scripts are `check/typecheck/lint/fix/test/test:watch` only; grep `preinstall|postinstall|prepare` exit 1 `[source]`. CI uses `npm ci` (lockfile present, `package-lock.json` 110541 B at pin) `[source]`.
- Dependencies: **0 runtime dependencies** (peer-only); 7 devDependencies (`@biomejs/biome`, `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent`, `@types/node`, `@vitest/coverage-v8`, `typescript`, `vitest`) `[source]` (`package.json:40-52`). Provenance path is npm tarball `@seandavi/pi-freehand@0.2.0` (unpacked 58081 B) or git clone tracking `main` `[upstream-claim]` (README Install) / `[source]` (`npm view dist.tarball`).
- Update channel: npm/git `main` (README instructs global install so bash-spawned children load it) `[upstream-claim]`; no auto-update code in `src/` `[source]`.
- Guardrail removal is the product: freehand mode runs shell commands with operator permissions and reachable MCP servers by default `[upstream-claim]` (README Security); mitigations offered upstream are `PI_FREEHAND_TOOLS=bash`, `--no-mcp`, `PI_FREEHAND_MAX_DEPTH`, `PI_FREEHAND_BUDGET_HARD=1`, container/VM `[upstream-claim]`.
- Unknowns: runtime file/network behaviour under activation `BLOCKED_UNVERIFIED` (no execution); see S13 unexecuted probe commands.

## S9. Maturity and license

| Item | Finding | Tag |
| --- | --- | --- |
| GitHub license metadata | `licenseInfo.key = "other"`, name `Other`; `gh api repos/seandavi/pi-freehand/license` → `spdx_id: NOASSERTION`, key `other` | `[source]` |
| LICENSE file at pin | Standard MIT text, © 2026 Sean Davis, **plus** a second appended MIT notice for the Microsoft-derived prompt (© Microsoft Corporation) — the dual-notice file is the likely cause of GitHub's `NOASSERTION`/`other` classification | `[source]` (`LICENSE:1-49`) |
| `package.json` license | `"MIT"` | `[source]` (`package.json:6`) |
| npm registry license | `MIT` for `@seandavi/pi-freehand@0.2.0` | `[source]` (`npm view`, exit 0) |
| Disagreement ruling | Metadata (`other`/`NOASSERTION`) disagrees with file+manifest+registry (MIT). Per EAHG-09 §1 rule 3 the restrictive reading governs classification until clarified — but both appended texts are unmodified MIT, so the practical restriction is documentation hygiene, not a rights blocker. Compatibility with incumbent MIT/Apache surfaces is not in doubt on the texts themselves | `[source]` |
| Maintenance signals | Created 2026-12-05, last push 2026-12-05T23:37:20Z (= pin commit day), 8 commits, 1 human contributor (+dependabot), 2 releases same day, 0 open issues, not archived/renamed, CI green on the pin-adjacent runs (3 latest `CI` runs `success`, 2026-12-05) `[source]` (`gh api .../contributors`, `.../actions/runs`, this session) | `[source]` |
| Display metadata | Stars 63, forks 6 — recorded only; never used as evidence (EAHG-09 §1 rule 1) | `[source]` |

Maturity verdict in one line: a 6-day-old, single-author, 0.2.x extension whose test suite is substantial for its size (42 `it(` cases over `test/extension.test.ts` + `test/units.test.ts`, counted this session) but which has no field history, no issues, and no releases beyond day one `[independent-measurement]`.

## S10. Install, runtime, and context costs

| Cost | Value | Tag |
| --- | --- | --- |
| Install path (exact, upstream) | `pi install npm:@seandavi/pi-freehand` (global recommended so bash-spawned children load it), or `pi install git:github.com/seandavi/pi-freehand`, or one-run `pi -e <clone>/src/index.ts --freehand` | `[upstream-claim]` (README Install) |
| Prerequisites | Pi ≥ 1.8 and Node ≥ 22.19 `[upstream-claim]` (README); `engines.node >=22.19.0` `[source]` — host Node v22.23.4 `[runtime]` satisfies this | `[source]` / `[runtime]` |
| Disk | npm unpackedSize 58081 B; repo diskUsage 90 KB; `package-lock.json` 110541 B at pin | `[source]` |
| Resident processes | None added: in-process extension, no daemon/port/server `[source]` (S2). Inactive cost = 6 handler registrations + 1 flag; active cost adds `getActiveTools/setActiveTools` scans on every `before_agent_start` and every `tool_call` `[source]` (`src/index.ts:126-128,181-184`) | `[source]` |
| Token overhead (runtime) | `BLOCKED_UNVERIFIED` — no tokenizer/injection capture was run (install not authorized; EAHG-09 §4.2 metric 7 requires measurement, not assertion) | `BLOCKED_UNVERIFIED` |
| Token overhead (source bound) | Built prompt is asserted `<150` words by upstream's own test `[source]` (`test/units.test.ts:252`); upstream claims "about 130 words" `[upstream-claim]` (README). When active the *net* prompt/tool delta vs. default Pi is therefore negative (preamble shrinks, tool list shrinks to bash+MCP), offset by one meter line appended to the last tool result per turn `[source]` (`src/meter.ts:19-39`, `src/index.ts:215-227`). Front-load caveat: the meter line is injected into tool results, i.e. mutable per-turn content — its cache effect is upstream's open question `[upstream-claim]` (README "Why no memory editing") | `[source]` / `[upstream-claim]` |
| Model-tier cost | Upstream warns: use only with "high-end frontier models"; with lower-tier models conventional harnesses win in the FreeHand paper `[upstream-claim]` (README IMPORTANT). On this host many roles resolve to smaller models via `pi-ext-roles` (EAHG-05 §1.9), so blanket activation would degrade those roles by upstream's own statement | `[upstream-claim]` + `[independent-measurement]` (EAHG-05 §1.9) |

## S11. Workflow stages

Serves an **experimental implement-stage run**: a single operator-launched Pi session (interactive or `pi -p`) where the model works with bash+MCP only under a minimal prompt, with usage/budget visibility. Stage owner: the operator/developer role explicitly invoking `--freehand` (or setting `PI_FREEHAND=1`), never an unattended workflow child — incumbent child launching is PiWorkflow/Herdr + `pi-ext-roles`, which bypasses the bash-marker path (S6/S7) `[source]`.

Explicitly **not** served: discovery/chart/spec (prompt replacement discards Pi's preamble/tool guides that spec-stage roles rely on `[upstream-claim]`), visual/product design (`visual-designer` role tools are `read,grep,find,ls,view_image` — all masked out by default; `product-designer` needs `edit/write/view_image` + MCP codegraph/browseros-neo `[source]`, role files this session), deliver/close (no evidence/report surface; `orch_*` tools are masked). A candidate serving no *incumbent-owned* stage cannot be `ADOPT`ed into one; at most it is a per-run experimental implement mode.

## S12. Candidate owner

`BLOCKED_UNVERIFIED`. Reports for EAHG-08 land in this repository (`darkrei08/pi-herdr-orchestration`), but the capability owner if adopted (an EAHG-13 registry entry) cannot be named from evidence gathered here: the two candidate homes pull in opposite directions — `pi-ext-roles` already owns role tool-masking/prompt-override (EXTEND_EXISTING direction), while a standalone experimental mode would belong to no current owner. Per EAHG-09 §3 this blocks `ADOPT` independently of S13.

## S13. Benchmark method and results

**Candidate runtime benchmark: WAIVED** per EAHG-09 §4.5 row 2 (installation not authorized — default for EAHG-08 research) and §4.5 row 1 not triggered. No candidate code was installed or executed; no candidate runtime number is fabricated. Metadata-level microbenchmarks below were run where safely runnable, paired with named incumbents (§4.3: Pi 1.8.0 default harness; `earendil-works/pi` repo as the same-method metadata pair).

Reproducibility fields (§4.4): host Linux herdr 7.0.14-30-pve x86_64; Node v22.23.4; npm 12.2.3; gh 2.46.0; candidate pin `c2c0815df22bc0b568b69c2f1e31226875a79354` / npm `@seandavi/pi-freehand@0.2.0`; incumbent `pi` 1.8.0; cwd `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-325`; method `python3` `subprocess` + `time.perf_counter()`, CPU delta via `resource.getrusage(RUSAGE_CHILDREN)` (per-run deltas; RSS not captured — cumulative-max caveat per EAHG-09 §6, RSS recorded as not measured); timeouts 20 s (metadata) / 60 s (local CLI) per §4.4; 3 runs per command (≤5 bound), 3 metric families (≤3 bound); start timestamps UTC per run below. Category: `[local-benchmark]` for the fetch/CLI paths measured; these measure the evidence path and the incumbent CLI, **not** candidate runtime.

| # | Command (exact) | Runs: wall ms / exit / cpu_s (UTC start) | Median (ok) | Category |
| --- | --- | --- | --- | --- |
| 1 | `gh api repos/seandavi/pi-freehand --jq .full_name` | 715.1/0/0.193 (11:18:06.930Z); 723.9/0/0.168 (11:18:07.645Z); 619.7/0/0.179 (11:18:08.369Z) | 715.1 ms (n=3) | `[local-benchmark]` metadata path |
| 2 | `gh api repos/earendil-works/pi --jq .full_name` (incumbent repo, same method) | 797.5/0/0.196 (11:18:08.989Z); 848.5/0/0.187 (11:18:09.787Z); 787.6/0/0.172 (11:18:10.635Z) | 797.5 ms (n=3) | `[local-benchmark]` paired baseline |
| 3 | `pi --version` (incumbent CLI 1.8.0, incumbent-side) | 837.7/0/0.815 (11:18:11.423Z); 692.8/0/0.585 (11:18:12.261Z); 468.8/0/0.517 (11:18:12.954Z) | 692.8 ms (n=3) | `[runtime]` incumbent-side only |
| 4 | `npm view @seandavi/pi-freehand version` | 1708.3/0/0.891 (11:18:13.422Z); 934.6/0/0.852 (11:18:15.131Z); 972.4/0/0.789 (11:18:16.066Z) | 972.4 ms (n=3) | `[local-benchmark]` registry path |

First stdout line on success: rows 1/2 repo `full_name`, row 3 `1.8.0`, row 4 `0.2.0`; stderr empty on all runs; no failures/timeouts (failure count 0, stated per §4.6).

Complexity metric (§4.2 #9, `[source]` at pin): 7 `src/` files, 551 LOC (`wc -l`), 0 runtime dependencies, 7 devDependencies, 33 tree blobs incl. tests/docs (tree listing §9 F1), 42 test cases counted by `grep -c` over the two test files (18 + 24).

Quality metric (§4.2 #8): `BLOCKED_UNVERIFIED` — upstream's fixture is `scripts/smoke.sh` (live parent→child marker check, needs model credentials, "not run in CI") `[source]`; not executed (no install/credentials authorized). Fixture definition on record so a future authorized probe has a pass/fail target: parent stdout must contain a complete `[freehand:usage]` marker and the model-facing output a `[child run] … tokens` summary with parent tokens > child tokens `[source]` (`scripts/smoke.sh:19-39`).

**Install-dependent probes — exact commands, UNEXECUTED** (recorded, never run this session):

```bash
# P1 (source contract): upstream suite in a throwaway clone — expect exit 0 if pi 1.8.0 APIs match
git clone https://github.com/seandavi/pi-freehand /tmp/pf && cd /tmp/pf && git checkout c2c0815df22bc0b568b69c2f1e31226875a79354 && npm ci && npm run check
# P2 (cold/warm latency, incumbent-paired, §4.4 fields, 5 runs each, timeout 60s):
pi -p "Reply with the single word: pong"            # incumbent default harness
pi --freehand -p "Reply with the single word: pong" # candidate, after authorized install of @seandavi/pi-freehand@0.2.0
# P3 (quality fixture): bash bash scripts/smoke.sh anthropic/claude-haiku-5-5  (spends a fraction of a cent upstream-claimed; needs credentials)
# P4 (conflict probe): pi-ext-roles visual-designer role session + --freehand; record getActiveTools() outcome and whether view_image/read are masked (expected masked per src/config.ts:8)
```

## S14. Recommendation

**`WATCH`**

Deciding evidence:

- S1/S5 `[source]`: the ticket's visual-development incumbent pairing is void — candidate is a harness mode; gentle-design/archify/excalidraw-class incumbents do not solve this problem and the candidate does not solve theirs. Any adopt/replace decision must be re-paired against Pi default harness + `pi-ext-roles` + `pi-goal` (S5).
- S6 `[source]`: one genuine, narrow unique advantage (nested bash-`pi` usage roll-up + propagated hard budget) exists at source level, with medium confidence and zero runtime confirmation.
- S7 `[source]` + `[independent-measurement]` (EAHG-05 §8): activation subtracts the incumbent tool surface (masking `mem_*`/`workflow`/`orch_*`/file tools) and contends on `session_start`/`before_agent_start`/`session_shutdown`/`tool_call`/`tool_result`; env-sticky propagation makes activation leak into bash-spawned children. Ordering and the `--freehand` collision with unscoped `pi-freehand` are `BLOCKED_UNVERIFIED`.
- S9 `[source]`: license texts are MIT (dual notice) but GitHub metadata says `other`/`NOASSERTION` — restrictive reading governs per EAHG-09 §1 rule 3; maturity is day-one 0.2.x, single-author.
- S12 `BLOCKED_UNVERIFIED` (no owner namable) and S13 `[local-benchmark]` metadata-only with candidate runtime waived per §4.5: `ADOPT`/`INTEGRATE`/`REPLACE_EXISTING` are barred (EAHG-09 §1 rule 2, §3 minima), while `REJECT` has no verified disqualifying fact (license text clear, platform satisfied: Node v22.23.4 ≥ 22.19.0 `[runtime]`, pi 1.8.0 peer-aligned `[source]`).

Open questions a human must decide:

1. Owner (S12): if this capability is ever wanted, does it live in `pi-ext-roles` (extend role masking with a freehand role + meter), in `pi-goal` (budget enforcement), or as a standalone opt-in package? Until named, `WATCH` cannot become `ADOPT`.
2. Authorize probe P1+P2 (S13) on a frontier-model fixture? Without it, S6 stays source-only and S7 ordering/collision questions stay open.
3. Is bash-spawned `pi -p` nesting a real pattern in this ecosystem, or is all nesting via PiWorkflow (in which case S6's advantage is moot here and the residue is `PORT_PATTERN` of the marker/meter into `orch_*` evidence, MIT permitting reuse)?

Re-evaluation trigger: an authorized P1/P2 probe result is recorded, **or** upstream ships a post-0.2.0 release with external adopters/issues, **or** 30 days pass — whichever comes first. Downgrade path if probe shows mask/prompt breakage under `pi-ext-roles`+`gentle-engram`: `REJECT` as a package, residue `PORT_PATTERN`. Upgrade path if P1-P4 pass and an owner is named: re-pair S13 against Pi default harness and reconsider `INTEGRATE` (opt-in flag) vs `EXTEND_EXISTING`.

## Findings (evidence contract)

| # | Identity | Branch + revision observed | Source path / command | Category | Confidence | Limitations | Timestamp | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | `seandavi/pi-freehand` identity + tree | `main` @ `c2c0815` | `gh repo view seandavi/pi-freehand --json ...` exit 0; `gh api .../git/trees/main?recursive=1` exit 0 (33 blobs, 7 `src/`, 3 `test/`) | `[source]` | high | Tree read via API, not clone | 2026-12-11T11:16:14Z | S2, S3 |
| F2 | Pinned HEAD + releases | `main` @ `c2c0815` | `gh api repos/seandavi/pi-freehand/commits/main --jq '.sha,...'`; `.../releases?per_page=10` (v0.1.0, v0.2.0, both 2026-12-05) | `[source]` | high | — | 2026-12-11T11:16Z | S3, S9 |
| F3 | Package type + extension points | `@seandavi/pi-freehand@0.2.0` | `package.json:23-43` at pin via `gh api contents/...` (pi.extensions, 0 runtime deps, peer `*`, engines) | `[source]` | high | Runtime load not executed | 2026-12-11T11:17Z | S2, S4, S7, S8 |
| F4 | Handlers, mask, env, marker mechanics | `c2c0815` | `src/index.ts:29-237`, `src/config.ts:8,42-60`, `src/marker.ts:45-87`, `src/meter.ts:19-39`, `src/prompt.ts:22-24` (fetched via `gh api contents` base64 at pin) | `[source]` | high | Source-level only; ordering vs other extensions not probed | 2026-12-11T11:17Z | S4, S6, S7, S10 |
| F5 | License disagreement | `c2c0815` | `gh repo view --json licenseInfo` → `other`; `gh api .../license` → `NOASSERTION`; `LICENSE:1-49` + `package.json:6` + `npm view license` → MIT | `[source]` | high | Why GitHub classifies `other` is inferred (dual MIT notices), not stated by GitHub | 2026-12-11T11:16Z | S9, S14 |
| F6 | Collision package exists | npm `pi-freehand@0.1.0` | `npm view pi-freehand version license repository.url description` exit 0 → xiyanzhou repo, editable-transcript impl | `[source]` | high | Collision winner if co-installed not probed | 2026-12-11T11:17Z | S7 |
| F7 | Complexity counts | `c2c0815` | `wc -l src/*.ts` = 551; `grep -c "it(" test/*.ts` = 18+24=42; `npm view dist.unpackedSize` = 58081 | `[independent-measurement]` | high | `wc -l` counts include comments/blank lines | 2026-12-11T11:18Z | S13 |
| F8 | No excalidraw/visual incumbent | EAHG-05 inventory + `gentle-pi/skills` | `grep -i excalidraw` over inventory and skills → exit 1 (no matches) | `[independent-measurement]` | high | Absence in inventoried roots only; a canvas tool outside inventory scope would not be seen | 2026-12-11T11:18Z | S1, S5 |
| F9 | Metadata + incumbent timings | host Linux herdr, pi 1.8.0 | S13 table rows 1-4 (python3 subprocess timing, §4.4 fields) | `[local-benchmark]` / `[runtime]` | medium | Network-path variance; RSS not captured; measures fetch/incumbent CLI, not candidate runtime | 2026-12-11T11:18:06Z-11:18:16Z | S13 |
| F10 | Maturity signals | `c2c0815` | `gh api .../contributors` (seandavi 6, dependabot 2); `.../actions/runs` latest CI success 2026-12-05; `.../issues?state=all` length 3 (all PRs) | `[source]` | high | Six-day window; no field history exists to sample | 2026-12-11T11:17Z | S9 |

## Gaps and BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| Candidate runtime latency/RSS/token overhead (S10, S13 metrics 1-8) | Installation not authorized (§4.5 waiver) | Authorized probe P2 (S13) with §4.4 fields, incl. tokenizer count of injected prompt/tools |
| `before_agent_start` ordering vs `gentle-engram`, local extensions, `pi-herdr-orchestration` | No runtime probe authorized | Probe P4: sessions with both extensions loaded, capture resulting prompt sections |
| `--freehand` collision winner vs unscoped `pi-freehand` | No install probe | Co-install in a throwaway `PI_CODING_AGENT_DIR` and start `pi --freehand --help`/session |
| Whether bash-`pi -p` nesting occurs in incumbent workflows (S6 advantage relevance) | Incumbent launching is PiWorkflow/Herdr (EAHG-05 §1.7); bash-nesting prevalence not measured here | Grep workflow files/session traces for `pi -p` under bash; or operator decision (S14 Q3) |
| Candidate owner repo (S12) | EAHG-13 registry decision not in evidence | Human decision recorded in S14 follow-up |
| Exact GitHub `NOASSERTION` cause | GitHub does not state it | Upstream restructuring LICENSE into single-notice form, or GitHub licensee confirmation |
| Upstream quality claims (FreeHand paper transfer to Pi) | `[upstream-claim]` only; smoke fixture needs credentials/spend | Probe P3 on a frontier model with a fixed task fixture, incumbent-paired |

## Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Repository lint | `node scripts/lint.mjs` (cwd: eahg-325 worktree) | 0 | `lint: 82 files clean` |
| GGA pre-commit gate | implicit on `git commit` | 1, 1, 1, 1 — **BLOCKED, no commit admitted** | Run 1: provider execution failed (exit 1, no verdict; `gga_timeout_ec` temp file missing under `/root/.cache/pi-tmp/`, after ~453 s). Run 2: `STATUS: FAILED` on exactly one documentation finding — this row left the gate result as an unfilled placeholder; failover `gemini-4-hydrogen-xhigh` → `gpt-6-sol` (both ChatGPT usage-limit) → `deepseek-v4-pro` returned the verdict. That finding is fixed in this revision by recording the runs here. Runs 3-4 on this revision: provider execution failed, exit 1, no verdict — every model in the failover chain exhausted (`cliproxyapi` ChatGPT usage limit on gemini/gpt-6-sol/gpt-6-luna/gpt-6.2-sol/deepseek-v4.x; OpenCode Go monthly limit, resets in ~17 d, on deepseek/muse-spark; claude-sonnet-4-6/opus not found for provider). `--no-verify` was **not** used. Unblock: rerun `git commit -m "docs(research): evaluate seandavi-pi-freehand under EAHG-09 protocol"` in this worktree once reviewer quota resets; the file is staged and unchanged except this row |
| Container test matrix | n/a | — | Change adds one Markdown file; no script, installer, CLI entrypoint, or packaging path touched |

Work-unit record: repository `darkrei08/pi-herdr-orchestration`, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-325`, branch `research/eval-325-freehand`, base `bd17d61` (`origin/dev` at session start), files: one added file (`docs/agent-harness-governance/research/evaluations/seandavi-pi-freehand.md`), staged, commit pending GGA quota (see verification table; intended message `docs(research): evaluate seandavi-pi-freehand under EAHG-09 protocol`). No commit SHA exists yet for this work unit; the worker return states this instead of inventing one. Publication state: local only, nothing pushed. No push, merge, tag, release, install, or issue edit was performed; the read-only sampling copy under `/tmp/eahg325` was deleted after use.

Acceptance criteria for #325, self-assessment: (1) all 14 sections present, gaps as `BLOCKED_UNVERIFIED` with settling evidence named — complete; (2) exactly one classification (`WATCH`) with deciding evidence by section/tag — complete; (3) S13 contains the §4.5 waiver with reason plus §4.4-field metadata/incumbent measurements and exact UNEXECUTED probe commands — complete; (4) license from metadata **and** LICENSE file at pin, disagreement recorded — complete (S9/F5); (5) online tools listed with failures — complete (header block: `gh` + npm view used; `exa`/`web_search`/`rich_fetch` not used, no failures hidden).
