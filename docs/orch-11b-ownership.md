# ORCH-11b final: upstream/local ownership confirmation (#298)

- Status: FINAL confirmation for operator ratification. Supersedes the
  preliminary split in `docs/architecture/ownership-split-preliminary.md`
  (#294, PR #319) where a row below records a delta with evidence.
- Date of evidence snapshot: 2026-12-12 (`gh` rechecked this date, read-only).
- Base: branch `ticket/298-orch11b-ownership` from `origin/dev` `547a30e`
  (includes ORCH-05 #345, ORCH-09 #346, ORCH-10b #347).
- Scope of this file only: final ownership of every #294 capability, an
  ordered upstream slice plan, and the #282 disposition. No code, no
  upstream filing, no issue/PR creation by this ticket.

## 0. Evidence snapshot (verified 2026-12-12)

| Item | Verified state | Command / source |
|---|---|---|
| Upstream #408 | OPEN, unmerged (`mergedAt: null`), +80/-4, 4 files | `gh pr view 408 --repo vekexasia/pi-extensible-workflows --json …` |
| Upstream #409 (#282 fix) | OPEN, unmerged (`mergedAt: null`), +155/-19, 4 files; `check` job FAIL (6m43s), `windows-rename-retry` PASS | `gh pr view 409 …`, `gh pr checks 409 …`; cause of `check` failure NOT verified this run (see §5) |
| Upstream #410 (new) | OPEN, +83/-25, 3 files: Herdr slow-startup tolerance (`startupTimeoutMs` 10000→120000, stage-named timeout) | `gh pr view 410 …` |
| Upstream #411 (new issue) | OPEN: workflow `agent()` rejects catalog models not in `enabledModels`/root snapshot (`UNKNOWN_MODEL`) | `gh issue view 411 --repo vekexasia/pi-extensible-workflows …` |
| Upstream LICENSE | Still absent: repo root listing has no `LICENSE*`; `licenseInfo: null`; license API 404; `packages/core/` has no `LICENSE`; `packages/core/package.json` declares `"license": "MIT"`, `files[]` excludes LICENSE; `packages/cli` (`@piewf/cli` 6.4.0) also declares MIT, `files: ["dist/src"]`, no LICENSE file | `gh repo view …`, `gh api …/contents`, `gh api …/license`, `gh api …/contents/packages/core/package.json` |
| Upstream depth cap | No `maxDepth` anywhere on upstream `main` | `gh search code maxDepth --repo vekexasia/pi-extensible-workflows` → `[]` |
| Upstream `eventId` | None on `main` | `gh search code eventId …` → `[]` |
| Upstream `provenSource` | None on `main` (arrives only with #409) | `gh search code provenSource …` → `[]` |
| Upstream budget dimensions | Closed 4-member set `["tokens","costUsd","durationMs","agentLaunches"]` in `packages/core/src/types.ts`; no turn dimension | `gh search code BUDGET_DIMENSIONS …` |
| Upstream typed dependency edges | No `dependsOn` on `main` | `gh search code dependsOn …` → `[]` |
| Upstream pushed state | `pushedAt: 2026-11-16T18:54:22Z`, default branch `main`, last merged PRs Oct 2026 (#363/#361/#359) | `gh repo view …`, `gh pr list --state merged` |
| Local #282 | OPEN; closes only when #409 merges, a release containing it exists, and it is verified installed here | `gh issue view 282 --repo darkrei08/pi-herdr-orchestration …` |
| Local #294/#298/#283 | #294 CLOSED (preliminary, PR #319); #298 OPEN (this ticket); #283 map records review date 2027-01-10 + parallel license ask | `gh issue view 294/298/283 …` |

#409 diff read in full (CLI, registry, both test files): provenance
becomes `provenSource` via stack attribution at `register()` time
(`attributedRegistrationSource()` in `packages/core/src/registry.ts`: Pi
loader frame if present, else first non-registry caller frame; no
caller-settable surface remains), declared `source` is never trusted at
the CLI gate and survives only as catalog metadata (`functionSources`),
preparation hooks are repopulated with `source: provenSource` (the U6
concern lands with #409), while setup hooks, agent-attempt actions and
settings validators carry no source in either version. Three adversarial
fixtures (declared-source spoof, forgery-API call, fake global hook) all
block with no provider request and no marker file.

## 1. Final ownership table

Owner vocabulary (unchanged from #294): `upstream-PEW` · `local-this-repo` ·
`reuse-installed` · `external-home-tab-changes-forbidden`.
Delta = final vs the #294 preliminary owner **as ratified** (including the
oracle appendix and ratification in the preliminary doc).

| # | Capability | Preliminary (#294) | Final | Delta? | Evidence that forced the change |
|---|---|---|---|---|---|
| 1 | Run/agent lifecycle, journal (`RunStore`), terminal states | upstream-PEW | upstream-PEW | no | ORCH-09 accepted-risk mode 3: interrupted-run resume/replay is upstream; local slice only refuses bind/claim (`docs/durable-recovery.md`). No local journal exists. |
| 2 | Workflow template + run identity (`workflowName`, `runId`, `parentRunId`, retry lineage) | upstream-PEW | upstream-PEW | no | Local reader consumes these ids as-is (`skills/pi-herdr-orchestrator/scripts/pew-run-reader.mjs:150-163`); nothing local persists them. |
| 3 | Budget primitives + accounting (`WorkflowBudget`, `AgentAccounting`, `BudgetApprovalRequest`, `workflow_resume`) | upstream-PEW | upstream-PEW | no | Typed budgets are read from the journal at bind (`mailbox.mjs:1067-1089` `assertTypedPewBudget`); ORCH-09 mode 4 keeps quota enforcement upstream. |
| 4 | Worktree mechanism (`withWorktree`, `ownership.json`, `WorkflowWorktreeCreatedEvent`) | upstream-PEW | upstream-PEW | no | Local reader parses PEW `worktrees.json` records (`pew-run-reader.mjs:137-149`); governance stays row 18. |
| 5 | Extension stack attribution (`provenSource` at `register()` time) | upstream-PEW | upstream-PEW (#409, still OPEN) | no (owner), still pending | #409 re-verified OPEN 2026-12-12; `provenSource` absent on upstream `main` (`gh search code provenSource` → `[]`). Primitive lives in PEW registry/CLI only. |
| 6 | Resolved-role persistence on the agent record | upstream-PEW (conditional on F17 probe) | reuse-installed/local: stamp in persisted `PreparedAgentConfiguration.settings["pi-herdr-orchestrator"]={role}` | **YES** | F17 probe ran under ORCH-05 (commit `cec65cf`): persistence channel proven, no stamp present in pre-existing runs. Implemented locally: `extensions/role-stamp.mjs` (priority 20, only when the `roles` hook is registered, never trusting declared `source`) + reader extraction `pew-run-reader.mjs:76-82` + mailbox pinning/enforcement (`mailbox.mjs:1119-1219`, deferred pin `1432-1461`). Upstream `AgentRecord.role` slice U1 is **dropped**. |
| 7 | Role *resolution* mechanics (`ResolvedRole`) | reuse-installed | reuse-installed | no | `pi-ext-roles` hook still resolves; role-stamp runs after it and throws on unknown role upstream of the stamp (`extensions/role-stamp.mjs:6-10`). |
| 8 | Role/skill *routing policy* (ticket type → role chain) | local-this-repo | local-this-repo | no | `skills/pi-herdr-orchestrator/scripts/routing-templates.mjs` (ORCH-04, PR #316); ORCH-10b re-verified all template caps `keep`. |
| 9 | Nesting-depth cap *primitive* (launch-time enforcement) | upstream-PEW | local-this-repo (primary); upstream launch-time cap = optional defence-in-depth only | **YES (demoted)** | E3 recomputes depth locally from the `parentId` chain and refuses depth > 2 (`mailbox.mjs:1020-1060`); upstream `structuralPath` is a call-site path (`packages/core/src/paths.ts`), a different definition; no `maxDepth` exists upstream (`gh search code maxDepth` → `[]`). A launch-time PEW cap cannot bind non-PEW spawns, so it can never be this control plane's authority. |
| 10 | Nesting-depth cap *value* (2) + counting rule | local-this-repo | local-this-repo | no | `MAX_DEPTH_CAP = 2` (`routing-templates.mjs:23`); depth = `parentId`-chain edges, root = 1 (`mailbox.mjs:1022`). ORCH-10b: no depth-2 launch measured; cap kept. |
| 11 | PEW event envelope identity (`eventId`, producer stamp) | upstream-PEW | upstream-PEW, optional/deferred (no slice ready) | **YES (demoted from E3 prerequisite)** | No `eventId` upstream (`gh search code eventId` → `[]`), and E3/E5/E8 were built and pass without it: joins key on run/agent/session ids from the journal (`pew-run-reader.mjs`, `mailbox.mjs:1204` `assertE3Join`). A constant producer stamp adds no trust (files remain shell-writable). |
| 12 | Mailbox event identity + producer stamp | local-this-repo | local-this-repo | no | Mailbox records carry `seq`/`message_id` locally; supervisor is the producer on this side, unchanged. |
| 13 | PEW trajectory records + join keys | upstream-PEW | upstream-PEW (live records/query) + local (consumption); durable index NOT built, deferred | **YES (split)** | Local gates do not consume trajectory at all: E3/E5 joins read journal `state.json`/`snapshot.json` (`pew-run-reader.mjs:1-11`), and `git grep trajectory` finds no use in `pew-run-reader.mjs`/`mailbox.mjs`. Live trajectory surface on upstream `main`: code presence proven (`TrajectoryTranscriptRequest` in 3 upstream files, code search; ratified #294 oracle appendix concurs) but queryability by run/agent/subagent is UNVERIFIED until a live probe passes (see §5). Open regardless: the durable index over closed runs (S7, conditional); local enforcement waits on neither. |
| 14 | Ticket/GitHub binding (`task`, `task.ref`) | local-this-repo | local-this-repo | no | PEW has no ticket concept; binding is stamped by `bindTask` locally (`mailbox.mjs:1451`). |
| 15 | Mailbox admission: one active execution per task, bind before launch | local-this-repo | local-this-repo (built) | no | E1 sibling scan + second-active-execution refusal (`mailbox.mjs:82`, `960-1014`, `1281`); ORCH-09 mode 8 proves two concurrent binds yield exactly one success. |
| 16 | Admission binding join (task ↔ run/agent/session/worktree) | local-this-repo | local-this-repo (built) | no | `pew_binding` stamped at bind (E1/E2/E4, `mailbox.mjs:730-734`, `1331-1606`); PEW reader supplies only PEW-persisted fields. |
| 17 | Agent/session/parent join + depth recomputation at verification (E3) | local-this-repo | local-this-repo (built, no upstream dependency) | no (clarified) | `assertE3Join` + deferred role pin (`mailbox.mjs:1144-1219`); unknown parent / cycle / depth-3 refused (`pew-binding.test.mjs:1543-1597`). Rows 6/11/13 are no longer prerequisites. |
| 18 | Worktree governance policy (branch from `origin/dev`, one writer) | local-this-repo | local-this-repo | no | Repo branch model enforced locally; ORCH-09 mode 7 fail-closed reads for removed worktrees. |
| 19 | Worktree/candidate join, ownership reclaim, immutable-commit recompute (E4) | local-this-repo | local-this-repo (built) | no | Invariant-4 check shared by `bindTask` and reports (`mailbox.mjs:918-922`); candidate identity recomputed with git (`mailbox.mjs:737`). |
| 20 | Model/thinking join (alias → `ModelSpec` vs launch snapshot) (E5) | local-this-repo | local-this-repo (E5-lite built; strict alias equality still deferred) | no | E5-lite refuses only journal contradictions (`requestedModel` vs agent `model`, configuration `model` vs agent `model`; commit `cec65cf`). Upstream model-inventory defect tracked separately as #411 (see slice plan). |
| 21 | Model Fit evidence + alias/effort *policy* | local-this-repo | local-this-repo | no | `skills/pi-herdr-orchestrator/scripts/model-fit-evidence.mjs` owns evidence locally; upstream #411 is a resolution-mechanics defect (row 3/host side), not policy. |
| 22 | Budget admission + mailbox echo demotion (E6) | local-this-repo | local-this-repo (built) | no | `run_budget`/`budget_block` recorded advisory, never blocking, incl. heartbeats (`mailbox.mjs:1834-1845`, `2241-2254`, `2341-2372`); typed journal budget enforced at bind (`assertTypedPewBudget`). U5 remains deleted (fields already persisted upstream). |
| 23 | Terminal gate (E7): reported checks, candidate binding, idempotent closure | local-this-repo | local-this-repo (built) | no | Terminal verification from durable records with supervisor-pinned verifiers (`mailbox.mjs:471-607`); ORCH-09 mode 10: corrupt record never overwritten, CLOSED irreversible. |
| 24 | Supervisor process (pinned absolute verifier paths, never reporter env/imported callback) | local-this-repo | local-this-repo (built) | no | E7 pinned-verifier gate (commit `df17334`); unpinned Engram verifier refused (`mailbox.mjs:607`). This seam is also the #282 interim boundary (§3). |
| 25 | Review gate (E8): distinct PEW-joined reviewer when agent reviewer used | local-this-repo | local-this-repo (built) | no | E8 reviewer-report link landed (commit `8ec27ce`): PASS binding must link `report_ref`/`report_digest` to a distinct artifact matching task/run/candidate/provider/status/digests (`mailbox.mjs:672-701`); provider-only path unchanged. |
| 26 | Closure authorization + bounded override records (E9) | local-this-repo | local-this-repo (built) | no | E9 bounded override landed (commit `8ec27ce`): only `provider_unverified` is waivable (`OVERRIDE_WAIVABLE_SCOPES`, `mailbox.mjs:236-252`); malformed/absent/expired fail closed; consumed overrides persisted and non-reusable. |
| 27 | Turn-budget steer-then-abort dimension | upstream-PEW | upstream-PEW, deferred (semantics undefined) | no (owner), not slice-ready | Upstream dimensions are a closed 4-set (`gh search code BUDGET_DIMENSIONS` → `types.ts`); no turn counter semantics exist locally either. Needs an ORCH-04 semantics decision before any slice can be sized. |
| 28 | Steering/cancel *semantics* (steer ≠ preempt, ack ≠ settled, cancel = abandoned) | reuse-installed | reuse-installed | no | No new evidence against the preliminary assignment; local loop/graph discipline consumes PEW settled/cancel behaviour rather than re-deriving it (`loop-supervisor.mjs`, `graph-supervisor.mjs`). |
| 29 | Async completion redelivery states (pending/delivered/redelivered-once) | local-this-repo | local-this-repo (**not built; gap remains**) | no (owner), status open | `git grep -n "redeliver\|delivered"` over `mailbox.mjs`/`graph-supervisor.mjs` → no matches. ORCH-09 recovery re-emits pending asks (`planSupervisorRecovery`, `graph-supervisor.mjs:568`) but implements no redelivery-once states. |
| 30 | Session/task recovery reconciliation on restart | local-this-repo | local-this-repo (built in tests; not exposed as a tool) | no | `planSupervisorRecovery` (`graph-supervisor.mjs:568`); ORCH-09 modes 1–2 pass; known gap recorded: not exposed as an extension tool (`docs/durable-recovery.md`). |
| 31 | Generic agent/run view read-model for native Pi TUI | upstream-PEW | upstream-PEW, conditional on an itemised ORCH-08 field-gap audit (not yet executed) | **YES (conditional)** | No field-gap audit was executed by ORCH-05/09/10b; local execution-graph projection already builds views from trajectory/mailbox records (`skills/pi-herdr-orchestrator/references/execution-graph.md`). Whether any generic field is missing upstream is UNVERIFIED (§5). |
| 32 | Ticket/Herdr/mailbox TUI panels | local-this-repo | local-this-repo | no | Fleet fields come from local records only (see row 31 evidence). |
| 33 | Herdr supervision as transport (tabs, liveness) | local-this-repo | local-this-repo | no | Pane identity remains a label; liveness reads fail closed without Herdr (ORCH-09 mode 6: `NO_HERDR`/`unverified`, persistence unaffected). |
| 34 | Gentle admission/settled *patterns* | reuse-installed | split: (a) delegation/admission patterns → pattern-only reuse; (b) review-provider attestation → reuse-installed (runtime); (c) settled semantics → reuse-installed (Pi `agent_settled` / PEW settled states, consumed not re-derived) | **YES (split)** | Terminal path already consumes provider attestation at runtime (`mailbox.mjs:544-607`); no Gentle delegation code is imported on any path. |
| 35 | Engram as terminal verifier (persistence receipt) | reuse-installed | reuse-installed, still coupled to `verified` | no | `memory.status !== "PERSISTED"` ⇒ unverified (`mailbox.mjs:347-350`); the E9 waiver scope is `provider_unverified` only, so an Engram outage still blocks READY/CLOSED (invariant 12 unchanged). |
| 36 | Herdsman fleet as co-scheduler/integration actor | external-home-tab-changes-forbidden | external-home-tab-changes-forbidden | no | No new evidence; boundary doc + ORCH-07 verdict stand. |
| 37 | tintinweb/subagentura engines, cron beside PEW+Herdr | external-home-tab-changes-forbidden | external-home-tab-changes-forbidden | no | No new evidence; `workflow` tool-name collision stands. |
| 38 | Taskbus as scheduler/source of truth; attribution transplant | external-home-tab-changes-forbidden | external-home-tab-changes-forbidden | no | ORCH-06 reject stands (second writer by construction). |
| 39 | Taskbus-revisit hook (dormant) | local-this-repo (dormant, nothing built) | local-this-repo (still dormant) | no | No hook built by ORCH-05/09/10b; reopening requires a new ticket with its own evidence. |
| 40 | Pane/tab identity / env hints as provenance authority | external-home-tab-changes-forbidden | external-home-tab-changes-forbidden | no | Depth/ownership recomputed from durable records (`mailbox.mjs:1021`: "never from a stored depth claim or the reporter's say-so"). |
| 41 | Typed dependency edges for the supervisor graph | — (not a #294 row) | local-this-repo (built); no upstream slice | new row | Local graph carries 8 typed edges (`EDGE_TYPES`, `graph-supervisor.mjs:10-13`); `waits-for` drives ready/blocked computation (`graph-supervisor.mjs:209-222`). Upstream has no `dependsOn` (`gh search code dependsOn` → `[]`), and no local gate needs one upstream. |

Deltas with owner change: rows 6, 9, 11, 13, 31, 34 (+ new row 41).
Every other row keeps its ratified preliminary owner; rows 5 and 27 keep
their owner but remain unbuilt/pending upstream.

Enforcement evidence behind the deltas, in one place: E1/E2/E4 admission
binding (`4b200ce`, `cc201f1`), E3/E5-lite/E6/E8-guard + F17 probe
(`cec65cf`), deferred role pin + numeric `budgetVersion` (`63d5797`),
E8 reviewer-report link + E9 bounded override (`8ec27ce`), graph
stale-writer gate + backfill (ORCH-09, `6dc1853`), routing caps
(`routing-templates.mjs`, PR #316). ORCH-10b (`docs/evidence/orch-10b-remeasure.md`)
breached no 2× trigger; workflow admission 11.415s (n=1, 83.9% of trigger)
and Node wall (+75.10%, 87.5% of trigger) are watch items, not ownership
evidence, and change no row.

## 2. Ordered upstream slice plan

Sizing precedent (#408 +80/-4, #409 +155/-19, both single-concern,
4 files) is unchanged. No slice below bundles dependency upgrades.
Existing upstream issues/PRs were checked first (`gh pr list`,
`gh issue list`, 2026-12-12); duplicates are referenced, not re-filed.

| Order | Slice | State / reference | Test requirement (in the PR) |
|---|---|---|---|
| S0 | `fix(cli): establish extension provenance by loader identity, not declared source` | **Already OPEN as #409** (do not re-file) | Spoof fixtures already in PR (declared-source, forgery-API, fake-hook); maintainer `check` job must go green before merge |
| S1 | `fix(registry): report input validation path, expected and received types` | **Already OPEN as #408** (local #263 behind it; do not re-file) | Existing PR tests; unrelated CI findings disclosed, not bundled |
| S2 | LICENSE file for the published packages (`packages/core/LICENSE`, `@piewf/cli` as maintainer decides) | **BLOCKED-BY-OPERATOR** — unblock: maintainer supplies copyright holder + MIT text; prove with `npm pack --dry-run` listing showing LICENSE in both tarballs. Ratified parallel/non-blocking 2026-12-11; tracks no technical unblock | Pack-listing proof in the ask/PR body; no code tests |
| S3 | `fix(core): resolve catalog models for workflow agents beyond the root snapshot` | **Already OPEN as upstream issue #411** (no PR yet; do not duplicate the issue — a PR referencing #411 is the slice) | Regression: root model with colon suffix (`:free`) + explicit non-root catalog model, both reproduced in #411 |
| S4 | `provenSource`-consumer audit follow-up (only if the audit names a residual trust consumer) | Local audit first (step 0 below); slice exists only on audit evidence. Scope narrowed by the #409 diff: preparation hooks already repopulated with `provenSource`; the audit checks only consumers of the kinds that still carry no source (setup hooks, agent-attempt actions, settings validators) and `functionSources` metadata | Audit-driven fixture per residual consumer found; none found ⇒ no slice |
| S5 | `feat(core): enforce a configurable nesting-depth limit` (defence-in-depth only) | **BLOCKED-BY-OPERATOR** — unblock: operator confirms an upstream launch-time cap is wanted at all, given row 9 (local recompute is the authority). Semantics already decided locally: `parentId` chain, not `structuralPath` | Depth-3 launch refused with typed code; depth-2 admitted; bypass (non-PEW spawn) explicitly out of claim |
| S6 | `feat(core): stamp optional event identity on emitted workflow events` | Standalone, low value (row 11); file only if a consumer gate names the need | Optional-field tolerance in strict decoders (legacy records still decode) |
| S7 | `feat(core): durable trajectory index by run/agent/session` | Conditional on a field-gap audit naming the missing durable fields (rows 13/31); live-query consumption may make this unnecessary | Closed-run lookup by run/agent/session after retention window; no new retention policy smuggled in |
| S8 | `feat(core): add a turn-budget dimension with steer-then-abort` | **BLOCKED-BY-OPERATOR** — unblock: ORCH-04 defines turn semantics (per-agent vs per-run, which transport counts) | Fifth-dimension decoder/evaluator/`workflow_resume` coverage; steer-once-then-abort fixture |
| S9 | `feat(core): expose generic agent/run read-model field(s) for native views` | Conditional on itemised ORCH-08 field gaps (row 31), one field-group per PR | Formatter fixture per field, incl. absent-field tolerance |

Dropped permanently (evidence in §1): U1 `AgentRecord.role` (row 6 —
local stamp proven), U5 budget surfacing (already persisted/formatted
upstream). New upstream activity since #294 checked and **not** duplicated
by any slice above: #410 (Herdr slow-startup tolerance, OPEN — adjacent to
row 33 transport but owned by its existing PR), #407, #405/#401/#400
(OPEN, other authors/concerns).

Local steps before any of S4–S9 is filed (not upstream slices):
(0a) `provenSource`-consumer audit of the #409 patch;
(0b) field-gap audit vs installed `PersistedRun`/budget/host-view/trajectory
for rows 13/31. Fork posture unchanged from ratification: no fork before
the 2027-01-10 review date; the question reopens only if #409 is still
unmerged then or a named gate is demonstrably not coverable locally —
no such gate is named by ORCH-05/09/10b evidence.

## 3. #282 disposition

**Both, with upstream primary:** the fix belongs upstream (#409, row 5)
and the local supervisor boundary (row 24) stays permanently as defence
in depth, because the vulnerable primitive — trusting a caller-declared
`source` string at extension registration/CLI gate time — lives inside
PEW's registry and CLI loader, where only PEW can record loader identity
at `register()` time; no local code can establish that fact earlier or
more authoritatively, and re-implementing it locally would mean forking
or vendoring PEW (forbidden while no LICENSE file ships, row 5/S2).
Locally, what already holds without #409 and must keep holding after it
lands: provider verification runs in the supervisor with pinned absolute
verifier paths, never from reporter env or an imported callback
(`mailbox.mjs:544-607`); admission joins fail closed whenever a record
cannot be proven from PEW-stamped journal fields, treating any
declared-source claim as unverifiable; the role stamp
(`extensions/role-stamp.mjs`) is written only when the roles hook is
registered and never keys on declared `source` (residual §5: the
stamp gates on the hook *name*, not proven provenance, until #409). Closure condition is
unchanged: #282 closes only when #409 merges, a release containing it
exists, the pinned local PEW contains it, and the installed-version
spoof fixtures are verified to fail here. Residual disclosed in #409
itself: in-process `Error.prepareStackTrace` tampering can forge stack
attribution — accepted under the cooperative-agent trust model, restated
here so a future threat-model change reopens it. Fork trigger: the
ratified 2027-01-10 review date (no fork now).

## 4. Non-goals honored

No preliminary row was re-decided without new evidence (each delta above
cites the commit/file/`gh` check that forced it); no dependency upgrades
are bundled into any slice; this ticket filed no upstream issue or PR
and created none locally. Slices S0/S1/S3 reference existing upstream
artifacts (#409, #408, #411) instead of duplicating them.

## 5. Contested rows and unverified facts (for the oracle)

| Row / item | Status | Exact gap |
|---|---|---|
| Row 6 stamp trust | CONTESTED (minor) | `role-stamp.mjs` gates on a hook *named* `roles` being registered, not on proven hook provenance; until #409 lands, a hostile extension registering a same-named hook is the same class as #282. Post-#409 the name check should be replaced by `provenSource` consumption. Oracle (2026-12-12): UPHOLD delta — residual accepted and documented here; §3 must not read as resolved trust (residual stands until #409). |
| Row 13 trajectory surface | UNVERIFIED | Whether upstream `main` trajectory is queryable by run/agent/session without a new index was not executed this run. Unblock: `gh search code TrajectoryTranscriptRequest --repo vekexasia/pi-extensible-workflows` + one live probe run. |
| Row 31 generic view gaps | UNVERIFIED | No ORCH-08 field-gap audit against installed host-view was executed by ORCH-05/09/10b or this ticket. S9 must not be filed without it. |
| #409 `check` failure cause | UNVERIFIED | `gh pr checks 409` shows `check` FAIL (6m43s) with no log read this run; the preliminary doc attributed the sibling #408 failure to pre-existing `npm audit` advisories, but that attribution was NOT re-verified for #409 today. Unblock: read the job log via `gh run view 48618840049 --log-failed`. |
| #409 coverage | preparation hooks CONFIRMED covered (`source: provenSource` at registration, registry hunk read in full 2026-12-12); setup/action/validator kinds carry no source in either version | S4 audit must still verify no trust consumer keys on those kinds unproven; that check is local and not yet executed |
| Depth-cap search scope | PARTIAL | `gh search code maxDepth` → `[]` proves the `maxDepth` spelling absent on `main`; alternate spellings (`depthLimit`, `maxNesting`) were not searched. Oracle may require one broader search before S5 is priced. |
| Maintainer responsiveness | UNVERIFIED (today) | Review counts on #408/#409 were not re-read this run; only OPEN/`mergedAt: null` and `pushedAt: 2026-11-16` were verified. |
