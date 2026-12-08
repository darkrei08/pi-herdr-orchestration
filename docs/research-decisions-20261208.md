# Research decisions 2026-12-08

Source: one PiWorkflow run per research ticket, launched from worktree `worktree-map-ticket` (branch `worktree/map-ticket`). Each child was a read-only `pi-ext-roles` researcher with project context and MCP-capable extensions. No issue was commented on or closed, no file was changed by the children, and no publication happened.

Map state: the recorded map on `docs/ticket-map-20261129` (`odd/tasks/ticket-map-20261129.md`) is stale against live GitHub. It covers #90-#137; the current open research tickets are #151, #189, #192-#193, #194-#196, #198-#201 and #236, plus maps #90/#138/#202 and grilling/prototype #142/#143. This document records the decisions for the 12 open research tickets.

Ticket disposition rule: a ticket is only closable after its decision paragraph is published as an issue comment and linked from map #90. That publication was not authorized in this session.

## #151 Diagnose reviewLoop input rejection before delegated agent launch

Decision: adopt.

Adopt the verified root cause: both failed evidenze-review-loop runs passed `args` to the `workflow` tool as a JSON-encoded string, so `args.task` was undefined and reviewLoop's input validator rejected `{ task: undefined }` before any agent launch. This is not a version mismatch and not a role/model/tool defect: @piewf/pi-ext-roles runs only at agent preparation, which was never reached. Adopt a three-repository correction: pi-extensible-workflows makes the RESULT_INVALID error actionable and clarifies the `args` contract without making args object-only (the starter deliberately supports a plain string task); pi-herdr-orchestration requires structured object args for registered-function launches and documents a normalize/guard pattern with a dispatch contract test; @piewf/pi-ext-roles needs no change. Also record that workflow_retry replays the persisted snapshot args, so these runs cannot be fixed by retry; a new launch is required.

Follow-ups:
- pi-extensible-workflows `registry.ts`: include Value.Errors detail and received type in RESULT_INVALID.
- pi-extensible-workflows `host.ts`: clarify the args parameter description.
- pi-extensible-workflows `test/failures.test.ts`: actionable error plus `agentLaunches=0` for invalid args.
- pi-herdr-orchestration `references/execution.md` and `scripts/dispatch.test.mjs`: structured args rule and guard contract test.
- Verify: `npm run test:dispatch`, then `npm test && npm run lint && node scripts/check.mjs`.

Unverified: exact source test path inferred from dist; Pi 1.7 compatibility not tested; no live end-to-end stub reviewer run.

## #236 Evaluate live visibility for long-running terminal and SSH commands

Decision: adopt.

Adopt the existing Herdr pane workflow for long-running local and SSH commands instead of changing the Pi bash tool. Run the command in a Herdr pane, watch it with the pane's own live view (copy mode `prefix+[`, `/` and `?` search) or `herdr pane read <pane> --source recent-unwrapped --lines N`, gate progress on `herdr pane wait-output --match/--regex --timeout` (or `herdr agent wait --until ...` for agents), inspect state with `herdr pane process-info`, and answer prompts with `herdr pane send-text` / `send-keys` / `run`. Pi's bash tool is already correct for what it is: it streams to the UI at a 100 ms throttle, keeps only the last 2000 lines or 50 KB in model context while persisting the complete output to a 0600 temp log, returns exit code and wall time, has no default timeout, and deliberately ignores stdin, so it cannot answer an SSH installer prompt. The operator's 50 KB notice is display truncation, not data loss, and no runtime change is justified; the only separately scoped change worth filing is operator documentation of this workflow.

Follow-up: documentation-only ticket for a "long-running local and SSH commands" section (pane read/wait/process-info, copy-mode search, send-keys for prompts, display-only truncation warning, killed SSH client does not prove the remote command stopped).

Unverified: synthetic reproduction NOT RUN (read-only child without shell); owner of the exact "Live output follows" string not identified; remote SSH behavior not tested; macOS/Windows not tested.

## #201 Evaluate herdr-sessions for an operator view over completed orchestrator runs

Decision: reject.

