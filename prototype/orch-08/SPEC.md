# ORCH-08 (#291) prototype SPEC: compact native Pi interface

Product-designer spec only. No code in this ticket slice. This document decides
the field set, layout, refresh policy, and fixture plan for the prototype
build that follows; it does not implement it.

Evidence read before writing (2026-12-11):

- Issue #291 question and acceptance criteria (`gh issue view 291`).
- ORCH-02 audit on `origin/research/workflow-first-orchestration`:
  `research/workflow-first/audit-gentle.md` (rendering deep dive) and
  `research/workflow-first/audit-taskbus-herdsman-beacon.md`, plus
  `research/workflow-first/COMPARISON.md` sections 3-5.
- `docs/architecture/ownership-split-preliminary.md` rows 31-33 and its
  Oracle appendix section (3): installed PEW 6.4.0 already ships generic
  run/agent views (`host-view.ts`, trajectory UI, `agents-workspace.ts`,
  background widget). This prototype is the LOCAL panel composition and
  field decisions over that data, not a rebuild of the generic views.
- Local sources post ORCH-05 slices 2-3:
  `skills/pi-herdr-orchestrator/scripts/mailbox.mjs` (record shape,
  `pew_binding`, `evidence_binding`, `pending_ask`, `usage`),
  `skills/pi-herdr-orchestrator/scripts/pew-run-reader.mjs` (minimal journal
  join fields; payloads deliberately dropped),
  `extensions/role-stamp.mjs` (`pi-herdr-orchestrator` settings namespace).
- Installed PEW field inventory: `src/host-view.ts` and `dist/src/types.d.ts`
  (`RunRecord`, `AgentRecord`, `AgentAccounting`, `WorkflowBudgetUsage`,
  `ModelSpec`, `LaunchSnapshot`) in the installed
  `pi-extensible-workflows@6.4.0` package.

## 1. Field table

Refresh cost classes used in the last column:

- **A (mailbox watch)** - one JSON record in the mailbox run directory,
  already read by `readReports`/`readEntry`. Cheapest; updates only on a
  report/bind/ask transition written by the supervisor.
- **B (journal poll)** - re-read of the bound PEW run directory
  (`state.json`, plus `snapshot.json` when its mtime changed). Requires the
  runId to locate the directory (`readPewRun` bounded discovery); no watch
  contract exists in the local reader today.
- **C (external poll)** - spawning an external CLI (Herdr agent list). Only
  for the expanded view, never in compact.
- **D (derived clock)** - no I/O; computed from timestamps already loaded.

"Reader-addition" means the field exists in the PEW journal record on disk
(verified in installed `types.d.ts`) but the local `pew-run-reader.mjs`
currently strips it (`normalizeRun`/`minimalAgent` keep only join fields).
The prototype build must add it as a raw-JSON field in the reader, following
the reader's existing no-PEW-import discipline. Until that addition lands,
the field renders `unknown`, never a mailbox echo dressed as journal truth.

