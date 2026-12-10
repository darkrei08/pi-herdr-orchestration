# Execution-contract schema: property traceability

Companion to `execution-contract.schema.json` (JSON Schema draft 2020-12) and
ADR-001 section 6. One row per schema property: schema property -> ADR-001
section -> existing field (or FUTURE/UPSTREAM) -> trust class. No orphan
properties in either direction: every schema property appears below, and every
property named below exists in the schema. The schema validates *shape only*;
trust classes are enforced by the ORCH-05 joins named in ADR-001 sections 2, 6
and 9, never by schema validation alone.

## executionRecord

| Schema property | ADR-001 | Existing field / class | Trust |
|---|---|---|---|
| `schemaVersion` | section 6 | FUTURE header version; mailbox records version as `v` (`mailbox.mjs:1045`) | claim-till-joined (const value) |
| `task.id` | sections 2, 6 | mailbox `task` (`mailbox.mjs:1050`) | stamped by master at dispatch; collision-guarded |
| `task.source` | sections 2, 5 (inv. 16), 6 | `github` / `local` discriminator over the `task` convention (`I#42`, state-protocol.md:44-54) | claim-till-joined (E1) |
| `task.ref` | sections 2, 5 (inv. 16), 6 | GitHub ref convention `I#42` (state-protocol.md:44-54); `null` for local tasks | claim-till-joined (E1) |
| `run.mailboxRunId` | sections 2, 6 | mailbox `run` = `ORCH_RUN` namespace (`mailbox.mjs:734`) | stamped by supervisor/mailbox |
| `run.runId` | sections 2, 6 | PEW `WorkflowEventBase.runId` / `RunRecord.id` (`types.d.ts:118,436`) | claim-till-joined to PEW journal (E2) |
| `run.parentRunId` | sections 5 (inv. 2), 6 | PEW `RunRecord.parentRunId` (`types.d.ts:442`) | claim-till-joined to PEW journal (E2) |
| `run.sourceRunId` | sections 5 (inv. 2), 6 | PEW `WorkflowRetryProvenance.sourceRunId` (`types.d.ts:403-410`) | claim-till-joined to PEW journal (E2) |
| `run.workflowName` | sections 2, 6, 9 | PEW `WorkflowEventBase.workflowName` (`types.d.ts:121`) | claim-till-joined to PEW journal (E2) |
| `run.retryLineageRootRunId` | sections 5 (inv. 2), 6 | PEW `WorkflowRetryProvenance.lineageRootRunId` (`types.d.ts:403`) | claim-till-joined to PEW journal (E2) |
| `agent.agentId` | sections 2, 6 | PEW `AgentRecord.id` (`types.d.ts:358`) | claim-till-joined to PEW `AgentRecord` (E3) |
| `agent.sessionId` | sections 2, 3, 6 | PEW `WorkflowAgentSessionReference.sessionId` (`types.d.ts:568`) | claim-till-joined to PEW record + session registry (E3); mailbox `identity` is an advisory claim only |
| `agent.parentId` | section 5 (inv. 5), 6 | PEW `AgentRecord.parentId` (`types.d.ts:363`) | claim-till-joined to PEW `AgentRecord` (E3) |
| `agent.role` | sections 2, 3, 5 (inv. 3), 6, 8 | `ResolvedRole.name` (`roles.d.ts:46`) exists at resolution; persistence route UNVERIFIED (local settings stamp on persisted `PreparedAgentConfiguration` vs upstream `AgentRecord` field; ADR section 8, F17) + FUTURE mailbox echo | claim until the F17 probe/ORCH-05 stamp (E3) |
| `agent.modelAlias` | section 6 | PEW `AgentRecord.requestedModel` (`types.d.ts:371`) | claim-till-joined to PEW `AgentRecord` (E5) |
| `agent.model.provider` | sections 2, 6 | PEW `ModelSpec.provider` (`types.d.ts:170-174,372`) | claim-till-joined to PEW `AgentRecord` (E5) |
| `agent.model.model` | sections 2, 6 | PEW `ModelSpec.model` (`types.d.ts:170-174,372`) | claim-till-joined to PEW `AgentRecord` (E5) |
| `agent.model.thinking` | sections 2, 6 | PEW `ModelSpec.thinking` (`types.d.ts:170-174,372`) | claim-till-joined to PEW `AgentRecord` (E5) |
| `worktree.branch` | sections 2, 6 | PEW `WorkflowWorktreeReference.branch`; mailbox `branch` (`mailbox.mjs:1055`) | claim-till-joined to `git worktree list` + PEW ownership (E4) |
| `worktree.path` | sections 2, 6 | PEW `WorkflowWorktreeReference.path` (`types.d.ts:352`); FUTURE mailbox echo | claim-till-joined to `git worktree list` + PEW ownership (E4) |
| `worktree.owner` | section 6 | PEW `worktreeOwner` / `ownership.json` (`types.d.ts:367`) | claim-till-joined to PEW ownership record (E4) |
| `candidate` | sections 2, 3, 4, 6 | mailbox `candidate` (`mailbox.mjs:1076`), immutable Git commit; required only for `READY`/`CLOSED` (schema `allOf` if-then, F9) | claim until recomputed from Git objects (E4/E7) |
| `state` | sections 2, 4, 6 | mailbox `state` (`mailbox.mjs:20`); derived `lifecycle` and PEW-internal `phase` are deliberately NOT schema properties (ADR section 6 note) | stamped by mailbox supervisor transition |
| `checks[].name` | sections 2, 6 | mailbox `checks` (`mailbox.mjs:81,1058`) | worker claim; hash-stored evidence, execution truth from CI/master rerun (E7, F8) |
| `checks[].status` | sections 2, 6 | mailbox `checks` statuses `PASS/FAIL/BLOCKED/NOT RUN` (`mailbox.mjs:81,1058`) | worker claim until hash + candidate binding verified (E7, F8) |
| `requiredChecks` | sections 2, 6, 9 | mailbox `required_checks` (`mailbox.mjs:1059`); owner is the master preset at dispatch, caller-supplied names only union in, never remove (`mailbox.mjs:924-927`) | stamped by master preset; union-with-caller (E1/E7) |
| `evidenceRef` | section 6 | mailbox `evidence_ref` = `ref:sha256:<hash>` (`mailbox.mjs:1060`) | claim until hash recomputed by verifier (E7) |
| `review.task` | sections 2, 3, 6 | mailbox `evidence_binding.review.task` (`mailbox.mjs:142`) | claim until provider receipt matches (E7/E8) |
| `review.run` | sections 2, 3, 6 | mailbox `evidence_binding.review.run` (`mailbox.mjs:142`) | claim until provider receipt matches (E7/E8) |
| `review.candidate` | sections 2, 3, 6 | mailbox `evidence_binding.review.candidate` (`mailbox.mjs:142`) | claim until recomputed from candidate tree (E8) |
| `review.provider` | sections 2, 3, 6 | mailbox `evidence_binding.review.provider` `gga`/`gentle` (`mailbox.mjs:142`) | claim until provider receipt matches (E7/E8) |
| `review.status` | sections 2, 3, 6 | mailbox `evidence_binding.review.status` (`mailbox.mjs:142`) | claim until provider receipt matches (E7/E8) |
| `review.ref` | sections 2, 3, 6 | mailbox `evidence_binding.review.ref` (`mailbox.mjs:142`) | claim until hash recomputed by verifier (E7) |
| `review.version` | sections 2, 6 | mailbox `evidence_binding.review.version` (`mailbox.mjs:142`) | claim until provider receipt matches (E7) |
| `review.config_digest` | sections 2, 6 | mailbox `evidence_binding.review.config_digest` (`mailbox.mjs:142`) | claim until recomputed from candidate tree (E7/E8) |
| `review.output_digest` | sections 2, 6 | mailbox `evidence_binding.review.output_digest` (`mailbox.mjs:142`) | claim until provider receipt matches (E7) |
| `review.scope_digest` | sections 2, 6 | mailbox `evidence_binding.review.scope_digest` (`mailbox.mjs:142`); 64-hex sha256, PASS-required paired with `findings` (`mailbox.mjs:190-196`) | claim until rebuilt from candidate (E8) |
| `review.receipt` | sections 2, 6 | mailbox `evidence_binding.review.receipt`, string copied when present (`mailbox.mjs:142`) | claim until provider receipt matches (E7/E8) |
| `review.reason` | sections 2, 6 | mailbox `evidence_binding.review.reason`, string copied when present (`mailbox.mjs:142`) | claim until provider receipt matches (E7/E8) |
| `review.file_hashes` | sections 2, 6 | mailbox `evidence_binding.review.file_hashes`: object mapping repository-relative paths to 64-hex sha256 (`mailbox.mjs:142,184`); presence required for `PASS` via `allOf` if-then (`mailbox.mjs:181-199`) | claim until recomputed from candidate tree (E7/E8) |
| `review.deleted_files[].path` | sections 2, 6 | mailbox `evidence_binding.review.deleted_files[].path`, string (`mailbox.mjs:187`); presence of the array required for `PASS` via `allOf` if-then | claim until deletion recomputed from candidate diff (E7/E8) |
| `review.deleted_files[].diff_hash` | sections 2, 6 | mailbox `evidence_binding.review.deleted_files[].diff_hash`: 64-hex sha256 of the binary parent diff (`mailbox.mjs:187`) | claim until deletion hash recomputed (E7/E8) |
| `review.findings[].path` | sections 2, 6 | mailbox `evidence_binding.review.findings[].path`, repository-relative (`review-contract.mjs:159-164`); presence of the array required for `PASS` via `allOf` if-then, paired with `scope_digest` (`mailbox.mjs:190-199`) | claim until verified against candidate tree (E8) |
| `review.findings[].start_line` | sections 2, 6 | mailbox `evidence_binding.review.findings[].start_line`, integer >= 1 (`review-contract.mjs:166-169`) | claim until verified against candidate tree (E8) |
| `review.findings[].end_line` | sections 2, 6 | mailbox `evidence_binding.review.findings[].end_line`, integer >= `start_line` (`review-contract.mjs:166-169`) | claim until verified against candidate tree (E8) |
| `review.findings[].snippet` | sections 2, 6 | mailbox `evidence_binding.review.findings[].snippet`, exact quoted candidate lines (`review-contract.mjs:170-188`) | claim until verified against candidate tree (E8) |
| `budget.workflowBudget.tokens.soft`, `budget.workflowBudget.tokens.hard` | sections 2, 6, 9 | PEW `WorkflowBudget` dim `tokens` `{soft, hard}` (`types.d.ts:73-82`) on `RunRecord.budget` (`types.d.ts:455`) | PEW-stamped; PEW is the sole budget authority (E6, F15) |
| `budget.workflowBudget.costUsd.soft`, `budget.workflowBudget.costUsd.hard` | sections 2, 6, 9 | PEW `WorkflowBudget` dim `costUsd` `{soft, hard}` (`types.d.ts:73-82`) | PEW-stamped; sole budget authority (E6, F15) |
| `budget.workflowBudget.durationMs.soft`, `budget.workflowBudget.durationMs.hard` | sections 2, 6, 9 | PEW `WorkflowBudget` dim `durationMs` `{soft, hard}` (`types.d.ts:73-82`) | PEW-stamped; sole budget authority (E6, F15) |
| `budget.workflowBudget.agentLaunches.soft`, `budget.workflowBudget.agentLaunches.hard` | sections 2, 6, 9 | PEW `WorkflowBudget` dim `agentLaunches` `{soft, hard}` (`types.d.ts:73-82`) | PEW-stamped; sole budget authority (E6, F15) |
| `budget.workflowUsage.tokens` | section 6 | PEW `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:84,460`) | PEW-stamped accounting (E6) |
| `budget.workflowUsage.costUsd` | section 6 | PEW `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:84,460`) | PEW-stamped accounting (E6) |
| `budget.workflowUsage.durationMs` | section 6 | PEW `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:84,460`) | PEW-stamped accounting (E6) |
| `budget.workflowUsage.agentLaunches` | section 6 | PEW `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:84,460`) | PEW-stamped accounting (E6) |
| `budget.runBudget.agent_launches` | sections 2, 6 | mailbox `run_budget.agent_launches` (`mailbox.mjs:26,1068`) — advisory echo only (F15) | worker/mailbox claim; must never veto a PEW-raised budget (E6) |
| `budget.runBudget.wall_ms` | sections 2, 6 | mailbox `run_budget.wall_ms` (`mailbox.mjs:26,1068`) — advisory echo only | worker/mailbox claim (E6) |
| `budget.runBudget.tokens` | sections 2, 6 | mailbox `run_budget.tokens` (`mailbox.mjs:26,1068`) — advisory echo only | worker/mailbox claim (E6) |
| `budget.runBudget.cost_usd` | sections 2, 6 | mailbox `run_budget.cost_usd` (`mailbox.mjs:26,1068`) — advisory echo only | worker/mailbox claim (E6) |
| `budget.usage.agent_launches` | sections 2, 6 | mailbox `usage.agent_launches`, unknown-never-zero (`mailbox.mjs:656-680,1067`) — advisory echo only | worker claim (E6) |
| `budget.usage.wall_ms` | sections 2, 6 | mailbox `usage.wall_ms` (`mailbox.mjs:1067`) — advisory echo only | worker claim (E6) |
| `budget.usage.tokens` | sections 2, 6 | mailbox `usage.tokens` (`mailbox.mjs:1067`) — advisory echo only | worker claim (E6) |
| `budget.usage.cost_usd` | sections 2, 6 | mailbox `usage.cost_usd` (`mailbox.mjs:1067`) — advisory echo only | worker claim (E6) |

