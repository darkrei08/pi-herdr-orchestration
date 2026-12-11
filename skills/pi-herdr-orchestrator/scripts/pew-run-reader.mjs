// Local PEW journal reader (ORCH-05 E2): reads a workflow run recorded on
// disk by pi-extensible-workflows and returns only the minimal join fields
// (id, state, lineage, agents, worktree references). Pure raw-JSON parsing of
// the journal files PEW already wrote; no PEW code is imported or copied
// (ADR-001 license discipline), and agent payloads are never retained.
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

function minimalAgent(agent) {
  if (!agent || typeof agent !== "object") return null;
  return {
    id: typeof agent.id === "string" ? agent.id : null,
    name: typeof agent.name === "string" ? agent.name : null,
    state: typeof agent.state === "string" ? agent.state : null,
  };
}

function normalizeRun(dir, state) {
  let summary = null;
  const summaryFile = join(dir, "summary.json");
  if (existsSync(summaryFile)) {
    try { summary = readJson(summaryFile); } catch { summary = null; }
  }
  const agentsSource = Array.isArray(summary?.agents) && summary.agents.length
    ? summary.agents
    : (Array.isArray(state.agents) ? state.agents : []);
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
