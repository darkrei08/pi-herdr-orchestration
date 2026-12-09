import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EXECUTION_GRAPH_SCHEMA,
  MAX_MODEL_TOTALS,
  buildExecutionGraph,
  buildExecutionReport,
  serializeExecutionReport,
} from "./execution-graph.mjs";

test("builds a versioned read-only graph from trajectory and mailbox evidence", () => {
  const trajectory = {
    publishers: [{
      id: "publisher-1",
      runs: [{
        run: {
          id: "run-1",
          workflowName: "release",
          sessionId: "session-root",
          cwd: "/repo",
          state: "running",
          parentRunId: "run-0",
          retry: { sourceRunId: "run-0" },
          events: [{ type: "workflow:run-started", timestamp: 10 }],
          agents: [{
            id: "agent-1",
            name: "worker",
            label: "[I#42] Worker",
            state: "completed",
            parentId: "agent-chief",
            path: "parallel/build",
            startedAt: 20,
            durationMs: 30,
            worktreeOwner: "build",
            attemptDetails: [{ session: { sessionId: "session-worker" }, setup: { cwd: "/repo/.worktrees/build" } }],
          }, {
            id: "agent-chief",
            name: "chief",
            state: "running",
            path: "parallel",
          }],
        },
      }],
    }],
  };
  const mailbox = [{
    task: "I#42",
    agent: "worker",
    state: "READY",
    lifecycle: "ready",
    branch: "fix/42",
    evidence_ref: "ref:sha256:abc",
    checks: [{ name: "unit", status: "PASS" }],
    updated_at: "2026-10-27T20:00:00.000Z",
  }];
  const input = { trajectory, mailbox, now: "2026-10-27T20:01:00.000Z" };
  const before = JSON.stringify(input);
  const graph = buildExecutionGraph(input);

  assert.equal(graph.schema, EXECUTION_GRAPH_SCHEMA);
  assert.equal(graph.readOnly, true);
  assert.ok(graph.nodes.some((node) => node.id === "workflow:run-1" && node.kind === "subworkflow"));
  const worker = graph.nodes.find((node) => node.id === "worker:run-1:agent-1");
  assert.equal(worker.taskId, "I#42");
  assert.deepEqual(worker.evidence.refs, ["ref:sha256:abc"]);
  assert.deepEqual(worker.evidence.checks, [{ name: "unit", status: "PASS" }]);
  assert.ok(graph.edges.some((edge) => edge.kind === "parent" && edge.from === worker.id && edge.to === "worker:run-1:agent-chief"));
  assert.ok(graph.edges.some((edge) => edge.kind === "retry_of" && edge.from === "workflow:run-1" && edge.to === "workflow:run-0"));
  assert.equal(JSON.stringify(input), before);
});

test("preserves explicit supervisors and records dependencies without inventing authority", () => {
  const graph = buildExecutionGraph({
    master: { id: "master-1", label: "[MASTER]" },
    chiefs: [{ id: "chief-1", label: "[CHIEF/BUILD]", parentId: "master-1" }],
    mailbox: [{ task: "T3", role: "worker", agent: "agent-a", depends_on: ["T2"], state: "WORKING" }],
    now: "2026-10-27T20:00:00.000Z",
  });

  assert.deepEqual(graph.nodes.filter((node) => ["master", "chief"].includes(node.kind)).map((node) => node.kind).sort(), ["chief", "master"]);
  assert.ok(graph.edges.some((edge) => edge.kind === "parent" && edge.from === "chief:chief-1" && edge.to === "master:master-1"));
  assert.ok(graph.edges.some((edge) => edge.kind === "depends_on" && edge.from === "worker:mailbox:T3" && edge.to === "worker:mailbox:T2"));
  assert.equal(graph.nodes.find((node) => node.id === "worker:mailbox:T3").authority, undefined);
});

test("handles null input and a zero event limit without leaking events", () => {
  assert.deepEqual(buildExecutionGraph(null).events, []);
  assert.equal(buildExecutionReport(null).graph.schema, "repo-orchestrator/execution-graph/v1");

  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: { id: "run-1", events: [{ type: "event", timestamp: 1 }] } }] },
    maxEvents: 0,
  });
  assert.deepEqual(graph.events, []);
});