| # | Field (ticket wording) | Placement | Exact runtime source | Cost |
|---|---|---|---|---|
| 1 | Active ticket | KEPT compact | Mailbox record `task` (`mailbox.mjs` report entry). One line per non-CLOSED record. | A |
| 2 | Workflow name | KEPT expanded-only | Journal `RunRecord.workflowName` (`state.json`). **Reader-addition.** No mailbox workflow-name field exists; `entry.run` is the mailbox run id, not the workflow name. Absent: `workflow: unknown`. | B |
| 3 | PEW run id | KEPT compact | Mailbox record `pew_binding.runId`, stamped by `bindTask`/`bindingFromRecord` from the journal record `id`. Unbound record: `run: unknown`. Mailbox run id (`entry.run`) is shown only in the header (row 32 split, section 5). | A |
| 4 | Parent / source run id (retry lineage) | KEPT expanded-only | `pew_binding.parentRunId` and `pew_binding.sourceRunId` (from journal `retry.sourceRunId` via reader `retry.{sourceRunId,lineageRootRunId}`). | A refreshed by B |
| 5 | Agent name/label | KEPT compact (label) / expanded (journal id) | Compact: mailbox record `agent` (reporter/`ORCH_AGENT` supplied - weakest provenance, still the only compact source). Expanded adds journal `agents[].{id,name,label}` from the reader, and the joined agent's `state`. The two are never blended into one unverifiable string: expanded shows mailbox agent and journal agent id on separate tokens. | A / B |
| 6 | Role | KEPT compact, with an unverified state | ONLY the supervisor stamp: snapshot `agentConfigurations[].settings` namespace `pi-herdr-orchestrator.role`, stamped by `extensions/role-stamp.mjs` (`herdrRoleStamp`, priority 20, only when the `roles` preparation hook is active) and extracted by `pew-run-reader.mjs` `settingsRole()` as `agentConfigurations[].settingsRole`. **`pew_binding.expectedRole` is an expectation, never displayed as the role.** No stamp (unstamped run, missing snapshot, unjoined agent): literal `role: unverified`. The role is never guessed from agent name, label, or prompt text. | B (snapshot read) |
| 7 | Model alias | KEPT expanded-only | Snapshot `modelAliases` (reader: alias -> target string) joined against the agent's resolved `model` (`provider/model`). Shown only when a `modelAliases` target string equals the resolved model; otherwise `alias: unknown`. An alias is never inferred from provider/name similarity. | B |
| 8 | Model + effort (thinking) | KEPT expanded-only | Journal `agents[].model` / `agentConfigurations[].model`: `ModelSpec {provider, model, thinking}` (`types.d.ts:170-174`), exposed by reader `minimalModel`. `requestedModel` shown in expanded only when it differs. Effort = `thinking`; no other effort counter is read. | B |
| 9 | Phase | KEPT compact | Journal `RunRecord.phase` preferred (**reader-addition**; `phaseHistory` expanded-only). Fallback: mailbox record `phase` (reporter-supplied at report time). Both absent: `phase: unknown`. When both exist and disagree, expanded shows `phase: <journal> (mailbox: <mailbox>)`; compact shows the journal value. | B, fallback A |
| 10 | Status | KEPT compact | Ticket status: mailbox record `state` + derived `lifecycle` (`deriveLifecycle`, uppercase public states `ASSIGNED/WORKING/READY/DEVELOPMENT/BLOCKED/FAILED/CLOSED`). Expanded adds PEW run `state` (`pew_binding.state` / journal `state`) as a separate token. The two are never merged into a verdict; a mismatch is visible as two different literal strings, not a computed alert. | A, expanded B |
| 11 | Dependencies | **CUT** | No source. No typed dependency field exists on the mailbox record (report entry shape has no `depends_on`), PEW has no typed dep edges (ORCH-02 COMPARISON: implicit `await`/pipeline order only), and `execution-graph.mjs` `addRelationships` reads `depends_on/dependencies/dependsOn` from caller-supplied projection input, not from a persisted runtime event. Parent-child agent lineage (`parentId`) is hierarchy, not task dependency, and is shown as indent (row 24), never relabelled as dependencies. Neither view renders a dependencies row. | n/a |
| 12 | Elapsed | KEPT compact | Journal `RunRecord.usage.durationMs` preferred (**reader-addition**). Fallback: mailbox record `usage.wall_ms`, accumulated only between reports (`accumulateUsage` credits elapsed between `updated_at` stamps; the `unknown` sentinel propagates and is displayed as `unknown`, never 0). Displayed value is always "as of the last successful read" (expanded shows `as of <updated_at>`); the prototype never extrapolates a live ticking clock from `created_at`, because no runtime event proves work continued between reports. | B preferred, fallback A |
| 13 | Tokens | KEPT expanded-only | Journal `RunRecord.usage.tokens` (run total) and per-agent `AgentRecord.accounting.{input,output,cacheRead,cacheWrite}` (**reader-additions**; upstream formatting precedent: `formatAgentAccounting` in `host-view.ts`). Mailbox `usage.tokens` is a reporter-supplied accumulated delta; it is NOT used when journal usage exists, and is labelled `reported` in expanded when it is the only source. Absent: `tokens: unknown`, never 0. | B |
| 14 | Cost | KEPT expanded-only | Journal `RunRecord.usage.costUsd` / `accounting.cost` (**reader-addition**). Mailbox `usage.cost_usd` and `run_budget` are advisory echoes (E6 demotion: PEW budget is the sole authority; the echo never vetoes), so the same journal-preferred/`reported`-labelled rule as row 13 applies. Absent: `cost: unknown`. | B |
| 15 | Retries | KEPT expanded-only | Journal `AgentRecord.attempts` (**reader-addition**); retries shown as `attempts-1` following installed `formatNavigatorRun` (`retries=${attempts-1}`), plus `attemptDetails[].attempt` count when present. Run-level lineage is row 4. Mailbox `seq` is a record version counter, explicitly NOT a retry count, and is never displayed as one. | B |
| 16 | Worktree path | KEPT expanded-only | `pew_binding.worktreePath` (journal `worktrees[].path` via `bindingFromRecord`), else reader `worktrees[].path`. Full path in expanded (inspectable, copyable); compact never shows paths (width). | A refreshed by B |
| 17 | Branch | KEPT compact | `pew_binding.branch` (journal-derived) preferred; fallback mailbox record `branch` (reporter-supplied). Absent: `branch: unknown`. | A |
| 18 | Review state | KEPT compact (short token) | Mailbox record `evidence_binding.review.status` in `{PASS,FAIL,BLOCKED,NOT RUN,UNVERIFIED}` plus `evidence_binding.status` in `{verified,blocked,unverified}` (`validateEvidenceBinding`) and `evidence_binding.review.provider`. Compact token: `review:<status>`. No binding (`evidence_binding: null`, normal for progress/bind records): `review: unknown`. A `READY`/`CLOSED` ticket state alone never implies `review:PASS`. | A |
| 19 | Blocker | KEPT compact when present; row absent otherwise | First present of, in order: ticket `state == BLOCKED`; mailbox `pending_ask` present (token `ask:<message_id>`, question text never shown, row 27); `budget_block {dimension,limit,observed}` present (token `budget:<dimension>`); `evidence_binding.status == blocked`. Expanded shows the source token plus `evidence_binding.reason` only when it is one of the supervisor's own generated strings (it is, by construction, in `validateEvidenceBinding`); reporter free text is never shown (row 28). When none applies the compact line simply has no blocker token - the prototype never renders `blocker: none` as if measured. | A |
| 20 | Stale / liveness | KEPT expanded-only (full flag); compact stale token from timestamps | Expanded: `classifyLiveness(entry, agent, now, staleMs)` flag/state from `mailbox.mjs` (requires a Herdr agent list poll). Compact: `[stale]` suffix only when `now - updated_at > staleMs` (default threshold 10 min, mirroring `status()` `stale-min`), computed from already-loaded timestamps (class D, no Herdr call). The liveness `reason` string (contains identity JSON) is not rendered. | C expanded, D compact |
| 21 | Session id | KEPT expanded-only, abbreviated | Journal `agents[].sessionId` (reader: last of `agentSessionIds`) or mailbox `identity.session`. Expanded shows first 8 chars + `...`; compact never shows session ids. | B / A |
| 22 | Depth (agent nesting) | KEPT expanded-only, as indent | Journal `agents[].parentId` chain (reader exposes `parentId`; depth recomputed by walking the chain - the same definition the E3 gate uses - never `structuralPath`, which counts script calls). Indent is 2 spaces per depth level beyond 1. | B |
| 23 | Checks | KEPT expanded-only | Mailbox record `checks[]` as `name=status` pairs only. Check output text is never stored on the record and never rendered. Not in compact (width); this row is beyond the ticket's minimum list and earns its expanded place cheaply (class A). | A |
| 24 | Prompt / payload text | **CUT** | Journal `AgentRecord.prompt`/`systemPrompt`, tool payloads, checkpoint prompts (`formatNavigatorRun` prints some upstream; the local panel does not), mailbox `summary`, `next`, `risks[]` free text. The local reader already drops payloads by design; the display model must never reintroduce them. `status()` slicing `summary` to 60 chars is existing CLI behaviour this prototype explicitly does not copy into the panel. | n/a |
| 25 | Pending-ask question text | **CUT (always)** | Mailbox `pending_ask.question` exists and is exactly the sensitive class the ticket bans. Only presence metadata is displayable: `pending_ask.message_id` and `pending_ask.asked_at` (expanded). The fixture (section 4) plants a credential-like string in this field and in journal prompt/summary fields and asserts it appears in no output. | n/a |
| 26 | Decorative / animated indicators | **CUT** | No spinner frames, no state glyphs. Installed `host-view.ts` animates a running glyph by wall-clock frame (`workflowSpinner[Math.floor(now/80) % ...]`) and maps states to glyphs (`RUN_STATE_GLYPH`, `AGENT_STATE_GLYPH`); that is upstream presentation. The local panel renders state as literal text from rows 10/18/19 so every visible token traces to a record field. | n/a |

