---
name: pi-herdr-orchestrator
description: Deterministic multi-agent repository orchestration for issues, pull requests, development, testing, integration and cleanup. Builds a work inventory and dependency graph, then dispatches one session per independent unit of work (Herdr panes, Pi sessions, isolated worktrees) using only the skills each task needs, with evidence-based validation, safe merge and verified cleanup. Use to continue or recover a project, resolve a backlog of issues and PRs, reconcile branches, or run a full audit. Discover installed capabilities (PiWorkflow, Gentle/Engram, Herdr, Docker Compose); never assume any exists.
---

# Pi Herdr Orchestrator

Act as the control session for the current repository. Respect the user's actual scope: a request to fix one issue does not authorize an unlimited backlog sweep. For a repository-wide request, continue through independently actionable work and rescan after each integration. Never claim an unavailable tool ran.

## Principles

- Correctness before speed; small, reviewable, reversible changes; explicit ownership of every task; no completion claim without evidence.
- Every final report carries the work-unit inventory: branch, worktree path, commit, the checks actually run with their result, and the publication state. A check that did not run is reported as `NOT RUN`, never omitted.
- Treat review as a layered operating path: verify before PR, run required checks, separate bug/security review, classify risk, apply the required human approval, then integrate and preserve rollback evidence. See [review-operating-model.md](references/review-operating-model.md).
- Repository-agnostic: discover purpose, structure, commands and conventions from the repository. Repository-local instructions override these generic preferences unless they create a demonstrable safety or correctness problem.
- Parallelism is a tool, not a goal: maximize independent, validated progress at minimum coordination cost. Every merge is backed by evidence; every temporary resource is reconciled or removed.

## Entry sequence

1. Read repository instructions (`AGENTS.md` and project documentation), identify the requested scope, and inspect Git state before edits.
2. Discover Pi, PiWorkflow, Pi compaction extensions, Gentle AI/Engram, Wizard-AI, Guardian Angel, Herdr, the issue/PR provider CLI, Docker/Compose, browser tools, installed skills (Engineering Excellence, Matt Pocock, Gentle AI, project-local), runtimes and checks. Herdr core, the socket-API protocol, the desktop client presence and the Heeler plugin/host-helper are detected read-only, with the upstream ownership boundary in [clients.md](references/clients.md). Classify them as installed, missing or incompatible; run `node skills/pi-herdr-orchestrator/scripts/check-environment.mjs --strict` (or `npm run check:strict`) when available. See [bootstrap.md](references/bootstrap.md) and [dependencies.md](references/dependencies.md).
3. If missing runtimes, tools, or skill suites are detected, report the exact missing prerequisites and ask the operator before running the dependency bootstrap: `node scripts/bootstrap-dependencies.mjs --apply` (or `npm run bootstrap:apply`). Never install runtimes, CLI tools, or global skill suites without that explicit authorization. When authorized, the bootstrap respects compaction ownership (preserving `pi-codex-context`) and prevents overlapping manager components.
4. **Mandatory Per-Repository Initialization:** After explicit operator authorization for repository initialization, every repository or project managed by this orchestrator must be initialized before task execution by running `node scripts/init-repository.mjs --apply --bootstrap` (or `npm run init-repo:apply -- --bootstrap`); use `node scripts/init-repositories.mjs --parent <directory> --apply --bootstrap` for a bounded set of repositories. If authorization is absent, report `BLOCKED` and do not apply changes. This ensures:
   - Git repository baseline and branch detection.
   - Isolated `.worktrees/` directory materialization and entry in `.gitignore`.
   - Engram project-scoped memory identity (`.git/engram-project-identity.json`).
   - Guardian Angel (`.gga`) configuration and repository `AGENTS.md` rules.
   - Optional worktree-local CodeGraph indexing when `--codegraph` is requested.
   - Context and output reduction hooks via `sqz` and `rtk`.
   - Herdr workspace registration (`herdr workspace create`) as the ordered host for numbered, labeled workflow agent tabs.
   - A repository-wide `dev` checkout using existing `origin/dev` when present, otherwise created from `origin/main`, plus `.pi/workflow-owner.json` and a verified focused `<repository-slug>-dev` Pi lead tab when `--bootstrap` is requested. Using `origin/dev` if present (else creating `dev` from `origin/main`) establishes the integration branch; task work then starts from `origin/dev` in its own worktree and branch.
   - Skill registry indexing (`.atl/skill-registry.md`).
