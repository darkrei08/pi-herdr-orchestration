#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDevelopmentPlan, canonicalPath } from "./worktree-factory.mjs";

export const UI_MARKER = "↓ Jump to latest message · Ctrl+End";
export const BOOTSTRAP_BASELINE_DEFINITION = "a checkout is on the baseline when its branch is main, or its HEAD is detached at refs/remotes/origin/main; anything else is not the baseline and is refused before mutation";

function bootstrapBaselineDefinition(integrationBranch) {
  return integrationBranch === "main"
    ? BOOTSTRAP_BASELINE_DEFINITION
    : `a checkout is on the baseline when its branch is main or its configured integration branch (${integrationBranch}), or its HEAD is detached at refs/remotes/origin/main; anything else is not the baseline and is refused before mutation`;
}

function projectSlug(projectName) {
  return projectName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "repository";
}

export function buildTabLabel(projectName) {
  return `${projectSlug(projectName)}-dev`;
}

function bootstrapPrompt(token) {
  return `Run exactly: printf '%s\\n' '${token}'; pwd; git branch --show-current; printf '%s\\n' '${token}_END'; report the exact command output and make no changes.`;
}

function terminalText(value) {
  return value
    .replace(/\u001b\][^\u0007]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
    .replaceAll("\r", "");
}

function commandResult(command, args, cwd, timeoutMs = 30_000) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 2 * 1024 * 1024,
  });
  return {
    code: result.error ? (result.status ?? 1) : (result.status ?? 0),
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

function gitValue(targetDir, args) {
  const result = commandResult("git", ["-C", targetDir, ...args], targetDir);
  return result.code === 0 ? result.stdout.trim() : null;
}

export function readBootstrapBaseline(targetDir) {
  return {
    branch: gitValue(targetDir, ["branch", "--show-current"]) ?? "",
    head: gitValue(targetDir, ["rev-parse", "HEAD"]),
    originMain: gitValue(targetDir, ["rev-parse", "--verify", "refs/remotes/origin/main"]),
  };
}

export function isBootstrapBaseline({ branch, head, originMain }, integrationBranch = "main") {
  return branch === "main" || branch === integrationBranch || (!branch && Boolean(head && originMain && head === originMain));
}

export function bootstrapBaselineFailure(status, integrationBranch = "main") {
  if (isBootstrapBaseline(status, integrationBranch)) return null;
  const { branch, head, originMain } = status;
  const definition = bootstrapBaselineDefinition(integrationBranch);
  return branch
    ? `current branch ${branch}; ${definition}`
    : `detached HEAD ${head ?? "unknown"}; ${definition}${originMain ? ` (origin/main is ${originMain})` : ""}`;
}

function parseEnvelope(output, label) {
  try {
    const parsed = JSON.parse(output);
    if (parsed?.error) throw new Error(`${label}: ${parsed.error.message ?? "command failed"}`);
    return parsed.result ?? parsed;
  } catch (error) {
    throw new Error(`${label}: invalid JSON response (${error.message})`, { cause: error });
  }
}

function git(root, args, timeoutMs = 30_000) {
  const result = commandResult("git", ["-C", root, ...args], root, timeoutMs);
  if (result.code !== 0) throw new Error(`git ${args.join(" ")}: ${result.stderr.trim() || `exit ${result.code}`}`);
  return result.stdout;
}

function nulPaths(output) {
  return output.split("\0").filter(Boolean);
}

function statusEntries(status) {
  const tokens = nulPaths(status);
  const entries = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const entry = tokens[index];
    const state = entry.slice(0, 2);
    entries.push({ state, path: entry.slice(3) });
    if (state.includes("R") || state.includes("C")) {
      entries.push({ state, path: tokens[index + 1] });
      index += 1;
    }
  }
  return entries;
}

function statusPaths(status) {
  return statusEntries(status).map(({ path }) => path);
}

function diffPaths(root, ...revisions) {
  return nulPaths(git(root, ["diff", "--name-only", "-z", ...revisions]));
}

function changedPathsBetween(before, after) {
  const beforeStates = new Map(before.map(({ path, ...state }) => [path, JSON.stringify(state)]));
  const afterStates = new Map(after.map(({ path, ...state }) => [path, JSON.stringify(state)]));
  return [...new Set([...beforeStates.keys(), ...afterStates.keys()])]
    .filter((path) => beforeStates.get(path) !== afterStates.get(path));
}

function changedSetPaths(before, after) {
  return [...new Set([...before, ...after])]
    .filter((path) => !before.includes(path) || !after.includes(path));
}