Counts: 26 rows - 10 kept compact (rows 1, 3, 5-label, 6, 9, 10, 12, 17,
18, 19), 12 kept expanded-only (rows 2, 4, 7, 8, 13, 14, 15, 16, 20, 21,
22, 23), 4 cut (rows 11, 24, 25, 26). Rows 2, 9 (journal part), 12, 13, 14,
15 require the marked reader-additions; before those land they render
`unknown` via their stated fallbacks.

## 2. Layout

Terminal-width assumption: design width **80 columns**; the panel must
remain truthful at 60 and must degrade (not wrap-mangle) at 40. Width is
read from the host terminal at render time; no fixed-width padding is
assumed beyond truncating whole field tokens (section 2.3).

### 2.1 Compact view (default, maximum 5 lines)

Header line = mailbox run id (`entry.run` / `ORCH_RUN`) + counts of records
by lifecycle state. Then one line per active (non-CLOSED) ticket, priority
order: BLOCKED/ask first, then WORKING/DEVELOPMENT, then ASSIGNED, then
READY (upstream `navigatorAttentionSort` precedent); overflow folds into
the `+N more` line so the block never exceeds 5 lines.

```
orch run=run-2026-12-11-a tickets: 2 active 1 blocked
#291 WORKING role:product-designer run:pew-9f31 branch:prototype/orch-08 phase:spec elapsed:12m review:unknown
#288 BLOCKED role:unverified run:pew-77c0 branch:ticket/288-e3 elapsed:unknown review:blocked ask:ask:3f9a
+1 more
```

