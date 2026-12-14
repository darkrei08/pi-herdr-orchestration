# Issue #254 - Design: per-project brain and looped agent pipeline on Engram and PiWorkflow

Status: historical-design (design for review, no code changes; ICM catalog 2026-12-13).
Repository: `pi-herdr-orchestration`.
Evidence base: integration branch `dev` at `7488838` (the branch where the run-budget work is merged).
Checkout note: this session's checkout is `feat/production-lifecycle-transport` at `a364282`; it predates the
run-budget merge, so `usage`/`budget` fields are cited from `dev`, not from the checkout. Every other citation
matches both.

## 1. Decision

Adopt the idea, not the code. The "per-project brain" is not a new database: it is the union of Engram
(cross-run project memory) and the mailbox plus graph supervisor (durable per-run records). The missing piece is
one bounded policy layer that turns a blocking finding into a bounded retry and records what was replayed versus
re-executed, plus a lesson record that Engram can store and the next round can read back.

Three decisions drive the design:

1. The loop is a policy over existing primitives, not a new engine. It emits the graph supervisor's existing
   `retry` action and the mailbox's existing `report`, and it keeps no new state file: the round counter is
   `node.retry_count`, the finding history is the mailbox `evidence_ref` chain, and the lesson store is Engram.
2. Lessons are advisory. They inform the fix stage; they never satisfy a check, a review, or a terminal state.
   The mailbox's candidate-bound evidence gate stays the only authority for `READY`/`CLOSED`.
3. PiWorkflow remains the only scheduler. The loop decides between stages; the workflow script runs them with
   `pipeline` and `parallel`.

## 2. Evidence base: the components that already carry run state, checks and usage

All line numbers are on `dev` (`7488838`) unless stated.

- Mailbox record - `skills/pi-herdr-orchestrator/scripts/mailbox.mjs`, `report()` at 820-1027. Carries per-task
  `state`, `lifecycle`, `seq`, `message_id`/`message_ids`, `checks`, `required_checks`, `evidence_ref`,
  `evidence_binding`, `pending_ask`, `risks`, `next`, `usage`, `run_budget`, `budget_block`, `identity`,
  `created_at`/`updated_at`.
- Mailbox persistence - same file: `runDir` 682-696, `fileFor` 697, `readEntry` 707-715, `persistEntry` 716-736.
  One JSON file per task under `<git-common-dir>/orchestrator/<run>/`, atomic directory lock, append-only
  `events.jsonl`.
- Usage accounting - same file: `resolveRunBudget` 587-608, `accumulateUsage` 610-638, `budgetExceeded` 640-653,
  `usageSummary` 655-661, applied in `report` at 931-940. Accumulates `agent_launches`, `tokens`, `cost_usd`,
  `wall_ms`, per-phase wall time and `last` deltas; `unknown` is never coerced to zero; a breach persists the
  report as `BLOCKED` with `budget_block`.
- Checks - same file, `report` 860-870 and 969-980. Checks merge by name, are dropped when the candidate changes,
  required checks persist across reports, and terminal states need an explicit `PASS` for every required check.
- Human override - same file: `ask` 1028-1083, `reply` 1084-1147. `pending_ask` forces `BLOCKED`; `reply` clears
  it and returns the task to `WORKING`.
- Liveness classification - same file: `classifyLiveness` 525-561, `classify` 563-565. Produces `OK`, `ASK`,
  `DECIDE`, `SILENT`, `STALE`, `NEEDS_HUMAN`, `GONE`, `NO_HERDR`; an identity mismatch is `DECIDE`, never `live`.
- Evidence gate - same file: `validateEvidenceBinding` 158-206, `parseEngramIdentity` 208-218,
  `verifyBindingChain` 486-524, `verifyExternalEvidence` 327-440, `validateStoredReviewEvidence` 442-484.
  Requires exact task/run/candidate binding for one `gga`/`gentle` review plus one `engram` memory observation;
  Engram is read with `engram export` at 403 and the identity is parsed at 419.
