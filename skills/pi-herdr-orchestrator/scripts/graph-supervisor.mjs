import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { withLock } from "./lock.mjs";

export const GRAPH_VERSION = "repo-orchestrator/graph-supervisor/v1";
export const NODE_TYPES = Object.freeze([
  "run", "phase", "task", "agent", "worktree", "pr", "gate", "wait", "decision", "artifact",
]);
export const EDGE_TYPES = Object.freeze([
  "contains", "delegates", "runs-in", "checks", "waits-for", "reports", "retries", "produces",
]);
const NODE_STATUSES = new Set(["pending", "ready", "running", "waiting", "blocked", "paused", "completed", "failed", "closed"]);
const SATISFIED = new Set(["ready", "completed", "closed"]);
const BLOCKING = new Set(["blocked", "failed"]);
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
// Canonical repository slug (CAME-10): owner/repo or <host>/owner/repo;
// segments exclude separators/whitespace/#/colon and must not be . or ...
const REPOSITORY_SLUG = /^[^/\s#:]+\/[^/\s#:]+(\/[^/\s#:]+)?$/;
function repositorySlugValid(value) {
  return typeof value === "string" && REPOSITORY_SLUG.test(value)
    && !value.split("/").some((segment) => segment === "." || segment === "..");
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

// Canonical JSON with recursively sorted object keys: structural
// equality independent of key insertion order (ORCH-09 gate compare).
function canonical(value) {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item)).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError(`${label} must be an object`);
  }
  return value;
}

function identifier(value, label) {
  if (typeof value !== "string" || !value || value.length > 128 || /[\u0000-\u001f]/.test(value)) {
    throw new TypeError(`${label} must be a non-empty bounded identifier`);
  }
  return value;
}

function normalizeBudget(input = {}) {
  object(input, "budget");
  const budget = {};
  for (const key of ["maxTransitions", "maxRetries", "maxTokens", "maxWallMs"]) {
    if (input[key] === undefined) continue;
    if (!Number.isSafeInteger(input[key]) || input[key] < 0) {
      throw new TypeError(`budget.${key} must be a non-negative safe integer`);
    }
    budget[key] = input[key];
  }
  return budget;
}

function normalizeNode(input) {
  object(input, "node");
  const node = clone(input);
  identifier(node.id, "node.id");
  if (!NODE_TYPES.includes(node.type)) throw new TypeError(`node.type must be one of ${NODE_TYPES.join(", ")}`);
  node.status ??= "pending";
  if (!NODE_STATUSES.has(node.status)) throw new TypeError(`invalid node status: ${node.status}`);
  if (node.repository !== undefined && !repositorySlugValid(node.repository)) {
    throw new TypeError(`node.repository must be a canonical slug (owner/repo or <host>/owner/repo): ${node.repository}`);
  }
  if (node.external_waits_for !== undefined) {
    if (!Array.isArray(node.external_waits_for)) throw new TypeError("node.external_waits_for must be an array of <slug>#<nodeId> refs");
    for (const ref of node.external_waits_for) {
      const hash = typeof ref === "string" ? ref.indexOf("#") : -1;
      if (hash < 0 || !repositorySlugValid(ref.slice(0, hash))) {
        throw new TypeError(`node.external_waits_for entries must be <slug>#<nodeId> refs: ${ref}`);
      }
      identifier(ref.slice(hash + 1), "node.external_waits_for nodeId");
    }
  }
  return node;
}

function normalizeEdge(input, nodeIds) {
  object(input, "edge");
  const edge = clone(input);
  identifier(edge.id, "edge.id");
  if (!EDGE_TYPES.includes(edge.type)) throw new TypeError(`edge.type must be one of ${EDGE_TYPES.join(", ")}`);
  identifier(edge.from, "edge.from");
  identifier(edge.to, "edge.to");
  if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) {
    throw new TypeError(`edge endpoints must reference graph nodes: ${edge.id}`);
  }
  return edge;
}

