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
  computeFrontier,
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

test("resume at budget exhaustion is budget-blocked and records no transition", () => {
  const state = createGraphState({
    runId: "run-resume-budget",
    budget: { maxTransitions: 1 },
    nodes: [{ id: "task", type: "task", status: "ready" }],
  });
  const paused = stepGraphState(state, { type: "pause", reason: "human review" }, { now: "2026-11-18T12:04:00.000Z" });
  assert.equal(paused.paused, true);
  assert.equal(paused.transition_count, 1);
  const blocked = stepGraphState(paused, { type: "resume" }, { now: "2026-11-18T12:05:00.000Z" });
  assert.equal(blocked.status, "blocked");
  assert.equal(blocked.budget_reason, "budget-exhausted");
  assert.equal(blocked.transition_count, 1);
  assert.deepEqual(blocked.transitions, paused.transitions);
  assert.equal(blocked.transitions.some((transition) => transition.action.type === "resume"), false);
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

function frontierGraph(extra = {}) {
  return createGraphState({
    runId: "run-frontier",
    nodes: [
      { id: "task:a", type: "task", ...(extra.a ?? {}) },
      { id: "task:b", type: "task", ...(extra.b ?? {}) },
      { id: "task:c", type: "task", ...(extra.c ?? {}) },
      { id: "task:d", type: "task", ...(extra.d ?? {}) },
      ...(extra.nodes ?? []),
    ],
    edges: [
      { id: "a-d", type: "waits-for", from: "task:a", to: "task:d" },
      ...(extra.edges ?? []),
    ],
  });
}

const FRONTIER_MISSION = {
  status: "active",
  expires_at: "2030-01-01T00:00:00.000Z",
  repositories: [{ name: "darkrei08/pi-herdr-orchestration" }],
  permitted_operations: ["commit_local"],
  protected_operations: [],
  issued_by: "master",
};
const FRONTIER_NOW = "2026-12-15T00:00:00.000Z";
const FRONTIER_REPO = "darkrei08/pi-herdr-orchestration";

test("frontier: independent pending nodes are ready, dependent waits, rerun is pure", () => {
  const graph = frontierGraph();
  const before = structuredClone({ graph });
  const inputs = { graph, mailboxEntries: [], now: FRONTIER_NOW };
  const first = computeFrontier(inputs);
  // task:a first by fan-out (task:d waits-for it), then id order.
  assert.deepEqual(first, {
    ready: ["task:a", "task:b", "task:c"],
    excluded: [{ id: "task:d", reason: "dependency-pending" }],
  });
  assert.deepEqual(computeFrontier(inputs), first);
  assert.deepEqual({ graph }, before);
});

test("frontier: completing the prerequisite via stepGraphState makes the dependent ready", () => {
  let graph = frontierGraph();
  graph = stepGraphState(graph, { type: "advance" }, { now: FRONTIER_NOW });
  graph = stepGraphState(graph, { type: "start", nodeId: "task:a" }, { now: FRONTIER_NOW });
  graph = stepGraphState(graph, { type: "complete", nodeId: "task:a" }, { now: FRONTIER_NOW });
  assert.deepEqual(computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW }), {
    ready: ["task:d"],
    excluded: [],
  });
});

test("frontier: failing a node blocks its dependent and leaves siblings untouched", () => {
  let graph = frontierGraph({
    nodes: [{ id: "task:e", type: "task" }],
    edges: [{ id: "c-e", type: "waits-for", from: "task:c", to: "task:e" }],
  });
  graph = stepGraphState(graph, { type: "fail", nodeId: "task:c", reason: "boom" }, { now: FRONTIER_NOW });
  const frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW });
  assert.deepEqual(frontier.ready, ["task:a", "task:b"]);
  assert.deepEqual(frontier.excluded, [
    { id: "task:c", reason: "blocked" },
    { id: "task:d", reason: "dependency-pending" },
    { id: "task:e", reason: "dependency-blocked" },
  ]);
});

test("frontier: live mailbox state or non-terminal pew_binding owns a pending node", () => {
  const graph = frontierGraph();
  const mailboxEntries = [
    { task: "a", state: "READY", pew_binding: { runId: "run-done", state: "completed" } },
    { task: "b", state: "WORKING" },
    { task: "c", state: "READY", pew_binding: { runId: "run-live", state: "running" } },
  ];
  assert.deepEqual(computeFrontier({ graph, mailboxEntries, now: FRONTIER_NOW }), {
    ready: ["task:a"],
    excluded: [
      { id: "task:b", reason: "owned" },
      { id: "task:c", reason: "owned" },
      { id: "task:d", reason: "dependency-pending" },
    ],
  });
});

