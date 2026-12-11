// Local PEW journal reader (ORCH-05 E2/E3/E5/E6): reads a workflow run
// recorded on disk by pi-extensible-workflows and returns only the minimal
// join fields (id, state, lineage, agents with parent/session/model,
// budget, model aliases, stamped agent configurations, worktree
// references). Pure raw-JSON parsing of the journal files PEW already
// wrote; no PEW code is imported or copied (ADR-001 license discipline),
// and agent payloads are never retained. A malformed or absent snapshot
// reads as empty configurations/aliases: callers that require a stamp
// fail closed on the empty shape instead of passing on a swallowed error.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const RUN_DIR_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function defaultPewScanRoots() {
  return [join(homedir(), ".pi", "workflows")];
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function listSubdirs(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(dir, entry.name));
  } catch {
    return [];
  }
}

function minimalModel(value) {
  if (typeof value === "string") return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return {
    provider: typeof value.provider === "string" ? value.provider : null,
    model: typeof value.model === "string" ? value.model : null,
    thinking: typeof value.thinking === "string" ? value.thinking : null,
  };
}

function agentSessionIds(agent) {
  const ids = [];
  const push = (value) => { if (typeof value === "string" && value && !ids.includes(value)) ids.push(value); };
  for (const detail of Array.isArray(agent.attemptDetails) ? agent.attemptDetails : []) {
    push(detail?.session?.sessionId ?? detail?.sessionId);
  }
  for (const attempt of Array.isArray(agent.attempts) ? agent.attempts : []) {
    push(attempt?.session?.sessionId ?? attempt?.sessionId);
  }
  push(agent.sessionId);
  return ids;
}

function minimalAgent(agent) {
  if (!agent || typeof agent !== "object") return null;
  const sessionIds = agentSessionIds(agent);
  return {
    id: typeof agent.id === "string" ? agent.id : null,
    name: typeof agent.name === "string" ? agent.name : null,
    label: typeof agent.label === "string" ? agent.label : null,
    state: typeof agent.state === "string" ? agent.state : null,
    parentId: typeof agent.parentId === "string" ? agent.parentId : null,
    structuralPath: Array.isArray(agent.structuralPath)
      ? agent.structuralPath.filter((item) => typeof item === "string")
      : [],
    model: minimalModel(agent.model),
    requestedModel: minimalModel(agent.requestedModel),
    sessionId: sessionIds.at(-1) ?? null,
    sessionIds,
  };
}

// Only the supervisor-registered stamp namespace counts (extensions/
// role-stamp.mjs). A caller-claimed pi-ext-roles settings entry is a
// claim in the launch snapshot, not a stamp, so it never satisfies a
// role check: absent stamp reads null and admission fails closed.
function settingsRole(settings) {
  if (!settings || typeof settings !== "object") return null;
  const role = settings["pi-herdr-orchestrator"]?.role;
  return typeof role === "string" && role ? role : null;
}

function readSnapshot(dir) {
  const snapshotFile = join(dir, "snapshot.json");
  if (!existsSync(snapshotFile)) return null;
  try {
    const parsed = readJson(snapshotFile);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function snapshotJoinFields(snapshot) {
  const modelAliases = {};
  if (snapshot?.modelAliases && typeof snapshot.modelAliases === "object") {
    for (const [alias, target] of Object.entries(snapshot.modelAliases)) {
      if (typeof target === "string") modelAliases[alias] = target;
    }
  }
  const rawConfigurations = snapshot?.agentConfigurations;
  const entries = Array.isArray(rawConfigurations)
    ? rawConfigurations
    : (rawConfigurations && typeof rawConfigurations === "object" ? Object.values(rawConfigurations) : []);
  const agentConfigurations = entries
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      label: typeof item.label === "string" ? item.label : null,
      model: minimalModel(item.model),
      settingsRole: settingsRole(item.settings),
    }));
  return { modelAliases, agentConfigurations };
}