function normalizeState(input) {
  object(input, "graph state");
  if (input.version !== GRAPH_VERSION) throw new TypeError(`graph version must be ${GRAPH_VERSION}`);
  identifier(input.run_id, "run_id");
  if (!Array.isArray(input.nodes) || !Array.isArray(input.edges)) throw new TypeError("graph nodes and edges must be arrays");
  const nodes = input.nodes.map(normalizeNode);
  const nodeIds = new Set();
  for (const node of nodes) {
    if (nodeIds.has(node.id)) throw new TypeError(`duplicate graph node: ${node.id}`);
    nodeIds.add(node.id);
  }
  const edges = input.edges.map((edge) => normalizeEdge(edge, nodeIds));
  const edgeIds = new Set();
  for (const edge of edges) {
    if (edgeIds.has(edge.id)) throw new TypeError(`duplicate graph edge: ${edge.id}`);
    edgeIds.add(edge.id);
  }
  const state = clone(input);
  state.budget = normalizeBudget(input.budget);
  state.nodes = nodes;
  state.edges = edges;
  state.paused = Boolean(input.paused);
  state.transition_count ??= 0;
  state.revision ??= 0;
  state.transitions ??= [];
  if (!Number.isSafeInteger(state.transition_count) || state.transition_count < 0) throw new TypeError("transition_count must be a non-negative safe integer");
  if (!Number.isSafeInteger(state.revision) || state.revision < 0) throw new TypeError("revision must be a non-negative safe integer");
  if (!Array.isArray(state.transitions)) throw new TypeError("transitions must be an array");
  const transitionIndexes = new Set();
  for (const transition of state.transitions) {
    if (!Number.isSafeInteger(transition?.index) || transition.index < 1) throw new TypeError("transition.index must be a positive safe integer");
    if (transitionIndexes.has(transition.index)) throw new TypeError(`duplicate transition index: ${transition.index}`);
    transitionIndexes.add(transition.index);
  }
  return state;
}

export function normalizeGraphInput(input) {
  return normalizeState(input);
}

function graphStatus(value) {
  const status = String(value ?? "pending").toLowerCase();
  return ({
    assigned: "pending",
    pending: "pending",
    working: "running",
    development: "running",
    running: "running",
    ready: "ready",
    blocked: "blocked",
    failed: "failed",
    closed: "closed",
    completed: "completed",
  })[status] ?? "pending";
}

function sourceNodes(source, sourceName) {
  const records = Array.isArray(source) ? source : source?.nodes ?? [];
  return records.map((record) => {
    const value = record?.node && typeof record.node === "object" ? record.node : record;
    if (value?.type && NODE_TYPES.includes(value.type) && value.id) return { ...clone(value), source: sourceName };
    if (!value?.task) return null;
    return {
      id: `task:${value.task}`,
      type: "task",
      status: graphStatus(value.state ?? value.lifecycle),
      title: value.title ?? value.task,
      summary: typeof value.summary === "string" ? value.summary.slice(0, 512) : undefined,
      agent: value.agent,
      repository: value.repository,
      external_waits_for: value.external_waits_for,
      source: sourceName,
      updated_at: value.updated_at,
    };
  }).filter(Boolean);
}

function sourceEdges(source) {
  return (Array.isArray(source) ? [] : source?.edges ?? []).map(clone);
}

export function buildGraphState({ runId, budget, trajectory = [], mailbox = [], edges = [] }, options = {}) {
  const records = new Map();
  for (const node of sourceNodes(trajectory, "trajectory")) records.set(node.id, node);
  for (const node of sourceNodes(mailbox, "mailbox")) {
    // A mailbox report that omits cross-repo fields must not silently drop
    // the gates a trajectory node already declared (GGA #403).
    const previous = records.get(node.id);
    if (previous) {
      node.repository ??= previous.repository;
      node.external_waits_for ??= previous.external_waits_for;
    }
    records.set(node.id, node);
  }
  if (![...records.values()].some((node) => node.type === "run")) {
    records.set(`run:${runId}`, { id: `run:${runId}`, type: "run", status: "running", source: "derived" });
  }
  return createGraphState({
    runId,
    budget,
    nodes: [...records.values()],
    edges: [...sourceEdges(trajectory), ...sourceEdges(mailbox), ...clone(edges)],
  }, options);
}

