import { execFile } from "node:child_process";
import { canCloseSession, duplicateDecision, resolveModelGate } from "./companion-controller.mjs";

//NOTE: pane resource cap for the companion pane shell (ADR-002 section 8). Verified against `herdr pane split --help` (Herdr 0.9.5): split accepts `--env KEY=VALUE`; `herdr agent start --help` exposes no env flag, so the env is applied at split time and also carried in every plan/result as `paneEnv`.
export const COMPANION_PANE_ENV = Object.freeze({ NODE_OPTIONS: "--max-old-space-size=1024" });
export const DEFAULT_TRANSPORT_TIMEOUT_MS = 30000;
export const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;

//NOTE: placeholder pane id used only inside dry-run plans: the real id exists only after a live split, so planned agent-start/prompt argv cannot name it yet. It contains no whitespace, so it passes the same argv validation as a real pane id.
const PLANNED_PANE_ID = "<split-result>";

function blocked(reason) {
  return { status: "BLOCKED", reason };
}

function isValidId(value) {
  return typeof value === "string" && value.trim() !== "" && !/\s/.test(value);
}

function identityNameOf(identity) {
  if (typeof identity === "string") return identity;
  if (identity !== null && typeof identity === "object") return identity.name;
  return undefined;
}

//NOTE: a refused builder returns {status:"BLOCKED", reason}; a valid builder returns the argv array. Callers discriminate with Array.isArray.
//NOTE: `--direction right` is included because it is verified, not invented: `herdr pane split --help` (0.9.5) lists it, and a live probe split without it was rejected with a usage error naming `--direction right|down` as required; the same probe with it succeeded and returned `focused:false`.
export function buildSplitArgv({ leadPaneId } = {}) {
  if (!isValidId(leadPaneId)) return blocked("leadPaneId is required and must not contain whitespace; the Lead pane is explicit, never guessed");
  return ["herdr", "pane", "split", leadPaneId, "--direction", "right", "--no-focus"];
}

//NOTE: verified against `herdr agent start --help` (Herdr 0.9.5): agent start has no model/effort/env flags of its own; its `[-- [AGENT_ARG]...]` passthrough is the verified mechanism, and the pi agent accepts `--model` plus `--thinking` for effort (verified against `pi --help`). Model/effort therefore ride after `--`, never as invented herdr flags.
export function buildAgentStartArgv({ paneId, identity, modelRecord, currentSessionId = null } = {}) {
  if (!isValidId(paneId)) return blocked("paneId is required and must not contain whitespace");
  const identityName = identityNameOf(identity);
  if (!isValidId(identityName)) return blocked("identity is required and must not contain whitespace");
  const gate = resolveModelGate(modelRecord, { currentSessionId });
  if (gate.status !== "OK") return blocked(`model gate BLOCKED: ${gate.reason}`);
  const argv = ["herdr", "agent", "start", identityName, "--kind", "pi", "--pane", paneId, "--", "--model", gate.model];
  if (gate.effort !== null && gate.effort !== undefined) argv.push("--thinking", gate.effort);
  return argv;
}

export function buildPromptArgv({ paneId, requestId, identity, text } = {}) {
  if (!isValidId(paneId)) return blocked("paneId is required and must not contain whitespace");
  if (!isValidId(requestId)) return blocked("requestId is required and must not contain whitespace; delivery evidence is request-id based");
  const identityName = identityNameOf(identity);
  if (!isValidId(identityName)) return blocked("identity is required and must not contain whitespace");
  if (typeof text !== "string" || text.trim() === "") return blocked("prompt text is required");
  const markedText = `[companion:${identityName} request:${requestId}] ${text}`;
  return ["herdr", "agent", "prompt", paneId, markedText];
}

export function buildCloseArgv({ paneId } = {}) {
  if (!isValidId(paneId)) return blocked("paneId is required and must not contain whitespace");
  return ["herdr", "pane", "close", paneId];
}

function splitArgvWithEnv(splitArgv) {
  return [...splitArgv, "--env", `NODE_OPTIONS=${COMPANION_PANE_ENV.NODE_OPTIONS}`];
}

function normalizeTimeout(timeoutMs) {
  return Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TRANSPORT_TIMEOUT_MS;
}