Reviewer distinctness has no schema property by design (F11): reviewer
identity is attested by the reviewer's own report joined to the PEW
`AgentRecord` after the E3 session stamp, never by free fields in the
developer's binding. `agent.depth` likewise has no schema property: depth is
computed at verification from the PEW `structuralPath`/`parentId` chain
(F12). `provenance.*` was cut: nothing in E1-E9 consumed it (F12).

## eventEnvelope

| Schema property | ADR-001 | Existing field / class | Trust |
|---|---|---|---|
| `schemaVersion` | section 4 | FUTURE header version (same constant as executionRecord) | claim-till-joined (const value) |
| `eventId` | section 4 | mailbox `message_id` (`mailbox.mjs:1051`); PEW events use `(runId, structuralPath, attempt)` as key (F14) | stamped by producing component |
| `type` | section 4 | enum vocabulary: PEW `workflow:*` event names (`types.d.ts:18-28`) + mailbox kinds (F12) | stamped by producing component |
| `producer.kind` | sections 3, 4, 6, 8 | FUTURE stamp: `mailbox-supervisor` stamped at mailbox ingress, `piworkflow-runtime` stamped by the PEW runtime (upstream candidate); no free-text producer | stamped by the producing component, never by the reporter |
| `producer.id` | sections 3, 4, 6, 8 | FUTURE stamp paired with `producer.kind` | stamped by the producing component |
| `task` | section 4 | mailbox `task` (`mailbox.mjs:1050`) | claim-till-joined (E1/E2) |
| `runId` | section 4 | PEW `WorkflowEventBase.runId` (`types.d.ts:118`) | claim-till-joined to PEW journal (E2) |
| `parentRunId` | section 4 | PEW `RunRecord.parentRunId` (`types.d.ts:442`) | claim-till-joined to PEW journal (E2) |
| `agentId` | section 4 | PEW `WorkflowAgentStateChangedEvent.agentId` (`types.d.ts:140-150`) | claim-till-joined to PEW `AgentRecord` (E3) |
| `sessionId` | section 4 | PEW `WorkflowEventBase.sessionId` (`types.d.ts:118-125`) | claim-till-joined to PEW record (E3) |
| `workflowName` | section 4 | PEW `WorkflowEventBase.workflowName` (`types.d.ts:121`) | claim-till-joined to PEW journal (E2) |
| `structuralPath` | sections 4, 5 | PEW `WorkflowAgentStateChangedEvent.structuralPath` (`types.d.ts:140-150`); PEW event key with `runId` + `attempt` (F14) | claim-till-joined to PEW journal (E2/E3) |
| `attempt` | sections 4, 5 (inv. 2) | PEW agent-attempt counter (`AgentRecord.attempts`, `types.d.ts:381`); agent-level, not run-level (F13) | claim-till-joined to PEW `AgentRecord` (E3) |
| `seq` | section 4 | mailbox `seq` only (`mailbox.mjs:1050`); PEW `WorkflowEventBase` has no seq field (`types.d.ts:118-125`), so `seq` is required only when `producer.kind` is `mailbox-supervisor` (schema `allOf` if-then, F14) | stamped by mailbox supervisor at write time |
| `timestamp` | section 4 | PEW `WorkflowEventBase.timestamp` (number, `types.d.ts:124`); mailbox `updated_at` | stamped by producing component |