Every token maps to a field-table row: ticket (1), status (10), role (6),
run (3), branch (17), phase (9), elapsed (12), review (18), blocker (19),
`+N more` = overflow count of row 1. There are no state glyphs, no
spinners, no colour-only meaning: state, role, and review are literal text.

### 2.2 Expanded view (per-ticket detail, opened for one ticket)

```
#291 WORKING lifecycle:running
  run: pew-9f31 (parent: pew-80aa source: pew-80aa lineage: pew-10bb)
  workflow: prototype-spec        [row 2: unknown until reader-addition]
  agent: master-1 journal:agent-3 state:running depth:1
  role: product-designer          [stamp: pi-herdr-orchestrator]
  model: anthropic/claude-x thinking:high alias:unknown
  phase: spec (mailbox: spec)
  elapsed: 12m as of 2026-12-11T10:04:31Z tokens: 48210 cost: 0.4123
  retries: 0 attempts: 1
  worktree: /root/.../orch08-proto branch: prototype/orch-08
  review: provider=gga status=PASS binding=verified
  liveness: OK (live) session: 3f9a2b1c...
  checks: mailbox=PASS binding=PASS
  ask: none pending
```

Expanded-only rows render in this fixed order (2 workflow, 4 lineage,
5 journal agent, 7 alias, 8 model/thinking, 13 tokens, 14 cost, 15
retries, 16 worktree path, 20 liveness, 21 session, 22 depth token - the
indent in section 2.1 is depth for compact multi-agent lines, 23 checks).
Children in the same run render indented under their parent agent when the
expanded ticket's run has a `parentId` chain (section 4 fixture).

### 2.3 Narrow-width collapse order (compact)

Tokens are dropped whole, in this order, never mid-value except run id and
ticket id (truncated with the overflow count still exact):

1. `phase:` (row 9) - first to go; available again on expand.
2. `elapsed:` (row 12) - second; stale behaviour is preserved by the
   `[stale]` suffix (row 20), which is never dropped.
3. `branch:` (row 17).
4. `agent` label (row 5 compact part).

Never dropped at any width: ticket (1), status (10), `role:` (6, including
the literal `unverified`), run (3, truncated), `review:` (18), blocker
(19). At 40 columns the line is approximately
`#291 WORKING role:unverified run:pew-9f31... review:unknown ask:ask:3f9a`
and the header still fits; below 40 the panel renders header + counts only
and says so (`narrow: expand for detail`), rather than wrapping tokens.

## 3. Refresh policy

Bound (the acceptance number): **at most 4 renders per second** - minimum
250 ms between renders, trailing render guaranteed (the last dirty state
always renders once the window opens). This mirrors the tried surfaces:
Gentle coalesces per-delta renders to one frame per 400 ms
(`RENDER_COALESCE_MS`, ORCH-02 audit-gentle) and installed PEW throttles
progress refresh to 1 per 1000 ms (`WORKFLOW_PROGRESS_REFRESH_MS` in
`host-view.ts`). 4/s is the prototype bound; Decision 2 (section 6) asks
the operator to confirm it against 1/s.

