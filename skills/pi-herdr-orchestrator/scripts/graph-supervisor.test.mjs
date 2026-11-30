import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  EDGE_TYPES,
  GRAPH_VERSION,
  NODE_TYPES,
  buildGraphState,
  createGraphState,
  loadGraphState,
  normalizeGraphInput,
  persistGraphState,
  planGraph,
  planSupervisorRecovery,
  projectHerdrState,
  stepGraphState,
} from "./graph-supervisor.mjs";

test("creates a versioned graph without mutating the input specification", () => {
  const specification = {
    runId: "run-graph-test",
    budget: { maxTransitions: 4 },
    nodes: [
      { id: "task-a", type: "task", status: "ready", title: "A" },
      { id: "task-b", type: "task", title: "B" },
    ],
    edges: [{ id: "edge-a-b", type: "waits-for", from: "task-a", to: "task-b" }],
  };
  const before = JSON.stringify(specification);

  const state = createGraphState(specification, { now: "2026-11-18T12:00:00.000Z" });

  assert.equal(state.version, GRAPH_VERSION);
  assert.equal(state.run_id, "run-graph-test");
  assert.deepEqual(state.budget, { maxTransitions: 4 });
  assert.deepEqual(state.nodes.map(({ id, type, status }) => ({ id, type, status })), [
    { id: "task-a", type: "task", status: "ready" },
    { id: "task-b", type: "task", status: "pending" },
  ]);
  assert.deepEqual(state.edges, specification.edges);
  assert.equal(JSON.stringify(specification), before);
  assert.deepEqual(normalizeGraphInput(state), state);
});

test("builds mailbox-backed task nodes over trajectory records without using pane labels", () => {
  const state = buildGraphState({
    runId: "run-sources",
    trajectory: [{ task: "I#1", state: "WORKING", agent: "worker-one", pane: "ignored-pane" }],
    mailbox: [
      { task: "I#1", state: "READY", summary: "verified" },
      { task: "I#2", state: "BLOCKED", summary: "needs a decision" },
    ],
  });

  assert.deepEqual(state.nodes.map(({ id, status, source }) => ({ id, status, source })), [
    { id: "task:I#1", status: "ready", source: "mailbox" },
    { id: "task:I#2", status: "blocked", source: "mailbox" },
    { id: "run:run-sources", status: "running", source: "derived" },
  ]);
  assert.equal(state.nodes[0].pane, undefined);
});

test("accepts every versioned node and edge type", () => {
  const state = createGraphState({
    runId: "run-types",
    nodes: NODE_TYPES.map((type) => ({ id: type, type })),
    edges: EDGE_TYPES.map((type, index) => ({
      id: `edge-${index}`,
      type,
      from: NODE_TYPES[0],
      to: NODE_TYPES[index % NODE_TYPES.length],
    })),
  });

  assert.equal(state.nodes.length, NODE_TYPES.length);
  assert.equal(state.edges.length, EDGE_TYPES.length);
});

test("plans independent work and reports unsatisfied dependencies deterministically", () => {
  const state = createGraphState({
    runId: "run-plan",
    nodes: [
      { id: "a", type: "task", status: "ready" },
      { id: "b", type: "task" },
      { id: "c", type: "task" },
      { id: "d", type: "task", status: "blocked" },
    ],
    edges: [
      { id: "a-b", type: "waits-for", from: "a", to: "b" },
      { id: "d-c", type: "waits-for", from: "d", to: "c" },
    ],
  });

  assert.deepEqual(planGraph(state), {
    ready: ["b"],
    blocked: ["c"],
    pending: [],
  });
});