export function createGraphState(specification, { now = new Date().toISOString() } = {}) {
  object(specification, "graph specification");
  const runId = specification.runId ?? specification.run_id;
  if (typeof runId !== "string" || !RUN_ID.test(runId)) throw new TypeError(`invalid run identifier: ${runId}`);
  const nodes = (specification.nodes ?? []).map(normalizeNode);
  const nodeIds = new Set(nodes.map((node) => node.id));
  if (nodeIds.size !== nodes.length) throw new TypeError("duplicate graph node");
  const edges = (specification.edges ?? []).map((edge) => normalizeEdge(edge, nodeIds));
  const edgeIds = new Set(edges.map((edge) => edge.id));
  if (edgeIds.size !== edges.length) throw new TypeError("duplicate graph edge");
  const state = {
    version: GRAPH_VERSION,
    run_id: runId,
    status: "running",
    budget: normalizeBudget(specification.budget),
    paused: false,
    transition_count: 0,
    revision: 0,
    created_at: now,
    updated_at: now,
    nodes,
    edges,
    transitions: [],
  };
  return normalizeState(state);
}

export function planGraph(input) {
  const state = normalizeState(input);
  const nodes = new Map(state.nodes.map((node) => [node.id, node]));
  const dependencies = new Map();
  for (const edge of state.edges) {
    if (edge.type !== "waits-for") continue;
    const list = dependencies.get(edge.to) ?? [];
    list.push(edge.from);
    dependencies.set(edge.to, list);
  }
  const ready = [];
  const blocked = [];
  const pending = [];
  for (const node of state.nodes) {
    if (node.status !== "pending") continue;
    const dependencyIds = dependencies.get(node.id) ?? [];
    const dependencyNodes = dependencyIds.map((id) => nodes.get(id));
    if (dependencyNodes.some((dependency) => BLOCKING.has(dependency.status))) blocked.push(node.id);
    else if (dependencyNodes.every((dependency) => SATISFIED.has(dependency.status))) ready.push(node.id);
    else pending.push(node.id);
  }
  return { ready, blocked, pending };
}

const FRONTIER_SATISFIED = new Set(["completed", "closed"]);
const FRONTIER_ACTIVE_STATES = new Set(["ASSIGNED", "WORKING", "DEVELOPMENT"]);
const FRONTIER_PEW_TERMINAL = new Set(["completed", "failed", "stopped", "interrupted", "cancelled"]);
const FRONTIER_ALWAYS_PROTECTED = new Set(["merge_to_main", "publish"]);
export const BLOCKER_CLASSES = Object.freeze(["test", "review", "quota", "provider", "workflow", "mission-config", "operator", "unknown"]);
const BLOCKER_CLASS_SET = new Set(BLOCKER_CLASSES);

function frontierPriority(value) {
  return Number.isInteger(value) ? Math.min(3, Math.max(0, value)) : 0;
}

function frontierTimeMs(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") return Date.parse(value);
  return Number.NaN;
}

function frontierNames(values) {
  if (!Array.isArray(values)) return [];
  return values.map((value) => (typeof value === "string" ? value : value?.name ?? value?.slug)).filter((value) => typeof value === "string");
}

