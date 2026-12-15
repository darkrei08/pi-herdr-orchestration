import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  DEFAULT_MAX_ROUNDS,
  LOOP_SCHEMA,
  LOOP_VERSION,
  findingId,
  loopRecord,
  maxRounds,
  normalizeFinding,
  planLoopStep,
} from "./loop-supervisor.mjs";
import { createGraphState, loadGraphState, persistGraphState, stepGraphState } from "./graph-supervisor.mjs";
import { latestReport, readReports, report } from "./mailbox.mjs";

const TASK = "I#254";

function graph({ budget, retryCount = 0, status = "failed", worktree = ".worktrees/issue-254" } = {}) {
  const state = createGraphState({ runId: "run-loop", budget, nodes: [{ id: `task:${TASK}`, type: "task", status, worktree }] });
  if (retryCount > 0) {
    state.nodes[0].retry_count = retryCount;
    state.transition_count = retryCount;
    for (let index = 1; index <= retryCount; index++) state.transitions.push({ index, action: { type: "retry" } });
  }
  return state;
}

function entry(overrides = {}) {
  return {
    task: TASK,
    run: "run-loop",
    state: "BLOCKED",
    seq: 7,
    message_id: "report:one",
    message_ids: ["report:one"],
    checks: [{ name: "unit", status: "FAIL" }],
    required_checks: ["unit"],
    branch: "feat/254-brain-looped-pipeline",
    summary: "unit failed",
    ...overrides,
  };
}

function plan({ state = graph(), reports = [entry()], policy = {} } = {}) {
  return planLoopStep({ graph: state, reports, policy: { task: TASK, ...policy } });
}

test("entry accepts a blocking finding and rejects style-only or pre-existing noise", () => {
  const retry = plan();
  assert.equal(retry.decision, "retry");
  assert.equal(retry.finding.check, "unit");
  assert.equal(retry.finding.id, findingId(retry.finding));
  assert.equal(retry.graph_action.type, "retry");
  assert.match(retry.graph_action.reason, /loop round=1 finding=sha256:/);

  const clean = [entry({ checks: [{ name: "unit", status: "PASS" }] })];
  const style = plan({ reports: clean, policy: { findings: [{ severity: "style", statement: "prefer a shorter name" }] } });
  assert.notEqual(style.decision, "retry");
  assert.equal(style.finding, null);
  const preExisting = plan({ reports: clean, policy: { findings: [{ severity: "pre-existing", statement: "already broken on main" }] } });
  assert.notEqual(preExisting.decision, "retry");
  assert.equal(normalizeFinding({ severity: "informational", statement: "fyi" }), null);
});

test("a pending ask outranks the loop", () => {
  const result = plan({ reports: [entry({ pending_ask: { message_id: "q-1", question: "Which contract?" } })] });
  assert.equal(result.decision, "human");
  assert.equal(result.graph_action, null);
  assert.equal(result.mailbox_action, null);
});

test("round is retry_count plus one and the cap comes from min(policy, graph budget)", () => {
  assert.equal(plan().round, 1);
  assert.equal(plan({ state: graph({ retryCount: 2 }) }).round, 3);
  assert.equal(maxRounds(graph({ budget: { maxRetries: 2 } })), 2);
  assert.equal(maxRounds(graph(), { maxRounds: 5 }), DEFAULT_MAX_ROUNDS);
  assert.equal(maxRounds(graph({ budget: { maxRetries: 1 } }), { maxRounds: 5 }), 1);
  const capped = plan({ state: graph({ budget: { maxRetries: 3 }, retryCount: 3 }) });
  assert.equal(capped.decision, "cap");
  assert.equal(capped.round, 4);
  assert.equal(capped.max_rounds, 3);
});

test("a graph retry is emitted once and a repeated call replays it", () => {
  const first = plan();
  const advanced = stepGraphState(graph(), first.graph_action);
  assert.equal(advanced.nodes[0].retry_count, 1);
  assert.equal(advanced.nodes[0].status, "pending");
  const second = plan({ state: advanced });
  assert.equal(second.decision, "replay");
  assert.equal(second.graph_action, null);
  assert.equal(second.mailbox_action, null);
  assert.deepEqual(second.reexecute.stages, ["implement", "verify"]);
  assert.equal(advanced.nodes[0].retry_count, 1);
});

test("the same finding twice stops as stalled before the cap", () => {
  const first = plan({ state: graph({ budget: { maxRetries: 3 } }) });
  const advanced = stepGraphState(graph({ budget: { maxRetries: 3 } }), first.graph_action);
  advanced.nodes[0].status = "failed";
  const second = plan({ state: advanced, policy: { previousFindingId: first.finding.id } });
  assert.equal(second.decision, "stalled");
  assert.equal(second.round, 2);
  assert.equal(second.max_rounds, 3);
  assert.match(second.reason, /no progress on sha256:/);
  assert.equal(second.graph_action, null);
});