//NOTE: default runner mirrors the controller's defaultExec hygiene: structured execFile with shell:false, bounded output, and GH_REPO plus every GIT_* variable stripped so a scoped child can never be retargeted. It resolves (never rejects) with an integer status so callers have one failure shape.
export function defaultRunner(argv, { timeoutMs } = {}) {
  const [file, ...args] = argv;
  const env = { ...process.env };
  delete env.GH_REPO;
  for (const key of Object.keys(env)) {
    if (key.startsWith("GIT_")) delete env[key];
  }
  return new Promise((resolvePromise) => {
    execFile(file, args, { encoding: "utf8", maxBuffer: DEFAULT_MAX_OUTPUT_BYTES, shell: false, env, timeout: normalizeTimeout(timeoutMs) }, (error, stdout, stderr) => {
      if (error === null || error === undefined) {
        resolvePromise({ stdout: stdout ?? "", stderr: stderr ?? "", status: 0 });
        return;
      }
      const status = Number.isInteger(error.code) ? error.code : 1;
      resolvePromise({ stdout: error.stdout ?? "", stderr: error.stderr ?? String(stderr ?? ""), status, code: error.code });
    });
  });
}

async function runStep(runner, argv, timeoutMs) {
  try {
    const result = await runner(argv, { timeoutMs });
    if (result === null || typeof result !== "object") return { ok: false, stdout: "", reason: "runner returned a malformed result" };
    if (Number.isInteger(result.status) && result.status !== 0) return { ok: false, stdout: typeof result.stdout === "string" ? result.stdout : "", reason: `exit ${result.status}`, code: typeof result.code === "string" ? result.code : undefined };
    if (!Number.isInteger(result.status) && typeof result.stdout !== "string") return { ok: false, stdout: "", reason: "runner returned a malformed result without string stdout" };
    return { ok: true, stdout: typeof result.stdout === "string" ? result.stdout : "" };
  } catch (error) {
    return { ok: false, stdout: "", reason: error instanceof Error ? error.message : String(error), code: error?.code };
  }
}