function readBootstrapWorktreeState(root) {
  // Ignored files count as changes.
  const status = git(root, ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching", "-z"]);
  const untrackedPaths = [...new Set([
    ...nulPaths(git(root, ["ls-files", "--others", "--exclude-standard", "-z"])),
    ...nulPaths(git(root, ["ls-files", "--others", "--ignored", "--exclude-standard", "-z"])),
  ])].sort();
  const paths = [...new Set([...statusPaths(status), ...untrackedPaths])].sort();
  return {
    commit: git(root, ["rev-parse", "HEAD"]).trim(),
    status,
    diff: git(root, ["diff", "--binary", "HEAD"]),
    diffPaths: diffPaths(root, "HEAD"),
    paths: paths.map((path) => ({ path, hash: commandResult("git", ["-C", root, "hash-object", "--", path], root).stdout.trim() })),
  };
}

function verifyBootstrapWorktree(before, after, root) {
  const changedPaths = new Set([
    ...changedPathsBetween(statusEntries(before.status), statusEntries(after.status)),
    ...changedSetPaths(before.diffPaths, after.diffPaths),
    ...changedPathsBetween(before.paths, after.paths),
  ]);
  if (before.commit !== after.commit) {
    for (const path of diffPaths(root, before.commit, after.commit)) changedPaths.add(path);
  }
  const unchanged = before.status === after.status
    && before.diff === after.diff
    && JSON.stringify(before.paths) === JSON.stringify(after.paths);
  return {
    commit: before.commit === after.commit,
    worktree: unchanged,
    previousCommit: before.commit,
    currentCommit: after.commit,
    changedPaths: [...changedPaths].sort(),
  };
}

function worktreeEntries(porcelain) {
  const entries = [];
  let current = null;
  for (const line of porcelain.split("\n")) {
    if (line.startsWith("worktree ")) {
      current = { path: line.slice(9).trim(), branch: null, prunable: false };
      entries.push(current);
    } else if (line.startsWith("branch refs/heads/") && current) {
      current.branch = line.slice("branch refs/heads/".length).trim();
    } else if (line.startsWith("prunable") && current) {
      current.prunable = true;
    } else if (!line.trim()) {
      current = null;
    }
  }
  return entries;
}

function assertWorkflowOwner(targetDir) {
  const markerPath = join(targetDir, ".pi", "workflow-owner.json");
  if (!existsSync(markerPath)) return;
  let marker;
  try {
    marker = JSON.parse(readFileSync(markerPath, "utf8"));
  } catch {
    throw new Error("workflow owner marker is invalid; manual takeover approval is required");
  }
  if (marker?.workflowOwner !== "pi-herdr-orchestrator") {
    throw new Error(`workflow owner ${marker?.workflowOwner ?? "unknown"} is already configured; manual takeover approval is required`);
  }
}

function assertWorkflowTransport(targetDir) {
  const settingsPath = join(targetDir, ".pi", "pi-extensible-workflows", "settings.json");
  if (!existsSync(settingsPath)) throw new Error("PiWorkflow settings are missing; run init-repository --apply first");
  let settings;
  try {
    settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  } catch {
    throw new Error("invalid PiWorkflow settings; bootstrap is disabled");
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)
    || settings.extensionSettings?.herdr?.enableFullyInspectableMode !== true) {
    throw new Error("invalid PiWorkflow settings; enableFullyInspectableMode is required");
  }
}

export function buildDevWorktreePlan(root, worktreePath = join(root, ".worktrees", "dev")) {
  const plan = buildDevelopmentPlan(root);
  return worktreePath === join(root, ".worktrees", "dev") ? plan : {
    ...plan,
    path: resolve(worktreePath),
    args: ["worktree", "add", "-b", "dev", resolve(worktreePath), "origin/main"],
  };
}

function agentName(projectName) {
  return `lead-${projectSlug(projectName)}`;
}

export function inferProjectName(targetDir) {
  const commonDir = commandResult("git", ["-C", targetDir, "rev-parse", "--git-common-dir"], targetDir);
  if (commonDir.code === 0 && commonDir.stdout.trim()) {
    return basename(dirname(resolve(targetDir, commonDir.stdout.trim())));
  }
  return basename(resolve(targetDir));
}