// Pure derived advice for pending nodes only; never authorization (CAME-02
// assertMissionScope at bind stays the enforcer). planGraph is untouched:
// its SATISFIED includes graph "ready", frontier requires completed/closed.
export function computeFrontier({ graph, mailboxEntries = [], mission, repository, operation, now, maxClaims, externalNodes } = {}) {
  const state = normalizeState(graph);
  const nodes = new Map(state.nodes.map((node) => [node.id, node]));
  const dependencies = new Map();
  const fanOut = new Map();
  for (const edge of state.edges) {
    if (edge.type !== "waits-for") continue;
    const list = dependencies.get(edge.to) ?? [];
    list.push(edge.from);
    dependencies.set(edge.to, list);
    fanOut.set(edge.from, (fanOut.get(edge.from) ?? 0) + 1);
  }
  const owned = new Set();
  const entryByNodeId = new Map();
  for (const entry of supervisorReports(mailboxEntries)) {
    if (!entry || typeof entry !== "object") continue;
    for (const candidate of [entry.task, entry.id]) {
      if (typeof candidate !== "string" || !candidate) continue;
      entryByNodeId.set(candidate, entry);
      entryByNodeId.set(`task:${candidate}`, entry);
    }
  }
  for (const entry of supervisorReports(mailboxEntries)) {
    if (!entry || typeof entry !== "object") continue;
    const binding = entry.pew_binding && typeof entry.pew_binding === "object" ? entry.pew_binding : null;
    const liveBinding = binding !== null && !FRONTIER_PEW_TERMINAL.has(String(binding.state ?? "").toLowerCase());
    if (!FRONTIER_ACTIVE_STATES.has(String(entry.state ?? "").toUpperCase()) && !liveBinding) continue;
    for (const candidate of [entry.task, entry.id]) {
      if (typeof candidate !== "string" || !candidate) continue;
      owned.add(candidate);
      owned.add(`task:${candidate}`);
    }
  }
  let missionReason = null;
  if (mission !== undefined) {
    const expiresMs = mission && typeof mission === "object" ? frontierTimeMs(mission.expires_at) : Number.NaN;
    const invalid = !mission || typeof mission !== "object" || Array.isArray(mission)
      || typeof mission.status !== "string" || !mission.status
      || !Number.isFinite(expiresMs)
      || !Array.isArray(mission.repositories) || !Array.isArray(mission.permitted_operations)
      || (mission.protected_operations !== undefined && !Array.isArray(mission.protected_operations));
    if (invalid) missionReason = "mission-missing";
    else if (mission.status !== "active") missionReason = "mission-inactive";
    else if ((Number.isFinite(frontierTimeMs(now)) ? frontierTimeMs(now) : Date.now()) >= expiresMs) missionReason = "mission-expired";
    else if (repository !== undefined && !frontierNames(mission.repositories).includes(repository)) missionReason = "mission-repo-out-of-scope";
    else if (operation !== undefined && (FRONTIER_ALWAYS_PROTECTED.has(operation) || frontierNames(mission.protected_operations ?? []).includes(operation))) missionReason = "mission-operation-protected";
    else if (operation !== undefined && !frontierNames(mission.permitted_operations).includes(operation)) missionReason = "mission-operation-not-permitted";
  }
  // A pending node carrying an unresolved blocker (mailbox entry first,
  // node.blocker second) is deferred; dependents read it as dependency-blocked.
  const validBlocker = (value) => value && typeof value === "object" && BLOCKER_CLASS_SET.has(value.class) ? value : null;
  const blockerFor = (node) => validBlocker(entryByNodeId.get(node.id)?.blocker) ?? validBlocker(node.blocker);
  const blockerResolved = (blocker, entry) => {
    const kind = blocker?.recovery?.kind;
    if (kind === "dependency") {
      const ref = typeof blocker.recovery.ref === "string" ? blocker.recovery.ref : "";
      const target = nodes.get(ref) ?? nodes.get(`task:${ref}`);
      return Boolean(target) && FRONTIER_SATISFIED.has(target.status);
    }
    if (kind === "mission") return missionReason === null;
    if (kind === "operator-decision") return !(entry?.pending_ask);
    return false;
  };
  const deferredIds = new Set();
  for (const node of state.nodes) {
    if (node.status !== "pending") continue;
    const blocker = blockerFor(node);
    if (blocker && !blockerResolved(blocker, entryByNodeId.get(node.id))) deferredIds.add(node.id);
  }
  const readyNodes = [];
  const excluded = [];
  for (const node of state.nodes) {
    if (BLOCKING.has(node.status)) {
      const blockerClass = blockerFor(node)?.class ?? (BLOCKER_CLASS_SET.has(node.failure_class) ? node.failure_class : null);
      excluded.push({ id: node.id, reason: "blocked", ...(blockerClass ? { blocker_class: blockerClass } : {}) });
      continue;
    }
    if (node.status !== "pending") continue;
    const dependencyNodes = (dependencies.get(node.id) ?? []).map((id) => nodes.get(id));
    if (dependencyNodes.some((dependency) => dependency && (BLOCKING.has(dependency.status) || deferredIds.has(dependency.id)))) excluded.push({ id: node.id, reason: "dependency-blocked" });
    else if (!dependencyNodes.every((dependency) => dependency && FRONTIER_SATISFIED.has(dependency.status))) excluded.push({ id: node.id, reason: "dependency-pending" });
    else if (owned.has(node.id)) excluded.push({ id: node.id, reason: "owned" });
    else if (deferredIds.has(node.id)) excluded.push({ id: node.id, reason: "deferred" });
    else if (missionReason) excluded.push({ id: node.id, reason: missionReason });
    // Cross-repo gates (CAME-10) come after the existing precedence above:
    // blocked/deferred/owned/mission exclusions keep their reason.
    else if (repository !== undefined && node.repository !== undefined && node.repository !== repository) excluded.push({ id: node.id, reason: "repository-mismatch" });
    else if (Array.isArray(node.external_waits_for) && node.external_waits_for.some((ref) => !FRONTIER_SATISFIED.has(externalNodes?.[ref]))) excluded.push({ id: node.id, reason: "dependency-pending-external" });
    else readyNodes.push(node);
  }
  readyNodes.sort((left, right) => {
    const byCriticality = frontierPriority(right.priority?.criticality) - frontierPriority(left.priority?.criticality);
    if (byCriticality !== 0) return byCriticality;
    const byFanOut = (fanOut.get(right.id) ?? 0) - (fanOut.get(left.id) ?? 0);
    if (byFanOut !== 0) return byFanOut;
    const byRisk = frontierPriority(left.priority?.risk) - frontierPriority(right.priority?.risk);
    if (byRisk !== 0) return byRisk;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });
  const ready = readyNodes.map((node) => node.id);
  return { ready: Number.isSafeInteger(maxClaims) && maxClaims >= 0 ? ready.slice(0, maxClaims) : ready, excluded };
}