Reject adopting or vendoring inlet/herdr-sessions, and keep the operator view in this repository: ship a read-only `mailbox history` command as a separate ticket rather than documenting that the Herdr desktop mod owns it. The external mod is a Herdr desktop-app-only session browser (it imports from `herdr`, requires `herdr-app`, Python 3, git and a logged-in `claude` CLI), and it reads agent-native transcripts under `~/.claude`, `~/.codex`, `~/.grok`, the OpenCode sqlite database and `~/.pi/agent/sessions`; it has no awareness of the orchestrator mailbox, run IDs, checks, evidence or publication state, so it cannot join a finished task with its worktree, commit and final checks. The local mailbox already persists everything needed for that join and `orch_status` renders the latest entry per task, but neither exposes a per-run history view, and `scripts/worktree-factory.mjs` only offers `create` and `audit` in this checkout (the ticket's claim that it has a `status` command is not true here). Because the gap is a core orchestrator report, the repository must not depend on the desktop app for it.

Follow-up: `mailbox history --run <R> [--task T] [--json]`, joining mailbox entries with `git worktree list --porcelain`, branch ahead/behind/upstream state and checks/evidence; allowed files `mailbox.mjs`, `mailbox.test.mjs`, the skill reference; verify with `node --test skills/pi-herdr-orchestrator/scripts/mailbox.test.mjs`.

Unverified: whether `worktree-factory.mjs status` exists on another branch; whether the desktop mod list is useful for orchestration.

## #200 Evaluate langfuse as the reference for agent trace and cost observability

Decision: adapt.

Adapt, not adopt. Langfuse's transferable contribution is a data vocabulary, not a deployment: each step is a typed observation (parent, start/end, level, status message, model, tool calls) whose usage and cost are open key-to-number maps; caller-provided costs override inferred ones, an unpriced value stays unknown instead of becoming zero, and trace/session totals are sumMap aggregates over those maps. This repository already owns the execution half upstream: PiWorkflow's AgentRecord carries per-agent model, accounting (input, output, cacheRead, cacheWrite, cost), attempts, duration, toolCalls with running/completed/failed state and attempt errors, while mailbox.mjs persists a task snapshot, an append-only events.jsonl and content-addressed evidence files, with unknown-aware run usage and budget blocking added in commit f90b0ce. So the minimum this repository owns is the projection and the report contract, not a second trace store: a child reports only state, summary, checks, evidence refs, branch/candidate and the usage totals the runtime does not expose; tool calls, retries, failures and per-model cost are derived by the master from the PiWorkflow trajectory, grouped by attempt model, and rendered read-only by execution-graph.mjs. Reject Langfuse's OTel ingestion, ClickHouse store, price catalog, evals, dashboards and prompt management: there is no hosted trace service here, provider cost already arrives from the runtime, and a local price table would become a second, stale truth.

Follow-up: project worker model, accounting, toolCalls and attempt errors into the execution graph plus a bounded per-model cost aggregate; allowed files `execution-graph.mjs` and `execution-graph.test.mjs`; verify with `node --test skills/pi-herdr-orchestrator/scripts/execution-graph.test.mjs`.

Unverified: whether the live trajectory payload includes accounting/model/toolCalls; Langfuse evaluated from source only; retry model-override aggregation semantics not tested.

## #199 Evaluate mex for repository-local memory with staleness detection

Decision: adapt.

Adapt, not adopt. The repository should stand up the in-tree layout the operator `AGENTS.md` already specifies (`.ai/CONTEXT.md`, `conventions.md`, `directives.md`, `todo.md`, `decisions/`, plus `.engram/chunks/` through the installed ai-memory-kit 0.1.0), because `aimem status` reports `warn .ai/ missing` and no `.ai/` directory exists in this worktree, the main checkout or any sibling worktree: memory that must travel with a clone currently lives only in the global Engram database and in `odd/tasks/`. This does not duplicate Engram: the project-memory protocol makes `.ai/` Markdown the authoritative, git-committed record and Engram the local query cache that is rehydrated from it, while `odd/tasks/*.md` keeps verbatim operator requests with no code anchors. mex itself is rejected as a dependency: its COMPATIBILITY.md lists Claude Code, Codex, Cursor, Antigravity, Gemini CLI, Copilot CLI, OpenCode, Devin and Kiro but not Pi, and beta.2 writes hooks only for Claude Code and Codex, so its defining behaviour (holding back notes the code has made false through deterministic held/changed/broken/unknown verdicts) cannot reach Pi sessions without new integration work. Take only its staleness principle: ai-memory-kit's staleness is advisory (`review_after_days`), so a follow-up should add repo-scripted, deterministic anchors for `.ai/` entries.

Follow-ups: `aimem init`, decide whether `.engram/chunks/` is committed (currently gitignored), update `references/memory.md`; add a deterministic staleness check script with tests.

Unverified: mex not executed; whether `.engram/chunks/` should be committed is undecided.

## #198 Evaluate open-code-review for deterministic review scope and file bundling

Decision: adapt.

Adapt, do not adopt. The repository's review evidence is already candidate-bound and complete after the fact (state-protocol.md requires file_hashes plus deleted_files to cover every file changed by the candidate, and the mailbox recomputes each hash), but nothing plans or bounds review scope before GGA runs: reviewer-profile.gga passes every changed file (`FILE_PATTERNS="*"`) to one reviewer with one RULES_FILE (AGENTS.md), and the attestation carries no per-finding position, so a finding that names the wrong line is invisible to every check. alibaba/open-code-review is a reference for exactly those two missing pieces and nothing else: its selectFiles is a pure pre-dispatch selection shared by `--preview` and the real run, its grouping step bounds review units deterministically (max 10 files per group, token-budget split, per-file fallback), its rule resolver matches rules per file path, and its line resolution verifies a comment's position by exact snippet matching against the diff, declining on zero or multiple hits. What is worth copying is that design shape (a bounded, hashable scope artifact produced before the reviewer, and findings whose position is mechanically verified against the candidate file), not the Go CLI with its providers, prompts, session store and viewer. Adopting the tool would also lose what the local contract already does better: the external pipeline has no candidate-bound review attestation.

Follow-ups: (A) deterministic scope artifact with `scope_digest` in evidence_binding; (B) path/start_line/end_line per finding verified against the candidate tree before READY; allowed files `state-protocol.md`, `reviewer-profile.gga`, `mailbox.mjs` and tests; verify `review-contract.test.mjs`, `review-digest.test.mjs`, then `npm test`.

Unverified: published benchmark numbers not reproduced; GGA snippet reliability not tested.

## #196 Evaluate paperclip as the reference model for cross-session agent dashboards and budgets

Decision: adapt.

Adapt. Paperclip is a Node.js server plus React UI with embedded PostgreSQL (a full control plane: org chart, budgets, governance, heartbeats, adapters, skills/evals, MCP gateway), while this repository's mailbox is a per-run file store under `.git/orchestrator/<run>` read by `orch_status`. Adapt only cross-run aggregation as a read-only CLI over sibling run directories, joining the existing per-task entries and reusing `orch_status`'s row/flag rendering instead of adding a store. Per-operator budget ceilings are rejected for this repository: `mailbox.mjs` records no token, cost or usage fields, `runDir` is keyed by `ORCH_RUN` with no operator identity, and the only budget is the per-run graph-supervisor budget with no recorded spend to enforce against. An out-of-terminal approval record/surface is also rejected here: `pending_ask`/`reply` plus `checks`/`evidence_binding` is a per-task question-answer primitive, not a durable approval ledger, and a shared approval UI needs a persistent service. Both rejected concepts belong in the #90 task-map/Kanban map, where `task-map-envelope/v1`, a TaskView projection and adapter-routed writeback already own cross-run views and approval gates.

Follow-up: separate ticket for the read-only cross-run mailbox CLI; route budget and approval concepts to #90.

Unverified: paperclip internals beyond its README; the installed package may be newer than this checkout (1.5.1 vs map 1.7.4); no live multi-run dataset inspected.

## #195 Evaluate worktrunk for branch-addressed worktrees, hooks and stale-worktree reporting

Decision: reject.

Reject worktrunk adoption and reject closing any of the three gaps inside `scripts/worktree-factory.mjs`. Gap 3 (cross-clone stale/unpublished reporting) is already solved on this machine by the installed worktrunk v0.83.0 `wt list`, which reported all 112 registered worktrees with integration state, uncommitted changes and unpushed counts in one command, while the local lifecycle model is slug-keyed and only 20 of 109 branch-bearing worktrees are `worktree/<slug>`, so a local aggregate would cover 18% of the real population. Gap 2 (post-create hooks) exists only inside worktrunk: hooks fire on `wt switch`/`wt merge`/`wt remove`, and this factory calls `git worktree add` directly, so installing worktrunk would not trigger hooks for factory-created worktrees; making hooks work means adopting worktrunk as the creation path, which is the separate adoption decision the ticket forbids bundling. Gap 1 (branch-addressed worktrees) conflicts with the repository's policy encoded in code: `buildWorktreePlan` derives branch `worktree/<slug>` and path `.worktrees/<slug>`, and promote accepts only `worktree/<slug> -> dev -> main`; worktrunk's path template sanitizes `/` to `-`, which would rename every branch, move every path and invalidate promotion rules and tests. The only follow-up worth filing is doc-only: point `docs/worktree-factory.md` at `wt list` and `wt hook post-start`, keeping `npm run worktree:audit` as the dependency-free fallback.

Important caveat: this worktree is many commits behind origin/main, where worktree-factory.mjs is 666 lines with status/promote/cleanup; any worker on #195 must read origin/main, not this checkout.

Unverified: `wt hook post-start` in a factory worktree not executed; worktrunk read from docs only.

## #194 Evaluate sandcastle for per-task agent sandboxing and branch-strategy parity

Decision: reject.

Reject sandcastle; the isolation contract stays worktree-only, with the residual risk stated explicitly. Isolation here is one Git worktree per task (`git worktree add -b worktree/<slug> .worktrees/<slug> <base>`), and first-session bootstrap only verifies Herdr identity and that the worktree is unchanged; there is no process, filesystem or network sandbox around a child agent. `mattpocock/sandcastle` (0.19.0, MIT, pre-1.0) owns agent launch: `run()` creates a worktree and starts an agent provider inside a sandbox, exposing it only through the returned handle. In this repository Herdr, not the launcher, creates and tracks each child Pi process, so wrapping dispatch in sandcastle would replace the Herdr pane transport rather than sandbox the agent Herdr manages. Its native providers (bwrap on Linux, seatbelt on macOS) share the host kernel, assume an unprivileged caller, leave the network open and refuse root-only operations; this account runs as root in a Proxmox LXC, so meaningful privilege separation needs a dedicated unprivileged user regardless. Residual risk: a write-capable child runs with the operator account's full privileges and can read credentials, other repositories and host services; worktree isolation prevents collisions and accidental edits, not a malicious or prompt-injected child. Follow-up (separate ticket, not sandcastle): evaluate running children as a dedicated unprivileged user under bwrap, verified by proving it cannot read the operator's home/SSH/cloud credentials, cannot write outside its worktree, and that its commits pass ancestry checks before integration.

Unverified: bwrap/seatbelt behavior as root; whether any sandbox can wrap a Herdr-managed child while preserving agent tracking; Windows parity.

## #193 Evaluate pi-subagentura for attachable child sessions and opt-in workflow modes

Decision: adapt.

Adapt: reject the pi-subagentura package, but close the attach-and-continue gap as a documented operator procedure in this repository. pi-subagentura is itself a Pi extension (v4.5.1) that ships a second child-session runtime, its own artifact/delivery protocol, its own agent()/parallel()/pipeline() workflow tool and opt-in routing modes; installing it is a dependency change (explicitly out of scope) and would compete with this repository's PiWorkflow scheduler, Herdr dispatch and mailbox authority. The capability is not missing from the host: Herdr 0.9.5 exposes `herdr agent attach <name|pane> [--takeover]`, `herdr terminal attach <terminal-id> [--takeover]` and `herdr session attach <name>` for attaching, `herdr agent prompt <name> "<text>" [--wait]` for continuing a live agent, and Pi exposes `pi --session <path|id>` / `--continue` / `--resume` for resuming an exited one from the session path the mailbox already records as `identity.session`. What is missing is the procedure in `supervision.md`, and attach has no programmatic receipt: Herdr 0.9.5's API snapshot exposes no attached-client state, and pi-subagentura's own Herdr backend returns undefined for hasAttachedClient for exactly that reason. Attach therefore stays presentation-only; continuation must be proven by a new turn in the recorded session JSONL plus a higher-seq mailbox report, never by pane liveness.

Follow-up: docs-only ticket adding "Attach and continue a child" to `references/supervision.md`: attach to view, `herdr agent prompt` to continue, `pi --session <path>` for a GONE child in the recorded worktree, never a second writer; keep attach out of the automated loop.

Unverified: attach commands verified only from --help, not executed; whether `herdr agent prompt` accepts an exited agent; pi-subagentura not installed.

## #192 Evaluate pi-herdsman as the benchmark for asynchronous Pi delegation and fleet supervision

Decision: adapt.

Adapt, not adopt. This repository keeps PiWorkflow as its only delegation transport (the `workflow` tool with `agent(...)`/`agent.create(...)`, `pi-ext-roles` roles, and this package's control plane); pi-herdsman's agent tools are outside the supported path, and only its supervision semantics are aligned. A Herdsman-managed Lead (a managed-session Pi root holding a current Manager ProjectAssignment) must not act as either side of the Pi Herdr Orchestration control plane: it must not be registered as master or dispatched worker, must not accept an orchestration brief or write the orchestration mailbox, must not set `ORCH_RUN`/`ORCH_AGENT`/`ORCH_MASTER`, must not start Herdsman Agents or use pi-herdsman delegation tools inside the orchestration run's worktrees, and must not integrate branches, remove worktrees or close panes; its owner and assignment authority stay with its Herdsman Manager, while the orchestration master owns only its own PiWorkflow dispatch tree. The two must not share one mailbox run id: `ORCH_RUN` is merely a directory namespace under `<git-common-dir>/orchestrator/<run>/` whose per-task JSON records, append-only `events.jsonl` and pending ask/reply are addressed only by task id and Herdr agent name, with no Herdsman session or assignment identity stored, so a shared run would merge both fleets into one status dashboard, let one master answer the other's pending question, and throw `task mailbox collision` when task ids coincide. Package adoption is not required; sharing a Herdr runtime is fine, sharing a run id is not.

Follow-up: record the boundary in `docs/` (e.g. `docs/pi-herdsman-boundary.md`); a unified cross-fleet view, if ever wanted, is a separate read-only aggregator ticket.

Unverified: no live joint run; the ticket's 248-star claim unverified; Herdsman behavior under this exact Pi/Herdr build not exercised.

## #189 SkillOpt-Sleep rejects every night because harvested Pi sessions carry no checkable reference

Decision: adapt.

Adapt candidate 4 instead of adding a config key. Primary: a reviewed `--tasks-file` tasks JSON (`format: skillopt_sleep.tasks.v1`) whose tasks carry `reference_kind: "rubric"` (graded semantically) or a rule judge with outcome checks. It is the only existing path that injects checkable TaskRecords without changing SkillOpt-Sleep: `__main__.py` defines `--tasks-file`, loads it via `tasks_file.load_tasks_file`, and it is already the documented review path. Exact commands: `skillopt-sleep harvest --project "$(pwd)" --source pi --output /tmp/pi-189-tasks.json`, then edit the JSON, then `dry-run ... --tasks-file /tmp/pi-189-tasks.json --backend pi`. Fallback: the LLM miner on a real backend (`llm_mine=true`, `backend != mock`), the only in-engine way `--source pi` itself can yield a rubric/rule reference. Mailbox checks, npm test verdicts and GGA results are evidence a human uses while writing the rubric/checks; they cannot be attached automatically because SkillOpt scores only the model's response text and never re-runs the repository. Deterministic repo-state verification of a Pi session would therefore require changing SkillOpt-Sleep (a state-verifying judge or worktree replay), which this ticket forbids. The ticket should not be closed `wontfix` outright: the tasks-file path already produces checkable tasks; only automatic attachment is out of reach.

Follow-up: document the boundary in `docs/development-flow.md` ("Self-improvement with SkillOpt-Sleep": harvest, human review, `--tasks-file`); when authorized, re-run with `--backend pi` (the ticket's command without a backend is mock and provably cannot produce a non-none reference).

Unverified: the acceptance re-run is NOT RUN (writes evidence and may call a provider; read-only session); all conclusions come from source and recorded evidence.

## Cross-cutting findings

- The checkout `worktree/map-ticket` is many commits behind `origin/main` (206 reported for the repo at the time of the worktrunk research). Several tickets describe code that only exists on main; read origin/main before acting.
- The packaged version in this checkout is 1.5.1 while the map records 1.7.4/1.7.5, and the session's registered tools (orch_report usage/budget fields) are newer than the checkout's `extensions/index.mjs` and `mailbox.mjs`. The installed release, not this checkout, is authoritative for runtime behavior.
- Pi 1.7/1.8 compatibility for orchestration extensions remains unverified (#114): the local runtime changed since that ticket was written.
- Nothing in this document was published to GitHub or committed. Publishing requires operator authorization.