- Graph supervisor - `skills/pi-herdr-orchestrator/scripts/graph-supervisor.mjs`: `planGraph` 188-206,
  `budgetBlocked` 225-233, `recordTransition` 241-254, `stepGraphState` 256-336, retry at 322-330,
  `loadGraphState`/`saveGraphState` 363-394, `planSupervisorRecovery` 473-540. Owns the versioned persisted DAG
  (`repo-orchestrator/graph-supervisor/v1`), node statuses, bounded transitions, `maxTransitions`/`maxRetries`,
  retry with `retry_count`, restart recovery and reassign/normalize/pending-ask recovery.
- Execution report - `skills/pi-herdr-orchestrator/scripts/execution-graph.mjs`: `buildExecutionGraph` 211,
  `buildExecutionReport` 326-344, `serializeExecutionReport` 345-347. Read-only bounded projection of
  PiWorkflow trajectory and mailbox evidence; no scheduling and no writes.
- Native tools - `extensions/index.mjs`: `orch_report` 34, `orch_status` 145, `orch_graph_status` 207,
  `orch_graph_step` 242, `orch_ask` 280, `orch_reply` 302, `orch_execution_graph` 322, `orch_evidence` 346;
  usage/budget parameters 110-126.
- Workflow pipeline - PiWorkflow (`pi-extensible-workflows`), used by this repository's contract:
  `SKILL.md` 51 and 68, `references/state-protocol.md` 121 and 166. Provides `parallel(name, map)` for
  independent work, `pipeline(name, items, stages)` for ordered stages and `withWorktree(name, callback)` for
  isolated writes; launched `foreground: true`, no budget, no `timeoutMs`.
- Engram identity - `skills/pi-herdr-orchestrator/scripts/init-repository.mjs` 299-318 and the live
  `.git/engram-project-identity.json` (`{"version":1,"id":"...","project":"pi-herdr-orchestration"}`), so memory
  is project-scoped.
- Review policy - `references/review-operating-model.md` 20-24 and `SKILL.md` 88 and 111: verify findings before
  blocking, discard style noise, require a disposition, cap fix/review rounds at three, re-review only the new
  diff, bind approval to the exact commit.

The claim that "mailbox/graph-supervisor already carry run state, checks and usage" is verified, with one
qualification: usage is in `dev` (merged by `e664f33` from `feat/run-budget`), not in the older checkout.

## 3. What already exists and must not be rebuilt

- Durable per-task report, replay-safe `seq`, message ids, heartbeat - `mailbox.mjs`. Reused as the loop's only
  durable record; no new loop state file.
- Atomic writes and locking - `mailbox.mjs` plus `lock.mjs`. Reused for every loop report.
- Check merge, candidate invalidation, required checks - `mailbox.mjs`. The loop reads them; it never
  re-implements check aggregation.
- Candidate-bound review and Engram memory evidence - `mailbox.mjs`. This is the loop's pass condition; lessons
  never enter this gate.
- Ask/reply human override - `mailbox.mjs`. The loop stops on `pending_ask` and never answers a question.
- Run budget accounting and blocking - `mailbox.mjs`. The loop reads `budget_block`; it never recomputes cost.
- Identity-aware liveness - `mailbox.mjs`. `DECIDE` stays a master decision.
- Persisted graph, transitions, retry budget, pause/resume, restart recovery - `graph-supervisor.mjs`. This is
  the loop's round counter and its only mutation.
- Supervisor recovery (reassign/normalize/ask) - `graph-supervisor.mjs`. The loop defers to it for lost agents
  and does not duplicate reassignment.
- Read-only execution report - `execution-graph.mjs`. No loop state is added there.
- PiWorkflow scheduling, `parallel`/`pipeline`, worktrees - PiWorkflow. The loop only chooses between stages.
- The review round cap and "new diff only" rule - `review-operating-model.md`. The loop enforces the documented
  policy mechanically; it does not invent a new one.
- Engram project identity - `init-repository.mjs`. Reused for lesson scope.
- Development flow phases - `scripts/flow-phases.json` and `docs/development-flow.md`. The loop sits between
  Implement, Verify and Review; it does not create a new phase.

Explicitly not duplicated: no new database, no new memory backend, no new scheduler, no new review engine, no
second state file, no new mailbox field, no new node type.