function nodeFor(state, nodeId) {
  identifier(nodeId, "action.nodeId");
  const node = state.nodes.find((candidate) => candidate.id === nodeId);
  if (!node) throw new Error(`graph node not found: ${nodeId}`);
  return node;
}

function transitionAction(action) {
  return Object.fromEntries(Object.entries(action)
    .filter(([key]) => ["type", "nodeId", "status", "reason", "satisfied", "failure_class"].includes(key))
    .map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 512) : value]));
}

function budgetBlocked(state, now) {
  const next = clone(state);
  next.status = "blocked";
  next.paused = false;
  next.budget_reason = "budget-exhausted";
  next.updated_at = now;
  return next;
}

function setRunStatus(state) {
  if (state.paused || state.status === "blocked") return;
  const terminal = new Set(["completed", "closed", "failed"]);
  if (state.nodes.length > 0 && state.nodes.every((node) => terminal.has(node.status))) state.status = "completed";
  else state.status = "running";
}

function recordTransition(state, action, now, changes) {
  const next = clone(state);
  next.transition_count += 1;
  next.revision += 1;
  next.updated_at = now;
  next.transitions.push({
    index: next.transition_count,
    at: now,
    action: transitionAction(action),
    changes,
  });
  setRunStatus(next);
  return next;
}