export function buildBootstrapPlan({ workspaceId, cwd, projectName, paneId, rootTabId = null, promptToken = "BOOTSTRAP_CHECK" }) {
  const name = agentName(projectName);
  const label = buildTabLabel(projectName);
  const commands = [
    ["tab", "create", "--workspace", workspaceId, "--cwd", cwd, "--label", label, "--focus"],
    ["agent", "start", name, "--kind", "pi", "--pane", paneId],
    ["agent", "prompt", name, bootstrapPrompt(promptToken)],
    ["pane", "read", paneId, "--source", "recent", "--format", "text", "--lines", "200"],
  ];
  if (rootTabId) commands.push(["tab", "close", rootTabId]);
  return { agent: name, label, commands, expectedBranch: "dev", expectedMarker: UI_MARKER };
}

export function assertBootstrapBaseline(targetDir) {
  const repository = commandResult("git", ["-C", targetDir, "rev-parse", "--git-dir"], targetDir);
  if (repository.code !== 0 || !repository.stdout.trim()) {
    throw new Error("target is not a Git repository; bootstrap requires origin/main");
  }
  const origin = commandResult("git", ["-C", targetDir, "remote", "get-url", "origin"], targetDir);
  if (origin.code !== 0 || !origin.stdout.trim()) {
    throw new Error("origin remote is missing; bootstrap requires origin/main");
  }
  const status = readBootstrapBaseline(targetDir);
  if (!status.originMain) {
    throw new Error("origin/main is not resolvable; bootstrap requires origin/main");
  }
  const failure = bootstrapBaselineFailure(status);
  if (failure) throw new Error(failure);
}

export function workspaceIdentityPaths(repositoryRoot) {
  const commonDirResult = commandResult("git", ["-C", repositoryRoot, "rev-parse", "--git-common-dir"], repositoryRoot);
  const commonDir = commonDirResult.code === 0 && commonDirResult.stdout.trim()
    ? canonicalPath(resolve(repositoryRoot, commonDirResult.stdout.trim()))
    : null;
  return [canonicalPath(repositoryRoot), commonDir].filter(Boolean);
}

export function workspaceMatchesRepository(workspace, paths) {
  return [workspace.worktree?.repo_root, workspace.worktree?.checkout_path]
    .filter(Boolean)
    .some((path) => paths.includes(canonicalPath(path)));
}

export function workspaceIdentityConflict(workspaces, projectName, targetDir, paths) {
  const match = workspaces.find((workspace) => workspaceMatchesRepository(workspace, paths));
  const conflict = workspaces.find((workspace) => workspace.label === projectName && !workspaceMatchesRepository(workspace, paths));
  if (match || !conflict) return null;
  const recordedPaths = [conflict.worktree?.repo_root, conflict.worktree?.checkout_path].filter(Boolean).join(", ") || "<none recorded>";
  const error = new Error(`workspace "${conflict.label}" (${conflict.workspace_id}) matches only by label; target ${targetDir}; recorded path(s): ${recordedPaths}; refusing reuse to preserve repository identity`);
  error.code = "HERDR_WORKSPACE_IDENTITY_CONFLICT";
  return error;
}

export function assertWorkspaceIdentity({ repositoryRoot, projectName, timeoutMs, run = runHerdr } = {}) {
  const listed = run(["workspace", "list"], timeoutMs);
  const workspaces = listed.workspaces ?? [];
  const paths = workspaceIdentityPaths(repositoryRoot);
  const conflict = workspaceIdentityConflict(workspaces, projectName, repositoryRoot, paths);
  if (conflict) throw conflict;
  return { workspaces, paths };
}

function ensureDevWorktree(targetDir, requestedPath) {
  const plan = buildDevWorktreePlan(targetDir, requestedPath);
  const entries = worktreeEntries(git(targetDir, ["worktree", "list", "--porcelain"]));
  const existing = entries.find((entry) => entry.branch === "dev");
  if (existing) {
    if (existing.prunable || !existsSync(existing.path)) {
      throw new Error("existing dev worktree registration is stale or prunable");
    }
    if (canonicalPath(existing.path) === canonicalPath(targetDir)) {
      throw new Error("development branch must be checked out outside repository root");
    }
    const baseline = commandResult("git", ["-C", targetDir, "merge-base", "--is-ancestor", "origin/main", "dev"], targetDir);
    if (baseline.code !== 0) throw new Error("existing dev branch is not based on origin/main");
    return { ...plan, path: resolve(existing.path), created: false };
  }

  if (existsSync(plan.path)) throw new Error(`development worktree path already exists but is not registered: ${plan.path}`);
  mkdirSync(dirname(plan.path), { recursive: true });
  const branch = commandResult("git", ["-C", targetDir, "show-ref", "--verify", "--quiet", "refs/heads/dev"], targetDir);
  if (branch.code === 0) {
    const baseline = commandResult("git", ["-C", targetDir, "merge-base", "--is-ancestor", "origin/main", "dev"], targetDir);
    if (baseline.code !== 0) throw new Error("existing dev branch is not based on origin/main");
  }
  const args = branch.code === 0
    ? ["-C", targetDir, "worktree", "add", plan.path, "dev"]
    : ["-C", targetDir, ...plan.args];
  const created = commandResult("git", args, targetDir);
  if (created.code !== 0) throw new Error(`development worktree creation failed: ${created.stderr.trim() || `exit ${created.code}`}`);
  return { ...plan, created: true };
}

