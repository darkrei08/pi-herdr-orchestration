# Project memory and continuity

## Memory layout

Repository memory is in-tree Markdown under `.ai/` — it is authoritative, reviewed
in PRs, and travels with the clone: `CONTEXT.md` (architecture), `conventions.md`,
`directives.md`, `todo.md`, and `decisions/` (ADRs). Engram (gentle-engram) is the
local query cache: it holds session memory, handoffs and semantic recall, is
git-ignored here (`.engram/`), and is rehydrated from `.ai/` on a fresh clone via
`aimem bootstrap`. On conflict the `.ai/` Markdown wins. Do not let a durable
decision live only in Engram.

Use the installed Gentle/Engram interface if available. Hydrate only decisions, constraints, previous attempts and conventions relevant to this task. Compare remembered status against Git, PRs, remote branches and CI.

Persist durable rationale, architectural decisions, verified root causes and solutions, conventions, validated commands, recurring failure modes, dependency constraints, accepted terminology, test requirements, unresolved blockers, limitations and links to Issue/PR/commit. Do not store secrets, raw chain-of-thought, speculative conclusions, raw logs, ephemeral errors or Git-reconstructible facts. Handoff: task, goal, status, branch, worktree, Pi session/pane, chief, commits, touched files, checks, decisions, risks, blockers and one exact next action.

Before a child Pi session or pane closes, save its development memory and handoff first. Record whether the work is stable enough for the stable branch or must remain on development, what the chief decided, and what the master still needs to decide. The chief then forwards the normalized memory summary to `[MASTER] Pi Herdr Orchestrator`. If persistence fails, keep the session open or write an authorized handoff artifact and report the failure; never close the session while its only useful context exists in the live transcript.

On another machine install the environment, clone the repository, restore accessible memory, rediscover tools, reconcile with Git, then resume. If persistent memory is unavailable, use an authorized project handoff and report its location; never pretend memory was saved.

## Lessons

A lesson is a durable rule distilled from a blocking finding, stored as one Engram observation under the project identity (`.git/engram-project-identity.json`), scope `project`, with a stable `topic_key` so a re-confirmed rule upserts instead of duplicating. The schema, staleness rules and selection bound live in `lessons.mjs` and [loop-and-lessons.md](loop-and-lessons.md).

A lesson is advisory: it informs the fix stage and can never satisfy a check, a review or a terminal mailbox state. The candidate-bound evidence gate remains the only authority for `READY`/`CLOSED`.
