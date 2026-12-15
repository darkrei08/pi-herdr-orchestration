// Loop policy: turns one blocking finding into at most one bounded retry.
// Pure by design: the graph, the mailbox reports and the policy are inputs, so
// the same records always produce the same plan. Nothing here writes, launches
// an agent, or touches the filesystem.
import { createHash } from "node:crypto";

export const LOOP_VERSION = "repo-orchestrator/loop/v1";
export const DEFAULT_MAX_ROUNDS = 3;
export const MAX_REPLAY_CHECKS = 20;
const MAX_STATEMENT = 280;
const BLOCKING = new Set(["FAIL", "BLOCKED"]);
const RETRYABLE_NODE = new Set(["failed", "blocked"]);
const ADVANCED_NODE = new Set(["pending", "ready", "running", "waiting"]);

const DECISIONS = Object.freeze(["closed", "human", "budget", "pass", "blocked", "stalled", "cap", "retry", "replay", "wait"]);
const LESSON_STATUSES = new Set(["PERSISTED", "NOT RUN", "BLOCKED"]);

export const LOOP_SCHEMA = Object.freeze({
  version: LOOP_VERSION,
  decisions: DECISIONS,
  record: Object.freeze([
    "v", "run", "task", "node_id", "round", "max_rounds", "decision",
    "entry", "replay", "reexecute", "lessons", "exit", "usage", "created_at",
  ]),
});

function bounded(value, max) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function amount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

// A finding is blocking or it does not enter the loop: style-only,
// informational and pre-existing findings are review noise.
export function normalizeFinding(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (input.severity !== undefined && input.severity !== "blocking") return null;
  const statement = bounded(input.statement, MAX_STATEMENT);
  if (!statement) return null;
  const line = Number.isSafeInteger(input.line) && input.line >= 0 ? input.line : null;
  return {
    severity: "blocking",
    check: bounded(input.check, 64) || null,
    file: bounded(input.file, 256) || null,
    line,
    rule: bounded(input.rule, 64) || null,
    statement,
    provider: bounded(input.provider, 32) || null,
  };
}

export function findingId(finding) {
  const canonical = {
    check: finding?.check ?? null,
    file: finding?.file ?? null,
    line: finding?.line ?? null,
    rule: finding?.rule ?? null,
    statement: finding?.statement ?? "",
    provider: finding?.provider ?? null,
  };
  return `sha256:${createHash("sha256").update(JSON.stringify(canonical)).digest("hex")}`;
}

function identified(input) {
  const finding = normalizeFinding(input);
  return finding ? { ...finding, id: findingId(finding) } : null;
}

function suppliedFindings(policy) {
  return (Array.isArray(policy.findings) ? policy.findings : []).map(identified).filter(Boolean);
}

function reviewFindings(entry) {
  const review = entry?.evidence_binding?.review;
  if (!review || !BLOCKING.has(review.status)) return [];
  const finding = identified({
    check: "review",
    statement: review.reason ?? `review=${review.status}`,
    provider: review.provider,
    rule: "review",
  });
  return finding ? [finding] : [];
}

function checkFindings(entry) {
  return (Array.isArray(entry?.checks) ? entry.checks : [])
    .filter((check) => check && BLOCKING.has(check.status))
    .slice(0, MAX_REPLAY_CHECKS)
    .map((check) => identified({ check: check.name, statement: `${check.name}=${check.status}`, provider: "mailbox", rule: "check" }))
    .filter(Boolean);
}

function nodeFindings(node) {
  const reason = node?.blocked_reason ?? node?.failure_reason;
  if (typeof reason !== "string" || !reason) return [];
  const finding = identified({ check: "graph", statement: reason, provider: "graph", rule: "node-status" });
  return finding ? [finding] : [];
}

function collectFindings(entry, node, policy) {
  const seen = new Set();
  const findings = [];
  for (const finding of [...suppliedFindings(policy), ...reviewFindings(entry), ...checkFindings(entry), ...nodeFindings(node)]) {
    if (seen.has(finding.id)) continue;
    seen.add(finding.id);
    findings.push(finding);
  }
  return findings;
}

