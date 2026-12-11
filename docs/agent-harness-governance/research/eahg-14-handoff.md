# EAHG-14: Wayfinder tracking and implementation handoff (interim, at census)

- Ticket: [EAHG-14 #314](https://github.com/darkrei08/pi-herdr-orchestration/issues/314)
  (`wayfinder:task`) | Parent map:
  [EAHG #300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
- Worktree: `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-14`, branch
  `research/eahg-14-handoff` @ base
  `bd17d610a5d5c349451e792d73c5dacb03e5928a` (`origin/dev` at claim; this
  commit's own SHA is reported by the worker, per the EAHG-05 §9a convention)
- Census: 2026-12-11T09:53Z (`date -u` this session). GitHub state via `gh`
  only. Online tools: `exa`, `web_search`, `rich_fetch` **not used** — every
  row below derives from `gh` issue state, local branch tips, and the sibling
  EAHG reports at their pinned commits; no claim depends on online text.
- Status: **interim tracking handoff, not final closure.** #314's body states
  the final handoff is blocked by EAHG-12 (#312) and EAHG-13 (#313); both are
  still OPEN at census (§12 frontier). This document assembles the 12 items
  by reference at census so execution can resume; final closure requires a
  re-run after #312/#313 close. Content is not restated: each item points at
  its source report/ticket, which owns the text.

## The 12 handoff items (headlines; detail in §1-§12)

| # | Item (#314 Question) | Pointer | State at census |
|---|---|---|---|
| H1 | Map/ticket URLs | §1 | Map #300 OPEN; EAHG-01..14 = #301-#306,#309,#311 CLOSED, #307,#308,#310,#312,#313,#314 OPEN; children #320-#325 OPEN |
| H2 | Current vs target architecture | §2 -> EAHG-12 | Target = EAHG-12 proposal (20-stage owner matrix + 9 specialist paths); current = EAHG-01 ownership + EAHG-05 inventory |
| H3 | Verified contract | §3 -> EAHG-02 | C-01..C-44 proposed, `PROVISIONAL pending EAHG-01` at writing; EAHG-13 stub: `PROPOSAL-PENDING-OPERATOR` |
| H4 | Dependency/event graphs | §4 -> EAHG-06 | Static PASS, observed PARTIAL; 61 edges in fence vs 63 claimed (R2) |
| H5 | Compatibility matrix | §5 -> EAHG-07 | Proposal only; nothing enacted; D01-D14 pending operator |
| H6 | Research coverage | §6 -> EAHG-08 | 37/37 candidates covered; 6 uncovered repos filed as #320-#325 |
| H7 | Benchmark results + missing evidence | §7 -> EAHG-09 | Pilots: mobile-mcp `WATCH`, code-maxxer-2 `REJECT`; candidate runtime NOT RUN in both |
| H8 | Adopt/reject decisions | §8 | By reference to EAHG-01/04/07/08/09/11/12 verdicts; no candidate installed |
| H9 | Consolidations | §9 | One-owner-per-capability proposals in EAHG-01/07/12; most pending operator ids |
| H10 | Cross-repo backlog | §10 | EAHG-03 F-1..F-4, EAHG-04 B1-B6 (core B3), EAHG-10 B1-B8, EAHG-11 PoC, EAHG-12 U1-U11 — none executed |
| H11 | Exact files/commits | §11 | Local branch tips table; all local only, no push/merge |
| H12 | Next unblocked ticket + claim command | §12 | #320 (after EAHG-09 merged-SHA re-pin gate); frontier table recomputed from native `blocked_by` |

## 1. H1 — Map and ticket URLs

Map: [#300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
(OPEN, unassigned, `wayfinder:map`). Sub-issues verified this session via
`gh api repos/darkrei08/pi-herdr-orchestration/issues/300/sub_issues` →
exactly #301-#314. #308 sub-issues verified via the same endpoint on #308 →
exactly #320-#325.

| Ticket | State | Assignee | Title (short) |
|---|---|---|---|
| [#301 EAHG-01](https://github.com/darkrei08/pi-herdr-orchestration/issues/301) | CLOSED | darkrei08 | Repository ownership and architectural boundaries |
| [#302 EAHG-02](https://github.com/darkrei08/pi-herdr-orchestration/issues/302) | CLOSED | darkrei08 | Canonical Repository Engineering Contract |
| [#303 EAHG-05](https://github.com/darkrei08/pi-herdr-orchestration/issues/303) | CLOSED | darkrei08 | Installed extension and skill inventory |
| [#304 EAHG-03](https://github.com/darkrei08/pi-herdr-orchestration/issues/304) | CLOSED | darkrei08 | Scaffold pi-product-engineering vs contract |
| [#305 EAHG-04](https://github.com/darkrei08/pi-herdr-orchestration/issues/305) | CLOSED | darkrei08 | One idempotent universal repository bootstrap |
| [#306 EAHG-06](https://github.com/darkrei08/pi-herdr-orchestration/issues/306) | CLOSED | darkrei08 | Extension dependency and event-cascade graph |
| [#307 EAHG-07](https://github.com/darkrei08/pi-herdr-orchestration/issues/307) | OPEN | darkrei08 | Skill compatibility matrix (grilling; §5, §12) |
| [#308 EAHG-08](https://github.com/darkrei08/pi-herdr-orchestration/issues/308) | OPEN | darkrei08 | External intelligence campaign register (§6) |
| [#309 EAHG-09](https://github.com/darkrei08/pi-herdr-orchestration/issues/309) | CLOSED | darkrei08 | Evidence report format and benchmark methodology |
| [#310 EAHG-10](https://github.com/darkrei08/pi-herdr-orchestration/issues/310) | OPEN | darkrei08 | CI/CD and AI review orchestration (grilling) |
| [#311 EAHG-11](https://github.com/darkrei08/pi-herdr-orchestration/issues/311) | CLOSED | darkrei08 | Relay virtual-model investigation |
| [#312 EAHG-12](https://github.com/darkrei08/pi-herdr-orchestration/issues/312) | OPEN | darkrei08 | Unified lifecycle architecture (grilling; §2) |
| [#313 EAHG-13](https://github.com/darkrei08/pi-herdr-orchestration/issues/313) | OPEN | darkrei08 | Durable evidence/dependency registry seed |
| [#314 EAHG-14](https://github.com/darkrei08/pi-herdr-orchestration/issues/314) | OPEN | darkrei08 | This handoff |
| [#320](https://github.com/darkrei08/pi-herdr-orchestration/issues/320) | OPEN | — | Evaluate `benjitaylor/skills` (EAHG-09 protocol) |
| [#321](https://github.com/darkrei08/pi-herdr-orchestration/issues/321) | OPEN | — | Evaluate `anthropics/skills` |
| [#322](https://github.com/darkrei08/pi-herdr-orchestration/issues/322) | OPEN | — | Evaluate `anthropics/claude-cookbooks` |
| [#323](https://github.com/darkrei08/pi-herdr-orchestration/issues/323) | OPEN | — | Evaluate `QwinkleTee/fastsh` |
| [#324](https://github.com/darkrei08/pi-herdr-orchestration/issues/324) | OPEN | — | Evaluate `storybookjs/storybook` |
| [#325](https://github.com/darkrei08/pi-herdr-orchestration/issues/325) | OPEN | — | Evaluate `seandavi/pi-freehand` |

Map upkeep note (map #300 body, read at census): "Decisions so far" is still
empty and "Not yet specified" still lists the five fog items as at charting
(2026-12-10). Fog graduation state at census: per-repo child tickets graduated
(#320-#325, EAHG-08 §4); evidence-registry schema seeded (EAHG-13 §1, file
JSON + pointer stubs, no database); relay PoC budget specified (EAHG-11 §6,
unauthorized); bootstrap apply semantics specified (EAHG-04 §2-§3, unexecuted);
`pi-product-engineering` scaffold contents audited (EAHG-03, 9 PASS / 25 GAP /
10 DEFECT). Updating the map body itself is master/map-owner work, not done
here (worker scope: this report file + local commit only).

## 2. H2 — Current vs target architecture -> EAHG-12 (pointer)

- **Target (proposal):** EAHG-12
  `docs/agent-harness-governance/research/eahg-12-lifecycle.md` @ `cddda01`
  (§11): §2 20-stage stage×owner matrix (discovery → memory sync, one owner
  per stage, executor/consumer explicitly not co-owner), §3 nine specialist
  paths (only research-only 3.8 and existing-repo maintenance 3.9 `MAPPED`;
  web/UI/mobile/physical-devices/app-store/sre/performance `GAP` under
  proposed owner `pi-product-engineering`), §4 inherited adopt/reject by
  reference, §5 conflicts C-01..C-15, §6 decisions N01-N04, §7 backlog U1-U11.
  Status line (`eahg-12-lifecycle.md:20-23`): grilling proposal; EAHG-01
  `RECORDED` rows are evidence verdicts, everything from EAHG-07/EAHG-10/EAHG-11
  is `DECISION-PENDING-OPERATOR`.
- **Current:** EAHG-01 ownership matrix (`eahg-01-ownership.md:74-101` §3,
  branch `research/eahg-01-ownership` @ `cefa8f6`) + EAHG-05 live inventory
  (`eahg-05-inventory.md` §1-§2, @ `199b8ec`: 28 user packages, 8 MCP servers,
  disabled/inactive/legacy components). EAHG-13 keeps the canonical text as a
  pointer stub (`../architecture.md`, "canonical text to be filled by #312",
  `eahg-13/index.md:15`); §11/U11 of EAHG-12 routes the stub replacement after
  this commit lands — still pending at census.
- Current-vs-target deltas that are defects today, not proposals: stage 2
  bootstrap unowned de facto until EAHG-04 B3 lands (`eahg-12-lifecycle.md:65`);
  stage 18/19 release ordering + artifact verification defects (EAHG-02 D-1/D-2,
  `eahg-12-lifecycle.md:81-82`); stage 9 skill-selection enforcement gap
  (EAHG-07 §3 REFUTED, `eahg-12-lifecycle.md:72`).

## 3. H3 — Verified contract -> EAHG-02 (pointer)

Canonical text: EAHG-02 `docs/agent-harness-governance/research/eahg-02-contract.md`
@ `901fd85`, §6 clauses **C-01..C-44** (`:134-228`; existence count re-verified
by EAHG-13 R4, `eahg-13/index.md:39`). Status exactly as recorded: heading
"`PROVISIONAL pending EAHG-01`" at writing (`eahg-02-contract.md:134`);
EAHG-13 keeps it a pointer stub, `PROPOSAL-PENDING-OPERATOR`
(`repository-engineering-contract.md:3-4` via `eahg-12-lifecycle.md:123`).
Promotion of the contract text into `pi-herdr-orchestration` proper is still
an operator decision. Defects recorded against current repos (not contract
text): D-1..D-9 (`eahg-02-contract.md:69-122`), incl. D-1 release-before-publish
(HIGH), D-4 pi-model-fit no CI/protection (HIGH). Downstream map: §11
(`:346-354`).

## 4. H4 — Dependency/event graphs -> EAHG-06 (pointer)

Source: EAHG-06 `docs/agent-harness-governance/research/eahg-06-cascades.md`
@ `cee8f25`. Acceptance verdicts (`:349-358`): static graph PASS, observed
PARTIAL (handler execution/order not traced); cascades C1-C11 PASS (§4,
`:118-165`); defects F1-F13 PASS (§6, `:187-228`, explicit no-cycle F13);
change-impact §7 PASS (15 extensions); machine-readable list §8. Two recorded
discrepancies carried forward, neither invented-away: (a) §8/§11 claim 63
edges, the TSV fence holds **61** — EAHG-13 R2 counted programmatically,
which 2 were intended is `BLOCKED_UNVERIFIED` (`eahg-13/index.md:37`);
(b) handler order on `before_agent_start` is `BLOCKED_UNVERIFIED` (EAHG-06
§9–§1.3) — any runtime-trace claim must close order first (EAHG-06 `:367`).

## 5. H5 — Compatibility matrix -> EAHG-07, status PROPOSAL (pointer)

Source: EAHG-07 `docs/agent-harness-governance/research/eahg-07-skill-matrix.md`
@ `e806137`. Status exactly as recorded (`:38`): "Every proposal is a
recommendation for the grilling decision, not an enacted change"; §5 header
`:131` "no consent fabricated". Matrix §2 (`:36-102`): Matt Pocock suite,
Gentle AI, Engineering Excellence, custom Pi skills, cross-cutting rows.
Two evidence verdicts (not proposals): pi-skill-fit active-role visibility
**REFUTED** on Pi 1.8.0 (§3, `:104-115` — no role field in
`BeforeAgentStartEvent`, types `:748-770`); Repository Governance skill
**RULED UNNECESSARY** as a new standalone skill at this time (§4, `:117-129`,
fallback outline only if operator picks D14-B). All KEEP / ROLE-SCOPE / STAGE /
CONSOLIDATE / DISABLE proposals await D01-D14 (§13 below).

## 6. H6 — Research coverage -> EAHG-08 register (pointer)

Source: EAHG-08 `docs/agent-harness-governance/research/eahg-08-register.md`
@ `63ea58d`. Coverage **37/37, zero omissions** (§3, `:30-74`): 30 candidates
ride prior dedicated tickets (#155-#184 series + follow-ups #194/#203/#253/
#53/#54), 6 uncovered repos got child tickets #320-#325 (§4, `:76-89`, wired
as #308 sub-issues, verified this session §1), 1 non-repo org dispositioned
`BLOCKED_UNVERIFIED` (`coderabbitai` bare org URL names no single repo;
settles by operator naming the intended repo or EAHG-10 absorbing it, §5
`:99`). Stated limitation applying to every covered row (`:28`): prior
verdicts predate the EAHG-09 protocol; only mobile-mcp (`WATCH`) and
code-maxxer-2 (`REJECT`) carry EAHG-09 classifications — the other 28 covered
candidates are `not assigned` in EAHG-09 terms (§7 `:117`).

## 7. H7 — Benchmarks: EAHG-09 pilots + gaps (pointer)

Protocol: EAHG-09 `docs/agent-harness-governance/research/eahg-09-benchmark.md`
@ `26ac519` — 14-section template S1-S14 (§2), classification enum (§3),
deterministic-microbenchmark protocol with incumbent baselines (§4).

| Pilot | Candidate pin | Verdict | Runtime benchmark |
|---|---|---|---|
| A (§5, `:189-208`) | `mobile-next/mobile-mcp` @ `4a4dce4`, npm `@mobilenext/mobile-mcp@1.0.21` | **`WATCH`** (`:208` S14) — no incumbent, licence clear, but zero local runtime evidence, no namable owner until a mobile stage + device lease policy exist | NOT RUN (no install authorized, no device target); metadata feasibility probe only (§6 `:210-228`, explicitly not §4.4-complete) |
| B (§7, `:230-249`) | `FedericoCasarella/code-maxxer-2` @ `38b00d2` (unchanged from #253) | **`REJECT`** (`:249` S14) — `licenseInfo: null`, macOS-only, every role already owned; `PORT_PATTERN` idea residue only via separate ticket | NOT RUN, infeasible on this Linux host, waived §4.5 with platform evidence (`:248`) |

Missing-evidence gaps (source owns the full table, `:333-344`): mobile-mcp
runtime cost `BLOCKED_UNVERIFIED`, endpoint/install-script surface not
enumerated, candidate owner S12 `BLOCKED_UNVERIFIED`; code-maxxer-2 Pro price
unpublished, Linux-from-source unsupported; token-overhead measurement method
for MCP-injecting candidates absent; `codegraph --version` cold-start hang
(single attempt, cause undiagnosed). Child-ticket instantiation template:
§8 (`:251-320`), incl. the merged-SHA pin requirement (§6 gate in §12).

## 8. H8 — Adopt/reject decisions (by reference, nothing installed)

| Decision | Source (owns text) | Status |
|---|---|---|
| `mobile-next/mobile-mcp` = `WATCH` | EAHG-09 Pilot A S14 (`eahg-09-benchmark.md:208`) | Recorded verdict; re-eval trigger = concrete mobile target + lease policy |
| `code-maxxer-2` = `REJECT` (confirms #160 SKIP, #253 REJECT) | EAHG-09 Pilot B S14 (`:249`) | Recorded verdict at unchanged pin |
| ADR-001: **REJECT** any new relay/router package, classifier switching, model selection outside pi-model-fit gates + HA; **PROPOSE** one deterministic phased virtual model in `pi-extensible-workflows`, PoC-gated | EAHG-11 (`eahg-11-relay.md:125-165`) | `proposed`, not accepted (`:127`) — must not be cited as adopted |
| `pi-config-supreme` SUPERSEDED, `pi-dotenv` = configuration authority (managed content) + `setup-ai` = machine installation; `pi-config-supreme` owns nothing | EAHG-01 (`eahg-01-ownership.md:104-135`) | Recorded verdict, high confidence |
| `data-research-stack` no longer the research interface; 2 legitimate endpoint dependencies + 1 divergent duplicate skill copy | EAHG-01 (`:144-180`) | Recorded; duplicate intent `BLOCKED_UNVERIFIED` |
| No third installer: evolve `init-repository.mjs` coordinator, steps keep owner tools | EAHG-04 (`eahg-04-bootstrap.md:10-22,145-149`) | Spec; implementation separate authorized ticket |
| Repository Governance skill ruled unnecessary now (fallback outline only) | EAHG-07 (`eahg-07-skill-matrix.md:119-129`) | Recommendation; ratification = D14 |
| 30 covered external candidates: prior verdicts DEFER / SKIP / WATCH / ADAPT CONCEPT / ADOPT CONCEPT / ADOPT PRACTICE (per-row) | EAHG-08 §3 (`eahg-08-register.md:34-72`) | Recorded per prior ticket; none installed/executed by the campaign |
| Files-only registry, no DB/graph service until a stated gate case fails in practice | EAHG-13 (`index.md:63-72` §4) | `PROPOSAL-PENDING-OPERATOR` seed (`:5`) |

## 9. H9 — Consolidations (by reference)

- **One owner per capability** is the target rule: EAHG-01 §3 matrix
  (`eahg-01-ownership.md:74-101`) names owners today; unowned rows (bootstrap,
  compatibility matrix, contract owner) are the consolidation backlog EAHG-01
  §8 hands downstream (`:233-243`).
- **Skill surface:** proposed consolidations are EAHG-07 D01 (6 diverged
  duplicate names — canonical copy winner), D02 (issue-lifecycle owner among
  triage/issue-ops/issue-creation), D03 (stub pairs), D09 (gentle-ai symlink),
  D11 (5 contested `*-model` aliases single source) — all `DECISION-PENDING-
  OPERATOR`, §13. Placement/linking owner is already settled (`pi-dotenv`
  linker, EAHG-01 `:84`; EAHG-12 C-15 `:147`) — content winner is not.
- **Selectors:** do not add a fourth selector; pi-skill-fit stays CLI-only per
  EAHG-07 §3/EAHG-12 C-02 (`eahg-12-lifecycle.md:134`), ratification = D13.
- **Review:** one LLM owner per diff purpose (GGA staged-diff, PR-Agent
  PR-diff, reviewer role release-delta) — EAHG-10 §4 via EAHG-12 C-03
  (`:135`), ratification = EAHG-10 D01/D05/D06.
- **Bootstrap:** two partial initializers, no third — EAHG-04 §0/§4
  (`eahg-04-bootstrap.md:10-22,145-149`); coordinator vs `aimem`-internal vs
  new tool alternatives recorded rejected there.
- **Registry:** EAHG-06 §8 edge list + EAHG-05 §1.3 components consolidated
  into EAHG-13 JSON (`installed-components.json` 28 rows,
  `extension-dependencies.json` 61 edges); 9 npm rows owner `null` +
  `BLOCKED_UNVERIFIED`, not invented (EAHG-13 R1, `index.md:36`).

## 10. H10 — Cross-repo backlog (unexecuted; separate authorized units)

| Unit | Source spec | Owner repo | Gate |
|---|---|---|---|
| F-1 `publish.yml`: remove dispatch, publish→verify→release order, registry probe (`E404` classification), artifact verification, SHA-pinned actions (`eahg-03-scaffold-audit.md:134-149`) | EAHG-03 §6 | `pi-product-engineering` | Before first tag; downstream EAHG-04 |
| F-2 branch model + protection + `.github/pr-contract.json` + labels/templates/CODEOWNERS/LICENSE (`:151-159`) | EAHG-03 §6 | `pi-product-engineering` (+ host actions) | EAHG-12/EAHG-03 |
| F-3 `check.yml` 3-OS + packaging gate + identical local gate + `docs/releasing.md` (`:161-167`) | EAHG-03 §6 | `pi-product-engineering` | Packaging gate blocked until an entrypoint exists (package has none today) |
| F-4 manifest honesty + `.gga` portability (choose symlink-documented vs self-contained) (`:169-174`) | EAHG-03 §6 | `pi-product-engineering` | EAHG-12 |
| B1 `aimem --check` + safe `--help` + worktree identity | EAHG-04 §5 (`eahg-04-bootstrap.md:153-160`) | `ai-memory-kit` | — |
| B2 `aimem init --hooks` marker-append | EAHG-04 §5 | `ai-memory-kit` | — |
| **B3 coordinator core**: `init-repository.mjs` `--check` exempt from baseline block, common-dir Engram identity, temp+rename, journal+lock, `lstat` handling | EAHG-04 §5 (`:157`) | `pi-herdr-orchestration` (this repo) | Core implementation ticket; EAHG-12 U1 |
| B4-B6 `bootstrap-dependencies.mjs`, `.engram/` policy, T1-T9 fixtures | EAHG-04 §5 (`:158-160`) | `pi-herdr-orchestration` (+ ai-memory-kit doc for B5) | B3 |
| B1 PR-Agent merge race close; B2 deterministic pre-commit gate + fingerprint cache; **B3 PR-Agent hardening** (`--network host` removal, container flags, spend circuit-breaker); B4 `pr-follow` restructure; B5 model-fit workflow+protection+`.gga`; B6 PE `.gga`/`Check`/`main`; B7 promotion review; B8 release ordering + artifact verification | EAHG-10 §11 (`eahg-10-cireview.md:188-199`) | per row | D01-D07 (§13) |
| Relay **PoC budget decision**: caps = max 1 working day / 3 calendar days, ≤30 model requests, ≤2 paid routes, ≤USD 5 equivalent (or recorded plan-quota equivalent), ≤2 sessions; acceptance A1-A7; kill criteria K1-K5 (any one → ADR rejected) (`eahg-11-relay.md:167-206`) | EAHG-11 §6 | `pi-extensible-workflows` (scratch worktree, never merged from PoC) | Separate authorization + budget; unauthorized ⇒ ADR stays `proposed`, explicit transitions remain the only sanctioned pattern (`:203-206`) |
| U1 bootstrap core (=B3/B6), U2 aimem fixes, U3 PE F-1..F-4, U4 release ordering, U5 PR-Agent race, U6 deterministic gate, U7 PR-Agent hardening, U8 alias single-source + probes, U9 relay PoC, U10 specialist-path content, U11 registry pointers | EAHG-12 §7 (`eahg-12-lifecycle.md:163-177`) | per row | N01-N04 + upstream D-ids |

## 11. H11 — Exact local commits (branch tips at census)

All commits local only: no push, merge, tag, or release by any EAHG worker.
Verified this session with `git branch -v` (+ full SHAs via `git branch
--format='%(refname:short) %(objectname)'`). Report paths are repo-relative
inside each cited worktree under
`/root/.herdr/worktrees/pi-herdr-orchestration/eahg-<NN>/`.

| Ticket | Branch | Tip commit (full SHA) | Subject | Report |
|---|---|---|---|---|
| EAHG-01 #301 | `research/eahg-01-ownership` | `cefa8f6aafd1af6563d075969f093d37c32a503c` | docs(research): EAHG-01 repository ownership matrix | `docs/agent-harness-governance/research/eahg-01-ownership.md` |
| EAHG-02 #302 | `research/eahg-02-contract` | `901fd85be28b19a85418b2c9408b3a46a4c7bfc0` | docs(research): EAHG-02 repository engineering contract evidence | `.../eahg-02-contract.md` |
| EAHG-03 #304 | `research/eahg-03-scaffold` | `355b2d4d59e6b17cdcbe98b0d662a63d91831ce7` | docs(research): EAHG-03 pi-product-engineering scaffold audit vs contract | `.../eahg-03-scaffold-audit.md` |
| EAHG-04 #305 | `research/eahg-04-bootstrap` | `e82ab7140130649160be666f41efe03dc876a4f7` | docs(research): EAHG-04 universal bootstrap procedure spec | `.../eahg-04-bootstrap.md` |
| EAHG-05 #303 | `research/eahg-05-inventory` | `199b8ec87187b1aa25db4571d3ea4eb4998e4520` | docs(research): EAHG-05 live host inventory | `.../eahg-05-inventory.md` |
| EAHG-06 #306 | `research/eahg-06-cascades` | `cee8f252ef0939472c4d2da3e8f6b711d04a75b1` | docs(research): EAHG-06 dependency and event cascade graph | `.../eahg-06-cascades.md` |
| EAHG-07 #307 | `research/eahg-07-skill-matrix` | `e806137065df97361052d38ad483712f79a513a3` | docs(research): EAHG-07 skill compatibility matrix and proposals | `.../eahg-07-skill-matrix.md` |
| EAHG-08 #308 | `research/eahg-08-campaign` | `63ea58dd4c1b159be921c4c34c413665329ef57f` | docs(research): EAHG-08 campaign register and child tickets | `.../eahg-08-register.md` |
| EAHG-09 #309 | `research/eahg-09-benchmark` | `26ac51980436eb9c71bc33f10c6f213ed18de7a9` | docs(research): EAHG-09 evidence report format and benchmark protocol | `.../eahg-09-benchmark.md` |
| EAHG-10 #310 | `research/eahg-10-cireview` | `e958e324328057d2d8c8350bbc23d5eb58b8db36` | docs(research): EAHG-10 CI/CD and AI review orchestration proposal | `.../eahg-10-cireview.md` |
| EAHG-11 #311 | `research/eahg-11-relay` | `eb335c5a462c594fe2753e88a150ad4424853e39` | docs(research): EAHG-11 relay virtual-model investigation and ADR proposal | `.../eahg-11-relay.md` |
| EAHG-12 #312 | `research/eahg-12-lifecycle` | `cddda013aa40f6ef522b348d81fa28b6c11f5835` | docs(research): EAHG-12 unified lifecycle architecture | `.../eahg-12-lifecycle.md` |
| EAHG-13 #313 | `research/eahg-13-registry` | `74bccf3b174fc242bb1a3c037a5318f3713fbb02` | docs(research): EAHG-13 evidence registry seed | `.../research/index.md` (+ `../installed-components.json`, `../extension-dependencies.json`, pointer stubs, `build-registry.mjs`, `check-references.mjs`) |
| EAHG-14 #314 | `research/eahg-14-handoff` | base `bd17d610a5d5c349451e792d73c5dacb03e5928a`; this commit = deliverable (SHA in worker return) | docs(research): EAHG-14 tracking handoff | this file |

Staleness note: EAHG-13 §3 recorded EAHG-12 as PENDING at its 08:46Z census
(`index.md:60`); superseded — EAHG-12 landed locally at `cddda01` before this
census (EAHG-13 R5 anticipated the moving snapshot, `index.md:40`).

## 12. H12 — Frontier recomputation + next unblocked ticket

Exact query method (this session, per open ticket):
`gh api repos/darkrei08/pi-herdr-orchestration/issues/<n>/dependencies/blocked_by`
(native blocked_by list) + `gh api .../issues/<n>` summary field
`issue_dependencies_summary.blocked_by` (= count of **open** blockers).
Unblocked = open-blocker count 0. Unclaimed = no assignees. Frontier per
#314's verification command = open + unblocked + unclaimed children.

| Ticket | Native blocked_by (state) | Open blockers | Assignee | Frontier verdict |
|---|---|---|---|---|
| #300 map | — (none returned) | 0 | — | Map, not a work ticket; excluded |
| #307 EAHG-07 | #303 closed, #306 closed | 0 | darkrei08 | Unblocked, **claimed** — report landed (`e806137`); remaining work = operator D01-D14 (§13), not a claimable unit |
| #308 EAHG-08 | #309 closed | 0 | darkrei08 | Unblocked, **claimed** — register landed (`63ea58d`); children #320-#325 are the open remainder |
| #310 EAHG-10 | #302 closed, #307 **open** | 1 | darkrei08 | Blocked by #307 (proposal exists @ `e958e32`; grilling decision pending) |
| #312 EAHG-12 | #301/#302/#306/#311 closed, #307/#310 **open** | 2 | darkrei08 | Blocked by #307, #310 (proposal exists @ `cddda01`) |
| #313 EAHG-13 | #301/#303/#306 closed, #307 **open** | 1 | darkrei08 | Blocked by #307 (seed exists @ `74bccf3`, `PROPOSAL-PENDING-OPERATOR`) |
| #314 EAHG-14 | #312/#313 **open** | 2 | darkrei08 | Blocked for **final** closure by #312, #313 — this file is the interim assembly |
| #320 `benjitaylor/skills` | — (none) | 0 | — | **Frontier: unblocked + unclaimed** |
| #321 `anthropics/skills` | — | 0 | — | Frontier |
| #322 `claude-cookbooks` | — | 0 | — | Frontier |
| #323 `fastsh` | — | 0 | — | Frontier |
| #324 `storybook` | — | 0 | — | Frontier |
| #325 `pi-freehand` | — | 0 | — | Frontier |

**Next unblocked ticket: [#320](https://github.com/darkrei08/pi-herdr-orchestration/issues/320)
— Evaluate `benjitaylor/skills` under the EAHG-09 protocol** (lowest-numbered
frontier child; #321-#325 are equally unblocked and parallelizable within host
resource policy).

Pre-execution gate (recorded in the child body itself and EAHG-08 §7 `:119`):
#320-#325 cite EAHG-09 §8 with provisional local-branch reference `26ac519`,
explicitly **not** a merged-SHA pin — child execution must not start before
re-pinning to the merged EAHG-09 commit on `dev`. At census that pin does not
exist (EAHG-09 report exists only on local branch `research/eahg-09-benchmark`;
see §11). Claim sequence:

1. Land/re-pin: merge (or otherwise publish) `research/eahg-09-benchmark`
   @ `26ac519` to `dev`, then edit #320's Evidence pin to the merged SHA.
2. Claim #320:
   `gh issue edit 320 --repo darkrei08/pi-herdr-orchestration --add-assignee @me`
3. Execute per #320 body (EAHG-09 S1-S14 report,
   `docs/agent-harness-governance/research/repositories/<slug>.md`, one local
   commit, no installs).

Parallel track that needs no claim (operator-held, blocks #310/#312/#313/#314
final): decide §13. Until #307's D-ids are decided, #310/#312/#313 stay
blocked regardless of proposal reports existing.

## 13. DECISION-PENDING-OPERATOR inventory (exact ids; no consent fabricated)

### EAHG-07 D01-D14 (`eahg-07-skill-matrix.md:133-148`)

| ID | Choice (exact short form; options in source) |
|---|---|
| D01 | Canonical copy for 6 diverged duplicate skills (`.agents` vs gentle-pi vs diff-and-merge) |
| D02 | Issue-lifecycle owner: `issue-ops` canonical / `triage` canonical / stage split |
| D03 | `grill-*` + `implement`/`implement-spec` stub pairs: consolidate vs documented aliases |
| D04 | `research` 832 B stub stays router vs folds pi-data-search route content |
| D05 | Ratify Matt planning skills master-only vs add named skills to role files |
| D06 | Read-before-decide set (4 skills): commission reads vs accept `BLOCKED_UNVERIFIED` |
| D07 | Discipline floor: EngEx floor + tigerstyle opt-in vs merge vs status quo |
| D08 | `graphify` skill: explicit-invocation vs role-scope vs disable-candidate |
| D09 | `gentle-ai` Pi-only symlink duplicate: remove symlink vs remove package exposure |
| D10 | `before_agent_start` writer pileup: stage-gate writers (EAHG-13 unit) vs accept cost |
| D11 | Single source for 5 contested `*-model` aliases (roles settings vs workflows settings vs documented path-dependence) |
| D12 | Role-allowlist inheritance: probe `--verbose` per role vs add `!*` now |
| D13 | pi-skill-fit: CLI-only `--role` (extension unregistered) vs upstream Pi API request vs both |
| D14 | Repository Governance skill: accept "unnecessary" ruling vs create per fallback outline |

### EAHG-10 D01-D07 (`eahg-10-cireview.md:157-165`)

D01 PR-Agent FAILURE/absent check effect on merge (required context /
advisory+human-approval / accept race) · D02 deterministic-gate enforcement
point (pre-push hook / CI job / both) · D03 PR-Agent hardening unit
authorization (all three / network-only / accept boundary) · D04 CodeRabbit
(reject / PE-only trial / defer) · D05 `pr-follow` loop shape
(PR-Agent-first / fingerprint-gated both / unchanged) · D06 promotion-stage
LLM review owner (reviewer role / none / promotion-PR PR-Agent) · D07
model-fit/PE adoption order (deterministic-first / reviewer-first / one unit).

### EAHG-12 N01-N04 + upstream incorporation (`eahg-12-lifecycle.md:155-161`)

N01 ratify `PROPOSAL-PENDING-OPERATOR`/`GAP` stage owners (stages 4,5,7,8,12) ·
N02 specialist-path ownership via `pi-product-engineering` (3 options) · N03
hotfix base exception (amend rule vs route through `dev`) · N04 authorize any
§7 implementation unit (none now vs named units). Row "—" incorporates by
reference: EAHG-07 D01-D14 (esp. D02/D05/D11/D13), EAHG-10 D01-D07 (esp.
D01/D05/D06), EAHG-11 PoC authorization (§10 budget decision).

### EAHG-11 PoC authorization (separate from D/N ids)

Authorize the bounded PoC with the §10 budget caps, or leave ADR-001
`proposed` with explicit phase transitions as the only sanctioned pattern
(`eahg-11-relay.md:203-206`). No other EAHG-11 decision is pending: the
rejection half (no new relay/router) is the ADR's decision text, status
`proposed` until accepted (`:127,138-140`).

## 14. Evidence register (per finding)

All findings: timestamp 2026-12-11T09:53Z unless a source line says otherwise.

| ID | Identity | Branch + commit | Source path+line | Exact command | Category | Confidence | Limitations | Downstream |
|---|---|---|---|---|---|---|---|---|
| H-1 | #314 + map #300 bodies | this repo, `research/eahg-14-handoff` @ `bd17d61` (base) | `gh issue view 314/300 --json number,title,state,labels,assignees,url,body` | `gh issue view 314 --json number,title,state,labels,assignees,url,body,createdAt,updatedAt` (exit 0); same for 300 | source | high | Body snapshots at census; map "Decisions so far" empty at read time | §1 map upkeep note |
| H-2 | EAHG ticket states/assignees (21 rows) | GitHub live | `gh issue list --state all` JSON | `gh issue list --repo darkrei08/pi-herdr-orchestration --state all --limit 100 --json number,title,state,assignees,labels,url` (exit 0), filtered `EAHG` in title | source | high | Limit 100; EAHG set is 21 rows, no truncation risk observed | §1, §12 |
| H-3 | Native blocked_by per open ticket | GitHub live | REST `issues/<n>/dependencies/blocked_by` + `issue_dependencies_summary` | `gh api repos/darkrei08/pi-herdr-orchestration/issues/314/dependencies/blocked_by` (exit 0; GraphQL `dependenciesSummary` field does not exist — tried, recorded) | source | high | `blocked_by` returns all blockers incl. closed; open-blocker count taken from summary field, cross-checked against returned states | §12 frontier |
| H-4 | Sub-issue wiring #300→#301-#314, #308→#320-#325 | GitHub live | REST sub_issues | `gh api repos/darkrei08/pi-herdr-orchestration/issues/300/sub_issues` (exit 0) | source | high | — | §1 |
| H-5 | Local branch tips + subjects `research/eahg-*` | 14 local branches | `git branch -v` / `git log` per branch | `git -C .../eahg-14 branch --format='%(refname:short) %(objectname)'` (exit 0) | source | high | Local refs only; remote tracking state not fetched (`git fetch` not run) | §11 |
| H-6 | Report paths per worktree | `eahg-01`..`eahg-13` worktrees | `find .../docs/agent-harness-governance/research/*.md` | `ls`/`find` over `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-*/docs/agent-harness-governance/research/` (exit 0) | source | high | EAHG-13 report is `research/index.md` (named index, not `eahg-13-*.md`) | §2-§11 pointers |
| H-7 | H2-H10 content pointers | sibling reports @ §11 tips | per-section lines cited inline (EAHG-12 `:56-177`, EAHG-03 `:130-175`, EAHG-04 `:151-160`, EAHG-07 `:104-148`, EAHG-08 `:22-145`, EAHG-09 `:189-344`, EAHG-10 `:155-199`, EAHG-11 `:123-206`, EAHG-06 `:349-358`, EAHG-02 `:134,346-354`, EAHG-01 `:104-180,233-243`, EAHG-13 `:36-72`) | python3 heading/section scans over sibling worktree files (exit 0) | doc | high for pointer existence; verdict substance inherits source confidence | Lines are at sibling branch tips in §11, not on `dev` — re-verify after any merge/rebase | §2-§10, §13 |
| H-8 | #320 pre-execution re-pin gate | issue #320 body + EAHG-08 §7 | `#320` Evidence pin line; `eahg-08-register.md:119` | `gh issue view 320 --json title,body,state,assignees,labels,url` (exit 0) | source | high | Gate state: EAHG-08 §7 + verified locally — `git cat-file -e bd17d61:docs/agent-harness-governance/research/eahg-09-benchmark.md` exit 128 (absent on local `origin/dev` ref; remote not re-fetched this session) | §12 claim sequence |

## 15. Limitations and BLOCKED_UNVERIFIED

- **Final vs interim:** #314 acceptance ("final handoff answering all 12
  items") is satisfied at interim scope only; #312/#313 OPEN block final
  closure (§12). Re-run this assembly (states, frontier, tips) at closure.
- **No fetch:** `origin/dev` freshness taken from local refs (base `bd17d61`
  at claim). Remote sibling branches, if any were pushed by others after
  census, are not reflected. `BLOCKED_UNVERIFIED` for remote-tip equality.
- **Online tools:** `exa`/`web_search`/`rich_fetch` not used (stated §header);
  no online claim is made. Sibling sessions recorded `exa` missing-key /
  `web_search` no-credentials failures (EAHG-09 §0, EAHG-10 §9) — not
  re-attempted here because nothing depends on online text.
- **Map body not edited:** #300 "Decisions so far" is still empty (§1 note);
  map upkeep edits are outside this worker's one-file scope.
- **Authorization:** same `BLOCKED_UNVERIFIED` pattern as EAHG-05 §9a /
  EAHG-06 §12 — assignment lives in the delegating brief, not in repo
  artifacts. No push/merge/tag/issue edit performed by EAHG-14.
- **GGA:** pre-commit gate runs on this commit; a FAIL blocks by design,
  never `--no-verify`.

## 16. Verification commands for this report

| Check | Command | Expected |
|---|---|---|
| Issue states | `gh issue list --repo darkrei08/pi-herdr-orchestration --state all --limit 100 --json number,title,state,assignees,labels,url` | 21 EAHG rows as §1 |
| Frontier | `gh api repos/darkrei08/pi-herdr-orchestration/issues/<n>/dependencies/blocked_by` per open n in §12 | Lists as tabled |
| Branch tips | `git branch -v` (in `eahg-14` worktree) filtered `research/eahg-` | §11 tips |
| Whitespace | `git diff --cached --check` at commit | exit 0 |
| Repo lint | `node scripts/lint.mjs` | clean (reported in worker return) |
