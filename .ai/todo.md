# TODO & tech debt

> Open work and known debt. Use `- [ ]` for open and `- [x]` for done so
> `aimem bootstrap` can count open items. Group by area. Issue numbers reference
> `darkrei08/pi-herdr-orchestration`.

## Open

### Defects (approved, ready-for-agent)

- [ ] #263 — Workflow input validation drops the property path and the received type
- [ ] #262 — An unauthenticated provider is reported as UNKNOWN_MODEL, hiding the real cause
- [ ] #261 — Worktree dispatch fails because the withWorktree capability is never detected

### Features

- [ ] #267 — Per-tool-call durations never reach the execution graph, so call timing is unknown
- [ ] #264 — The Herdsman control-plane boundary exists only in a ticket thread, not in docs
- [ ] #260 — Change-aware test selection is unbuilt, so every hook and CI run pays the full suite
- [ ] #248 — Four candidate memory rules are rejected by the SkillOpt gate with no owner
- [ ] #247 — Finished runs have no joined history view over mailbox, worktree and checks
- [ ] #243 — Execution graph drops model, cost and tool-call data the trajectory already carries

### Research (wayfinder)

- [ ] #253 — Evaluate code-maxxer-2 for memory, trace or code-context tooling
- [ ] #252 — Evaluate sleepytoken: purpose, install, production cycle, and integration
- [ ] #251 — Evaluate Yardmaster as a TaskView alternative with no subscription cost
- [ ] #250 — Evaluate itsaplan (croffasia) as a TaskView alternative
- [ ] #249 — Evaluate Trail-Code (trailhq) as a TaskView alternative
- [ ] #200 — Evaluate langfuse as the reference for agent trace and cost observability
- [ ] #196 — Evaluate paperclip as the reference model for cross-session agent dashboards and budgets
- [ ] #192 — Evaluate pi-herdsman as the benchmark for asynchronous Pi delegation and fleet supervision

### Planning (wayfinder maps/tasks)

- [ ] #202 — Chart external repository reuse for orchestration design decisions
- [ ] #143 — What exact cleanup gate and evidence should be required?
- [ ] #142 — What lifecycle diagram and operator runbook shape should be reviewed?
- [ ] #138 — Branch, Worktree, Session, Agent and Ticket Lifecycle Map
- [ ] #134 — Validate concurrent Lead sessions with a read-only two-session rehearsal
- [ ] #133 — Externalize TaskView Compose stack and document repository placement
- [ ] #131 — Prepare official-site promotion page
- [ ] #130 — Publish approved external promotion material
- [ ] #126 — Publish extension to official agent store
- [ ] #112 — Inventory Herdr TUI sessions before App migration
- [ ] #111 — Activate provider-neutral repository adapters
- [ ] #90 — Chart integration of task maps and Kanban progress into Pi agent and Herdr apps

## Tech debt

- [ ] Deterministic staleness check for `.ai/` entries (file/symbol/command anchor),
  modeled on mex's check-per-entry principle without adopting mex. Follow-up from
  #199 / #244. (`aimem` staleness is advisory-only via `review_after_days`.)
- [ ] Change-aware test selection (#260): every hook and CI run currently pays the
  full suite.

## Someday / maybe

- [ ] Commit `.engram/chunks/` for cross-machine Engram rehydration — currently
  deferred: `.engram/` is git-ignored and `.ai/` Markdown is the authoritative,
  clone-portable record.
