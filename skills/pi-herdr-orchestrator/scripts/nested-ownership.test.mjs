import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { join } from "node:path";
import {
  cancelOwnershipTree,
  checkpointOwnership,
  cleanupOwnership,
  createOwnershipRegistry,
  ownershipStatus,
  recordOwnershipResult,
  registerOwnedChild,
  resumeOwnership,
  setOwnershipState,
} from "./nested-ownership.mjs";

const root = join(import.meta.dirname, "../../..");
const read = (path) => readFileSync(join(root, path), "utf8");

function workspaceTransport() {
  const workspaces = new Map();
  const panes = [];
  return {
    open(runId, label) {
      let workspace = workspaces.get(runId);
      if (!workspace) {
        workspace = { id: `workspace-${workspaces.size + 1}`, tabs: [] };
        workspaces.set(runId, workspace);
      }
      const pane = { id: `pane-${panes.length + 1}`, runId, workspaceId: workspace.id, label };
      workspace.tabs.push(pane);
      panes.push(pane);
      return pane;
    },
    workspaces,
    panes,
  };
}

function child(registry, transport, id, parentId, kind, worktree = undefined) {
  const pane = transport.open(registry.runId, id);
  return registerOwnedChild(registry, {
    id,
    parentId,
    kind,
    runId: registry.runId,
    workspaceId: registry.workspaceId,
    paneId: pane.id,
    transport: "native",
    worktree,
  });
}

test("native transport keeps one run-owned workspace and rejects duplicate disconnected roots", () => {
  const transport = workspaceTransport();
  const rolePane = transport.open("role-run", "[CHIEF/BUILD]");
  const workflowPane = transport.open("workflow-run", "#1 [WORKFLOW]");
  assert.notEqual(rolePane.workspaceId, workflowPane.workspaceId);
  assert.equal(transport.workspaces.size, 2);

  const registry = createOwnershipRegistry({ runId: "root-run", workspaceId: "workflow-root" });
  const chiefPane = transport.open("root-run", "#1 [CHIEF/BUILD]");
  registerOwnedChild(registry, {
    id: "chief",
    parentId: "master",
    kind: "CHIEF",
    runId: "root-run",
    workspaceId: "workflow-root",
    paneId: chiefPane.id,
    transport: "native",
  });
  child(registry, transport, "workflow", "chief", "WORKFLOW");
  child(registry, transport, "subworkflow", "workflow", "SUBWORKFLOW", "/worktrees/subworkflow");
  child(registry, transport, "worker", "subworkflow", "WORKER");
  assert.equal(transport.workspaces.get("root-run").tabs.length, 4);
  assert.equal(transport.workspaces.size, 3);
  assert.equal(ownershipStatus(registry).at(-1).parentId, "subworkflow");
});

test("subworkflow worktrees are isolated while nested workers inherit them", () => {
  const transport = workspaceTransport();
  const registry = createOwnershipRegistry({ runId: "run", workspaceId: "workspace" });
  child(registry, transport, "chief", "master", "CHIEF");
  child(registry, transport, "workflow", "chief", "WORKFLOW");
  child(registry, transport, "sub-a", "workflow", "SUBWORKFLOW", "/worktrees/a");
  child(registry, transport, "worker-a", "sub-a", "WORKER");

  assert.throws(() => child(registry, transport, "sub-b", "workflow", "SUBWORKFLOW", "/worktrees/a"), /duplicate pane|/);
  assert.equal(ownershipStatus(registry).find((entry) => entry.id === "worker-a").worktree, "/worktrees/a");
  assert.throws(() => registerOwnedChild(registry, {
    id: "worker-bad",
    parentId: "sub-a",
    kind: "WORKER",
    runId: "run",
    workspaceId: "workspace",
    paneId: "pane-bad",
    transport: "native",
    worktree: "/worktrees/other",
  }), /inherit its parent worktree/);
});

