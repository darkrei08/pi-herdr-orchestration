# Execution-contract schema: property traceability

Companion to `execution-contract.schema.json` (JSON Schema draft 2020-12) and
ADR-001 section 6. One row per schema property group: schema property -> ADR
section -> existing field (or FUTURE/UPSTREAM). No orphan properties.

## executionRecord

| Schema property | ADR-001 | Existing field / class |
|---|---|---|
| `schemaVersion` | section 6 | FUTURE header version; mailbox records version as `v` (`mailbox.mjs:1045`) |
| `task.id` | sections 2, 6 | mailbox `task` (`mailbox.mjs:1050`) |
| `task.source`, `task.ref` | sections 2, 5 (inv. 16), 6 | GitHub ref convention `I#42` (state-protocol.md:41); `ref: null` for local tasks |
| `run.id` | sections 2, 6 | mailbox `run` = `ORCH_RUN` namespace (`mailbox.mjs:734`) |
| `run.runId` | sections 2, 6 | PEW `WorkflowEventBase.runId` / `RunRecord.id` (`types.d.ts:118,436`) |
| `run.parentRunId` | sections 5 (inv. 2), 6 | PEW `RunRecord.parentRunId` (`types.d.ts:442`) |
| `run.attempt` | section 6 | PEW agent event `attempt`, `AgentRecord.attempts` (`types.d.ts:140,381`) |
| `run.workflowName` | sections 2, 9 | PEW `WorkflowEventBase.workflowName` (`types.d.ts:121`) |
| `run.retryLineageRootRunId` | section 6 | PEW `WorkflowRetryProvenance.lineageRootRunId` (`types.d.ts:403`) |
| `agent.agentId` | sections 2, 6 | PEW `AgentRecord.id` (`types.d.ts:356`) |
| `agent.sessionId` | sections 2, 3, 6 | PEW `WorkflowAgentSessionReference.sessionId` (`types.d.ts:566`) |
| `agent.parentId` | section 5 (inv. 5) | PEW `AgentRecord.parentId` (`types.d.ts:360`) |
| `agent.role` | sections 2, 3, 5 (inv. 3), 6 | UPSTREAM: `ResolvedRole.name` (`roles.d.ts:46`) not persisted on `AgentRecord`; FUTURE mailbox echo |
| `agent.depth` | section 5 (inv. 6), section 10 | FUTURE derived from PEW `structuralPath`/`parentId` chain; cap 2 is policy |
| `agent.modelAlias` | section 6 | PEW `AgentRecord.requestedModel` (`types.d.ts:375`) |
| `agent.model.provider/model/thinking` | sections 2, 6 | PEW `ModelSpec` (`types.d.ts:170-174,376`) |
| `worktree.branch` | sections 2, 6 | PEW `WorkflowWorktreeReference.branch`; mailbox `branch` (`mailbox.mjs:1055`) |
| `worktree.path` | sections 2, 6 | PEW `WorkflowWorktreeReference.path` (`types.d.ts:352`); FUTURE mailbox echo |
| `worktree.owner` | section 6 | PEW `worktreeOwner` / `ownership.json` (`types.d.ts:359`) |
| `candidate` | sections 2, 3, 6 | mailbox `candidate` (`mailbox.mjs:1076`), immutable Git commit |
| `state`, `lifecycle`, `phase` | sections 2, 4, 6 | mailbox `state`/`lifecycle`/`phase` (`mailbox.mjs:20,1054-1056`) |
| `checks[].name/status` | sections 2, 4, 6 | mailbox `checks` (`mailbox.mjs:81,1058`) |
| `requiredChecks` | section 6 | mailbox `required_checks` (`mailbox.mjs:1059`) |
| `evidenceRef` | section 6 | mailbox `evidence_ref` = `ref:sha256:<hash>` (`mailbox.mjs:1060`) |
| `review.task/run/candidate/provider/status/ref/version/config_digest/output_digest/scope_digest` | sections 2, 3, 6 | mailbox `evidence_binding.review.*` verbatim (`mailbox.mjs:142`) |
| `review.reviewerSessionId`, `review.reviewerAgentId` | section 5 (inv. 8) | FUTURE: joined from PEW `AgentRecord` of the reviewer agent; no mailbox field today |
| `budget.workflowBudget` | sections 2, 6 | PEW `RunRecord.budget` + `budgetVersion` (`types.d.ts:455`) |
| `budget.workflowUsage` | section 6 | PEW `RunRecord.usage: WorkflowBudgetUsage` (`types.d.ts:84,460`) |
| `budget.runBudget`, `budget.usage` | sections 2, 6 | mailbox `run_budget`, `usage` (unknown-never-zero) (`mailbox.mjs:26,1067-1068`) |
| `provenance.producedBy/producedAt/sourceRecord` | sections 3, 4 | FUTURE supervisor stamp at ingress; `producedAt` correlates with PEW `timestamp` / mailbox `updated_at` |

## eventEnvelope

| Schema property | ADR-001 | Existing field / class |
|---|---|---|
| `schemaVersion` | section 4 | FUTURE header version (same constant as executionRecord) |
| `eventId` | section 4 | mailbox `message_id` (`mailbox.mjs:1051`) |
| `type` | section 4 | PEW `workflow:*` event names (`types.d.ts:18-28`) or mailbox kinds |
| `producer.kind/id` | sections 3, 4, 6 | FUTURE supervisor-stamped producer; PEW payloads carry no producer field |
| `task`, `runId`, `parentRunId`, `agentId`, `sessionId`, `workflowName` | section 4 | PEW `WorkflowEventBase` + `WorkflowAgentStateChangedEvent` (`types.d.ts:118-150`) |
| `seq` | section 4 | mailbox `seq`, monotonic per task (`mailbox.mjs:1050`) |
| `timestamp` | section 4 | PEW `WorkflowEventBase.timestamp` (`types.d.ts:124`); mailbox `updated_at` |
| `payloadRef` | section 4 | mailbox `ref:sha256:<hash>` evidence references (state-protocol.md transport) |

AG-UI verdict (ADR section 4): envelope shape adopted, protocol ignored; no
producer exists here for the frozen AG-UI schema and no broker is introduced.

## overrideRecord

| Schema property | ADR-001 | Existing field / class |
|---|---|---|
| `schemaVersion` | sections 5, 6 | FUTURE header version |
| `overrideId` | section 5 (inv. 14) | FUTURE; pattern follows mailbox `message_id` (`mailbox.mjs:1051`) |
| `issuedBy` | sections 5, 10 | FUTURE; const `operator` — workers can never issue |
| `invariant` | section 5 | FUTURE; names exactly one ADR section-5 invariant |
| `task`, `runId` | section 5 | mailbox `task`; PEW `runId` — scope binding |
| `reason` | section 5 | FUTURE free text, mandatory |
| `issuedAt`, `expiresAt`, `consumedAt` | section 5 | FUTURE; expiry mandatory, one-shot consumption stamp |
| `oneShot` | section 5 | FUTURE; const `true` |

Stored in mailbox (FUTURE `override` field on the task entry, ADR section 6).
PEW `BudgetApprovalRequest` (`types.d.ts:103-112`) is the nearest existing
auditable-exception record upstream; it does not cover non-budget invariants.
