# Repository Guidelines

- Keep changes narrowly scoped to the requested repository behavior.
- Preserve unrelated user changes, untracked files, hooks, and local configuration.
- Prefer Node.js standard-library APIs and existing dependencies; avoid unnecessary additions.
- Keep code, comments, tests, and repository documentation in English. Exception: `odd/tasks/*.md` quote the operator's original request and specs verbatim, including non-English text; those quotations are evidence and are never translated.
- Run the documented checks relevant to each change and report blocked checks honestly.
- Do not commit, push, merge, or publish without explicit authorization.

## Execution chain

This file is the entry contract for agents entering the repository. The machine-readable phase contract is [`scripts/flow-phases.json`](scripts/flow-phases.json); the explanatory guide is [`docs/development-flow.md`](docs/development-flow.md). Read those references when the phase requires their detail rather than copying them into every prompt.

### Entry

1. The session owner is `[MASTER] Pi Herdr Orchestrator`, the control plane. A worker does not invent a repository-wide plan or dispatch sibling workers.
2. Read this `AGENTS.md`, the relevant repository documentation, and Git state (`git status`, branch, and diff) before edits.
3. Run the capability check: `npm run check:strict`. Treat the report as authoritative for available skills, roles, extensions, runtimes, and fallbacks. A required missing capability is `BLOCKED`, not silently omitted.
4. Choose exactly one route in [Development flow](docs/development-flow.md), then run Chart, Spec, Implement, Verify, Review, Deliver, and Close in order.

### Layer 1: `pi-herdr-orchestrator`

This is the control plane. It builds the bounded work queue and dependency graph, reserves ownership, selects the smallest available skill set and role, dispatches only independent units in parallel, supervises every child, and decides integration, retry, escalation, or stop. Its contracts are [routing](skills/pi-herdr-orchestrator/references/routing.md), [dispatch](skills/pi-herdr-orchestrator/references/dispatch.md), [coordination](skills/pi-herdr-orchestrator/references/coordination.md), and [execution](skills/pi-herdr-orchestrator/references/execution.md).

The master assignment must name the task, allowed and forbidden scope, dependency, branch/worktree, checks, completion condition, and report-back contract. The worker lifecycle is `DISCOVER -> UNDERSTAND -> PLAN -> IMPLEMENT -> VERIFY -> SELF-REVIEW -> HANDOFF -> READY`; the master lifecycle is `INVENTORY -> DEPENDENCY GRAPH -> DISPATCH -> SUPERVISION -> INTEGRATION -> REVIEW -> MERGE -> CLEANUP`.

### Layer 2: `pi-ext-roles`

The direct `agent()` call selects one named role with `role`. The role explains why the worker is being used and injects its role prompt and resource selectors; the caller still selects the task skills and required extensions. The installed fallback definitions are `developer`, `oracle`, `researcher`, `reviewer`, and `scout` under `@piewf/pi-ext-roles/starter/roles`; those files define prompts and, for read-only roles, tools, but no model or effort value. Therefore model and effort come from the live capability configuration, not from assuming a role filename: the routing matrix assigns, for example, `developer` to the development model at `medium`, `reviewer` and `oracle` to the reviewer model at `high`, `scout` to the scout model at `medium`, and `researcher` to the research model at `xhigh`. Verify the actual capability report before using any role or model.

### Layer 3: `pi-extensible-workflows`

Run a non-empty named workflow and keep delegation in direct `agent()` or `agent.create()` calls. Every workflow-owned call carries exactly this contract: `role`, stable `label`, explicit `skills`, MCP `extensions`, bounded `timeoutMs`, and a named isolated `worktree` for writes. Use `parallel("operation", { ... })` only for independent units; use `pipeline("operation", items, stages)` when every item must pass the same ordered stages. Workflow launches are backgrounded by default; set `foreground: true` when the caller must wait for the final value. Do not replace this layer with native `subagents_run`, `Promise.all` fan-out, or hand-built Herdr pane creation. The required MCP bridge is `builtin:codemode`, `builtin:tool-search`, and `builtin:mcp`.

### Layer 4: worker session