test("frontier: mission gates produce per-node exclusions and never throw", () => {
  const graph = frontierGraph();
  const call = (overrides = {}) => computeFrontier({
    graph,
    mailboxEntries: [],
    mission: FRONTIER_MISSION,
    repository: FRONTIER_REPO,
    operation: "commit_local",
    now: FRONTIER_NOW,
    ...overrides,
  });
  assert.deepEqual(call().ready, ["task:a", "task:b", "task:c"]);

  const reasonFor = (frontier, id) => frontier.excluded.find((entry) => entry.id === id)?.reason;
  const expired = call({ mission: { ...FRONTIER_MISSION, expires_at: "2026-01-01T00:00:00.000Z" } });
  assert.deepEqual(expired.ready, []);
  assert.equal(reasonFor(expired, "task:a"), "mission-expired");
  assert.equal(reasonFor(expired, "task:b"), "mission-expired");

  const protectedMerge = call({
    mission: { ...FRONTIER_MISSION, permitted_operations: ["commit_local", "merge_to_main"], protected_operations: ["merge_to_main"] },
    operation: "merge_to_main",
  });
  assert.equal(reasonFor(protectedMerge, "task:a"), "mission-operation-protected");

  // merge_to_main/publish stay protected-equivalent even when listed only as permitted.
  assert.equal(reasonFor(call({ mission: { ...FRONTIER_MISSION, permitted_operations: ["publish"] }, operation: "publish" }), "task:a"), "mission-operation-protected");

  assert.equal(reasonFor(call({ repository: "darkrei08/other" }), "task:a"), "mission-repo-out-of-scope");
  assert.equal(reasonFor(call({ mission: null }), "task:a"), "mission-missing");
  assert.equal(reasonFor(call({ mission: { ...FRONTIER_MISSION, status: "revoked" } }), "task:a"), "mission-inactive");
  assert.equal(reasonFor(call({ operation: "delete_branch" }), "task:a"), "mission-operation-not-permitted");
});

test("frontier: priority ordering is criticality, fan-out, risk, id; invalid priority is 0", () => {
  const graph = createGraphState({
    runId: "run-frontier-priority",
    nodes: [
      { id: "task:invalid", type: "task", priority: { criticality: "3", risk: 99 } },
      { id: "task:low-risk", type: "task", priority: { criticality: 1, risk: 0 } },
      { id: "task:fanout", type: "task", priority: { criticality: 1, risk: 3 } },
      { id: "task:crit", type: "task", priority: { criticality: 99, risk: 1 } },
      { id: "task:crit-first", type: "task", priority: { criticality: 3, risk: 2 } },
      { id: "task:dep1", type: "task" },
      { id: "task:dep2", type: "task" },
      { id: "task:dep3", type: "task" },
    ],
    edges: [
      { id: "f1", type: "waits-for", from: "task:fanout", to: "task:dep1" },
      { id: "f2", type: "waits-for", from: "task:fanout", to: "task:dep2" },
      { id: "c1", type: "waits-for", from: "task:crit-first", to: "task:dep3" },
    ],
  });
  const frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW });
  // crit-first (crit3, fan-out1) before crit (crit clamped 3, fan-out0);
  // fanout (crit1, fan-out2) before low-risk (crit1, fan-out0, risk0) despite risk;
  // invalid counts as criticality 0.
  assert.deepEqual(frontier.ready, ["task:crit-first", "task:crit", "task:fanout", "task:low-risk", "task:invalid"]);
});

test("frontier: maxClaims slices ready without changing excluded", () => {
  const graph = frontierGraph();
  const full = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW });
  const sliced = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, maxClaims: 2 });
  assert.deepEqual(sliced.ready, full.ready.slice(0, 2));
  assert.deepEqual(sliced.excluded, full.excluded);
  const zero = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, maxClaims: 0 });
  assert.deepEqual(zero.ready, []);
  assert.deepEqual(zero.excluded, full.excluded);
  assert.deepEqual(computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, maxClaims: undefined }).ready, full.ready);
});