test("uses mailbox run identifiers and merges mailbox lifecycle into trajectory workers", () => {
  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: { id: "run-1", agents: [{ id: "agent-1", name: "worker" }] } }] },
    mailbox: [
      { task: "T1", agent: "worker", run: "run-1", state: "READY", lifecycle: "ready" },
      { task: "T2", agent: "other", state: "WORKING" },
    ],
  });

  const worker = graph.nodes.find((node) => node.id === "worker:run-1:agent-1");
  assert.equal(worker.state, "READY");
  assert.equal(worker.lifecycle, "ready");
  assert.ok(graph.edges.some((edge) => edge.kind === "reports" && edge.from === worker.id && edge.to === "workflow:run-1"));
  assert.equal(graph.edges.some((edge) => edge.kind === "reports" && edge.to === "workflow:undefined"), false);
});

test("builds a bounded report and deterministic JSON output", async () => {
  const report = buildExecutionReport({
    trajectory: { runs: [{ run: { id: "run-1", workflowName: "check", state: "completed", agents: [], events: Array.from({ length: 4 }, (_, i) => ({ type: "event", timestamp: i })) } }] },
    maxEvents: 2,
    now: "2026-10-27T20:00:00.000Z",
  });
  assert.equal(report.schema, "repo-orchestrator/execution-report/v1");
  assert.equal(report.graph.events.length, 2);
  assert.equal(serializeExecutionReport(report), JSON.stringify(report));

  const { default: registerExtension } = await import("../../../extensions/index.mjs");
  const tools = new Map();
  registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} });
  const result = await tools.get("orch_execution_graph").execute("test", {
    mailbox: [{ task: "T1", state: "READY" }],
    now: "2026-10-27T20:00:00.000Z",
  });
  const payload = JSON.parse(result.content[0].text);
  assert.equal(payload.schema, "repo-orchestrator/execution-report/v1");
});

test("projects worker model, accounting, toolCalls and attempt errors, and aggregates per-model totals", () => {
  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: {
      id: "run-1",
      agents: [{
        id: "agent-1",
        name: "worker",
        model: { provider: "openai", model: "gpt-5" },
        accounting: { input: 100, output: 200, cacheRead: 10, cacheWrite: 5, cost: 1.25 },
        toolCalls: [{ id: "tc-1", name: "read", state: "completed" }],
        attemptDetails: [
          { attempt: 1, setup: { model: { provider: "openai", model: "gpt-5" } }, accounting: { input: 60, output: 120, cacheRead: 10, cacheWrite: 5, cost: 0.75 } },
          { attempt: 2, setup: { model: { provider: "anthropic", model: "claude" } }, accounting: { input: 40, output: 80, cacheRead: 0, cacheWrite: 0, cost: 0.5 }, error: { code: "E_RETRY", message: "retry" } },
        ],
      }],
    } }] },
  });

  const worker = graph.nodes.find((node) => node.id === "worker:run-1:agent-1");
  assert.deepEqual(worker.model, { provider: "openai", model: "gpt-5" });
  assert.deepEqual(worker.accounting, { input: 100, output: 200, cacheRead: 10, cacheWrite: 5, cost: 1.25 });
  assert.deepEqual(worker.toolCalls, [{ id: "tc-1", name: "read", state: "completed" }]);
  assert.deepEqual(worker.attemptErrors, [{ attempt: 2, code: "E_RETRY", message: "retry" }]);

  const workflow = graph.nodes.find((node) => node.id === "workflow:run-1");
  assert.deepEqual(workflow.modelTotals, [
    { model: "anthropic/claude", attempts: 1, input: 40, output: 80, cacheRead: 0, cacheWrite: 0, cost: 0.5 },
    { model: "openai/gpt-5", attempts: 1, input: 60, output: 120, cacheRead: 10, cacheWrite: 5, cost: 0.75 },
  ]);
  assert.deepEqual(workflow.totals, { input: 100, output: 200, cacheRead: 10, cacheWrite: 5, cost: 1.25 });
});