The worker starts in its assigned branch/worktree, reads `AGENTS.md`, checks Git state, reads only the selected skills and references, executes the bounded task, runs the claimed checks, self-reviews the diff, and reports evidence back through the mailbox/chief to the master. A report names the task, session/pane, branch, worktree, files or commit, checks and exit results, risks, memory state, readiness (`READY`, `NOT READY`, or `BLOCKED`), and next action. Pane liveness is not completion evidence.

## Starting a skill

A skill starts by being selected in the worker call, then read from its `SKILL.md`:

```js
agent("Do the bounded task and report evidence.", {
  role: "developer",
  label: "[CHIEF/BUILD] Bounded task",
  skills: ["pi-herdr-orchestrator", "engineering-excellence", "tdd"],
  extensions: ["builtin:codemode", "builtin:tool-search", "builtin:mcp"],
  timeoutMs: 600_000,
  worktree: "bounded-task",
});
```

Resolve skill names against the capability report and the installed roots declared by [`scripts/flow-phases.json`](scripts/flow-phases.json): `~/.agents/skills`, `~/.pi/agent/skills`, and `~/.pi/agent/npm/node_modules/gentle-pi/skills`. Read `<root>/<skill>/SKILL.md`, then follow only the references that the current task triggers. This is progressive disclosure: the selector starts the skill, `SKILL.md` supplies its rules, and a referenced document supplies the narrow concern. Route-mandatory skills come from `mandatoryByRoute` in `flow-phases.json`; optional skills fire only when their phase condition or task boundary holds. Loading every installed skill is incorrect. Claiming that an unavailable selector ran is incorrect; record `BLOCKED` instead.

### Engineering Excellence sub-skills

