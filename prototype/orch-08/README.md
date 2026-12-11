# ORCH-08 prototype sketch: compact native Pi interface

Runnable sketch built from `SPEC.md` in this directory (issue #291).
Plain Node.js standard library only, zero dependencies, single renderer
file. This is a throwaway prototype: it proves the field set, the
never-render rules, and the refresh bound over synthetic fixtures. It is
not a TUI and installs nothing.

## Run it

From the repository root:

```sh
# compact view (default fixture: fixtures/main.json)
node prototype/orch-08/slice.mjs

# expanded detail for one ticket (or every active ticket without --ticket)
node prototype/orch-08/slice.mjs --expanded --ticket "#291"

# other fixtures and narrow widths
node prototype/orch-08/slice.mjs --fixture prototype/orch-08/fixtures/unknown.json
node prototype/orch-08/slice.mjs --fixture prototype/orch-08/fixtures/empty.json
node prototype/orch-08/slice.mjs --width 40
node prototype/orch-08/slice.mjs --width 30

# simulated event burst through the coalescing renderer
node prototype/orch-08/slice.mjs --watch-sim prototype/orch-08/fixtures/burst-events.jsonl

# tests (13 tests, node:test, no framework)
node --test prototype/orch-08/slice.test.mjs
```

Sample compact output (verbatim, default fixture):

```
orch run=run-2026-12-11-a tickets: 2 active 1 blocked
#288 BLOCKED role:unverified run:pew-fix-1 agent:audit-1 branch:ticket/288-e3 phase:spec elapsed:12m review:unknown ask:msg-3f9a
#291 WORKING role:product-designer run:pew-fix-1 agent:master-1 branch:prototype/orch-08 phase:spec elapsed:12m review:PASS
```

Priority order puts the BLOCKED ticket first (SPEC section 2.1); the
CLOSED fixture record is excluded from both views and from the counts.

## Input shape

One fixture JSON object describes one mailbox run plus the bound PEW
journal fields (the reader-addition shapes of SPEC section 1):

- `run`, `now` (ISO, makes stale checks deterministic), `staleMs`
- `records[]`: mailbox records with `task`, `agent`, `state`, `lifecycle`,
  `phase`, `branch`, `checks[]`, `usage{wall_ms,tokens,cost_usd}`,
  `updated_at`, `identity.session`, `pending_ask{message_id,asked_at,question}`,
  `evidence_binding{status,review{provider,status}}`, and
  `pew_binding{runId,parentRunId,sourceRunId,lineageRootRunId,branch,worktreePath,state}`
- `journal`: the bound run (`id`, `workflowName`, `phase`, `state`,
  `usage{durationMs,tokens,costUsd}`, `retry{sourceRunId,lineageRootRunId}`,
  `worktrees[].path`, `agents[]` with `id,name,label,parentId,state,model{provider,model,thinking},attempts,sessionId,accounting{...}`)
- `snapshot`: `agentConfigurations[]` (`agentId`, `settingsRole` or the
  nested `settings["pi-herdr-orchestrator"].role` stamp, `model`) and
  `modelAliases` (alias to `provider/model` target string)
- `journalError`: `null`, `"absent"`, or `"ambiguous"`. When set, every
  journal-derived field renders `unknown` with `[stale]`, exactly as a
  failed journal read would. Clearing it is the recovery path: the next
  render shows the journal values with no restart (covered by a test).

Fields the renderer never reads into the display projection: mailbox
`summary` and `next`, journal agent `prompt` and checkpoint prompts,
`pending_ask.question`, and `pew_binding.expectedRole`. The first four
classes are SPEC rows 24-25 (CUT). The expected role is an expectation,
never the role (SPEC row 6): only the snapshot stamp counts, and with no
stamp the render is the literal `role:unverified` at every width.

Unknown and missing values always render as the literal text `unknown`
(metrics included, never `0`, never a mailbox echo dressed as journal
truth, never a stale value shown as live).

## Field table (from SPEC section 1)

| # | Field | Placement | Source | Cost |
|---|---|---|---|---|
| 1 | Active ticket | compact | mailbox `task`, one line per non-CLOSED record | A |
| 2 | Workflow name | expanded only | journal `workflowName`; absent renders `workflow: unknown` | B |
| 3 | PEW run id | compact | `pew_binding.runId`; unbound renders `run: unknown` | A |
| 4 | Parent / source run id | expanded only | `pew_binding.parentRunId` / `sourceRunId`, journal `retry.*` | A refreshed by B |
| 5 | Agent name/label | compact label, expanded journal id | mailbox `agent`; journal `agents[].{id,name,label,state}` kept separate | A / B |
| 6 | Role | compact, with unverified state | only the snapshot stamp `settingsRole`; no stamp renders `role: unverified` | B |
| 7 | Model alias | expanded only | `modelAliases` target equal to the resolved model, else `alias: unknown` | B |
| 8 | Model + effort | expanded only | journal `model{provider,model,thinking}`; effort is `thinking` | B |
| 9 | Phase | compact | journal `phase` preferred, mailbox `phase` fallback; expanded shows `(mailbox: ...)` | B, fallback A |
| 10 | Status | compact | mailbox `state`/`lifecycle`; expanded adds the PEW run state as a separate token | A, expanded B |
| 11 | Dependencies | CUT | no typed source exists; never rendered | n/a |
| 12 | Elapsed | compact | journal `usage.durationMs` preferred, mailbox `usage.wall_ms` fallback; `unknown` sentinel propagates as `unknown` | B preferred, fallback A |
| 13 | Tokens | expanded only | journal `usage.tokens`, else per-agent accounting sum, else mailbox `usage.tokens` labelled `(reported)` | B |
| 14 | Cost | expanded only | journal `usage.costUsd`, else accounting `cost`, else mailbox `usage.cost_usd` labelled `(reported)` | B |
| 15 | Retries | expanded only | journal `attempts`, retries shown as `attempts-1`; mailbox `seq` is never a retry count | B |
| 16 | Worktree path | expanded only | `pew_binding.worktreePath`, else journal `worktrees[].path` | A refreshed by B |
| 17 | Branch | compact | `pew_binding.branch` preferred, mailbox `branch` fallback | A |
| 18 | Review state | compact token | `evidence_binding.review.status`; no binding renders `review: unknown` | A |
| 19 | Blocker | compact, only when present | in order: BLOCKED state, `pending_ask` as `ask:<message_id>`, `budget_block` as `budget:<dimension>`, blocked evidence binding. Absent otherwise; never `blocker: none` | A |
| 20 | Stale / liveness | expanded flag, compact `[stale]` | compact stale is computed from `updated_at` (default threshold 10 min); expanded liveness needs a Herdr poll and renders `unknown` in this sketch | C expanded, D compact |
| 21 | Session id | expanded only, abbreviated | journal `sessionId` or mailbox `identity.session`, first 8 chars plus `...` | B / A |
| 22 | Depth | expanded only, as indent | `parentId` chain walk, 2 spaces per level beyond 1 | B |
| 23 | Checks | expanded only | mailbox `checks[]` as `name=status` pairs only | A |
| 24 | Prompt / payload text | CUT | never read into the projection, never rendered | n/a |
| 25 | Pending-ask question text | CUT always | only `message_id` (compact) and `asked_at` (expanded) render | n/a |
| 26 | Decorative indicators | CUT | state is literal text; no glyphs, no spinners, no colour | n/a |

Narrow-width collapse (compact, SPEC section 2.3): whole tokens drop in
the order `phase:`, `elapsed:`, `branch:`, `agent:`; ticket, status,
`role:` (including `unverified`), `run:`, `review:`, and any blocker
token never drop (the run value truncates with `...` keeping its
`run:` prefix). Below 40 columns the output is the header plus
`narrow: expand for detail`.

## Refresh bound

At most 4 renders per second: a minimum of 250 ms between renders with a
guaranteed trailing render, and dirty-check first. Every trigger rebuilds
the display projection (the exact strings above) and renders only if it
differs from the last rendered one; invisible-field changes therefore
cost a string comparison, not a frame, and cannot render at all. There
is no immediate-render path for "important" fields.

`--watch-sim` feeds one fixture snapshot per JSONL line (each line may
carry `atMs`, the simulated event time; default spacing is 10 ms per
line, and a line may wrap the fixture as `{"fixture": ...}`) through
that renderer and prints every emitted frame plus a summary line with
the render count and the simulated elapsed time.

### Coarse overhead result

Method: in-memory micro-bench over the main fixture, 5000 events with a
distinct journal phase per event (every event is a visible change, so
the dirty-check never skips), each event run through `renderCompact`
plus `CoalescingRenderer.push`/`flush` at 10 ms simulated steps, timed
with `performance.now()` on this host on 2026-12-11. Fixture cloning
happened before the timed loop. Result: 5000 events in 355.8 ms wall,
201 renders emitted (the 250 ms bound over the simulated span),
**about 14000 events per second processed**. This is a coarse sketch
number for ORCH-10 to re-measure against the real build, per SPEC
section 3; it says nothing about journal or mailbox read cost, which
this sketch does not perform.

## Fixtures

- `fixtures/main.json`: three-agent run `pew-fix-1` bound to #291 (root
  agent stamped `product-designer`, depth-2 child stamped `developer`
  via the nested settings stamp), a third agent on #288 with no stamp
  (renders `role:unverified`), a CLOSED record, and the sensitive token
  planted in `pending_ask.question`, mailbox `summary`, journal agent
  `prompt`, and the checkpoint prompt. Tests assert the token, the
  planted summary/prompt texts, and the planted expected-role strings
  appear in no compact, expanded, or watch-sim output.
