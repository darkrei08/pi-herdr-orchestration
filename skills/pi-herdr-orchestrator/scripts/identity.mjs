const ROLE_NAMES = new Set(["master", "chief", "worker"]);

function requireString(value, name) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${name} is required`);
  return value.trim();
}

function copyArray(value, name) {
  if (!Array.isArray(value)) throw new Error(`${name} must be an array`);
  return [...value];
}

export function canonicalTabLabel({ role, department, task, worker } = {}) {
  const normalizedRole = requireString(role, "role").toLowerCase();
  if (!ROLE_NAMES.has(normalizedRole)) throw new Error(`invalid role: ${normalizedRole}`);
  if (normalizedRole === "master") return "[MASTER] Pi Herdr Orchestrator";
  if (normalizedRole === "chief") {
    const name = requireString(department, "department").toUpperCase();
    return `[CHIEF/${name}] ${requireString(task ?? "Coordination", "task")}`;
  }
  return `[${requireString(task, "task")}] ${requireString(worker, "worker")}`;
}

export function reconcileAgentIdentity({ role, department, task, worker, liveAgent = null, tab = null } = {}) {
  const expectedWorker = requireString(worker, "worker");
  const expectedLabel = canonicalTabLabel({ role, department, task, worker: expectedWorker });
  const observedWorker = liveAgent?.name ?? null;
  const status = !liveAgent ? "missing" : observedWorker === expectedWorker ? "exact" : "drift";
  const observedLabel = tab?.label ?? null;

  return {
    status,
    authority: "agent-name",
    identity: {
      expected_worker: expectedWorker,
      observed_worker: observedWorker,
    },
    observed: {
      worker: observedWorker,
      session: liveAgent?.agent_session?.value ?? null,
      pane: liveAgent?.pane_id ?? null,
      tab: liveAgent?.tab_id ?? tab?.tab_id ?? null,
      workspace: liveAgent?.workspace_id ?? null,
    },
    presentation: {
      expected_label: expectedLabel,
      observed_label: observedLabel,
      label_drift: Boolean(observedLabel && observedLabel !== expectedLabel),
    },
  };
}

export function workflowAgentOptions({ role, department, task, worker, skills = [], extensions = [], worktree } = {}) {
  const options = {
    label: canonicalTabLabel({ role, department, task, worker }),
    skills: copyArray(skills, "skills"),
    extensions: copyArray(extensions, "extensions"),
  };
  if (worktree !== undefined) options.worktree = requireString(worktree, "worktree");
  return options;
}