test("renders absent per-model accounting as unknown rather than zero", () => {
  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: {
      id: "run-1",
      agents: [{
        id: "agent-1",
        name: "worker",
        attemptDetails: [{ attempt: 1, setup: { model: { provider: "openai", model: "gpt-5" } } }],
      }],
    } }] },
  });

  const workflow = graph.nodes.find((node) => node.id === "workflow:run-1");
  assert.deepEqual(workflow.modelTotals, [
    { model: "openai/gpt-5", attempts: 1, input: null, output: null, cacheRead: null, cacheWrite: null, cost: null },
  ]);
  assert.deepEqual(workflow.totals, { input: null, output: null, cacheRead: null, cacheWrite: null, cost: null });
});

test("aggregates a field as unknown when any attempt omits it", () => {
  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: {
      id: "run-1",
      agents: [{
        id: "agent-1",
        name: "worker",
        attemptDetails: [
          { attempt: 1, setup: { model: { provider: "openai", model: "gpt-5" } }, accounting: { input: 60, output: 120, cacheRead: 10 } },
          { attempt: 2, setup: { model: { provider: "openai", model: "gpt-5" } }, accounting: { output: 80, cacheRead: 5 } },
        ],
      }],
    } }] },
  });

  const workflow = graph.nodes.find((node) => node.id === "workflow:run-1");
  assert.deepEqual(workflow.modelTotals, [
    { model: "openai/gpt-5", attempts: 2, input: null, output: 200, cacheRead: 15, cacheWrite: null, cost: null },
  ]);
  assert.deepEqual(workflow.totals, { input: null, output: 200, cacheRead: 15, cacheWrite: null, cost: null });
});

test("does not double count accounting across cumulative run snapshots", () => {
  const first = { id: "run-1", agents: [{ id: "agent-1", name: "worker", attemptDetails: [{ attempt: 1, setup: { model: { provider: "openai", model: "gpt-5" } }, accounting: { input: 10, output: 20, cacheRead: 0, cacheWrite: 0, cost: 0.1 } }] }] };
  const second = { id: "run-1", agents: [{ id: "agent-1", name: "worker", attemptDetails: [{ attempt: 1, setup: { model: { provider: "openai", model: "gpt-5" } }, accounting: { input: 15, output: 25, cacheRead: 0, cacheWrite: 0, cost: 0.2 } }] }] };
  const graph = buildExecutionGraph({ trajectory: { runs: [{ run: first }, { run: second }] } });

  const workflow = graph.nodes.find((node) => node.id === "workflow:run-1");
  assert.equal(workflow.totals.input, 15);
  assert.equal(workflow.modelTotals.length, 1);
  assert.equal(workflow.modelTotals[0].input, 15);
});

test("does not double count parent and child agent accounting in totals or model totals", () => {
  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: {
      id: "run-1",
      agents: [
        {
          id: "agent-parent",
          name: "chief",
          path: "parallel",
          state: "completed",
          attempts: 1,
          model: { provider: "openai", model: "gpt-5" },
          tools: [],
          attemptDetails: [{ attempt: 1, transport: "stdio", setup: { cwd: "/repo", model: { provider: "openai", model: "gpt-5" }, hookNames: [], tools: [] }, accounting: { input: 100, output: 50, cacheRead: 0, cacheWrite: 0, cost: 0.5 } }],
        },
        {
          id: "agent-child",
          name: "worker",
          path: "parallel/build",
          state: "completed",
          attempts: 1,
          parentId: "agent-parent",
          model: { provider: "anthropic", model: "claude" },
          tools: [],
          attemptDetails: [{ attempt: 1, transport: "stdio", setup: { cwd: "/repo/.worktrees/build", model: { provider: "anthropic", model: "claude" }, hookNames: [], tools: [] }, accounting: { input: 60, output: 40, cacheRead: 0, cacheWrite: 0, cost: 0.25 } }],
        },
      ],
    } }] },
  });

  assert.ok(graph.edges.some((edge) => edge.kind === "parent" && edge.from === "worker:run-1:agent-child" && edge.to === "worker:run-1:agent-parent"));
  const workflow = graph.nodes.find((node) => node.id === "workflow:run-1");
  assert.deepEqual(workflow.totals, { input: 160, output: 90, cacheRead: 0, cacheWrite: 0, cost: 0.75 });
  assert.deepEqual(workflow.modelTotals, [
    { model: "anthropic/claude", attempts: 1, input: 60, output: 40, cacheRead: 0, cacheWrite: 0, cost: 0.25 },
    { model: "openai/gpt-5", attempts: 1, input: 100, output: 50, cacheRead: 0, cacheWrite: 0, cost: 0.5 },
  ]);
});