test("advances dependencies, polls waits, and pauses and resumes without mutating prior state", () => {
  const state = createGraphState({
    runId: "run-lifecycle",
    nodes: [
      { id: "a", type: "task", status: "ready" },
      { id: "b", type: "wait" },
    ],
    edges: [{ id: "a-b", type: "waits-for", from: "a", to: "b" }],
  });
  const advanced = stepGraphState(state, { type: "advance" }, { now: "2026-11-18T12:01:00.000Z" });
  assert.equal(advanced.nodes.find((node) => node.id === "b").status, "ready");
  const waiting = stepGraphState(advanced, { type: "wait", nodeId: "b" }, { now: "2026-11-18T12:02:00.000Z" });
  assert.equal(waiting.nodes.find((node) => node.id === "b").status, "waiting");
  const polled = stepGraphState(waiting, { type: "poll", nodeId: "b", satisfied: false }, { now: "2026-11-18T12:03:00.000Z" });
  assert.equal(polled.nodes.find((node) => node.id === "b").status, "waiting");
  const satisfied = stepGraphState(polled, { type: "poll", nodeId: "b", satisfied: true }, { now: "2026-11-18T12:03:30.000Z" });
  assert.equal(satisfied.nodes.find((node) => node.id === "b").status, "completed");
  assert.equal(satisfied.nodes.some((node) => node.type === "agent" || node.type === "run"), false);
  const paused = stepGraphState(satisfied, { type: "pause", reason: "human review" }, { now: "2026-11-18T12:04:00.000Z" });
  assert.equal(paused.status, "paused");
  const resumed = stepGraphState(paused, { type: "resume" }, { now: "2026-11-18T12:05:00.000Z" });
  assert.equal(resumed.status, "running");
  assert.equal(state.transition_count, 0);
  assert.equal(resumed.transition_count, 6);
});

test("blocks a transition before exceeding the configured budget", () => {
  const state = createGraphState({
    runId: "run-budget",
    budget: { maxTransitions: 1 },
    nodes: [{ id: "task", type: "task", status: "ready" }],
  });
  const first = stepGraphState(state, { type: "start", nodeId: "task" });
  const blocked = stepGraphState(first, { type: "complete", nodeId: "task" });

  assert.equal(first.nodes[0].status, "running");
  assert.equal(blocked.status, "blocked");
  assert.equal(blocked.budget_reason, "budget-exhausted");
  assert.equal(blocked.nodes[0].status, "running");
  assert.equal(blocked.transition_count, 1);
});

test("fails an unreported branch and keeps the failure reason until a retry", () => {
  const state = createGraphState({
    runId: "run-fail",
    nodes: [{ id: "task", type: "task", status: "running" }],
  });
  const failed = stepGraphState(state, { type: "fail", nodeId: "task", reason: "FANOUT_RETRY_BOUNDED" });
  assert.equal(failed.nodes[0].status, "failed");
  assert.equal(failed.nodes[0].failure_reason, "FANOUT_RETRY_BOUNDED");
  assert.deepEqual(failed.transitions.at(-1).action, { type: "fail", nodeId: "task", reason: "FANOUT_RETRY_BOUNDED" });

  const retried = stepGraphState(failed, { type: "retry", nodeId: "task" });
  assert.equal(retried.nodes[0].status, "pending");
  assert.equal(retried.nodes[0].retry_count, 1);
  assert.equal(retried.nodes[0].failure_reason, undefined);
  assert.throws(() => stepGraphState(stepGraphState(state, { type: "complete", nodeId: "task" }), { type: "fail", nodeId: "task" }), /cannot fail/);
});