test("cleanup is allowed only after successful result preservation and master decision", () => {
  const transport = workspaceTransport();
  const registry = createOwnershipRegistry({ runId: "run", workspaceId: "workspace" });
  child(registry, transport, "chief", "master", "CHIEF");
  child(registry, transport, "workflow", "chief", "WORKFLOW");
  child(registry, transport, "sub", "workflow", "SUBWORKFLOW", "/worktrees/sub");

  setOwnershipState(registry, "sub", "failed");
  assert.equal(cleanupOwnership(registry, "sub", { gitClean: true }).eligible, false);
  assert.equal(ownershipStatus(registry).find((entry) => entry.id === "sub").cleaned, false);

  const successful = createOwnershipRegistry({ runId: "success-run", workspaceId: "success-workspace" });
  child(successful, transport, "success-chief", "master", "CHIEF");
  child(successful, transport, "success-workflow", "success-chief", "WORKFLOW");
  child(successful, transport, "success-sub", "success-workflow", "SUBWORKFLOW", "/worktrees/success");
  setOwnershipState(successful, "success-sub", "completed");
  recordOwnershipResult(successful, "success-sub", { resultPersisted: true, masterDecision: true });
  assert.equal(cleanupOwnership(successful, "success-sub", { gitClean: false }).eligible, false);
  assert.equal(cleanupOwnership(successful, "success-sub", { gitClean: true }).eligible, true);
});

test("checkpoint, cancellation, and resume preserve the ownership tree", () => {
  const transport = workspaceTransport();
  const registry = createOwnershipRegistry({ runId: "run", workspaceId: "workspace" });
  child(registry, transport, "chief", "master", "CHIEF");
  child(registry, transport, "workflow", "chief", "WORKFLOW");
  child(registry, transport, "sub", "workflow", "SUBWORKFLOW", "/worktrees/sub");
  child(registry, transport, "worker", "sub", "WORKER");

  checkpointOwnership(registry, "sub", "review-gate");
  assert.equal(ownershipStatus(registry).find((entry) => entry.id === "sub").state, "paused");
  resumeOwnership(registry, "sub");
  cancelOwnershipTree(registry, "sub");
  const statuses = ownershipStatus(registry);
  assert.equal(statuses.find((entry) => entry.id === "sub").state, "cancelled");
  assert.equal(statuses.find((entry) => entry.id === "worker").state, "cancelled");
  assert.equal(statuses.find((entry) => entry.id === "worker").cleaned, false);
});

test("native contract bounds spawning and forbids manual or invalid parent paths", () => {
  const transport = workspaceTransport();
  const registry = createOwnershipRegistry({ runId: "run", workspaceId: "workspace", maxChildren: 1 });
  const pane = transport.open("run", "chief");
  assert.throws(() => registerOwnedChild(registry, {
    id: "chief",
    parentId: "master",
    kind: "CHIEF",
    runId: "run",
    workspaceId: "workspace",
    paneId: pane.id,
    transport: "manual",
  }), /native PiWorkflow/);
  registerOwnedChild(registry, {
    id: "chief",
    parentId: "master",
    kind: "CHIEF",
    runId: "run",
    workspaceId: "workspace",
    paneId: pane.id,
    transport: "native",
  });
  const second = transport.open("run", "second");
  assert.throws(() => registerOwnedChild(registry, {
    id: "second",
    parentId: "master",
    kind: "CHIEF",
    runId: "run",
    workspaceId: "workspace",
    paneId: second.id,
    transport: "native",
  }), /spawn budget/);
  assert.throws(() => registerOwnedChild(registry, {
    id: "bad-worker",
    parentId: "master",
    kind: "WORKER",
    runId: "run",
    workspaceId: "workspace",
    paneId: "bad-pane",
    transport: "native",
  }), /child of CHIEF/);
});

test("documentation keeps native and fallback transports mutually exclusive", () => {
  const ownership = read("skills/pi-herdr-orchestrator/references/nested-ownership.md");
  const supervision = read("skills/pi-herdr-orchestrator/references/supervision.md");
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");
  assert.match(ownership, /one named `workflow`/);
  assert.match(ownership, /native `agent` tool/);
  assert.match(ownership, /direct-session fallback exclusively/);
  assert.match(supervision, /Native PiWorkflow path \(preferred\)/);
  assert.match(supervision, /Direct-session fallback \(exclusive\)/);
  assert.match(supervision, /Never call `herdr agent start`/);
  assert.match(execution, /nested agents inherit that worktree/);
  assert.doesNotMatch(execution, /herdr agent start/);
});
