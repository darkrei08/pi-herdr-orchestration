# ORCH-07 delta: Herdsman and Pi Subagents interoperability (#290)

Scope: what issue #192 already decided about `boadij/pi-herdsman`, what the
ORCH-02 comparative audit adds on top of it (Herdsman, `tintinweb/pi-subagents`,
Taskbus group, plus the subagents group), and which mechanisms are worth
reusing locally without adopting a second scheduler. This file decides only
the delta. It does not re-decide the #192 boundary, install anything, or
enable any competing scheduler.

Evidence labels, used on every claim below:

- `[source-verified]` — read in source at the recorded SHA (audit files on
  `origin/research/workflow-first-orchestration` @ `91042a41`, or targeted
  re-reads in `/tmp` clones at the same SHAs for this delta).
- `[unproven]` — present in source or plausible, but no executed/runtime
  evidence in the audits or here. In particular, test-file counts quoted by
  the audits are presence signals only: no test suite was run by ORCH-02 or
  by this delta, so no count below is a passing-test claim.

Audited revisions (all `[source-verified]`):

| Repo | SHA | Package / license |
|---|---|---|
| `boadij/pi-herdsman` | `b737c1a880b998ea90799395c263bc27f826a912` | `pi-herdsman@0.58.6`, Apache-2.0 |
| `tintinweb/pi-subagents` | `3ebbb5ff04600191ed0ce5438a8a2836aca7b36f` | `@tintinweb/pi-subagents@0.26.3`, MIT |
| `lmn451/pi-subagentura` (context only) | `ab0b0a883c35b30c89bb1beb03e1833ece28a42d` | `pi-subagentura@4.5.2`, MIT |
| `Moonhalf383/pi-taskbus` (context only) | `d40e9b2a25d73dd143341a705faf77b1c34e09a7` | `pi-taskbus@0.1.4`, MIT |

The depth-1 clones made for this delta landed exactly on the Herdsman and
tintinweb SHAs above, so line citations below are at the audited revisions,
not at a moved default branch `[source-verified]`.

## 1. Delta vs #192

#192's recorded decision (boundary doc, `docs/pi-herdsman-boundary.md`):
verdict **adapt**; PiWorkflow is this repo's only delegation/execution
scheduler; the run-scoped mailbox under `<git-common-dir>/orchestrator/<run>/`
is the only control-plane record; Herdsman stays an external benchmark and an
optional outer interactive layer; package adoption is not required; one task
has exactly one execution owner, decided by assignment authority, not by pane
or agent labels; the boundary is an operator rule plus a selector-level
exclusion, not a hard interlock, and no live joint run has been exercised
`[source-verified]`.

