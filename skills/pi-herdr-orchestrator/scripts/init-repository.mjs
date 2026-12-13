#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { bootstrapBaselineFailure, isBootstrapBaseline, readBootstrapBaseline, workspaceIdentityConflict, workspaceIdentityPaths, workspaceMatchesRepository } from "../../../scripts/first-session-bootstrap.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const check = args.includes("--check");
const dryRunFlag = args.includes("--dry-run");
const codegraph = args.includes("--codegraph");
const sqz = args.includes("--sqz");
const bootstrap = args.includes("--bootstrap");
const help = args.includes("--help");

let dirIndex = args.indexOf("--dir");
if (dirIndex === -1) dirIndex = args.indexOf("-d");
const targetDir = resolve(dirIndex !== -1 && args[dirIndex + 1] ? args[dirIndex + 1] : process.cwd());

function repositoryName(directory) {
  const commonDir = spawnSync("git", ["-C", directory, "rev-parse", "--git-common-dir"], { encoding: "utf8" });
  if (!commonDir.error && commonDir.status === 0 && commonDir.stdout.trim()) {
    return basename(dirname(resolve(directory, commonDir.stdout.trim())));
  }
  return basename(directory);
}

let nameIndex = args.indexOf("--name");
if (nameIndex === -1) nameIndex = args.indexOf("-n");
const projectName = nameIndex !== -1 && args[nameIndex + 1] ? args[nameIndex + 1] : repositoryName(targetDir);

if (help) {
  console.log(`Usage: node init-repository.mjs [options]

Initialize all Pi Herdr Orchestration frameworks and dependencies for a repository/project.

Options:
  --apply          Perform mutations (default is read-only dry run)
  --check          Read-only verification: exit 0 initialized-ok, 1 NOT_INITIALIZED/conflict/misconfigured, 2 BLOCKED_UNVERIFIED (coded reasons on stdout)
  --dry-run        Print the planned actions without writing (same as the default)
  --codegraph      Initialize a worktree-local CodeGraph index (default: skipped)
  --sqz            Install sqz project hooks (default: skipped)
  --bootstrap      Create the dev worktree and start a verified Herdr Pi lead
  --dir, -d <path> Target repository directory (default: current working directory)
  --name, -n <name> Project/repository name (default: directory basename)
  --help, -h       Show this help message

Modes never write in --check/--dry-run; only --apply writes (journaled, locked, temp-file + rename). Check/dry-run are exempt from the baseline block that gates --apply.`);
  process.exit(0);
}

if (apply && (check || dryRunFlag)) {
  console.log("CODE: USAGE_ERROR --apply cannot be combined with --check/--dry-run");
  process.exit(2);
}

let failures = 0;
const home = homedir();

function commandAvailable(command) {
  try {
    const res = spawnSync(command, ["--version"], { stdio: "ignore" });
    return !res.error && res.status === 0;
  } catch {
    return false;
  }
}

function runCmd(command, cmdArgs, cwd = targetDir, options = {}) {
  const label = apply ? "RUN" : check ? "CHECK" : "PLAN";
  console.log(`${label}: ${command} ${cmdArgs.join(" ")} (in ${cwd})`);
  if (!apply) return true;
  const spawnOpts = {
    cwd,
    stdio: options.input !== undefined ? ["pipe", "inherit", "inherit"] : "inherit",
  };
  if (options.input !== undefined) spawnOpts.input = options.input;
  const res = spawnSync(command, cmdArgs, spawnOpts);
  if (res.error || res.status !== 0) {
    failures += 1;
    console.log(`FAIL: ${command} failed with exit code ${res.status}`);
    return false;
  }
  return true;
}