test("projects worker duration only when a finite value is recorded", () => {
  const recorded = buildExecutionGraph({
    trajectory: { runs: [{ run: { id: "run-1", agents: [{ id: "agent-1", name: "worker", durationMs: 40 }] } }] },
  });
  assert.equal(recorded.nodes.find((node) => node.id === "worker:run-1:agent-1").durationMs, 40);

  const absent = buildExecutionGraph({
    trajectory: { runs: [{ run: { id: "run-1", agents: [{ id: "agent-1", name: "worker" }] } }] },
  });
  assert.equal("durationMs" in absent.nodes.find((node) => node.id === "worker:run-1:agent-1"), false);

  const nonFinite = buildExecutionGraph({
    trajectory: { runs: [{ run: { id: "run-1", agents: [{ id: "agent-1", name: "worker", durationMs: Number.NaN }] } }] },
  });
  assert.equal("durationMs" in nonFinite.nodes.find((node) => node.id === "worker:run-1:agent-1"), false);
});

test("attributes attempts without a model to an unattributed bucket reconciling with totals", () => {
  const graph = buildExecutionGraph({
    trajectory: { runs: [{ run: {
      id: "run-1",
      agents: [{
        id: "agent-1",
        name: "worker",
        attemptDetails: [
          { attempt: 1, setup: { model: { provider: "openai", model: "gpt-5" } }, accounting: { input: 60, output: 120, cacheRead: 10, cacheWrite: 5, cost: 0.75 } },
          { attempt: 2, setup: {}, accounting: { input: 40, output: 80, cacheRead: 0, cacheWrite: 0, cost: 0.5 } },
        ],
      }],
    } }] },
  });

  const workflow = graph.nodes.find((node) => node.id === "workflow:run-1");
  const unattributed = workflow.modelTotals.find((entry) => entry.model === "unknown");
  assert.ok(unattributed, "unattributed bucket exists");
  assert.equal(unattributed.attempts, 1);
  assert.equal(unattributed.input, 40);
  const sum = (key) => workflow.modelTotals.reduce((acc, entry) => acc + (entry[key] ?? 0), 0);
  for (const key of ["input", "output", "cacheRead", "cacheWrite", "cost"]) {
    assert.equal(sum(key), workflow.totals[key], `${key} reconciles`);
  }
});

test("caps model totals, reports truncation, and sorts deterministically", () => {
  const agents = Array.from({ length: MAX_MODEL_TOTALS + 10 }, (_, i) => ({
    id: `agent-${i}`,
    name: "worker",
    attemptDetails: [{ attempt: 1, setup: { model: { provider: "p", model: `m${i}` } }, accounting: { input: i, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 } }],
  }));
  agents[0].attemptDetails[0].setup.model.model = "é";
  agents[1].attemptDetails[0].setup.model.model = "e\u0301";
  const run = (list) => buildExecutionGraph({ trajectory: { runs: [{ run: { id: "run-1", agents: list } }] } });
  const workflow = run(agents).nodes.find((node) => node.id === "workflow:run-1");
  const shuffledWorkflow = run([...agents].reverse()).nodes.find((node) => node.id === "workflow:run-1");

  assert.equal(workflow.modelTotals.length, MAX_MODEL_TOTALS);
  assert.equal(workflow.modelTotalsTruncated, true);
  assert.equal(workflow.modelTotalsOmitted, 10);
  assert.deepEqual(workflow.modelTotals, shuffledWorkflow.modelTotals);
});