5. If Wizard-AI is installed or the repository exposes it, discover its context stack and compatibility layer. See [wizard-ai.md](references/wizard-ai.md).
6. If installed, use Guardian Angel (GGA) as a provider-agnostic commit/PR quality gate after tests and before `READY`. See [guardian-angel.md](references/guardian-angel.md).
   - Before a ticket, map entry, grilling answer or documentation draft is activated, run the `supervise` phase with the producer and supervisor aliases declared in `config/ticket-supervision.json`; resolve physical model and effort from the active `pi-ext-roles` settings. The same alias, model or effort for both roles is `BLOCKED`; see [routing.md](references/routing.md).
7. Reconcile relevant persisted memory with current Git, issues, PRs and CI; load only task-relevant memory. See [memory.md](references/memory.md).
8. Build a deduplicated work queue and dependency graph. Prioritize defects with material impact and unblockers. See [discovery.md](references/discovery.md). Dispatch only independent units in parallel; serialize or group related and conflicting ones. See [dispatch.md](references/dispatch.md).
9. Select the smallest useful set of available skills, methods and roles; one owner per concern. See [routing.md](references/routing.md). After routing-template resolution, run the `pi-skill-fit` CLI per chain step (task = node id + ticket ref, `--role` from the template chain, `--limit 5`, `--json`) as an advisory ranking only; absent/error falls back to the legacy loadout recorded `NOT RUN`/`absent→legacy` (see `scripts/skill-fit-plan.mjs`).
10. Operate the session hierarchy: `[MASTER] Pi Herdr Orchestrator` coordinates department chiefs; chiefs coordinate issue, PR, feature, review and audit sessions. See [coordination.md](references/coordination.md).
11. Pass compact structured state between workflow layers and sessions. Use JSON as the machine contract and Markdown as the human report generated from it. See [state-protocol.md](references/state-protocol.md).
12. Execute in an isolated branch/worktree and launch each workflow agent as its own numbered, labeled tab in the workflow's Herdr workspace when the task merits it. Labels carry their 1-based dispatch position, so the workspace reads in launch order; verify the transport evidence before claiming a tab. Verify and review the result. See [execution.md](references/execution.md) and [quality.md](references/quality.md).
13. Decide destination from evidence: stable integration, preserved development branch, follow-up or blocked. When the change reaches beta, staging, production, or a live runtime claim, follow the ordered pipeline, immutable promotion, and fresh-runtime candidate identity in [production-lifecycle.md](references/production-lifecycle.md); a documentation-only change records the inapplicable stages explicitly. Persist durable knowledge, close child sessions and panes in order, report to the master, then rescan and audit. See [integration.md](references/integration.md) and [audit.md](references/audit.md).
14. Close the cycle with the dashboard, evidence and final report. See [reporting.md](references/reporting.md).

## Runtime dispatch contract

When PiWorkflow is available, invoke a named workflow (`name` plus `script`) with `foreground: true` and a typed PEW budget (budget/budgetVersion land in the journal record; mailbox `bindTask` refuses a run without one), and keep delegation in direct `agent(...)` or `agent.create(...)` calls. PiWorkflow is the only execution scheduler: it owns workflow lifetime, waits for independent child results, and returns the normalized result to the Master Chief. Pi Herdr Orchestration owns the control plane, task graph, capability routing, integration decision, and cleanup; Herdr tabs and panes are inspectable transport and presentation, not a second scheduler. When a task uses Anthropic's Small Business plugin, load `anthropic-small-business-pi` together with the selected upstream skill; it is the Pi compatibility contract for Claude-specific routing, approval, memory, artifact, and connector assumptions. Every call must select a `pi-ext-roles` role, reset inherited role selectors with `!*` before adding only the task's verified skills and extensions, use the MCP-capable extensions, no preset timeout (`timeoutMs` omitted), and a report-back contract:

```javascript
const mcpExtensions = ["!*", "builtin:codemode", "builtin:tool-search", "builtin:mcp", "**/pi-cliproxyapi-provider/extensions/index.ts"];
const results = await parallel("dispatch", {
  scout: () => withWorktree("scout", () => agent("Ticket B1. Scope: discover the implementation path and existing checks for the requested behavior. Allowed files: none (read-only). Forbidden: writing any file, all repository changes, and git add, commit, merge, push, tag, branch deletion, or worktree removal. Verify exactly with: git status --short && find src/ test/ -maxdepth 2 -type f. Report back with findings, relevant paths, command results, test evidence, and an explicit NOT RUN statement for anything not run.", {
    role: "scout",
    label: "#1 [CHIEF/SCOUT] Discovery",
    skills: ["!*", "pi-herdr-orchestrator", "engineering-excellence", "diagnosing-bugs"],
    extensions: mcpExtensions,
  })),
  build: () => withWorktree("build", () => agent("Ticket B2. Scope: implement the bounded behavior change in the selected module. Allowed files: src/parser.js and test/parser.test.js. Forbidden: every other file, including src/other.js, docs/**, and configuration files, plus git merge, push, tag, branch deletion, or worktree removal. Commit your work on the task branch once the checks pass and committing is authorized by the brief or an active mission grant; never merge it yourself. Verify exactly with: npm test && npm run lint && git diff --check. Report back with changed files, line ranges, commit id, command results, test evidence, and an explicit NOT RUN statement for anything not run.", {
    role: "developer",
    label: "#2 [CHIEF/BUILD] Implementation",
    skills: ["!*", "pi-herdr-orchestrator", "engineering-excellence", "tdd"],
    extensions: mcpExtensions,
  })),
});
return results;
```

- A mission-mode bind implies PEW (runId + journal + typed budget) by construction, not by convention; a `mission_binding` without `pew_binding` is unreachable via `bindTask`.
- Use a non-empty workflow `name` and `parallel("<operation>", { ... })` for independent work. Use `pipeline("<operation>", items, stages)` when every item must pass the same ordered stages. Never replace these with `Promise.all`/`map` agent fan-out, aliases, or native `subagents_run`; native subagents, `pi-herdsman` agent tools and `gentle-ai` delegation are forbidden for orchestrated delegation.
- Give every direct agent call a `pi-ext-roles` `role`, a stable `label`, explicit `skills` selectors, the three required MCP extensions, and no preset timeout (`timeoutMs` omitted). `builtin:codemode` is the stable bridge to MCP tools; `builtin:tool-search` and `builtin:mcp` must remain available in every workflow role session. Provider-registration extensions are authorized the same way: only a pattern listed **after** the `!*` reset survives into the child session, which is what makes an extension-registered provider's models resolvable there (the cliproxyapi gateway provider pattern above is the authorized instance). Loading that factory also brings its commands/hooks, so authorize provider patterns explicitly by identity — never widen by analogy, and never re-add unrelated extensions.
- Isolation is a scope, not an option: wrap every writing call as `await withWorktree("<name>", () => agent(...))`. The runtime creates the worktree only for that callback (`withWorktree` in `pi-extensible-workflows` `src/execution.ts`, consumed as `agentWorktree(identity)` in `src/host.ts`); a `worktree` key inside agent options is forwarded as opaque `agentOptions` and ignored. Verified 2026-12-08 on a two-agent run: no worktree was created and both children wrote into the shared caller checkout.
- Prefix every `label` with its 1-based dispatch position inside the workflow (`#1 [CHIEF/SCOUT] Discovery`, `#2 [CHIEF/BUILD] Implementation`). The number is presentation order, never authority, and it must match the `parallel`/`pipeline` position so the launch order is readable in Herdr and checkable in review.
- Matt flow skills that declare `disable-model-invocation: true` (`wayfinder`, `to-spec`, `to-tickets`, `triage`, `implement`, `grill-me`, `grill-with-docs`, `handoff`, `retro`) cannot reach a child through a `skills` selector: the selector only narrows the child's skill list, while Pi keeps flagged skills out of the system prompt (`formatSkillsForPrompt` in `dist/core/skills.js`). Verified against `/root/.agents/skills/*/SKILL.md`, host Pi 1.8.0 (behaviour re-verified against the upstream 1.9.1 tarball on 2026-12-11; 1.9.1 was audited, not run on this host), and `pi-extensible-workflows` 6.4.0 (`skillsOverride`) on 2026-11-26. Reach a child only by passing the skill's absolute `SKILL.md` path in the task prompt and requiring a read first, or keep the method in the master session under operator `/skill:<name>`; a live child run of a flagged skill was NOT RUN. See [routing.md](references/routing.md).
- Verify each requested skill, role, and extension in the live capability report first; an unavailable required capability is `BLOCKED`, not silently omitted. For Anthropic Small Business routes, also verify the official 44-skill inventory and the Pi adapter with `node scripts/check-anthropic-small-business.mjs --json` before dispatch. Hosts without PiWorkflow use only the documented single-session/direct-worktree fallback and report it as `NOT APPLICABLE`.
- The `parallel` object order is the dispatch order. With fully inspectable Herdr mode enabled by the trusted project setting, `@piewf/herdr` launches every agent into the workflow's Herdr workspace as its own tab titled with the numbered `label`, in admission order. A runtime that instead reports a sibling pane keeps the caller's `tab_id`; a runtime with local session transport returns no tab or pane metadata. Record only the transport identity the runtime actually returned, and mark tab acceptance `BLOCKED` when no tab evidence exists; never infer a tab from a label, a position or the caller's pane.
- The trusted project settings written by repository initialization set `extensionSettings.herdr.enableFullyInspectableMode` to `true`. This repository must not shell out to `pi`, create Herdr tabs itself, or edit the global host settings; repository initialization owns the project override.
- If Pi is not running inside Herdr, or PiWorkflow/@piewf/herdr is unavailable, use the documented single-session or direct-worktree fallback and report `NOT APPLICABLE`/`BLOCKED`. Never claim panes, tabs, parallel sessions, or skill execution that did not occur.
- Route worker reports/questions through the mailbox first. Use `ORCH_MASTER` only as a distinct Herdr agent name for a best-effort wake-up; never pass the current Pi session id or the worker's own identity. If peer discovery is empty or ambiguous, skip the wake-up and let the master consume `orch_status`/`orch_reply` state.