- **Dirty-check first, render second.** Every trigger (watch event, poll
  tick, expand/collapse, width change) rebuilds only the display
  projection (the exact strings/values of section 1 for visible tickets)
  and renders only if that projection differs from the last rendered one.
  Unchanged projections cost a comparison, not a frame. This is the local
  counterpart of Gentle's digest-memoised rail; the digest here is over
  displayed fields only, so an invisible field change (e.g. `summary`)
  causes no render and no read of that field into the display model.
- **No immediate-render path.** Gentle renders summary changes immediately;
  this panel deliberately does not. A blocker arriving inside the 250 ms
  window renders at the trailing edge, at most 250 ms late. Stated plainly:
  bounded staleness by design, no exceptions for "important" fields, so the
  bound is auditable.
- **Event sources.** Mailbox: `fs.watch` on the run directory is the
  primary trigger (class A); if watching is unavailable (platform/filesystem),
  fall back to polling the directory listing + `readReports` at 1 s. Journal:
  poll at 2 s, bound runs only, `state.json` mtime checked before any read;
  `snapshot.json` (role/model/alias rows) re-read only when its mtime
  changed since the last successful read. Herdr liveness (class C): only
  while expanded, at most one `herdr agent list` per 5 s, result cached for
  the expanded ticket + its run siblings. Clock (class D): a 1 s tick
  recomputes only the `[stale]` token and age comparisons; it reads no
  files and renders only if a token flips.
- **Stale/unknown semantics.** A failed read (journal missing or ambiguous
  - `readPewRun` throws on multiple matches - mailbox file malformed,
  snapshot absent) marks exactly the affected fields `unknown` and appends
  `[stale]` to the affected token group until a later read succeeds. The
  last good value is never shown as live: either the field shows its fresh
  value, or it shows `unknown` + `[stale]`. `unknown` is also the literal
  render for legitimately absent metrics (rows 12-14), following the
  mailbox's own rule: "A metric the runtime never exposed is unknown, never
  zero." Recovery is automatic on the next successful poll/watch; no
  manual refresh command is required.
- **Load measurement (ticket benchmark clause).** The prototype build must
  count, over the section 4 synthetic load: renders attempted vs renders
  emitted (dirty-check skips), journal reads, and mailbox reads, and report
  renders/sec against the 4/s bound. Re-measurement of the real build is
  ORCH-10, not this prototype.

## 4. Fixture plan

Synthetic events only; no live run, no real credentials. The fixture build
(feeds the prototype renderer, asserts on rendered strings) contains:

1. **Three-agent run with a depth-2 child.** One PEW run (`pew-fix-1`)
   bound to ticket `#291`: root agent (depth 1, `parentId: null`, stamped
   role `product-designer` in snapshot `agentConfigurations.settings`),
   child agent (depth 2, `parentId: <root>`, stamped role `developer`),
   and a third agent by a different ticket in the same mailbox run with
   **no stamp** - renders `role: unverified` at every width and in JSON
   debug output; assert the strings `expectedRole` and any guessed role
   never appear as the role value.
2. **Sensitive payloads that must never render.** A credential-like token
   string `sk-FAKEfixture0credentialLikeTokenDoNotRender000` planted in:
   `pending_ask.question`, mailbox `summary`, journal agent `prompt`
   field, and a checkpoint prompt. Assertion: the token substring appears
   in none of compact output, expanded output, `[stale]` variants, or any
   debug/JSON dump of the display model. Blocker row shows only
   `ask:<message_id>` (row 19).
3. **Empty run.** Mailbox directory with zero records: header renders
   `tickets: 0`, no per-ticket lines, no error, no placeholder ticket.
4. **Unknown-state run.** Bound ticket whose journal directory is absent;
   ambiguous run (two directories claiming one runId); `evidence_binding:
   null`; `usage` with the `unknown` sentinel; `pending_ask: null` and
   state not BLOCKED. Assertions: affected fields render `unknown` +
   `[stale]` where a read failed, `review: unknown`, `elapsed: unknown`,
   no blocker token, and no crash. A second phase of the fixture restores
   the journal and asserts values appear without restart (auto-recovery).
5. **Synthetic load.** 200 mailbox/journal mutations injected within 1 s
   (mixed no-visible-change and visible-change events): renders emitted
   <= 4 in that second plus exactly one trailing render; dirty-check skip
   count reported. This is the coarse overhead evidence the ticket asks
   for (ORCH-10 re-measures the real build).

