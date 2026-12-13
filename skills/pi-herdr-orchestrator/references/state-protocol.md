# Compact state protocol

Use one small, versioned state envelope for communication between the master, chiefs and task sessions. PiWorkflow should pass the envelope as a workflow return value or tool result; Herdr can display the same envelope in a pane or status view. Do not pass full transcripts between sessions.

## Format selection

Choose the representation by boundary rather than using one format everywhere:

| Boundary | Preferred format | Reason |
| --- | --- | --- |
| Agent/tool result and workflow state | JSON envelope validated by the receiving workflow; strict JSON Schema when the host supports it | Deterministic validation, enums, required fields and machine routing |
| MCP tool result | `structuredContent` JSON plus a short text fallback | Native structured result with schema validation and resource references |
| Shared schema components | JSON Schema `$ref`/JSON Pointer and a schema digest when a schema is available | Define repeated fields once; cache and validate the referenced version |
| Repeated homogeneous rows in an LLM prompt | TOON, encoded from canonical JSON | Lower token cost for uniform arrays; convert back to JSON before validation. Encode with `toon -e` and decode with `toon -d` from the `toon` binary already on PATH; decoding reindents the JSON, so validate parsed values rather than bytes. Measured on 60 homogeneous records: 7201 bytes of JSON became 968 bytes of TOON |
| Small flat records or CSV-like evidence | Delimited table/CSV only after a typed header | Lower overhead for regular rows; unsafe for nested values without escaping rules |
| Append-only event or audit stream | JSONL | One independently parseable event per line and easy replay |
| Human-edited configuration | YAML, validated into JSON before use | Readable configuration; never accept implicit YAML typing as the protocol contract |
| Long mixed prompt for a model that benefits from delimiters | XML tags around instructions, context and examples | Boundary markers; XML is not the result schema |
| Human handoff or review | Markdown generated from the envelope | Readable rendering without becoming a second source of truth |
| Trusted service-to-service transport | CBOR, MessagePack or Protocol Buffers | Compact binary transport; decode before exposing data to a model |

Use JSON as the canonical durable representation even when TOON, CSV, YAML or XML is used at a boundary. TOON is a useful optimization for regular tabular data, but its own project describes it as an evolving format and recommends JSON for deeply nested or irregular data. CSV is not a general object format: use it only with a versioned typed header and escaping rules. YAML is convenient for humans but must be parsed and normalized before validation. XML tags improve prompt separation for Claude-style prompts; they do not provide schema-constrained output. Binary encodings such as CBOR, MessagePack or Protocol Buffers belong between trusted programs, not in an LLM prompt. Experimental proposals such as ADOL or ANML can inform future adapters, but they are not treated as production standards until the relevant ecosystem and implementation are stable.

### JSON, XML and Markdown boundary method

Use one representation per boundary:

- **JSON** is the machine contract for workflow state, mailbox records, evidence references, tool results and result envelopes. Validate it before persistence and after any boundary conversion. Evidence content remains behind `ref:sha256:<hash>`; its `.txt` file is storage, not prompt transport.
- **XML** is an optional prompt envelope for a long mixed directive containing instructions, context, examples and acceptance conditions. It is a delimiter format, not the mailbox schema and not a result parser. The current orchestrator has no runtime XML serializer or parser because `notifyAgent` has no structured-directive consumer: it forwards an opaque string through `herdr agent prompt`.
- **Markdown** is the human-facing rendering for handoffs, reviews and reports. Generate it from the canonical JSON record when durable machine data exists; do not parse Markdown as authoritative state.

The smallest safe future XML helper is a boundary adapter with one real caller: convert a validated JSON directive to escaped element text, pass the resulting string through the existing argv transport, and leave the JSON record unchanged. Until that caller exists, keep the XML envelope as a documented contract only; adding an unused parser or serializer would create a second protocol without an integration point.

## Pi and Pi VCC compaction boundary