export function stepGraphState(input, action, { now = new Date().toISOString() } = {}) {
  const state = normalizeState(input);
  object(action, "action");
  identifier(action.type, "action.type");
  if (state.paused && action.type !== "resume") return state;
  if (Number.isSafeInteger(state.budget.maxTransitions)
    && state.transition_count >= state.budget.maxTransitions) {
    return budgetBlocked(state, now);
  }

  if (action.type === "pause") {
    const next = clone(state);
    next.paused = true;
    next.status = "paused";
    next.pause_reason = typeof action.reason === "string" ? action.reason.slice(0, 512) : "human checkpoint";
    return recordTransition(next, action, now, [{ field: "status", from: state.status, to: "paused" }]);
  }
  if (action.type === "resume") {
    const next = clone(state);
    next.paused = false;
    next.pause_reason = undefined;
    next.status = "running";
    return recordTransition(next, action, now, [{ field: "status", from: state.status, to: "running" }]);
  }

  if (action.type === "advance") {
    const next = clone(state);
    const plan = planGraph(state);
    const changes = [];
    for (const nodeId of plan.ready) {
      const node = next.nodes.find((candidate) => candidate.id === nodeId);
      node.status = "ready";
      changes.push({ node_id: nodeId, from: "pending", to: "ready" });
    }
    for (const nodeId of plan.blocked) {
      const node = next.nodes.find((candidate) => candidate.id === nodeId);
      node.status = "blocked";
      node.blocked_reason = "dependency-blocked";
      changes.push({ node_id: nodeId, from: "pending", to: "blocked" });
    }
    return recordTransition(next, action, now, changes);
  }

  const node = nodeFor(state, action.nodeId);
  const next = clone(state);
  const nextNode = next.nodes.find((candidate) => candidate.id === node.id);
  let to = nextNode.status;
  if (action.type === "start") {
    if (node.status !== "ready") throw new Error(`node is not ready: ${node.id}`);
    to = "running";
  } else if (action.type === "complete") {
    if (!["running", "waiting", "ready"].includes(node.status)) throw new Error(`node cannot complete: ${node.id}`);
    to = action.status ?? "completed";
    if (!["completed", "closed"].includes(to)) throw new Error("complete status must be completed or closed");
  } else if (action.type === "wait") {
    if (!["pending", "ready", "running"].includes(node.status)) throw new Error(`node cannot wait: ${node.id}`);
    to = "waiting";
  } else if (action.type === "fail") {
    // A branch that ended without a terminal report has a cause to record, so
    // failure is a transition, not a missing mailbox entry.
    if (!["pending", "ready", "running", "waiting"].includes(node.status)) throw new Error(`node cannot fail: ${node.id}`);
    to = "failed";
    nextNode.failure_reason = typeof action.reason === "string" ? action.reason.slice(0, 512) : "unreported";
    if (BLOCKER_CLASS_SET.has(action.failure_class)) nextNode.failure_class = action.failure_class;
  } else if (action.type === "poll") {
    if (node.status !== "waiting") throw new Error(`node is not waiting: ${node.id}`);
    to = action.satisfied ? "completed" : "waiting";
  } else if (action.type === "retry") {
    if (!["failed", "blocked"].includes(node.status)) throw new Error(`node cannot retry: ${node.id}`);
    const retries = Number(node.retry_count ?? 0);
    if (Number.isSafeInteger(state.budget.maxRetries) && retries >= state.budget.maxRetries) {
      return budgetBlocked(state, now);
    }
    to = "pending";
    nextNode.retry_count = retries + 1;
    delete nextNode.failure_reason;
    delete nextNode.failure_class;
  } else {
    throw new Error(`unsupported graph action: ${action.type}`);
  }
  nextNode.status = to;
  return recordTransition(next, action, now, [{ node_id: node.id, from: node.status, to }]);
}

export function projectHerdrState(input, liveAgents = []) {
  const state = normalizeState(input);
  const agents = Array.isArray(liveAgents) ? liveAgents : [];
  return state.nodes
    .filter((node) => node.type === "task" && typeof (node.agent ?? node.agent_id) === "string")
    .map((node) => {
      const agent = node.agent ?? node.agent_id;
      const herdr = agents.find((candidate) => (candidate.name ?? candidate.agent) === agent) ?? null;
      const lifecycle = ["ready", "running", "blocked", "failed", "closed"].includes(node.status)
        ? node.status
        : node.status === "completed" ? "closed" : "pending";
      return {
        node_id: node.id,
        agent,
        label: `[${node.status.toUpperCase()}] ${node.title ?? node.id}`,
        lifecycle,
        herdr: herdr ? clone(herdr) : null,
      };
    });
}

function graphFile(directory) {
  return join(directory, "graph.json");
}

export function loadGraphState(directory) {
  const file = graphFile(directory);
  if (!existsSync(file)) return null;
  return normalizeState(JSON.parse(readFileSync(file, "utf8")));
}