## 4. The loop contract

### 4.1 Placement

The loop is a Master Chief control-plane policy invoked by a workflow script through one native tool,
`orch_loop_step`. It sits between Verify and Review and returns a decision, not work:

```
PiWorkflow script (pipeline/parallel)
   |
   |  fix stage -> verify stage -> review stage
   v
tools.orch_loop_step({ run, task, nodeId, policy? })
   |
   +-- loop-supervisor.mjs (pure): planLoopStep({ graph, reports, lessons, policy })
   |        reads graph-supervisor state, mailbox reports, selected lessons
   |
   +-- graph-supervisor.mjs: stepGraphState(state, { type: "retry", ... }) then persistGraphState
   +-- mailbox.mjs: report({ ... DEVELOPMENT or BLOCKED ... })
   +-- engram: lesson read (advisory) through the existing provider seam
```

`orch_loop_step` never launches an agent, exactly like `orch_graph_step` (`extensions/index.mjs` 242-277). The
workflow script runs the fix stage after a `retry` decision.

The brain maps onto existing stores, not a new one:

- Issues: the GitHub issue, the mailbox task record and the graph `task` node.
- Decisions: graph `transitions` (`graph-supervisor.mjs` 241-254), mailbox `last_reply`, and Engram decision
  observations under the project identity.
- Lessons: the new Engram record defined in section 5.

### 4.2 Definitions

- Blocking finding: an actionable defect attributed to the current candidate, with a check or review status of
  `FAIL`/`BLOCKED`, or a graph node `blocked`/`failed` with a finding reason. Style-only, informational and
  pre-existing findings are not blocking (`review-operating-model.md` 20-24).
- Round: one retry of the same task node. `round = node.retry_count + 1`; round 1 is the initial attempt. A round
  is counted only by a graph `retry` transition, never by a workflow resume, a pane restart or a report.
- Finding id: `sha256` of the canonical fields `{check, file, line, rule, statement, provider}`. Two rounds with
  the same id made no progress.
- Gate: the review verdict carried by the mailbox `checks` and `evidence_binding`. It is not a separate graph
  node in this design.

### 4.3 Entry condition

All of the following must hold; otherwise `orch_loop_step` returns a stop/wait decision with the reason:

1. The mailbox entry for the task exists and is not `CLOSED` (`report()` refuses to reopen a closed task).
2. The graph has the task node and its status is `failed` or `blocked`, or the mailbox entry is `BLOCKED`/`FAILED`
   with a blocking finding.
3. At least one blocking finding exists: a check with `FAIL`/`BLOCKED`, review evidence with `FAIL`/`BLOCKED`, or
   a graph `blocked_reason`.
4. There is no `pending_ask`. A human question outranks the loop (`ask` sets `BLOCKED` plus `pending_ask`).
5. There is no `budget_block`, no graph `budget_reason = budget-exhausted`, and the round budget is not consumed.
6. A writer target exists: the task has a worktree/branch, or a live agent other than the master can take it.
   If none exists, the decision is `blocked` with `next_action: assign a writer`.
7. The lesson lookup has been attempted. Its failure does not block the retry by default (lessons are advisory).

### 4.4 Bound

`maxRounds = min(policy.maxRounds ?? 3, graph.budget.maxRetries ?? 3)`.

- The default is 3 because `review-operating-model.md` 22 and `SKILL.md` 111 already cap fix/review rounds at
  three. This differs deliberately from `planSupervisorRecovery`'s default `maxRetries` of 1
  (`graph-supervisor.mjs` 436-437): recovery is for a lost agent, the loop is for review rounds.
- The graph's `maxRetries` is enforced by `stepGraphState` itself (`graph-supervisor.mjs` 322-330): it returns a
  budget-blocked state instead of throwing when `retry_count >= maxRetries`.
- The mailbox run budget is a second independent bound: a `budget_block` stops the loop immediately, and an
  `unknown` metric can never prove a breach (`mailbox.mjs` 640-653, 931-940).
- `maxTransitions` also bounds the loop transitively, because each round is one transition.
- Optional wall-clock bound: `graph.budget.maxWallMs` plus the mailbox `usage.wall_ms` already accumulated.