Pi remains the owner of the live transcript and its session entries. Pi's native compaction or Pi VCC may summarize that transcript; the orchestrator must not create a competing second summary. Detect the active owner and record it in the run metadata:

```json
{"context_manager":"detected-owner","compaction_mode":"override-or-native","handoff":"repo-orchestrator/v1","recall":"provider-specific-or-none"}
```

When Pi VCC is disabled or unavailable, fall back to Pi native compaction. In both cases, emit a separate repository handoff containing goal, constraints, progress, decisions, checks, memory references, open risks and next action. That handoff is durable task state, not a replacement for Pi's transcript compaction.

## Canonical envelope

```json
{
  "v": "repo-orchestrator/v1",
  "kind": "result",
  "id": "r_20260927_001",
  "parent": "chief-build-01",
  "run": "repo-run-42",
  "sender": {"role": "developer", "session": "pi-i42", "tab": "[I#42] Config loading", "worktree": ".worktrees/issue-42-config-loading"},
  "task": {"id": "I#42", "type": "issue", "goal": "Fix config loading"},
  "state": "READY",
  "lifecycle": "ready",
  "branch": "fix/42-config-loading",
  "summary": "Config precedence now follows repository rules.",
  "checks": [{"name": "unit", "status": "PASS", "ref": "test-run-884"}],
  "decisions": ["Keep environment values ahead of defaults."],
  "risks": [],
  "blockers": [],
  "memory": {"task": "I#42", "run": "repo-run-42", "candidate": "<full-commit-id>", "status": "PERSISTED", "ref": "engram:repo-run-42:i42", "receipt": "ref:sha256:<provider-receipt-hash>"},
  "next": "chief-review"
}
```

Required fields are `v`, `kind`, `id`, `parent`, `sender`, `task`, `state`, `summary`, `checks`, `memory` and `next`. Add fields only when they carry decision value. Use stable IDs and references instead of embedding logs, diffs or transcript text. Allowed canonical states include `ASSIGNED`, `WORKING`, `READY`, `DEVELOPMENT`, `BLOCKED`, `FAILED` and `CLOSED`; checks use `PASS`, `FAIL`, `BLOCKED` or `NOT RUN`.

The envelope includes an optional derived `lifecycle` field, computed locally by `deriveLifecycle` in `mailbox.mjs`:
- `ASSIGNED` $\rightarrow$ `pending`
- `WORKING` $\rightarrow$ `running`
- `READY` $\rightarrow$ `ready`
- `DEVELOPMENT` $\rightarrow$ `running`
- `BLOCKED` $\rightarrow$ `blocked`
- `FAILED` $\rightarrow$ `failed`
- `CLOSED` $\rightarrow$ `closed`

The derived field is a local normalization for consumers that want lowercase values, not an upstream wire contract, so no migration is required. Current upstream Herdsman (v0.55.0) publishes an assignment-centric public set (`working`, `blocked`, `settling`, `unknown`, `lost`) in `docs/concepts/lifecycle.md` that does not map onto these values; any value without a local mapping derives `unknown` and fails closed. Legacy consumers continue to consume uppercase `state` safely without a wire migration. Generic workflow evidence remains durable and authoritative over terminal coordination; an `unknown` or lost terminal liveness state fails closed into `DECIDE` to mandate master reconciliation before proceeding.

## Persisted graph supervisor

The mutable graph supervisor is separate from any read-only execution-graph adapter. It persists `repo-orchestrator/graph-supervisor/v1` state at `<git-common-dir>/orchestrator/<run>/graph/graph.json` and transition events at `events.jsonl`. `graph-supervisor.mjs` accepts immutable workflow trajectory and mailbox records, with mailbox records overriding older trajectory records for the same task. Pane titles, pane positions and ambient Herdr state are never graph authority.

