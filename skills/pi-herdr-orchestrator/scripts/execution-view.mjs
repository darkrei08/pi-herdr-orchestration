import { EXECUTION_REPORT_SCHEMA } from "./execution-graph.mjs";

export const EXECUTION_CONTEXT_SCHEMA = "repo-orchestrator/execution-context/v1";
export const DEFAULT_VIEW_LIMITS = Object.freeze({ maxNodes: 128, maxEvents: 32, maxChars: 12000 });

const record = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const array = (value) => Array.isArray(value) ? value : [];
const text = (value) => typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
const unique = (values) => [...new Set(values.filter(Boolean))];

function limit(value, fallback) {
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

function clip(value, size = 160) {
  const result = text(value);
  return result.length > size ? `${result.slice(0, size - 1)}…` : result;
}

function escapeHtml(value) {
  return text(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function graphOf(report) {
  const value = record(report);
  const graph = record(value.graph);
  return {
    schema: text(graph.schema) || "repo-orchestrator/execution-graph/v1",
    generatedAt: text(graph.generatedAt) || text(value.generatedAt) || null,
    nodes: array(graph.nodes).filter((node) => record(node).id).sort((left, right) => text(left.id).localeCompare(text(right.id))),
    edges: array(graph.edges).filter((edge) => record(edge).from && record(edge).to && record(edge).kind),
    events: array(graph.events).filter((event) => record(event)),
  };
}

function nodeSummary(node) {
  const value = record(node);
  const evidence = record(value.evidence);
  return {
    id: text(value.id),
    kind: text(value.kind) || "unknown",
    label: clip(value.label || value.name || value.id),
    state: text(value.state) || "unknown",
    ...(value.taskId ? { taskId: clip(value.taskId) } : {}),
    ...(value.sessionId ? { sessionId: clip(value.sessionId) } : {}),
    ...(value.repository ? { repository: clip(value.repository) } : {}),
    ...(value.worktree ? { worktree: record(value.worktree) } : {}),
    sources: unique(array(value.sources).map(text)).slice(0, 8),
    evidenceRefs: unique(array(evidence.refs).map(text)).slice(0, 8),
    checks: array(evidence.checks).slice(0, 8).map((check) => ({ name: clip(record(check).name, 80), status: clip(record(check).status, 40) })),
  };
}

function eventSummary(event) {
  const value = record(event);
  return {
    type: text(value.type) || "unknown",
    source: text(value.source) || "unknown",
    ...(value.timestamp !== undefined ? { timestamp: value.timestamp } : {}),
    ...(value.state ? { state: text(value.state) } : {}),
    ...(value.runId ? { runId: text(value.runId) } : {}),
    ...(value.taskId ? { taskId: text(value.taskId) } : {}),
    ...(value.evidenceRef ? { evidenceRef: text(value.evidenceRef) } : {}),
  };
}

export function summarizeExecutionReport(report, options = {}) {
  const graph = graphOf(report);
  const maxNodes = limit(options.maxNodes, DEFAULT_VIEW_LIMITS.maxNodes);
  const maxEvents = limit(options.maxEvents, DEFAULT_VIEW_LIMITS.maxEvents);
  const nodes = graph.nodes.slice(0, maxNodes).map(nodeSummary);
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges = graph.edges
    .filter((edge) => nodeIds.has(text(edge.from)) && nodeIds.has(text(edge.to)))
    .map((edge) => ({ from: text(edge.from), to: text(edge.to), kind: text(edge.kind) }))
    .sort((left, right) => `${left.from}:${left.kind}:${left.to}`.localeCompare(`${right.from}:${right.kind}:${right.to}`));
  const events = maxEvents === 0 ? [] : graph.events.slice(-maxEvents).map(eventSummary);
  const states = {};
  for (const node of graph.nodes) states[node.state] = (states[node.state] ?? 0) + 1;
  const sources = unique([
    ...nodes.flatMap((node) => node.sources),
    ...events.map((event) => event.source),
  ]).sort();
  const evidenceRefs = unique([
    ...nodes.flatMap((node) => node.evidenceRefs),
    ...events.map((event) => event.evidenceRef),
  ]).sort();

  return {
    schema: EXECUTION_CONTEXT_SCHEMA,
    version: 1,
    readOnly: true,
    generatedAt: graph.generatedAt,
    sourceSchema: text(record(report).schema) || EXECUTION_REPORT_SCHEMA,
    counts: { nodes: graph.nodes.length, edges: graph.edges.length, events: graph.events.length },
    states,
    nodes,
    edges,
    events,
    provenance: { sources, evidenceRefs },
    truncated: {
      nodes: graph.nodes.length > maxNodes,
      edges: edges.length < graph.edges.length,
      events: graph.events.length > maxEvents,
    },
  };
}

function parentMap(summary) {
  const parents = new Map();
  for (const edge of summary.edges) if (edge.kind === "parent") parents.set(edge.from, edge.to);
  return parents;
}

function childrenOf(summary, parentId) {
  return summary.edges
    .filter((edge) => edge.kind === "parent" && edge.to === parentId)
    .map((edge) => edge.from)
    .sort((left, right) => left.localeCompare(right));
}

function markdownNodeLines(summary) {
  const nodes = new Map(summary.nodes.map((node) => [node.id, node]));
  const parents = parentMap(summary);
  const visited = new Set();
  const lines = [];
  const render = (id, depth) => {
    if (visited.has(id)) {
      lines.push(`${"  ".repeat(depth)}- Relationship cycle omitted at \`${id}\`.`);
      return;
    }
    const node = nodes.get(id);
    if (!node) return;
    visited.add(id);
    lines.push(`${"  ".repeat(depth)}- **${node.label}** (\`${node.kind}\`, \`${node.state}\`) — \`${node.id}\``);
    if (node.taskId || node.sessionId || node.repository || node.worktree?.branch || node.worktree?.path) {
      const details = [
        node.taskId && `task ${node.taskId}`,
        node.sessionId && `session ${node.sessionId}`,
        node.repository && `repository ${node.repository}`,
        node.worktree?.branch && `branch ${node.worktree.branch}`,
        node.worktree?.path && `worktree ${node.worktree.path}`,
      ].filter(Boolean);
      lines.push(`${"  ".repeat(depth + 1)}- ${details.join("; ")}`);
    }
    if (node.sources.length > 0) lines.push(`${"  ".repeat(depth + 1)}- sources: ${node.sources.map((source) => `\`${source}\``).join(", ")}`);
    if (node.evidenceRefs.length > 0) lines.push(`${"  ".repeat(depth + 1)}- evidence: ${node.evidenceRefs.map((ref) => `\`${ref}\``).join(", ")}`);
    for (const child of childrenOf(summary, id)) render(child, depth + 1);
  };
  const roots = summary.nodes.map((node) => node.id).filter((id) => !parents.has(id)).sort();
  for (const root of roots) render(root, 0);
  for (const node of summary.nodes) if (!visited.has(node.id)) render(node.id, 0);
  return lines;
}

function fitText(value, maxChars) {
  const cap = limit(maxChars, DEFAULT_VIEW_LIMITS.maxChars);
  if (value.length <= cap) return value;
  const suffix = "\n\n[Output truncated by bound.]";
  if (cap <= suffix.length) return value.slice(0, cap);
  return `${value.slice(0, cap - suffix.length)}${suffix}`;
}

export function renderExecutionMarkdown(report, options = {}) {
  const summary = summarizeExecutionReport(report, options);
  const lines = [
    "# Execution report",
    "",
    `- Schema: \`${summary.sourceSchema}\``,
    `- Generated: \`${summary.generatedAt ?? "unknown"}\``,
    "- Read-only: `true`",
    "",
    "## Context summary",
    "",
    `- Nodes: ${summary.counts.nodes}; edges: ${summary.counts.edges}; events: ${summary.counts.events}`,
    `- States: ${Object.entries(summary.states).map(([state, count]) => `${state}=${count}`).join(", ") || "none"}`,
    `- Sources: ${summary.provenance.sources.map((source) => `\`${source}\``).join(", ") || "none"}`,
    `- Evidence references: ${summary.provenance.evidenceRefs.map((ref) => `\`${ref}\``).join(", ") || "none"}`,
    "",
    "## Execution hierarchy",
    "",
    ...(summary.nodes.length > 0 ? markdownNodeLines(summary) : ["No execution nodes."]),
    "",
    "## Recent events",
    "",
    ...(summary.events.length > 0 ? summary.events.map((event) => `- \`${event.type}\` from \`${event.source}\`${event.timestamp ? ` at \`${event.timestamp}\`` : ""}${event.state ? ` (${event.state})` : ""}`) : ["No execution events."]),
  ];
  if (summary.truncated.nodes || summary.truncated.events || summary.truncated.edges) {
    lines.push("", "Bounded output: some nodes, edges, or events were omitted.");
  }
  return fitText(lines.join("\n"), options.maxChars);
}

function htmlNode(summary, id, nodes, visited) {
  if (visited.has(id)) return `<p>Relationship cycle omitted at <code>${escapeHtml(id)}</code>.</p>`;
  const node = nodes.get(id);
  if (!node) return "";
  visited.add(id);
  const details = [
    node.taskId && `<dt>Task</dt><dd>${escapeHtml(node.taskId)}</dd>`,
    node.sessionId && `<dt>Session</dt><dd>${escapeHtml(node.sessionId)}</dd>`,
    node.repository && `<dt>Repository</dt><dd><code>${escapeHtml(node.repository)}</code></dd>`,
    node.worktree?.branch && `<dt>Branch</dt><dd><code>${escapeHtml(node.worktree.branch)}</code></dd>`,
    node.worktree?.path && `<dt>Worktree</dt><dd><code>${escapeHtml(node.worktree.path)}</code></dd>`,
    node.sources.length > 0 && `<dt>Sources</dt><dd>${node.sources.map((source) => `<code>${escapeHtml(source)}</code>`).join(", ")}</dd>`,
    node.evidenceRefs.length > 0 && `<dt>Evidence</dt><dd>${node.evidenceRefs.map((ref) => `<code>${escapeHtml(ref)}</code>`).join(", ")}</dd>`,
  ].filter(Boolean).join("");
  const children = childrenOf(summary, id).map((child) => htmlNode(summary, child, nodes, visited)).join("");
  return `<li><details open><summary><span class="state state-${escapeHtml(node.state)}">${escapeHtml(node.state)}</span> ${escapeHtml(node.label)} <code>${escapeHtml(node.id)}</code></summary>${details ? `<dl>${details}</dl>` : ""}${children ? `<ul>${children}</ul>` : ""}</details></li>`;
}

function compactHtml(summary, maxChars) {
  const body = `<p>Read-only execution report. Nodes: ${summary.counts.nodes}; events: ${summary.counts.events}.</p>${summary.nodes.length ? `<p>First node: <code>${escapeHtml(summary.nodes[0].id)}</code>.</p>` : "<p>No execution nodes.</p>"}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Execution report</title></head><body><main><h1>Execution report</h1>${body}</main></body></html>`;
  return html.length <= maxChars ? html : "<!doctype html>";
}

export function renderExecutionHtml(report, options = {}) {
  const summary = summarizeExecutionReport(report, options);
  const nodes = new Map(summary.nodes.map((node) => [node.id, node]));
  const parents = parentMap(summary);
  const visited = new Set();
  const roots = summary.nodes.map((node) => node.id).filter((id) => !parents.has(id)).sort();
  const hierarchy = [...roots, ...summary.nodes.map((node) => node.id).filter((id) => !roots.includes(id))]
    .map((id) => htmlNode(summary, id, nodes, visited)).join("");
  const events = summary.events.length > 0
    ? `<ol>${summary.events.map((event) => `<li><code>${escapeHtml(event.type)}</code> from <code>${escapeHtml(event.source)}</code>${event.timestamp ? ` at <code>${escapeHtml(event.timestamp)}</code>` : ""}${event.state ? ` <span class="state state-${escapeHtml(event.state)}">${escapeHtml(event.state)}</span>` : ""}</li>`).join("")}</ol>`
    : "<p>No execution events.</p>";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Execution report</title>
<style>
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif; }
body { margin: 0; background: Canvas; color: CanvasText; }
main { max-width: 72rem; margin: 0 auto; padding: 1rem; }
section { margin-block: 1.25rem; }
ul { padding-inline-start: 1.5rem; }
summary { cursor: pointer; padding: .35rem; }
summary:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
code { overflow-wrap: anywhere; }
.state { border: 1px solid currentColor; border-radius: .4rem; padding: .1rem .35rem; font-size: .85em; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: .25rem .75rem; margin: .5rem 0 .5rem 1rem; }
dt { font-weight: 700; }
@media (max-width: 40rem) { main { padding: .75rem; } dl { grid-template-columns: 1fr; gap: 0; } }
</style>
</head>
<body>
<main>
<h1>Execution report</h1>
<p>Schema: <code>${escapeHtml(summary.sourceSchema)}</code><br>Generated: <code>${escapeHtml(summary.generatedAt ?? "unknown")}</code><br>Read-only: <strong>true</strong></p>
<section aria-labelledby="summary-heading"><h2 id="summary-heading">Context summary</h2><p>Nodes: ${summary.counts.nodes}; edges: ${summary.counts.edges}; events: ${summary.counts.events}.</p><p>Sources: ${summary.provenance.sources.map((source) => `<code>${escapeHtml(source)}</code>`).join(", ") || "none"}<br>Evidence references: ${summary.provenance.evidenceRefs.map((ref) => `<code>${escapeHtml(ref)}</code>`).join(", ") || "none"}</p></section>
<section aria-labelledby="hierarchy-heading"><h2 id="hierarchy-heading">Execution hierarchy</h2>${hierarchy ? `<ul>${hierarchy}</ul>` : "<p>No execution nodes.</p>"}</section>
<section aria-labelledby="events-heading"><h2 id="events-heading">Recent events</h2>${events}</section>
</main>
</body>
</html>`;
  const maxChars = limit(options.maxChars, DEFAULT_VIEW_LIMITS.maxChars);
  return html.length <= maxChars ? html : compactHtml(summary, maxChars);
}

