import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EXECUTION_CONTEXT_SCHEMA,
  renderExecutionHtml,
  renderExecutionMarkdown,
  renderExecutionView,
  summarizeExecutionReport,
} from "./execution-view.mjs";

const report = {
  schema: "repo-orchestrator/execution-report/v1",
  version: 1,
  readOnly: true,
  generatedAt: "2026-10-27T20:00:00.000Z",
  graph: {
    schema: "repo-orchestrator/execution-graph/v1",
    version: 1,
    readOnly: true,
    generatedAt: "2026-10-27T20:00:00.000Z",
    nodes: [
      {
        id: "master:root",
        kind: "master",
        label: "Master",
        state: "running",
        sources: ["supervision"],
        evidence: { refs: ["ref:sha256:master"], checks: [], commits: [], artifacts: [] },
      },
      {
        id: "worker:task-1",
        kind: "worker",
        label: "<blocked worker>",
        state: "blocked",
        taskId: "T1",
        sessionId: "session-1",
        repository: "/repo",
        worktree: { branch: "feat/t1" },
        sources: ["trajectory", "mailbox"],
        evidence: { refs: ["ref:sha256:worker"], checks: [{ name: "unit", status: "PASS" }], commits: ["abc123"], artifacts: [] },
      },
    ],
    edges: [{ from: "worker:task-1", to: "master:root", kind: "parent" }],
    events: [
      { type: "workflow:started", source: "trajectory", timestamp: "2026-10-27T19:00:00.000Z", runId: "run-1" },
      { type: "mailbox:report", source: "mailbox", timestamp: "2026-10-27T20:00:00.000Z", taskId: "T1", state: "BLOCKED", evidenceRef: "ref:sha256:worker" },
    ],
  },
  summary: { nodes: 2, edges: 1, events: 2, states: { running: 1, blocked: 1 } },
};

test("summarizes the canonical report with bounded nodes, events, and provenance", () => {
  const summary = summarizeExecutionReport(report, { maxNodes: 1, maxEvents: 1 });

  assert.equal(summary.schema, EXECUTION_CONTEXT_SCHEMA);
  assert.equal(summary.readOnly, true);
  assert.equal(summary.nodes.length, 1);
  assert.equal(summary.events.length, 1);
  assert.equal(summary.truncated.nodes, true);
  assert.equal(summary.truncated.events, true);
  assert.deepEqual(summary.provenance.sources, ["mailbox", "supervision"]);
  assert.deepEqual(summary.provenance.evidenceRefs, ["ref:sha256:master", "ref:sha256:worker"]);
  assert.equal(JSON.stringify(summary), JSON.stringify(summarizeExecutionReport(report, { maxNodes: 1, maxEvents: 1 })));
});

test("renders deterministic, bounded Markdown with source and evidence references", () => {
  const markdown = renderExecutionMarkdown(report, { maxChars: 1200 });

  assert.equal(markdown, renderExecutionMarkdown(report, { maxChars: 1200 }));
  assert.ok(markdown.length <= 1200);
  assert.match(markdown, /read-only/i);
  assert.match(markdown, /trajectory/);
  assert.match(markdown, /ref:sha256:worker/);
  assert.match(markdown, /blocked worker/);
});

test("renders escaped, expandable, responsive HTML without execution controls", () => {
  const html = renderExecutionHtml(report, { maxChars: 8000 });

  assert.ok(html.length <= 8000);
  assert.match(html, /<details/);
  assert.match(html, /@media/);
  assert.match(html, /&lt;blocked worker&gt;/);
  assert.doesNotMatch(html, /<blocked worker>/);
  assert.doesNotMatch(html, /orch_report|button|form/);
});

test("handles empty reports and rejects unsupported formats", () => {
  const empty = summarizeExecutionReport(null);
  assert.equal(empty.nodes.length, 0);
  assert.equal(empty.events.length, 0);
  assert.match(renderExecutionMarkdown(null), /No execution nodes/);
  assert.match(renderExecutionHtml(null), /No execution nodes/);
  assert.throws(() => renderExecutionView(report, { format: "svg" }), /Unsupported execution view format/);
});

test("exposes bounded JSON, Markdown, and HTML views through the native tool", async () => {
  const { default: registerExtension } = await import("../../../extensions/index.mjs");
  const tools = new Map();
  registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} });
  const tool = tools.get("orch_execution_graph");
  const params = { trajectory: { runs: [{ run: { id: "run-1", state: "running" } }] }, now: report.generatedAt, maxNodes: 1, maxChars: 1000 };

  const json = await tool.execute("test", { ...params, format: "json", summary: true });
  const markdown = await tool.execute("test", { ...params, format: "markdown" });
  const html = await tool.execute("test", { ...params, format: "html" });

  assert.equal(JSON.parse(json.content[0].text).schema, EXECUTION_CONTEXT_SCHEMA);
  assert.ok(json.content[0].text.length <= 1000);
  assert.ok(markdown.content[0].text.length <= 1000);
  assert.match(markdown.content[0].text, /^# Execution report/);
  assert.ok(html.content[0].text.length <= 1000);
  assert.match(html.content[0].text, /<!doctype html>/);
});