test("persists transitions and recovers the same graph after restart", () => {
  const directory = mkdtempSync(join(tmpdir(), "graph-supervisor-"));
  try {
    const state = createGraphState({
      runId: "run-persist",
      nodes: [{ id: "task", type: "task", status: "ready" }],
    });
    const next = stepGraphState(state, { type: "start", nodeId: "task" }, { now: "2026-11-18T12:10:00.000Z" });
    persistGraphState(directory, next);
    const recovered = loadGraphState(directory);

    assert.deepEqual(recovered, next);
    assert.match(readFileSync(join(directory, "events.jsonl"), "utf8"), /start/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("projects lifecycle labels without requiring Herdr availability", () => {
  const state = createGraphState({
    runId: "run-project",
    nodes: [
      { id: "task", type: "task", title: "Build", status: "running", agent: "worker-one" },
      { id: "wait", type: "wait", status: "waiting" },
    ],
  });

  assert.deepEqual(projectHerdrState(state, undefined), [{
    node_id: "task",
    agent: "worker-one",
    label: "[RUNNING] Build",
    lifecycle: "running",
    herdr: null,
  }]);
  assert.equal(projectHerdrState(state, [{ name: "worker-one", agent_status: "working" }])[0].herdr.agent_status, "working");
});

test("keeps persisted graph state when a Herdr pane is lost or unavailable", () => {
  const directory = mkdtempSync(join(tmpdir(), "graph-supervisor-pane-loss-"));
  try {
    const state = createGraphState({
      runId: "run-pane-loss",
      nodes: [{ id: "task", type: "task", title: "Build", status: "running", agent: "worker-one" }],
    });
    persistGraphState(directory, state);
    assert.equal(projectHerdrState(state, [{ name: "worker-one" }])[0].herdr.name, "worker-one");

    const lost = projectHerdrState(state, [{ name: "someone-else" }]);
    assert.equal(lost[0].herdr, null);
    assert.equal(lost[0].lifecycle, "running");
    assert.equal(projectHerdrState(state, undefined)[0].herdr, null);

    assert.deepEqual(loadGraphState(directory), state);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("consumes durable reports as derived actions without changing mailbox state", () => {
  const mailbox = [
    { task: "I#2", agent: "worker-a", state: "BLOCKED", summary: "needs review", retry_count: 0 },
    { task: "I#1", agent: "worker-b", state: "READY", summary: "verified" },
  ];
  const liveAgents = [{ name: "master" }, { name: "worker-c" }];
  const options = { master: "master", maxRetries: 1 };
  const before = JSON.stringify({ mailbox, liveAgents, options });

  const actions = planSupervisorRecovery(mailbox, liveAgents, options);

  assert.deepEqual(actions, [{
    type: "reassign",
    task: "I#2",
    from: "worker-a",
    to: "worker-c",
    state: "BLOCKED",
    reason: "blocked-report",
  }]);
  assert.deepEqual(mailbox.map(({ state }) => state), ["BLOCKED", "READY"]);
  assert.equal(JSON.stringify({ mailbox, liveAgents, options }), before);
});

test("normalizes only explicitly registered chiefs and ignores display labels", () => {
  const mailbox = [
    { task: "I#chief-role", agent: "chief-build", role: "chief", state: "WORKING", summary: "building" },
    { task: "I#chief-name", agent: "chief-quality", state: "BLOCKED", summary: "needs review", retry_count: 0 },
    { task: "I#label-only", agent: "worker-z", label: "[CHIEF/AUDIT] Review", state: "BLOCKED", retry_count: 0 },
    { task: "I#already-master", agent: "root-master", role: "chief", state: "BLOCKED", summary: "done" },
  ];
  const liveAgents = [{ name: "worker-y" }];
  const options = { master: "root-master", chiefs: ["chief-build", "chief-quality"], maxRetries: 1 };

  assert.deepEqual(planSupervisorRecovery(mailbox, liveAgents, options), [
    {
      type: "normalize",
      task: "I#chief-name",
      from: "chief-quality",
      to: "root-master",
      state: "BLOCKED",
      reason: "chief-to-master",
    },
    {
      type: "normalize",
      task: "I#chief-role",
      from: "chief-build",
      to: "root-master",
      state: "WORKING",
      reason: "chief-to-master",
    },
    {
      type: "reassign",
      task: "I#label-only",
      from: "worker-z",
      to: "worker-y",
      state: "BLOCKED",
      reason: "blocked-report",
    },
  ]);

  const previous = process.env.ORCH_MASTER;
  try {
    process.env.ORCH_MASTER = "env-master";
    const chiefReport = [{ task: "I#chief-env", agent: "chief-memory", role: "chief", state: "READY" }];
    assert.deepEqual(planSupervisorRecovery(chiefReport, [], { chiefs: ["chief-memory"] }), [{
      type: "normalize",
      task: "I#chief-env",
      from: "chief-memory",
      to: "env-master",
      state: "READY",
      reason: "chief-to-master",
    }]);
    delete process.env.ORCH_MASTER;
    assert.equal(planSupervisorRecovery(chiefReport, [], { chiefs: ["chief-memory"] })[0].to, "master");
  } finally {
    if (previous === undefined) delete process.env.ORCH_MASTER;
    else process.env.ORCH_MASTER = previous;
  }
});

test("surfaces pending asks for master action without consuming the mailbox record", () => {
  const mailbox = [{
    task: "I#question",
    agent: "worker-a",
    state: "BLOCKED",
    pending_ask: { message_id: "ask-1", question: "Approve the retry?" },
    retry_count: 0,
  }];
  const before = JSON.stringify(mailbox);

  assert.deepEqual(planSupervisorRecovery(mailbox, [{ name: "worker-b" }], { maxRetries: 0 }), [{
    type: "pending-ask",
    task: "I#question",
    from: "worker-a",
    to: "master",
    question_id: "ask-1",
    question: "Approve the retry?",
    state: "BLOCKED",
    reason: "pending-ask",
  }]);
  assert.equal(JSON.stringify(mailbox), before);
});

test("reassigns recoverable reports deterministically from live-agent input order", () => {
  const mailbox = [
    { task: "I#9", state: "FAILED", agent: "worker-a", retry_count: 0 },
    { task: "I#2", state: "BLOCKED", agent: "worker-b", retry_count: 0 },
    { task: "I#2", state: "FAILED", agent: "worker-b", retry_count: 0 },
    { task: "I#5", state: "WORKING", agent: "worker-c" },
    { task: "I#1", state: "CLOSED", agent: "worker-d" },
    { task: "I#3", state: "DEVELOPMENT", agent: "worker-e" },
    { task: "I#4", state: "READY", agent: "worker-f" },
  ];
  const liveAgents = [
    { name: "master" },
    { name: "worker-a" },
    { name: "worker-x" },
    { name: "worker-y" },
    { label: "[CHIEF/BUILD] Leading", name: "worker-z" },
  ];
  const options = { master: "master", maxRetries: 1 };

  assert.deepEqual(planSupervisorRecovery(mailbox, liveAgents, options), [
    {
      type: "reassign",
      task: "I#2",
      from: "worker-b",
      to: "worker-a",
      state: "BLOCKED",
      reason: "blocked-report",
    },
    {
      type: "reassign",
      task: "I#9",
      from: "worker-a",
      to: "worker-x",
      state: "FAILED",
      reason: "failed-report",
    },
  ]);
});

test("bounds recovery by maxRetries and recorded launch counters", () => {
  const mailbox = [
    { task: "I#1", state: "BLOCKED", agent: "worker-a", retry_count: 1 },
    { task: "I#2", state: "FAILED", agent: "worker-b", retry_count: 0, usage: { agent_launches: 1 } },
    { task: "I#3", state: "BLOCKED", agent: "worker-c", retry_count: 0, usage: { agent_launches: 0 } },
    { task: "I#3", state: "FAILED", agent: "worker-c", retry_count: 0, usage: { agent_launches: 0 } },
    { task: "I#4", state: "FAILED", agent: "[CHIEF/BUILD]", role: "chief", retry_count: 1, usage: { agent_launches: 0 } },
  ];
  const liveAgents = [{ name: "worker-x" }];
  const options = { master: "master", maxRetries: 1 };

  assert.deepEqual(planSupervisorRecovery(mailbox, liveAgents, options), [{
    type: "reassign",
    task: "I#3",
    from: "worker-c",
    to: "worker-x",
    state: "BLOCKED",
    reason: "blocked-report",
  }]);
  assert.deepEqual(planSupervisorRecovery(mailbox, liveAgents, { ...options, maxRetries: 0 }), []);
});

test("defaults recovery to one retry and fails closed for an invalid retry limit", () => {
  const report = [{ task: "I#retry", state: "BLOCKED", agent: "worker-a", retry_count: 0 }];
  const liveAgents = [{ name: "worker-b" }];

  assert.equal(planSupervisorRecovery(report, liveAgents)[0].to, "worker-b");
  assert.deepEqual(planSupervisorRecovery(report, liveAgents, { maxRetries: "unbounded" }), []);
});