function normalizeRun(dir, state) {
  let summary = null;
  const summaryFile = join(dir, "summary.json");
  if (existsSync(summaryFile)) {
    try { summary = readJson(summaryFile); } catch { summary = null; }
  }
  // State agents carry the E3 join fields (parentId, model, attempt
  // sessions) that summary agents drop; prefer them when present.
  const agentsSource = Array.isArray(state.agents) && state.agents.length
    ? state.agents
    : (Array.isArray(summary?.agents) ? summary.agents : []);
  const snapshot = readSnapshot(dir);
  const snapshotFields = snapshotJoinFields(snapshot);
  let worktrees = [];
  const worktreesFile = join(dir, "worktrees.json");
  if (existsSync(worktreesFile)) {
    const parsed = readJson(worktreesFile);
    if (!Array.isArray(parsed)) throw new Error(`PEW worktrees record is malformed: ${worktreesFile}`);
    worktrees = parsed
      .filter((item) => item && typeof item === "object" && typeof item.path === "string")
      .map((item) => ({
        owner: typeof item.owner === "string" ? item.owner : null,
        path: item.path,
        branch: typeof item.branch === "string" ? item.branch : null,
        cwd: typeof item.cwd === "string" ? item.cwd : item.path,
        base: typeof item.base === "string" ? item.base : null,
      }));
  }
  const retry = state.retry && typeof state.retry === "object" ? state.retry : null;
  return {
    id: state.id,
    state: typeof state.state === "string" ? state.state : null,
    parentRunId: typeof state.parentRunId === "string" ? state.parentRunId : null,
    retry: retry
      ? {
          sourceRunId: typeof retry.sourceRunId === "string" ? retry.sourceRunId : null,
          lineageRootRunId: typeof retry.lineageRootRunId === "string" ? retry.lineageRootRunId : null,
        }
      : null,
    cwd: typeof state.cwd === "string" ? state.cwd : null,
    sessionId: typeof state.sessionId === "string" ? state.sessionId : null,
    agents: agentsSource.map(minimalAgent).filter(Boolean),
    budget: (snapshot?.budget && typeof snapshot.budget === "object" ? snapshot.budget
      : (state.budget && typeof state.budget === "object" ? state.budget : null)),
    budgetVersion: (typeof state.budgetVersion === "number" || typeof state.budgetVersion === "string")
      ? state.budgetVersion
      : null,
    modelAliases: snapshotFields.modelAliases,
    agentConfigurations: snapshotFields.agentConfigurations,
    worktrees,
    dir,
  };
}

// Bounded discovery: <root>/projects/<slug>/sessions/<session>/runs/<runId>/.
// The runId is needed to locate the directory; the record is trusted only
// when state.id equals the claimed runId. Zero matches -> null; two distinct
// directories claiming the same runId -> ambiguous (fail closed upstream).
export function readPewRun({ runId, scanRoots = defaultPewScanRoots() } = {}) {
  if (typeof runId !== "string" || !RUN_DIR_NAME.test(runId) || runId.includes("..")) {
    throw new Error(`invalid PEW run identifier: ${runId}`);
  }
  const matches = [];
  for (const root of scanRoots ?? []) {
    for (const project of listSubdirs(join(root, "projects"))) {
      for (const session of listSubdirs(join(project, "sessions"))) {
        const dir = join(session, "runs", runId);
        const stateFile = join(dir, "state.json");
        if (!existsSync(stateFile)) continue;
        let state;
        try {
          state = readJson(stateFile);
        } catch {
          continue;
        }
        if (!state || typeof state !== "object" || state.id !== runId) continue;
        matches.push(normalizeRun(dir, state));
      }
    }
  }
  if (matches.length > 1) {
    throw new Error(`ambiguous PEW run ${runId}: ${matches.length} journal directories claim it`);
  }
  return matches[0] ?? null;
}

export function createPewRunReader({ scanRoots } = {}) {
  const roots = Object.freeze([...(scanRoots ?? defaultPewScanRoots())]);
  return ({ runId } = {}) => readPewRun({ runId, scanRoots: roots });
}