function runHerdr(args, timeoutMs) {
  const result = commandResult("herdr", args, undefined, timeoutMs);
  if (result.code !== 0) throw new Error(`herdr ${args.join(" ")}: ${result.stderr.trim() || `exit ${result.code}`}`);
  if (args[0] === "pane" && args[1] === "read" && args.includes("--format") && args[args.indexOf("--format") + 1] === "text") {
    return { text: result.stdout };
  }
  return parseEnvelope(result.stdout, `herdr ${args.join(" ")}`);
}

function workspaceFor(cwd, repositoryRoot, projectName, timeoutMs, run = runHerdr, identity = null) {
  const workspaceIdentity = identity ?? assertWorkspaceIdentity({ repositoryRoot, projectName, timeoutMs, run });
  const matching = workspaceIdentity.workspaces.filter((item) => workspaceMatchesRepository(item, workspaceIdentity.paths));
  const label = buildTabLabel(projectName);
  const existing = [...matching].reverse().find((item) => {
    try {
      return (run(["tab", "list", "--workspace", item.workspace_id], timeoutMs).tabs ?? []).some((tab) => tab.label === label);
    } catch {
      return false;
    }
  }) ?? matching.at(-1);
  if (existing) return { id: existing.workspace_id, rootTabId: null, created: false };
  const created = run(["workspace", "create", "--cwd", cwd, "--label", projectName, "--no-focus"], timeoutMs);
  return {
    id: created.workspace?.workspace_id ?? created.workspace_id,
    rootTabId: created.tab?.tab_id ?? created.root_pane?.tab_id ?? null,
    created: true,
  };
}

function verifyTab(run, workspaceId, tabId, paneId, cwd, label, timeoutMs) {
  const listed = run(["tab", "list", "--workspace", workspaceId], timeoutMs);
  const listedTab = (listed.tabs ?? []).find((item) => item.tab_id === tabId);
  const tabResult = run(["tab", "get", tabId], timeoutMs);
  const tab = tabResult.tab ?? tabResult;
  const panes = run(["pane", "list", "--workspace", workspaceId], timeoutMs).panes ?? [];
  const pane = panes.find((item) => item.pane_id === paneId);
  const tabValid = Boolean(listedTab && tab && tab.tab_id === tabId && tab.label === label && tab.focused === true && tab.workspace_id === workspaceId);
  const paneValid = Boolean(pane && pane.tab_id === tabId && pane.workspace_id === workspaceId && canonicalPath(pane.cwd ?? pane.foreground_cwd ?? "") === canonicalPath(cwd));
  return { tab, pane, tabValid, paneValid, revision: pane?.revision ?? 0 };
}

function verifyAgent(agentResult, expected, paneId, tabId, workspaceId, cwd) {
  const agent = agentResult.agent ?? agentResult;
  const identityValid = agent
    && (agent.name ?? agent.agent) === expected
    && agent.pane_id === paneId
    && agent.tab_id === tabId
    && agent.workspace_id === workspaceId
    && canonicalPath(agent.cwd ?? agent.foreground_cwd ?? "") === canonicalPath(cwd);
  if (!identityValid) throw new Error(`Herdr lead agent ${expected} identity does not match pane ${paneId}`);
  return agent;
}

