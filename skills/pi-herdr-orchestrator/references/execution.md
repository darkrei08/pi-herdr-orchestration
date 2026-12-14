# Isolated execution

Define problem, acceptance criteria, root cause if applicable, affected files, risks, dependencies and checks before coding. Reuse an existing valid task worktree. For substantial independent work keep task → branch → worktree → session traceable, following project conventions. Example: `fix/42-config-loading`, `.worktrees/issue-42-config-loading`, `[I#42] Config loading`.

CodeGraph indexes are worktree-local: a worktree without its own `.codegraph` falls back to another checkout, so cross-worktree results are suspect for symbol truth. Index a working worktree once with `codegraph init -i`; do not index an ephemeral test worktree. The initializer never runs CodeGraph or installs sqz project hooks unless the caller explicitly passes `--codegraph` or `--sqz`.

## Branch, commit and publication

One branch and one worktree per independent task; never edit the default branch directly. Follow repository naming, else `fix/<scope>`, `feat/<scope>`, `refactor/<scope>`, `test/<scope>`, `docs/<scope>`. Once a work unit's checks pass, commit it locally on its task branch; do not push intermediate commits. Publication (push, PR, merge, issue closure) is a separate phase: only when the unit is coherent and verified, and only after an explicit publication decision. Squash or reorder only when it improves reviewability without destroying useful history.

The isolated commit contract is proven without a remote by `scripts/isolated-commit-fixture.mjs`: `npm run test:fixture` builds a temporary local repository, dirties the root, branches a worktree from a fixed baseline, commits the scoped change locally, and asserts the exact branch, clean status, changed files, commit identity, unchanged root bytes, and the absence of any remote. Nothing is pushed, merged or proposed.

## Local factory run

`npm run factory` is the repeatable local procedure from dispatch readiness to final repository verification. It runs capability preflight, host roster status, the deterministic fan-out and timeout resolver, the isolated commit gate, `git diff --check`, lint and the full unit suite, and reports every gate separately as `PASS`, `FAIL`, `BLOCKED` or `NOT RUN`. Live Herdr pane fan-out and live PiWorkflow dispatch stay `NOT RUN`: the runner starts no session and creates no worktree, pane, mailbox record or process. Gate order, cleanup checks and the report template are in [`docs/evidence/local-factory-run.md`](../../../docs/evidence/local-factory-run.md).

## Worker rules

1. Understand the task and its allowed scope; inspect the relevant existing code.
2. Reproduce the bug or record current behavior; define validation before substantial implementation.
3. Implement the smallest coherent solution. No unrelated refactors or cleanup.
4. Preserve public contracts unless explicitly authorized; a refactor needs behavior-preservation tests.
5. Update tests, and documentation when behavior changes.
6. Run the relevant validation, inspect your own diff, and hand off with evidence. Lifecycle: [dispatch.md](dispatch.md).
7. Treat a terminal Pi execution failure as a failed result, not a completed assignment. Preserve the exact session and assignment, inspect possible external effects, and continue only through the existing authorized path. Never replay tools or automatically create a second writer. After a provider or workflow package update, restart Pi before treating a model-preflight failure as a transport fault, because the running process still holds the previous modules and provider registry.
8. Report through the mailbox (`scripts/mailbox.mjs report`) at every phase change, at least every 10 minutes, immediately when blocked, and as the last action with all checks. Silence is a defect. See [supervision.md](supervision.md).

## Bounded research phases

Read-only scouts and researchers stay bounded only when each phase carries a contract the child cannot widen:

| Field | Contract |
| --- | --- |
| Scope | One question per phase, plus explicit allowed paths/globs and the exact resolved tool names the phase may use |
| Budget | A cap on tool calls and a phase deadline shorter than the run deadline; a phase that hits either cap returns what it has |
| Terminal result | A compact report: answer, evidence references, files read, tools used, and what is unverified. Never a transcript |
| Memory | Engram or Gentle calls pass an explicit `project` and cwd, or are omitted in a read-only scout, to avoid `project_transition_conflict` |