### 4.5 Exit conditions and precedence

First match wins:

- `closed`: task `CLOSED`. No graph action, no mailbox action; the master reconciles.
- `human`: `pending_ask` present. No action; wait for `orch_reply`.
- `budget`: `budget_block` or graph budget exhausted. No action; `BLOCKED` names the dimension; the master decides.
- `pass`: every required check `PASS` and the terminal evidence binding verifies. The review owner reports
  `READY`/`CLOSED`; the loop never does. The master integrates.
- `blocked`: evidence identity mismatch or unverified, no writer, or a malformed record. `BLOCKED` with the exact
  reason; the master decides.
- `stalled`: `round > 1` and the finding id equals the previous round's. No action; `BLOCKED` with
  `no progress on <finding id>`; the master reconsiders the approach.
- `cap`: `node.retry_count >= maxRounds`. The node stays `blocked`; `BLOCKED` names the cap and the unresolved
  finding refs; escalate to the operator.
- `retry`: node `failed`/`blocked`, budget available, writer target present. Emit the `retry` action and a
  `DEVELOPMENT` round report; the workflow runs the fix stage.
- `replay`: the graph already advanced for this round (node `pending`/`ready`/`running` and `retry_count` equals
  the round). No action; the same mailbox message id is idempotent; the workflow resumes the fix stage.
- `wait`: the node is running and no blocking report exists yet. No action.

`pass` is a read of the mailbox's verified terminal state, not a loop decision to declare success. The loop's own
report never emits `READY`; that belongs to the review evidence owner.

### 4.6 What is replayed versus re-executed

Replayed, never re-run:

- The blocking finding record and its evidence (`ref:sha256:...`).
- The mailbox history for the task: `seq`, message ids, prior checks.
- Graph transitions already recorded, and the current `retry_count`.
- Checks that passed on files the fix did not touch. The mailbox already merges checks by name and drops all
  prior checks when the candidate changes (`report()` 860-870), so the loop never reuses a check across
  candidates by itself.
- Findings already resolved in an earlier round: only the new diff is re-reviewed
  (`review-operating-model.md` 23).
- Lessons already applied in this loop, de-duplicated by lesson id.

Re-executed:

- The fix stage for the task node, in the same worktree, so the diff stays cumulative and reviewable. A new
  worktree per round would fragment the diff and lose the review history.
- The verify stage for failed checks or checks whose files changed.
- The review stage for the new candidate. A review pass is bound to the exact candidate
  (`validateEvidenceBinding` 158-206) and is never reused.

Independent tasks run in `parallel`; each item's ordered stages run in `pipeline`; one writer per worktree
(`references/execution.md` worker rules, `SKILL.md` 68).

PiWorkflow owns what a `workflow_resume`/`workflow_retry` actually replays. If the runtime replays a stage, the
loop treats its result as a replay and does not count a round; only the graph retry counts.

### 4.7 How a blocking finding is fed back

1. Normalize the finding to a bounded object: `{ id, severity, check, file, line, rule, statement, provider }`.
   `statement` is at most 280 characters with no newlines; `id` is the canonical digest from 4.2.
2. Store it with `storeEvidence(dir, JSON.stringify(finding))` (`mailbox.mjs` 749-771) and keep the
   `ref:sha256:<64>` reference. Never paste the full log or diff into a prompt.
3. Apply one graph transition: `stepGraphState(state, { type: "retry", nodeId,
   reason: "loop round=<n> finding=<id> evidence=<ref>" })`. The existing retry increments `retry_count`, records
   the transition and enforces `maxRetries`.
4. Report the round in the mailbox: `report({ task, state: "DEVELOPMENT", phase: "IMPLEMENT",
   summary: "round <n>: <statement>", checks: [...], next: "fix stage", evidence: <loop record JSON>,
   usage: {...} })`. The loop record is the evidence, so the mailbox stays the durable record and no new field is
   needed.
5. The workflow script passes the finding to the fix agent by reference:
   `Finding: ref:sha256:<...> (read with orch_evidence)`. The agent fixes it in the same worktree.