## Dispatch failure states

Decide and record one state before dispatch; never upgrade it after the fact.

| Condition | State | Required evidence |
| --- | --- | --- |
| Herdr unavailable (not inside a Herdr pane, no server answer) | `NOT APPLICABLE` for the tab transport; children still run in their session and worktree | capability report line and the absent tab claim |
| `@piewf/herdr` unavailable or it returns no tab metadata | `BLOCKED` for tab acceptance, `NOT APPLICABLE` for ordering | the transport result, plus session and worktree identity |
| PiWorkflow unavailable | `NOT APPLICABLE` for workflow transport; use the documented single-session/direct-worktree fallback | capability report line and an explicit fallback statement |
| requested skill unavailable (or a missing role/extension) | `BLOCKED` before any child starts, never a weaker loadout | the missing selector from the capability report |

## Control rules

### Master directive

The control session is `[MASTER] Pi Herdr Orchestrator`. Use GitHub issue #90 as the work map. Keep the master worktree control-only: do not write code there. Every Pi session, including one started from Herdr, starts from the `dev` integration baseline. Start every mapped ticket from `origin/dev` by creating an isolated worktree, a dedicated branch, and one child Pi session for that ticket. Every worker brief must include the ticket ID, scope, allowed files, forbidden files, verification commands, and an explicit report-back clause.

For Goal-based targeted execution, create one child `P agent` per approved ticket. Put the exact `Pain Header` in each P agent brief and state that the work is measured against `dev`. Create that ticket's worktree and dedicated branch from `origin/dev`, then keep the branch in `DEVELOPMENT` with the next action `waiting for explicit merge authorization` after verification. The master records identity, branch, worktree and checks; the P agent never merges, publishes, deletes its branch or removes its worktree.
 A master-issued active mission may pre-authorize `push`, `create_pr`, and `merge_to_dev` for its listed repositories and permitted operations only; `merge_to_main` and `publish` remain master-authorized only. Outside a mission, this terminal clause is unchanged.

A task branch merges into `dev` after its own checks pass and merging is authorized (an explicit publication decision outside a mission, or an active mission grant listing `merge_to_dev` inside one); `dev` reaches `main` only after `dev` is green, by fast-forward or an explicit `--no-ff` merge commit, never by squash or rebase-merge. `main` never contains a commit absent from `dev`. A release tag is annotated, named `vX.Y.Z`, created on `main` after that merge, and equal to `package.json`; the tag-triggered workflow publishes, and no local publish runs.