export function latestEntry(reports, task) {
  const list = (Array.isArray(reports) ? reports : [reports])
    .filter((entry) => entry && typeof entry === "object" && entry.task === task);
  return list.reduce((latest, entry) => {
    if (!latest) return entry;
    const left = [amount(entry.seq) ?? 0, Date.parse(entry.updated_at ?? "") || 0];
    const right = [amount(latest.seq) ?? 0, Date.parse(latest.updated_at ?? "") || 0];
    return left[0] > right[0] || (left[0] === right[0] && left[1] >= right[1]) ? entry : latest;
  }, null);
}

// Both counters describe already-consumed attempts; the larger one prevents a
// stale or missing retry_count from unlocking another round.
function consumedAttempts(node, entry) {
  let consumed = 0;
  for (const value of [node?.retry_count, entry?.usage?.agent_launches]) {
    if (amount(value) !== null) consumed = Math.max(consumed, value);
  }
  return consumed;
}

export function maxRounds(graph, policy = {}) {
  const policyCap = Number.isSafeInteger(policy.maxRounds) && policy.maxRounds >= 0 ? policy.maxRounds : DEFAULT_MAX_ROUNDS;
  const graphCap = Number.isSafeInteger(graph?.budget?.maxRetries) ? graph.budget.maxRetries : DEFAULT_MAX_ROUNDS;
  return Math.min(policyCap, graphCap, 3);
}

function writerTarget(policy, entry, node) {
  const writer = policy.writer && typeof policy.writer === "object" ? policy.writer : {};
  const worktree = bounded(writer.worktree ?? node?.worktree ?? "", 256) || null;
  const branch = bounded(writer.branch ?? entry?.branch ?? node?.branch ?? "", 256) || null;
  const role = bounded(writer.role, 64) || "developer";
  return worktree || branch ? { worktree, branch, role } : null;
}

function replayFor(entry, graph) {
  return {
    checks: (Array.isArray(entry?.checks) ? entry.checks : [])
      .filter((check) => check?.status === "PASS")
      .slice(0, MAX_REPLAY_CHECKS)
      .map((check) => `${check.name}=PASS`),
    transitions: (Array.isArray(graph?.transitions) ? graph.transitions : [])
      .slice(-MAX_REPLAY_CHECKS)
      .map((transition) => transition?.index)
      .filter((index) => Number.isSafeInteger(index)),
    mailbox_message_ids: (Array.isArray(entry?.message_ids) ? entry.message_ids : [])
      .slice(-MAX_REPLAY_CHECKS)
      .filter((id) => typeof id === "string"),
  };
}

function reexecuteFor(writer) {
  return {
    stages: ["implement", "verify"],
    worktree: writer?.worktree ?? null,
    role: writer?.role ?? null,
    gate: "review",
  };
}

function blockingChecks(entry) {
  return (Array.isArray(entry?.checks) ? entry.checks : [])
    .filter((check) => check && BLOCKING.has(check.status))
    .slice(0, MAX_REPLAY_CHECKS)
    .map((check) => ({ name: check.name, status: check.status }));
}

function terminalVerified(entry) {
  const required = Array.isArray(entry?.required_checks) ? entry.required_checks : [];
  const checks = new Map((Array.isArray(entry?.checks) ? entry.checks : []).map((check) => [check.name, check.status]));
  return required.length > 0
    && required.every((name) => checks.get(name) === "PASS")
    && entry?.evidence_binding?.status === "verified";
}