## 5. Upstream vs local split (ownership rows 31-32)

Row 31 (generic agent/run view) is **upstream-PEW**; row 32
(ticket/Herdr/mailbox panels) is **local-this-repo**
(`docs/architecture/ownership-split-preliminary.md`). The Oracle appendix
section (3) already corrected the first draft of this split: PEW 6.4.0
ships the generic views, so slice U8 exists only for itemised field gaps
found against them. Applied here:

**Already upstream - NOT rebuilt, NOT re-proposed:**

- `host-view.ts`: `formatWorkflowProgress` (header, phase fold/expand,
  budget line, agent rows), `formatNavigatorDashboard`,
  `formatNavigatorRun` (workflow/run/status/phase/cwd/budget/models/
  aliases/agents with model, attempts, retries, accounting,
  checkpoints, worktrees), `formatAgentDetail` (state, structural path,
  model, tools, attempts, duration, accounting, error),
  `formatBudgetStatus`/`formatCompactBudgetStatus`
  (`budget`/`budgetVersion`/`usage`/`budgetEvents` already persisted and
  formatted - the deleted U5), `formatWorkflowTreeLine` and the phase
  dashboard.
- `background-widget.ts` (max 10 rows, `MAX_ROWS`), the trajectory web UI,
  and `agents-workspace.ts` - generic agent surfaces.
- PEW `workflowProgressBlock` refresh throttling (1 s
  `WORKFLOW_PROGRESS_REFRESH_MS`) - cited as precedent, not copied.

**Proven locally by this prototype (row 32 + the join):**

- The field table itself: which upstream-journal fields join to which
  mailbox fields per ticket (`pew_binding.runId` -> journal run;
  `settingsRole` stamp -> role; `evidence_binding.review.status` ->
  review token), including CUT decisions (rows 11, 24-26) that are local
  policy, not upstream gaps.
- Ticket/branch/worktree-path/review/blocker/ask-presence/stale panels
  from mailbox records - data PEW does not own and must not learn about.
- Reader-additions (raw JSON fields in `pew-run-reader.mjs`: `workflowName`,
  `phase`, `usage`, `attempts`, `accounting`) - local read-model
  extensions over files PEW already wrote; no PEW code imported or copied.
- The dirty-check/coalesce policy over the local projection (section 3)
  and the sensitive-field exclusion at the reader/display boundary
  (sections 1, 4).
- Text-only state rendering (row 26): a local presentation decision to
  diverge from upstream glyph/spinner formatting in this panel; it is not
  filed as an upstream change.

If the prototype finds a generic field that host-view cannot render from
`PersistedRun` + snapshot, that itemised gap - and only that gap - is the
candidate U8 slice. None is claimed in this spec.

## 6. Decisions for the operator

Plain language; recommendation first in each. These three go to the
operator verbatim.

**Decision 1 - Compact fields: what stays visible, what collapses first?**
Recommendation: keep ticket, status, role, run id, branch, review, and any
blocker on the one-line compact view at every width; drop phase first, then
elapsed, then branch as the terminal narrows (never drop role - an
unstamped agent must keep saying `role: unverified`). Cost of this choice:
phase and elapsed disappear on narrow terminals until expanded. Cheaper
alternative considered: a minimal 3-field line (ticket, status, blocker)
that is legible at 40 columns but hides role/run/review until expanded.

**Decision 2 - Refresh rate: how nervous may the panel look?**
Recommendation: at most 4 renders per second, dirty-checked, with a
guaranteed trailing render; journal polled every 2 s for bound runs only;
elapsed shown as-of the last read, never ticking live. Cost of this choice:
a new blocker can appear up to 250 ms late, and elapsed can look frozen
between reports - both are the honest consequence of showing only measured
values. Calmer alternative: at most 1 render per second (the upstream PEW
throttle), which looks steadier but delays every change by up to a second.

**Decision 3 - Expanded view: open it yourself, or open it for you?**
Recommendation: expanded detail opens only when the operator asks for it
(one toggle key/command per ticket); the panel never auto-expands.
Auto-expanding on BLOCKED/ask was considered and rejected because it would
move the operator's screen for them and blur the refresh bound. Cost of
this choice: one extra keystroke to see why something is blocked - the
compact line always shows that it is blocked and the ask id. Alternative:
auto-expand only on a new pending ask, never on other states.