function existingLead(run, workspaceId, cwd, label, agent, timeoutMs) {
  const tabs = run(["tab", "list", "--workspace", workspaceId], timeoutMs).tabs ?? [];
  const candidate = tabs.find((item) => item.label === label && item.workspace_id === workspaceId);
  if (!candidate) return null;
  const panes = run(["pane", "list", "--workspace", workspaceId], timeoutMs).panes ?? [];
  const pane = panes.find((item) => item.tab_id === candidate.tab_id && item.workspace_id === workspaceId && canonicalPath(item.cwd ?? item.foreground_cwd ?? "") === canonicalPath(cwd));
  if (!pane) throw new Error(`Herdr lead tab ${candidate.tab_id} has no pane in ${cwd}`);
  let existingAgent;
  try {
    existingAgent = run(["agent", "get", agent], timeoutMs);
  } catch {
    throw new Error(`Herdr lead agent ${agent} is not attached to ${candidate.tab_id}`);
  }
  verifyAgent(existingAgent, agent, pane.pane_id, candidate.tab_id, workspaceId, cwd);
  return { tabId: candidate.tab_id, paneId: pane.pane_id, agent: existingAgent, reused: true };
}

// A shell prints the path in its own form (Git Bash: /d/repo, PowerShell: D:\repo),
// so compare the echoed text and the expected path on the same normalized shape.
function responseHasPath(response, cwd) {
  const normalized = process.platform === "win32" ? response.replaceAll("\\", "/").toLowerCase() : response;
  return normalized.includes(canonicalPath(cwd));
}

function responseHasBranch(response, branch) {
  return response.split("\n").some((line) => line.split(/[│┃]/, 1)[0].trim() === branch);
}

function verifyBootstrap(cwd, paneOutput, responseOutput, tabVerification) {
  const branch = git(cwd, ["branch", "--show-current"]).trim();
  const observedPane = terminalText(paneOutput);
  const observedResponse = terminalText(responseOutput);
  const marker = observedPane.includes(UI_MARKER);
  return {
    pwd: responseHasPath(observedResponse, cwd),
    branch: branch === "dev" && responseHasBranch(observedResponse, "dev"),
    marker,
    tui: marker,
    tab: tabVerification.tabValid,
    pane: tabVerification.paneValid,
  };
}

function readPromptResponse(run, paneId, cwd, token, baselineRevision, baselineOutput, timeoutMs) {
  const endMarker = `${token}_END`;
  const deadline = Date.now() + timeoutMs;
  let pane = { text: "" };
  let response = "";
  while (Date.now() < deadline) {
    const remaining = Math.max(1, deadline - Date.now());
    let current;
    try {
      const panes = run(["pane", "list"], remaining).panes ?? [];
      current = panes.find((item) => item.pane_id === paneId);
      pane = run(["pane", "read", paneId, "--source", "recent", "--format", "text", "--lines", "200"], Math.max(1, deadline - Date.now()));
    } catch {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(250, Math.max(1, deadline - Date.now())));
      continue;
    }
    const text = terminalText(pane.text ?? pane.output ?? JSON.stringify(pane));
    let start = text.lastIndexOf(token);
    while (start >= 0 && text.startsWith(`${token}_END`, start)) start = text.lastIndexOf(token, start - 1);
    const end = start >= 0 ? text.indexOf(endMarker, start + token.length) : -1;
    const fresh = (current?.revision ?? 0) > baselineRevision || !baselineOutput.includes(token);
    if (fresh && start >= 0 && end > start) {
      response = text.slice(start + token.length, end);
      if (responseHasPath(response, cwd) && responseHasBranch(response, "dev")) return { pane, response };
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(250, Math.max(1, deadline - Date.now())));
  }
  return { pane, response };
}

