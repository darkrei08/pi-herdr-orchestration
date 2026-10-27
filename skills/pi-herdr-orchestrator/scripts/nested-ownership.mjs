const CHILD_KIND = Object.freeze({
  MASTER: "CHIEF",
  CHIEF: "WORKFLOW",
  WORKFLOW: "SUBWORKFLOW",
  SUBWORKFLOW: "WORKER",
});

const ACTIVE_STATES = new Set(["queued", "running", "waiting_for_child", "paused"]);
const TERMINAL_STATES = new Set(["completed", "failed", "cancelled"]);

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) throw new Error(`${name} is required`);
  return value.trim();
}

function node(registry, id) {
  const found = registry.nodes.get(id);
  if (!found) throw new Error(`unknown ownership node: ${id}`);
  return found;
}

function childKind(parentKind, kind) {
  if (CHILD_KIND[parentKind] !== kind) {
    throw new Error(`${kind} must be a child of ${CHILD_KIND[parentKind] ?? "a valid parent"}`);
  }
}

export const OWNERSHIP_KINDS = Object.freeze(["MASTER", "CHIEF", "WORKFLOW", "SUBWORKFLOW", "WORKER"]);
export const OWNERSHIP_STATES = Object.freeze(["queued", "running", "waiting_for_child", "paused", "completed", "failed", "cancelled"]);

export function createOwnershipRegistry({ runId, workspaceId, maxChildren = 16 }) {
  requireText(runId, "runId");
  requireText(workspaceId, "workspaceId");
  if (!Number.isSafeInteger(maxChildren) || maxChildren < 1) throw new Error("maxChildren must be a positive integer");

  const master = {
    id: "master",
    parentId: null,
    kind: "MASTER",
    runId,
    workspaceId,
    paneId: null,
    worktree: null,
    state: "running",
    resultPersisted: false,
    masterDecision: false,
    cleaned: false,
  };

  return { runId, workspaceId, maxChildren, nodes: new Map([[master.id, master]]), childCount: 0 };
}

export function registerOwnedChild(registry, input) {
  const id = requireText(input?.id, "id");
  const parentId = requireText(input?.parentId, "parentId");
  const kind = requireText(input?.kind, "kind").toUpperCase();
  const runId = requireText(input?.runId, "runId");
  const workspaceId = requireText(input?.workspaceId, "workspaceId");
  const paneId = requireText(input?.paneId, "paneId");
  const transport = requireText(input?.transport, "transport");
  const parent = node(registry, parentId);

  if (registry.nodes.has(id)) throw new Error(`duplicate ownership node: ${id}`);
  if (!OWNERSHIP_KINDS.includes(kind) || kind === "MASTER") throw new Error(`invalid child kind: ${kind}`);
  childKind(parent.kind, kind);
  if (runId !== registry.runId || workspaceId !== registry.workspaceId) throw new Error("child must remain in the parent workflow run and workspace");
  if (transport !== "native") throw new Error("workflow children require native PiWorkflow transport");
  if ([...registry.nodes.values()].some((candidate) => candidate.paneId === paneId)) throw new Error(`duplicate pane ownership: ${paneId}`);
  if (registry.childCount >= registry.maxChildren) throw new Error("child spawn budget exhausted");

  const worktree = input.worktree === undefined || input.worktree === null ? parent.worktree : requireText(input.worktree, "worktree");
  if (kind === "SUBWORKFLOW" && !worktree) throw new Error("subworkflow requires an isolated worktree");
  if (kind === "SUBWORKFLOW" && [...registry.nodes.values()].some((candidate) => candidate.kind === "SUBWORKFLOW" && candidate.worktree === worktree)) {
    throw new Error("subworkflow worktree must be unique");
  }
  if (parent.worktree && worktree !== parent.worktree) throw new Error("nested child must inherit its parent worktree");

  const child = {
    id,
    parentId,
    kind,
    runId,
    workspaceId,
    paneId,
    worktree: worktree ?? null,
    state: "queued",
    resultPersisted: false,
    masterDecision: false,
    cleaned: false,
  };
  registry.nodes.set(id, child);
  registry.childCount += 1;
  return child;
}

export function setOwnershipState(registry, id, state) {
  if (!OWNERSHIP_STATES.includes(state)) throw new Error(`invalid ownership state: ${state}`);
  const current = node(registry, id);
  if (current.cleaned) throw new Error("cleaned ownership cannot change state");
  if (TERMINAL_STATES.has(current.state) && current.state !== state) throw new Error("terminal ownership cannot change state");
  current.state = state;
  return current;
}

export function recordOwnershipResult(registry, id, { resultPersisted = false, masterDecision = false } = {}) {
  const current = node(registry, id);
  current.resultPersisted ||= resultPersisted === true;
  current.masterDecision ||= masterDecision === true;
  return current;
}

export function checkpointOwnership(registry, id, checkpoint) {
  const current = node(registry, id);
  if (!ACTIVE_STATES.has(current.state)) throw new Error("only active ownership can checkpoint");
  current.state = "paused";
  current.checkpoint = requireText(checkpoint, "checkpoint");
  return current;
}

export function resumeOwnership(registry, id) {
  const current = node(registry, id);
  if (current.state !== "paused") throw new Error("only paused ownership can resume");
  current.state = "running";
  return current;
}

export function cancelOwnershipTree(registry, id) {
  const current = node(registry, id);
  for (const candidate of registry.nodes.values()) {
    let ancestor = candidate;
    while (ancestor.parentId) {
      if (ancestor.parentId === current.id) {
        ancestor.state = "cancelled";
        break;
      }
      ancestor = registry.nodes.get(ancestor.parentId);
    }
  }
  current.state = "cancelled";
  return current;
}

export function cleanupOwnership(registry, id, { gitClean = false } = {}) {
  const current = node(registry, id);
  const eligible = current.state === "completed" && current.resultPersisted && current.masterDecision && gitClean;
  if (!eligible) return { eligible: false, node: current };
  current.cleaned = true;
  return { eligible: true, node: current };
}

export function ownershipStatus(registry) {
  return [...registry.nodes.values()].map(({ id, parentId, kind, runId, workspaceId, paneId, worktree, state, checkpoint, resultPersisted, masterDecision, cleaned }) => ({
    id,
    parentId,
    kind,
    runId,
    workspaceId,
    paneId,
    worktree,
    state,
    ...(checkpoint ? { checkpoint } : {}),
    resultPersisted,
    masterDecision,
    cleaned,
  }));
}