test("frontier: pending node with unresolved dependency blocker is deferred; recovery re-enters", () => {
  const graph = createGraphState({
    runId: "run-frontier-blocker",
    nodes: [
      { id: "task:p", type: "task" },
      { id: "task:a", type: "task" },
      { id: "task:b", type: "task" },
      { id: "task:d", type: "task" },
    ],
    edges: [{ id: "a-d", type: "waits-for", from: "task:a", to: "task:d" }],
  });
  const mailboxEntries = [{
    task: "a",
    state: "BLOCKED",
    blocker: {
      class: "test", summary: "waiting on p", scope: "ticket", owner: "agent",
      recovery: { kind: "dependency", ref: "task:p" }, decision_class: "autonomous",
      retry_eligible: true, recorded_at: FRONTIER_NOW,
    },
  }];
  const frontier = computeFrontier({ graph, mailboxEntries, now: FRONTIER_NOW });
  assert.deepEqual(frontier.ready, ["task:b", "task:p"]);
  assert.deepEqual(frontier.excluded, [
    { id: "task:a", reason: "deferred" },
    { id: "task:d", reason: "dependency-blocked" },
  ]);
  const recoveredGraph = structuredClone(graph);
  recoveredGraph.nodes.find((node) => node.id === "task:p").status = "completed";
  const recovered = computeFrontier({ graph: recoveredGraph, mailboxEntries, now: FRONTIER_NOW });
  assert.ok(recovered.ready.includes("task:a"), "a re-enters once its recovery prerequisite completes");
  assert.equal(recovered.excluded.some((entry) => entry.id === "task:a"), false);
});

test("frontier: blocked and failed nodes appear in excluded; expired mission lists every pending unit", () => {
  let graph = frontierGraph();
  graph = stepGraphState(graph, { type: "fail", nodeId: "task:c", reason: "boom", failure_class: "test" }, { now: FRONTIER_NOW });
  const failedNode = graph.nodes.find((node) => node.id === "task:c");
  assert.equal(failedNode.failure_class, "test");
  const frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW });
  assert.deepEqual(
    frontier.excluded.find((entry) => entry.id === "task:c"),
    { id: "task:c", reason: "blocked", blocker_class: "test" },
  );
  const allExcluded = computeFrontier({
    graph: frontierGraph(),
    mailboxEntries: [],
    mission: { ...FRONTIER_MISSION, expires_at: "2026-01-01T00:00:00.000Z" },
    repository: FRONTIER_REPO,
    operation: "commit_local",
    now: FRONTIER_NOW,
  });
  assert.deepEqual(allExcluded.ready, []);
  assert.deepEqual(allExcluded.excluded.map((entry) => entry.id).sort(), ["task:a", "task:b", "task:c", "task:d"]);
});

test("frontier cross-repo: external_waits_for is fail-closed without a completed snapshot", () => {
  const graph = createGraphState({
    runId: "run-frontier-crossrepo",
    nodes: [
      { id: "task:local", type: "task", external_waits_for: ["other/repo#task:x"] },
      { id: "task:plain", type: "task" },
    ],
  });
  const reasonFor = (frontier, id) => frontier.excluded.find((entry) => entry.id === id)?.reason;
  // (a) no externalNodes param at all -> unsatisfied
  let frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW });
  assert.equal(reasonFor(frontier, "task:local"), "dependency-pending-external");
  assert.ok(frontier.ready.includes("task:plain"), "fieldless node unaffected (e)");
  // (b) snapshot completed (and closed) satisfies
  frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, externalNodes: { "other/repo#task:x": "completed" } });
  assert.deepEqual(frontier.ready.sort(), ["task:local", "task:plain"]);
  frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, externalNodes: { "other/repo#task:x": "closed" } });
  assert.ok(frontier.ready.includes("task:local"));
  // (c) restricted set: ready/pending do not satisfy; malformed non-string neither
  for (const value of ["ready", "pending", 42, null]) {
    frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, externalNodes: { "other/repo#task:x": value } });
    assert.equal(reasonFor(frontier, "task:local"), "dependency-pending-external", `external status ${JSON.stringify(value)}`);
  }
  // host-form slug ref
  const hostGraph = createGraphState({
    runId: "run-frontier-crossrepo-host",
    nodes: [{ id: "task:local", type: "task", external_waits_for: ["github.com/other/repo#task:x"] }],
  });
  frontier = computeFrontier({ graph: hostGraph, mailboxEntries: [], now: FRONTIER_NOW, externalNodes: { "github.com/other/repo#task:x": "completed" } });
  assert.deepEqual(frontier.ready, ["task:local"]);
});

