# External repository decisions | 2026-12-04

Keep PiWorkflow scheduling, orchestrator policy, and mailbox evidence under their
current owners. Adopt a local mailbox history view, adapt eight upstream ideas,
and leave session attachment to the host runtime. No external dependency is adopted.

Local sources were checked in `dev` (`fbc10eb`); the cited files are unchanged on
this worktree's `origin/dev` baseline (`91b84a3`). Research wave evidence:
`ref:sha256:46601b6b619ac4db0d0506f9bd7a9bdb316f1b48609f794547b424f87d5ce841`.
This record documents source findings and proposed work, not live runtime validation.

## #189: ADAPT - SkillOpt task references

- **Observed ownership:** `orch_report` persists named checks, required checks,
  candidate identity and bound evidence in [`mailbox.mjs`](../skills/pi-herdr-orchestrator/scripts/mailbox.mjs).
  The orchestrator owns this evidence; SkillOpt owns replay and scoring.
- **External evidence:** SkillOpt's [`mine.py`](https://github.com/microsoft/SkillOpt/blob/1729976294d07511131d391063da5fce22353d60/skillopt_sleep/mine.py)
  infers outcomes from feedback and defaults mined tasks to `reference_kind: none`.
  The [Sleep README](https://github.com/microsoft/SkillOpt/blob/1729976294d07511131d391063da5fce22353d60/docs/sleep/README.md)
  treats heading checks as additive, not a substitute for an outcome check.
- **Decision:** Export opt-in, reviewed SkillOpt fixtures. Primary source: named
  required checks and their bound evidence on reviewed mailbox `READY`/`CLOSED`
  reports. Fallback: rerun an explicitly reviewed acceptance command (for example,
  `npm run lint`) against the recorded candidate and bind its exit/output evidence
  to the task. Reject missing or weak oracles, including prose, headings alone,
  `BLOCKED`/`NOT RUN`, and unbound verdicts; do not score them as task failures.
- **Residual gap:** There is no reviewed export to Sleep fixtures. The dry run
  reported on [#189](https://github.com/darkrei08/pi-herdr-orchestration/issues/189)
  showed no checkable references; it was not rerun here.
- **Follow-up:** In a separate task, export one positive fixture and reject one
  missing-oracle fixture; check for a non-`none` reference and a nonzero replay score.

## #192: ADAPT - Pi Herdsman ownership

- **Observed ownership:** The [runtime dispatch contract](../skills/pi-herdr-orchestrator/SKILL.md#runtime-dispatch-contract)
  assigns scheduling and child lifetime to PiWorkflow. [Coordination](../skills/pi-herdr-orchestrator/references/coordination.md)
  and [supervision](../skills/pi-herdr-orchestrator/references/supervision.md)
  assign policy, evidence and report-back to the orchestrator; Herdr is transport.
- **External evidence:** Herdsman's [coordination model](https://github.com/boadij/pi-herdsman/blob/8efcb3080ecbf6347c031445ed05f8d673cafaad/docs/concepts/coordination.md)
  separates execution ownership, supervision and placement. Its checked
  [`package.json`](https://github.com/boadij/pi-herdsman/blob/8efcb3080ecbf6347c031445ed05f8d673cafaad/package.json)
  says `0.58.0`; [local alignment docs](../README.md#current-herdsman-alignment) cite `0.55.0`.
- **Decision:** One execution owner per task. Herdsman may own a separately
  delegated generation, never a PiWorkflow-owned assignment. No dual assignment,
  shared mailbox run ID, or adoption of Herdsman scheduling APIs.
- **Residual gap:** The local pin is older and the mixed-install ownership rule
  was not explicit in the alignment documentation.
- **Follow-up:** Update the alignment docs with the checked upstream pin and this
  ownership rule; leave packages and runtime unchanged.

## #193: REJECT - Attachable child sessions

- **Observed ownership:** [Coordination](../skills/pi-herdr-orchestrator/references/coordination.md#pane-registry)
  makes PiWorkflow and its Herdr adapter responsible for session placement;
  [supervision](../skills/pi-herdr-orchestrator/references/supervision.md#idempotent-recovery)
  gives the orchestrator evidence reconciliation and bounded retry decisions.
- **External evidence:** pi-subagentura's [README](https://github.com/lmn451/pi-subagentura/blob/d88bc50585d9d9a698ffcf8f5f874fde8efea941/README.md)
  describes attachable child sessions and opt-in routing. Its [architecture](https://github.com/lmn451/pi-subagentura/blob/d88bc50585d9d9a698ffcf8f5f874fde8efea941/architecture.md)
  uses runtime job registries and distinguishes a session transcript from a completion receipt.
- **Decision:** Attach and continue remain host-runtime capabilities; PiWorkflow
  owns resumption of its runs. Do not add a second session registry or treat
  attachment as completion evidence.
- **Residual gap:** This repository does not guarantee attachment or resumption
  on any particular host transport.
- **Follow-up:** None in this repository.

## #194: ADAPT - Child sandbox policy

- **Observed ownership:** [`worktree-factory.mjs`](../scripts/worktree-factory.mjs)
  creates Git worktrees and [dispatch](../skills/pi-herdr-orchestrator/references/dispatch.md#ownership-reservation)
  reserves one writer per worktree. That isolates Git changes, not host privileges.
- **External evidence:** Sandcastle documents interchangeable [sandbox providers](https://github.com/mattpocock/sandcastle/blob/8e75d9a9cb268a349534817d18e02b2b546ed436/docs/guide/sandbox-providers.md)
  and separate [branch strategies](https://github.com/mattpocock/sandcastle/blob/8e75d9a9cb268a349534817d18e02b2b546ed436/docs/guide/branch-strategies.md),
  including automatic merge-to-head. Its provider defaults differ in what they expose.
- **Decision:** Specify an optional adapter at the child launch boundary with
  explicit filesystem, credential, process and network profiles. If requested
  isolation is unavailable or unverified, block launch rather than falling back
  to the host. Do not adopt Sandcastle scheduling or merge behavior.
- **Residual gap:** Worktree-only children still inherit operator privileges;
  no provider or effective profile is validated here.
- **Follow-up:** Specify one restricted profile and its denial fixtures. Evaluate
  Bubblewrap, Seatbelt and a container against that profile before claiming support.

## #195: ADAPT - Worktree audit and safeguards

- **Observed ownership:** [`worktree-factory.mjs`](../scripts/worktree-factory.mjs)
  owns creation, lifecycle checks and authorized cleanup. `audit` prints Git
  porcelain; `status` inspects one worktree and refreshes the inventory sidecar.
- **External evidence:** Worktrunk's [remove](https://worktrunk.dev/remove/) docs
  show branch-addressed removal and controls for keeping or deleting the branch.
  Its [hook](https://worktrunk.dev/hook/) docs describe automatic lifecycle commands.
- **Decision:** Extend the existing factory with a structured, read-only audit
  keyed by path and branch, creation preflight and partial-create diagnostics,
  and a portable detection-only process ownership blocker. Unknown ownership
  must not authorize removal. Reject automatic hooks, copy-on-write caches,
  force removal and process killing.
- **Residual gap:** There is no structured clone-wide audit or process ownership
  evidence in the cleanup decision; a failed add can require manual reconciliation.
- **Follow-up:** Verify dirty, unpublished, partial-create, active-process and
  unknown-process cases in temporary clones without weakening existing removal safeguards.

## #196: ADAPT - Mailbox projections and checkpoints

- **Observed ownership:** [`mailbox.mjs`](../skills/pi-herdr-orchestrator/scripts/mailbox.mjs)
  holds per-run task state, evidence, budget data, and ask/reply events under the
  [state protocol](../skills/pi-herdr-orchestrator/references/state-protocol.md).
  The master and operator retain decision authority.
- **External evidence:** Paperclip's [README](https://github.com/paperclipai/paperclip/blob/ca2107583786f80800be3a895edaa33e21204b73/README.md)
  links goals, tasks and budgets through a server and UI. Its [approvals guide](https://docs.paperclip.ing/guides/day-to-day/approvals/)
  distinguishes approval, rejection and revision requests.
- **Decision:** Keep only local mailbox additions: optional goal/parent refs, a
  read-only thread projection, and typed human checkpoint outcomes. These record
  decisions without replacing authorization. Reject the server, UI and database.
- **Residual gap:** No typed thread projection or cross-run operator budget
  enforcement exists in the mailbox. The latter remains outside this proposal.
- **Follow-up:** Specify one thread and checkpoint fixture using existing mailbox
  events, including an older entry without goal/parent refs. Service-level work
  belongs on map #90, not in this mailbox change.

## #198: ADAPT - Deterministic review scope

- **Observed ownership:** The [reviewer profile](../skills/pi-herdr-orchestrator/reviewer-profile.gga)
  selects file patterns and repository rules. [GGA](../skills/pi-herdr-orchestrator/references/guardian-angel.md)
  owns the review gate; the mailbox verifies evidence against the candidate.
- **External evidence:** OpenCodeReview's [delegate skill](https://github.com/alibaba/open-code-review/blob/999affc6cd0e2488bffdaf9f54875c7c51953680/skills/open-code-review-delegate/SKILL.md)
  selects changed files, resolves rules and batches related files.
  [`resolver.go`](https://github.com/alibaba/open-code-review/blob/999affc6cd0e2488bffdaf9f54875c7c51953680/internal/diff/resolver.go)
  matches quoted code to diff hunks or file content to locate comments.
- **Decision:** Produce a local deterministic manifest and review bundles from
  the exact candidate diff and applicable rules. Validate finding paths, lines
  and quoted code against that snapshot. CodeGraph can suggest context but cannot
  define scope or position. Do not add another review gate.
- **Residual gap:** Candidate binding does not validate each finding's location;
  the current gate has no deterministic bundle artifact.
- **Follow-up:** Fixture one multi-file diff with a stable manifest and findings
  with correct, stale and out-of-scope locations.

## #199: ADAPT - Source-bound memory references

- **Observed ownership:** [Memory guidance](../skills/pi-herdr-orchestrator/references/memory.md)
  assigns durable project rationale to Engram; mailbox hashes attest evidence
  content, not whether code still supports a note. No `.ai/` tree exists here.
- **External evidence:** The MEX [README](https://github.com/mex-memory/mex/blob/e5d4b93c84f09b946edc890859c7479700c2ee52/README.md)
  describes repository notes and hook-based delivery. [Knowledge checks](https://github.com/mex-memory/mex/blob/e5d4b93c84f09b946edc890859c7479700c2ee52/docs/design/knowledge-checks.md)
  use source fingerprints and distinguish changed evidence from unevaluable checks.
- **Decision:** Track only a repository-local reference manifest: Engram ref,
  scope, source check and hash/fingerprint, checked commit and last outcome.
  Engram retains note bodies. A read-only checker returns `fresh`, `changed` or
  `unknown`; missing evidence is never `fresh`. No MEX install, hooks or database.
- **Residual gap:** A fresh clone can carry pointers but cannot recover note
  bodies without Engram access; fingerprints cannot prove a note still holds.
- **Follow-up:** Prototype one reference and test matching, changed and
  unevaluable sources without mutating Engram or the manifest during checks.

## #200: ADAPT - Trace and cost reporting

- **Observed ownership:** [`mailbox.mjs`](../skills/pi-herdr-orchestrator/scripts/mailbox.mjs)
  owns usage deltas, totals and budget enforcement. The [execution report](../skills/pi-herdr-orchestrator/references/execution-graph.md)
  projects mailbox and PiWorkflow trajectory metadata read-only as `execution-report/v1`.
- **External evidence:** Langfuse's [Pi integration](https://langfuse.com/integrations/developer-tools/pi-agent)
  traces turns, model generations and tool calls. Its [token and cost docs](https://langfuse.com/docs/observability/features/token-and-cost-tracking)
  distinguish reported usage/cost from price-derived estimates and missing data.
- **Decision:** Project `execution-report/v2` read-only from supplied mailbox events
  and public runtime metadata: run/task/event/parent IDs, event kind, timestamp,
  sequence, phase/state, evidence refs, `usage.last` and totals, with provider/model attribution
  only when supplied. Preserve `unknown`. Do not parse raw transcripts, copy
  prompt/tool payloads, infer prices or add Langfuse as a dependency.
- **Residual gap:** Existing sources do not guarantee tool-event or per-model cost
  coverage, so not every budget breach can be attributed.
- **Follow-up:** Fixture v1 compatibility and v2 output with mixed known and
  unknown usage, retries and stable event ordering.

## #201: ADOPT - Local mailbox history

- **Observed ownership:** [`mailbox.mjs`](../skills/pi-herdr-orchestrator/scripts/mailbox.mjs)
  stores task records and append-only `events.jsonl`; `status` is a current view.
  [`worktree-factory.mjs`](../scripts/worktree-factory.mjs) records worktree path,
  commit and publication state in a separate sidecar.
- **External evidence:** The herdr-sessions [README](https://github.com/inlet/herdr-sessions/blob/05799276a663bc34fdf4100d1b636f6138cf2ec4/README.md)
  describes a newest-first view of closed sessions. [`sessions-history/main.js`](https://github.com/inlet/herdr-sessions/blob/05799276a663bc34fdf4100d1b636f6138cf2ec4/mods/sessions-history/main.js)
  also owns desktop resume actions, which are outside the mailbox's remit.
- **Decision:** Add read-only `mailbox history --run <id> [--task <id>]
  [--limit <n>] [--json]`, newest first. Show recorded transitions, final checks
  and evidence refs, and join worktree, commit and publication only where the
  recorded branch and candidate commit match the inventory. No writes, resume
  or herdr-sessions dependency.
- **Residual gap:** The CLI does not expose transition history or this join;
  older runs may lack matching sidecars and must not imply publication.
- **Follow-up:** Use a fixture with two tasks and a missing or mismatched sidecar
  to verify filters, order, JSON output and no filesystem mutations.