export function saveGraphState(directory, state) {
  const normalized = normalizeState(state);
  mkdirSync(directory, { recursive: true });
  const file = graphFile(directory);
  return withLock(file, () => {
    // Consistency gate (ORCH-09 mode 10b): derive persisted transitions
    // BEFORE touching graph.json from BOTH durable copies — events.jsonl
    // AND the current graph.json. A crash between the graph rename and
    // the events append leaves the newest transition only in graph.json;
    // checking the log alone would let a stale writer pass and overwrite
    // it permanently. A writer colliding by index with a different
    // payload, or holding a strict-prefix (shorter) history, is refused.
    // Comparison is canonical (recursively key-sorted JSON).
    const eventsFile = join(directory, "events.jsonl");
    // A crash mid-append can leave one truncated trailing line: the
    // file does NOT end with "\n" and the last segment is unparseable.
    // Parse tolerantly only in that shape, and backfill the missing
    // transition from graph.json below. An unparseable line in a
    // newline-terminated file is corruption, not a crash shape: throw
    // (fail closed) instead of rewriting/deleting it. Corruption in a
    // non-final line throws for the same reason.
    const rawContent = existsSync(eventsFile) ? readFileSync(eventsFile, "utf8") : "";
    const endsWithNewline = rawContent.endsWith("\n");
    const rawLines = rawContent ? rawContent.split("\n").filter(Boolean) : [];
    const existingEvents = [];
    let droppedTruncatedTail = false;
    for (const [position, line] of rawLines.entries()) {
      try {
        existingEvents.push(JSON.parse(line));
      } catch (error) {
        if (position === rawLines.length - 1 && !endsWithNewline) { droppedTruncatedTail = true; break; }
        throw error;
      }
    }
    // Fail closed on any duplicate index in the persisted log: a Map
    // built by index would silently keep only the last payload and let
    // two conflicting transitions at one index pass the gate.
    const persistedByIndex = new Map();
    for (const event of existingEvents) {
      if (persistedByIndex.has(event.index)) {
        throw new Error(`saveGraphState refused: events.jsonl has duplicate transition index ${event.index} (corrupt log)`);
      }
      persistedByIndex.set(event.index, canonical(event));
    }
    let persistedLength = existingEvents.length;
    if (existsSync(file)) {
      const current = loadGraphState(directory);
      for (const event of current?.transitions ?? []) {
        const known = persistedByIndex.get(event.index);
        if (known !== undefined && known !== canonical(event)) {
          throw new Error(`saveGraphState refused: graph.json and events.jsonl diverge at transition index ${event.index}`);
        }
        persistedByIndex.set(event.index, canonical(event));
      }
      persistedLength = Math.max(persistedLength, persistedByIndex.size);
    }
    for (const event of normalized.transitions) {
      const persisted = persistedByIndex.get(event.index);
      if (persisted !== undefined && persisted !== canonical(event)) {
        throw new Error(`saveGraphState refused: transition index ${event.index} already persisted with a different payload (stale or divergent writer)`);
      }
    }
    // Retention: the new state must contain EVERY persisted index.
    // Without this, a same-length state like [1,3] over persisted [1,2]
    // would pass the collision/prefix checks and silently drop 2.
    const retained = new Set(normalized.transitions.map((event) => event.index));
    for (const index of persistedByIndex.keys()) {
      if (!retained.has(index)) {
        throw new Error(`saveGraphState refused: state drops persisted transition index ${index} (stale or divergent writer)`);
      }
    }
    if (persistedLength > 0 && normalized.transitions.length < persistedLength) {
      const ordered = [...persistedByIndex.entries()].sort((a, b) => a[0] - b[0]);
      const isPrefix = normalized.transitions.every((event, position) => ordered[position]?.[1] === canonical(event));
      if (isPrefix) {
        throw new Error(`saveGraphState refused: state has ${normalized.transitions.length} transitions but persisted history has ${persistedLength} (stale writer)`);
      }
    }
    const temporary = `${file}.${process.pid}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, `${JSON.stringify(normalized, null, 2)}\n`, { flag: "wx" });
      renameSync(temporary, file);
    } finally {
      if (existsSync(temporary)) unlinkSync(temporary);
    }
    if (normalized.transitions.length > 0) {
      // Backfill every missing transition, not only the last: a crash
      // between the graph.json rename above and the events append would
      // otherwise lose transitions permanently (ORCH-09 mode 10b).
      const seen = new Set(existingEvents.map((candidate) => candidate.index));
      const missing = normalized.transitions.filter((event) => !seen.has(event.index));
      if (missing.length > 0 || droppedTruncatedTail) {
        // Rewrite the whole log from the union (persisted + new) so a
        // dropped truncated tail cannot leave a partial line that the
        // next append would glue onto.
        const byIndex = new Map(existingEvents.map((event) => [event.index, event]));
        for (const event of normalized.transitions) if (!byIndex.has(event.index)) byIndex.set(event.index, event);
        const ordered = [...byIndex.values()].sort((a, b) => a.index - b.index);
        writeFileSync(eventsFile, ordered.map((event) => `${JSON.stringify(event)}\n`).join(""));
      }
    }
    return normalized;
  });
}

export const persistGraphState = saveGraphState;

const RECOVERABLE_REPORT_STATES = new Set(["BLOCKED", "FAILED"]);

function supervisorReports(mailbox) {
  if (Array.isArray(mailbox)) return mailbox;
  if (mailbox && typeof mailbox === "object") {
    const reports = mailbox.reports ?? mailbox.entries;
    if (Array.isArray(reports)) return reports;
  }
  return [];
}

function supervisorReportId(entry) {
  const id = entry?.task ?? entry?.id ?? entry?.report_id;
  return typeof id === "string" && id ? id : null;
}

function recoveryIdentities(values) {
  if (!Array.isArray(values)) return new Set();
  return new Set(values.map((candidate) => {
    if (typeof candidate === "string") return candidate;
    if (!candidate || typeof candidate !== "object") return null;
    const name = candidate.name ?? candidate.agent ?? candidate.id;
    return typeof name === "string" && name ? name : null;
  }).filter(Boolean));
}

function isChiefReport(entry, chiefs) {
  return typeof entry?.agent === "string" && chiefs.has(entry.agent);
}

function resolveRecoveryMaster(options) {
  return String(options?.master ?? process.env.ORCH_MASTER ?? "master");
}

function recoveryAgents(liveAgents) {
  return [...recoveryIdentities(liveAgents)];
}

function resolveRecoveryRetries(options) {
  if (options?.maxRetries === undefined) return 1;
  return Number.isSafeInteger(options.maxRetries) && options.maxRetries >= 0 ? options.maxRetries : null;
}

// Both counters describe already-consumed attempts; the larger one prevents a
// stale or missing retry_count from unlocking another launch.
function consumedRecoveryAttempts(entry) {
  let consumed = 0;
  for (const value of [entry.retry_count, entry.usage?.agent_launches]) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      consumed = Math.max(consumed, value);
    }
  }
  return consumed;
}

function recoveryBudgetAvailable(entry, maxRetries) {
  return maxRetries !== null && consumedRecoveryAttempts(entry) < maxRetries;
}

function pendingAskAction(entry, task, master) {
  const ask = entry.pending_ask;
  if (!ask || typeof ask !== "object") return null;
  const questionId = ask.message_id ?? ask.question_id;
  if (typeof questionId !== "string" || !questionId || typeof ask.question !== "string" || !ask.question) return null;
  return {
    type: "pending-ask",
    task,
    from: entry.agent,
    to: master,
    question_id: questionId,
    question: ask.question,
    state: entry.state,
    reason: "pending-ask",
  };
}

export function planSupervisorRecovery(mailbox, liveAgents = [], options = {}) {
  const master = resolveRecoveryMaster(options);
  const chiefs = recoveryIdentities(options.chiefs);
  const candidates = recoveryAgents(liveAgents).filter((name) => name !== master && !chiefs.has(name));
  const maxRetries = resolveRecoveryRetries(options);
  const emitted = new Set();
  const actions = [];
  const reports = supervisorReports(mailbox)
    .map((entry, index) => ({ entry, index, id: supervisorReportId(entry) }))
    .filter(({ entry, id }) => id && entry && typeof entry === "object")
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : a.index - b.index));

  for (const { entry, id } of reports) {
    if (emitted.has(id)) continue;
    const agent = typeof entry.agent === "string" ? entry.agent : null;
    if (!agent) continue;

    const pendingAsk = pendingAskAction(entry, id, master);
    if (pendingAsk) {
      actions.push(pendingAsk);
      emitted.add(id);
      continue;
    }
    if (isChiefReport(entry, chiefs)) {
      if (agent !== master) {
        actions.push({
          type: "normalize",
          task: id,
          from: agent,
          to: master,
          state: entry.state,
          reason: "chief-to-master",
        });
        emitted.add(id);
      }
      continue;
    }
    if (agent === master || !RECOVERABLE_REPORT_STATES.has(entry.state) || !recoveryBudgetAvailable(entry, maxRetries)) continue;

    const target = candidates.find((name) => name !== agent);
    if (!target) continue;
    actions.push({
      type: "reassign",
      task: id,
      from: agent,
      to: target,
      state: entry.state,
      reason: entry.state === "FAILED" ? "failed-report" : "blocked-report",
    });
    emitted.add(id);
  }
  return actions;
}
