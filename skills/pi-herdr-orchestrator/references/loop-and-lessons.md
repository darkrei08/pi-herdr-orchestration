# Bounded loop and lessons

Use this reference when a task has a blocking finding and needs another fix round, or when a lesson from earlier work should inform the fix.

The loop is a policy over existing records, not a new engine. It keeps no state file: the round counter is the graph node's `retry_count`, the history is the mailbox, and the lesson store is Engram. PiWorkflow remains the only scheduler.

## Where it sits

```
fix stage -> verify stage -> review stage
                 |
                 v
        orch_loop_step (decides, does not launch)
                 |
                 v
   retry  -> workflow runs the fix stage again
   pass   -> the review evidence owner reports READY
   others -> master decides
```

`orch_loop_step` applies at most one graph `retry`, writes one round report to the mailbox, and returns the bounded loop record. It never launches an agent and never declares success.

## Decisions, first match wins

| Decision | Meaning |
| --- | --- |
| `closed` | The task is `CLOSED`; the master reconciles. |
| `human` | A `pending_ask` exists; wait for `orch_reply`. A human question outranks the loop. |
| `budget` | Mailbox `budget_block` or an exhausted graph budget; the master decides. |
| `pass` | Every required check is `PASS` and the terminal evidence binding is verified. |
| `blocked` | Evidence identity mismatch, no writer target, or a malformed record. |
| `stalled` | The same finding id as the previous round: no progress. Stop and reconsider. |
| `cap` | The round cap is reached; escalate to the operator. |
| `retry` | Blocking finding, budget available, writer target present: run the fix stage. |
| `replay` | The graph already advanced for this round; resume, do not retry twice. |
| `wait` | The node is running and no blocking report exists yet. |

## Round and bound

- `round = max(node.retry_count, usage.agent_launches) + 1`. Both counters describe consumed attempts, and the larger one wins so a missing `retry_count` cannot unlock an extra launch.
- `max_rounds = min(policy.maxRounds ?? 3, graph.budget.maxRetries ?? 3)`. Three is the documented review cap, not an arbitrary default.
- The mailbox run budget is a second independent bound; an `unknown` metric never proves a breach.

## Replay versus re-execute

Replayed, never re-run: the finding and its evidence ref, mailbox `seq` and message ids, recorded graph transitions, prior `PASS` checks (the mailbox drops them when the candidate changes), resolved findings, and lessons already selected.

Re-executed: the fix stage in the same worktree (so the diff stays cumulative), the verify stage for failed or changed checks, and the review stage for the new candidate. A review is bound to one exact candidate and is never reused.

## The loop record

The record (schema `repo-orchestrator-loop-v1.json`, version `repo-orchestrator/loop/v1`) is stored as the round's mailbox evidence, so no new mailbox field is needed. It carries the decision, the entry finding with its evidence ref, what was replayed, what will be re-executed, the advisory lessons, the exit reason and the copied usage.

Write order is evidence, graph retry, mailbox report. A failure throws; nothing reports a silent partial success.

## Lessons

A lesson is one Engram observation under the project identity (`.git/engram-project-identity.json`), scope `project`, with `kind: "lesson"` and a stable `topic_key` of `lesson:<project>:<slug>`. The upsert key is the topic key: a re-confirmed rule updates the same observation.

```json
{
  "v": "repo-orchestrator/lesson/v1",
  "kind": "lesson",
  "topic_key": "lesson:pi-herdr-orchestration:mailbox-candidate-invalidation",
  "project": "pi-herdr-orchestration",
  "scope": "project",
  "statement": "A new candidate invalidates every prior PASS check; never carry a check across candidates.",
  "trigger": {"paths": ["skills/pi-herdr-orchestrator/scripts/mailbox.mjs"], "checks": ["unit"], "phase": "IMPLEMENT", "finding_class": "blocking-review"},
  "validity": {"last_validated_at": "2026-12-09T00:00:00Z", "stale_after_days": 30, "file_hashes": {}},
  "confidence": "verified"
}
```

- `statement` is one imperative sentence, at most 280 characters, no newlines.
- `confidence` is `candidate`, `verified` or `superseded`. The id is computed, never supplied.
- No secrets, logs, diffs, transcripts or personal data. A lesson is a rule, not evidence.

### Staleness

A lesson is stale, and never injected, when any of these holds: its TTL expired; its source candidate is no longer an ancestor of the current candidate; a recorded file hash changed or the file is gone; another observation with the same topic key is newer; or the observation is missing from the export. Git wins over a lesson. Reading never refreshes `last_validated_at`; only a later confirmation does.

### Read-back

- At loop entry, one bounded Engram read through the repository's existing seam: `ORCH_ENGRAM_VERIFY_COMMAND` (default `engram`) with `export <tmpfile>`, 30-second timeout, temp file removed.
- At most five lessons are injected, each at most 280 characters plus its id, ranked by path overlap then confidence.
- A lesson is read before a retry, never at terminal report time, and never as a substitute for a check.

### Write policy

After a round exits (`pass`, `cap` or `stalled`), the reviewing agent may propose at most one lesson in `lessons.proposed` and write it with the Engram tool surface (`mem_save`/`mem_update`) when it judges the rule durable. New lessons start at `candidate`; a second independent confirmation promotes the same topic key to `verified`. The loop never writes, promotes or deletes a lesson.

## Failure semantics

- Engram unavailable: `lessons.status` is `NOT RUN`, zero lessons applied, and the loop continues unless `policy.requireLessons` is set.
- Malformed observation: skipped, never partially applied.
- Graph persistence failure: throw, no partial state.
- Mailbox failure: throw; the evidence ref is already on disk and in the graph reason.
- Herdr unavailable: the loop does not depend on it; liveness stays unverified and the master decides.

## Files

- `skills/pi-herdr-orchestrator/scripts/loop-supervisor.mjs` - pure loop policy and record.
- `skills/pi-herdr-orchestrator/scripts/lessons.mjs` - lesson schema, staleness, selection, Engram seam.
- `schemas/repo-orchestrator-loop-v1.json` - the loop record crossing the tool boundary.
- `docs/issue-254-loop-and-lessons-design.md` - the full design and its open questions.