test("a budget block stops the loop without a retry", () => {
  const mailboxBudget = plan({ reports: [entry({ budget_block: { dimension: "tokens", limit: 10, observed: 11 } })] });
  assert.equal(mailboxBudget.decision, "budget");
  assert.equal(mailboxBudget.graph_action, null);
  assert.equal(mailboxBudget.mailbox_action, null);
  const graphBudget = plan({ state: { ...graph(), budget_reason: "budget-exhausted" } });
  assert.equal(graphBudget.decision, "budget");
  const spent = graph({ budget: { maxTransitions: 1 } });
  spent.transition_count = 1;
  assert.equal(plan({ state: spent }).decision, "budget");
});

test("a new candidate never replays prior PASS checks", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-loop-candidate-"));
  try {
    const run = "run-loop-candidate";
    report({ dir, run, task: TASK, state: "DEVELOPMENT", candidate: "a".repeat(40), checks: ["unit=PASS"] });
    report({ dir, run, task: TASK, state: "DEVELOPMENT", candidate: "b".repeat(40), checks: ["unit=FAIL"], evidence_binding: { task: TASK, run, candidate: "b".repeat(40) } });
    const latest = latestReport(dir, TASK);
    assert.equal(latest.candidate, "b".repeat(40));
    assert.deepEqual(latest.checks, [{ name: "unit", status: "FAIL" }]);
    const result = planLoopStep({
      graph: graph(),
      reports: readReports(dir),
      policy: { task: TASK },
    });
    assert.equal(result.decision, "retry");
    assert.deepEqual(result.replay.checks, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the plan is identical after reloading graph and mailbox state", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-loop-restart-"));
  try {
    const run = "run-loop-restart";
    report({ dir, run, task: TASK, state: "BLOCKED", checks: ["unit=FAIL"], branch: "feat/254" });
    const graphDirectory = join(dir, "graph");
    persistGraphState(graphDirectory, graph());
    const before = plan({ state: loadGraphState(graphDirectory), reports: readReports(dir) });
    const after = plan({ state: loadGraphState(graphDirectory), reports: readReports(dir) });
    assert.deepEqual(after, before);
    assert.equal(after.decision, "retry");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the loop record is bounded and names replay and re-execute stages", () => {
  const long = "x".repeat(1000);
  const source = entry({
    checks: [{ name: "unit", status: "FAIL", detail: long }],
    summary: long,
    message_ids: Array.from({ length: 40 }, (_, index) => `report:${index}`),
    usage: { agent_launches: 1, tokens: 1000, cost_usd: 0.25, wall_ms: 60000, phases: { IMPLEMENT: 60000 }, last: { tokens: 1000, phase: "IMPLEMENT" } },
  });
  const result = plan({ reports: [source] });
  const record = loopRecord(result, { entry: source, run: "run-loop", findingRef: `ref:sha256:${"b".repeat(64)}`, now: "2026-12-09T00:00:00.000Z" });
  assert.deepEqual(Object.keys(record), [...LOOP_SCHEMA.record]);
  assert.equal(record.v, LOOP_VERSION);
  assert.equal(record.decision, "retry");
  assert.equal(record.entry.kind, "blocking-finding");
  assert.equal(record.entry.finding_ref, `ref:sha256:${"b".repeat(64)}`);
  assert.ok(record.entry.finding.statement.length <= 280);
  assert.equal(record.entry.mailbox_seq, 7);
  assert.deepEqual(record.reexecute.stages, ["implement", "verify"]);
  assert.equal(record.reexecute.gate, "review");
  assert.equal(record.replay.mailbox_message_ids.length, 20);
  assert.deepEqual(record.lessons, { status: "NOT RUN", applied: [], stale: [], proposed: [] });
  assert.equal(record.exit.code, "retry");
  assert.equal(record.usage.tokens, 1000);
  assert.equal(JSON.stringify(record).includes(long), false);
});

test("blocker class gate: quota-class failure is not retried, test-class still retries", () => {
  const quota = plan({ reports: [entry({ blocker: { class: "quota", recovery: { kind: "quota", ref: "" } } })] });
  assert.notEqual(quota.decision, "retry");
  assert.equal(quota.decision, "blocked");
  assert.equal(quota.graph_action, null);
  const testClass = plan({ reports: [entry({ blocker: { class: "test" } })], policy: { previousFindingId: "sha256:other" } });
  assert.equal(testClass.decision, "retry");
});

test("retry caps are clamped to 3 in code even when policy and graph allow 5", () => {
  assert.equal(maxRounds(graph({ budget: { maxRetries: 5 } }), { maxRounds: 5 }), 3);
  const third = plan({ state: graph({ budget: { maxRetries: 5 }, retryCount: 2 }), policy: { maxRounds: 5 } });
  assert.equal(third.decision, "retry");
  assert.equal(third.max_rounds, 3);
  const fourth = plan({ state: graph({ budget: { maxRetries: 5 }, retryCount: 3 }), policy: { maxRounds: 5 } });
  assert.equal(fourth.decision, "cap");
  assert.equal(fourth.max_rounds, 3);
});
