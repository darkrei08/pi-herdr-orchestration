# EAHG-12: unified lifecycle and integration architecture (proposal over cited evidence)

- Ticket: [EAHG-12 #312](https://github.com/darkrei08/pi-herdr-orchestration/issues/312)
  (`wayfinder:grilling`), parent map #300.
- This worktree: `$WT/pi-herdr-orchestration/eahg-12`, branch
  `research/eahg-12-lifecycle` @ `bd17d610a5d5c349451e792d73c5dacb03e5928a` (= `origin/dev`
  at claim). This report is the deliverable commit; its SHA is returned by the worker,
  not embedded here (EAHG-05 s9a convention, restated in every sibling report).
- Census: 2026-12-11T09:40Z (`date -u` at session start; reads in the same session).
- Inputs read, key sections: EAHG-01 ownership (`eahg-01` @ `cefa8f6`, s3 matrix, s6
  hypotheses, s8 downstream), EAHG-02 contract (`eahg-02` @ `901fd85`, s3-s6, s11),
  EAHG-06 cascades (`eahg-06` @ `cee8f25`, C1-C11, F1-F13, s9), EAHG-07 skill matrix
  (`eahg-07` @ `e806137`, s1-s5), EAHG-10 CI/review proposal (`eahg-10` @ `e958e32`,
  F01-F14, s3-s4, s8), EAHG-11 relay ADR (`eahg-11` @ `eb335c5`, s2-s6), EAHG-13 registry
  seed (`eahg-13` @ `74bccf3`, `research/index.md` + governance pointer stubs).
  Inherited-by-reference inputs: EAHG-03 scaffold audit (`eahg-03` @ `355b2d4`),
  EAHG-04 bootstrap spec (`eahg-04` @ `e82ab71`), EAHG-08 campaign register
  (`eahg-08` @ `63ea58d`), EAHG-09 benchmark protocol + pilots (`eahg-09` @ `26ac519`),
  EAHG-05 inventory (`eahg-05` @ `199b8ec`, cited only where 01/06/07 cite it).
- Status: **grilling proposal**. EAHG-01 rows marked RECORDED are evidence verdicts
  from that report. Everything drawn from EAHG-07 s2/s5, EAHG-10 s4/s8 or EAHG-11 s5
  is `DECISION-PENDING-OPERATOR`: no consent is fabricated here, and no implementation
  is authorized by this document. Enactment units are listed in s7, unexecuted.
- Non-goals honoured (from #312): Herdr does not become a product-development monolith;
  specialist paths integrate through `pi-product-engineering` as target owner; a stage
  is never assigned to a component the evidence shows cannot own it.

## 0. Tools used (exact statement)

- **Used**: `gh` for all GitHub state (`gh issue view 312 --json
  number,title,body,state,labels,url`, exit 0). Local `read`/`bash` (python3 heading
  and keyword scans over the sibling worktrees, `git log`/`status` per worktree).
  Engram `mem_context` before any save.
- **Not used**: `exa`, `web_search`, `rich_fetch`, the `pi-data-search` skill. Reason,
  stated once: #312's verification is "decision over cited evidence" and every row
  below derives from pinned local reports above; no online claim is needed or cited.
  (Sibling sessions on this host recorded `exa` missing-key and `web_search`
  no-credentials failures; not re-attempted here because nothing depends on them.)
- **Not run**: installs, config changes, workflow launches, pushes, merges, tags,
  live-config edits, `aimem sync` (`.ai/` files are not present in this worktree's
  governance tree at base `bd17d61`; see s9).

## 1. How to read this document

- **Owner** = the single component accountable for the stage's deliverable
  (extension / skill / workflow / CLI / service, per #312). An executor, consumer or
  transport named in the same row is explicitly **not** a co-owner.
- **Status** per row: `RECORDED` (an evidence report already verdicts this owner),
  `PROPOSAL-PENDING-OPERATOR` (a named upstream decision id must be ratified),
  `SPEC-PENDING-IMPLEMENTATION` (procedure specified, code not yet built),
  `GAP` (no current owner/content; the named owner is proposed, not incumbent).
- Per-repo stages (tests, CI, release, verification) have exactly one owner *role*:
  the target repository's own gate/workflow files, instantiated per repo. That is the
  EAHG-02 contract pattern (C-16/C-18/C-21), not a central Herdr service.

## 2. Trunk lifecycle: stage x owner matrix

Stages in #312 order. GGA (stage 15) fires at `git commit`, i.e. chronologically
before stages 11-14 execute inside a workflow child; the list order is the ticket's,
the runtime order is stated in s5/C-03.

| # | Stage | Single owner | Executor / consumer (not owner) | Basis (path:line at pinned commit) | Status / confidence |
|---|---|---|---|---|---|
| 1 | Discovery | `github-starred-portfolio` | `darkrei-atlas` (local layout reference only) | EAHG-01 `eahg-01-ownership.md:92` (canonical starred-candidate inventory, hourly refresh), `:100` (atlas = operator navigation) | RECORDED for external candidates, high. Local existing-repo discovery is a sub-case of stage 20/maintenance, not this inventory (see s3.9) |
| 2 | Init (repository bootstrap) | `pi-herdr-orchestration` (`init-repository.mjs` coordinator) | Owner tools called per step: `aimem`, `gga-pi/init-repo.sh`, `graphify hook install`, `first-session-bootstrap.mjs` (EAHG-04 S0-S10). Machine provisioning (`setup-ai`, `pi-dotenv`) is a precondition, never a repo-init step (EAHG-04 I8) | EAHG-01 `:98` (bootstrap split, unowned today); EAHG-04 `eahg-04-bootstrap.md:10-13` (evolve the coordinator, no third installer), `:75-91` (steps) | SPEC-PENDING-IMPLEMENTATION, high on the split. Implementation = EAHG-04 backlog B3; until then this stage is de facto GAP |
| 3 | Research | `pi-data-search` (skill + helper) | `data-research-stack` (provider/service infrastructure only); `research` skill stub stays a thin router | EAHG-01 `:90` (interface owner), `:91` (stack = infrastructure); EAHG-07 `eahg-07-skill-matrix.md:54` (832 B stub vs pi-data-search route) | RECORDED owner, high. Router-vs-fold is EAHG-07 D04, pending |
| 4 | Problem definition | `issue-ops` skill | `triage` / `issue-creation` are the rival claimants, not consumers | EAHG-07 `:46` (triage cluster: three skills claim issue categorisation/brief writing), `:136` (D02: A `issue-ops` canonical / B `triage` canonical / C split by stage) | PROPOSAL-PENDING-OPERATOR (D02). Exactly one owner is named here as required; ratifying D02 option A, B or a re-scoped C is the operator's choice. GAP until ratified |
| 5 | Domain modeling | `domain-modeling` skill (Matt Pocock suite) | `improve-codebase-architecture`, `codebase-design`, `prototype` (design cluster); drafted ADRs are recorded at stage 7 | EAHG-07 `:52` (design cluster, stage-candidate for the design stage) | PROPOSAL-PENDING-OPERATOR (stage placement; role-scope architect/product-designer). Confidence medium: EAHG-07 tags rest on role files + frontmatter, no invocation counts (`:38`) |
| 6 | Wayfinder (mapping) | `wayfinder` skill (Matt Pocock suite), master session only | `ask-matt` (router over the suite) | EAHG-07 `:44` (stage-candidate, absent from every role allowlist read), `:58` (master-only by construction today) | RECORDED as a master-only skill; stage ratification is EAHG-07 D05 option A. Confidence high for today's construction |
| 7 | ADR (decision record) | `pi-herdr-orchestration` governance docs (`docs/agent-harness-governance/`) | `domain-modeling` / architect role drafts; EAHG-13 pointer stubs index the record | EAHG-13 `architecture.md:5-7` (canonical architecture text is #312's to fill); EAHG-11 `eahg-11-relay.md:125-128` (ADR-001 recorded in this repo's research tree) | GAP-PROPOSAL for the *drafting* method (no ADR skill owner exists in the EAHG-01 matrix); the record home above is the proven pattern. Ratification = s6/N01 |
| 8 | Tickets | `to-tickets` skill | Tracker publication consumes `issue-ops` method once stage 4 is ratified | EAHG-07 `:45` (`wayfinder -> to-spec -> to-tickets` complementary chain, master stage) | PROPOSAL-PENDING-OPERATOR (stage placement, with D05). Confidence medium, same basis as stage 5 |
| 9 | Skill selection | `pi-skill-fit` (CLI, explicit `--role`) | Enforcement today is split: Pi core discovery, gentle-pi `skill-registry` extension, `pi-ext-roles` role filters (workflow children only); skill *placement/linking* is `pi-dotenv`'s linker, not selection | EAHG-01 `:85` (selection/ranking owner), `:86` (compatibility matrix unowned); EAHG-06 `eahg-06-cascades.md:155-156` (C9, three selectors); EAHG-07 `:27` (F05: pi-skill-fit extension inactive), `:106-113` (s3: hook role visibility REFUTED on Pi 1.8.0) | RECORDED owner (EAHG-01) with GAP runtime enforcement: the extension cannot apply role allowlists (EAHG-07 s3). CLI-only enactment is D13, pending. The compatibility matrix's canonical text is EAHG-07's report until D01-D14 are decided (EAHG-13 `skill-compatibility.md:3-4`) |
| 10 | Model selection | `pi-model-fit` (evidence, gates, recommendation) | `pi-ext-roles` (alias resolution at launch), HA preflight/`pi-ha-role-groups.json` (availability failover), `pi-extensible-workflows` (per-agent model at launch). Gateway/account access is the CLIProxyAPI stack, infrastructure only | EAHG-01 `:88` (evidence owner), `:89` (access infrastructure); EAHG-11 `:81` (selection policy owner; "never a runtime router"), `:84-85` (roles / HA split) | RECORDED, high. The contested 5 `*-model` alias keys are a resolution defect under this owner, not a second selection owner: EAHG-06 F1 (`:191`), single-source choice = EAHG-07 D11 (`:145`) |
| 11 | Isolated execution | `pi-extensible-workflows` | `pi-ext-roles` prepares the role (identity, allowlists, aliases) and fails closed without `projectTrusted`; `@piewf/herdr` is an optional pane/transport; `pi-herdr-orchestration` worktree-factory provisions the worktree *before* execution and owns the mailbox/lifecycle policy around it | EAHG-01 `:80` (workflow engine: graph, retries, native invocation, worktree per workflow), `:81` (herdr = orchestration/supervision/mailbox); EAHG-06 `:147` (C7 executor chain) | RECORDED, high. Split resolved in s5/C-06: provisioning (herdr) != execution (workflows) |
| 12 | Implementation | `implement-spec` skill (Matt Pocock suite) | Developer role (workflow child from stage 11); `tdd` skill as the test-first companion | EAHG-07 `:48` (duplicate pair `implement`/`implement-spec`; proposal: keep `implement-spec`), `:55` (`tdd`/`diagnosing-bugs` complementary pair) | PROPOSAL-PENDING-OPERATOR (D03 on the stub pair). Limitation: whether `developer` inherits the root allowlist is BLOCKED_UNVERIFIED (EAHG-07 F04 `:26`) |
| 13 | Tests | Target repository's gate commands (`pr-contract` pattern: unit + integration + lint + environment check, identical locally and in CI) | `container-test-matrix` skill when scripts/installers/packaging change; `diagnosing-bugs` on failure | EAHG-02 `eahg-02-contract.md:172` (C-18), `:175` (C-21 identical local/CI gate); EAHG-10 `eahg-10-cireview.md:75-77` (deterministic owner, stages 1-3); EAHG-07 `:87` (container-test-matrix stage-candidate) | RECORDED pattern (herdr). GAP in `pi-model-fit` (no CI gate, EAHG-02 D-4 `:89-93`; EAHG-10 F11) and `pi-product-engineering` (no test suite, EAHG-03 C-18/C-19/C-20; EAHG-10 F12) |
| 14 | Independent review | `pi-ext-roles` `reviewer` role, purpose-limited: release-delta review and sensitive-path diffs only | `code-review` skill (carried by the role); `security` role on named sensitive paths is a different question, not a re-run of the general scan | EAHG-10 `:70` (one purpose, one owner), `:79` (stage 5 purpose (c) release-delta); EAHG-07 `:56` (`code-review` duplicate-vs-GGA tag); EAHG-10 F06 `:28` (today `pr-follow` pre-reviews with a reviewer agent before the bot poll) | PROPOSAL-PENDING-OPERATOR (EAHG-10 D05/D06). Today's general-purpose pre-review cycle is the duplication #310 names; removing it is proposed, not enacted |
| 15 | GGA (pre-commit review) | `gentleman-guardian-angel` (GGA CLI) | `pi-dotenv` `agents/gga-pi` `kilo` shim (model-alias bridge to `pi --print`); project `.gga` (rules/patterns, machine-local provider) | EAHG-01 `:96` (commit-time gate owner); EAHG-06 `:163-165` (C11 hook chain); EAHG-10 F01-F03 `:23-25` (common-dir hook, `kilo:reviewer-model` route) | RECORDED, high. Cache/fingerprint reuse across stages is EAHG-10 s5, proposal pending implementation (s7/B2) |
| 16 | PR review | PR-Agent (per-repo `pr-agent-review.yml`, self-hosted runner) — sole CI LLM reviewer, purpose (b) PR-diff external review | `pr-follow` workflow *consumes* PR-Agent findings (proposed); human reviewer owns merge | EAHG-10 `:77` (stage 3), `:83` (what this removes/keeps), F07 `:29` (deployed shape), F08/F09 `:30-31` (check exists, not required, races merges) | PROPOSAL-PENDING-OPERATOR (EAHG-10 D01: required context vs advisory+human approval; D04: CodeRabbit reject/trial). GAP in `pi-model-fit`/`pi-product-engineering` (no PR-Agent workflow, EAHG-10 F11/F12) |
| 17 | CI | Target repository's GitHub Actions `Validate` workflow (3-OS required matrix where the repo ships scripts/CLI/installers) | `container-test-matrix` jobs stay separate and non-required (EAHG-02 C-22) | EAHG-10 F10 `:32` (herdr triggers + matrix); EAHG-02 `:172` (C-18), `:179` (C-22) | RECORDED (herdr). GAP elsewhere: model-fit none (F11), PE `Check` = whitespace + pack dry-run, no tests (F12; EAHG-03 C-18 `:48`) |
| 18 | Release | Target repository's tag-triggered `publish.yml` (maintainer-owned) | GitHub Release created *after* the npm artifact verifies (EAHG-02 C-32 ordering) | EAHG-02 `:154-155` (C-09/C-10 tag-only), `:201` (C-32), `:164` (C-16 maintainer ownership); EAHG-10 F14 `:36` | RECORDED pattern with live DEFECTS: herdr release-before-publish (EAHG-02 D-1 `:69-74`) copied into PE (EAHG-03 C-32 `:62`); dispatch-trigger defect in both (EAHG-02 inconsistency 1 `:128`; EAHG-03 C-09/C-10 `:39-40`). Fix units: s7 |
| 19 | Verification (post-release) | Target repository's publish-workflow artifact-verification step (proposed) | Registry metadata (`gitHead` == tag commit, version, attestation) reported `VERIFIED`/`UNVERIFIED` distinct from pass/fail | EAHG-02 `:217-218` (C-39/C-40); EAHG-10 `:81` (stage 7 proposal) | GAP-PROPOSAL: no sampled repo implements C-39 today (EAHG-03 C-39 `:69`; EAHG-10 F14). Herdr's tarball-curl loop is the known false-negative (EAHG-02 D-2 `:76-81`) this step replaces |
| 20 | Memory sync | `ai-memory-kit` (`aimem`: `.ai/` + `.engram/` contract, `aimem sync/bootstrap`) | `engram` server is the persistence backend only; gentle-engram is the Pi surface | EAHG-01 `:95` (repository-memory contract owner), `:94` (backend split); EAHG-04 `:79` (S2), `:86` (S9 rehydration) | RECORDED, high. Duplicate-write risk from dual Engram surfaces (native `mem_*` + MCP) is EAHG-06 F3 (`:197-198`), flagged in s5/C-10; it does not create a second contract owner |

## 3. Optional specialist paths (the nine)

Specialist product workflows integrate through `pi-product-engineering` (#312
Evidence). Its state today bounds every verdict below: target owner per EAHG-01 `:87`,
but scaffold-only at `85a20b4b` with **no workflow skill**, the live capability still
sitting in `multi-repo-product-workflow` (EAHG-01 `:190`); the EAHG-03 audit at
`f15c815` scores it 9 PASS / 25 GAP / 10 DEFECT against C-01..C-44 (`:83`) and finds
no Pi manifest and no registered skill (`:78-79`). So "proposed owner =
`pi-product-engineering`" below means: accountable once its workflow content lands
(or consumers are explicitly pointed at the incumbent skill, EAHG-01 s8); it is not a
claim that the content exists.

| # | Path | Status | Single owner (proposed where GAP) | Tools / evidence today | Gap and what closes it |
|---|---|---|---|---|---|
| 3.1 | Web | GAP (tools mapped, workflow absent) | `pi-product-engineering` | Authenticated browsing: BrowserOS neo MCP, loopback `:9010` (EAHG-01 `:153,157`; EAHG-09 incumbent table `:162`). Anonymous public fetch: firecrawl-local `:3010` (EAHG-09 `:163`). Local Chrome debugging: `chrome-cdp` skill, explicit-approval only (EAHG-05 inventory row 0, cited via EAHG-06 `:51`). Discovery/evidence: `pi-data-search` (stage 3) | No web product-validation stage or owner content in PE. Closes when PE (or the pointed-to incumbent skill) owns a web stage naming which of the three surfaces applies per page class (login vs public vs local-debug) |
| 3.2 | UI/UX + Storybook | GAP | `pi-product-engineering` | Design skills exist and are role-scoped today (`design` + `gentle-ui-design`, duplicate cluster vs `impeccable`/`design-taste-frontend`/`phantom-ui`; EAHG-07 `:70`). Storybook candidate `storybookjs/storybook` has **no** prior verdict: new child ticket #324, pending child report (EAHG-08 `:69`) | Storybook itself is BLOCKED_UNVERIFIED as a stage tool: no install, benchmark or owner evidence in any input (EAHG-09 protocol would govern its evaluation, s4). Design-skill consolidation is part of EAHG-07 D01/D05 |
| 3.3 | Mobile | GAP | `pi-product-engineering` | Candidate `@mobilenext/mobile-mcp` (EAHG-09 Pilot A): no incumbent, but also no mobile stage and no namable owner today (`eahg-09-benchmark.md:205-206` S11/S12); recommendation `WATCH` (s4) | Needs a concrete mobile target + device lease/approval policy approved before any owner can be named (EAHG-09 S14 trigger). Runtime evidence: none (not installed, `BLOCKED_UNVERIFIED` S10/S13) |
| 3.4 | Physical devices | GAP | `pi-product-engineering` | Only upstream-claim surface: mobile-mcp "across simulators, emulators, real devices, and Mobile Next cloud devices" (EAHG-09 `:195` S1, `[upstream-claim]`). `doronz88/pymobiledevice3`: DEFER #157, only behind an approved mobile adapter and licence boundary (EAHG-08 `:38`) | BLOCKED_UNVERIFIED: no device inventory, lease mechanism or lab target appears in any input. State-changing device actions require an approval/lease boundary first (EAHG-09 `:201` S7). Do not route physical-device work through the mobile MCP by default |
| 3.5 | App Store compliance | GAP | `pi-product-engineering` | Candidate `mjmirza/app-store-compliance`: DEFER #156, "future mobile release gate after licence/target approval" (EAHG-08 `:37`). No compliance checklist, tool or store account evidence in any input | BLOCKED_UNVERIFIED for content: which store(s), rules and evidence artifacts apply is undecided anywhere in the inputs. Precondition is the same mobile target/licence approval as 3.3; then a dedicated research ticket, not an assumption |
| 3.6 | Infra / SRE | GAP (alias present, workflow absent) | `pi-product-engineering` | An `sre-model` alias key exists among pi-ext-roles' 16 extra keys (EAHG-05 `:370`, via EAHG-06 s5 context) — alias existence only, role capabilities not read this session. `Tracer-Cloud/opensre`: WATCH #177, "reliability questions/evidence patterns, not the runtime agent" (EAHG-08 `:64`). Live infra-shaped pieces owned elsewhere: CLIProxyAPI stack = model access (EAHG-01 `:89`), self-hosted PR-Agent runner (EAHG-10 F07). Infra playbook repos were left unclassified on purpose (EAHG-01 `:228-231`) | No SRE workflow/skill content in evidence. Closes only with a named target system (which hosts/services, which environments) plus a PE workflow; host provisioning stays `setup-ai`/`pi-dotenv` (stage 2 precondition), never this path |
| 3.7 | Performance | GAP (method mapped, owner absent) | `pi-product-engineering` | Method exists: EAHG-09 s4 deterministic microbenchmarks-first protocol with incumbent baselines and mandatory reproducibility fields (`eahg-09-benchmark.md:132-172`). A profiling MCP (`fast-anything`, 8 tools) is loaded on this host (EAHG-06 `:85`) with no stage owner in the EAHG-01 matrix | No performance stage owner or budget/threshold policy in any input. Closes when PE owns a perf stage that invokes the EAHG-09 protocol (candidate and incumbent paired, failure behaviour recorded per s4.6) instead of ad-hoc timing claims |
| 3.8 | Research-only | **MAPPED** | `pi-data-search` | Stage 3 owner (RECORDED). Exit deliverable is a report, not code: EAHG-09 14-section template + s8 child-ticket template (`:285`), routed by the EAHG-08 register into per-candidate child tickets; reports land in the EAHG-13 registry `repositories/` tree (EAHG-09 `:277`) | None for ownership. Paths 3.1-3.7 research questions enter here first; graduating from research-only to a product path requires the s4 classification + benchmark evidence, not a verbal promotion |
| 3.9 | Existing-repo maintenance | **MAPPED** (owner); gates incomplete in 2 of 3 sampled repos | `pi-herdr-orchestration` | Orchestration/supervision/lifecycle owner (EAHG-01 `:81`). Entry point for an established repo skips stages 1-8 (no new-product discovery/domain/wayfinder) and starts at problem/tickets, then isolated execution in a worktree from `origin/dev` (EAHG-02 C-06 `:148`; EAHG-04 baseline rule `:93` allows check/apply from task worktrees). Bootstrap check mode is EAHG-04 S0-S9 (SPEC-PENDING) | Owner is settled; enforcement is not uniform: `pi-model-fit` has no CI/protection/`.gga` at census (EAHG-10 F11), PE `Check` runs no tests (F12). Those are stage 13/17/18 gaps in those repos (s7 units), not a missing maintenance owner |

## 4. Inherited adopt / reject / consolidate decisions (by reference)

Restated by reference only; the cited report owns the text and this document does not
re-derive it. Ticket #312 acceptance names EAHG-08/09/11; the brief adds EAHG-03/04.

| Source | Decision inherited | Status in source | Effect on this lifecycle |
|---|---|---|---|
| EAHG-09 Pilot A, `mobile-next/mobile-mcp` (`eahg-09-benchmark.md:195-208`) | **`WATCH`** — no incumbent, genuinely useful capability, but zero local runtime evidence and no namable owner until a mobile stage + device lease policy exist | Recorded verdict (`:208` S14); re-evaluation trigger stated | Path 3.3/3.4 above. Not ADOPT (no benchmark), not REJECT (licence clear, maintenance active) |
| EAHG-09 Pilot B, `code-maxxer-2` (`:236-249`) | **`REJECT`** — confirms #160 SKIP and #253 REJECT at unchanged pin `38b00d2`: no licence grant (`licenseInfo: null`), macOS-only, every role already owned by incumbents; idea-level residue (`PORT_PATTERN`) only via a separate ticket | Recorded verdict (`:249` S14) | No stage in s2/s3 may be assigned to it; it is the worked example of the one-owner rule rejecting a second orchestration/memory/MCP stack |
| EAHG-09 protocol + template (`:42-187` s2-s4, `:251-320` s8) | 14-section evidence template (S1-S14), classification enum (ADOPT/INTEGRATE/EXTEND_EXISTING/PORT_PATTERN/OPTIONAL_SKILL/REFERENCE_ONLY/REPLACE_EXISTING/WATCH/REJECT/BLOCKED_UNVERIFIED), deterministic-benchmark protocol with incumbent baselines | Delivered methodology report; candidate child tickets instantiate s8 | Governs path 3.8 exits and any future graduation of paths 3.1-3.7 (Storybook #324 etc.) |
| EAHG-11 ADR-001 (`eahg-11-relay.md:123-165`) | **REJECT** any new relay/router package, classifier-based switching, or model selection outside `pi-model-fit` gates + HA availability. **PROPOSE** one deterministic, phased virtual model inside `pi-extensible-workflows` (named pi-model-fit-approved routes, observable one-way transition, allowlisted cross-provider pairs), subject to the bounded PoC in s6 (`:167-206`, kill criteria K1-K5) | `proposed`, not accepted (`:127`); mechanism claims C1-C10 supported in source, classifier reliability (C11) and quota enforcement (C12) refuted/unverified | Stage 10/11 boundary: routes stay pi-model-fit policy; phases stay explicit workflow transitions by default. This ADR must not be cited as adopted |
| EAHG-03 audit (`eahg-03-scaffold-audit.md:23,83`) | PE at `f15c815`: **9 PASS / 25 GAP / 10 DEFECT** vs C-01..C-44. It copied herdr's two known defects (dispatch trigger C-09/C-10, release-before-publish C-32); fix specification F-1..F-4 prepared per gap (`:130-175`), one reviewable unit each | Audit recorded; fixes **specified, not applied** (audit mode, nothing edited in PE) | Stages 13/17/18/19 gaps for PE in s2/s3 are exactly these rows; s7 carries F-1..F-4 as backlog, not as done work |
| EAHG-04 spec (`eahg-04-bootstrap.md:8-22,61-113,151-160`) | Evolve `init-repository.mjs` into the single bootstrap coordinator (check/dry-run/apply, journal, approval gates A1-A3, invariants I1-I8); each step keeps its owner tool; no third installer, no second installer, machine scope fenced out (I8). Backlog B1-B6 (`ai-memory-kit` fixes, coordinator core, T1-T9 fixtures) | **Spec**; implementation is a separate authorized ticket (`:21-22`) | Stage 2 owner above. Until B3 lands, stage 2 remains de facto unowned (EAHG-01 `:98`) |
| EAHG-08 campaign (`eahg-08-register.md:16,20,76-80`) | 37-entry register fully covered: 30 candidates ride prior dedicated tickets (#155-#184 series + follow-ups), 6 uncovered repos got child tickets #320-#325 using the EAHG-09 s8 body; no candidate installed or executed | Recorded coverage report; child reports pending | Discovery (stage 1) output feeds research-only (3.8) through these child tickets; rows cited in s3 (#156/#157/#177/#324) inherit these dispositions |
| EAHG-02 contract (`eahg-02-contract.md:134-228`) | C-01..C-44 canonical repository contract (branch lifecycle, worktrees, phase separation, gates, packaging, cross-platform CI, OIDC/provenance, idempotent release, least privilege), each clause naming the sibling that wins | `PROVISIONAL pending EAHG-01` at writing (`:134`); EAHG-13 keeps it a pointer stub, `PROPOSAL-PENDING-OPERATOR` (`repository-engineering-contract.md:3-4`) | The per-repo owners in stages 13/17/18/19 implement these clauses; promotion of the contract text into `pi-herdr-orchestration` proper is still an operator decision |

## 5. Conflicts between sources: resolution or explicit flag

`RESOLVED-BY-EVIDENCE` = a pinned source settles it. `RESOLVED-IN-PROPOSAL` = this
architecture decides it, pending the named operator ratification. `FLAGGED` = the
inputs do not settle it; the settling action is named.

| ID | Conflict | Sources | Resolution here | Status |
|---|---|---|---|---|
| C-01 | Five `*-model` aliases defined twice with different values; role path and non-role path resolve differently, starter layer dead | EAHG-06 s5/F1 (`:167-185,191`); EAHG-07 F03 (`:25`) | One definition source must win (proposed: `pi-ext-roles` settings, per EAHG-07 D11 option A). Until then stage 10 policy owner is unaffected but every role launch is path-dependent | FLAGGED -> D11 + one probe workflow run (EAHG-06 s9) |
| C-02 | Three live skill selectors over one catalog, plus pi-skill-fit would be a fourth; skill-registry can re-advertise what a role filter excluded (today theoretical: role extension allowlist excludes gentle-pi) | EAHG-06 C9 (`:155-157`); EAHG-07 F01/F05 (`:23,27`), s2.5 (`:99`) | Stage 9 owner is `pi-skill-fit` CLI-only; **do not enable its extension, do not add a selector** (EAHG-07 `:99,113`). Executor-side filtering stays `pi-ext-roles` | RESOLVED-IN-PROPOSAL -> D13 ratification; theoretical-overlap claim re-checks if gentle-pi files ever enter a role allowlist |
| C-03 | Duplicate LLM review: GGA, `reviewer` role and PR-Agent can all review the same diff; GGA and the reviewer role even share the `reviewer-model` route | EAHG-10 F04/F06 (`:26,28`), s2 step 6 (`:47`); EAHG-07 `:56` | Purpose split (EAHG-10 s4): GGA = staged-diff (a), PR-Agent = PR-diff (b), reviewer role = release-delta/sensitive-path (c). One payment per fingerprint; stage 2 reuses stage 1's verdict (EAHG-10 s5) | RESOLVED-IN-PROPOSAL -> D01/D05/D06; `pr-follow` pre-review cycle removal is backlog B4, not done |
| C-04 | PR-Agent check FAILURE yet merged (twice before the check completed) vs EAHG-02 C-14 "automated reviewer never contributes the approval that publishes" | EAHG-10 F08/F09 (`:30-31`), s6.1 (`:130`); EAHG-02 `:162` (C-14) | Compatible only under the narrow reading EAHG-10 s6.2 states (`:136`): a required PR-Agent context may *block* on FAILURE but must never *approve* (auto-approval stays `false`). Silent fail-open is excluded from the proposal | RESOLVED-IN-PROPOSAL -> D01 choice (required context vs advisory+human approval). The F09 race itself is live until B1 lands |
| C-05 | Release ordering: herdr (and PE by copy) create the GitHub Release before npm publish; model-fit publishes first | EAHG-02 D-1 (`:69-74`), C-32 (`:201`); EAHG-03 C-32 (`:62`); EAHG-10 F14 (`:36`) | Model-fit ordering wins (verify -> publish -> verify artifact -> release). Herdr/PE workflows are DEFECT by reference to their own audits | RESOLVED-BY-EVIDENCE (owner of the fix per repo, s7); the defect state is current until those units land |
| C-06 | "Isolated execution" could be read as herdr worktree provisioning *or* PiWorkflow agent execution; Herdr also has a state bus (`herdr:blocked/working`) that looks like lifecycle ownership | EAHG-01 `:80-81`; EAHG-06 C7/C8 (`:147,151-153`); EAHG-11 `:87,106-109` (delegation already moves work explicitly) | Provisioning + mailbox/lifecycle *policy* = herdr; graph execution, retries, pane-or-inline child launch = `pi-extensible-workflows`; pane state bus is presentation only (EAHG-06 C8: "pane title/state only") | RESOLVED-BY-EVIDENCE |
| C-07 | Bootstrap: EAHG-01 says "split, unowned"; EAHG-04 names herdr's `init-repository.mjs` coordinator; machine installers (`setup-ai`, `pi-dotenv`, `bootstrap-dependencies`) look like rival repo-init owners | EAHG-01 `:98,201-206`; EAHG-04 `:10-19`, I5/I8 (`:110,113`), inventory rows 7-8 (`:38-39`) | Coordinator = herdr (proposal); steps keep owner tools; machine provisioning is fenced out of the repo procedure by scope, not by preference | RESOLVED-IN-PROPOSAL (spec) -> EAHG-04 B3 implementation ticket. Three Engram identity resolvers disagreeing in worktrees (EAHG-04 gap 1, `:50`) is the load-bearing sub-defect the spec designs around (S3) |
| C-08 | Model routing has three mechanisms (preflight throw/write, HA failover, workflows executor recovery) sharing one config file with two writers and no proven shared lock | EAHG-06 C6/F4 (`:139-145,200-201`) | Policy stays `pi-model-fit` (stage 10); availability is HA/preflight; per-request dispatch is Pi core / workflows. The two-writer race itself is **not** settled by any input | FLAGGED -> read `model-preflight.mjs:260-340` + HA lock name (EAHG-06 s9), then decide single-writer |
| C-09 | `before_agent_start` pileup: >=9 writers, mixed composition APIs, handler order undeclared; skill-registry scans disk every turn | EAHG-06 C2/F6 (`:122-125,206-207`), s9 (`:322`); EAHG-07 F02/D10 (`:24,144`) | No new writer may be added to this stack by any stage in s2; gating writers by trigger is an EAHG-13 implementation unit if the operator chooses D10 option A | FLAGGED (order BLOCKED_UNVERIFIED in EAHG-06 s9). Any runtime-trace claim in future tickets must close order first (EAHG-06 downstream mapping `:367`) |
| C-10 | Memory has one contract owner (`ai-memory-kit`) but two live Engram tool surfaces can double-write the same observation; passive capture duplicates every tool result >50 chars | EAHG-01 `:94-95`; EAHG-06 F3/C5 (`:197-198,135-137`); EAHG-04 gap 1 (`:50`) | Contract owner unchanged (stage 20). Server-side dedupe is `unverified` in EAHG-06 s9 — do not assert dedupe exists | FLAGGED -> controlled double-save probe or server-source read (write action, separate authorization) |
| C-11 | Registry numbers disagree with themselves: EAHG-06 claims 63 edges, its TSV fence holds 61; `pi-model-fit` version 0.4.17 (EAHG-05) vs 0.6.0 (EAHG-06) within a day | EAHG-13 `research/index.md:37-38` (R2/R3); EAHG-06 `:252,357` | Files are snapshots with no freshness (EAHG-13 s4 `:67`); the 61 counted edges and the drift both stand as recorded discrepancies, no edge invented, no version guessed | RESOLVED-BY-EVIDENCE as *recorded discrepancy*; which 2 edges were intended is BLOCKED_UNVERIFIED (EAHG-13 R2) |
| C-12 | `.gga` has four provider shapes (aimem template `codex`, init-repository `kilo:reviewer-model`, this repo's no-PROVIDER file, gga-pi symlink profile); PE's committed `.gga` symlinks dangle in a fresh clone | EAHG-04 gap 4 (`:53`); EAHG-03 C-15 (`:45`); EAHG-10 F02/F12 (`:24,34`) | Exactly one writer per repo shape (EAHG-04 S5 `:82`); existing `.gga` in any form (even broken symlink) = operator-managed, refuse-don't-overwrite. Machine-local provider stays out of committed files | RESOLVED-IN-PROPOSAL (spec S5) -> EAHG-04 B3; PE fix is EAHG-03 F-4 / EAHG-10 B6 |
| C-13 | Hotfix base: `docs/releasing.md` starts hotfixes from `origin/main`; the task-start rule says every task starts from `origin/dev` | EAHG-02 D-9 (`:117-122`), C-06 (`:148`) | Neither document amends the other; EAHG-02 records it unresolved. This architecture does not pick a winner | FLAGGED -> operator decision (s6/N03): amend the task-start rule with a named hotfix exception, or route hotfixes through `dev` with an expedited release merge |
| C-14 | Relay necessity: Pi 1.8.0 demonstrably supports conversation-preserving virtual models (C1-C10) and PiWorkflow already consumes them for alias listing — yet EAHG-11 rejects building a router | EAHG-11 `:53-72` (claims), `:69` (C15), `:118-121` (net), ADR `:138-154` | No contradiction: mechanism support != component justification. Every sub-capability already has an owner (EAHG-11 s3); only a deterministic in-session phase handoff is even proposable, PoC-gated | RESOLVED-BY-EVIDENCE for the rejection; the proposal half stays `proposed` until the s6 PoC is separately authorized |
| C-15 | Skill duplicates with diverged bodies (6 names, different sizes per root) and 12 dangling SDD symlinks: which copy loads is unknown | EAHG-07 F08/F12 (`:30,34`); EAHG-01 `:84` (linker owns placement) | Placement owner (`pi-dotenv` linker) is settled; content winner per name is not. No lifecycle stage may assume either copy's text until D01 is decided | FLAGGED -> D01 (canonical wins / gentle-pi wins / diff-and-merge first) |

## 6. DECISION-PENDING-OPERATOR for #312 (no consent fabricated)

Upstream option sets are incorporated by reference; only the new choices are spelled
out. Ratifying a row here changes no file by itself — each enactment is a s7 unit in
its owner repo.

| ID | Choice needed (exact) | Options / source |
|---|---|---|
| N01 | Ratify the s2 owners marked PROPOSAL-PENDING-OPERATOR / GAP (stages 4, 5, 7-drafting, 8, 12) | A: ratify as tabled · B: substitute named alternatives per stage (record them in s2) · C: leave stage/slot unassigned (stage stays GAP, explicitly) |
| N02 | Specialist-path ownership (s3.1-3.7): confirm `pi-product-engineering` as proposed owner and its interim state | A: PE owns once workflow content lands; meanwhile consumers point at `multi-repo-product-workflow` (EAHG-01 `:87,190`) · B: PE owns now and the workflow-content tickets (s7) are commissioned first · C: split paths across other named repos (list them) |
| N03 | Hotfix base exception (C-13) | A: amend task-start rule with a named `origin/main` hotfix exception + mandatory back-merge · B: hotfixes go through `dev` like every task; `docs/releasing.md` hotfix paragraph is corrected |
| N04 | Authorize any s7 implementation unit | A: none now (this ticket is decision-only, per #312 Allowed scope) · B: name the units (IDs from s7) to commission as separate tickets |
| — | Upstream choices this matrix depends on (exact texts in source) | EAHG-07 D01-D14 (`eahg-07-skill-matrix.md:133-148`), esp. D02 (stage 4), D05 (stages 6/8), D11 (C-01), D13 (stage 9); EAHG-10 D01-D07 (`eahg-10-cireview.md:157-165`), esp. D01 (stage 16 gate), D05/D06 (stage 14); EAHG-11 PoC authorization (`eahg-11-relay.md:167-206`) |

### Successor note (N02 ratified, appended 2026-12-15)

N02 = A was ratified by master on #400 (CAME-07, 2026-12-15): Pi Product Engineering owns specialist paths only once its workflow content lands; interim capability stays with `multi-repo-product-workflow` / incumbent skills. PE stages attach after Chart as conditional phase skills inside the chosen dev-flow route, never a competing route or spec owner. The §6 N02 row above is historical text and is not rewritten.

## 7. Downstream implementation backlog (unexecuted; separate authorized units)

| ID | Unit | Depends on | Owner repo |
|---|---|---|---|
| U1 | Bootstrap coordinator core: `init-repository.mjs` `--check` exempt from baseline block, common-dir Engram identity, temp+rename writes, journal+lock, `lstat` handling; T1-T9 fixtures (EAHG-04 B3/B6) | EAHG-04 spec; N04 | `pi-herdr-orchestration` |
| U2 | `aimem` upstream fixes: read-only `--check`, safe `--help`, hooks marker-append (EAHG-04 B1/B2) | EAHG-04 spec | `ai-memory-kit` |
| U3 | PE scaffold fixes F-1..F-4: publish ordering/dispatch removal, branch+protection+`pr-contract.json`, 3-OS `Check` + packaging gate, real `.gga` + manifest honesty (EAHG-03 s6; EAHG-10 B6) | N02 | `pi-product-engineering` |
| U4 | Release ordering + artifact verification in herdr publish workflow (EAHG-02 C-32/C-39; EAHG-10 B8) | N04 | `pi-herdr-orchestration` (+ per-repo copies) |
| U5 | Close the PR-Agent merge race per EAHG-10 D01; `pr-follow` consumes PR-Agent findings (EAHG-10 B1/B4) | D01, D05 | `pi-herdr-orchestration` |
| U6 | Deterministic gate wired into pre-commit before GGA + fingerprint caching (EAHG-10 B2, s5 design); model-fit validation workflow + protection + committed `.gga` (B5) | D02, D07 | procedure (herdr) + `pi-model-fit` |
| U7 | PR-Agent hardening: remove `--network host`, container flags, spend circuit-breaker (EAHG-10 B3) | D03 | `pi-herdr-orchestration` |
| U8 | Alias single-source consolidation + live probe run (C-01); role-inheritance `--verbose` probes (EAHG-07 D12) | D11, D12 | `pi-ext-roles` / `pi-extensible-workflows` |
| U9 | EAHG-11 bounded PoC (acceptance A1-A7, kill criteria K1-K5) — only if separately authorized with budget | EAHG-11 s6; N04 | `pi-extensible-workflows` (scratch worktree) |
| U10 | Specialist-path content tickets per s3 path that leaves GAP (each starts as research-only 3.8, graduates via EAHG-09 protocol); Storybook already filed as #324 | N02 | `pi-product-engineering` (target) |
| U11 | Registry pointers updated to cite this report (EAHG-13 `architecture.md` stub replacement) after this commit lands | this report | `pi-herdr-orchestration` |

## 8. Evidence register (per finding)

Contract per row: identity, branch+commit, source path+line, exact verification
command, category (`doc` = pinned sibling report read this session, `runtime` = live
`gh`/git state, `source` = file at cited revision), confidence, limitations,
timestamp, downstream ticket. Common timestamp: 2026-12-11T09:40Z unless a source
line carries its own census time. Common commands: `gh issue view 312 --json
number,title,body,state,labels,url` (exit 0); `git -C <worktree> log --oneline -2`
+ `status -b --porcelain` per sibling worktree (exit 0, SHAs in s0/header); python3
heading/keyword line scans over `docs/agent-harness-governance/research/*.md` in
`eahg-01/02/03/04/05/06/07/08/09/10/11/13` (exit 0).

| ID | Finding (one line) | Identity / branch+commit | Source path+line | Category | Confidence | Limitations | Downstream |
|---|---|---|---|---|---|---|---|
| F01 | Trunk owners split into RECORDED (EAHG-01 verdicts), PROPOSAL-PENDING (EAHG-07/10/11 proposals) and GAP (init enforcement, verification step, ADR drafting) — no stage is ownerless on paper, several are ownerless in runtime | eahg-01 `cefa8f6`; eahg-07 `e806137`; eahg-10 `e958e32` | s2 table rows cite each line | doc | high for the split itself | s2 status labels inherit each source's confidence | #312 ratification (N01) |
| F02 | `pi-product-engineering` is target owner with scaffold-only content; live capability is `multi-repo-product-workflow` | PE `85a20b4b` (EAHG-01) / `f15c815` (EAHG-03); incumbent `1107aed8` | EAHG-01 `:87,190`; EAHG-03 `:78-83` | doc | high | PE state moves fast (two touches in one hour recorded by EAHG-01 `:238`); re-check HEAD before U3/U10 | N02, U3, U10 |
| F03 | Skill selection has 3 live selectors + 1 inactive extension; hook-side role filtering is refuted on Pi 1.8.0 types | Pi 1.8.0 install tree; pi-skill-fit `a82257cd` | EAHG-07 `:23,27,104-115`; EAHG-06 `:155-156` | doc (over source+runtime) | high | No runtime probe with a role-bound child (EAHG-07 `:115`) | D13, U8 |
| F04 | 5 `*-model` aliases resolve path-dependently; starter dynamic layer is dead on both paths | pi-ext-roles / pi-extensible-workflows settings at census | EAHG-06 `:167-185,191` | doc (over source) | high merge order; medium no-project-override | Live winner not probe-run (EAHG-06 s9) | D11, U8 |
| F05 | GGA, reviewer role and PR-Agent overlap on one diff purpose; GGA hook is cache-eligible while the gga skill prescribes `--no-cache` | herdr `bd17d61`; GGA v2.10.1 host | EAHG-10 `:23-28,42-47` (F01-F06) | doc (over source+runtime) | high | GGA cache-key composition BLOCKED (F05) | D01/D05, U5/U6 |
| F06 | PR-Agent is fail-open at merge today: FAILURE checks on #317/#319 completed *after* merge; check not required on either branch | herdr PRs #317/#319; protection at census | EAHG-10 `:30-31` (F08/F09), `:130` | doc (over runtime `gh`) | high | Two samples; motive unrecorded | D01, U5 |
| F07 | Release-before-publish defect is live in herdr and copied into PE; model-fit ordering is the winner | herdr `bd17d61`; PE `f15c815`; model-fit `7cefae0` | EAHG-02 `:69-74,201`; EAHG-03 `:62`; EAHG-10 `:36` (F14) | doc | high | Latest publish-run behaviour is EAHG-02 evidence, not re-run here | U3/U4 |
| F08 | Bootstrap coordinator is specified (EAHG-04) but unimplemented; three Engram resolvers diverge in worktrees | herdr `5406717` (EAHG-04 base) | EAHG-04 `:10-22,50,151-160` | doc | high on spec; implementation absent | aimem/init-repository behaviour as of EAHG-04 census 2026-12-11T08:19Z-08:43Z | U1/U2 |
| F09 | Relay ADR-001 rejects a new router component and only proposes a PoC-gated phased virtual model inside PiWorkflow | Pi 1.8.0; pi-extensible-workflows 6.4.0 | EAHG-11 `:7-13,125-165` | doc (over source) | high for rejection grounds; classifier/quota claims unverified by design | Live cross-provider quality BLOCKED (EAHG-11 T1-T5) | U9 (only if authorized) |
| F10 | Mobile, physical-device, App Store, Storybook and SRE paths have candidates/verdicts but no stage, owner content or runtime evidence | candidates at pins in EAHG-08/EAHG-09 | s3 rows cite EAHG-08 `:37-38,64,69`, EAHG-09 `:195-208` | doc | high that the gap is real | Candidate pins are 2026-12-11 snapshots; child reports (#320-#325) may supersede | U10, N02 |
| F11 | Handler execution order, role inheritance, duplicate-copy precedence and Engram server dedupe are BLOCKED_UNVERIFIED in the inputs and remain so here | host Pi 1.8.0 | EAHG-06 s9 (`:318-331`); EAHG-07 `:26,30` (F04/F08) | doc | high (as statements of ignorance) | Each needs the probe named in its source | U8; C-08/C-09/C-15 |
| F12 | Registry seed is files-only and already stale in two recorded ways (63-vs-61 edges, model-fit version drift) | eahg-13 `74bccf3` over eahg-05/06 | EAHG-13 `research/index.md:37-38,67-72` (R2/R3, s4) | doc | high | Snapshot at 2026-12-11T08:46Z; re-run generator after any landing (U11) | U11 |
| F13 | Memory contract owner is settled (`ai-memory-kit`) while dual Engram surfaces and per-worktree identity divergence are live risks underneath it | ai-memory-kit `e34913bc`; host engram/gentle-engram | EAHG-01 `:94-95`; EAHG-06 `:197-198`; EAHG-04 `:50` | doc | high owner; medium duplicate-persistence | Server dedupe unverified (C-10) | U1/U2 |

## 9. BLOCKED_UNVERIFIED and limitations

- Handler order for `before_agent_start` / `tool_call` / `session_start`, live
  `*-model` winner, role-inheritance semantics, duplicate skill-copy precedence,
  Engram server-side dedupe, preflight-vs-HA lock sharing: carried verbatim from
  EAHG-06 s9 / EAHG-07 F04/F08 above (F11). Nothing in this proposal depends on
  resolving them, and no stage owner changes if they resolve either way — except
  C-01/C-08, where the *fix* unit is named.
- GGA cache-key composition and per-clone provider (EAHG-10 F02/F05 limits);
  dormant CodeRabbit GitHub App installation (F13); npm trusted-publisher registry
  state (EAHG-02 s10 / EAHG-03 s5); PR-Agent evidence-loop host posture beyond the
  runner API object (EAHG-10 s9). Inherited, not re-probed: this ticket is
  read-only over sibling reports plus `gh` issue view.
- Specialist-path content for Storybook, mobile runtime cost, physical-device
  inventory, App Store rules, SRE target systems and performance budgets: no input
  evidence exists (s3). BLOCKED_UNVERIFIED means exactly that — not "probably fine".
- `.ai/` memory files: not present under this worktree's governance tree at base
  `bd17d61`, so no `.ai/` update or `aimem sync` was run from here; Engram pointer
  sync, if any, is reported by the worker return (EAHG-13 s6 pattern), not claimed
  inside this file.
- Authorization status: BLOCKED_UNVERIFIED from the perspective of anyone reading
  this file (EAHG-06 s12 pattern). The assignment lives in the delegating
  conversation and in no repo artifact; a reviewer should link it to #312 before
  treating this proposal as authorized beyond local preparation. Work unit actually
  exercised: repository `darkrei08/pi-herdr-orchestration`, worktree `eahg-12`,
  branch `research/eahg-12-lifecycle`, base `bd17d61`, one added file
  (`docs/agent-harness-governance/research/eahg-12-lifecycle.md`), local commit only.
  No push, merge, tag, release or issue edit was performed.

## 10. Verification commands run for this report

| Check | Exact command | Exit | Result |
|---|---|---|---|
| Ticket read | `gh issue view 312 --json number,title,body,state,labels,url` | 0 | #312 OPEN, `wayfinder:grilling`; body quoted in s0/s2 scope |
| Worktree identity | `git -C $WT/pi-herdr-orchestration/eahg-12 status -b --porcelain; git rev-parse HEAD` | 0 | branch `research/eahg-12-lifecycle` @ `bd17d61...`, clean at start |
| Sibling census | `git -C <eahg-0N> log --oneline -2` + file listing per worktree (python3) | 0 | all inputs present incl. EAHG-10 `e958e32` and EAHG-13 seed `74bccf3`; SHAs in header |
| Heading/keyword scans | python3 line scans over sibling research `.md` files (headings, `storybook|mobile|device|app store|infra|sre|performance` hits) | 0 | line citations in s2-s5 re-verified at read time, not from memory |
| Repo lint | `node scripts/lint.mjs` (in `eahg-12`) | 0 | `lint: 82 files clean` |
| Whitespace | `git diff --cached --check` (staged tree, in `eahg-12`) | 0 | clean |
| GGA pre-commit gate | implicit on `git commit` (EAHG-06 C11) | blocks on FAIL by design; never `--no-verify` | verdict reported by worker return, not claimed here |
| Container test matrix | n/a | — | one Markdown file; no script, installer, CLI entrypoint or packaging touched |
| Repository test suite | not run | — | docs-only; no existing test covers research reports (same statement as EAHG-13 s5) |

Acceptance criteria for #312, self-assessment: (1) stage x owner matrix for the trunk
path and each optional path — s2 (20 stages, one owner each) + s3 (9 paths, GAP marked
with proposed owners); (2) adopt/reject/consolidate decisions inherited from
EAHG-08/09/11 (+03/04 per brief) restated by reference — s4; (3) explicit owner for
every stage, unowned stages named as gaps with proposed owners — s2 status column +
s6/N01. Verification per ticket is "decision over cited evidence"; spot
re-verification commands are the s8 register plus the per-row commands in s0.