function parseSplitPaneId(stdout) {
  if (typeof stdout !== "string" || stdout.trim() === "") return null;
  let parsed = null;
  try {
    parsed = JSON.parse(stdout.trim());
  } catch {
    const start = stdout.indexOf("{");
    const end = stdout.lastIndexOf("}");
    if (start === -1 || end <= start) return null;
    try {
      parsed = JSON.parse(stdout.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  if (parsed === null || typeof parsed !== "object") return null;
  //NOTE: the real Herdr 0.9.5 split envelope is {result:{pane:{pane_id}}} (live-probe verified) and its top-level `id` is the request id ("cli:pane:split"), never a pane id; result.* therefore wins over the flat pane_id/id fixtures.
  //NOTE: top-level `id` fields are excluded on purpose: in the real envelope they carry the request id ("cli:pane:split"), never a pane id, so accepting them would silently adopt a non-pane token.
  const candidate = parsed.result?.pane?.pane_id ?? parsed.result?.pane?.id ?? parsed.result?.pane_id ?? parsed.pane_id ?? parsed.pane?.pane_id ?? parsed.pane?.id ?? parsed.paneId;
  return isValidId(candidate) ? candidate : null;
}

function planSteps({ leadPaneId, identity, modelRecord, promptText, requestId, priorRequests, currentSessionId }) {
  const splitArgv = buildSplitArgv({ leadPaneId });
  if (!Array.isArray(splitArgv)) return { refusal: splitArgv };
  const startArgv = buildAgentStartArgv({ paneId: PLANNED_PANE_ID, identity, modelRecord, currentSessionId });
  if (!Array.isArray(startArgv)) return { refusal: startArgv };
  const duplicate = duplicateDecision({ requestId, identity, priorRequests });
  const hasPrompt = typeof promptText === "string" && promptText.trim() !== "";
  let promptArgv = null;
  if (hasPrompt && !duplicate.suppress) {
    promptArgv = buildPromptArgv({ paneId: PLANNED_PANE_ID, requestId, identity, text: promptText });
    if (!Array.isArray(promptArgv)) return { refusal: promptArgv };
  }
  const planned = [splitArgvWithEnv(splitArgv), startArgv];
  if (promptArgv !== null) planned.push(promptArgv);
  return { planned, duplicateSuppressed: duplicate.suppress === true && hasPrompt };
}

//NOTE: dry-run planning is pure: it validates every builder up front and never touches a runner, so a BLOCKED model gate or a missing Lead pane refuses before any pane exists.
export function planTransport(args = {}) {
  const { priorRequests = [] } = args;
  const result = planSteps({ ...args, priorRequests });
  if (result.refusal !== undefined) {
    return { status: "BLOCKED", reason: result.refusal.reason, paneEnv: { ...COMPANION_PANE_ENV }, planned: [], executed: [] };
  }
  const payload = { status: "DRY_RUN", reason: null, paneEnv: { ...COMPANION_PANE_ENV }, planned: result.planned, executed: [] };
  if (result.duplicateSuppressed) payload.duplicateSuppressed = true;
  return payload;
}

export async function executeTransport({
  leadPaneId,
  identity,
  modelRecord,
  promptText,
  requestId,
  ownedSessions = [],
  priorRequests = [],
  runner,
  live = false,
  timeoutMs,
  currentSessionId = null,
} = {}) {
  const timeout = normalizeTimeout(timeoutMs);
  const planArgs = { leadPaneId, identity, modelRecord, promptText, requestId, priorRequests, currentSessionId };
  const plannedResult = planSteps(planArgs);
  if (plannedResult.refusal !== undefined) {
    return { status: "BLOCKED", reason: plannedResult.refusal.reason, paneEnv: { ...COMPANION_PANE_ENV }, planned: [], executed: [] };
  }
  if (!live) {
    const payload = { status: "DRY_RUN", reason: null, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed: [] };
    if (plannedResult.duplicateSuppressed) payload.duplicateSuppressed = true;
    return payload;
  }
  const run = typeof runner === "function" ? runner : defaultRunner;
  const executed = [];
  const send = async (argv) => {
    executed.push([...argv]);
    return runStep(run, argv, timeout);
  };
  const probe = await send(["herdr", "--version"]);
  if (!probe.ok) {
    //NOTE: only a missing binary is NOT_APPLICABLE; a present-but-broken Herdr is UNKNOWN (still zero mutations either way).
    const absent = probe.code === "ENOENT" || /ENOENT/.test(probe.reason ?? "");
    return { status: absent ? "NOT_APPLICABLE" : "UNKNOWN", reason: `herdr probe failed: ${probe.reason}`, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
  }
  const splitArgv = splitArgvWithEnv(buildSplitArgv({ leadPaneId }));
  const split = await send(splitArgv);
  if (!split.ok) {
    return { status: "UNKNOWN", reason: `split failed: ${split.reason}`, failedStep: "split", cleanup: "not-needed", paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
  }
  const paneId = parseSplitPaneId(split.stdout);
  if (paneId === null) {
    return { status: "UNKNOWN", reason: "split stdout did not yield a pane id (pane_id/id JSON field expected); aborting with no further mutation calls", failedStep: "split", cleanup: "not-needed", paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
  }
  const failWithCleanup = async (failedStep, reason) => {
    const identityName = identityNameOf(identity);
    const closeCheck = canCloseSession({ sessionName: identityName, paneId, ownedSessions });
    if (!closeCheck.allowed) {
      return { status: "UNKNOWN", reason, failedStep, cleanup: "refused", cleanupReason: closeCheck.reason, paneId, requestId, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
    }
    const close = await send(buildCloseArgv({ paneId }));
    if (!close.ok) {
      return { status: "UNKNOWN", reason, failedStep, cleanup: "failed", cleanupReason: `cleanup close failed: ${close.reason}`, paneId, requestId, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
    }
    return { status: "UNKNOWN", reason, failedStep, cleanup: "done", paneId, requestId, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
  };
  const startArgv = buildAgentStartArgv({ paneId, identity, modelRecord, currentSessionId });
  const start = await send(startArgv);
  if (!start.ok) return failWithCleanup("agent-start", `agent start failed: ${start.reason}`);
  if (plannedResult.duplicateSuppressed) {
    return { status: "OK", paneId, requestId, duplicateSuppressed: true, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
  }
  const hasPrompt = typeof promptText === "string" && promptText.trim() !== "";
  if (hasPrompt) {
    const promptArgv = buildPromptArgv({ paneId, requestId, identity, text: promptText });
    const prompt = await send(promptArgv);
    if (!prompt.ok) return failWithCleanup("prompt", `prompt send failed: ${prompt.reason}`);
  }
  return { status: "OK", paneId, requestId, paneEnv: { ...COMPANION_PANE_ENV }, planned: plannedResult.planned, executed };
}
