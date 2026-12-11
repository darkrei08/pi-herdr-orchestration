# EAHG consolidated operator decision table (2026-12-11)

Sources (exact texts): `eahg-07-skill-matrix.md:133-148`,
`eahg-10-cireview.md:157-165`, `eahg-12-lifecycle.md:155-161`.
EAHG-10 D01 is already RATIFIED (YES, operator 2026-12-11, recorded on #310);
all other rows are recommendations only. Ratifying a row changes no file by
itself: every enactment is a separate authorized unit (IMP backlog, #314).

Directions applied: one owner per capability; reuse before new skills; no
standalone Repository Governance skill (covered); no second skill selector;
pi-skill-fit CLI-only while role visibility is refuted; role allowlists never
bypassed; no autonomous Relay router; no CodeRabbit without demonstrated
advantage; deterministic verification mandatory; extend `init-repository.mjs`;
setup-ai owns installation; pi-dotenv owns managed configuration; specialist
workflows live in pi-product-engineering; Herdr stays orchestration-focused.

## EAHG-07 (skill matrix) — settle first

| ID | Recommended | Alternative | Evidence | Impact | Affected repo | Reversible | Enactment needs explicit auth |
|---|---|---|---|---|---|---|---|
| D01 | A: canonical `.agents` copy wins (after body diff in IMP-08) | B gentle-pi wins; C diff-merge-pick | F08 diverged sizes/bodies (07:135) | one loadable copy per skill name | pi-dotenv (linker), gentle-pi | yes (linker re-point) | YES |
| D02 | A: `issue-ops` canonical; others master-only pointers | B `triage`; C stage split | three-way duplicate claim (07:136); EAHG-12 stage 4 owner `issue-ops` | single issue-lifecycle owner | pi-dotenv / Pi skills | yes | YES |
| D03 | A: consolidate stub pairs to one canonical each | B keep aliases | grill-me/grill-with-docs/grilling + implement pairs (07:137) | fewer entrypoints, same activity | Pi skills | yes | YES |
| D04 | A: `research` stub stays pure router to pi-data-search | B fold content in | 832 B stub vs stack (07:138) | one research route owner | pi-data-search | yes | YES |
| D05 | A: ratify Matt planning skills master-only | B add to role files | absent from role allowlists by construction (07:139) | workers gain no planning skills implicitly | pi-ext-roles | yes | YES |
| D06 | A: commission reads/probes for the 4 unread skills | B accept BLOCKED_UNVERIFIED | not read/probed (07:140, §6) | closes unknowns before any keep/disable call | Pi skills | n/a (read-only) | YES (small unit) |
| D07 | A: EngEx floor; tigerstyle opt-in tier per role | B merge+retire; C status quo | both co-selected everywhere (07:141) | one discipline floor, no double-pay | pi-ext-roles | yes | YES |
| D08 | B: ROLE-SCOPE `graphify` to researcher/architect | A explicit-only; C disable | 48,480 B largest skill (07:142; EAHG-05) | context cost cut on other roles | Pi skills | yes | YES |
| D09 | A: remove `gentle-ai` Pi-only symlink | B remove package exposure | duplicate catalog entry, zero content loss (07:143) | one catalog entry | pi-dotenv linker | yes | YES |
| D10 | A: stage-gate `before_agent_start` writers (IMP-07) | B accept per-turn cost | >=9 writers every turn (07:144; EAHG-06 F6) | latency/context saving | extensions (owners per EAHG-06) | yes | YES |
| D11 | A: pi-ext-roles sole source for 5 `*-model` aliases | B workflows sole source; C document only | path-dependent resolution (07:145; EAHG-06 F1 HIGH) | deterministic model routing | pi-ext-roles | yes | YES |
| D12 | A: probe `--verbose` per role, then record semantics | B add `!*` now (behaviour change) | F04 BLOCKED_UNVERIFIED (07:146) | know inheritance before editing allowlists | pi-ext-roles | yes (probe read-only) | YES |
| D13 | C: CLI-only `--role` now + upstream Pi API request | A CLI-only only; B upstream request only | role field REFUTED in Pi 1.8.0 types (07:147, §3) | no fourth selector; allowlists honoured | pi-skill-fit | yes | YES |
| D14 | A: accept ruling — no Repository Governance skill | B create per fallback outline | coverage exists (triage/issue-ops, wayfinder chain, EngEx, project-memory) (07:148, §4) | no new skill to maintain | pi-herdr-orchestration | yes (can create later) | YES |

## EAHG-10 (CI/review) — after EAHG-07

| ID | Recommended | Alternative | Evidence | Impact | Affected repo | Reversible | Enactment needs explicit auth |
|---|---|---|---|---|---|---|---|
| D01 | RATIFIED YES (operator, 2026-12-11) | B human approval on failure; C accept race | F08/F09 merges #317/#319 before check completed (10:159) | PR-Agent required, fail-closed, SHA-bound (IMP-02) | pi-herdr-orchestration | policy yes; protection change gated | already ratified; rollout YES |
| D02 | C: pre-push hook + CI record | A hook only; B CI only | stage-2 gap (10:160) | fast local + unskippable record | per-repo hooks/CI | yes | YES |
| D03 | A: authorise all 3 hardening items as one unit | B network only; C accept risk | `--network host` FAIL, quota PARTIAL (10:161, §6.1) | trusted-boundary hardening before required-gate rollout | pi-herdr-orchestration | yes | YES |
| D04 | A: reject CodeRabbit; PR-Agent sole owner | B PE-only trial; C defer | absent everywhere, redundant on herdr (10:162, §7) | one CI LLM reviewer purpose | all owned repos | yes | YES |
| D05 | A: PR-Agent-first; reviewer agent only purpose (c)/security diffs | B fingerprint-gated both; C status quo | same reviewer-model alias route (10:163; F04/F06) | dedup LLM review (IMP-09 proves prompt/scope overlap first) | pi-herdr-orchestration | yes | YES |
| D06 | A: `reviewer` role, human-invoked at promotion | B deterministic only; C PR-Agent promotion PR | stage 5 purpose (c) unowned (10:164) | promotion delta gets bounded human-triggered review | pi-herdr-orchestration | yes | YES |
| D07 | A: deterministic gates first, reviewer second | B reviewer first; C one scaffold unit | C-05 gaps in model-fit/PE (10:165) | no LLM gate before deterministic floor | pi-model-fit, pi-product-engineering | yes | YES |

## EAHG-12 (lifecycle) — after EAHG-07 + EAHG-10

| ID | Recommended | Alternative | Evidence | Impact | Affected repo | Reversible | Enactment needs explicit auth |
|---|---|---|---|---|---|---|---|
| N01 | A: ratify s2 owners as tabled | B per-stage substitutes; C leave GAP | 20 stages, owners recorded/proposal/gap split (12:157, s2) | stage ownership frozen | governance docs | yes | YES (ratification itself) |
| N02 | A: PE owns specialist paths once content lands; interim pointer to `multi-repo-product-workflow` | B PE owns now, commission content first; C split paths | PE scaffold-only today (12:158; EAHG-03) | no fake ownership before content | pi-product-engineering | yes | YES |
| N03 | A: named `origin/main` hotfix exception + mandatory back-merge | B hotfixes via `dev` only, fix releasing.md | C-13 contradiction (12:159) | release reality vs rule unified | pi-herdr-orchestration docs | yes | YES |
| N04 | B-naming only: IMP-01..11 ticketed this session; execution per-unit authorization | A none now; B execute now | s7 units U1-U10 (12:160-175) | backlog exists, nothing auto-executes | per-unit owners | yes | YES per unit |

## Sequencing

EAHG-07 rows -> EAHG-10 rows (D01 done) -> EAHG-12 rows -> EAHG-14 final
handoff. Materially consequential choices worth a live grilling exchange if
the operator wants debate rather than batch ratification: EAHG-10 D03
(network boundary spend), EAHG-12 N03 (hotfix exception), EAHG-07 D02
(issue-lifecycle owner). All other rows follow directly from the recorded
evidence and the standing directions above.
