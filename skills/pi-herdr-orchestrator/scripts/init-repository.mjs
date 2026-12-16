#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { bootstrapBaselineFailure, isBootstrapBaseline, readBootstrapBaseline, workspaceIdentityConflict, workspaceIdentityPaths, workspaceMatchesRepository } from "../../../scripts/first-session-bootstrap.mjs";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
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
  --codegraph      Initialize a worktree-local CodeGraph index (default: skipped)
  --sqz            Install sqz project hooks (default: skipped)
  --bootstrap      Create the dev worktree and start a verified Herdr Pi lead
  --dir, -d <path> Target repository directory (default: current working directory)
  --name, -n <name> Project/repository name (default: directory basename)
  --help, -h       Show this help message`);
  process.exit(0);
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
  const label = apply ? "RUN" : "PLAN";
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

function status(id, state, details = "") {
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
  status("workflow-owner", "blocked", `existing workflow owner (${owner}); takeover requires manual approval`);
  console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
  process.exit(apply ? 1 : 0);
}

if (bootstrap) {
  try {
    const { assertBootstrapBaseline } = await import("../../../scripts/first-session-bootstrap.mjs");
    assertBootstrapBaseline(targetDir);
  } catch (error) {
    status("bootstrap-baseline", "blocked", error.message);
    console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
    process.exit(apply ? 1 : 0);
  }
}

const isGitRepo = Boolean(resolveGitDir(targetDir));
if (isGitRepo) {
  const baseline = readBootstrapBaseline(targetDir);
  if (!isBootstrapBaseline(baseline, "dev")) {
    status("git-baseline", "blocked", bootstrapBaselineFailure(baseline, "dev"));
    console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
    process.exit(apply ? 1 : 0);
  }
}

// Validate existing PiWorkflow settings before any mutation.
const workflowSettingsDir = join(targetDir, ".pi", "pi-extensible-workflows");
const workflowSettingsPath = join(workflowSettingsDir, "settings.json");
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
    console.log(`\nResult: ${apply ? "failed (1)" : "blocked"}`);
    process.exit(apply ? 1 : 0);
  }
}

console.log(`Repository Initialization: ${apply ? "APPLY" : "DRY RUN (no mutations)"}`);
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
const gitignorePath = join(targetDir, ".gitignore");
const worktreesDir = join(targetDir, ".worktrees");
const requiredIgnores = [".worktrees/", ".codegraph/", ".atl/"];

let gitignoreContent = "";
if (existsSync(gitignorePath)) {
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
    writeFileSync(gitignorePath, updated, "utf8");
    console.log(`WROTE ${gitignorePath}`);
  } else {
    console.log(`PLAN: append ${missingIgnores.join(", ")} to ${gitignorePath}`);
  }
}

if (existsSync(worktreesDir)) {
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
      mkdirSync(workflowSettingsDir, { recursive: true });
      writeFileSync(workflowSettingsPath, serializedSettings, "utf8");
      console.log(`WROTE ${workflowSettingsPath}`);
    } else {
      console.log(`PLAN: write ${workflowSettingsPath}`);
    }
  }
}

if (workflowOwner?.workflowOwner === "pi-herdr-orchestrator") {
  status("workflow-owner", "configured", "pi-herdr-orchestrator owns workflow startup");
} else if (apply) {
  mkdirSync(join(targetDir, ".pi"), { recursive: true });
  writeFileSync(workflowOwnerPath, `${JSON.stringify({ workflowOwner: "pi-herdr-orchestrator" }, null, 2)}\n`, "utf8");
  status("workflow-owner", "configured", "pi-herdr-orchestrator owns workflow startup");
  console.log(`WROTE ${workflowOwnerPath}`);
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

// 3. Engram Project Identity
const resolvedGitDir = resolveGitDir(targetDir);
if (resolvedGitDir && existsSync(resolvedGitDir)) {
  const engramIdentityPath = join(resolvedGitDir, "engram-project-identity.json");
  if (existsSync(engramIdentityPath)) {
    try {
      const data = JSON.parse(readFileSync(engramIdentityPath, "utf8"));
      status("engram", "configured", `project identity: ${data.project} (${data.id})`);
    } catch {
      status("engram", "misconfigured", "invalid identity JSON");
    }
  } else {
    status("engram", "pending", `provision project identity for ${projectName}`);
    if (apply) {
      const identity = {
        version: 1,
        id: randomUUID().replace(/-/g, ""),
        project: projectName,
      };
      writeFileSync(engramIdentityPath, JSON.stringify(identity, null, 2) + "\n", "utf8");
      console.log(`WROTE ${engramIdentityPath}`);
    } else {
      console.log(`PLAN: write ${engramIdentityPath}`);
    }
  }
} else {
  status("engram", "deferred", "waiting for git initialization");
}

// 4. Guardian Angel (.gga and AGENTS.md)
const ggaPath = join(targetDir, ".gga");
const agentsPath = join(targetDir, "AGENTS.md");

if (existsSync(ggaPath)) {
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
    writeFileSync(ggaPath, ggaConfig, "utf8");
    console.log(`WROTE ${ggaPath}`);
  } else {
    console.log(`PLAN: create ${ggaPath}`);
  }
}

if (existsSync(agentsPath)) {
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
    writeFileSync(agentsPath, agentsConfig, "utf8");
    console.log(`WROTE ${agentsPath}`);
  } else {
    console.log(`PLAN: create ${agentsPath}`);
  }
}

// 5. CodeGraph Index
const codegraphDir = join(targetDir, ".codegraph");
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
const claudeSettings = join(targetDir, ".claude", "settings.local.json");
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
const atlDir = join(targetDir, ".atl");
const registryFile = join(atlDir, "skill-registry.md");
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
      writeFileSync(registryFile, normalizedRegistry, "utf8");
      console.log(`WROTE ${registryFile}`);
    } else {
      console.log(`PLAN: update ${registryFile}`);
    }
  }
} else {
  status("skill-registry", "pending", "create .atl/skill-registry.md");
  if (apply) {
    mkdirSync(atlDir, { recursive: true });
    const registryContent = `# Skill Registry - ${projectName}\n\n| Skill | Trigger / description | Scope | Path |\n| --- | --- | --- | --- |\n${registrySkills.map(registryRow).join("\n")}\n`;
    writeFileSync(registryFile, registryContent, "utf8");
    console.log(`WROTE ${registryFile}`);
  } else {
    console.log(`PLAN: create ${registryFile}`);
  }
}

if (!bootstrap) {
  status("first-session", "skipped", "use --bootstrap to create the dev worktree and verified Herdr Pi lead");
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

console.log(`\nResult: ${failures === 0 ? (apply ? "completed successfully" : "dry run complete") : `failed (${failures})`}`);
if (failures > 0) process.exitCode = 1;