6. The verify and review stages run again. The review stage produces a new candidate-bound report. The next
   `orch_loop_step` reads that report and decides pass, retry, stalled or cap.

The loop record (stored as evidence) is the machine contract:

```json
{
  "v": "repo-orchestrator/loop/v1",
  "run": "repo-20261209",
  "task": "I#254",
  "node_id": "task:I#254",
  "round": 2,
  "max_rounds": 3,
  "decision": "retry",
  "entry": {
    "kind": "blocking-finding",
    "finding": {"id": "sha256:...", "severity": "blocking", "check": "unit", "file": "src/a.mjs", "line": 42, "rule": "assertion", "statement": "expected 200, got 401", "provider": "gga"},
    "finding_ref": "ref:sha256:...",
    "mailbox_seq": 7,
    "candidate": "<full-sha>",
    "checks": [{"name": "unit", "status": "FAIL"}]
  },
  "replay": {
    "checks": ["lint=PASS"],
    "transitions": [3, 4],
    "mailbox_message_ids": ["report:..."],
    "resolved_findings": ["sha256:..."],
    "lesson_ids": ["engram:..."]
  },
  "reexecute": {"stages": ["implement", "verify"], "worktree": ".worktrees/issue-254", "role": "developer", "gate": "review"},
  "lessons": {"status": "PERSISTED", "applied": ["engram:..."], "stale": [], "proposed": []},
  "exit": {"code": "retry", "reason": "blocking finding with budget available", "next_action": "run the fix stage"},
  "usage": {"agent_launches": 1, "tokens": 1000, "cost_usd": 0.25, "wall_ms": 60000, "phases": {}, "last": {}},
  "created_at": "2026-12-09T00:00:00Z"
}
```

`usage` is copied from the mailbox entry, never recomputed.

### 4.8 Idempotency, persistence and recovery

- There is no new state file. Everything is derived from the graph state and the mailbox record.
- A repeated `orch_loop_step` after a successful retry sees `retry_count` already advanced and the node
  `pending`/`running`, so it returns `replay` and applies no second retry. `stepGraphState` would reject a retry
  on a non-`failed`/`blocked` node anyway (`graph-supervisor.mjs` 323).
- The mailbox is replay-safe by message id and `seq` (`report()` 887-945): a repeated report returns the previous
  entry instead of appending.
- The previous finding id is recovered from the previous mailbox `evidence_ref`: the loop record stored as
  evidence contains it. No side channel is needed.
- Write order: evidence file, then graph retry, then mailbox report. If the mailbox report fails, the graph
  transition reason carries the finding id and evidence ref, so the record can be re-emitted. If the graph retry
  fails, no mailbox round report is written. Both failures surface as errors; neither leaves a silent partial
  success.
- Restart: `loadGraphState` and the mailbox files give the same plan after a reload. A test must prove it.

### 4.9 Failure semantics

- Graph persistence failure: throw; no partial state (`saveGraphState` is atomic under lock, 369-394).
- Mailbox failure: throw; the evidence ref is already on disk and in the graph reason.
- Engram failure: `lessons.status` is `NOT RUN` or `BLOCKED`, `lessons.applied` is empty, and the loop continues
  unless `policy.requireLessons` is true (default false). A lesson is never invented and never silently applied.
- Herdr unavailable: the loop does not depend on it. Liveness stays `NO_HERDR`/`unverified` and the master decides.
- Unknown usage metric: the budget check cannot prove a breach; it does not coerce `unknown` to zero.

## 5. Lessons schema on Engram

### 5.1 Record

One Engram observation per lesson. Content is this JSON:

```json
{
  "v": "repo-orchestrator/lesson/v1",
  "kind": "lesson",
  "id": "sha256:...",
  "topic_key": "lesson:pi-herdr-orchestration:mailbox-candidate-invalidation",
  "project": "pi-herdr-orchestration",
  "scope": "project",
  "statement": "A new candidate invalidates every prior PASS check; never carry a check across candidates.",
  "trigger": {
    "paths": ["skills/pi-herdr-orchestrator/scripts/mailbox.mjs"],
    "checks": ["unit"],
    "phase": "IMPLEMENT",
    "finding_class": "blocking-review"
  },
  "source": {
    "run": "repo-20261209",
    "task": "I#254",
    "candidate": "<full-sha>",
    "round": 2,
    "finding_ref": "ref:sha256:...",
    "provider": "gga",
    "review_ref": "ref:sha256:...",
    "evidence_ref": "ref:sha256:..."
  },
  "validity": {
    "created_at": "2026-12-09T00:00:00Z",
    "last_validated_at": "2026-12-09T00:00:00Z",
    "stale_after_days": 30,
    "file_hashes": {"skills/pi-herdr-orchestrator/scripts/mailbox.mjs": "<sha256>"},
    "supersedes": []
  },
  "confidence": "verified"
}
```

Rules:

- `statement` is one imperative sentence, at most 280 characters, no newlines.
- `trigger.paths` are repo-relative, at most 20; `trigger.checks` use the mailbox check vocabulary.
- `confidence` is `candidate`, `verified` or `superseded`.
- `id` is the canonical content hash and is computed, never supplied.
- `topic_key` is lowercase `lesson:<project>:<slug>`; it is the upsert key.
- No secrets, credentials, raw logs, diffs, transcripts or personal data. A lesson is a rule, not evidence.
- The lesson is a separate observation type. It deliberately does not masquerade as `evidence_binding.memory`:
  the mailbox gate requires a task/run/candidate identity (`parseEngramIdentity` 208-218), and a lesson is not
  proof for a candidate.

### 5.2 Storage and identity

- Engram, under the project identity from `.git/engram-project-identity.json` (`init-repository.mjs` 299-318).
- Scope `project`. No cross-project lesson unless an operator explicitly asks for a global one.
- One observation per `topic_key`; a newer lesson with the same key supersedes the old one (the old id goes into
  `validity.supersedes`).
- Written by the agent through the existing Engram tool surface (`mem_save`/`mem_update`), never by
  `loop-supervisor.mjs`. The loop only reads and proposes.

### 5.3 Read-back

- At loop entry (before round 1): one bounded Engram read through the same provider seam the repository already
  uses for verification - `ORCH_ENGRAM_VERIFY_COMMAND` (default `engram`) with `export <tmpfile>`
  (`mailbox.mjs` 403), 30-second timeout, temporary file removed afterwards.
- Before each retry: reuse the entry selection unless the finding class or trigger paths changed.
- At dispatch of a new task: optional, same function, when the workflow wants to prime the fix stage.
- Never at terminal report time, and never as a substitute for a check.
- The read is bounded: at most 5 lessons are injected, each at most 280 characters plus its id.

### 5.4 Staleness

A lesson is stale when any of these holds:

1. `now - validity.last_validated_at > stale_after_days` (TTL, default 30 days).
2. `source.candidate` is no longer an ancestor of the current candidate (`git merge-base --is-ancestor`).
3. A file in `validity.file_hashes` has a different SHA-256 at the current candidate
   (`git show <candidate>:<path>` hashed). A missing file is stale.
4. Another observation with the same `topic_key` has a newer `created_at` (superseded).
5. The Engram export no longer contains the observation id (deleted or unavailable).

Stale lessons are listed in `lessons.stale`, never injected. `last_validated_at` is refreshed only when a later
round re-confirms the lesson, not by reading it. If the provider cannot be read, every lesson is unavailable
(`NOT RUN`), not fresh.

### 5.5 Write policy

- After a round exits (`pass`, `cap` or `stalled`), the reviewing agent may propose at most one lesson from the
  finding and its fix.
- The proposal is included in the loop record as `lessons.proposed`; the agent writes it to Engram with a
  `topic_key` upsert only when it judges it durable.
- A new lesson starts at `confidence: candidate`. It becomes `verified` only after a second independent round or
  review confirms the same rule and updates the same `topic_key`.
- The loop never auto-promotes a lesson, never deletes one, and never writes memory on a terminal report.

### 5.6 Failure semantics