The graph schema covers `run`, `phase`, `task`, `agent`, `worktree`, `pr`, `gate`, `wait`, `decision` and `artifact` nodes, and the edge types `contains`, `delegates`, `runs-in`, `checks`, `waits-for`, `reports`, `retries` and `produces`. `planGraph` returns deterministic `ready`, `blocked` and `pending` sets. `stepGraphState` checks `maxTransitions` and `maxRetries` before mutating state, records a bounded transition, supports zero-model-cost wait polling and human `pause`/`resume`, and is safe to re-load after restart.

Native Pi controls are intentionally narrow: `orch_graph_status` returns a bounded snapshot and best-effort Herdr projection, while `orch_graph_step` applies one validated action and persists one bounded transition record. The snapshot truncates `nodes` at `max_nodes` (default 100, maximum 1000) and always reports `node_count` and `nodes_truncated`; the projection lists only agent-bearing task nodes and sets `herdr: null` when Herdr cannot name that agent. Transition records keep `type`, `nodeId`, `status`, `reason` and `satisfied`, with strings capped at 512 characters, and every step increments `revision` and `transition_count`. Normalization clones incoming trajectory, mailbox and graph records, so callers keep their own objects unmodified, and `planGraph`, `stepGraphState` and `projectHerdrState` never mutate their input. Missing Herdr returns `herdr: null`; it never deletes or invalidates graph state. Neither control merges, publishes, or replaces PiWorkflow as the execution authority. The versioned structural contract is [`schemas/repo-orchestrator-graph-v1.json`](../../../schemas/repo-orchestrator-graph-v1.json).

## Message directions

| Message | From → to | Purpose |
| --- | --- | --- |
| `directive` | master → chief/session | task, scope, acceptance criteria, constraints |
| `progress` | session → chief | compact progress and current blocker |
| `result` | session → chief | checks, branch state, memory reference and recommendation |
| `chief_report` | chief → master | normalized results from one department |
| `decision` | master → chief/session | integrate, continue development, retry, escalate or stop |
| `handoff` | any → successor | exact resume point and durable memory reference |

The chief may summarize several child results, but must preserve child IDs and evidence references. The master consumes `chief_report`, reconciles it with current Git and CI, then emits a `decision`. A Markdown report can be rendered from the JSON for people; it is not a second source of truth.

## Transport

The envelope needs a concrete channel or it is only a description. Between Herdr panes the canonical channel is the mailbox written by `scripts/mailbox.mjs report` or native tool `orch_report` (a subset of the envelope with `seq`, atomic directory locks, and timestamps), read by `mailbox.mjs status` / `orch_status`; `herdr agent prompt` carries only directives and wake-up nudges. A direct session-message API is not the mailbox transport: discover a distinct peer first, never address the current sender session, and fall back to the mailbox when no peer is available.

Large outputs (test logs, build traces, multi-file diffs) are saved as SHA-256 hashed files under `<git-common-dir>/orchestrator/<run>/evidence/` via `storeEvidence` (`orch_evidence`) and referenced as full SHA-256 content-addressed records `ref:sha256:<hash>`. The envelope passes the semantic reference only, ensuring prompt contexts remain completely unpolluted; content remains readable on demand via `readEvidence` / `orch_evidence` without copying raw payloads into prompts. When a report supplies `evidence_binding`, the mailbox validates the exact `run`, `task` and `candidate` identity, accepts one `gga` or `gentle` review reference plus one `engram` observation reference, and records unavailable or uncertain evidence as `BLOCKED`/`unverified` rather than `READY`. Mailbox report notifications to the master are dispatched non-blockingly, guaranteeing that notification failures never prevent report persistence. See [supervision.md](supervision.md).

## Token and reliability rules

