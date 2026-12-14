# Existing lifecycle states, ownership boundaries and transition rules

Research ticket: [Which lifecycle states and ownership boundaries already exist for ticket branches and worktrees?](https://github.com/darkrei08/pi-herdr-orchestration/issues/139)
Map: [Branch, Worktree, Session, Agent and Ticket Lifecycle Map](https://github.com/darkrei08/pi-herdr-orchestration/issues/138)

## Scope and method

- Base: `origin/main` at `45d825a67df2985ac8c7b3b934627bd6c3147781` (`fix(context): enforce compaction and supervision contracts`, 2026-11-29).
- Worktree: `/tmp/wayfinder-research-lifecycle`, branch `research/lifecycle-model`, created with `git -C /root/git/personale/pi.dev/pi-herdr-orchestration worktree add -b research/lifecycle-model /tmp/wayfinder-research-lifecycle origin/main`.
- Primary sources inspected: `README.md`, `AGENTS.md`, `CHANGELOG.md`, `docs/`, `skills/pi-herdr-orchestrator/`, `scripts/`, `extensions/`, `workflows/`, `rust/`, `schemas/`, `.pi/`, `odd/tasks/`, `package.json`, Git history, and read-only Git worktree state.
- No policy decision is made here. No branch, worktree, issue, session or agent state was mutated by this research except creation of the authorized research worktree/branch.

Evidence labels used below:

- **[D]** documented rule (prose, contract, runbook or task record);
- **[E]** enforced by executable code or an automated test;
- **[O]** observed runtime/historical fact;
- **[G]** gap or contradiction in the existing evidence, stated as a fact.

## Matrix of current behavior

| Entity | States / markers already present | Ownership boundary | Transition rules already specified or enforced | Principal evidence |
|---|---|---|---|---|
| Ticket branch | Factory name `worktree/<slug>`; generic names `fix/`, `feat/`, `refactor/`, `test/`, `docs/`; registry `branch` field; fan-out outcomes `COMPLETED`, `TIMEOUT`, `FAILED`, `NOT_STARTED` with side effects `OBSERVED`, `NONE`, `UNKNOWN` | Master reserves branch/worktree before an implementer starts; one branch and one worktree per independent task; workers do not merge | Create from verified base with `git worktree add -b ... origin/dev`; preserve local checkpoints only when authorized; publish only with authorization; `STABLE` / `DEVELOPMENT` are integration decisions; terminal agent states do not authorize push, merge or publication | `docs/worktree-factory.md:5,9-21,25-29`; `skills/pi-herdr-orchestrator/references/execution.md:3,9`; `README.md:142,238`; `skills/pi-herdr-orchestrator/scripts/fanout-retry.mjs:8-10,62-66` |
| Git worktree | No separate state enum; condition is measured by `git worktree list --porcelain`, `git status --porcelain`, `git rev-list --count origin/main..HEAD`; removable predicate `dirty=false && pending=0 && ancestor=true && referenced=false` | One ticket or agent session gets one `.worktrees/<slug>` directory and one session with that `cwd`; only one writer per worktree; root and configuration-referenced worktrees are not disposable | Create before first write; check tests/`git diff --check`/repository checks; use `git worktree remove <path>` without `--force`; chiefs need explicit Master confirmation for destructive worktree operations; retention classes `disposable`, `evidence`, `registered` | `docs/worktree-factory.md:9-30,33-38`; `skills/pi-herdr-orchestrator/references/state-protocol.md:166`; `skills/pi-herdr-orchestrator/references/integration.md:28-38`; `scripts/worktree-factory.mjs:6-17,27-32` |
| Pi session | Liveness `working`, `idle`, `done`, `blocked`, `unknown`; identity classification `live`, `decide`, `unverified`; stable labels such as `#1 [I#42] Config loading`; mailbox identity fields `pane` and `session` | Master owns repository scope and final stop; chief owns a bounded department; task session owns only its task contract; a child cannot promote its own work, close an issue or discard a worktree | Open one session per actionable unit after task/dependency/branch selection; report at phase changes; close session then pane only after memory and report confirmation; liveness requires pane+session match or returns `DECIDE`; execution failure is nonterminal | `skills/pi-herdr-orchestrator/references/coordination.md:19,29`; `skills/pi-herdr-orchestrator/references/supervision.md:12-24,104-114,153`; `skills/pi-herdr-orchestrator/references/execution.md:55,67-78`; `skills/pi-herdr-orchestrator/scripts/mailbox.mjs:87,525-561,1013-1016` |
| Agent | Roles, stable labels, `usable`/`blocked` roster verdicts; terminal causes `MODEL`, `CAPABILITY`, `HERDR`, `TIMEOUT`, `UNKNOWN`; `task`/`background` roster modes | PiWorkflow owns workflow lifetime; Pi Herdr Orchestration owns control plane, task graph, routing, integration decision and cleanup; labels and pane positions are presentation only | Validate roster and live capabilities before dispatch; missing capability is `BLOCKED`; distinct producer/supervisor alias, physical model and effort; re-dispatch only when `side_effects=NONE`; single accountable owner per task | `skills/pi-herdr-orchestrator/SKILL.md:45,68-70,86,91,95-96`; `skills/pi-herdr-orchestrator/references/coordination.md:35,66`; `scripts/agent-roster-diagnostic.mjs:8-9,105-146`; `skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs:21-57`; `skills/pi-herdr-orchestrator/scripts/resolve-ticket-supervision.mjs:16-37` |
| Ticket | Canonical mailbox states `ASSIGNED`, `WORKING`, `READY`, `DEVELOPMENT`, `BLOCKED`, `FAILED`, `CLOSED`; derived local `pending`, `running`, `ready`, `blocked`, `failed`, `closed`; graph statuses `pending`, `ready`, `running`, `waiting`, `blocked`, `paused`, `completed`, `failed`, `closed`; merge-queue labels and discovery/integration vocabularies also exist | Single accountable owner per task; mailbox file written only by its worker and the master decision; task records are collision-checked and locked | `report`/`ask`/`reply` are guarded transitions; `READY`/`CLOSED` need candidate-bound verified evidence; `CLOSED` cannot be reopened; asks force `BLOCKED`, replies return to `WORKING`; graph actions enforce source states and retry budgets; issue closure requires acceptance criteria | `skills/pi-herdr-orchestrator/references/state-protocol.md:68-79,147,168`; `skills/pi-herdr-orchestrator/scripts/mailbox.mjs:18-47,820-823,848-858,1028-1138`; `skills/pi-herdr-orchestrator/scripts/graph-supervisor.mjs:13-15,256-336`; `skills/pi-herdr-orchestrator/references/integration.md:18` |

## 1. Ticket branches

### Documented rules

- **[D]** The factory baseline for task worktrees is `origin/dev`; local `main` was observed stale at `ef29fc3` while `origin/main` was `7c2ab53` (`docs/worktree-factory.md:5`). The documented creation command is `npm run worktree:create -- runtime-fix`; the script verifies the base ref and delegates to `git worktree add -b ... origin/dev` (`docs/worktree-factory.md:18-21`).
- **[D]** One ticket or agent session gets "one isolated branch named `worktree/<slug>`" plus one directory under `.worktrees/<slug>` and one Pi/Herdr session with that directory as `cwd` (`docs/worktree-factory.md:9-13`). Generic fallback names are `fix/<scope>`, `feat/<scope>`, `refactor/<scope>`, `test/<scope>`, `docs/<scope>` (`skills/pi-herdr-orchestrator/references/execution.md:9`).
- **[D]** Before an implementer starts, the master records an ownership reservation (`README.md:142`; `skills/pi-herdr-orchestrator/references/dispatch.md:27`). Registry fields include `task_id`, repo, issue/PR, session/pane, Herdr agent name, worktree, branch, status, dependencies, owner, validation state and next action (`dispatch.md:91`). The master decides merges; workers implement (`dispatch.md:31`).
- **[D]** Local checkpoints are preserved only when authorized and intermediate commits are not pushed; publication requires authorization (`execution.md:9`). Integration decisions are `STABLE` ("can be published or merged on the repository's stable target") and `DEVELOPMENT` ("Keep it on its feature/development branch and persist the exact next action") (`integration.md:7-8`).
- **[D]** Repository rules forbid commit/push/merge/publish without explicit authorization (`AGENTS.md:8`); deferred publication separates local commit from push, PR, merge and issue closure and requires recording branch, worktree, commit, checks and publication state (`AGENTS.md:12-14`). Terminal results "never authorize push, merge, publication or worktree removal" (`README.md:238`).
- **[D]** Before merge or discard: run relevant tests, `git diff --check` and repository checks from inside the worktree; commit the reviewable unit; confirm the branch is pushed or contained in `origin/main` (`docs/worktree-factory.md:25-27`). Merge additionally requires green CI, passing relevant tests, resolved blocking review threads and no conflicts (`integration.md:18`).

### Enforced and observed behavior

- **[E]** `scripts/worktree-factory.mjs:6-13` validates slugs with `/^[a-z0-9][a-z0-9-]{0,47}$/`, rejects invalid slugs, and builds `branch = worktree/<slug>`, `path = <root>/.worktrees/<slug>`, `args = ["worktree", "add", "-b", branch, path, base]` with default base `origin/dev`. `scripts/worktree-factory.mjs:29` verifies the base with `git rev-parse --verify`.
- **[E]** The mailbox stores `branch: opts.branch ?? prev.branch ?? null` without validating it against `worktree/<slug>` or a worktree ownership field (`skills/pi-herdr-orchestrator/scripts/mailbox.mjs:992`). Fan-out identity records `pane` and `session` but does not cross-check them against the graph or live agents (`skills/pi-herdr-orchestrator/scripts/fanout-retry.mjs:34-38,76-77`).
- **[E]** Fan-out "branches" are execution branches, not Git refs: the mailbox owns branch lifecycle and identity, the persisted graph owns retry counters (`fanout-retry.mjs:1-3`). Outcome vocabulary is `COMPLETED`, `TIMEOUT`, `FAILED`, `NOT_STARTED` with side effects `OBSERVED`, `NONE`, `UNKNOWN` (`:8-10`); replay is blocked when side effects are not `NONE` (`:62-66`).
- **[E]** `workflows/pr-follow.mjs:37-46` validates numeric ticket ids and emits `I#<n>` or `PR#<n>`; `:9-12` caps development cycles at 3 with a 60 s poll interval and 30 poll attempts. With `merge !== "auto"`, `:300-323` creates an `ask:` mailbox question and pauses for a reply.
- **[G]** No branch deletion path (`git branch -d/-D`, `git worktree remove`, `worktree prune`) exists in the inspected executable scope. `workflows/pr-follow.mjs:300` says merging stays with the master unless pre-authorized, but the file contains no merge command; `finish("COMPLETED")` only records state (`:322`).

## 2. Git worktrees

### Documented rules

- **[D]** `.worktrees/` is materialized by repository initialization only after explicit operator authorization (`skills/pi-herdr-orchestrator/SKILL.md:22-23`). Workflow writers receive "a named isolated `worktree` for writes" (`SKILL.md:69`).
- **[D]** "Only one writer may modify a given worktree at a time" (`state-protocol.md:166`); "Do not let two implementers use the same working directory" (`execution.md:59`). The root worktree and worktrees referenced by `/root/.pi/agent/settings.json` are not disposable (`docs/worktree-factory.md:21,30,52`).
- **[D]** Removal is condition-based, not a named state: remove only when clean, zero commits ahead of `origin/main`, an ancestor of `origin/main`, and not referenced by live configuration (`docs/worktree-factory.md:28`). Use `git worktree remove <path>` without `--force`; keep the branch when in doubt (`docs/worktree-factory.md:29`). A different documented rule allows removal once commits are pushed or merged, status is clean, or changes are preserved in a recorded branch, followed by registry update (`integration.md:32,38`). Chiefs never perform destructive worktree operations without explicit Master confirmation (`coordination.md:36`), and "worktree removal stays manually confirmed" (`coordination.md:60`).
- **[D]** Audit commands: `npm run worktree:audit` prints `git worktree list --porcelain`; for each path also check `git status --porcelain` and `git rev-list --count origin/main..HEAD` (`docs/worktree-factory.md:33-38`). Resource classes are `disposable`, `evidence` and `registered`, where `registered` covers Git worktrees and branch refs (`integration.md:28-32`). Workflow run retention is configuration-driven via `.pi/pi-extensible-workflows/settings.json` (`integration.md:36`).
- **[D]** `npm run factory` starts no session and creates no worktree, pane, mailbox record or process (`execution.md:15`; `docs/local-factory-run.md:37`).

### Enforced and observed behavior

- **[E]** `scripts/worktree-factory.mjs:27-32` implements only `create` and `audit`; audit runs `git worktree list --porcelain`.
- **[E]** `isRemovableWorktree({ dirty, pending, ancestor, referenced })` requires `dirty === false && pending === 0 && ancestor === true && referenced === false` (`scripts/worktree-factory.mjs:16-17`). Its only call sites are `scripts/worktree-factory.test.mjs:4,22-26`; there is no production caller.
- **[E]** `init-repository.mjs:88-89,111-119` creates `<targetDir>/.worktrees` and adds `.worktrees/`, `.codegraph/` and `.atl/` to ignore rules only when `apply` is true.
- **[E]** Terminal evidence verification requires the candidate to be the currently checked-out `HEAD` and a clean worktree (`skills/pi-herdr-orchestrator/scripts/mailbox.mjs:332-337`). The mailbox directory is shared by linked worktrees under `<git-common-dir>/orchestrator/<run>/` (`:3,693-695`).
- **[E/O]** The graph models a node type `worktree`, but no worktree-specific transition rule exists beyond the generic node actions (`skills/pi-herdr-orchestrator/scripts/graph-supervisor.mjs:7-8,256-336`).
- **[O]** Read-only `git -C /root/git/personale/pi.dev/pi-herdr-orchestration worktree list --porcelain` showed 76 registered worktrees, 74 on branches and 2 detached. Prefix counts: 52 under repository `.worktrees/`, 17 under `/root/.pi/workflows/`, 4 under `/root/.herdr/worktrees/`, 2 other, and this research worktree under `/tmp/`. No duplicate branch registration was observed. No cleanup was performed.

## 3. Pi sessions

### Documented rules

- **[D]** Open a task session only after the master or responsible chief identifies the task, checks dependencies and selects the branch/worktree (`execution.md:55`). One session/pane per independent actionable unit (`dispatch.md:3`; `SKILL.md:91`). `[MASTER] Pi Herdr Orchestrator` is the source of repository-level decisions (`execution.md:43`); the master owns repository scope, cleanup and final stop, a chief owns a bounded department, and an implementation/review/audit session owns only its task contract (`coordination.md:19`). A child cannot promote its own work, close a related issue or discard a worktree (`coordination.md:29`).
- **[D]** Chief labels are `[CHIEF/SCOUT]`, `[CHIEF/BUILD]`, `[CHIEF/QUALITY]`, `[CHIEF/MEMORY]`, `[CHIEF/AUDIT]`; task sessions use `[I#…]`, `[PR#…]`, `[F]`, `[REV#…]` (`coordination.md:5-13`). Tabs carry stable numbered labels such as `#1 [I#42] Config loading`; the number is presentation order, never authority (`execution.md:55`; `SKILL.md:70`).
- **[D]** Herdr liveness is `working`, `idle`, `done`, `blocked`, `unknown` and is "never proof of completion"; only a mailbox report plus Git evidence says what was achieved (`supervision.md:12-16`). Session identity classification is `live`, `decide`, `unverified`; name matching is a hint, not proof of ownership (`supervision.md:21-24`).
- **[D]** Workers report through the mailbox at every phase change, at least every 10 minutes, immediately when blocked, and finally with all checks (`execution.md:27`; `supervision.md:104-112`). Closure order: tests/review, classification, memory/handoff, record branch/worktree, report to chief, master decision, then close the Pi session and pane only after memory and report confirmation; the master remains open until all child reports reconcile (`execution.md:67-78`; `supervision.md:153`).
- **[D]** Model execution failure is nonterminal: no automatic retry, tool replay, stopping children or integrating partial work (`SKILL.md:106`).

### Enforced and observed behavior

- **[E]** Canonical mailbox identity fields are `pane` and `session` with UUID validation; `normalizeIdentifier` extracts a UUID from a session path and reports normalize/merge partial identity (`mailbox.mjs:83-92,115-135,1013-1016`). Tests cover reused identity → `DECIDE`, pane-only → `DECIDE`/`unverified`, and identity persistence (`mailbox.test.mjs:90-167`).
- **[E]** Liveness correlation requires both identity fields to match; incomplete or mismatched identity, contradictory `CLOSED`/`lifecycle`, and closed tasks with no live agent return `DECIDE` or `GONE` with master reconciliation required (`mailbox.mjs:511-561`).
- **[E]** `scripts/check-context-window.mjs:7-19,61-90` enforces declared ceilings (`MAX_CONTEXT_TOKENS = 300_000`, `TARGET_TRIGGER_TOKENS = 276_000`, `MIN_TRIGGER_TOKENS = 256_000`) and orchestrator/child scope; tests pin those thresholds (`scripts/context-window.test.mjs:5-66`). The current documentation explicitly states a passing validator checks declared JSON only, not live Pi runtime enforcement (`docs/context-window-policy.md`, as changed in `45d825a`).
- **[E/O]** Compaction ownership resolves to `pi-vcc`, `pi-codex-context`, `pi-core`, or `conflict`/`incompatible` (`skills/pi-herdr-orchestrator/scripts/compaction-owner.mjs:1-11`); bootstrap blocks on conflicting owners (`bootstrap-dependencies.mjs:297-299`). No session create/delete API was found in the inspected scope.

## 4. Agents

### Documented rules

- **[D]** PiWorkflow owns workflow lifetime; Pi Herdr Orchestration owns control plane, task graph, capability routing, integration decision and cleanup (`SKILL.md:45`). Delegation uses `parallel` or `pipeline`, direct `agent(...)` calls, a `pi-ext-roles` role, stable label, explicit skills, three MCP extensions, omitted `timeoutMs`, and an isolated worktree for writes; native `subagents_run` is forbidden (`SKILL.md:68-70`).
- **[D]** Select agents by effective runtime capabilities, not bundled filenames or assumed names (`SKILL.md:96`). A `healthy` roster reports `usable`; `malformed` or `unavailable` reports `blocked` and no delegation (`coordination.md:66`). Role-derived labels are presentation only and do not grant authority or prove ownership (`coordination.md:35`). One unique agent name per task must match `[a-z][a-z0-9_-]{0,31}` (`supervision.md:97`).
- **[D]** Dispatch is incomplete until every task is `CLOSED` or escalated and every brief carries a report-back clause (`SKILL.md:95`). Missing requested capability is `BLOCKED` before any child starts, never a weaker loadout (`SKILL.md:86`). Re-dispatch only a branch with `side_effects=NONE`; `OBSERVED` or `UNKNOWN` effects block re-dispatch (`supervision.md:67-68`). `ORCH_MASTER` and `ORCH_AGENT` must identify different agents; a Pi session id must not be passed to `herdr agent prompt` (`supervision.md:114`).
- **[D]** Host boundaries: Herdr owns terminal layout, Pi owns conversation/session state, PiWorkflow owns task orchestration, and Gentle/Engram owns durable project knowledge (`state-protocol.md:172`).

### Enforced and observed behavior

- **[E]** `scripts/agent-roster-diagnostic.mjs:7-9,80-87,105-146` validates roster body, tools, mode (`task`/`background`) and thinking level; duplicates produce `duplicate Agent name`; any problem yields `{ state: "malformed", verdict: "blocked", usableAgents: [] }` and `assertUsableRoster` throws.
- **[E]** `skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs:21-57` checks role, model, skills and extensions and throws `Live agent capabilities unavailable before dispatch`; the extension hook uses maximum priority (`extensions/capability-preflight.mjs:24-35`).
- **[E]** `resolve-ticket-supervision.mjs:16-37` throws `TICKET_SUPERVISION_ALIAS_MISSING` or `TICKET_SUPERVISION_NOT_DISTINCT` when producer/supervisor alias, physical model or effort coincide.
- **[E]** `mailbox.mjs:792-795` rejects invalid Herdr agent names and self-targets; `liveAgents()` shells out to `herdr agent list` (`:1148-1158`). `fanout-retry.mjs:62-66` blocks replay with `OBSERVED`/`UNKNOWN` effects, asserted by `fanout-retry.test.mjs:154-173`.
- **[E]** `lock.mjs:59-68` reclaims stale locks only after 15 s age, a dead owner, and a second identical owner read; `releaseLock` releases only if `owner.id` matches (`:86-94`). `lock-toctou.test.mjs:5-20` asserts no deletion after an owner swap. This lock guards `report`, `ask`, `reply` and graph persistence (`mailbox.mjs:820,1028,1084`; `graph-supervisor.mjs:373`).
- **[O]** `workflows/pr-follow.mjs:181-194` launches developer/reviewer agents with role labels only; no agent creation or deletion code was found in scope.

## 5. Tickets

### Documented rules

- **[D]** Large ODD work creates `odd/tasks/<feature>.md` and its Engram mirror before the first write; small work runs inline without feature-document ceremony (`odd-workflow.md:16-19`). Task headers contain owner, status and target scope (`odd-workflow.md:24`). Raw GitHub issues/PRs route to `issue-ops` in the root session (`routing.md:45`).
- **[D]** Before a ticket, map entry, grilling answer or documentation draft is activated, run the `supervise` phase (`SKILL.md:33`). Producer and supervisor aliases must be distinct; otherwise the result is `BLOCKED` and the ticket is not created or activated (`routing.md:78-83`).
- **[D]** Canonical mailbox states are `ASSIGNED`, `WORKING`, `READY`, `DEVELOPMENT`, `BLOCKED`, `FAILED`, `CLOSED`; checks use `PASS`, `FAIL`, `BLOCKED`, `NOT RUN` (`state-protocol.md:68`). Lowercase `pending`/`running`/`ready`/`blocked`/`failed`/`closed` are a local normalization, not an upstream wire contract (`state-protocol.md:71-79`). Additional vocabularies coexist: merge-queue labels `READY`, `WAITING FOR DEPENDENCY`, `NEEDS FIX`, `BLOCKED`, `OBSOLETE` (`dispatch.md:99`); discovery classes `STABLE`, `FIXABLE`, `DEVELOPMENT`, `EXPERIMENTAL`, `BLOCKED`, `OBSOLETE`, `RESOLVED` (`discovery.md:5`); integration decisions `READY`, `NEEDS WORK`, `BLOCKED`, `SUPERSEDED`, `OBSOLETE` (`integration.md:12`); worker lifecycle `DISCOVER -> UNDERSTAND -> PLAN -> IMPLEMENT -> VERIFY -> SELF-REVIEW -> HANDOFF -> READY` (`dispatch.md:87`).
- **[D]** "A task is not `READY` on a claim" (`reporting.md:19`). `READY` and `CLOSED` require candidate-bound review and memory evidence; a terminal report omitting the candidate or a fresh binding stays `BLOCKED` (`state-protocol.md:168`). Close an issue only when acceptance criteria are met, referencing the resolving PR or commit (`SKILL.md:92`; `integration.md:18`).

### Enforced and observed behavior

- **[E]** `mailbox.mjs:18-47` defines the canonical states, lowercase lifecycle values and mapping (`DEVELOPMENT -> running`, unknown input -> `unknown`). `report` rejects unknown states (`:820-823`), treats `READY`/`CLOSED` as terminal (`:848`), refuses to reopen or update `CLOSED` (`:855-858,888-889`), deduplicates by `message_id` (`:895-900`), requires candidate and fresh binding for terminal reports (`:955-958`), requires all checks `PASS` and provider verification `verified` (`:961-979`), and forces `BLOCKED` on pending asks, failed checks, failed terminal proof or budget breach (`:977-979`).
- **[E]** `ask()` writes `BLOCKED` with `pending_ask` and rejects asks on `CLOSED`; `reply()` requires an exact `question_id`, rejects stale/no pending questions, writes `WORKING`, clears `pending_ask` and records `last_reply` (`mailbox.mjs:1028-1138`; tests `mailbox.test.mjs:1066-1105,1198-1235`).
- **[E]** Evidence binding requires exact `task`, `run` and `candidate` match (`mailbox.mjs:158-224`), immutable commit id and complete changed-file/deletion coverage (`:253-321`), and matching stored attestation and Engram receipt (`:442-499`). `mailbox.test.mjs:991-1034` asserts verified `READY`/`CLOSED` never authorize or perform push/merge.
- **[E]** Task records use sanitized file names, collision checks and atomic temp-file-plus-rename writes with `events.jsonl` deduplication (`mailbox.mjs:697-735`). The graph state machine enforces source states per action (`start` from `ready`; `retry` only from `failed`/`blocked`, bounded by `maxRetries`) and persists under `withLock` with events (`graph-supervisor.mjs:256-336,369-395`).
- **[E]** PR-follow sessions validate version and target, store atomically, and accept mailbox answers only from a matching `last_reply` with no `pending_ask` (`workflows/pr-follow.mjs:47-107`).

## 6. Cross-cutting boundaries

- **[D/E]** Publication authority is separate from local verification: local commit, push, PR, merge and issue closure are distinct phases (`AGENTS.md:12`; `01c25c6`). A passing check does not authorize delivery (`README.md:255`), and verified terminal mailbox states do not perform Git writes (`mailbox.test.mjs:991-1034`).
- **[D/E]** Git, CI and verified files are authoritative when a message conflicts with current state (`state-protocol.md:116`); the mailbox is the source of truth for worker-to-master reporting (`supervision.md:9`). Labels, pane positions and names are presentation only and never prove ownership (`coordination.md:35`; `mailbox.mjs:511-523`).
- **[D]** Workflow topology: one named workflow run owns one Herdr workspace, tabs are created in admission order, one tab per agent; a new workspace, tab or `cwd` requires an explicit user request (`coordination.md:51`; `README.md:119`).
- **[D]** Repository/operator boundary: the repository never deletes outside its own tree; `$TMPDIR` and `~/.pi/**` reclamation is operator-authorized (`integration.md:34`).
- **[D]** Verification vocabulary is `PASS`, `FAIL`, `BLOCKED`, `NOT RUN`; `NOT RUN` is never a pass (`README.md:154-155`; `state-protocol.md:68`).

## 7. Recent history

Mainline commits reachable from `origin/main` (`45d825a`):

| Commit | Date | Subject | Lifecycle fact |
|---|---|---|---|
| `7483696` | 2026-11-22 | `feat(runtime): add context ceiling, worktree factory and workflow directive` | Introduced `docs/worktree-factory.md`, `scripts/worktree-factory.mjs`, the `worktree/<slug>` / `.worktrees/<slug>` plan, and `isRemovableWorktree`. |
| `2d3b3b1` | 2026-11-22 | `fix(lock): close stale reclaim TOCTOU` | Added the double-read stale-lock reclaim check and `lock-toctou.test.mjs`. |
| `10f32ca` | 2026-11-22 | `fix(workflow): make PiWorkflow auto-start single-owned` | Added `.pi/workflow-owner.json` and autostart ownership guard. |
| `936fa68` | 2026-11-23 | `fix(workflow): scope worktrees to writing children` | Changed the documented worktree rule from "every direct child" to "for writes"; removed the matching test assertion. |
| `2a030f5` | 2026-11-23 | `fix(workflow): isolate every child worktree` | Reverted the wording to "every direct child" and restored the test assertion. Both phrasings exist in recent history (`SKILL.md:69` currently says "for writes"). |
| `4826ce1` | 2026-11-24 | `feat(orchestration): codify production lifecycle and workflow transport` | Added `skills/pi-herdr-orchestrator/references/production-lifecycle.md` and tests; separated PiWorkflow scheduling from orchestrator control-plane ownership. |
| `9b2aace` | 2026-11-26 | `docs(herdsman): align lifecycle evidence contract` | Reclassified lowercase lifecycle as a local projection, not an upstream wire contract; documented unavailable upstream manager operations (`remove_worktree`, `integrate_branch`, etc.) and fail-closed `unknown` liveness. |
| `01c25c6` | 2026-11-26 | `docs(release): define deferred publication phase` | Added `AGENTS.md` deferred-publication section requiring per-work-unit branch/worktree/commit/checks/publication inventory. |
| `07196ae` | 2026-11-26 | `fix(mailbox): require terminal evidence` | Made both `READY` and `CLOSED` require candidate-bound evidence and pinned that they never authorize Git writes. |
| `45d825a` | 2026-11-29 | `fix(context): enforce compaction and supervision contracts` | Relabeled context-window values as declared policy, stated that PASS does not prove runtime compaction, and strengthened ticket supervision distinctness to alias/physical-model/effort. |

Non-mainline local history observed but not treated as rules on `origin/main`:

- **[O]** `1dcc94f` (2026-11-24, `docs(ops): define retention classes and cleanup policy`) exists on `origin/feat/production-lifecycle-transport`; it introduced `disposable`/`evidence`/`registered` classes and configuration-driven workflow retention text in `integration.md`. The same text is present in the current `origin/main` tree (`integration.md:28-36`).
- **[O]** `36094f7` (2026-11-29, `docs(orchestration): define Goal P-agent worktree contract`) exists on local branches `docs/master-directive-pain-header` and `release/v1.7.6`, not on `origin/main`; it records one child P agent per approved ticket, `origin/main` branch/worktree creation, `DEVELOPMENT` with next action "waiting for explicit merge authorization", and a prohibition on P-agent merge/publish/branch-delete/worktree-remove.
- **[O]** `4f05114` (2026-11-28, `docs(taskmap): complete ticket model map and review fixes`) exists on `origin/feat/telegram-evidence-report`; it records ticket-to-role/model mapping as derived from the routing matrix and a closure gate that defers issue closure until publication and verification policy allow it.
- **[O]** `8ede10b` (2026-11-29, `docs(orchestration): map tickets and Proxmox routing`) exists on local branch `docs/ticket-map-20261129`, not on `origin/main`.

## 8. Observed research environment

- **[O]** This research branch was created with the explicitly authorized command `git -C /root/git/personale/pi.dev/pi-herdr-orchestration worktree add -b research/lifecycle-model /tmp/wayfinder-research-lifecycle origin/main`. Its name (`research/lifecycle-model`) and `/tmp` location differ from the factory pattern `worktree/<slug>` under `<repo>/.worktrees/<slug>`.
- **[O]** `git -C /root/git/personale/pi.dev/pi-herdr-orchestration worktree list --porcelain` reported the 76-worktree inventory in section 2; no branch deletion, worktree removal, prune, merge or push to `origin/main` was performed during this research beyond pushing the authorized research branch.

## 9. Fact-only gaps and contradictions

1. **[G]** Commit authorization is stated two ways: `AGENTS.md:8` forbids commit without explicit authorization, while `AGENTS.md:12` instructs committing locally after checks and deferring only push/PR/merge/closure. `odd-workflow.md:37` also says commits occur only upon explicit operator authorization. No document in scope reconciles these formulations.
2. **[G]** The one-to-one worktree invariant has documented exceptions: `README.md:115` says "1 Task = 1 Branch = 1 Git Worktree = 1 Dedicated Session/Pane", while `CHANGELOG.md:83` allows read-only scouts to use the shared source worktree, `execution.md:61` says to avoid worktrees/panes for trivial edits, and `odd-workflow.md:16` allows small work inline.
3. **[G]** Branch naming rules disagree: factory docs require `worktree/<slug>` (`docs/worktree-factory.md:11`), execution docs list `fix/`, `feat/`, `refactor/`, `test/`, `docs/` (`execution.md:9`), and examples/task records use `fix/42-config-loading` and `fix/v1.3.1-defects` (`execution.md:3`; `odd/tasks/patch-v1.3.1-defects-20261122.md:3`).
4. **[G]** Worktree cleanup proofs differ: `docs/worktree-factory.md:28` requires zero commits ahead and ancestry in `origin/main`; `integration.md:38` accepts pushed/merged commits, clean status or a preserved recorded branch; `coordination.md:60` adds manual confirmation. No priority rule is documented.
5. **[G]** Ticket closure authority is layered: deferred publication (`AGENTS.md:12`), acceptance criteria plus resolving PR/commit (`SKILL.md:92`; `integration.md:18`), and an operator task record saying tickets are updated and closed after push and verification (`odd/tasks/final-release-open-backlog-20261126.md:9`). No document states which formulation controls.
6. **[G]** Multiple ticket-state vocabularies coexist without a documented mapping: mailbox states, merge-queue labels, discovery classes, integration decisions, graph statuses and ODD header `status`.
7. **[G]** Session/tab topology wording differs: `odd-workflow.md:33` describes sibling or child panes in the caller's active tab; `SKILL.md:73` describes one tab per agent in the workflow workspace; `odd/tasks/wayfinder-delegation.md:41` records "Herdr has no nested tabs. Its hierarchy is session -> workspace -> tab -> pane tree."
8. **[G]** `isRemovableWorktree` is exported and tested but has no production caller, and no branch/worktree deletion path exists in the inspected executable scope (`scripts/worktree-factory.mjs:16-17`; `scripts/worktree-factory.test.mjs:4,22-26`).
9. **[G]** Terminal evidence binds `task`, `run` and `candidate` only; it does not bind a Git branch, worktree, agent or session (`mailbox.mjs:221-224`).
10. **[G]** `workflows/pr-follow.mjs` describes `merge: "auto"` as pre-authorizing a merge step (`:404-406`) but contains no merge command (`:300-322`).
11. **[G]** `dispatch.test.mjs:12-15` and `production-lifecycle.test.mjs:9-70` assert text/config patterns in documentation and settings; they do not execute lifecycle transitions.
12. **[G]** The ODD task-header convention (`owner`, `status`, target scope) is not uniformly present: `odd/tasks/patch-v1.3.1-defects-20261122.md:1-3` and `odd/tasks/context-window-role-delegation.md:1-3` omit a `Status` line.
13. **[G]** Context-window enforcement is declared-configuration only: `docs/context-window-policy.md` records issues #121/#123 as closed declared-not-enforced findings and states Pi 1.7 effective-trigger enforcement is NOT VERIFIED.

## Evidence index

- Repository rules: `AGENTS.md:8,12-14`; `README.md:115,119,142,154-155,238,255`; `CHANGELOG.md:83`.
- Worktree docs/code: `docs/worktree-factory.md`; `scripts/worktree-factory.mjs`; `scripts/worktree-factory.test.mjs`; `scripts/isolated-commit-fixture.test.mjs`.
- Orchestrator contracts: `skills/pi-herdr-orchestrator/SKILL.md`; `skills/pi-herdr-orchestrator/references/{coordination,dispatch,discovery,execution,integration,odd-workflow,production-lifecycle,reporting,routing,state-protocol,supervision}.md`.
- State/runtime code: `skills/pi-herdr-orchestrator/scripts/{mailbox,graph-supervisor,fanout-retry,lock,capability-preflight,resolve-ticket-supervision,compaction-owner,init-repository}.mjs` and their `*.test.mjs`; `scripts/{agent-roster-diagnostic,check-context-window,worktree-factory}.mjs`; `workflows/pr-follow.mjs`; `extensions/capability-preflight.mjs`.
- Task records: `odd/tasks/patch-v1.3.1-defects-20261122.md`; `odd/tasks/wayfinder-delegation.md`; `odd/tasks/final-release-open-backlog-20261126.md`; `odd/tasks/context-window-role-delegation.md`.
- Commands used for runtime evidence: `git worktree add -b ...`, `git worktree list --porcelain`, `git rev-list --count origin/main..HEAD`, `git status --porcelain`, `git log`, `git show`, `git merge-base --is-ancestor`, `git branch -a --contains`.