Report each phase result through the mailbox as it lands, so a later timeout loses one phase instead of the whole investigation. A scout that browses and synthesizes indefinitely turns a bounded deadline into a missing terminal report for every sibling that waited on it; classify that outcome with the envelope in [supervision.md](supervision.md).

## Master and chiefs

When Pi and PiWorkflow support multiple sessions, keep one master session named `[MASTER] Pi Herdr Orchestrator`. It is the source of repository-level decisions. It may assign bounded coordination areas to chiefs, for example:

- `[CHIEF/SCOUT] Discovery and triage`
- `[CHIEF/BUILD] Implementation and integration`
- `[CHIEF/QUALITY] Tests, grilling and review`
- `[CHIEF/MEMORY] Gentle hydration, handoff and persistence`
- `[CHIEF/AUDIT] Final repository audit`

A chief may dispatch issue, PR or feature sessions, but it must return a concise report to the master. Child sessions do not issue competing repository-wide directives. The master decides priorities, conflict order, `main` versus development placement, retries, escalation and termination. If the host cannot create chiefs, model the same chain with named roles or a structured report; do not claim parallel sessions that do not exist.

## Ordered tabs and session startup

Open a task session only after the master or responsible chief has identified the task, checked dependencies and selected the branch/worktree. Every workflow agent launches into the workflow's Herdr workspace as its own tab, created in `parallel`/`pipeline` admission order and titled with a stable, numbered label such as `#1 [I#42] Config loading`, `#2 [PR#18] Parser fix`, `#3 [F] Schema validation`, `#4 [REV#42] Config review` or `#5 [AUDIT] Final repository Audit`. Set the task worktree as that tab's working directory and keep the master tab visible. Verify the returned transport identity before claiming an ordered tab; a label, its number or a tab position is never authority.

For PiWorkflow dispatch, invoke a non-empty named workflow with `foreground: true` and a typed PEW budget (budget/budgetVersion land in the journal record; mailbox `bindTask` refuses a run without one), and use direct `agent(...)` or `agent.create(...)` calls inside a named `parallel(...)` or `pipeline(...)` operation. Every call carries a `pi-ext-roles` `role`, a `label` numbered by dispatch position, `extensions: ["!*", "builtin:codemode", "builtin:tool-search", "builtin:mcp", "**/pi-cliproxyapi-provider/extensions/index.ts"]` (the provider pattern after the reset is the explicit provider-registration authorization; see SKILL.md), and must omit timeoutMs entirely; omitted or null installs no timer in Vekexasia's runner. `withWorktree` is a top-level-only scope: it must be a direct call in the named workflow script, never an alias or an indirect call, and never inside a subagent script, where the runtime injects a rejecting implementation and fails the run with `INVALID_METADATA` after it has already started. Inside its callback `tools.*` calls are unavailable, so a worktree-scoped step that needs repository tools must run them in an agent step. For a subagent, or when script tools are required, create the worktree first with `herdr worktree create --base origin/dev` and pass it as the tab working directory. `scripts/capability-preflight.mjs` exposes `inspectWorktreeCapability`/`assertWorktreeCapability` so an unsupported dispatch is rejected before any agent launch; the layer and the call form must be stated explicitly, because an unstated fact counts as unsupported, and the preparation hook rejects a `worktree` agent option outright since the runtime ignores it. `assertLiveAgentCapabilities` covers role, model, skill and extension gaps, and `resolveManagedPiRuntime`/`assertManagedPiRuntime` validate the managed Pi runtime (release root, lockfile layout, and `.pnpm` store; name/version/`bin.pi` checked, ambiguous or wrong-version candidates fail closed) before launch — see `docs/compatibility/pi-350-runtime-resolution.md` for the local fix and the upstream PEW owner of the remaining originating-runtime defect. Keep one task, one branch, one worktree and one writer, and never fall back to the master worktree. `builtin:codemode` is the stable bridge to MCP tools. Native `subagents_run` is forbidden for orchestration. The trusted `.pi/pi-extensible-workflows/settings.json` created by repository initialization sets `extensionSettings.herdr.enableFullyInspectableMode` to `true`, so workflow agents launch as ordered numbered tabs instead of staying local. Do not manually create duplicate tabs, and do not infer a tab from a label. Herdr unavailable means the child keeps its session and worktree while the tab transport is `NOT APPLICABLE`. If PiWorkflow is genuinely unavailable, use the direct fallback and report that workflow transport was `NOT APPLICABLE`; do not use that fallback merely because a child timed out.