When `engineering-excellence` is selected, its `Always` block applies: follow SDD then TDD, clarify incomplete requirements and wait for approval, build the smallest correct solution then refactor, apply quality gates, and load only relevant references. Its reference index is in [`~/.agents/skills/engineering-excellence/SKILL.md`](file:///root/.agents/skills/engineering-excellence/SKILL.md) under `references/`: principles and architecture, workflow and quality, frontend/web, and delivery/operations. Select a reference by the concern in scope, such as `references/sdd.md`, `references/tdd.md`, `references/testing.md`, `references/quality-gates.md`, `references/code-review.md`, `references/security.md`, or `references/documentation.md`; do not load the whole index or every reference.

## One development route only

Choose exactly one spec-to-code owner before Spec:

- **Matt ticket pipeline**: use when work starts as an issue, needs a specification, or needs ticket decomposition. Its route is `triage -> to-spec -> to-tickets -> implement`; state that Engineering-excellence SDD and Gentle SDD do not apply because Matt owns the issue/spec/ticket handoff.
- **Engineering-excellence SDD**: use when this repository adopts Engineering Excellence as its software design and delivery cycle; `engineering-excellence` owns SDD, then shared `tdd`, `code-review`, and `work-unit-commits` apply. State that Matt does not apply because there is no Matt ticket pipeline requirement, and Gentle does not own this cycle.
- **Gentle SDD**: use when Gentle review and delivery authority owns the SDD cycle; `gentle-ai` owns the route, then shared `tdd`, `code-review`, and `work-unit-commits` apply. State that Matt and Engineering Excellence do not own this cycle.

These are alternatives, not a checklist. Running more than one creates competing spec owners, duplicate handoffs, and conflicting review authority; it makes the session's ownership and acceptance evidence ambiguous. Shared skills do not change that rule.

## Phase triggers and completion evidence

The full candidate lists and route map live in [`scripts/flow-phases.json`](scripts/flow-phases.json). In the table, `mandatory` means the selector must fire for that route; `conditional` means select it only when the stated trigger holds.

| Phase | Mandatory skills | Conditional skills | Evidence the phase finished |
| --- | --- | --- | --- |
| Chart | Matt: `triage`; EE: `engineering-excellence`; Gentle: `gentle-ai` | `ask-matt`, `chief-of-staff`, `find-skills`, `grill-me`, `grill-with-docs`, `grilling`, `loop-me`, `multi-repo-product-workflow`, `pi-herdr-orchestrator`, `to-questionnaire`, `wayfinder` when their trigger fits | One bounded decision ticket or implementation brief, exactly one selected route, and a capability report-backed skill set |
| Spec | Matt: `to-spec`, `to-tickets`; EE: `engineering-excellence`; Gentle: `gentle-ai` | `cognitive-doc-design`, `codebase-design`, `domain-modeling`, `issue-creation`, `issue-ops`, `orient`, `project-memory`, `research`, `reusable-data-search`, `setup-matt-pocock-skills`, `writing-for-agents` when the spec needs them | Observable behavior, seams, constraints, acceptance criteria, and blocking edges are named before code |
| Implement | Matt: `implement`, `tdd`; EE: `engineering-excellence`, `tdd`; Gentle: `gentle-ai`, `tdd` | `go-testing`, `implement-spec`, `prototype`, `setup-pre-commit`, `teach`, `tigerstyle`; UI skills only when the change touches a UI | Minimal implementation plus tests/fixtures. RED is an observed failing test for each new rule; GREEN is that test passing after the fix, plus a regression test for existing behavior sharing the changed code. For passive, non-testable documentation, keep the route selector but record that no meaningful RED exists and use structural/functional checks instead |
| Verify | None by route | `browseros-neo`, `container-test-matrix`, `crowdsec`, `crowdsec-service-api`, `firecrawl-agent`, `git-guardrails-claude-code`, `herdr`, `lightpanda`, `pi-model-fit`, `security-audit`, `skill-creator`, `skillopt-sleep`, `wizard` when the claimed target requires them | Exact commands and outputs are recorded; every platform, runtime, browser, container, or security claim is exercised at that boundary |
| Review | `code-review` for all routes | `comment-writer`, `diagnosing-bugs`, `improve-codebase-architecture`, `judgment-day`, `learning-opportunities`, `rdd-defect-workflow`, `skill-improver`, `skill-registry` when risk or delivery needs them | Findings cite file and line, pre-existing issues are separated, and the candidate has an explicit approved, fixed, or blocked disposition |
| Deliver | `work-unit-commits` for all routes | `branch-pr`, `chained-pr`, `claude-handoff`, `handoff`, `pr` according to the delivery target | One coherent reviewable work unit, with tests and docs beside the behavior, plus the exact handoff or commit evidence |
| Close | `retro` for all routes | `project-memory` for durable decisions/fixes/conventions/discoveries; `show-me`, `wait-what`, `writing-for-agents` when communication requires them | Final report states completed work, checks, review disposition, skipped/unverified items, durable memory, and next action |

TDD is therefore mandatory in the Implement selector for every route, but RED/GREEN evidence is meaningful only where an observable rule has a runnable test. Never invent RED or GREEN. The repository's passive documentation change may use the documented non-testable exception and must prove itself with `npm run check` plus diff/structure inspection.

## Worked dispatch

This is one bounded task, one role, one named workflow operation, and one report value. Run it in the workflow host; the caller waits because this example is foregrounded by the surrounding workflow invocation.

```js
const reports = await parallel("config-fix", {
  build: () => agent("Fix the bounded config-loading issue, run the focused check, and report evidence.", {
    role: "developer",
    label: "[CHIEF/BUILD] Config loading",
    skills: ["pi-herdr-orchestrator", "engineering-excellence", "tdd"],
    extensions: ["builtin:codemode", "builtin:tool-search", "builtin:mcp"],
    timeoutMs: 600_000,
    worktree: "config-loading",
  }),
});
return reports;
```

<!-- BEGIN sqz-agents-guidance (auto-installed by sqz init; remove this block to disable) -->

## sqz — Token-Optimized CLI Output

When running shell commands whose output may be long (directory listings,
git log/diff, test runners, build logs, `docker ps`, `kubectl get`, etc.),
pipe the output through `sqz compress` to reduce token consumption.

`sqz` is a stdin-to-stdout compressor, not a command wrapper. The correct
usage is to pipe the command's output into `sqz compress`:

```bash
# Instead of:     Use:
git status        git status 2>&1 | /usr/local/bin/sqz compress
cargo test        cargo test 2>&1 | /usr/local/bin/sqz compress
git log -10       git log -10 2>&1 | /usr/local/bin/sqz compress
docker ps         docker ps 2>&1 | /usr/local/bin/sqz compress
ls -la            ls -la 2>&1 | /usr/local/bin/sqz compress
```

The `2>&1` captures stderr too, which is useful for commands like `cargo
test` where diagnostics go to stderr. `sqz compress` filters and compresses
the combined output while preserving filenames, paths, and identifiers.
It typically saves 60-90% tokens on verbose commands.

Do NOT pipe output for:
- Interactive commands (`vim`, `ssh`, `python`, REPLs)
- Compound commands with shell operators (`cmd && other`, `cmd > file.txt`,
  `cmd; other`) — run those directly
- Short commands whose output is already a few lines

If `sqz` is not on PATH, run commands normally.

The `sqz-mcp` MCP server is also available — Codex reads it from
`~/.codex/config.toml` under `[mcp_servers.sqz]`. It exposes
`compress` (the default pipeline), `passthrough` (return text
unchanged — the escape hatch below), `expand` (resolve a
`§ref:HASH§` token back to the original bytes), `sqz_recall`
(full-text search over everything sqz has compressed — recover
context lost to compaction), and `sqz_read_file` / `sqz_grep` /
`sqz_list_dir` (file access with a dedup cache: a repeat read of an
unchanged file costs ~13 tokens, and a ranged re-read via `offset` /
`limit` of a file you already have in full returns a
`§ref:HASH:L40-80§` line-range reference). Prefer those three over
`cat`, `grep` and `ls` for anything you might read more than once.

## Escape hatch — when sqz output confuses you

If you see a `§ref:HASH§` token and can't parse it, or compressed
output is leading you to make lots of small retries instead of one
big request, use one of these:

- **`/usr/local/bin/sqz expand <prefix>`** — resolve a dedup ref back to the
  original bytes. Accepts bare hex (`sqz expand a1b2c3d4`) or the full
  token pasted verbatim (`sqz expand §ref:a1b2c3d4§`).
- **`SQZ_NO_DEDUP=1`** — set this env var for one command to disable
  dedup: `SQZ_NO_DEDUP=1 git status 2>&1 | sqz compress`. You'll get
  the full compressed output with no `§ref:…§` tokens.
- **`--no-cache`** — same opt-out as a CLI flag:
  `git status 2>&1 | sqz compress --no-cache`.
- **`SQZ_NO_ABBREV=1`** (or **`--no-abbrev`**) — disable n-gram phrase
  abbreviation, which rewrites repeated phrases to `«A1»` symbols and
  keeps only the first occurrence. Use it when output is full of
  SHAs/paths/URLs you'll copy-paste verbatim:
  `SQZ_NO_ABBREV=1 git log 2>&1 | sqz compress`.

If you're using the MCP server, the `passthrough` tool returns raw
text and the `expand` tool resolves refs — call them when you need
data sqz hasn't touched.

<!-- END sqz-agents-guidance -->

<!-- BEGIN sqz-zed-guidance (auto-installed by sqz init; remove this block to disable) -->

## sqz — Token-Optimized Output (Zed Agent)

When running terminal commands whose output may be long (git log/diff,
test runners, build logs, `ls -la`, `docker ps`), pipe the output
through `sqz compress` to cut token consumption:

```bash
git status 2>&1 | /usr/local/bin/sqz compress
cargo test 2>&1 | /usr/local/bin/sqz compress
```

Do NOT pipe interactive commands (REPLs, `ssh`), compound commands with
shell operators (`&&`, `>`, `;`), or output that is already short.

The `sqz` MCP server is registered in Zed's `settings.json` under
`context_servers`. Prefer its tools when they fit:

- `sqz_read_file` / `sqz_grep` / `sqz_list_dir` — file access with
  caching; repeat reads of unchanged content cost ~13 tokens.
- `compress` — compress a blob of text you already have.
- `passthrough` — return text unchanged (escape hatch).
- `expand` — resolve a `§ref:HASH§` token back to the original bytes.
  `§ref:HASH:L40-80§` means lines 40-80 of content you already have in
  full; `expand` on it returns just those lines.
- `sqz_recall` — full-text search over everything sqz has compressed
  (recover context lost to compaction).

If you see a `§ref:HASH§` token you can't parse, run
`/usr/local/bin/sqz expand <prefix>` or set `SQZ_NO_DEDUP=1` on the command.
If a `«A1»` symbol replaced a value you need verbatim, re-run with
`SQZ_NO_ABBREV=1` (or `--no-abbrev`).

<!-- END sqz-zed-guidance -->