test("frontier cross-repo: repository mismatch excludes only when caller scopes by repository", () => {
  const graph = createGraphState({
    runId: "run-frontier-repo",
    nodes: [
      { id: "task:mine", type: "task", repository: "a/b" },
      { id: "task:plain", type: "task" },
    ],
  });
  const reasonFor = (frontier, id) => frontier.excluded.find((entry) => entry.id === id)?.reason;
  // (d) mismatch
  let frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, repository: "c/d" });
  assert.equal(reasonFor(frontier, "task:mine"), "repository-mismatch");
  assert.ok(frontier.ready.includes("task:plain"), "fieldless node is never repo-filtered (e)");
  // (d) match
  frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW, repository: "a/b" });
  assert.deepEqual(frontier.ready.sort(), ["task:mine", "task:plain"]);
  // omitted repository param -> no filtering (backcompat)
  frontier = computeFrontier({ graph, mailboxEntries: [], now: FRONTIER_NOW });
  assert.ok(frontier.ready.includes("task:mine"));
});

test("(f) normalizeNode rejects malformed repository and external_waits_for", () => {
  const withNode = (extra) => () => createGraphState({
    runId: "run-crossrepo-invalid",
    nodes: [{ id: "task:x", type: "task", ...extra }],
  });
  for (const repository of ["bad slug", "a/b/c/d", "/b", "a/", "noslash", "a#b/c", "owner/..", "../repo", "./repo", "https:/owner/repo", 42]) {
    assert.throws(withNode({ repository }), /repository/, `repository=${JSON.stringify(repository)}`);
  }
  for (const external_waits_for of ["other/repo#task:x", ["no-hash"], ["bad slug/repo#task:x"], ["other/repo#"], [42]]) {
    assert.throws(withNode({ external_waits_for }), /external_waits_for/, `external_waits_for=${JSON.stringify(external_waits_for)}`);
  }
  // valid host-form repository is accepted and cloned through
  const state = createGraphState({
    runId: "run-crossrepo-host",
    nodes: [{ id: "task:x", type: "task", repository: "github.com/a/b", external_waits_for: ["codeberg.org/o/r#task:y"] }],
  });
  assert.equal(state.nodes[0].repository, "github.com/a/b");
  assert.deepEqual(state.nodes[0].external_waits_for, ["codeberg.org/o/r#task:y"]);
});

test("buildGraphState preserves cross-repo fields on derived task nodes (GGA #403)", () => {
  const state = buildGraphState({
    runId: "run-crossrepo-build",
    mailbox: [{ task: "I#1", state: "WORKING", agent: "worker", repository: "a/b", external_waits_for: ["other/repo#task:x"] }],
  });
  const node = state.nodes.find((candidate) => candidate.id === "task:I#1");
  assert.equal(node.repository, "a/b");
  assert.deepEqual(node.external_waits_for, ["other/repo#task:x"]);
});

test("buildGraphState keeps cross-repo fields when a mailbox report omits them (GGA #403)", () => {
  const state = buildGraphState({
    runId: "run-crossrepo-merge",
    trajectory: [{ task: "I#1", state: "WORKING", agent: "worker", repository: "a/b", external_waits_for: ["other/repo#task:x"] }],
    mailbox: [{ task: "I#1", state: "READY", summary: "verified" }],
  });
  const node = state.nodes.find((candidate) => candidate.id === "task:I#1");
  assert.equal(node.repository, "a/b");
  assert.deepEqual(node.external_waits_for, ["other/repo#task:x"]);
});

test("graph fail: invalid failure_class is ignored and retry clears failure_class", () => {
  let graph = frontierGraph();
  graph = stepGraphState(graph, { type: "fail", nodeId: "task:b", reason: "boom", failure_class: "bogus" }, { now: FRONTIER_NOW });
  assert.equal(graph.nodes.find((node) => node.id === "task:b").failure_class, undefined);
  graph = stepGraphState(graph, { type: "fail", nodeId: "task:a", reason: "boom", failure_class: "quota" }, { now: FRONTIER_NOW });
  assert.equal(graph.nodes.find((node) => node.id === "task:a").failure_class, "quota");
  graph = stepGraphState(graph, { type: "retry", nodeId: "task:a" }, { now: FRONTIER_NOW });
  const retried = graph.nodes.find((node) => node.id === "task:a");
  assert.equal(retried.status, "pending");
  assert.equal(retried.failure_class, undefined);
});