const stepRecords = [];
function status(id, state, details = "") {
  stepRecords.push({ id, state, details });
  console.log(`${state.toUpperCase().padEnd(13)} ${id}${details ? ` - ${details}` : ""}`);
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readHerdrWorkspaceData() {
  try {
    const listRes = spawnSync("herdr", ["workspace", "list"], { encoding: "utf8" });
    if (listRes.error || listRes.status !== 0) return null;
    const data = JSON.parse(listRes.stdout);
    const workspaces = data?.result?.workspaces || [];
    return { workspaces, paths: workspaceIdentityPaths(targetDir) };
  } catch {
    return null;
  }
}

// --- B3 (#331): canonical paths, lstat handling, journal/lock, atomic writes ---
// NOTE: resolveGitDir is defined below as a hoisted function declaration.
function pathPresent(path) {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}
function isSymlink(path) {
  try { return lstatSync(path).isSymbolicLink(); } catch { return false; }
}
function isBrokenSymlink(path) {
  return isSymlink(path) && !existsSync(path);
}
function resolveGitCommonDir(cwd) {
  try {
    const res = spawnSync("git", ["-C", cwd, "rev-parse", "--git-common-dir"], { encoding: "utf8" });
    if (!res.error && res.status === 0 && res.stdout.trim()) return resolve(cwd, res.stdout.trim());
  } catch {}
  const gitDir = resolveGitDir(cwd);
  if (!gitDir) return null;
  try {
    const commonFile = join(gitDir, "commondir");
    if (pathPresent(commonFile)) return resolve(gitDir, readFileSync(commonFile, "utf8").trim());
  } catch {}
  return gitDir;
}
function readIdentityFile(path) {
  if (!pathPresent(path)) return { state: "absent" };
  try { return { state: "present", data: JSON.parse(readFileSync(path, "utf8")) }; }
  catch { return { state: "invalid" }; }
}
function journalIncomplete(journalPath) {
  if (!journalPath || !pathPresent(journalPath)) return false;
  const open = new Map();
  for (const line of readFileSync(journalPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    const key = `${entry.step ?? ""}\0${entry.target ?? ""}`;
    if (entry.phase === "begin") open.set(key, (open.get(key) ?? 0) + 1);
    else if (entry.phase === "done") open.set(key, Math.max(0, (open.get(key) ?? 0) - 1));
    else if (entry.phase === "resume") open.clear();
  }
  return [...open.values()].some((count) => count > 0);
}
function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
let heldLockPath = null;
let heldJournalPath = null;
function journalAppend(entry) {
  if (!heldJournalPath) return;
  try { appendFileSync(heldJournalPath, `${JSON.stringify({ ts: new Date().toISOString(), ...entry })}\n`); } catch {}
}
function releaseLock() {
  if (!heldLockPath) return;
  try {
    const raw = JSON.parse(readFileSync(heldLockPath, "utf8"));
    if (raw.pid === process.pid) rmSync(heldLockPath, { force: true });
  } catch { /*NOTE: unparsable/missing lock is never force-deleted here; a parse failure must not delete a lock this process may no longer own. */ }
  heldLockPath = null;
}
function lockHeldExit(detail) {
  status("bootstrap-lock", "blocked", `CODE LOCK_HELD ${detail}`);
  console.log("CODE: LOCK_HELD");
  console.log("\nResult: failed (1)");
  process.exit(1);
}
function ensureLockJournal() {
  if (!apply) return false;
  if (heldLockPath) return true;
  const dir = resolveGitCommonDir(targetDir);
  if (!dir) return false;
  const journalPath = join(dir, "bootstrap-journal.jsonl");
  const lockPath = join(dir, "bootstrap.lock");
  if (pathPresent(lockPath)) {
    let pid = null;
    try { pid = JSON.parse(readFileSync(lockPath, "utf8")).pid ?? null; } catch {}
    if (pidAlive(pid) && pid !== process.pid) lockHeldExit(`pid ${pid} holds ${lockPath}`);
    //NOTE: claim the stale lock by atomically renaming the exact file inspected, then revalidating inode+pid on the claimed copy. A plain rm here would delete a fresh lock created in the gap (TOCTOU): two stealers could both proceed.
    let stamp = null;
    try { stamp = lstatSync(lockPath); } catch {}
    const claimPath = `${lockPath}.steal-${process.pid}-${randomUUID()}`;
    let claimed = false;
    try {
      renameSync(lockPath, claimPath);
      claimed = true;
    } catch (error) {
      if (error.code !== "ENOENT") lockHeldExit(`${lockPath} could not be claimed: ${error.message}`);
      // ENOENT: another stealer claimed it first; the wx create below arbitrates exactly one holder.
    }
    if (claimed) {
      let claimedPid;
      let claimedIno = null;
      try { claimedIno = lstatSync(claimPath).ino; claimedPid = JSON.parse(readFileSync(claimPath, "utf8")).pid ?? null; } catch {}
      if (stamp && claimedIno === stamp.ino && claimedPid === pid) {
        try { rmSync(claimPath, { force: true }); } catch {}
      } else {
        // Displaced a lock we did not inspect (fresh owner won the gap): restore it without overwriting any newer lock, then let the wx create below report LOCK_HELD.
        try { linkSync(claimPath, lockPath); } catch {}
        try { rmSync(claimPath, { force: true }); } catch {}
      }
    }
  }
  try {
    writeFileSync(lockPath, `${JSON.stringify({ pid: process.pid, ts: new Date().toISOString() })}\n`, { flag: "wx" });
  } catch {
    lockHeldExit(`${lockPath} appeared concurrently`);
  }
  heldLockPath = lockPath;
  heldJournalPath = journalPath;
  if (journalIncomplete(journalPath)) journalAppend({ phase: "resume", step: "bootstrap", target: journalPath, result: "resumed" });
  journalAppend({ phase: "lock-acquired", step: "bootstrap-lock", target: lockPath, result: "acquired" });
  process.once("exit", releaseLock);
  return true;
}
function symlinkedParent(path) {
  //NOTE: the leaf check alone is not enough: mkdir+temp-write+rename would write through a symlinked parent dir (e.g. `.pi` -> outside the repo). Check every ancestor strictly below targetDir.
  const relDir = relative(targetDir, dirname(path));
  if (relDir.startsWith(`..${sep}`) || relDir === "..") return isSymlink(dirname(path)) ? dirname(path) : null;
  if (!relDir) return null;
  let cur = targetDir;
  for (const part of relDir.split(sep)) {
    cur = join(cur, part);
    if (isSymlink(cur)) return cur;
  }
  return null;
}
function writeTarget(step, path, content) {
  if (isSymlink(path)) {
    status(step, "blocked", `CODE SYMLINK_TARGET ${path} is a symlink; refusing to overwrite`);
    failures += 1;
    return false;
  }
  const badParent = symlinkedParent(path);
  if (badParent) {
    status(step, "blocked", `CODE SYMLINK_PARENT ${badParent} is a symlink; refusing to write through it`);
    failures += 1;
    return false;
  }
  ensureLockJournal();
  mkdirSync(dirname(path), { recursive: true });
  const before = pathPresent(path) ? "present" : "absent";
  journalAppend({ phase: "begin", step, target: path, before, result: "planned" });
  const tmp = join(dirname(path), `.init-bootstrap-${process.pid}-${randomUUID()}.tmp`);
  try {
    writeFileSync(tmp, content, "utf8");
    renameSync(tmp, path);
  } catch (error) {
    try { rmSync(tmp, { force: true }); } catch {}
    failures += 1;
    journalAppend({ phase: "done", step, target: path, before, result: "failed" });
    status(step, "blocked", `CODE WRITE_FAILED ${path}: ${error.message}`);
    return false;
  }
  journalAppend({ phase: "done", step, target: path, before, result: "written" });
  console.log(`WROTE ${path}`);
  return true;
}

const gitignorePath = join(targetDir, ".gitignore");
const worktreesDir = join(targetDir, ".worktrees");
const requiredIgnores = [".worktrees/", ".codegraph/", ".atl/"];
const workflowSettingsDir = join(targetDir, ".pi", "pi-extensible-workflows");
const workflowSettingsPath = join(workflowSettingsDir, "settings.json");
const ggaPath = join(targetDir, ".gga");
const agentsPath = join(targetDir, "AGENTS.md");
const codegraphDir = join(targetDir, ".codegraph");
const claudeSettings = join(targetDir, ".claude", "settings.local.json");
const atlDir = join(targetDir, ".atl");
const registryFile = join(atlDir, "skill-registry.md");
const earlyGitDir = resolveGitDir(targetDir);
const gitCommonDirEarly = resolveGitCommonDir(targetDir);
const canonicalIdentityPath = gitCommonDirEarly ? join(gitCommonDirEarly, "engram-project-identity.json") : null;
const perWorktreeIdentityPath = earlyGitDir && gitCommonDirEarly && resolve(earlyGitDir) !== resolve(gitCommonDirEarly)
  ? join(earlyGitDir, "engram-project-identity.json")
  : null;
let bootstrapBaselineBlocked = false;

if (check && !commandAvailable("git")) {
  status("git", "blocked", "CODE MISSING_DEPENDENCY git not on PATH");
  console.log("CODE: MISSING_DEPENDENCY");
  console.log("\nResult: check blocked (CODE MISSING_DEPENDENCY)");
  process.exit(2);
}

const symlinkTargets = [
  ["gitignore", gitignorePath], ["worktrees", worktreesDir],
  ["pi-workflow-herdr", workflowSettingsPath], ["workflow-owner", join(targetDir, ".pi", "workflow-owner.json")],
  ["engram", canonicalIdentityPath], ["gga", ggaPath], ["agents-rules", agentsPath],
  ["skill-registry", registryFile], ["codegraph", codegraphDir], ["sqz", claudeSettings],
].filter(([, path]) => path && isBrokenSymlink(path));
if (symlinkTargets.length > 0) {
  for (const [id, path] of symlinkTargets) {
    let linkTarget = "";
    try { linkTarget = readlinkSync(path); } catch {}
    status(id, "blocked", `CODE BROKEN_SYMLINK ${path} -> ${linkTarget}; refusing to follow or overwrite`);
  }
  console.log("CODE: BROKEN_SYMLINK");
  console.log(`\nResult: ${check ? "check failed" : apply ? "failed (1)" : "blocked"} (CODE BROKEN_SYMLINK)`);
  process.exit(1);
}

if (perWorktreeIdentityPath) {
  const perWorktree = readIdentityFile(perWorktreeIdentityPath);
  const canonical = readIdentityFile(canonicalIdentityPath);
  const divergent = perWorktree.state !== "absent"
    && (canonical.state !== "present" || perWorktree.state !== "present"
      || perWorktree.data?.id !== canonical.data?.id || perWorktree.data?.project !== canonical.data?.project);
  if (divergent) {
    status("engram-identity", "conflict", `CODE IDENTITY_DIVERGENT per-worktree identity ${perWorktreeIdentityPath} differs from canonical ${canonicalIdentityPath}; manual decision needed, nothing created or overwritten`);
    console.log("CODE: IDENTITY_DIVERGENT");
    console.log(`\nResult: ${check ? "check failed" : apply ? "failed (1)" : "blocked"} (CODE IDENTITY_DIVERGENT)`);
    process.exit(1);
  }
}

const earlyJournalPath = gitCommonDirEarly ? join(gitCommonDirEarly, "bootstrap-journal.jsonl") : null;
if (earlyJournalPath && journalIncomplete(earlyJournalPath)) {
  status("bootstrap-journal", "blocked", `CODE INTERRUPTED unfinished entry in ${earlyJournalPath}; rerun --apply to resume`);
  if (check) {
    console.log("CODE: INTERRUPTED");
    console.log("\nResult: check blocked (CODE INTERRUPTED)");
    process.exit(2);
  }
}
if (check && gitCommonDirEarly) {
  const lockPath = join(gitCommonDirEarly, "bootstrap.lock");
  if (pathPresent(lockPath)) {
    let pid = null;
    try { pid = JSON.parse(readFileSync(lockPath, "utf8")).pid ?? null; } catch {}
    const held = pidAlive(pid) && pid !== process.pid;
    status("bootstrap-lock", "blocked", `CODE ${held ? "LOCK_HELD" : "STALE_LOCK"} ${lockPath} (pid ${pid ?? "unknown"}); rerun --apply to resume or clear it`);
    console.log(`CODE: ${held ? "LOCK_HELD" : "STALE_LOCK"}`);
    console.log(`\nResult: check blocked (CODE ${held ? "LOCK_HELD" : "STALE_LOCK"})`);
    process.exit(2);
  }
}

const workflowOwnerPath = join(targetDir, ".pi", "workflow-owner.json");
let workflowOwner = null;
let workflowOwnerInvalid = false;
if (existsSync(workflowOwnerPath)) {
  try {
    workflowOwner = JSON.parse(readFileSync(workflowOwnerPath, "utf8"));
  } catch {
    workflowOwnerInvalid = true;
  }
}
const workflowOwnerConflict = existsSync(workflowOwnerPath) && workflowOwner?.workflowOwner !== "pi-herdr-orchestrator";
if (workflowOwnerConflict) {
  const owner = workflowOwnerInvalid ? "invalid JSON" : workflowOwner?.workflowOwner ?? "unknown owner";
  status("workflow-owner", "blocked", `CODE WORKFLOW_OWNER_CONFLICT existing workflow owner (${owner}); takeover requires manual approval`);
  if (check) {
    console.log("CODE: WORKFLOW_OWNER_CONFLICT");
    console.log("\nResult: check failed (CODE WORKFLOW_OWNER_CONFLICT)");
    process.exit(1);
  }
  console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
  process.exit(apply ? 1 : 0);
}

if (bootstrap) {
  try {
    const { assertBootstrapBaseline } = await import("../../../scripts/first-session-bootstrap.mjs");
    assertBootstrapBaseline(targetDir);
  } catch (error) {
    status("bootstrap-baseline", "blocked", error.message);
    if (check) { bootstrapBaselineBlocked = true; }
    else { console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`); process.exit(apply ? 1 : 0); }
  }
}

const isGitRepo = Boolean(resolveGitDir(targetDir));
if (isGitRepo) {
  const baseline = readBootstrapBaseline(targetDir);
  if (!isBootstrapBaseline(baseline)) {
    status("git-baseline", "blocked", bootstrapBaselineFailure(baseline));
    // NOTE: --check and dry-run are exempt from the baseline block (#331): only --apply refuses here.
    if (apply) { console.log("\nResult: failed (1)"); process.exit(1); }
  }
}

// Validate existing PiWorkflow settings before any mutation.
let workflowSettings = {};
let workflowSettingsValid = true;
let workflowSettingsCompatible = true;
if (existsSync(workflowSettingsPath)) {
  try {
    const parsedSettings = JSON.parse(readFileSync(workflowSettingsPath, "utf8"));
    if (!isPlainObject(parsedSettings)) throw new Error("root must be an object");
    workflowSettings = parsedSettings;
    const extensionSettings = parsedSettings.extensionSettings === undefined ? {} : parsedSettings.extensionSettings;
    if (!isPlainObject(extensionSettings)) {
      workflowSettingsCompatible = false;
      status("pi-workflow-herdr", "misconfigured", `${workflowSettingsPath}: extensionSettings must be a plain object`);
    } else {
      const herdrSettings = extensionSettings.herdr === undefined ? {} : extensionSettings.herdr;
      if (!isPlainObject(herdrSettings)) {
        workflowSettingsCompatible = false;
        status("pi-workflow-herdr", "misconfigured", `${workflowSettingsPath}: extensionSettings.herdr must be a plain object`);
      } else if (Object.prototype.hasOwnProperty.call(herdrSettings, "enableFullyInspectableMode") && herdrSettings.enableFullyInspectableMode !== true) {
        workflowSettingsCompatible = false;
        status("pi-workflow-herdr", "misconfigured", `${workflowSettingsPath}: extensionSettings.herdr.enableFullyInspectableMode must be true`);
      }
    }
  } catch {
    workflowSettingsValid = false;
    status("pi-workflow-herdr", "misconfigured", `invalid settings at ${workflowSettingsPath}`);
  }
}
if (!workflowSettingsCompatible || (bootstrap && !workflowSettingsValid)) {
  if (check) {
    console.log("CODE: MISCONFIGURED");
    console.log("\nResult: check failed (CODE MISCONFIGURED)");
    process.exit(1);
  }
  console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
  process.exit(apply ? 1 : 0);
}

const herdrAvailable = commandAvailable("herdr");
let herdrWorkspaceData = herdrAvailable ? readHerdrWorkspaceData() : null;
if (herdrWorkspaceData) {
  const { workspaces, paths } = herdrWorkspaceData;
  const conflict = workspaceIdentityConflict(workspaces, projectName, targetDir, paths);
  if (conflict) {
    status("herdr", "conflict", conflict.message);
    if (check) {
      console.log("CODE: HERDR_WORKSPACE_CONFLICT");
      console.log("\nResult: check failed (CODE HERDR_WORKSPACE_CONFLICT)");
      process.exit(1);
    }
    console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
    process.exit(apply ? 1 : 0);
  }
}

console.log(`Repository Initialization: ${apply ? "APPLY" : check ? "CHECK (read-only)" : "DRY RUN (no mutations)"}`);
if (apply) ensureLockJournal();
console.log(`Target directory : ${targetDir}`);
console.log(`Project name     : ${projectName}`);
console.log(`Use --apply to execute planned mutations.\n`);

// 1. Git Initialization
if (isGitRepo) {
  status("git", "configured", "existing Git repository detected");
} else {
  status("git", "pending", "directory is not a Git repository");
  runCmd("git", ["init", "-b", "main"]);
}

// 2. Worktrees Directory & .gitignore

let gitignoreContent = "";
if (pathPresent(gitignorePath)) {
  gitignoreContent = readFileSync(gitignorePath, "utf8");
}

const missingIgnores = requiredIgnores.filter((entry) => !gitignoreContent.includes(entry));
if (missingIgnores.length === 0) {
  status("gitignore", "configured", "standard orchestration paths ignored");
} else {
  status("gitignore", "pending", `missing entries: ${missingIgnores.join(", ")}`);
  if (apply) {
    const updated = gitignoreContent + (gitignoreContent.endsWith("\n") || !gitignoreContent ? "" : "\n") +
      `\n# Pi Herdr Orchestration runtime state\n${missingIgnores.join("\n")}\n`;
    writeTarget("gitignore", gitignorePath, updated);
  } else {
    console.log(`PLAN: append ${missingIgnores.join(", ")} to ${gitignorePath}`);
  }
}

if (pathPresent(worktreesDir)) {
  status("worktrees", "configured", ".worktrees directory exists");
} else {
  status("worktrees", "pending", "create .worktrees directory");
  if (apply) {
    mkdirSync(worktreesDir, { recursive: true });
    console.log(`CREATED ${worktreesDir}`);
  } else {
    console.log(`PLAN: create ${worktreesDir}`);
  }
}

// 2.1 PiWorkflow + Herdr transport
if (workflowSettingsValid) {
  const extensionSettings = workflowSettings.extensionSettings && typeof workflowSettings.extensionSettings === "object"
    ? workflowSettings.extensionSettings
    : {};
  const herdrSettings = extensionSettings.herdr && typeof extensionSettings.herdr === "object"
    ? extensionSettings.herdr
    : {};
  const configuredSettings = {
    ...workflowSettings,
    extensionSettings: {
      ...extensionSettings,
      herdr: { ...herdrSettings, enableFullyInspectableMode: true },
    },
  };
  const serializedSettings = `${JSON.stringify(configuredSettings, null, 2)}\n`;
  if (herdrSettings.enableFullyInspectableMode === true) {
    status("pi-workflow-herdr", "configured", "fully inspectable Herdr transport enabled for ordered numbered tabs");
  } else {
    status("pi-workflow-herdr", "pending", "enable fully inspectable Herdr transport for ordered numbered tabs (setting absent)");
    if (apply) {
      writeTarget("pi-workflow-herdr", workflowSettingsPath, serializedSettings);
    } else {
      console.log(`PLAN: write ${workflowSettingsPath}`);
    }
  }
}

if (workflowOwner?.workflowOwner === "pi-herdr-orchestrator") {
  status("workflow-owner", "configured", "pi-herdr-orchestrator owns workflow startup");
} else if (apply) {
  if (writeTarget("workflow-owner", workflowOwnerPath, `${JSON.stringify({ workflowOwner: "pi-herdr-orchestrator" }, null, 2)}\n`)) {
    status("workflow-owner", "configured", "pi-herdr-orchestrator owns workflow startup");
  }
} else {
  status("workflow-owner", "pending", "set pi-herdr-orchestrator as the workflow owner");
}

function resolveGitDir(cwd) {
  try {
    const res = spawnSync("git", ["rev-parse", "--git-dir"], { cwd, encoding: "utf8" });
    if (!res.error && res.status === 0 && res.stdout.trim()) {
      return resolve(cwd, res.stdout.trim());
    }
  } catch {}
  const candidate = join(cwd, ".git");
  try {
    if (existsSync(candidate)) {
      if (statSync(candidate).isDirectory()) return candidate;
      const content = readFileSync(candidate, "utf8").trim();
      if (content.startsWith("gitdir:")) {
        return resolve(cwd, content.slice(7).trim());
      }
    }
  } catch {}
  return null;
}

// 3. Engram Project Identity: canonical file lives in the git common dir, so every
// linked worktree of this repository resolves the same identity (#331, EAHG-04 S3).
// NOTE: no `aimem init` is called by this coordinator; resolution here happens before
// any memory step a caller runs afterwards, so a worktree basename can never win.
const canonicalIdentityPathNow = (() => {
  const dir = resolveGitCommonDir(targetDir);
  return dir ? join(dir, "engram-project-identity.json") : null;
})();
if (canonicalIdentityPathNow) {
  const identityState = readIdentityFile(canonicalIdentityPathNow);
  if (identityState.state === "present") {
    status("engram", "configured", `project identity: ${identityState.data.project} (${identityState.data.id})`);
  } else if (identityState.state === "invalid") {
    status("engram", "misconfigured", "CODE MISCONFIGURED invalid identity JSON");
  } else {
    status("engram", "pending", `provision project identity for ${projectName}`);
    if (apply) {
      const identity = {
        version: 1,
        id: randomUUID().replace(/-/g, ""),
        project: projectName,
      };
      writeTarget("engram", canonicalIdentityPathNow, JSON.stringify(identity, null, 2) + "\n");
    } else {
      console.log(`PLAN: write ${canonicalIdentityPathNow}`);
    }
  }
} else {
  status("engram", "deferred", "waiting for git initialization");
}

// 4. Guardian Angel (.gga and AGENTS.md)
if (pathPresent(ggaPath)) {
  status("gga", "configured", ".gga configuration exists");
} else {
  status("gga", "pending", "create repository .gga configuration");
  const ggaConfig = `# Gentleman Guardian Angel Configuration
PROVIDER="kilo:reviewer-model"
FILE_PATTERNS="*.ts,*.tsx,*.js,*.mjs,*.py,*.go,*.rs,*.md"
EXCLUDE_PATTERNS="*.test.*,*.spec.*,*.d.ts,node_modules/*,.worktrees/*"
RULES_FILE="AGENTS.md"
STRICT_MODE="true"
TIMEOUT="300"
`;
  if (apply) {
    writeTarget("gga", ggaPath, ggaConfig);
  } else {
    console.log(`PLAN: create ${ggaPath}`);
  }
}

if (pathPresent(agentsPath)) {
  status("agents-rules", "configured", "AGENTS.md exists");
} else {
  status("agents-rules", "pending", "create repository AGENTS.md guidelines");
  const agentsConfig = `# Repository Guidelines

- Keep changes narrowly scoped to the requested repository behavior.
- Preserve unrelated user changes, untracked files, hooks, and local configuration.
- Prefer standard-library APIs and existing dependencies; avoid unnecessary additions.
- Keep code, comments, tests, and repository documentation in English. Exception: odd/tasks/*.md quote the operator's original request and specs verbatim, including non-English text; those quotations are evidence and are never translated.
- Run the documented checks relevant to each change and report blocked checks honestly.
- Do not commit, push, merge, or publish without explicit authorization.
`;
  if (apply) {
    writeTarget("agents-rules", agentsPath, agentsConfig);
  } else {
    console.log(`PLAN: create ${agentsPath}`);
  }
}

// 5. CodeGraph Index
if (!codegraph) {
  status("codegraph", "skipped", "not requested");
} else if (existsSync(codegraphDir)) {
  status("codegraph", "skipped", "worktree-local index exists (.codegraph)");
} else if (!commandAvailable("codegraph")) {
  status("codegraph", "skipped", "codegraph CLI not installed");
} else {
  status("codegraph", "pending", "initialize worktree-local index");
  runCmd("codegraph", ["init", "-i", targetDir]);
}

// 6. sqz / rtk Output Reduction
if (!sqz) {
  status("sqz", "skipped", "not requested");
} else if (existsSync(claudeSettings)) {
  status("sqz", "configured", "project hook detected");
} else if (!commandAvailable("sqz")) {
  status("sqz", "skipped", "sqz CLI not installed");
} else {
  status("sqz", "pending", "install sqz project hooks");
  runCmd("sqz", ["init", "-y", "--only", "claude"]);
}

if (commandAvailable("rtk")) {
  status("rtk", "configured", "global RTK reducer detected");
} else {
  status("rtk", "skipped", "rtk CLI not installed");
}

// 7. Herdr Workspace Integration
if (herdrAvailable) {
  herdrWorkspaceData ??= readHerdrWorkspaceData();
  if (herdrWorkspaceData) {
    const { workspaces, paths } = herdrWorkspaceData;
    const match = workspaces.find((workspace) => workspaceMatchesRepository(workspace, paths));
    if (match) {
      status("herdr", "configured", `workspace "${match.label}" (${match.workspace_id})`);
    } else {
      status("herdr", "pending", `create Herdr workspace "${projectName}"`);
      runCmd("herdr", ["workspace", "create", "--cwd", targetDir, "--label", projectName, "--no-focus"]);
    }
  } else {
    status("herdr", "idle", "Herdr server not responding or not running");
  }
} else {
  status("herdr", "skipped", "herdr CLI not installed");
}

// 8. Skill Registry Index
const portableSkillPath = (name, scope) => scope === "project"
  ? `skills/${name}/SKILL.md`
  : join(home, ".agents", "skills", name, "SKILL.md").replaceAll("\\", "/");
const registrySkills = [
  ["pi-herdr-orchestrator", "project", "Deterministic multi-agent repository orchestration"],
  ["engineering-excellence", "user", "Software engineering standards, testing and quality gates"],
  ["gentle-ai", "user", "Harness discipline, RDD review authority and memory"],
  ["triage", "user", "Move issues and PRs through triage state machine"],
  ["to-tickets", "user", "Decompose specs into atomic ticket graphs"],
  ["diagnosing-bugs", "user", "Reproduction feedback loop before fixes"],
  ["tdd", "user", "Test-driven development workflows"],
  ["code-review", "user", "Standards and spec review"],
  ["work-unit-commits", "user", "Plan reviewable atomic work units"],
  ["chained-pr", "user", "Split oversized PRs into chained review slices"],
  ["judgment-day", "user", "Dual blind or adversarial reviews"],
];

const registryRow = ([name, scope, description]) =>
  `| \`${name}\` | ${description} | ${scope} | \`${portableSkillPath(name, scope)}\` |`;

// Catalog rows are owned here: a documented skill keeps its description and scope,
// but its path is always the portable locator. Rows outside the catalog belong to
// the operator and are never rewritten or reordered.
function normalizeSkillRegistry(content) {
  const lines = content.split("\n");
  const rewritten = [];
  const appended = [];
  for (const skill of registrySkills) {
    const [name, scope] = skill;
    const row = registryRow(skill);
    const index = lines.findIndex((line) => line.startsWith("| `" + name + "` |"));
    if (index === -1) {
      appended.push(skill);
      continue;
    }
    if (lines[index] === row) continue;
    const cells = lines[index].split("|");
    if (cells.length < 6) {
      // A catalog row that cannot be patched is replaced by its canonical row, never skipped.
      lines[index] = row;
      rewritten.push(name);
      continue;
    }
    cells[4] = " `" + portableSkillPath(name, scope) + "` ";
    const updated = cells.join("|");
    if (updated !== lines[index]) {
      lines[index] = updated;
      rewritten.push(name);
    }
  }
  if (appended.length) {
    const rows = appended.map(registryRow);
    const headerIndex = lines.findIndex((line) => line.startsWith("| Skill |"));
    let insertAt = lines.length;
    if (headerIndex === -1) {
      while (insertAt > 0 && lines[insertAt - 1] === "") insertAt -= 1;
    } else {
      insertAt = headerIndex + 1;
      while (insertAt < lines.length && lines[insertAt].startsWith("|")) insertAt += 1;
    }
    lines.splice(insertAt, 0, ...rows);
  }
  return { content: rewritten.length || appended.length ? lines.join("\n") : content, rewritten, appended };
}

if (existsSync(registryFile)) {
  const existingRegistry = readFileSync(registryFile, "utf8");
  const { content: normalizedRegistry, rewritten, appended } = normalizeSkillRegistry(existingRegistry);
  if (normalizedRegistry === existingRegistry) {
    status("skill-registry", "configured", ".atl/skill-registry.md matches the documented catalog");
  } else {
    const changes = [];
    if (rewritten.length) changes.push(`rewrote ${rewritten.length} non-portable path${rewritten.length === 1 ? "" : "s"}`);
    if (appended.length) changes.push(`appended ${appended.length} missing documented skill${appended.length === 1 ? "" : "s"}`);
    status("skill-registry", "pending", `update .atl/skill-registry.md (${changes.join(", ")})`);
    if (apply) {
      writeTarget("skill-registry", registryFile, normalizedRegistry);
    } else {
      console.log(`PLAN: update ${registryFile}`);
    }
  }
} else {
  status("skill-registry", "pending", "create .atl/skill-registry.md");
  if (apply) {
    const registryContent = `# Skill Registry - ${projectName}\n\n| Skill | Trigger / description | Scope | Path |\n| --- | --- | --- | --- |\n${registrySkills.map(registryRow).join("\n")}\n`;
    writeTarget("skill-registry", registryFile, registryContent);
  } else {
    console.log(`PLAN: create ${registryFile}`);
  }
}

if (!bootstrap) {
  status("first-session", "skipped", "use --bootstrap to create the dev worktree and verified Herdr Pi lead");
} else if (check) {
  if (bootstrapBaselineBlocked) status("first-session", "blocked", "CODE BASELINE_BLOCKED --bootstrap baseline not satisfied (S8 only; check of the other steps is unaffected)");
  else status("first-session", "pending", "apply is required to create the dev worktree and start Herdr");
} else if (!apply) {
  status("first-session", "pending", "apply is required to create the dev worktree and start Herdr");
} else {
  try {
    const { bootstrapRepository } = await import("../../../scripts/first-session-bootstrap.mjs");
    const result = bootstrapRepository({ targetDir, projectName });
    status("first-session", result.pass ? "configured" : "blocked", `${result.worktree} ${result.agent}`);
    if (!result.pass) failures += 1;
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    failures += 1;
    status("first-session", "blocked", error.message);
  }
}

if (apply) {
  journalAppend({ phase: failures === 0 ? "complete" : "failed", step: "bootstrap", target: heldJournalPath ?? "", result: failures === 0 ? "complete" : "failed" });
  releaseLock();
}
if (check) {
  const failRecords = stepRecords.filter((r) => ["pending", "misconfigured", "conflict"].includes(r.state)
    || (r.state === "blocked" && !["git-baseline", "bootstrap-baseline", "bootstrap-journal"].includes(r.id)));
  const unverifiedRecords = stepRecords.filter((r) => (r.id === "herdr" && r.state === "idle")
    || (r.id === "codegraph" && r.state === "skipped" && codegraph && r.details.includes("not installed"))
    || (r.id === "sqz" && r.state === "skipped" && sqz && r.details.includes("not installed"))
    || (r.id === "first-session" && r.state === "blocked"));
  if (failRecords.length > 0) {
    console.log("CODE: NOT_INITIALIZED");
    console.log(`\nResult: check failed (${failRecords.length} step(s) pending, conflicting or misconfigured; CODE NOT_INITIALIZED)`);
    process.exitCode = 1;
  } else if (unverifiedRecords.length > 0) {
    console.log("CODE: BLOCKED_UNVERIFIED");
    console.log("\nResult: check blocked (CODE BLOCKED_UNVERIFIED)");
    process.exitCode = 2;
  } else {
    console.log("CODE: OK");
    console.log("\nResult: check passed (initialized-ok)");
  }
} else {
  console.log(`\nResult: ${failures === 0 ? (apply ? "completed successfully" : "dry run complete") : `failed (${failures})`}`);
  if (failures > 0) process.exitCode = 1;
}