function renderContextJson(report, options) {
  const maxChars = limit(options.maxChars, DEFAULT_VIEW_LIMITS.maxChars);
  let maxNodes = limit(options.maxNodes, DEFAULT_VIEW_LIMITS.maxNodes);
  let maxEvents = limit(options.maxEvents, DEFAULT_VIEW_LIMITS.maxEvents);
  let summary = summarizeExecutionReport(report, { ...options, maxNodes, maxEvents });
  let json = JSON.stringify(summary);
  while (json.length > maxChars && (maxNodes > 0 || maxEvents > 0)) {
    if (maxNodes > 0) maxNodes -= 1;
    if (json.length > maxChars && maxEvents > 0) maxEvents -= 1;
    summary = summarizeExecutionReport(report, { ...options, maxNodes, maxEvents });
    json = JSON.stringify(summary);
  }
  if (json.length <= maxChars) return json;
  const minimal = JSON.stringify({ schema: EXECUTION_CONTEXT_SCHEMA, version: 1, readOnly: true, truncated: true });
  return minimal.length <= maxChars ? minimal : "null";
}

export function renderExecutionView(report, options = {}) {
  const format = options.format ?? "json";
  if (format === "json") {
    return options.summary || options.maxNodes !== undefined || options.maxChars !== undefined
      ? renderContextJson(report, options)
      : JSON.stringify(report);
  }
  if (format === "markdown") return renderExecutionMarkdown(report, options);
  if (format === "html") return renderExecutionHtml(report, options);
  throw new Error(`Unsupported execution view format: ${format}`);
}