- `fixtures/unknown.json`: bound ticket with the journal read failed
  (`journalError: "absent"`; journal and snapshot objects are present in
  the file but suppressed, simulating the failed read). Renders
  `unknown` plus `[stale]`; clearing the error in a test clone shows
  auto-recovery.
- `fixtures/empty.json`: zero records; header only, no error.
- `fixtures/burst-events.jsonl`: 20 simulated events at 100 ms spacing
  over 1900 ms; only invisible summary changes until event 10 flips the
  journal phase. Watch-sim emits 2 renders (18 dirty-check skips).

## SPEC deviations in this sketch

1. **Default width.** SPEC designs for 80 columns, but its own section
   2.1 example lines exceed 80 columns. The sketch therefore renders
   unlimited width when piped with no `--width`, uses the terminal width
   on a TTY, and exercises the section 2.3 collapse only through an
   explicit `--width`. At 40 columns the never-drop tokens still exceed
   40 characters (the SPEC example line does too); only the run value
   truncates.
2. **Expanded liveness is always `unknown`.** SPEC row 20 requires a
   Herdr agent-list poll (cost class C) for the expanded flag; the
   sketch performs no external poll and never claims a live state. The
   clock-derived `[stale]` marker still renders.
3. **Expanded first line** is `#291 WORKING state:running` (ticket
   status, then the PEW run state as a separate token) rather than the
   SPEC example's `lifecycle:running` wording, so no lifecycle value is
   invented.
4. **BLOCKED with no ask, budget block, or blocked binding** renders no
   extra blocker token: the status token already says `BLOCKED`, and
   SPEC row 19 defines no separate token for that branch.
5. **Compact includes the agent label** (`agent:master-1` after the run
   token) per row 5 "KEPT compact (label)" and the section 2.3 collapse
   order, although the section 2.1 example line omits it.
6. **Elapsed formatting** is coarse (`12m`, `45s`, `1.5h`, rounded);
   only the `unknown` propagation is contractual.
7. **`--watch-sim` elapsed** is the simulated stream span (last `atMs`),
   not host wall time, so runs are deterministic.
8. **Snapshot suppression on journal failure**: `journalError` also
   suppresses the snapshot stamp, model, and alias, because the snapshot
   lives in the same journal directory the failed read could not open.

## Checks

`node --test prototype/orch-08/slice.test.mjs` (13 tests) and
`npm run lint`. The repository lint (`scripts/lint.mjs`) collects every
`.mjs` file outside its skip list, so `prototype/` is covered by it;
no exemption is needed or used.