export function bootstrapRepository({ targetDir, projectName, worktreePath = join(targetDir, ".worktrees", "dev"), timeoutMs = 60_000, run = runHerdr } = {}) {
  if (!existsSync(targetDir)) throw new Error(`repository does not exist: ${targetDir}`);
  assertWorkflowOwner(targetDir);
  assertBootstrapBaseline(targetDir);
  assertWorkflowTransport(targetDir);
  const resolvedProjectName = projectName ?? inferProjectName(targetDir);
  const identity = assertWorkspaceIdentity({ repositoryRoot: targetDir, projectName: resolvedProjectName, timeoutMs, run });
  const dev = ensureDevWorktree(targetDir, worktreePath);
  const currentCommit = git(dev.path, ["rev-parse", "HEAD"]).trim();
  const workspace = workspaceFor(dev.path, targetDir, resolvedProjectName, timeoutMs, run, identity);
  if (!workspace.id) throw new Error("Herdr workspace response did not contain a workspace id");
  const promptToken = `BOOTSTRAP_${randomUUID().replaceAll("-", "")}`;
  const plan = buildBootstrapPlan({ workspaceId: workspace.id, cwd: dev.path, projectName: resolvedProjectName, paneId: "pending", rootTabId: workspace.rootTabId, promptToken });
  const existing = existingLead(run, workspace.id, dev.path, plan.label, plan.agent, timeoutMs);
  let tabId;
  let paneId;
  let reused = false;
  if (existing) {
    ({ tabId, paneId, reused } = existing);
    const currentTab = run(["tab", "get", tabId], timeoutMs).tab;
    if (!currentTab?.focused) run(["tab", "focus", tabId], timeoutMs);
  } else {
    const tab = run(plan.commands[0], timeoutMs);
    paneId = tab.root_pane?.pane_id ?? tab.pane_id;
    tabId = tab.tab?.tab_id ?? tab.tab_id;
    if (!paneId || !tabId) throw new Error("Herdr tab response did not contain tab and pane ids");
    run(["agent", "start", plan.agent, "--kind", "pi", "--pane", paneId], timeoutMs);
  }
  const tabVerification = verifyTab(run, workspace.id, tabId, paneId, dev.path, plan.label, timeoutMs);
  if (!tabVerification.tabValid || !tabVerification.paneValid) throw new Error("Herdr lead tab identity, focus, workspace or cwd verification failed");
  const agentResult = run(["agent", "get", plan.agent], timeoutMs);
  verifyAgent(agentResult, plan.agent, paneId, tabId, workspace.id, dev.path);
  let baselineOutput = "";
  try {
    const baselinePane = run(["pane", "read", paneId, "--source", "recent", "--format", "text", "--lines", "200"], timeoutMs);
    baselineOutput = baselinePane.text ?? baselinePane.output ?? JSON.stringify(baselinePane);
  } catch {
    // The pane can be briefly unavailable while Herdr attaches the new tab.
  }
  const beforePrompt = readBootstrapWorktreeState(dev.path);
  run(["agent", "prompt", plan.agent, bootstrapPrompt(promptToken)], timeoutMs);
  const response = readPromptResponse(run, paneId, dev.path, promptToken, tabVerification.revision, baselineOutput, timeoutMs);
  const afterPrompt = readBootstrapWorktreeState(dev.path);
  const paneText = response.pane.text ?? response.pane.output ?? JSON.stringify(response.pane);
  const currentTab = run(["tab", "get", tabId], timeoutMs).tab;
  if (!currentTab?.focused) run(["tab", "focus", tabId], timeoutMs);
  const finalTabVerification = verifyTab(run, workspace.id, tabId, paneId, dev.path, plan.label, timeoutMs);
  verifyAgent(run(["agent", "get", plan.agent], timeoutMs), plan.agent, paneId, tabId, workspace.id, dev.path);
  const verification = {
    ...verifyBootstrap(dev.path, paneText, response.response, finalTabVerification),
    ...verifyBootstrapWorktree(beforePrompt, afterPrompt, dev.path),
  };
  if (verification.pwd && verification.branch && verification.tui && verification.tab && verification.pane
    && verification.commit && verification.worktree
    && workspace.rootTabId && workspace.rootTabId !== tabId) {
    run(["tab", "close", workspace.rootTabId], timeoutMs);
  }
  return {
    project: resolvedProjectName,
    repository: resolve(targetDir),
    worktree: dev.path,
    branch: "dev",
    commit: currentCommit,
    publication: "NOT PUBLISHED",
    workspace: workspace.id,
    tab: tabId,
    pane: paneId,
    agent: plan.agent,
    reused,
    checks: verification,
    pass: verification.pwd && verification.branch && verification.tui && verification.tab && verification.pane
      && verification.commit && verification.worktree,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const dirIndex = args.indexOf("--dir");
  const targetDir = resolve(dirIndex >= 0 ? args[dirIndex + 1] : process.cwd());
  const nameIndex = args.indexOf("--name");
  const projectName = nameIndex >= 0 ? args[nameIndex + 1] : inferProjectName(targetDir);
  if (!apply) {
    let blocked = false;
    try {
      assertWorkspaceIdentity({ repositoryRoot: targetDir, projectName, run: runHerdr });
    } catch (error) {
      blocked = true;
      console.error(`BLOCKED: ${error.message}`);
    }
    console.log(`PLAN: bootstrap ${projectName} in ${targetDir}`);
    process.exit(blocked ? 1 : 0);
  }
  try {
    const result = bootstrapRepository({ targetDir, projectName });
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  } catch (error) {
    console.error(`BLOCKED: ${error.message}`);
    process.exitCode = 1;
  }
}