export function planLoopStep({ graph = null, reports = [], policy = {} } = {}) {
  if (!policy || typeof policy.task !== "string" || !policy.task) throw new TypeError("policy.task is required");
  const task = policy.task;
  const nodeId = typeof policy.nodeId === "string" && policy.nodeId ? policy.nodeId : `task:${task}`;
  const entry = latestEntry(reports, task);
  const node = (Array.isArray(graph?.nodes) ? graph.nodes : []).find((candidate) => candidate?.id === nodeId) ?? null;
  const consumed = consumedAttempts(node, entry);
  const round = consumed + 1;
  const max = maxRounds(graph, policy);
  const findings = collectFindings(entry, node, policy);
  const ids = findings.map((finding) => finding.id);
  const finding = findings[0] ?? null;
  const previous = typeof policy.previousFindingId === "string" ? policy.previousFindingId : null;
  const writer = writerTarget(policy, entry, node);

  const decide = (decision, reason, extra = {}) => ({
    task,
    node_id: nodeId,
    round,
    max_rounds: max,
    decision,
    reason,
    next_action: extra.next_action ?? null,
    finding: extra.finding ?? null,
    entry_kind: extra.entry_kind ?? null,
    checks: extra.checks ?? [],
    graph_action: extra.graph_action ?? null,
    mailbox_action: extra.mailbox_action ?? null,
    replay: extra.replay ?? replayFor(entry, graph),
    reexecute: extra.reexecute ?? null,
  });

  if (!node) return decide("blocked", `no graph node ${nodeId}`, { next_action: "create the task node in the graph" });
  if (entry?.state === "CLOSED") return decide("closed", "the task is closed", { next_action: "none; the master reconciles" });
  if (entry?.pending_ask) return decide("human", "a pending ask outranks the loop", { next_action: "wait for orch_reply" });
  if (entry?.budget_block) {
    return decide("budget", `run budget exhausted on ${entry.budget_block.dimension}`, { next_action: "raise the budget or close the task" });
  }
  const transitionsExhausted = Number.isSafeInteger(graph?.budget?.maxTransitions)
    && (graph.transition_count ?? 0) >= graph.budget.maxTransitions;
  if (graph?.budget_reason === "budget-exhausted" || transitionsExhausted) {
    return decide("budget", "graph budget exhausted", { next_action: "raise the graph budget or close the task" });
  }
  if (terminalVerified(entry)) {
    return decide("pass", "required checks pass and the terminal evidence binding is verified", { next_action: "the review owner reports READY; the master integrates" });
  }
  const review = entry?.evidence_binding?.review;
  if (entry?.evidence_binding?.status === "blocked" && !(review && BLOCKING.has(review.status))) {
    return decide("blocked", entry.evidence_binding.reason ?? "evidence identity mismatch", { next_action: "reconcile the evidence identity before retrying" });
  }

  // A retry that already advanced the node has not produced a new finding yet:
  // replay comes first, or the stale finding would read as no progress.
  if (ADVANCED_NODE.has(node.status) && consumed > 0 && findings.length > 0) {
    return decide("replay", "the graph already advanced for this round", { next_action: "resume the fix stage", reexecute: reexecuteFor(writer) });
  }
  if (previous && ids.includes(previous) && round > 1) {
    return decide("stalled", `no progress on ${previous}`, {
      finding,
      entry_kind: "blocking-finding",
      checks: blockingChecks(entry),
      next_action: "reconsider the approach; the master decides",
      mailbox_action: { state: "BLOCKED", phase: "REVIEW", summary: `no progress on ${previous}`, checks: blockingChecks(entry).map((check) => `${check.name}=${check.status}`), next: "reconsider the approach" },
    });
  }
  if (consumed >= max) {
    return decide("cap", `round cap ${max} reached with ${ids.length} unresolved finding(s)`, {
      finding,
      entry_kind: "blocking-finding",
      checks: blockingChecks(entry),
      next_action: "escalate to the operator",
      mailbox_action: { state: "BLOCKED", phase: "REVIEW", summary: `round cap ${max} reached; unresolved ${ids.slice(0, 5).join(",")}`, checks: blockingChecks(entry).map((check) => `${check.name}=${check.status}`), next: "operator decision" },
    });
  }
  if (RETRYABLE_NODE.has(node.status)) {
    // Class gate: only test/review/workflow retry autonomously; every other
    // recorded class defers onto the existing "blocked" decision.
    const blockerClass = entry?.blocker?.class ?? node.failure_class ?? node.blocker?.class;
    if (blockerClass && !["test", "review", "workflow"].includes(blockerClass)) {
      return decide("blocked", `blocker class ${blockerClass} is not autonomously retryable`, { next_action: "escalate to the master or operator" });
    }
    if (!finding) return decide("blocked", "the node is failed or blocked without a blocking finding", { next_action: "record the defect or reassign the task" });
    if (!writer) return decide("blocked", "no writer target for the fix stage", { finding, entry_kind: "blocking-finding", checks: blockingChecks(entry), next_action: "assign a writer" });
    return decide("retry", "blocking finding with budget available", {
      finding,
      entry_kind: "blocking-finding",
      checks: blockingChecks(entry),
      next_action: "run the fix stage",
      graph_action: { type: "retry", nodeId, reason: `loop round=${round} finding=${finding.id}` },
      mailbox_action: { state: "DEVELOPMENT", phase: "IMPLEMENT", summary: `round ${round}: ${finding.statement}`, checks: blockingChecks(entry).map((check) => `${check.name}=${check.status}`), next: "fix stage" },
      reexecute: reexecuteFor(writer),
    });
  }
  if (entry?.state === "BLOCKED" || entry?.state === "FAILED") {
    return decide("blocked", `the mailbox is ${entry.state} but the graph node is ${node.status}`, {
      finding,
      next_action: "mark the node failed or blocked before retrying",
    });
  }
  return decide("wait", findings.length ? "the node is running with no new blocking report" : "no blocking report yet", { next_action: "wait for the stage to report" });
}