- Keep `summary`, `decisions`, `risks` and `next` short and factual.
- Put long logs, diffs and test output in files or CI artifacts and reference them by ID/path.
- Never copy a child transcript into the master prompt.
- Validate the envelope before accepting it; malformed or missing evidence is `BLOCKED`, not `READY`.
- Make messages idempotent using `id` and `run`; duplicate delivery must not create a second merge or close a task twice.
- Keep sender and recipient distinct: `ORCH_MASTER` is a Herdr agent name, not a Pi session id. Accept only bounded Herdr agent-name syntax, reject UUID/session-path targets, skip empty/self targets, and treat the mailbox as the authoritative receive path when wake-up delivery fails.
- Treat Git, CI and verified files as authoritative when a message conflicts with current state.
- Use controlled redundancy, not blind duplication: repeat only the identity anchors (`run`, `task.id`, `sender.session`, `branch`, `worktree`, `state`, `next`) in every hop. Keep the full payload in one canonical record and pass references plus a digest (`sha256`) instead of duplicating logs or prose. A short human summary may be emitted beside the JSON, but both representations must be generated from the same record.
- Deduplicate schemas with `$ref` and cache content by digest. Invalidate a cached result when source content, instructions, schema version or relevant tool configuration changes.
- Include a `schema` or protocol version, monotonic `seq` per parent, `created_at`, and `expires_at` when messages can be delayed or replayed. Reject stale or out-of-order decisions unless the master explicitly reconciles them.

## PiWorkflow and Herdr mapping

In PiWorkflow scripts, agents and workflow functions can directly call the registered native tools:
```javascript
// Worker report
await tools.orch_report({ task: "I#42", state: "WORKING", phase: "IMPLEMENT", summary: "Refactored auth module" });

// Offload heavy test/diff outputs to protect context windows
const evidence = await tools.orch_evidence({ content: testTrace }); // returns ref:sha256:...
await tools.orch_report({
  task: "I#42",
  state: "READY",
  candidate: "<full-commit-sha>",
  summary: "All tests pass",
  checks: ["unit=PASS"],
  required_checks: ["unit"],
  evidence: testTrace,
  evidence_binding: {
    task: "I#42",
    run: "repo-run-42",
    candidate: "<full-commit-sha>",
    review: {
      task: "I#42",
      run: "repo-run-42",
      candidate: "<full-commit-sha>",
      provider: "gga",
      status: "PASS",
      ref: "ref:sha256:<review-digest>",
      version: "2.10.1",
      config_digest: "<sha256>",
      output_digest: "<sha256 of exact provider stdout and stderr>",
      file_hashes: { "src/example.mjs": "<sha256>" },
      deleted_files: [{ path: "src/obsolete.mjs", diff_hash: "<sha256>" }],
      scope_digest: "<sha256 of the bounded review scope artifact>",
      findings: [
        { path: "src/example.mjs", start_line: 12, end_line: 14, snippet: "<exact lines 12-14 from the candidate tree>" }
      ]
    },
    memory: { task: "I#42", run: "repo-run-42", candidate: "<full-commit-sha>", provider: "engram", status: "PERSISTED", ref: "engram:repo-run-42:i42", receipt: "ref:sha256:<memory-receipt-digest>" }
  }
});

// Worker asks master a blocking question (maps to PiWorkflow checkpoint)
await tools.orch_ask({ task: "I#42", question: "Should we deprecate the legacy auth token?" });

// Master replies to the exact question returned by orch_ask
await tools.orch_reply({ task: "I#42", question_id: "ask:<message-id>", answer: "Yes, deprecate with a warning" });
```

Feed only compact envelopes or semantic evidence references (`ref:sha256:...`) to the next step. Use `parallel` for independent chiefs or review tasks, `pipeline` for ordered phases, `withWorktree` for isolated implementation, and a persistent agent handle when a chief must continue across turns. Each direct `agent` call must carry the selected `label`, `skills` and `extensions` options inside the `withWorktree(name, callback)` scope that owns its worktree, with the label prefixed by its 1-based dispatch position; this is the executable bridge from routing decisions to child sessions. In Herdr, every workflow agent runs in its own numbered, labeled tab of the workflow workspace, created in `parallel`/`pipeline` admission order. Multiple tabs may observe or coordinate inside a worktree; only one writer may modify a given worktree at a time. Give every implementation a dedicated linked worktree, which is the tab's cwd. The envelope records the semantic label, worktree, and verified tab identity rather than a fabricated order.