| Topic | Already decided by #192 / boundary doc | Added by ORCH-02 audit | Genuinely still open |
|---|---|---|---|
| Scheduler ownership | PiWorkflow only; a Herdsman Lead must not be master/worker, accept a brief, write the mailbox, set `ORCH_RUN`/`ORCH_AGENT`/`ORCH_MASTER`, integrate branches, or re-delegate in-run work `[source-verified]` | Source confirms both stacks drive Herdr panes and would double-own tasks; Herdsman has **no DAG/typed-edge engine** at all, sequencing is the owning LLM awaiting results `[source-verified]` | Nothing about ownership itself. Open only as enforcement (ORCH-05) |
| Mailbox / run-id isolation | Separate stores by construction; Herdsman mailbox v5 at `~/.pi/agent/pi-herdsman/runtime/mailboxes-v5/<hash>/` with UUID `runId`; sharing an `ORCH_RUN` id is forbidden `[source-verified]` | Confirmed in source: root built in `extension/mailbox.ts:209`, non-UUID `runId` rejected at `extension/mailbox.ts:443`; **but one sentence of the doc is misattributed** (see §2.1) `[source-verified]` | Wording fix in the boundary doc (separate edit, not this file) |
| Forbidden-tool list | Names `stop_lead`, `stop_hierarchy`, `resume_work`, `steer_agent`, `interrupt_agent`, `integrate_branch` (`docs/pi-herdsman-boundary.md:38`) `[source-verified]` | Primary entry points are missing from the list; see §2.2 `[source-verified]` | Checklist rewrite from tool surface, not from examples |
| Worktree removal / integration | Absolute prohibition inside a run (`docs/pi-herdsman-boundary.md:35`) `[source-verified]` | Upstream is approval-gated, not absolute here; see §2.3 `[source-verified]` | None for policy; the doc should state it is stricter than upstream |
| Hierarchy shape | Lead / Manager / Chief named only in passing (`docs/pi-herdsman-boundary.md:37`) `[source-verified]` | Full shape is Chief (lease-held) → Manager → Lead → Agent → sub-Agent, plus peer Leads and remote federation (`peer-transport.ts`, `bin/peer-bridge` per audit) `[source-verified]` | Whether Chief/peer roles need explicit rows in the decision table |
| Ownership proof | "Holds a current `ProjectAssignment`"; labels never prove ownership `[source-verified]` | Re-derivation is stronger: ownership/depth are recomputed from durable records at every delegation/launch and env hints are distrusted (§3.1) `[source-verified]` | Porting the pattern into dispatch preflight (ORCH-05) |
| Cancellation / steering semantics | Forbidden tools named; no semantics stated `[source-verified]` | Cooperative-only: steer never preempts, interrupt ack ≠ settlement, `stop_agent` abandons (§3.4, §3.6) `[source-verified]` | Contract wording for any steering surface here (ORCH-03) |
| Pi subagents (tintinweb/subagentura) | Out of #192 scope `[source-verified]` | tintinweb is the only co-install-aware competitor (workflow stand-down); subagentura hard-collides on the exact `workflow` tool name; both are redundant beside PEW 6.4.0 as engines `[source-verified]` (runtime co-install `[unproven]`) | Collision detection as a preflight check (ORCH-05); cron and attachable panes have no PEW equivalent and no adoption decision yet |
| Live joint behaviour | Explicitly unverified (`docs/pi-herdsman-boundary.md:73`) `[source-verified]` | Still unverified; audits are source-only `[source-verified]` | A live Herdsman-installed runtime check, if anyone proposes a technical interlock |

## 2. Boundary-doc statements the audit found wrong or incomplete

### 2.1 Mailbox string attribution — wrong as placed `[source-verified]`

The boundary doc lists, among consequences of sharing a run id with Herdsman:
"throw `task mailbox collision` when task ids coincide. The mailbox raises
`task mailbox collision: <task> maps to a record for <previous task>`"
(`docs/pi-herdsman-boundary.md:55`).

That string does not exist in Herdsman source at `b737c1a` (targeted grep over
the clone: 0 hits). It is this repo's own string, raised in
`skills/pi-herdr-orchestrator/scripts/mailbox.mjs:747`. Sharing an id breaks
*this* mailbox's one-task-one-record invariant; Herdsman would simply run its
own fleet under a coincidentally equal UUID. Herdsman's own collision handling
is a reservation/label mechanism (`agent-controller.ts`, per audit §4). The
sentence is correct about our mailbox and misleading about Herdsman; the doc
should separate the two claims. Separately verified: no
`ORCH_RUN`/`ORCH_AGENT`/`orchestrator/` references exist in Herdsman non-test
source at this SHA, so the stores cannot collide by construction `[source-verified]`.

### 2.2 Forbidden-tool list is incomplete `[source-verified]`

The doc's list (`docs/pi-herdsman-boundary.md:38`, hedged with "such as") omits
run-affecting tools that exist at `b737c1a`: `delegate_agent`
(`extension/agent-controller.ts:9966`), `resume_agent`
(`extension/agent-controller.ts:10011`), `reply_agent`
(`extension/agent-controller.ts:10073`), `stop_agent`
(`extension/agent-controller.ts:10092`), `delegate_work`
(`extension/index.ts:2388`), `message_peer` (`extension/index.ts:2098,2812`),
`prepare_repository` (`extension/index.ts:2149`), `open_workspace`
(`extension/index.ts:2169`). The generic "start Herdsman Agents" prohibition
covers them in intent, but an operator checklist built from the named tools
alone would miss `delegate_agent`, the primary entry point. This extends the
doc; it does not contradict it.

### 2.3 `remove_worktree` gating — stricter here than upstream `[source-verified]`