function boundedUsageDelta(delta) {
  if (!delta || typeof delta !== "object") return null;
  return {
    agent_launches: amount(delta.agent_launches) ?? "unknown",
    tokens: amount(delta.tokens) ?? "unknown",
    cost_usd: amount(delta.cost_usd) ?? "unknown",
    wall_ms: amount(delta.wall_ms) ?? "unknown",
    phase: bounded(delta.phase, 64) || null,
  };
}

function boundedUsage(usage) {
  const phases = usage?.phases && typeof usage.phases === "object"
    ? Object.fromEntries(Object.entries(usage.phases).slice(0, MAX_REPLAY_CHECKS).map(([name, value]) => [bounded(name, 64), amount(value) ?? 0]))
    : {};
  return {
    agent_launches: amount(usage?.agent_launches) ?? "unknown",
    tokens: amount(usage?.tokens) ?? "unknown",
    cost_usd: amount(usage?.cost_usd) ?? "unknown",
    wall_ms: amount(usage?.wall_ms) ?? "unknown",
    phases,
    last: boundedUsageDelta(usage?.last),
  };
}

function boundedIds(value) {
  return (Array.isArray(value) ? value : [])
    .filter((id) => typeof id === "string")
    .slice(0, MAX_REPLAY_CHECKS)
    .map((id) => bounded(id, 128));
}

// Lessons are advisory: the record carries what was read, never what a check or
// a review should conclude. An unreadable provider is NOT RUN, not fresh.
function boundedLessons(lessons) {
  return {
    status: LESSON_STATUSES.has(lessons?.status) ? lessons.status : "NOT RUN",
    applied: boundedIds(lessons?.applied),
    stale: boundedIds(lessons?.stale),
    proposed: boundedIds(lessons?.proposed),
  };
}

export function loopRecord(plan, { entry = null, run = null, findingRef = null, lessons = null, now = new Date().toISOString() } = {}) {
  const record = {
    v: LOOP_VERSION,
    run: bounded(run ?? entry?.run, 128) || null,
    task: plan.task,
    node_id: plan.node_id,
    round: plan.round,
    max_rounds: plan.max_rounds,
    decision: plan.decision,
    entry: plan.entry_kind ? {
      kind: plan.entry_kind,
      finding: plan.finding,
      finding_ref: typeof findingRef === "string" ? findingRef : null,
      mailbox_seq: amount(entry?.seq),
      candidate: bounded(entry?.candidate, 64) || null,
      checks: plan.checks,
    } : null,
    replay: plan.replay,
    reexecute: plan.reexecute,
    lessons: boundedLessons(lessons),
    exit: { code: plan.decision, reason: plan.reason, next_action: plan.next_action },
    usage: entry?.usage ? boundedUsage(entry.usage) : null,
    created_at: now,
  };
  return Object.fromEntries(LOOP_SCHEMA.record.map((key) => [key, record[key]]));
}