Run Guardian Angel after implementation checks and before a result becomes `READY` or `CLOSED`. Record the GGA review status, version, configuration digest and reviewed file hashes in `checks`; a stale cached pass is `BLOCKED` until invalidated and rerun. The review evidence binding must repeat the exact task, run and candidate so a pass cannot be reused for another candidate. A passing review reference points to a JSON attestation containing the same task, run, candidate, provider, status, reviewer version, configuration digest, exact provider output digest, and full reviewed-file hash map. Persisted Engram memory also carries the same task, run and candidate plus a local provider receipt reference whose content repeats the exact task, run, candidate, provider, status and observation reference; the mailbox compares the attestation and invokes the configured GGA and Engram provider verifiers before accepting the terminal state. Tests may inject only an in-process verifier seam; CLI and extension callers use the real providers. Git candidates must be full immutable commit IDs. For those candidates, the mailbox requires `file_hashes` plus `deleted_files` to cover every file changed by the candidate, recomputes every reviewed-file SHA-256 from the candidate tree, recomputes every deletion hash from the candidate's binary parent diff, and recomputes the configuration digest from candidate `AGENTS.md` and the tracked `skills/pi-herdr-orchestrator/reviewer-profile.gga`; machine-local `.gga` bytes are intentionally excluded so evidence validates in clean checkouts while the repository-owned provider profile remains bound to the candidate. Before Guardian Angel runs, the orchestrator emits a bounded, hashed review scope artifact (`scripts/review-contract.mjs`) that groups the candidate's changed files deterministically by a maximum files-per-group and a token budget, records the resolved rule text per file, and derives a `scope_digest`; the review evidence binding records that `scope_digest`, and the mailbox rebuilds the scope from the candidate tree, so a review without a verifiable scope artifact stays `BLOCKED`. Every finding carries `path`, `start_line`, `end_line` and the exact quoted `snippet`, verified byte-for-byte against the candidate tree; a snippet mismatch or an ambiguous line span is rejected, never guessed. Any mismatch remains `BLOCKED`. Both `READY` and `CLOSED` require this candidate-bound evidence, including a task with no code change: a terminal report that omits the candidate or supplies no fresh binding stays `BLOCKED`. `READY` and `CLOSED` are coordination states only; they never authorize push, merge, PR creation, publication or worktree removal, and the mailbox performs no Git write operation. Review coverage is measured against the candidate commit's parents: mailbox `READY` attests the tip commit (commit-level verification), and whole-branch completeness is the separate full-candidate integration-gate contract measured as the pinned `baseCommit..candidate` diff stamped on `pew_binding` at bind time (#353 D1, ADR-003: per-commit receipts plus the full-candidate gate, not squash-only; `fullCandidateCoverage` fails closed when base/candidate changes or any earlier-commit path is uncovered). CLOSED follows the reporter inventory: a verifier successor closes by default, a bound verifier role closes in its own run, and the master act closes only when its session joins the bound `expectedAgentId` with a fresh evidence binding; a bound reporter outside that inventory is refused fail-closed, while unbound legacy CLOSED reports keep the `BLOCKED` downgrade (#360).

For OpenAI Structured Outputs or equivalent strict tool schemas, request the envelope directly as a schema-constrained object. For providers without schema-constrained generation, require one JSON object delimited by a unique marker, parse it, validate it, and retry once with the validation error; never pass unvalidated prose upstream as a successful result. MCP tools should expose an `outputSchema` and return `structuredContent`; the short serialized JSON fallback exists for clients that do not yet consume structured results.

Do not confuse a Herdr pane with a Pi session. Herdr owns and restores terminal layout; Pi owns conversation/session state; PiWorkflow owns task orchestration; Gentle/Engram owns durable project knowledge. The envelope is the narrow contract between these layers.