`eventEnvelope.payloadRef` was cut: no E-point consumed it (F12). Event
payloads remain in the PEW journal / mailbox evidence store and are reached
through `eventId` / `evidenceRef`.

AG-UI verdict (ADR section 4): envelope shape adopted, protocol ignored; no
producer exists here for the frozen AG-UI schema and no broker is introduced.

## overrideRecord

| Schema property | ADR-001 | Existing field / class | Trust |
|---|---|---|---|
| `schemaVersion` | sections 5, 6 | FUTURE header version | claim-till-joined (const value) |
| `overrideId` | section 5 (inv. 14) | FUTURE; pattern follows mailbox `message_id` (`mailbox.mjs:1051`) | stamped by mailbox supervisor at issuance |
| `issuedBy` | sections 5, 10 | FUTURE; const `operator` — workers can never issue | claim-till-joined; issuance path is operator-only (E9) |
| `invariant` | section 5 | FUTURE; names exactly one ADR section-5 invariant | claim-till-joined (E9); budget (inv. 7) and closure (inv. 15) are excluded (F14/F15) |
| `task` | section 5 | mailbox `task` — scope binding | claim-till-joined (E9) |
| `runId` | section 5 | PEW `runId` — scope binding when applicable | claim-till-joined to PEW journal (E9) |
| `reason` | section 5 | FUTURE free text, mandatory | operator claim, recorded before use (E9) |
| `issuedAt` | section 5 | FUTURE supervisor timestamp | stamped by mailbox supervisor (E9) |
| `expiresAt` | section 5 | FUTURE; expiry mandatory | stamped by mailbox supervisor (E9) |
| `oneShot` | section 5 | FUTURE; const `true` | claim-till-joined (E9) |
| `consumedAt` | section 5 | FUTURE one-shot consumption stamp | stamped by mailbox supervisor at consumption (E9) |

Stored in mailbox (FUTURE `override` field on the task entry, ADR section 6).
PEW `BudgetApprovalRequest` (`types.d.ts:103-112`) is the nearest existing
auditable-exception record upstream and remains the only budget-exception
path (F15); it does not cover non-budget invariants.
