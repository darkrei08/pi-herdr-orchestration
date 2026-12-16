import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canonicalTabLabel,
  reconcileAgentIdentity,
  workflowAgentOptions,
} from "./identity.mjs";

test("derives stable presentation labels for master, chief, and worker roles", () => {
  assert.equal(canonicalTabLabel({ role: "master" }), "[MASTER] Pi Herdr Orchestrator");
  assert.equal(canonicalTabLabel({ role: "chief", department: "build", task: "Implementation" }), "[CHIEF/BUILD] Implementation");
  assert.equal(canonicalTabLabel({ role: "worker", task: "I#42", worker: "worker-a" }), "[I#42] worker-a");
});

test("keeps exact worker identity authoritative when only the tab label drifts", () => {
  const result = reconcileAgentIdentity({
    role: "worker",
    task: "I#42",
    worker: "worker-a",
    liveAgent: { name: "worker-a", agent_session: { value: "session-a" }, pane_id: "pane-a", tab_id: "tab-a", workspace_id: "workspace-a" },
    tab: { label: "old label", tab_id: "tab-a" },
  });

  assert.equal(result.status, "exact");
  assert.equal(result.authority, "agent-name");
  assert.equal(result.presentation.label_drift, true);
  assert.equal(result.presentation.expected_label, "[I#42] worker-a");
});

test("fails closed on live worker identity drift", () => {
  const result = reconcileAgentIdentity({
    role: "worker",
    task: "I#42",
    worker: "worker-a",
    liveAgent: { name: "worker-b", tab_id: "tab-a" },
    tab: { label: "[I#42] worker-a", tab_id: "tab-a" },
  });

  assert.equal(result.status, "drift");
  assert.deepEqual(result.identity, { expected_worker: "worker-a", observed_worker: "worker-b" });
  assert.equal(result.presentation.label_drift, false);
});

test("reports missing live workers without inventing tab authority", () => {
  const result = reconcileAgentIdentity({ role: "worker", task: "I#42", worker: "worker-a", tab: { label: "[I#42] worker-a" } });

  assert.equal(result.status, "missing");
  assert.equal(result.authority, "agent-name");
  assert.equal(result.presentation.expected_label, "[I#42] worker-a");
  assert.equal(result.observed.worker, null);
});

test("returns workflow label options without mutating Herdr state", () => {
  assert.deepEqual(workflowAgentOptions({
    role: "worker",
    task: "I#42",
    worker: "worker-a",
    skills: ["pi-herdr-orchestrator"],
    extensions: ["builtin:codemode"],
    worktree: "issue-42",
  }), {
    label: "[I#42] worker-a",
    skills: ["pi-herdr-orchestrator"],
    extensions: ["builtin:codemode"],
    worktree: "issue-42",
  });
});