Upstream, `remove_worktree` is allowed for explicitly requested actions: it
registers a pending approval unless the repo is in
`worktreeRemovalPreapprovedRepos` (`extension/index.ts:356` guidance;
`extension/config.ts:42,292`), and warns never to infer removal from
completion or inactivity. The boundary's flat "must not remove worktrees"
(`docs/pi-herdsman-boundary.md:35`) is a valid stricter policy for this repo,
but it is not Herdsman-enforced: an outer-layer operator could still approve a
removal. The doc's "operator rule, not a hard technical interlock" caveat
(`docs/pi-herdsman-boundary.md:73`) covers this in general; the removal case is
where source behaviour and boundary policy diverge most clearly.

### 2.4 Extensions the audit adds (subset, not wrong) `[source-verified]`

- Chief and peer/remote roles engage the same ownership conflict through tools
  the decision table does not enumerate (`list_peers` at
  `extension/index.ts:2789`).
- Ownership verification (`verifyAssignedLeadDefinition`,
  `extension/supervision.ts:142`; authority-locked `ProjectAssignment` writes,
  `extension/supervision.ts:3422-3429`) is stronger than "holds an assignment".
- Herdsman's stopping guarantees are cooperative-only, so its own `stop_*`
  tooling cannot be relied on to make the outer layer safe inside a run.

## 3. Mechanism reuse shortlist

Owner key: **PiWorkflow** = reusable runtime mechanism, candidate upstream per
#290's ownership split; **this repo** = mailbox/master/Herdr layer owned here;
**ORCH-03 / ORCH-05** = contract / enforcement inputs (§5).

### 3.1 Records-over-hints ownership and depth re-verification at launch `[source-verified]`

- Source: `boadij/pi-herdsman@b737c1a` `extension/agent-controller.ts:7703-7735`
  — at delegation time the durable ownership chain is recomputed
  (`durableAgentDepth`, `extension/agent-controller.ts:3225` onward); a
  `PI_HERDSMAN_DEPTH` hint that disagrees is refused with typed diagnostics
  `agent_depth_mismatch` / `agent_depth_unverifiable` /
  `agent_depth_limit_exceeded` (`extension/agent-controller.ts:879-881`); the
  limit is re-checked immediately before the agent starts
  (`extension/agent-controller.ts:8903-8906`).
- Maps onto: dispatch preflight before any PiWorkflow `agent(...)` launch.
  Durable source of truth here would be the run mailbox / `ownership.json`
  records, never env vars or pane labels. Owner here: **ORCH-05** (gate),
  reusable part candidate **PiWorkflow** upstream.
- Verify before adoption: runtime test that (a) a spoofed depth/env hint is
  refused with a typed diagnostic and no session created, (b) a launch whose
  limit changes between preflight and start is refused, (c) a correct launch
  passes. Audit test files exist for this (`extension/max-agent-depth.test.ts`)
  but were not run `[unproven]`.

### 3.2 Nested delegation bounds `[source-verified]`

- Source: Herdsman `maxAgentDepth` default 2 (`extension/config.ts:23`, `:55`),
  enforced as above; tintinweb `maxSubagentDepth` default 2, main=0
  (`tintinweb/pi-subagents@3ebbb5f` `src/nested-tools.ts:47`, block at
  `:243-249`).
- Maps onto: current stack has **no max-depth constant** (bounded only by
  concurrency + launch budget, per COMPARISON matrix) `[source-verified]`.
  Depth semantics differ (Herdsman root-started Agent = 1; tintinweb
  main = 0), so the contract must pick one counting rule. Owner: **ORCH-03**
  (field + counting rule, ORCH-04 supplies the value), enforcement
  **PiWorkflow / ORCH-05**.
- Verify before adoption: launches at depth limit−1 pass, at limit refused
  typed, and the child receives no delegation tool at the ceiling (Herdsman
  leaf scoping, `extension/agent-definitions.ts:988-989`) `[unproven]` until run.

### 3.3 Scoped nested-tool ownership (direct parent only) `[source-verified]`