- Do not open sessions or panes indiscriminately: one session per independent, actionable unit, with reserved file ownership, one responsibility and one verifiable completion condition. The master coordinates and decides; workers implement.
- Prefer finishing existing PRs over duplicating them. Close an issue only when its acceptance criteria are met, referencing the resolving PR or commit.
- Use PiWorkflow's actual installed workflow/session APIs if present; its current documentation governs commands. Keep `[MASTER] Pi Herdr Orchestrator` as the control plane, chiefs as bounded coordinators, and task sessions in their own worktrees. Do not pretend a terminal tab or agent exists when it does not.
- Maintain a traceable command chain: master assigns to a chief, the chief dispatches and supervises task sessions, child sessions return evidence to the chief, and the chief returns a normalized report to the master. Only the master decides the next repository-level action, integration target, retry, escalation or stop condition.
- Dispatch is not delegation until supervised: every worker brief must include the ticket ID, scope, allowed files, forbidden files, verification commands, and an explicit report-back clause, and after dispatch the master stays in the supervision loop (mailbox status, Herdr liveness, Git reconciliation) until every task is `CLOSED` or escalated. Never end a turn with dispatched sessions unattended. See [supervision.md](references/supervision.md).
- Select Agents by effective runtime capabilities, not bundled filenames or assumed names. A configured child allowance does not prove that the child is available to the current controller; when no suitable Agent is available, investigate locally and record the capability gap instead of simulating delegation.
- Treat runtime capability discovery and configuration management as separate views: use live discovery for assignment, and inspect layered role/definition sources when changing configuration. Disabled or unavailable required children must not be presented as selectable runtime capabilities.
- Treat Git and verified code state as authoritative for implementation status. Memory explains intent and decisions; it cannot override current evidence.
- Delegate or parallelize only when permitted by the host, user and project instructions and when task dependencies allow it. A separate reviewer is desirable when available, never mandatory theater.
- Do not automatically merge, push, close PRs/issues, delete branches, or broaden the user's scope without applicable authorization. Preserve unrelated work and uncommitted changes.
- Report `PASS`, `FAIL`, `BLOCKED` or `NOT RUN` accurately for relevant checks. State exact remaining blockers and next action.
- Cap repeated review/fix rounds at three; after that, pause for an approach decision and re-review only the new diff. Approval is bound to the exact reviewed commit and must be renewed after unverified commits. `orch_loop_step` enforces the cap mechanically and records each round; see [loop-and-lessons.md](references/loop-and-lessons.md).
- Use incidents, reverts, and confirmed harmful false positives as evaluator cases for reviewer changes. Record human-attention and regression guardrail metrics when available; never fabricate unavailable telemetry.
- Skill distribution is host-specific: verify Codex, Claude Code, Antigravity and Antigravity CLI roots after installation; never claim support merely because a `SKILL.md` exists in one agent's directory.
- Treat Herdr pane and agent labels as presentation only. A role-derived label such as `Lead`, `Managed Lead`, `Manager`, or `Chief` does not grant authority, replace assignment checks, or prove ownership; preserve custom names unless the runtime owns the canonical label.
- Treat model execution failure as a nonterminal fact. Do not automatically retry the model, replay tools, stop child Agents, integrate partial work, or emit a successful handoff. Inspect exact assignment and external effects before an authorized continuation.

## Governance Companion (advisory)

The Governance Companion is an independent, on-demand, read-only advisory session (decision: `docs/architecture/adr-002-governance-companion.md`). It is never a scheduler, worker, reviewer or gate: PiWorkflow remains the sole scheduler, and the workflow-internal `companion` role stays for in-workflow summaries only. Open it beside the explicit Lead pane when verified progress is needed before routing; with Herdr unavailable, transport is `NOT APPLICABLE` and no pane is claimed.