- Engram unavailable: `lessons.status` is `NOT RUN`; the loop continues with zero lessons.
- Malformed observation: skipped and counted; never partially applied.
- Lesson conflicting with Git or the current candidate: stale by rule 2 or 3; Git wins.
- A lesson can never change a check status, a review status or a mailbox state. It only appears in the fix stage brief.

## 6. Component map and exact files to touch

New:

1. `skills/pi-herdr-orchestrator/scripts/loop-supervisor.mjs` - pure policy: `LOOP_SCHEMA`,
   `DEFAULT_MAX_ROUNDS = 3`, `normalizeFinding`, `findingId`, `planLoopStep`, `loopRecord`, `MAX_REPLAY_CHECKS`.
   No filesystem, no provider, no model.
2. `skills/pi-herdr-orchestrator/scripts/lessons.mjs` - `LESSON_SCHEMA`, `normalizeLesson`, `lessonTopicKey`,
   `lessonStaleness`, `selectLessons` (max 5), `readLessons` (Engram export seam), `MAX_LESSONS = 5`.
3. `skills/pi-herdr-orchestrator/scripts/loop-supervisor.test.mjs`.
4. `skills/pi-herdr-orchestrator/scripts/lessons.test.mjs`.
5. `schemas/repo-orchestrator-loop-v1.json` - the loop record crosses the tool boundary; the lesson record is
   Engram content documented by `lessons.mjs` and the reference.
6. `skills/pi-herdr-orchestrator/references/loop-and-lessons.md` - contract reference.
7. `docs/issue-254-loop-and-lessons-design.md` - this design, landed by the implementing PR.

Changed:

8. `skills/pi-herdr-orchestrator/scripts/mailbox.mjs` - add only `export function readReports(directory)` (and
   `latestReport(directory, task)` if needed) on top of the existing `readEntry`/`runDir`. No change to
   `report`, `ask`, `reply`, the evidence gate or the budget.
9. `extensions/index.mjs` - add `orch_loop_step` after `orch_graph_step` (around line 278). It loads the graph,
   reads reports and lessons, calls `planLoopStep`, applies at most one graph retry, persists, reports the round
   and returns the bounded loop record. No new tool for lessons; the loop reads them.
10. `package.json` - add the two test files to the `test` script.
11. `skills/pi-herdr-orchestrator/SKILL.md` - one reference-map row (near 113) and one control-rule sentence
    pointing to the loop reference. Do not restate the contract.
12. `skills/pi-herdr-orchestrator/references/memory.md` - a short "Lessons" subsection pointing to the schema and
    the project identity. Do not duplicate the schema.
13. `skills/pi-herdr-orchestrator/references/review-operating-model.md` - one line saying the three-round cap is
    enforced mechanically by the loop; keep the policy text.
14. `CHANGELOG.md` - one entry under the unreleased section.

Not touched: `graph-supervisor.mjs` (the existing `retry` action is enough), `execution-graph.mjs`,
`rust/orchestrator-core` (no Rust change; the planning seam is unchanged),
`schemas/repo-orchestrator-graph-v1.json`, `references/state-protocol.md` (unless the reference wants a pointer),
`references/production-lifecycle.md`.

Why no graph change: the round counter is `retry_count`, the bound is `maxRetries`, the history is
`transitions`, and the finding history is the mailbox. Adding a `feedback` field or a new action would duplicate
what `retry` and `reason` already record. If review later needs structured feedback in the graph, that is a
separate additive schema change.

## 7. Tests to add

`loop-supervisor.test.mjs`:

- `entry accepts a blocking finding and rejects style-only or pre-existing noise` - entry condition.
- `a pending ask outranks the loop` - human override.
- `round is retry_count plus one and the cap comes from min(policy, graph budget)` - bound.
- `a graph retry is emitted once and a repeated call replays it` - idempotency.
- `the same finding twice stops as stalled before the cap` - no-progress rule.
- `a budget block stops the loop without a retry` - budget reuse.
- `a new candidate never replays prior PASS checks` - replay set.
- `the plan is identical after reloading graph and mailbox state` - restart recovery.
- `the loop record is bounded and names replay and re-execute stages` - machine contract.

`lessons.test.mjs`:

- `normalizes a valid lesson and rejects malformed content` - schema.
- `topic key is stable and an upsert keeps one identity` - storage identity.
- `TTL, diverged history, changed file hash and supersession each mark a lesson stale` - staleness.
- `stale lessons are never selected` - injection rule.
- `selection is bounded to five and ranked by path overlap then confidence` - bound.
- `a missing provider returns NOT RUN and applies nothing` - failure semantics.
- `a lesson never changes a check or a mailbox state` - advisory boundary.

Integration (the extension section of `mailbox.test.mjs` or a new extension test):

- `orch_loop_step persists a retry transition and a DEVELOPMENT round report` - tool wiring.
- `orch_loop_step refuses a node that is not failed or blocked` - guard.
- `readReports returns the same bounded entries as the status dashboard` - new mailbox helper.

Every test uses `node:test` and temporary directories, like the existing mailbox and graph tests. No network, no
real Engram, no Herdr: the provider is an injected function.

## 8. Rollout order

1. Slice 1, the loop core: `loop-supervisor.mjs`, `readReports`, `orch_loop_step`, tests and graph/mailbox
   integration. Refs #254. About 250 authored lines.
2. Slice 2, the lessons: `lessons.mjs`, schema tests, staleness, bounded selection, Engram seam with an injected
   provider. Refs #254. About 220 authored lines.
3. Slice 3, wiring and docs: lessons in `orch_loop_step`, the reference, `SKILL.md` row, memory and review
   pointers, the design doc in `docs/`, changelog, full checks. Fixes #254. About 150 authored lines.

Each slice is independently reviewable and keeps tests and docs with its behavior. The design doc lands in
slice 3, but it is attached to the issue for review first.

## 9. Risks and open questions

Risks:

- Two counters describe attempts: `retry_count` and `usage.agent_launches`. `planSupervisorRecovery` already takes
  the maximum of both (`graph-supervisor.mjs` 441-453). The loop must use the same rule, or a missing
  `retry_count` could unlock an extra launch.
- A lesson can be wrong. It stays advisory and candidate-scoped; staleness rules 2 and 3 are the guard.
- Engram's CLI surface is an external contract. The design reuses the one command the repository already depends
  on (`engram export`) and treats every failure as `NOT RUN`.
- A fix round that changes the candidate invalidates prior checks by design; this can look like lost work. The
  loop record must show the re-executed stages so the loss is explicit, not silent.

Open questions for the operator:

1. Should the loop be driven by the master session or by a chief/workflow agent? Default: master control plane,
   fix stage in a child workflow.
2. Should a lesson be written automatically after a round, or only after master approval? Default: the agent
   proposes, a `topic_key` upsert writes at `candidate` confidence, and promotion to `verified` needs a second
   confirmation.
3. Which Engram read surface is canonical: `engram export` (the repository's existing seam) or the MCP
   `mem_search` tool? Default: `export` for the loop, MCP only inside an agent session.
4. Is `stalled` (the same finding twice) a hard stop, or should it raise a human question instead of a
   `BLOCKED` report? Default: hard stop, `BLOCKED`, master decides.
5. Should the default cap stay at 3, or follow the graph `maxRetries` exactly when set (including 1)? Default:
   `min(policy, graph)`, 3 when unset.

## 10. Verification

For the implementing PR:

```sh
node --test skills/pi-herdr-orchestrator/scripts/loop-supervisor.test.mjs
node --test skills/pi-herdr-orchestrator/scripts/lessons.test.mjs
npm run test:graph
npm test
npm run lint
npm run check
```

`container-test-matrix` applies to slices 1 and 3 because `mailbox.mjs` and `extensions/index.mjs` are CLI
entrypoints: run the affected commands on every claimed Linux family and on Windows, and record host, image,
command, exit code and output in the PR. No Rust change: `npm run check:rust` is not required. No deployment:
production-lifecycle stages 7-11 are `NOT APPLICABLE` with the reason "documentation and local orchestration
code only".

What this design did not verify: the live Engram CLI surface beyond the repository's existing `export` usage,
PiWorkflow's actual resume/replay semantics, and any runtime behavior. Those are named as open questions or
runtime checks rather than assumed.