Do not let two implementers use the same working directory. Do not create a tab for a trivial edit. A child session must send its completion or handoff report to its chief; the chief normalizes it and forwards it to the master.

Give each implementation session its own directory. Sequence dependent tasks. Parallelize only with host permission and little overlap in files, API and schema. Trivial edits still use their own worktree and branch from `origin/dev`; only the extra pane is optional.

A session returns task/status, branch/worktree/session, commits/files, check outcomes, review findings, decisions/risks, memory changes, `READY`/`NOT READY`/`BLOCKED`, and next action. The controller independently judges readiness. Triage unrelated findings before expanding scope.

## Registered-function args

A workflow launch calls a registered function with `args`, and that value must be a structured object for every function whose declared input is an object. The runtime forwards `args` unchanged: a JSON-encoded string stays a string, so `args.task` is `undefined`, the input check fails and the launch is rejected with `RESULT_INVALID` before any agent starts. That is fail-closed but not actionable, so the launcher, not the reader of the error, owns the shape.

Validate the shape at the top of `run` and reject with a message that names the received type and the expected shape:

<!-- args-guard:start -->
```js
// The runtime never parses args, so a JSON-encoded string arrives as a string here.
const ARGS_SHAPE = 'an object, for example { "task": "<task>", "prompt": "<text>" }';

function requireObjectArgs(args, shape = ARGS_SHAPE) {
  if (args !== null && typeof args === "object" && !Array.isArray(args)) return args;
  const received = args === null ? "null" : Array.isArray(args) ? "array" : typeof args;
  const hint = typeof args === "string" ? "; a JSON-encoded string is not parsed for you, parse it before the launch" : "";
  throw new TypeError(`args must be ${shape}, received ${received}${hint}`);
}
```
<!-- args-guard:end -->

Call it before anything else in `run`, so no launch is reachable while the shape is unproven:

```js
functions: {
  myTask: {
    input: { type: "object", required: ["task"], additionalProperties: false, properties: { /* ... */ } },
    run(args, context) {
      const input = requireObjectArgs(args);
      if (typeof input.task !== "string" || input.task.length === 0) {
        throw new TypeError(`args.task must be a non-empty string, received ${typeof input.task}`);
      }
      return launch(input, context);
    },
  },
}
```

Accept a plain string only when the function's declared `input` is a string, and then validate `typeof args === "string"` directly instead of calling the guard; never treat a JSON-encoded object as input. The guard above is the block `scripts/dispatch.test.mjs` executes as published, so the documented contract and the tested one cannot drift.

## Child-session closure and return to master

Do not close a child session as soon as its code appears to work. The chief must first require the child to:

1. finish the relevant tests, verification and review;
2. classify the result as stable, development, experimental or blocked;
3. persist durable development knowledge and the exact handoff through Gentle/Engram when available;
4. commit or preserve uncommitted work with its branch and worktree recorded;
5. return the session report to the chief;
6. let the chief forward the normalized report and recommendation to `[MASTER] Pi Herdr Orchestrator`;
7. receive the master's decision about integration, follow-up, retry or block;
8. close the Pi session and then close its pane only after the memory and report are confirmed.

The master remains open until all child reports are reconciled. Closing a pane must never be the mechanism used to discard uncommitted work or unpersisted context.