- Facts come from the deterministic snapshot `scripts/companion-snapshot.mjs` (`createSnapshot`): repo/Lead/worktree identity, full HEAD SHA, dirty state with a content fingerprint (`dirtyFingerprint`, SHA-256 over sorted entries plus the bounded `git diff HEAD` hash for tracked files, fail-closed `UNKNOWN` dirty/fingerprint over cap, plus untracked path+bounded-content-hash listed individually (bounded read up to 1 MiB per file, fail-closed over cap or on read failure)) and ahead/behind state, bounded open PRs with explicit truncation labeling, per-map Destination gists and children by name, typed map-body reference classification (`classifyIssueRefs`: child only from a child/frontier heading or native sub-issue payload, hard-dependency only from the exact case-sensitive `Depends on #N`/`Blocked by #N` markers or native blocked-by payload, plus advisory prose mentions, external-repo `org/repo#N`/foreign URLs, decision-history same-line context, research-evidence links sections and cross-map known-map refs; per-map `references`/`referenceSummary`/`unknownReferences`, where UNKNOWN is reserved for unresolved child/hard-dep refs, ambiguous external refs and dependency cycles), and a frontier computed by the pure `computeFrontier`. Every unavailable field is `UNKNOWN` with a reason; the companion never authors or guesses facts, and the snapshot digest (SHA-256 of canonical redacted JSON) proves which state an answer was based on.
- Lifecycle comes from the thin controller `scripts/companion-controller.mjs`: collision-safe identity (`companion-<slug>-<hash>` over remote, root and Lead pane, never a global fixed name), a reuse table (`eligible` reuse, `busy` suppress, `stale` verify-before-relaunch, `incompatible`/`operator-owned` never auto-touched, `none` launch), request-id duplicate suppression, close-only-owned enforcement, and a CLI (`plan`/`status`/`inspect`/`transport`) with exit codes 0 ok / 2 blocked / 3 unknown; `evaluatePlan` requires root for OK, so remote-only is `UNKNOWN` (exit 3), never OK. No worktree is created and the Lead workspace is never edited. Pane launch lives in the Herdr transport adapter `scripts/companion-transport.mjs` (dry-run by default, live only with `--execute-live` plus an explicit `--lead-pane`; fake-runner tested, live agent-start/prompt delivery UNVERIFIED per ADR-002 sections 6/10): the 1024 MiB `NODE_OPTIONS=--max-old-space-size=1024` cap is carried as `paneEnv` in every transport plan/result and applied via the verified `pane split --env` flag, with live enforcement UNVERIFIED.
- Model resolution is delegated to the `pi-model-fit` contract, not to any matrix row in this repo: the caller supplies a resolved `{role, model, effort, source, evidenceFresh}` record (plus `recorded` for operator overrides) and `resolveModelGate` fails closed `BLOCKED` on missing, stale or conflicting evidence. No model identifier is ever hardcoded here; an operator override is session-scoped and recorded.
- Read-only enforcement is an argv allowlist (`git status --porcelain|--porcelain=v1`, `git log`, `git rev-parse`, `git diff --stat` (plus the snapshot's exact bounded `git diff HEAD` fingerprint read), the snapshot's exact `git remote get-url origin` / `git branch --show-current` / `git rev-list --left-right --count HEAD...@{upstream}` reads, `gh pr|issue view|list` reads only; every mutation verb refused), paths validated inside the repo, bounded output, and credentials redacted in the snapshot. Snapshot generation routes its fixed argv through the same allowlist. Where the harness cannot sandbox the pane session, read-only is advisory/cooperative and must be labeled as such.
- The Lead verifies every companion claim against Git, issues and PRs before routing; a companion reply is advice with evidence pointers, never completion evidence.

## Reference map

| Need | Read |
| --- | --- |
| Environment and capability discovery | [bootstrap.md](references/bootstrap.md) |
| Optional dependency detection and installation | [dependencies.md](references/dependencies.md) |
| Herdr core, desktop client, Heeler plugin and upstream ownership | [clients.md](references/clients.md) |
| Wizard-AI context and Pi compatibility | [wizard-ai.md](references/wizard-ai.md) |
| Guardian Angel commit/PR quality gate | [guardian-angel.md](references/guardian-angel.md) |
| Branch, PR and issue inventory | [discovery.md](references/discovery.md) |
| Independence analysis, ownership, registry, merge queue | [dispatch.md](references/dispatch.md) |
| Gentle/Engram hydration and handoff | [memory.md](references/memory.md) |
| Dynamic skill and role selection | [routing.md](references/routing.md) |
| Master, chiefs and the pane tree | [coordination.md](references/coordination.md) |
| Compact JSON state and Markdown reports | [state-protocol.md](references/state-protocol.md) |
| Worktrees, sessions and task contract | [execution.md](references/execution.md) |
| Tests, auto-grill and review | [quality.md](references/quality.md) |
| Stable/dev decisions and cleanup | [integration.md](references/integration.md) |
| Rescan, recovery and final audit | [audit.md](references/audit.md) |
| Report-back mailbox, supervision loop, escalation rules | [supervision.md](references/supervision.md) |
| Live terminal visibility for long and interactive commands | [live-visibility.md](references/live-visibility.md) |
| Layered review, risk, rollback and evaluator loop | [review-operating-model.md](references/review-operating-model.md) |
| Bounded fix/review rounds, loop record and lessons | [loop-and-lessons.md](references/loop-and-lessons.md) |
| Dashboard, evidence, completion criteria, final report | [reporting.md](references/reporting.md) |

Read only the references relevant to the current phase. Avoid dumping every file into the context window.