- Source: tintinweb `src/nested-tools.ts:117-118` (`ownsRecord` requires
  `record.parentAgentId === parentAgentId`), applied to result/steer paths
  (`:423`, `:450`); records carry `parentAgentId`, `depth`, `rootSessionId`
  (`src/nested-tools.ts:68-71`). Herdsman equivalent: `reply_agent` answers
  only the exact pending `await_owner` question
  (`extension/agent-controller.ts:1113`).
- Maps onto: PiWorkflow already scopes by direct parent per the audit matrix
  (`agent-execution.ts:1545,1580` @ PEW a8c3e73) `[source-verified]`, so this
  is mostly contract explicitness here: mailbox ask/reply must bind the
  pending request, and only the recorded parent may steer/result it. Owner:
  **ORCH-03** contract, mailbox enforcement in **this repo**.
- Verify before adoption: child attempts to steer/read a sibling's or foreign
  record and is refused at runtime `[unproven]`; stale-request replies refused.

### 3.4 Mid-run steering semantics: steer ≠ preempt, ack ≠ settled `[source-verified]`

- Source: Herdsman `extension/agent-controller.ts:1112` ("steer_agent queues a
  cooperative correction … it does not preempt the current operation.
  interrupt_agent requests cancellation and replacement; acknowledgement is
  not proof of settlement or continuation"), restated at `:10900-10903` and
  `:10610`.
- Maps onto: any steering exposed through PiWorkflow/mailbox to the master.
  The portable artifact is the non-guarantee wording plus terminal-state
  discipline: an ack is a delivery state, never task closure. Owner:
  **ORCH-03** (states), implementation **PiWorkflow / this repo**.
- Verify before adoption: steer issued mid-tool-call is delivered only at a
  steering boundary; mailbox shows `acked` while task remains non-terminal
  `[unproven]` until a runtime check exists.

### 3.5 Steer-then-abort turn limit `[source-verified]` (benefit `[unproven]`)

- Source: tintinweb `src/agent-runner.ts:774-796` — steer once at `maxTurns`,
  hard-abort after grace turns; shared by spawn and resume (`:1420`).
- Maps onto: distinct from PiWorkflow's wall-clock `timeoutMs` /
  `budget_exhausted` terminal (audit matrix) `[source-verified]`. Candidate
  as a turn-budget dimension beside token/cost/duration budgets. Owner:
  **PiWorkflow** upstream candidate; caps value belongs to ORCH-04.
- Verify before adoption: synthetic agent overruns turns → exactly one steer,
  then abort, partial output preserved with status note (tintinweb
  `src/status-note.ts` pattern) `[unproven]`.

### 3.6 Cancellation cascade with abandon semantics `[source-verified]`

- Source: tintinweb parent-abort arming `src/agent-manager.ts:716-721` and
  owned-child cascade `:1119-1121`; Herdsman `stop_agent` "abandons this
  generation, including its applicable descendant cascade. A subsequent resume
  is a new bounded assignment, not automatic replay"
  (`extension/agent-controller.ts:10613`); `stop_hierarchy` `all` scope cannot
  confirm Chief exit (`extension/index.ts:385`).
- Maps onto: PiWorkflow `cancelTree` already cascades per audit matrix
  `[source-verified]`; the reusable part is the contract: cancelled =
  abandoned, never completed; resume is a new assignment, never silent replay;
  unconfirmed shutdown stays `unknown`, fail-closed. Owner: **ORCH-03**.
- Verify before adoption: cancel parent → descendants reach `cancelled`, none
  `completed`; lost/unreachable generation is not inferred complete
  `[unproven]` until failure-injected.

### 3.7 Async delegation + background completion redelivery `[source-verified]` in source, transfer `[unproven]`

- Source: Herdsman `delegate_agent` returns immediately, results arrive via
  mailbox/inbox (`extension/agent-controller.ts:9966`, audit §2); tintinweb
  background pool + mid-run `sendToBackground` (`src/agent-manager.ts:1286`)
  and a completion outbox that re-delivers undelivered results at turn end
  (`src/completion-outbox.ts:2-17`).
- Maps onto: PiWorkflow background runs + mailbox completion records here.
  The gap is not async execution (already default) but **redelivery**:
  COMPARISON G8 records mailbox tasks stuck `WORKING` with no automatic resume
  `[source-verified]`. Owner: **ORCH-03** names delivery states;
  implementation later (ORCH-05 gate only).
- Verify before adoption: master paused/killed while a worker completes →
  completion redelivered exactly once after restart, no duplicate execution
  `[unproven]`.

### 3.8 Fleet visibility from real records only `[source-verified]` in source, joined view `[unproven]`

- Source: Herdsman `list_agents` (`extension/agent-controller.ts:9806`),
  `list_peers` (`extension/index.ts:2789`), with unknown-identity fail-closed
  guidance (`extension/agent-controller.ts:1112`); tintinweb fleet/tree UI is
  audit-listed (`src/ui/*`).
- Maps onto: Herdr panes + mailbox status here; COMPARISON G7 (ORCH-08) notes
  no joined native-Pi view with cited event sources `[source-verified]`. This
  delta contributes only the rule: every displayed field needs a record/event
  source; stale/unknown is displayed as unknown, never as absent-or-done.
  Owner: **ORCH-08**, not ORCH-03/05 beyond event-source naming.
- Verify before adoption: each view field traced to a mailbox/PiWorkflow event
  in a live run `[unproven]`.

### 3.9 Session recovery: reconcile, then resume explicitly `[source-verified]` in source, here `[unproven]`

- Source: Herdsman `recoverRuntimes` (`extension/agent-controller.ts:6623`)
  re-matches mailboxes to agents by workspace/label/run/pane/session-path and
  fails on exact-match miss; `reconcilePendingStarts` (`:494`); tintinweb
  journal prefix replay refuses stranded resumes
  (`src/workflow/runtime.ts:639-653`).
- Maps onto: PiWorkflow journal replay already covers runs (audit matrix);
  mailbox **tasks** are not replayed here (G8) `[source-verified]`. Reusable
  pattern: on restart, reconcile each `WORKING` mailbox task against live
  session/pane evidence; reconcile-to-failed vs resume must be an explicit,
  recorded decision, not silent continuation. Owner: inputs to **ORCH-05**;
  full recovery semantics are ORCH-08/09 per COMPARISON G8/G9 `[source-verified]`.
- Verify before adoption: failure-injection (kill worker mid-task, restart
  master) → task reconciled to a named non-terminal or failed state, never
  completed by inference, never executed twice `[unproven]`.

### 3.10 Worktree placement: already here; reuse only cleanup discipline `[source-verified]`

- Source: tintinweb temp detached worktree, branch committed on completion,
  copy removed if unchanged (`src/worktree.ts:111-113`, `:121-141`); Herdsman
  `spawnPlacement` (default `"subtree"`, `extension/config.ts:56`) and Herdr
  worktree-group topology.
- Maps onto: placement is **already implemented here** and stricter —
  per-ticket isolated worktree from `origin/dev` via this repo's
  worktree-factory (audit matrix) `[source-verified]`. tintinweb's
  detached-temp-at-HEAD model conflicts with the dev-base policy and is not
  adopted. Only portable fragment: remove clean copies when nothing changed,
  never infer removal permission from completion (see §2.3). Owner: **this repo**
  (already), Herdr placement stays local per #290.
- Verify before adoption: none new; regression-check existing policy tests if
  cleanup discipline is added `[unproven]` for the fragment.

## 4. Explicit non-goals: do not adopt

| Mechanism | Verdict | Why |
|---|---|---|
| Herdsman fleet (Chief/Manager/Lead, `delegate_agent`/`delegate_work`) as co-scheduler in a run | **Reject here** `[source-verified]` | Directly violates the #192 boundary: one task, one execution owner; PiWorkflow is the only scheduler. Allowed only as outer layer / separate repo per boundary doc |
| Herdsman `integrate_branch` / `remove_worktree` as actors inside a run | **Reject here** `[source-verified]` | Merge/cleanup are master-session, explicit-authorization actions in this repo; a second integration actor is exactly what the boundary forbids (§2.3) |
| Peer Leads / remote federation (`message_peer`, peer bridge) | **Reject here; `[unproven]` generally** `[source-verified]` | Multiplies ownership ambiguity across fleets; no evidence it composes with a single-scheduler control plane |
| tintinweb `SubagentWorkflow` engine beside PEW | **Reject as co-scheduler** `[source-verified]` | Redundant second dynamic-workflow engine; tintinweb itself stands it down next to PEW's `workflow` (`src/workflow/collisions.ts:47-51`). Standalone use is a separate dependency decision, not this delta |
| subagentura `workflow` tool | **Reject co-install** `[source-verified]` | Exact tool-name collision with PEW; Pi registration is first-wins silent (audit §2), so one engine silently shadows the other |
| tintinweb cron scheduling | **Not adopted in this delta** `[unproven need]` | No PEW equivalent (audit), but scheduling launches timed work outside the run graph; needs its own ticket/owner decision, not a mechanism import |
| In-process-only isolation/attribution transplanted as-is (tintinweb `AsyncLocalStorage` child context; Taskbus in-process attribution) | **Reject as-is** `[source-verified]` | Here workers are separate Pi sessions/panes; in-process mechanisms do not transfer without a cross-session protocol (audit G5) |
| Herdsman/tintinweb UIs as supervision surface | **Reject beside Herdr+mailbox** `[source-verified]` | Duplicate inspection surfaces; fleet fields must come from this repo's records (§3.8) |

## 5. Feed-forward

### 5.1 Inputs to ORCH-03 (contract)

ORCH-03 should take from this delta, as named fields/states with a
machine-verifiable-vs-advisory decision per field (COMPARISON G1/G2)
`[source-verified]`:

1. Ownership record: assignment authority, direct parent, root,
   execution owner — sourced from durable records, never env/pane labels
   (§3.1, §3.3).
2. Depth: counting rule (pick Herdsman-style or tintinweb-style explicitly),
   limit field, and typed refusal codes mirroring `agent_depth_*` (§3.1, §3.2).
3. Steering states: `queued → delivered-at-boundary`, `ack ≠ settled/terminal`
   (§3.4); turn-limit steer-then-abort as an optional budget dimension (§3.5).
4. Cancellation terminal states: `cancelled/abandoned` distinct from
   `completed`; resume = new assignment; unconfirmed shutdown = `unknown` (§3.6).
5. Async delivery states for completions (pending/delivered/redelivered-once)
   so §3.7 has a contract to implement against.
6. Recovery reconciliation states for mailbox tasks on restart (§3.9).
7. Worktree placement record: per-ticket worktree + branch from the `dev`
   baseline, recorded at launch (§3.10).
8. Event-source requirement: every cross-process field (fleet view, ORCH-08)
   names its mailbox/PiWorkflow/Herdr event source or is cut (§3.8).

### 5.2 Inputs to ORCH-05 (enforcement)

ORCH-05 should take from this delta `[source-verified]` as patterns, all
currently prompt/selector-level here (COMPARISON G4):

1. Launch gate: re-derive owner + depth from durable mailbox/run records
   immediately before spawn; refuse typed on mismatch/unverifiable/over-limit;
   re-check the limit at start if config changed during preparation (§3.1, §3.2).
2. Preflight proof, not hook existence: closure rows must trace to a real
   workflow run + resolved role + recorded isolated worktree + direct-parent
   ownership match (§3.3) — the Herdsman definition-binding check
   (`extension/supervision.ts:142`) is the pattern.
3. Steering/cancel discipline: an ack never closes a task; cancel cascades to
   descendants and lands `abandoned`, with no automatic restart (§3.4, §3.6).
4. No-dual-scheduler check: detect a competing workflow tool / Herdsman
   registration in the session using tintinweb's exact-name stand-down logic
   as the checklist pattern (`src/workflow/collisions.ts:47-51`), instead of
   relying on the boundary doc's tool list (§2.2).
5. Worktree guard: removal/integration inside a run rejected regardless of any
   upstream approval state (§2.3); completion never implies removal permission.

Open items this delta deliberately does not settle: the numeric depth cap
(ORCH-04, needs ORCH-10 measurements), upstream-vs-local ownership of the
depth/steer mechanisms (ORCH-11), live joint Herdsman runtime behaviour, and
the boundary-doc wording fixes in §2 (separate edit with its own ticket).
All runtime-transfer claims above remain `[unproven]` until the listed
checks are executed.
