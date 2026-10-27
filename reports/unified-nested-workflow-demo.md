# Unified nested workflow demonstration

## Outcome

This report records a real Herdr/Pi nested execution in the `feat/unified-workflow-demo` worktree, using the existing mailbox lifecycle and the canonical read-only execution graph/view interface. No source files were changed and nothing was published.

## Execution identities

| Role | Pi/Herdr identity | Workspace/pane | Worktree and branch | Parent |
| --- | --- | --- | --- | --- |
| Master | `master_unified_observability`; session `/root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-worktree-green-meadow-f0ab--/2026-10-27T20-49-25-165Z_01a17f1f-fcac-76e9-bcd5-e748d31de137.jsonl` | `w35` / `w35:p1` | `/root/.herdr/worktrees/pi-herdr-orchestration/worktree-green-meadow-f0ab` | mission root |
| Chief | `demo_a`, task `T5`; session `/root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-unified-workflow-demo--/2026-10-27T23-02-59-590Z_01a17f9a-4705-72c1-81b6-4779422bea57.jsonl` | `w3T` / `w3T:p1` | `/root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo`, `feat/unified-workflow-demo` | Master |
| Worker | `t5_worker`, task `T5-WORKER`; session `/root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-unified-workflow-demo-.demo-worktrees-t5-worker--/2026-10-27T23-05-02-347Z_01a17f9c-268b-71f0-8c9f-0460e5a3a603.jsonl` | `w3V` / `w3V:p1` | `/root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo/.demo-worktrees/t5-worker`, `demo/t5-worker` | Chief `T5` |

The Worker worktree was created by Herdr from `c154fd2`, used only for identity checks, and removed after evidence capture. Its path and branch above are retained as historical evidence.

## Exact lifecycle commands and evidence

Herdr capability was verified with:

```sh
test "${HERDR_ENV:-}" = 1
herdr status --json
herdr workspace list
herdr pane current --current
herdr agent list
```

The child worktree and Worker were created with:

```sh
herdr worktree create --workspace w2G --branch demo/t5-worker --base c154fd2 \
  --path /root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo/.demo-worktrees/t5-worker \
  --label 't5-worker' --no-focus --trust-repository
herdr agent start t5_worker --kind pi --pane w3V:p1 --timeout 300000
```

The Worker ran these exact checks in its own worktree:

```sh
pwd
git rev-parse --show-toplevel
git branch --show-current
git status --short --branch
test "${HERDR_ENV:-}" = 1 && herdr agent get t5_worker
```

Observed output:

```text
/root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo/.demo-worktrees/t5-worker
/root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo/.demo-worktrees/t5-worker
demo/t5-worker
## demo/t5-worker
```

The Worker used the mailbox API as instructed:

```text
orch_report task="T5-WORKER" state="WORKING" ... -> T5-WORKER WORKING (seq=1)
orch_report task="T5-WORKER" state="READY" ... -> T5-WORKER READY (seq=2)
```

The Chief then recorded completion:

```text
orch_report task="T5" run="nested-demo-t5" state="READY" phase="VERIFY" ...
-> T5 READY (seq=2)
```

The exact bounded status snapshot was:

```text
Task       | State | Seq | Flag | Summary
T5-WORKER  | READY | 2   | GONE | parent_task=T5, role=Worker, completion evidence: pwd/rev-pa
T5         | READY | 2   | GONE | Real nested path complete: Master master_unified_observabili...
```

`GONE` means the Pi pane had completed and exited its active turn; it is not a failed mailbox state. Herdr independently reported the Worker as `done`, with `cwd` equal to the isolated worktree and identity `t5_worker` in `w3V:p1`.

Cleanup was performed only for the child worktree created by this demonstration:

```sh
herdr worktree remove --workspace w3V --force --trust-repository
```

## Canonical graph and views

The native extension registration was exercised through the canonical `orch_execution_graph` tool, not through a parallel renderer. The command shape was:

```sh
node --input-type=module <<'NODE'
import registerExtension from './extensions/index.mjs';
const tools = new Map();
registerExtension({ registerTool: tool => tools.set(tool.name, tool), registerCommand: () => {} });
const tool = tools.get('orch_execution_graph');
const result = await tool.execute('T5', {
  master, chiefs, trajectory, mailbox,
  format, summary, maxNodes: 8, maxEvents: 8, maxChars: 8000
});
console.log(result.content[0].text);
NODE
```

The supplied `master`, `chiefs`, `trajectory`, and `mailbox` values were built from the exact Herdr identities and mailbox outputs above. The Worker mailbox entry carried `run: "nested-demo-t5"`, `parent_task: "chief:T5"`, `evidence_ref: "mailbox:nested-demo-t5:T5-WORKER:seq2"`, artifact `herdr:w3V:p1`, and PASS checks for identity, worktree, and completion.

The JSON context result was read-only and bounded:

```text
schema: repo-orchestrator/execution-context/v1
counts: nodes=4, edges=4, events=1
states: READY=2, working=1, completed=1
edges:
  chief:T5 -> master:master_unified_observability (parent)
  worker:nested-demo-t5:worker-t5_worker -> chief:T5 (parent)
  worker:nested-demo-t5:worker-t5_worker -> workflow:nested-demo-t5 (parent)
  worker:nested-demo-t5:worker-t5_worker -> workflow:nested-demo-t5 (reports)
provenance: mailbox, supervision, trajectory
readOnly: true
```

The same input produced these bounded views:

| Format | Size | Proof |
| --- | ---: | --- |
| JSON context | 2,372 chars in the final bounded run | `repo-orchestrator/execution-context/v1`, `readOnly: true` |
| Markdown | 1,592 chars | Starts with `# Execution report`; includes read-only state, hierarchy, sources, and evidence references |
| HTML | 3,872 chars | Contains `<details>`, responsive `@media`, and no `orch_report`, `<button>`, or `<form>` controls |

The graph/view layer remained read-only: it projected the supplied trajectory and mailbox snapshot and did not mutate the mailbox or execution state.

## Regression checks

All commands ran from `/root/.herdr/worktrees/pi-herdr-orchestration/unified-workflow-demo` at `c154fd2896ce27baeb62f84eec2e0da9f8fc97a0`:

```sh
npm test
npm run check
npm run check:strict
node --test skills/pi-herdr-orchestrator/scripts/*.test.mjs
git diff --check
```

Results:

- `npm test`: PASS, 13/13.
- `npm run check`: PASS, required failures 0.
- `npm run check:strict`: PASS, required failures 0.
- `node --test skills/pi-herdr-orchestrator/scripts/*.test.mjs`: PASS, 26/26.
- `git diff --check`: PASS, no output.

The repository check reports one optional installation missing: `@adamjen/pi-vcc`. It is not a required failure and did not affect the requested checks.

## Final gates

- Native readability review: PASS. Lineage `review-2033598429eaad9c` approved and was acknowledged; authority was burned for target `sha256:e3148bb0b397c66732e05add311709782af3b71b81f3598d9b08916067608c5a`.
- Independent read-only verifier: PASS. Workflow `4f9193af-0b4d-4e1c-ada4-1f74443cd824` used `cliproxyapi/gemini-3.8-flash-high:high` and verified the report against Herdr session records, mailbox files, graph/view source, and regression results.

## Limitations and unverified items

- The parent mailbox snapshot reports `agent: null` and `herdr: -`; Herdr identity was therefore verified independently with `herdr agent get`, while the mailbox supplied lifecycle and completion evidence.
- The graph is a read-only projection of captured runtime snapshots; it does not make the presentation graph authoritative.
- The child worktree was removed after capture, so it is not available for later inspection, but its exact path, branch, session, Herdr pane, and command output are recorded above.
- No push, merge, PR, release, or publication was performed.
