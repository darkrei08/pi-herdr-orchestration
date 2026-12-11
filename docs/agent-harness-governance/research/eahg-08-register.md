# EAHG-08: external repository intelligence campaign register — coverage report

**Campaign ticket**: [EAHG-08 #308](https://github.com/darkrei08/pi-herdr-orchestration/issues/308)
**Parent map**: [EAHG #300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
**Observed at**: 2026-12-11T08:44Z to 2026-12-11T08:49Z
**Worktree / branch**: `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-08` on `research/eahg-08-campaign`, base `bd17d61` (`origin/dev` at claim time)
**Format source**: EAHG-09 #309, `docs/agent-harness-governance/research/eahg-09-benchmark.md` section 8, commit `26ac519` on `research/eahg-09-benchmark` (observed in the `eahg-09` worktree; not yet on `origin/dev` at observation time — child tickets therefore cite #309 §8 directly and carry the merged-SHA pin as a pending pre-execution gate, §7)

## 0. Online tools actually used

| Tool | Used? | Result |
| --- | --- | --- |
| `gh` (GitHub CLI, authenticated) | Yes | All GitHub state: #308 register body, per-candidate prior-coverage searches, prior-ticket views/verdict extraction, repo identity spot-checks for the 6 new candidates, child-ticket creation, sub-issue wiring |
| `exa` / `web_search` / `rich_fetch` / pi-data-search stack | No | Not used. No fresh web fetch was needed: GitHub state is `gh`-only by policy, and the three non-repo subjects (YouTube video, X post, Laravel News article) already carry dedicated prior evaluations (#158, #184, #179) whose verdicts are recorded below. No claim in this report depends on unfetched web content |

No candidate was installed, executed, or configured. Nothing was pushed, merged, or tagged. The only mutations: 6 new issues (#320–#325) and sub-issue links from #308 to them.

## 1. Deduplication

The #308 register lists **37 unique entries**: 32 repositories, 1 organization (`coderabbitai`), 1 profile (`augelloantonio`), 1 YouTube video, 1 X post, 1 Laravel News article. No URL appears twice in #308. One apparent near-duplicate is already resolved upstream: prior ticket #179 records that the original nomination concatenated the Laravel News URL with `DeadInternetStudios/100x-engineer-skill`; they are separate sources with separate tickets (#179, #178) and are counted separately here. Category labels from #308 are hypotheses, not verified descriptions, and are carried into child tickets as such.

## 2. Coverage rule (what counts as adequate prior coverage)

A candidate is **covered** when a dedicated prior ticket exists with a recorded verdict: the `Evaluate source: <name>` series #155–#184 under #154/#90 (each closed with a `**Verdict:**` resolution comment), plus dedicated follow-ups (#194 sandcastle, #203 shrink-anything, #253 code-maxxer-2, #53/#54 fast-anything contract tickets). This matches #308's own rule ("prior-coverage tickets linked, not recreated") and the EAHG-09 pilots, which treat #155/#160/#253 as the coverage base for mobile-mcp and code-maxxer-2.

A candidate is **uncovered** when the mandated search — `gh issue list --repo darkrei08/pi-herdr-orchestration --search "<name>" --state all`, plus a full `owner/repo` search for generic names — returns no dedicated ticket (only #308 itself and generic chart/inventory tickets #90/#154/#202/#300). Uncovered repositories each received one new EAHG-09-protocol child ticket (section 4).

Limitation, stated once and applying to every covered row: the #155–#184 verdicts predate the EAHG-09 14-section/benchmark protocol. They are source evaluations (verdicts: DEFER/SKIP/WATCH/ADAPT CONCEPT/ADOPT CONCEPT/ADOPT PRACTICE), not EAHG-09 reports. EAHG-09 classifications are therefore assigned only where an EAHG-09 pilot exists (mobile-mcp `WATCH`, code-maxxer-2 `REJECT`); every other covered row shows the prior verdict verbatim and classification `not assigned`. Re-running the whole covered set at EAHG-09 grade would be a separate campaign decision (30 covered candidates) and is flagged in Gaps, not silently done here.

## 3. Coverage table (zero omissions: 37 of 37)

Status = state of the covering ticket at observation. Prior verdicts shortened; full text is in the linked ticket's resolution comment.

| # | Candidate | Coverage ticket(s) | Status | Prior verdict (short) | EAHG-09 classification |
| --- | --- | --- | --- | --- | --- |
| 1 | `mobile-next/mobile-mcp` | [#155](https://github.com/darkrei08/pi-herdr-orchestration/issues/155); EAHG-09 Pilot A | CLOSED / pilot | Defer (mobile adapter candidate) | `WATCH` (Pilot A, `26ac519` §5) |
| 2 | `mjmirza/app-store-compliance` | [#156](https://github.com/darkrei08/pi-herdr-orchestration/issues/156) | CLOSED | DEFER: future mobile release gate after licence/target approval | not assigned |
| 3 | `doronz88/pymobiledevice3` | [#157](https://github.com/darkrei08/pi-herdr-orchestration/issues/157) | CLOSED | DEFER: only behind approved mobile adapter and licence boundary | not assigned |
| 4 | YouTube `RiaTyJ2POVo` (video) | [#158](https://github.com/darkrei08/pi-herdr-orchestration/issues/158) | CLOSED | ADOPT CONCEPT: staged-factory/gate vocabulary as comparison evidence; no installation | not assigned (non-repo subject) |
| 5 | `mattpocock/cookout` | [#169](https://github.com/darkrei08/pi-herdr-orchestration/issues/169) | CLOSED | DEFER: reuse identity/waiting concepts only | not assigned |
| 6 | `mattpocock/sandcastle` | [#174](https://github.com/darkrei08/pi-herdr-orchestration/issues/174), [#194](https://github.com/darkrei08/pi-herdr-orchestration/issues/194) | CLOSED | #174 ADAPT CONCEPT (sandbox invariants as evidence); #194 reject (per-task sandboxing adoption) | not assigned |
| 7 | `dimitritholen/claude-stuff` | [#170](https://github.com/darkrei08/pi-herdr-orchestration/issues/170) | CLOSED | DEFER: discovery index, not an install source | not assigned |
| 8 | `amosblomqvist/learnharness` | [#171](https://github.com/darkrei08/pi-herdr-orchestration/issues/171) | CLOSED | SKIP for this goal; concept only for a separate education effort | not assigned |
| 9 | `davebcn87/pi-autoresearch` | [#172](https://github.com/darkrei08/pi-herdr-orchestration/issues/172) | CLOSED | DEFER: separate sandboxed benchmark ticket; do not enable globally | not assigned |
| 10 | `tercumantanumut/pi-prompt-enhancer` | [#173](https://github.com/darkrei08/pi-herdr-orchestration/issues/173) | CLOSED | DEFER: compare against installed prompt tooling before enablement | not assigned |
| 11 | `drtikov/microbrainsforagents` | [#165](https://github.com/darkrei08/pi-herdr-orchestration/issues/165) | CLOSED | WATCH: reuse policy ideas only; no second pre-flight authority without security review | not assigned (prior wording `WATCH`, pre-EAHG-09) |
| 12 | `DeadInternetStudios/100x-engineer-skill` | [#178](https://github.com/darkrei08/pi-herdr-orchestration/issues/178) | CLOSED | ADAPT CONCEPT: small-block proof language into guidance where it adds coverage | not assigned |
| 13 | `ChiefGyk3D/department-of-internal-arguments` | [#180](https://github.com/darkrei08/pi-herdr-orchestration/issues/180) | CLOSED | ADAPT CONCEPT: disagreement/measured-role ideas after mapping to existing role selectors | not assigned |
| 14 | `miskiewiczm/ccsessions` | [#183](https://github.com/darkrei08/pi-herdr-orchestration/issues/183) | CLOSED | DEFER: UX ideas only; no second session authority | not assigned |
| 15 | `benjitaylor/skills` | **new [#320](https://github.com/darkrei08/pi-herdr-orchestration/issues/320)** | OPEN | — (search `skills` and `benjitaylor/skills`: no dedicated ticket) | pending child report |
| 16 | `anthropics/claude-cookbooks` | **new [#322](https://github.com/darkrei08/pi-herdr-orchestration/issues/322)** | OPEN | — (search `claude-cookbooks`: only #308) | pending child report |
| 17 | `anthropics/skills` | **new [#321](https://github.com/darkrei08/pi-herdr-orchestration/issues/321)** | OPEN | — (search `skills` and `anthropics/skills`: no dedicated ticket) | pending child report |
| 18 | `rustrak/rustrak` | [#159](https://github.com/darkrei08/pi-herdr-orchestration/issues/159) | CLOSED | DEFER: event-taxonomy ideas only; no runtime service without observability decision | not assigned |
| 19 | `FedericoCasarella/code-maxxer-2` | [#160](https://github.com/darkrei08/pi-herdr-orchestration/issues/160), [#253](https://github.com/darkrei08/pi-herdr-orchestration/issues/253); EAHG-09 Pilot B | CLOSED / OPEN / pilot | #160 SKIP; #253 REJECT | `REJECT` (Pilot B, `26ac519` §7) |
| 20 | `AlexsJones/llmfit` | [#163](https://github.com/darkrei08/pi-herdr-orchestration/issues/163) | CLOSED | ADAPT CONCEPT: hardware evidence/benchmark principles; no second model selector | not assigned |
| 21 | `dondai44423/donsetch` | [#164](https://github.com/darkrei08/pi-herdr-orchestration/issues/164) | CLOSED | DEFER: optional research adapter after licence/sandbox/evidence review | not assigned |
| 22 | `chenxiachan/textfold` | [#166](https://github.com/darkrei08/pi-herdr-orchestration/issues/166) | CLOSED | DEFER: progressive-disclosure principles only; do not replace immutable evidence | not assigned |
| 23 | `EL4CTEO/fast-anything` | [#167](https://github.com/darkrei08/pi-herdr-orchestration/issues/167), #53, #54 | CLOSED | ADOPT CONCEPT: keep existing local read-only wrapper; upstream for bounded upgrades only | not assigned |
| 24 | `EL4CTEO/shrink-anything` | [#168](https://github.com/darkrei08/pi-herdr-orchestration/issues/168), [#203](https://github.com/darkrei08/pi-herdr-orchestration/issues/203) | CLOSED | #168 DEFER (approved maintenance workflow only); #203: (a) reject tool adoption, (b) adopt in-repo test-count guard (implemented) | not assigned |
| 25 | `QwinkleTee/fastsh` | **new [#323](https://github.com/darkrei08/pi-herdr-orchestration/issues/323)** | OPEN | — (search `fastsh`: only #308) | pending child report |
| 26 | `heydamir/unslop` | [#161](https://github.com/darkrei08/pi-herdr-orchestration/issues/161) | CLOSED | WATCH: use for UI tasks when explicitly selected; not in universal flow | not assigned (prior wording `WATCH`, pre-EAHG-09) |
| 27 | `The-PR-Agent/pr-agent` | [#175](https://github.com/darkrei08/pi-herdr-orchestration/issues/175); decision context [#310](https://github.com/darkrei08/pi-herdr-orchestration/issues/310) (EAHG-10) | CLOSED / OPEN | DEFER: adapter only after one review authority and evidence contract are defined | not assigned |
| 28 | `libracoder/kiri` | [#176](https://github.com/darkrei08/pi-herdr-orchestration/issues/176) | CLOSED | DEFER: named external runtime target with security boundary only | not assigned |
| 29 | `Tracer-Cloud/opensre` | [#177](https://github.com/darkrei08/pi-herdr-orchestration/issues/177) | CLOSED | WATCH: reliability questions/evidence patterns, not the runtime agent | not assigned (prior wording `WATCH`, pre-EAHG-09) |
| 30 | `XicuM/smart-git` | [#181](https://github.com/darkrei08/pi-herdr-orchestration/issues/181) | CLOSED | DEFER: isolated Herdr UI session with rollback evidence only | not assigned |
| 31 | `Bruce-Hopkins/Leafi` | [#182](https://github.com/darkrei08/pi-herdr-orchestration/issues/182) | CLOSED | DEFER: saved-flow terminology only; PiWorkflow stays authoritative | not assigned |
| 32 | `coderabbitai` (organization) | none — disposition in §5 | — | — (search `coderabbitai`: only #308) | `BLOCKED_UNVERIFIED` (repo identity, §5) |
| 33 | `laravel-news.com/pun-php-toolchain` (article) | [#179](https://github.com/darkrei08/pi-herdr-orchestration/issues/179) | CLOSED | SKIP for implementation; adopt dry-run/explicit-exit-code pattern as practice | not assigned (non-repo subject) |
| 34 | `storybookjs/storybook` | **new [#324](https://github.com/darkrei08/pi-herdr-orchestration/issues/324)** | OPEN | — (search `storybook`: only #308) | pending child report |
| 35 | `seandavi/pi-freehand` | **new [#325](https://github.com/darkrei08/pi-herdr-orchestration/issues/325)** | OPEN | — (search `pi-freehand`: only #308) | pending child report |
| 36 | `augelloantonio` (profile) | [#162](https://github.com/darkrei08/pi-herdr-orchestration/issues/162) | CLOSED | DEFER: analyze `skill-italian-gdpr-website-audit` and `web-vulnerability-audit` separately only if a concrete audit workflow needs them | not assigned (non-repo subject) |
| 37 | X post `ubereng/status/2125008806249930999` | [#184](https://github.com/darkrei08/pi-herdr-orchestration/issues/184) | CLOSED | ADOPT PRACTICE: replay/blind-comparison/failure-derived tests; do not copy Uber's marketplace | not assigned (non-repo subject) |

ORCH-01 inventory #284 (closed) is a starred-repo identity inventory (578 starred, 82 relevant, evidence on `research/workflow-first-orchestration` @ `91042a4`); it records identities/licenses, not candidate verdicts, so it is supporting evidence for identity, never sole coverage for any row above.

## 4. New child tickets created (6)

One per uncovered repository, `wayfinder:research`, EAHG-09 §8 body (Pain Header, candidate URL, category hypothesis, prior-coverage search result, links to #308 and map #300, 14-section report + §4 benchmark vs incumbents, classification enum, non-goals incl. no install). Each body cites EAHG-09 #309 §8 by reference — no merged-SHA pin exists yet, so `26ac519` appears only as a provisional, explicitly-not-a-merged-pin branch reference with a re-pin-before-execution instruction (§7) — and records an existence-only spot-check (`gh repo view`: resolved, default branch and last-push date; no quality or license claim).

| Candidate | Child ticket | Default branch / last push at filing |
| --- | --- | --- |
| `benjitaylor/skills` | [#320](https://github.com/darkrei08/pi-herdr-orchestration/issues/320) | `main` / 2026-11-05 |
| `anthropics/skills` | [#321](https://github.com/darkrei08/pi-herdr-orchestration/issues/321) | `main` / 2026-12-04 |
| `anthropics/claude-cookbooks` | [#322](https://github.com/darkrei08/pi-herdr-orchestration/issues/322) | `main` / 2026-12-10 |
| `QwinkleTee/fastsh` | [#323](https://github.com/darkrei08/pi-herdr-orchestration/issues/323) | `main` / 2026-12-10 |
| `storybookjs/storybook` | [#324](https://github.com/darkrei08/pi-herdr-orchestration/issues/324) | `next` / 2026-12-10 |
| `seandavi/pi-freehand` | [#325](https://github.com/darkrei08/pi-herdr-orchestration/issues/325) | `main` / 2026-12-05 |

Sub-issue wiring: GitHub sub-issues API accepts integer JSON (`POST /repos/{owner}/{repo}/issues/308/sub_issues` with `{"sub_issue_id": <int>}`; a string value is rejected 422). All six were wired and verified: `gh api repos/darkrei08/pi-herdr-orchestration/issues/308/sub_issues` lists exactly 320, 321, 322, 323, 324, 325.

## 5. Non-repository dispositions (no repo tickets created)

| Subject | Disposition |
| --- | --- |
| YouTube `RiaTyJ2POVo` | Covered by #158 (`ADOPT CONCEPT`, closed). Research subject, not a repo; no new ticket. Any repo discovered inside its claims would need its own justified ticket at that time |
| X post `ubereng/status/2125008806249930999` | Covered by #184 (`ADOPT PRACTICE`, closed). Practice pattern, no repo to evaluate; no new ticket |
| Laravel News article `pun-php-toolchain` | Covered by #179 (`SKIP` implementation, closed). Article subject; the tool it describes was dispositioned there. No new ticket |
| Profile `augelloantonio` | Covered by #162 (`DEFER`, closed), which already names the only two candidate repos (`skill-italian-gdpr-website-audit`, `web-vulnerability-audit`) and conditions separate analysis on a concrete audit workflow. Org/profile listing re-verified this pass via `gh api users/augelloantonio/repos?per_page=100` (29 repos, both named repos present). No justified new ticket today |
| Organization `coderabbitai` | **`BLOCKED_UNVERIFIED`**: the bare org URL names no single repository. Prior search `coderabbitai`: only #308. Org listing via `gh api orgs/coderabbitai/repos?per_page=30` returns 30 repos on page 1 (incl. `coderabbitai/skills`, `coderabbitai/codex-plugin`, `coderabbitai/cursor-plugin`, `coderabbitai/awesome-coderabbit`) — distribution surfaces, none identifiable from the nomination alone as "the" candidate. No child ticket created: picking one would invent a candidate. The review-product decision belongs to EAHG-10 #310 (CI/CD and AI review orchestration), which already has pr-agent's DEFER verdict (§3 row 27) as input. What settles it: the operator names the intended repo or product surface; then exactly one EAHG-09 child ticket is filed for it |

## 6. Findings (evidence contract)

| # | Identity | Branch + revision observed | Source path / command | Category | Confidence | Limitations | Timestamp | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | #308 register (37 entries) | `research/eahg-08-campaign` @ `bd17d61` (base) | `gh issue view 308 --json body` | `[source]` | high | Category labels are nomination hypotheses, unverified | 2026-12-11T08:44Z | §1 dedup count |
| F2 | Prior coverage #155–#184 + follow-ups | this repo, issues as listed §3 | `gh issue list --search "<name>" --state all` per candidate (37 searches + 6 full-slug searches), then `gh issue view <n> --json comments` verdict extraction | `[source]` | high | Verdicts predate EAHG-09 format; #53/#54 carry no verdict line (supporting tickets; #167 verdict governs fast-anything) | 2026-12-11T08:44Z–08:48Z | §2 rule, §3 table |
| F3 | 6 uncovered repos exist with stated default branches | candidate HEADs at filing | `gh repo view <owner/repo> --json nameWithOwner,defaultBranchRef,licenseInfo,pushedAt,isArchived,url` (all exit 0) | `[source]` | high | Existence/branch/push only; license not determined (child S9 job); `licenseInfo.spdxId` null at filing for all six | 2026-12-11T08:48Z | #320–#325 Evidence |
| F4 | Child tickets #320–#325 created, label `wayfinder:research` | issues 320–325 OPEN | `gh issue create` (6× exit 0); verified `gh issue view 320 --json labels`; bodies then edited (`gh issue edit --body-file`, 6× exit 0) to replace the worker-SHA pin claim with a #309 §8 citation + pending merged-SHA pin (§7) | `[runtime]` | high | Merged-SHA re-pin still pending §7 gate | 2026-12-11T08:48Z | §4 |
| F5 | Sub-issue wiring to #308 works with integer JSON ids | issue #308 (id 6926803201) | `POST .../issues/308/sub_issues --input {"sub_issue_id":<int>}` exit 0 ×6; string form rejected 422; duplicate POST rejected 422 (one parent rule); verified via `GET .../sub_issues` listing 320–325 | `[runtime]` | high | — | 2026-12-11T08:48Z | #308 campaign graph |
| F6 | `coderabbitai` org contents | org page 1 (30 repos) | `gh api orgs/coderabbitai/repos?per_page=30` exit 0 | `[source]` | medium | Page 1 only; no repo identifiable as the nominated candidate from the bare org URL | 2026-12-11T08:48Z | §5 `BLOCKED_UNVERIFIED` |
| F7 | `augelloantonio` profile contents | 29 repos | `gh api users/augelloantonio/repos?per_page=100` exit 0 | `[source]` | high | Contents only; candidates already dispositioned by #162 | 2026-12-11T08:48Z | §5 |

## 7. Gaps and BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| EAHG-09 classifications for 28 covered candidates | Prior verdicts (#155–#184 series) predate the EAHG-09 protocol; of the 30 covered candidates only mobile-mcp (`WATCH`) and code-maxxer-2 (`REJECT`) have pilots, leaving 28 unclassified in EAHG-09 terms | Master decision: accept prior verdicts as campaign coverage (this report's rule), or commission EAHG-09-grade re-evaluation tickets for the covered set |
| `coderabbitai` candidate identity | Bare organization URL; no single justified repo (§5) | Operator names intended repo/product surface, or EAHG-10 #310 absorbs the decision |
| EAHG-09 merged-SHA pin for #320–#325 — pending pre-execution gate | `26ac519` exists only on local branch `research/eahg-09-benchmark` (`git branch -a --contains 26ac519` → that branch alone; re-checked against freshly fetched `origin/dev` @ `bd17d61`, file absent). EAHG-09 §8 requires the merged SHA. Remediation applied at filing: child bodies were edited to drop the worker-SHA pin claim and cite #309 §8 with an explicit re-pin-before-execution instruction; no body asserts a merged pin | Re-pin #320–#325 to the merged EAHG-09 commit once #309 lands on `dev`; child execution must not start before that re-pin |
| Fresh claim extraction for YouTube/X/article subjects | Dispositioned via prior tickets #158/#184/#179; no fresh fetch this pass (tools table §0) | If master wants EAHG-08-grade claim tracing, one research-subject ticket per subject — not created here because adequate prior evaluations exist |

## 8. Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Register completeness | §3 table rows vs #308 list | — | 37 of 37 entries present exactly once (counted in §1: 32 repos + 5 non-repo) |
| Prior-coverage searches | `gh issue list --repo darkrei08/pi-herdr-orchestration --search "<name>" --state all` per candidate | 0 | Executed for all 37 candidates (+ full-slug searches for generic names); results are the §3 coverage column |
| Child tickets exist with label | `gh issue view <320..325>` spot-verified (#320: OPEN, `wayfinder:research`) | 0 | 6 created, URLs in §4 |
| Sub-issue wiring | `gh api repos/darkrei08/pi-herdr-orchestration/issues/308/sub_issues` | 0 | Lists exactly 320–325 |
| Container test matrix | n/a | — | Change adds one Markdown file and creates GitHub issues; no script, installer, CLI entrypoint, or packaging path touched |

Work-unit record (EAHG-05 §9a pattern):

| Field | Value |
| --- | --- |
| Repository | `darkrei08/pi-herdr-orchestration` |
| Worktree | `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-08` |
| Branch | `research/eahg-08-campaign` |
| Base | `bd17d61` (`origin/dev` at claim time) |
| Files in the commit | one added file, `docs/agent-harness-governance/research/eahg-08-register.md` |
| Commit message | `docs(research): EAHG-08 campaign register and child tickets` |
| Commit id | not recordable inside the commit it identifies. The worker return for EAHG-08 reports the SHA; `git log --oneline research/eahg-08-campaign` shows it |
| Publication state | local only. No push, merge, tag, release (issue creation/wiring: §4) |

Acceptance criteria for #308 (register step), self-assessment: (1) child ticket per unique uncovered candidate — 6 created (#320–#325), wired as sub-issues of #308; covered candidates linked, not recreated; (2) coverage table candidate → ticket → status → classification-when-known, zero omissions — §3, 37/37; (3) malformed/renamed/inaccessible sources dispositioned explicitly — §5 (org `BLOCKED_UNVERIFIED`, profile/video/post/article covered by named priors). Per-candidate EAHG-09 reports remain the child tickets' deliverables.
