# ORCH-11 preliminary: upstream/local ownership split (#294)

- Status: superseded — preliminary decision draft for operator ratification (grilling inputs); final confirmation is ORCH-11b (#298), see `docs/orch-11b-ownership.md` (ICM catalog 2026-12-13).
  This is **not** the final confirmation. Final confirmation is ORCH-11b (#298),
  after ORCH-05 (#288) enforcement findings exist.
- Date of evidence snapshot: 2026-12-11 (rechecked with `gh` on this date).
- Scope of this file only: ownership of each candidate capability, an ordered
  list of small upstream slices, the #282 disposition while its upstream fix is
  pending, the license constraint, and the decisions only the operator can make.
  No code, no upstream filing, and no other file is changed by this draft.

## 0. Evidence snapshot and corrections to the brief

Verified from source/runtime state on 2026-12-11, not taken from the brief:

| Item | Brief assumption | Verified state (`gh` / installed files) |
|---|---|---|
| Upstream #408 | "merged precedent (catalog timeout/stream cancellation)" | **OPEN, unmerged** (`mergedAt: null`). Title: `fix(registry): report input validation path, expected and received types`. +80/-4, 4 files. It originates from local #263 (input-validation diagnostics), not catalog timeout/stream cancellation. |
| Upstream #409 | "#282 disposition: upstream PR409 already open" | **OPEN, unmerged** (`mergedAt: null`), no reviews. Title: `fix(cli): establish extension provenance by loader identity, not declared source`. +155/-19, 4 files, 2 commits. |
| Local #282 | upstream-owned provenance fix tracked locally | **OPEN**. Comment on #282 states it closes only when #409 merges, a release containing it exists, and it is verified installed here. |
| Local #263 | — | **OPEN**; that is the ticket behind upstream #408. |
| Installed PEW | 6.4.0 | Confirmed: `pi-extensible-workflows@6.4.0`, `package.json` declares `"license": "MIT"`, **no `LICENSE` file** in the installed package root; GitHub license API for `vekexasia/pi-extensible-workflows` returns 404 / `license: null`. |
| Installed `pi-ext-roles` | 0.6.0 in brief | **Mismatch:** installed `@piewf/pi-ext-roles` is `0.2.1` (ADR-001 also cites 0.2.1), and it does ship a `LICENSE` file. |
| Installed `gentle-pi` | 0.1.67 in brief | **Mismatch:** installed `gentle-pi` package is `5.2.1`. Whether 0.1.67 is a different component/binary version is unresolved here (see Unknowns). |

Consequence of the two mismatches: this draft records the versions it actually
verified (PEW 6.4.0; `pi-ext-roles` 0.2.1; `gentle-pi` 5.2.1) and treats the
brief's 0.6.0 / 0.1.67 as **unresolved**, not as a license to upgrade or to
depend on features of a version that is not proven installed. No slice below
depends on the disputed numbers; each slice names the installed-version
behaviour it assumes, and #298 must re-verify them. (#202 reuse order itself —
reuse installed stack first, then local, then upstream contribution — is
preserved unchanged; only the version labels are in dispute.)

Precedent used for slice sizing/style is therefore the *open* #408/#409 pair:
one concern per PR, 4 files, roughly 80-155 added lines, message/gate behaviour
only where possible, unrelated findings disclosed instead of bundled (#408 CI
audit failure disclosed as pre-existing; #409 `prepareStackTrace` residual
disclosed instead of papered over). Neither PR has a maintainer review or a
merge yet, so "precedent" here means local slicing discipline, **not** proven
maintainer acceptance.

## 1. Boundary rule

One authoritative owner per capability, following ADR-001 sections 2, 3, 8:

1. **The component that performs an act records it, at the moment it performs
   it.** Provenance is never a worker-supplied string (ADR-001 section 3;
   #282 is the negative reference). If only PEW can persist a fact, the fact is
   upstream even when this repo is the one that needs it.
2. **Local policy stays local even when its primitive is upstream.** Cap
   *values*, route templates, branch policy, ticket binding, and override
   authority are this repo's; the generic mechanism that enforces a value is
   the upstream candidate.
3. **Reuse installed before building, and mechanisms before packages.**
   ORCH-07 rejected Herdsman-as-dependency and every competing scheduler, and
   allowed only named mechanism patterns to be re-implemented at our own seams
   (records-over-hints re-verification, steer != preempt, cancel = abandoned,
   redelivery states). Gentle contributes admission-gate and settled-state
   *patterns* only; `gentle-ai` delegation is outside the supported path
   (ADR-001 section 3). No pattern import licenses copying another repo's
   source into this one.
4. **External homes are not authority.** Herdr pane/tab identity, Herdsman
   fleets, Taskbus, and tintinweb/subagentura engines own nothing here; tabs
   and labels are transport/presentation, never proof (ADR-001 section 2;
   `docs/pi-herdsman-boundary.md`).

Owner vocabulary used below: `upstream-PEW` · `local-this-repo` ·
`reuse-installed` · `external-home-tab-changes-forbidden` (the last means: do
not build on it, do not propose changes to it from this split, and do not let
it become a source of truth here).

## 2. Capability ownership table

ADR-001 section 8 candidates and every section 2 row that still needs code
(E1-E9 seams, PEW trajectory join, admission binding, supervisor, stack
attribution, role/skill routing, ORCH-08 TUI surfaces, Taskbus-revisit hooks)
are listed. "Already PEW's" rows need no slice; they are included so the table
is complete and a future reader does not re-propose them.

| # | Capability | Owner | Justification (ADR-001 section + precedent) |
|---|---|---|---|
| 1 | Run/agent lifecycle, journal (`RunStore`), terminal states | upstream-PEW | Already PEW's (section 8, row 1); contract only joins these records. No new slice. |
| 2 | Workflow template + run identity (`workflowName`, `runId`, `parentRunId`, retry lineage) | upstream-PEW | Persisted only by PEW (section 2; section 6 existing fields). No new slice. |
| 3 | Budget primitives + accounting (`WorkflowBudget`, `AgentAccounting`, `BudgetApprovalRequest`, `workflow_resume`) | upstream-PEW | Sole budget authority (section 2, F15; section 8). No new slice; budgetVersion/budgetEvents already persisted and formatted upstream (U5 deleted, see oracle appendix). |
| 4 | Worktree mechanism (`withWorktree`, `ownership.json`, `WorkflowWorktreeCreatedEvent`) | upstream-PEW | Generic mechanism already upstream (section 2 worktree row; section 8). No new slice. |
| 5 | Extension stack attribution (`provenSource` at `register()` time; prep-hook ownership keyed on it) | upstream-PEW | #409, the #282 fix; only the registry/runtime can record loader identity (section 3 trust rule; section 8 license/trust constraint). Slice U0 exists, open. |
| 6 | Resolved-role persistence on the agent record (role name + provenance stamp) | upstream-PEW (conditional) | `AgentRecord` has no `role` (section 2, G1/F17). A local `pi-ext-roles` settings-stamp into persisted `PreparedAgentConfiguration` *may* work today; the one-run probe decides. If the probe fails this becomes an upstream field (slice U1); if it passes, ownership flips to reuse-installed/local and U1 is dropped at #298. |
| 7 | Role *resolution* mechanics (hook resolves `ResolvedRole`) | reuse-installed | `pi-ext-roles` preparation hook already resolves (section 2); reuse order (#202) forbids rebuilding it. Verified installed version: 0.2.1 (see section 0). |
| 8 | Role/skill *routing policy* (ticket type -> role chain, capability requirements) | local-this-repo | ORCH-04 templates consume ADR-001 fields but the mapping is local policy (section 9, ORCH-04 handoff); PEW must not know our ticket types. |
| 9 | Nesting-depth cap *primitive* (configurable limit, records-recomputed check, typed refusal) | upstream-PEW | Generic enforcement primitive (section 8); Herdsman/tintinweb patterns show the shape but are not transplanted (ORCH-07 section 3.1/3.2). Slice U2. The cap *value* (2) is row 10. |
| 10 | Nesting-depth cap *value* and counting rule for this control plane | local-this-repo | Operator policy (section 10 decision 1: cap = 2; section 9 handoff to ORCH-04/05). |
| 11 | PEW event envelope identity (`eventId`, producer stamp) on PEW-emitted events | upstream-PEW | Producer is stamped by the emitting component (section 6 tie-breaker F3; section 8). Slice U3. |
| 12 | Mailbox event identity + producer stamp (`mailbox-supervisor`, `seq`, `message_id`) | local-this-repo | Same tie-breaker, local side (section 6); neither side stamps the other's events (section 8). Part of ORCH-05, no upstream slice. |
| 13 | PEW trajectory records and their join keys (run/agent/session -> trajectory) | upstream-PEW | Trajectory is emitted inside PEW agents; only PEW can index it by its own ids (section 2 agent/session rows; E3/E5/E8 joins need it). Slice U4 adds keys/query only, no new store. |
| 14 | Ticket/GitHub binding (`task`, `task.ref`, local-task `null` case) | local-this-repo | GitHub/mailbox semantics are ours (section 8); PEW must not know tickets. E1. |
| 15 | Mailbox admission: one active execution per task, bind before launch | local-this-repo | Invariant 1 locus is mailbox admission (section 5; section 9 E1). Local gate consuming PEW ids (rows 2, 13) plus local task record. |
| 16 | Admission binding join (task <-> runId/parent/sourceRunId/state; invariant 2's three levels) | local-this-repo | The *join* is the contract (section 9 E2); PEW already persists every field joined (section 6). No upstream field needed; local ORCH-05 gate. |
| 17 | Agent/session/parent join and depth recomputation at verification (E3) | local-this-repo | Gate is local (section 9 E3); it verifies PEW-stamped records (rows 2, 5, 6, 11, 13) and stamps agent->session so E8 can work. Local recomputation is authoritative (depth from the parentId chain, ADR invariant 6); U2 is optional defence-in-depth only, and U1/U3/U4 affect only readability/trust of those records, not the gate's existence. |
| 18 | Worktree governance policy (branch from `origin/dev`, one writer, factory creation) | local-this-repo | Repo branch model is local policy over generic `withWorktree` (section 8). |
| 19 | Worktree/candidate join, ownership reclaim when bound run is journal-terminal, immutable-commit recompute (E4) | local-this-repo | Join + reclaim decision are local (section 9 E4; invariant 4); PEW `ownership.json` and Git objects are the verified sources. |
| 20 | Model/thinking join (alias -> `ModelSpec` + `thinking` vs launch snapshot) (E5) | local-this-repo | Verification join is local (section 9 E5); resolution mechanics stay PEW/host (section 2 model row). Trajectory keys (U4) make the join auditable. |
| 21 | Model Fit evidence and alias/effort *policy* | local-this-repo | `pi-model-fit` owns availability evidence; routing policy is ours (section 8). PEW owns resolution mechanics only. |
| 22 | Budget admission + mailbox echo demotion (E6): PEW budget present upstream of launch; `run_budget` advisory, never vetoes a PEW-raised budget | local-this-repo | Demotion is a local mailbox change (section 2 precedence conflict, F15; section 9 E6). Persisted budget/budgetVersion/budgetEvents + `formatBudgetStatus` already exist upstream (U5 deleted), so the demotion reads them locally. |
| 23 | Terminal gate (E7): reported-checks gate, candidate binding, idempotent closure | local-this-repo | Mailbox terminal rules already enforce the shape (section 2); ORCH-05 hardens it (section 9 E7). Execution truth remains CI/master rerun (F8), not a new upstream primitive. |
| 24 | Supervisor process: provider verification in the supervisor, pinned absolute verifier paths, never reporter env/imported callback | local-this-repo | F6 contract requirement (sections 3, 7, 9 E7). This seam is also the #282 interim boundary (section 4 below). Gentle admission-gate *pattern* informs it; no Gentle code is imported (row 34). |
| 25 | Review gate (E8): distinct PEW-joined reviewer when an agent reviewer is used; provider-only path needs no second agent | local-this-repo | Scoped distinctness (invariant 8, F10/F11; section 9 E8). Depends on E3 (row 17), which depends on rows 6/13. No upstream slice of its own. |
| 26 | Closure authorization + override records + no-inline-fallback gate (E9) | local-this-repo | Exception authority is operator policy of this control plane (section 8; invariant 14 shape is a FUTURE mailbox field). Budget and CLOSED-reopen are excluded (F15/F14). |
| 27 | Turn-budget steer-then-abort dimension (steer once at limit, abort after grace) | upstream-PEW | Candidate upstream per ORCH-07 section 3.5 (tintinweb pattern, engine rejected); caps value would be local (ORCH-04). Slice U7, standalone. |
| 28 | Steering/cancel *semantics* (steer != preempt, ack != settled, cancel = abandoned, resume = new assignment) | reuse-installed | PEW `cancelTree` already cascades; the reusable artifact is the contract wording/discipline from Herdsman/tintinweb (ORCH-07 sections 3.4, 3.6), re-implemented at our mailbox seam. No Herdsman dependency (ORCH-07 section 4). |
| 29 | Async completion redelivery states for mailbox tasks (pending/delivered/redelivered-once) | local-this-repo | Gap is local (tasks stuck `WORKING`, COMPARISON G8; ORCH-07 section 3.7). Pattern (completion outbox) is studied, mechanism is built locally against mailbox records. |
| 30 | Session/task recovery reconciliation on restart (reconcile `WORKING` tasks against live evidence; explicit resume-vs-fail) | local-this-repo | PEW journal replay already covers runs upstream (reuse); mailbox *tasks* are not replayed here (ORCH-07 section 3.9). Local recovery semantics belong to ORCH-08/09 inputs, gate shape to ORCH-05. |
| 31 | Generic agent/run view read-model for native Pi TUI (run/agent/session/model/phase/budget fields from real events, bounded refresh) | upstream-PEW | ORCH-08 brief: "Generic agent views -> upstream". Slice U8; depends on U3 envelope identity so every displayed field has a producer. |
| 32 | Ticket/Herdr/mailbox TUI panels (ticket, worktree/branch, review state, blocker, dependencies) | local-this-repo | ORCH-08 brief: "Herdr/ticket-specific panels stay local". Fleet fields must come from this repo's records (ORCH-07 section 3.8 rule). |
| 33 | Herdr supervision as transport (tabs, liveness, pane existence) | local-this-repo | Herdr is our transport surface, not PEW core (section 8). Consumed locally; pane identity is a label and never authority (section 2 explicit non-owners). |
| 34 | Gentle admission gates + settled semantics (`agent_settled` terminal) as *patterns* | reuse-installed | ADR-001 section 3 adopts the studied mechanisms, not the package as delegator; `gentle-ai` delegation is outside the supported path. Pattern reuse only, no code transplant (see also section 5 license discipline). |
| 35 | Engram as terminal verifier (persistence receipt only) | reuse-installed | Required verifier on the terminal critical path, owns no state row (section 2 F1). ORCH-05 may propose decoupling `memory` from `verified`; until then an outage blocks READY/CLOSED (invariant 12). |
| 36 | Herdsman fleet (Chief/Manager/Lead, `delegate_*`, `integrate_branch`, `remove_worktree` actors, peer federation) as co-scheduler/integration actor | external-home-tab-changes-forbidden | Reject as dependency/co-scheduler (ORCH-07 section 4; #192 boundary). Allowed only as outer interactive layer or separate-repo benchmark; participation of a Herdsman-managed Lead in a run is governed by `docs/pi-herdsman-boundary.md` (outer-conversation/no-run-role conditions, no control calls against run-owned resources while active), not by an unconditional exclusion here. |
| 37 | tintinweb / subagentura engines, cron scheduling, and their UIs beside PEW+Herdr | external-home-tab-changes-forbidden | Reject as co-scheduler/co-install (ORCH-07 section 4: exact `workflow` tool-name collision; tintinweb itself stands down beside PEW). Cron has no adoption decision and no PEW equivalent; not imported here. |
| 38 | Taskbus as scheduler/source of truth; Taskbus in-process attribution transplant | external-home-tab-changes-forbidden | ORCH-06 verdict path: adapter only if justified, never a competing scheduler; in-process attribution does not transfer to separate Pi sessions/panes (ORCH-07 section 4). |
| 39 | Taskbus-revisit hook (future read-only projection of run/task records, if ORCH-06 is ever revisited) | local-this-repo | Dormant by design: **no hook is built now**. The only admissible future shape is a local, read-only adapter owned here, triggered by a new ticket with its own dedup/recovery evidence; nothing in PEW is needed or proposed for it. |
| 40 | Pane/tab identity as ownership or provenance authority (Herdr labels, env hints such as depth hints) | external-home-tab-changes-forbidden | Explicitly never authority (section 2; ORCH-07 section 3.1 records-over-hints). Depth/ownership are recomputed from durable records; a label or env var that disagrees is refused locally (row 9/17). |

Rows that need code before #288 remaining work can finish: 6, 9, 11, 13, 15-26
(gates and joins, mostly local), 24 (supervisor), and 5 (already sliced as
#409). Rows 31-32 (TUI) belong to ORCH-08, not to #288.

## 3. Ordered upstream slice list

Sizing precedent (#408, #409 as verified in section 0): one concern per PR,
about 4 files, roughly 80-155 added lines including tests, no dependency
upgrades bundled, unrelated findings disclosed in the PR body instead of
fixed. Estimates below are added lines including tests, in that style. Every
slice must first search existing upstream issues/PRs (the #408/#409 bodies
model this) and must not be filed without that check recorded.

| Order | Slice (proposed PR title) | Files touched (guess) | Est. lines | Depends on | Unblocks |
|---|---|---|---|---|---|
| U0 | `fix(cli): establish extension provenance by loader identity, not declared source` — **already open as #409** | `packages/core/src/registry.ts`, `packages/cli/src/cli.ts`, 2 test files (actual #409 diff) | 155 (actual) | — | #282 closure path; trust input to E3 role stamp (row 6/17). #288 does **not** hard-depend on it (section 4). |
| U1 | `feat(core): persist resolved role name on the agent record at preparation` (**conditional**: only if the F17 one-run probe of the local settings-stamp fails) | `types` (agent record), preparation/agent-execution, store/snapshot, tests | 120-200 | Probe result; U0 for stamp trust | E3 role join (admission binding family E1/E2/E4 is local, but E3 cannot stamp agent->session->role without a persisted role) and therefore E8 distinct-reviewer. If the probe passes, U1 is deleted and row 6 flips owner. |
| U2 | `feat(core): enforce a configurable nesting-depth limit recomputed from the structural path` | config/types, preparation or launch path, tests | 150-250 | — (independent of U1; order is review focus, not a technical dependency) | E3 depth check. Typed refusal codes mirror the studied `agent_depth_*` shape (ORCH-07 section 3.1) without importing Herdsman. Value stays local (row 10). |
| U3 | `feat(core): stamp event identity and producer on emitted workflow events` | event types, emission sites, tests | 100-180 | — | E3/E5/E8 joins (trajectory join family): a join can cite producer + event id instead of free text (section 6 envelope). Also prerequisite for U8. |
| U4 | `feat(core): index trajectory records by run, agent and session` | trajectory module, store/types, tests | 120-220 | U3 not required technically; filed after U3 so the index can key on stamped identity | E3/E5/E8 trajectory join: local gates can resolve task -> run -> agent -> session -> trajectory without scanning or trusting worker claims. No new store, no new retention policy. |
| U5 | **DELETED per oracle audit** — `fix(core): surface budget authority and version on the run snapshot` does not exist as a gap: `RunRecord` already persists `budget`, `budgetVersion`, `usage`, `budgetEvents` and `formatBudgetStatus` formats them (PEW 6.4.0). E6 work is local reading + demotion (row 22); at most an upstream test fixture. | — | — | — | E6 readability for #288 is satisfied locally; filing U5 as originally drafted would ask upstream to surface what upstream already surfaces. |
| U6 | **DEMOTED to audit, not a slice** (per oracle audit): #409's `source = provenSource` already covers preparation-hook ownership. Remaining work is a `provenSource`-consumer audit of the #409 patch; a residual trust consumer, if any, becomes an audit-driven follow-up. Originally drafted as `fix(core): stop trusting declared source for preparation-hook ownership`. | audit only | — | U0 (#409) | E3 stamp trust (ADR-001 sections 2, 9): no slice is proposed until the audit names a concrete uncovered call site. |
| U7 | `feat(core): add a turn-budget dimension with steer-then-abort` | budget types, agent execution, tests | 150-250 | — | **Standalone** (ORCH-07 section 3.5 candidate). Does not unblock #288 remaining work; filed only if ORCH-04 later wants a turn dimension beside tokens/cost/duration. |
| U8 | `feat(core): expose a generic agent/run read model for native views` (**conditional**: only for itemised ORCH-08 field gaps a field-gap audit actually finds; PEW 6.4.0 already ships generic run/agent views — host-view formatter/dashboard and trajectory UI) | read-model/types, view/query surface, tests | 150-300 | — (not U3; the U3->U8 dependency is a false chain per oracle audit) | **Standalone** for ORCH-08 (row 31). Generic part only; ticket/Herdr panels stay local (row 32). |
| U9 | `docs: ship the LICENSE file declared in package.json` (**ask, not a unilateral PR**: maintainer confirms the license text first) | `LICENSE` only (+ package metadata check) | ~20 | Maintainer confirmation | Standalone; unblocks nothing technical. Tracked as a sub-item in section 5. If the maintainer prefers to choose the license themselves, this becomes an upstream issue, not our PR. |

Filing order rationale: U0 exists; U1 is probe-gated and must not be written
before the probe; U2-U4 are the E3/E5/E8 join substrate and are independent
enough to review in any order after U0; U5 is deleted (budget state already persisted and formatted upstream; E6 reads it locally); U8 is conditional on itemised ORCH-08 field gaps only;
U6 is demoted to an audit (not a slice) because #409 already covers preparation-hook ownership; U7/U8 are standalone and
must not be bundled into the #288-critical chain to make a PR look bigger.

## 4. #282 disposition recommendation

Verified 2026-12-11: local #282 is OPEN, upstream #409 is OPEN with no
reviews and a failing `check` job whose disclosed failure mode on the sibling
PR #408 is pre-existing `npm audit` dependency state, not these diffs.

Recommendation: **keep #409 as the upstream track; do not fork, do not vendor
a local copy of the fix, and do not re-implement stack attribution locally.**
The local boundary while #409 is pending is exactly the supervisor seam that
ADR-001 already requires for other reasons (F6), so upstream merge later
needs no local rewrite:

1. **Stays local meanwhile (supervisor seam, row 24):** provider verification
   runs in the supervisor process with pinned absolute verifier paths; never
   from reporter env (`ORCH_*_VERIFY_COMMAND`) and never via an imported
   `providerVerifier` callback. Mailbox transitions verify from durable
   records (PEW journal, Git objects, mailbox transitions written by the
   supervisor), per ADR-001 sections 3 and 7. This is true with or without
   #409.
2. **Stays local meanwhile (mailbox binding):** admission binding (rows
   15-17) binds task -> run/agent/session/worktree from PEW-stamped records
   and fails closed (BLOCKED/unverified) when a join cannot be made. Until
   #409 lands, any join that would have to trust a declared `source` string
   is treated as unverifiable, never as proven — the same fail-closed rule
   as invariant 12.
3. **Exact local boundary (what must not exist locally):** no local copy of
   PEW registry/CLI code, no patched `node_modules` step in any install path,
   no local re-implementation of `provenSource`/stack attribution, and no
   local gate keyed on a declared `source`. Local code may *consume* a
   `provenSource` field when a released PEW ships it; until then it must not
   need it. That is the whole seam: **records in, verdicts local, provenance
   stamped only by the component that acted.**
4. **Closure condition (unchanged from #282's own comment):** #282 closes
   only when #409 merges upstream, a release including it exists, the pinned
   local PEW version contains it, and an installed-version check proves the
   spoof fixtures fail. ORCH-05 (#288) must not hard-depend on U0; #298
   revisits rows 5-6/17 once #409's landed shape is known.

## 5. License constraint handling

Verified facts (ADR-001 section 8, rechecked here): installed
`pi-extensible-workflows@6.4.0` declares `"license": "MIT"` in
`package.json` but ships **no `LICENSE` file** (installed root listing and
GitHub contents/license API both confirm absence; repo license is `null`).
No broader legal claim is made in this draft.

What this forbids locally, until upstream ships the file:

- Copying or vendoring PEW source (or substantial fragments of it) into this
  repository, including "temporary" copies for patching #282-class bugs.
- Shipping a locally patched PEW build as part of this repo's install path.
- Treating the `package.json` MIT string alone as permission to redistribute
  copied source. (This is a working constraint, not legal advice.)

What remains allowed:

- Depending on PEW as a package and using its public API/subpath exports
  (ADR-001 section 8 working constraint).
- Reading/studying upstream source to write contracts, tests against public
  behaviour, and upstream PRs.
- Opening upstream PRs/issues to `vekexasia/pi-extensible-workflows` (the
  #408/#409 pattern), where the change lands under upstream's own terms.

Tracked sub-item (slice U9): ask upstream to ship the `LICENSE` file matching
the declared MIT license — as a maintainer-confirmed addition, not an assumed
text. The same check applies to `pi-ext-roles`: ADR-001 left its `LICENSE`
presence UNVERIFIED; this draft verified a `LICENSE` file exists in the
installed 0.2.1 package, but its text was not audited here and no copying from
it is proposed regardless.

## 6. Decision points for the operator

Plain questions; each recommendation is mine, the cost of being wrong is
stated so the ratification is informed.

### Decision 1 — How much enforcement do we push upstream, versus accepting the local supervisor boundary?

> Push the generic primitives upstream (role persistence if the probe fails,
> depth limit, event/trajectory identity, budget readability, provenance) and
> keep only the joins and policy local — or accept a thicker local supervisor
> that treats more upstream records as advisory claims?

- **Recommendation:** push primitives upstream (slices U0-U4 as conditioned, U6 as audit only,
  above), keep every *join* and every *policy value* local. This is ADR-001's
  own split (sections 8-9) and keeps a future PEW release from silently
  changing what our gates mean.
- **Cost of being wrong:** if we over-push, we wait on upstream review for
  gates #288 needs now, and a refused slice (e.g. depth) leaves E3 with a
  local-only hole; if we under-push, the local supervisor becomes a thick
  second runtime that must be re-audited against every PEW release and quietly
  accumulates the forgeable-declared-string patterns #282 exists to remove.

### Decision 2 — If upstream stalls on #409, do we fork, or wait with the local boundary?

> If #409 (or its successors) sits unreviewed, do we maintain a fork of PEW,
> or stay on released upstream plus the local supervisor boundary in section 4?

- **Recommendation:** no fork. Stay on released upstream versions, keep the
  section-4 boundary (which needs no upstream change to be safe against
  *accidental/declarative* spoofing), and re-file/nudge upstream slices one
  concern at a time. A fork is revisited only if a *specific* #288-blocking
  primitive is refused or unreviewed **and** the local boundary cannot cover
  it — that is a #298 decision with evidence, not a standing posture.
- **Cost of being wrong:** waiting too long leaves the declared-source trust
  path present in the installed CLI longer than ideal (mitigated locally by
  fail-closed joins, never eliminated); forking too early saddles this repo
  with rebasing a foreign runtime forever, splits the installed-version story
  (which already has one unresolved version mismatch, section 0), and puts us
  in the position of redistributing code whose license file does not exist
  (section 5).

### Decision 3 — When do we ask upstream for the LICENSE file, and how hard?

> Ask now (before filing U1-U8), ask after #409 lands, or ask only when a
> slice actually needs us to touch distribution?

- **Recommendation:** ask now, as a tiny standalone sub-item (U9), framed as
  "your `package.json` already declares MIT; please ship the file" — and do
  not block U0-U6 on the answer. The ask costs one issue/comment; the
  constraint (no copying/vendoring) already binds us either way.
- **Cost of being wrong:** asking early and being ignored changes nothing
  operationally (we already behave as if copying is forbidden). *Not* asking
  risks discovering, at the moment a fork/patch becomes tempting under
  Decision 2 pressure, that the legal ground was never clarified — exactly
  when a rushed decision is most likely. Conversely, making it a hard
  precondition would let a missing text file veto unrelated safety slices.

## 7. Unknowns

Evidence available today, and what still needs grilling or a later ticket:

- **Maintainer responsiveness is unproven for the current pair.** As of
  2026-12-11, #408 and #409 have **zero reviews**; #408 has only the author's
  own CI-disclosure comment; both show a failing `check` job attributed (by
  the author) to pre-existing `npm audit` advisories in the base lockfile.
  Recent merged upstream PRs (e.g. #363, #361, #359 in Oct 2026) show the
  maintainer does merge external contributions, but nothing in #408/#409's
  state today proves a review timeline. Any slice plan that assumes a merge
  date is fiction; #298 must re-read upstream state.
- **F17 probe not run:** whether `pi-ext-roles` can stamp the resolved role
  into the persisted `PreparedAgentConfiguration` settings namespace is still
  UNVERIFIED (ADR-001 sections 2, 8, 9). Row 6 and slice U1 are conditional
  on it; ORCH-05 must run the one-run probe first.
- **Version mismatch (section 0):** brief-stated `pi-ext-roles` 0.6.0 /
  `gentle-pi` 0.1.67 versus installed 0.2.1 / 5.2.1. Which versions #202's
  reuse order actually pins, and whether anything quietly depends on features
  of the unstated versions, needs operator confirmation before any dependency
  change is proposed. No slice above assumes either number.
- **#409 residual:** stack attribution is forgeable by already-running
  in-process code (`Error.prepareStackTrace` tampering, demonstrated in
  #409's own review). Under ADR-001's cooperative-agent trust model this is
  disclosed, not blocking — but it must be re-stated at #298 if the threat
  model ever changes. A Pi loader-stamped per-factory identity would supersede
  it and is another repo's decision.
- **Trajectory surface:** PEW 6.4.0 ships trajectory records, but whether they
  are queryable by run/agent/session today (without U4) was not executed
  here; U4's size depends on that runtime check.
- **ORCH-08 field list is not final:** rows 31-32 follow the #291 brief
  (generic views upstream, Herdr/ticket panels local). Which generic fields
  survive the prototype decides whether U8 is one slice or none.
- **Taskbus revisit trigger:** row 39 is a deliberately empty hook. What
  evidence (dedup failure, recovery gap) would justify reopening ORCH-06 is
  a grilling question, not answered here.
- **Engram decoupling:** whether `memory` stays on the `verified` condition
  (invariant 12 outage semantics) is an ORCH-05 proposal, not decided by
  this split (row 35).

## 8. Hand-off

- Ratification of Decisions 1-3 (section 6) turns this draft into the
  preliminary half of #294's acceptance criteria: ownership table (section 2),
  ordered slice list (section 3), per-slice upstream/fork posture (Decision 2
  plus section 3 conditions).
- Final confirmation remains #298, after ORCH-05 (#288): every row above is
  re-judged against enforcement evidence, upstream merge/refusal state, the
  F17 probe result, and the unresolved installed-version mismatch.

## Oracle challenge (independent)

- Date: 2026-12-11. Scope: attack on the draft above only; this appendix is
  the only edit. Evidence rechecked here: this draft and ADR-001 in full;
  installed `pi-extensible-workflows@6.4.0`, `gentle-pi@5.2.1` and
  `@piewf/pi-ext-roles@0.2.1` under `~/.pi/agent/npm/node_modules/`
  (package.json, `src`/`dist` types, host-view, budget, trajectory, registry,
  agent-execution); `gh api` REST for upstream PRs #408/#409 (state,
  additions/deletions, changed files, #409 patch) and for
  `repos/vekexasia/pi-extensible-workflows/contents` + `/license`.

### Verdict per section

| Draft section | Verdict | One-line reason |
|---|---|---|
| 0. Evidence snapshot | REVISE | #408/#409 and installed versions are right; the consequence drawn (slices may assume them) is too strong, and two "unknowns" are already answerable from installed source (see S2/S7). |
| 1. Boundary rule | REVISE | Rule 1 conflates persistence host with semantic owner; it misassigns rows 6 and 9. |
| 2. Ownership table | REVISE | Core local/upstream split is sound, but rows 6, 9, 11, 13, 22/31 and 34 are wrong, duplicated, or lumped (below). |
| 3. Slice list and order | REVISE | U5 does not exist as a gap; U6 is mostly already inside #409; U3->U4->U8 is a false dependency chain; five estimates exceed the precedent the draft itself sets, and back the critical path onto non-blocking slices. |
| 4. #282 disposition | CONFIRM (wording fix) | No fork / no vendor / no local re-implementation is correct. One sentence overclaims what the local boundary mitigates. |
| 5. License | REVISE | Facts right (no LICENSE anywhere upstream-visible), remedy wrong-sized: unspecified location in a workspaces monorepo, and a legal conclusion stated as policy. |
| 6. Decision points | REVISE | Each decision is two or three decisions mashed together, with the recommendation doing the deciding inside the question. Rewritten list below. |
| 7. Unknowns | REVISE | Missing the unknowns that actually gate the slices: field-gap audit vs installed host-view/budget/trajectory, depth definition, #409 residual consumers, published-package LICENSE location/holder. |
| 8. Hand-off | REVISE | Ratifying section 6 as written would ratify the flawed slice order; #298 checklist needs the audits named below added first. |

### (1) Rows PEW cannot host as specified without redesign

- **Row 6 / U1 (role on `AgentRecord`) — REVISE the owner shape. CONFIRM the probe gate.**
  Evidence: role resolution lives in a *separate* package, `@piewf/pi-ext-roles`
  (`registerWorkflowRoles`, `ResolvedRole` with optional `name`,
  `dist/workflow.d.ts:55`, `dist/roles.d.ts:46-47`), and PEW persists the hook
  output generically: `PreparedAgentConfiguration` (incl. `settings`) is saved
  via `store.saveAgentConfiguration` into `LaunchSnapshot.agentConfigurations`
  (installed `agent-execution.ts` save site; `store.ts:164`). Putting a
  role-semantic field on PEW's `AgentRecord` couples PEW core to pi-ext-roles'
  vocabulary. If the probe fails, the hostable upstream shape is generic
  preparation/hook-output metadata persisted by PEW, with `role` semantics
  staying in pi-ext-roles. The draft's trust worry is also misfiled: what
  remains unproven is *hook ownership* (#409 territory, below), not persistence.
- **Row 9 / U2 (depth-cap primitive, launch-time) — REVISE to optional.**
  ADR-001 invariant 6 defines depth *recomputed at verification* from
  `structuralPath`/`parentId`; PEW's `structuralPath` is a call-site/occurrence
  path (`execution.ts` identity construction), while PEW's own trajectory UI
  computes depth by walking `parentId` — two different definitions the draft
  never reconciles. A launch-time PEW cap also cannot bind spawns that bypass
  PEW launch (Herdr/gentle subagents), so it can never be the authority for
  this control plane; the local E3 recompute is. U2 is defence-in-depth, not an
  E3 unblocker. It also needs a settings decision the draft hides: a new
  `WorkflowSettings` key touches the closed settings allow-set
  (`settings.ts` `parseSettings`), types, sources and decoders — not a
  150-250-line afterthought, and global-setting vs per-launch value is undecided.
- **Row 13 / U4 (trajectory index) — REVISE: conflates two different things.**
  Installed `trajectory/src/index.ts` already resolves transcripts by
  `runId`+`agentId` and by `subagentId`, with a
  `TrajectorySubagentSessionResolver` (`src/trajectory.ts:89`) and
  `TrajectoryTranscriptRequest {runId, agentId, subagentId}`. What does not
  exist is a *durable, auditable* run->agent->session->trajectory index over
  closed runs: trajectory is a live publisher + transcript loader
  (`loadTrajectoryRuns`, `runTranscripts`), subject to retention. Option (a)
  expose/use the live query: small, maybe local consumption only. Option (b)
  durable index + retention policy: a redesign, far past 120-220 lines. The
  draft must pick one before filing or pricing U4.
- **Row 27 / U7 (turn-budget dimension) — REVISE: hostable only as a redesign.**
  `BUDGET_DIMENSIONS` is a closed 4-member const (`types.d.ts:73`);
  `WorkflowBudgetUsage`, strict persisted-run decoders, soft/hard evaluation,
  `BudgetApprovalRequest`/`workflow_resume`, and host-view budget formatting
  all key off that set. A fifth dimension is a cross-cutting change, and
  "turn" has no single counter: `AgentRecord.turn` is a persistent-handle turn
  count, transports differ (local/herdr handoff), and the existing soft-limit
  mechanism already injects a one-shot steer instruction per agent
  (`budget.ts` `WorkflowBudgetRuntime.instruction`, `#injected` set). Semantics
  (per-agent vs per-run, which transport counts) must exist before a slice can
  be sized; today U7 is a guess.
- **Row 11 / U3 (event identity) — CONFIRM hostable, REVISE value/dependency.**
  Emission is centralised: one `#publish` builds `WorkflowEventBase` at a
  single site (`host-runtime.ts`), so an `eventId` is technically trivial. But
  a constant `producer: "piworkflow-runtime"` adds no trust (every PEW event
  is PEW's by construction; the files remain shell-writable per ADR-001 F5),
  journal replay already keys events by `(runId, structuralPath, attempt)`,
  and persisted `RunRecord.events` are a different shape
  (`WorkflowRunEvent {type, message, timestamp}`) the draft never mentions.
  If done at all: optional field, standalone, unblocking nothing.

### (2) Slices too big, wrongly ordered, or inverted

- **Precedent misread.** #408 is +80/-4 and #409 +155/-19 (REST-verified,
  both open, `merged_at: null`, zero reviews), but they are small because each
  is a *single-site* change (one validation helper + two call sites; one
  registry attribution walk + one CLI gate). Draft estimates U1 120-200,
  U2 150-250, U4 120-220, U7 150-250, U8 150-300 lines exceed that precedent
  while touching strict decoders (`decodePersistedRun` rejects the whole
  record on invalid fields, legacy paths included). Anything past ~155 lines
  is not "in that style"; split it or drop it from the critical list.
- **U6 is inverted/mostly already done.** The #409 patch (read in full here)
  already repopulates preparation-hook ownership with proven identity:
  hooks are registered with `source: provenSource` in `registry.ts`, which is
  exactly the field the host-path ownership check in `agent-execution.ts`
  (`hooks.flatMap(({optionsSchema, source}) ...)`) consumes. So "stop trusting
  declared source for preparation-hook ownership" lands *with* #409, not as a
  later 60-120-line slice. What remains is an audit (catalog `functionSources`
  and `registrations().source` are declared metadata by design; *setup* hooks
  carry no source in either version) and, only if a trust consumer survives
  the audit, a rename/small fix. Sequencing U6 after U0 as a feature both
  double-counts #409 and risks closing #282 on a merge whose host path was
  never re-checked.
- **U3 -> U4 -> U8 is a false chain.** U4 does not need U3 (trajectory
  requests already key on run/agent/subagent, above) and U8 does not need U3
  (a read model over `PersistedRun` + snapshot — the shape host-view already
  formats — needs no event identity). The chain inflates the #288-critical
  path with presentation work.
- **U1 before the probe inverts the draft's own rule.** The probe is a local
  one-run check that the persisted `settings` namespace already makes
  architecturally plausible (above). It is step zero, not a filing precondition
  buried in a conditional slice listed first among features.
- **U2 and U5 do not unblock #288.** E3 recomputes depth locally (ADR-001
  invariant 6); E6 reads budget state that already exists (next bullet).
  Putting them on the critical path makes local gates wait for unmerged
  upstream niceties.

### (3) Local assignments duplicating what installed Gentle/PEW already provides

- **U5 / row 22: delete the upstream slice; the gap does not exist.**
  `RunRecord` already persists `budget`, `budgetVersion`, `usage` and
  `budgetEvents: readonly BudgetEvent[]` (`types.d.ts:455-461`), decoded with
  legacy tolerance (`decoders.ts` budget-event/run decoders); each
  `BudgetEvent` carries `budgetVersion`, `dimensions`, `usage`, `limits`,
  `previous`/`proposed`, `proposalId`. Installed host-view even formats it:
  `formatBudgetStatus(run: Pick<PersistedRun, "budget"|"budgetVersion"|"usage"|"budgetEvents">)`.
  E6's remaining work is local (read these fields, demote the mailbox echo),
  plus at most an upstream test fixture. Filing U5 as filed would ask
  upstream to surface what upstream already surfaces.
- **U8 / row 31 duplicates installed PEW views.** PEW 6.4.0 already ships
  generic run/agent views: `host-view.ts` (~990 lines: progress formatting,
  navigator dashboard/run, agent detail), the trajectory web UI, and
  `agents-workspace.ts` (~1330 lines), plus a background widget. Row 31 as
  written would rebuild a presentation layer that exists. The only honest
  upstream residue is a field-by-field gap list against
  `formatNavigatorRun(PersistedRun, snapshot)` from the ORCH-08 prototype;
  ticket/Herdr joins (row 32) are local additions over that data.
- **Row 34 lumps three different Gentle relationships; split it.**
  (a) Gentle *delegation/admission runtime*: outside the supported path here
  (installation settings disable it) — pattern-only, CONFIRM.
  (b) Gentle *review-provider attestation*: runtime reuse that already exists
  on the mailbox terminal path (ADR-001 E7) — `reuse-installed`, not pattern.
  (c) *Settled semantics*: already provided below us — Pi's `agent_settled`
  event (gentle-pi consumes it) and PEW's settled agent-state set; row 28's
  discipline should consume, not re-derive. Installed `gentle-pi@5.2.1` also
  ships `lib/bounded-writer-admission.ts` and `lib/verifier-admission.ts`:
  studying those files is legitimate pattern reuse, but the draft should say
  the local supervisor gate is *new local code informed by* them, not imply
  the pattern is abstractly "Gentle Shell" folklore.
- **Row 6 duplication (see (1))**: persisting role in PEW core duplicates the
  already-persisted preparation `settings` channel that pi-ext-roles writes.

### (4) Decision points: mashed decisions and hidden bias

- **Decision 1** bundles (i) which primitives go upstream, (ii) whether local
  gates wait for them, and (iii) the fork question (Decision 2). Its
  recommendation ("push primitives upstream ... keeps a future PEW release
  from silently changing what our gates mean") asserts a benefit upstream
  fields do not guarantee — upstream semantics change too — and re-opens a
  split ADR-001 already preliminarily decided. With U5 nonexistent and U2/U3
  non-blocking, "push U0-U6" now means push at most two real things.
- **Decision 2** bundles fork-vs-wait with nudge cadence, and its trigger
  ("specific #288-blocking primitive refused AND local boundary cannot cover")
  is unfireable as written once U2/U3/U5 are shown non-blocking: the wording
  pre-decides "wait forever" while sounding conditional.
- **Decision 3** bundles timing, hard-block-vs-parallel, and framing, and
  prices the ask at "one issue/comment". The real cost is maintainer legal
  authorship (holder + text, below); "ask now" smuggles in the conclusion
  that maintainer attention is free and the answer unimportant.

Rewritten decision list (questions only; any recommendation must be stated
separately and cannot ride inside the question text):

1. Probe outcome: does the F17 one-run probe prove the pi-ext-roles settings
   stamp persisted in `LaunchSnapshot.agentConfigurations`? If yes, is row 6
   closed as reuse-installed with no upstream slice? If no, is the upstream
   ask generic preparation metadata (PEW-hostable) rather than a `role` field?
2. Field-gap audit: against installed `PersistedRun`/`BudgetEvent`,
   host-view formatters and trajectory requests, which specific fields are
   actually missing for E3/E5/E6/E8? (Expected answer today: none for E6;
   the rest itemised, each with its consumer gate.)
3. #409 scope: after auditing provenSource consumers in the #409 patch
   (preparation hooks covered; setup hooks carry no source; catalog metadata
   declared by design), amend #409 pre-merge or file a follow-up — and who
   decides, operator or maintainer?
4. Fork trigger: what exact, dated evidence (unmerged duration, refusal, or a
   named gate that local boundaries demonstrably cannot cover) would justify
   a fork, and what is the review date if #409 is still unmerged then?
5. License ask: maintainer supplies holder + MIT text for the *published
   packages* (next section), verified by a pack listing — parallel to slices
   or blocking, decided as its own question, not bundled with slice timing.
6. Depth semantics: is depth for any future launch cap the `parentId` chain
   (trajectory UI definition) or the `structuralPath` call-site path —
   decided before U2 is written, whoever owns it.

### (5) License section accuracy

- CONFIRM the facts: `gh api .../contents` root listing has no `LICENSE*`;
  `gh api .../license` returns 404; repo `license: null`; installed
  `pi-extensible-workflows@6.4.0` root has no LICENSE file.
- REVISE the remedy (U9). Upstream is an npm-workspaces monorepo: the root
  `package.json` is `private: true` ("pi-extensible-workflows-workspace"),
  and the published `pi-extensible-workflows@6.4.0` is `packages/core`
  (license MIT, `files[]` with no LICENSE). A repo-root LICENSE fixes GitHub
  detection but not the npm tarball; the file must land in `packages/core/`
  (and the operator must decide about the `@piewf/cli` package, also MIT by
  declaration), proven by `npm pack --dry-run` output, not by GitHub's
  license badge. The copyright holder name/year is the maintainer's to
  supply — the draft correctly says "ask", but U9's "~20 lines, LICENSE
  only" hides both the location decision and the holder.
- REVISE the legal framing. Section 5 simultaneously says "no broader legal
  claim" and lists what the absence "forbids", including not treating the
  declared MIT in `package.json` as permission. The no-copy/no-vendor rule
  is a sound *operator policy* (CONFIRM it as policy); as a legal conclusion
  it overclaims — an SPDX `license: MIT` declaration is the operative grant
  in npm practice, and a missing file is a provenance/hygiene defect, not
  the absence of a license. State it as chosen risk posture.
- CONFIRM + complete the comparison: installed `@piewf/pi-ext-roles@0.2.1`
  ships `LICENSE` (MIT, (c) 2026 Andrea Baccega) and `gentle-pi@5.2.1` ships
  `LICENSE` (MIT) — presence now verified for both; no copying from either is
  proposed, and neither text was audited beyond holder/license identification.

### Agreed items (no change)

Rows 1-5, 7, 8, 10, 12, 14-26 (except as noted), 29, 30, 32, 33, 36-40;
the no-fork/no-vendor/no-local-reimplementation disposition for #282 and
its four-part closure condition; fail-closed local joins while #409 is
pending; the precedent that unrelated findings are disclosed, not bundled
(#408 CI audit, #409 `prepareStackTrace` residual — both still accurately
described); maintainer responsiveness unproven (#408: 1 comment, #409: 0
comments, 0 reviews, both open over `main`).

### Revised slice order

0. Local, no filing: F17 probe; provenSource-consumer audit of the #409 patch;
   field-gap audit vs installed budget/host-view/trajectory (kills or sizes
   U4/U5/U8 honestly).
1. U0 = #409 as-is (preparation-hook provenance already included), plus at
   most an audit-driven follow-up for any residual trust consumer.
2. Local E1-E7 in #288 over existing persisted fields — no upstream wait.
3. Only if the probe fails: generic preparation-metadata persistence
   upstream (not a `role` field), split to precedent size.
4. Standalone/optional, in any order, none gating #288: U3 eventId
   (optional field), U2 launch-time depth cap (after Decision 6 above),
   U4 only for a gap the audit actually finds, U7 only after ORCH-04 defines
   turn semantics, U8 only for itemised ORCH-08 field gaps.
- Deleted: U5 (already persisted/formatted). Demoted: U6 (audit, not slice).
  Parallel track, not a slice position: license ask for `packages/core/`
  with pack verification.

## Ratification (2026-12-11)

Operator instruction: complete the map ticket by ticket; the three
recommendations below are adopted as defaults (operator may override any
of them at any time; #298 revisits all of this after enforcement findings).

1. **Fork trigger:** no fork now. Review date 2027-01-10: if upstream #409
   is still unmerged then, or a named #288 gate is demonstrably not
   coverable by the local supervisor boundary, the fork question reopens
   with that evidence.
2. **License ask:** parallel, non-blocking. Maintainer supplies holder +
   MIT text for the published packages (`packages/core/LICENSE` first,
   `@piewf/cli` decided by maintainer), verified by `npm pack` listing.
   The no-copy/no-vendor rule stands as operator policy meanwhile.
3. **#409 scope:** audit `provenSource` consumers of the #409 patch first;
   any residual trust consumer becomes a separate follow-up slice, not an
   amendment bundled into #409. Filing decision on audit evidence.

Local audits feeding #298 (not operator decisions): F17 settings-stamp
probe, field-gap audit vs installed PersistedRun/budget/host-view, depth
semantics (parentId chain vs structuralPath) before any U2 slice.
