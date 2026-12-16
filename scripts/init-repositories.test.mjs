import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BOOTSTRAP_BASELINE_DEFINITION, bootstrapBaselineFailure, isBootstrapBaseline } from "./first-session-bootstrap.mjs";
import { buildInitArgs, discoverRepositories } from "./init-repositories.mjs";

const repositoryRoot = join(import.meta.dirname, "..");
const script = join(repositoryRoot, "scripts/init-repositories.mjs");
const shimSkip = process.platform === "win32" ? "Windows cannot spawn an extensionless /bin/sh PATH shim" : false;
// Windows paths contain backslashes, which a RegExp reads as escapes.
const regexpEscape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function installFakeHerdr(binDir) {
  const binary = join(binDir, "herdr");
  writeFileSync(binary, `#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const args = process.argv.slice(2);
const statePath = process.env.HERDR_STATE;
const state = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : {};
const save = () => writeFileSync(statePath, JSON.stringify(state));
const result = (value) => process.stdout.write(JSON.stringify({ result: value }));
if (args[0] === "--version") process.exit(0);
if (args[0] === "workspace" && args[1] === "list") {
  result({ workspaces: state.workspace ? [{ workspace_id: "ws", repo_root: state.repoRoot, active_tab_id: state.tabId ?? null }] : [] });
} else if (args[0] === "workspace" && args[1] === "create") {
  state.workspace = true;
  state.repoRoot = args[args.indexOf("--cwd") + 1];
  save();
  result({ workspace_id: "ws" });
} else if (args[0] === "tab" && args[1] === "create") {
  state.tabId = "ws:t1";
  state.paneId = "ws:p1";
  state.cwd = args[args.indexOf("--cwd") + 1];
  state.label = args[args.indexOf("--label") + 1];
  save();
  result({ tab: { tab_id: state.tabId, label: state.label, focused: true, workspace_id: "ws" }, root_pane: { tab_id: state.tabId, pane_id: state.paneId, workspace_id: "ws" } });
} else if (args[0] === "agent" && args[1] === "start") {
  state.agent = args[2];
  save();
  result({ agent: { name: state.agent } });
} else if (args[0] === "agent" && args[1] === "prompt") {
  state.prompted = true;
  state.token = args.join(" ").match(/BOOTSTRAP_[a-f0-9]+/)?.[0] ?? "BOOTSTRAP_CHECK";
  save();
  result({});
} else if (args[0] === "tab" && args[1] === "list") {
  result({ tabs: state.tabId ? [{ tab_id: state.tabId, label: state.label, focused: true, workspace_id: "ws" }] : [] });
} else if (args[0] === "tab" && args[1] === "get") {
  result({ tab: { tab_id: state.tabId, label: state.label, focused: true, workspace_id: "ws" } });
} else if (args[0] === "tab" && args[1] === "focus") {
  result({});
} else if (args[0] === "pane" && args[1] === "list") {
  result({ panes: [{ pane_id: state.paneId, tab_id: state.tabId, workspace_id: "ws", cwd: state.cwd, revision: state.prompted ? 2 : 1 }] });
} else if (args[0] === "pane" && args[1] === "read") {
  const text = state.prompted
    ? state.token + "\\n" + state.cwd + "\\ndev\\n" + state.token + "_END\\n↓ Jump to latest message · Ctrl+End"
    : state.cwd + "\\n↓ Jump to latest message · Ctrl+End";
  process.stdout.write(text);
} else if (args[0] === "agent" && args[1] === "get") {
  result({ agent: { name: state.agent, agent: state.agent, pane_id: state.paneId, tab_id: state.tabId, workspace_id: "ws", cwd: state.cwd } });
} else {
  result({});
}
`);
  chmodSync(binary, 0o755);
}

test("selects main and detached origin/main checkouts and reports other baselines as skipped", () => {
  const parent = mkdtempSync(join(tmpdir(), "repo-init-baselines-"));
  const main = join(parent, "main");
  const detachedMain = join(parent, "detached-main");
  const detachedOther = join(parent, "detached-other");
  const dev = join(parent, "dev");
  const feature = join(parent, "feature");
  const setup = (directory) => {
    execFileSync("git", ["init", "-q", "-b", "main", directory], { stdio: "ignore" });
    execFileSync("git", ["-C", directory, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", directory, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", directory, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    execFileSync("git", ["-C", directory, "update-ref", "refs/remotes/origin/main", "HEAD"]);
  };
  const output = [];
  const log = console.log;
  try {
    setup(main);
    setup(detachedMain);
    execFileSync("git", ["-C", detachedMain, "switch", "--detach", "HEAD"], { stdio: "ignore" });
    setup(detachedOther);
    execFileSync("git", ["-C", detachedOther, "commit", "--allow-empty", "-m", "other"], { stdio: "ignore" });
    execFileSync("git", ["-C", detachedOther, "switch", "--detach", "HEAD"], { stdio: "ignore" });
    setup(dev);
    execFileSync("git", ["-C", dev, "switch", "-c", "dev"], { stdio: "ignore" });
    setup(feature);
    execFileSync("git", ["-C", feature, "switch", "-c", "feature/ticket"], { stdio: "ignore" });
    console.log = (...args) => output.push(args.join(" "));

    assert.deepEqual(discoverRepositories(parent), [detachedMain, main].sort());
    assert.equal(isBootstrapBaseline({ branch: "", head: "baseline", originMain: "baseline" }), true);
    assert.equal(bootstrapBaselineFailure({ branch: "", head: "baseline", originMain: "baseline" }), null);
    assert.match(output.join("\n"), new RegExp(`SKIPPED.*${regexpEscape(detachedOther)}.*${BOOTSTRAP_BASELINE_DEFINITION}`));
    assert.match(output.join("\n"), new RegExp(`SKIPPED.*${regexpEscape(dev)}.*${BOOTSTRAP_BASELINE_DEFINITION}`));
    assert.match(output.join("\n"), new RegExp(`SKIPPED.*${regexpEscape(feature)}.*${BOOTSTRAP_BASELINE_DEFINITION}`));
  } finally {
    console.log = log;
    rmSync(parent, { recursive: true, force: true });
  }
});

test("documents the recursive main baseline used by discovery and rejection messages", () => {
  assert.equal(
    BOOTSTRAP_BASELINE_DEFINITION,
    "a checkout is on the baseline when its branch is main, or its HEAD is detached at refs/remotes/origin/main; anything else is not the baseline and is refused before mutation",
  );
  const docs = [
    join(repositoryRoot, "README.md"),
    join(repositoryRoot, "skills/pi-herdr-orchestrator/references/bootstrap.md"),
  ].map((path) => readFileSync(path, "utf8"));
  for (const text of docs) assert.ok(text.toLowerCase().includes(BOOTSTRAP_BASELINE_DEFINITION.toLowerCase()));
  const rejected = bootstrapBaselineFailure({ branch: "feature/ticket", head: "feature", originMain: "baseline" });
  assert.ok(rejected.includes(BOOTSTRAP_BASELINE_DEFINITION));
  assert.equal(isBootstrapBaseline({ branch: "dev", head: "baseline", originMain: "baseline" }), false);
  assert.equal(isBootstrapBaseline({ branch: "", head: "baseline", originMain: "baseline" }), true);
});

test("prefers the main checkout over an external dev worktree", () => {
  const parent = mkdtempSync(join(tmpdir(), "repo-init-main-first-"));
  const root = join(parent, "repo");
  const dev = join(parent, "external-dev");
  try {
    execFileSync("git", ["init", "-q", "-b", "main", root], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "branch", "origin/main"]);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", dev, "origin/main"], { stdio: "ignore" });
    assert.deepEqual(discoverRepositories(parent), [root]);
  } finally {
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", dev], { stdio: "ignore" });
    rmSync(parent, { recursive: true, force: true });
  }
});

test("selects a detached origin/main checkout over an invalid sibling of the same repository", () => {
  const parent = mkdtempSync(join(tmpdir(), "repo-init-same-repository-"));
  const root = mkdtempSync(join(tmpdir(), "repo-init-same-repository-root-"));
  const feature = join(parent, "a-feature");
  const detached = join(parent, "b-detached");
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "update-ref", "refs/remotes/origin/main", "HEAD"]);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "feature/ticket", feature, "origin/main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "worktree", "add", "--detach", detached, "origin/main"], { stdio: "ignore" });

    assert.deepEqual(discoverRepositories(parent), [detached]);
  } finally {
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", feature], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", detached], { stdio: "ignore" });
    rmSync(root, { recursive: true, force: true });
    rmSync(parent, { recursive: true, force: true });
  }
});

test("skips a repository when every checkout is outside the approved baseline", () => {
  const parent = mkdtempSync(join(tmpdir(), "repo-init-all-"));
  const root = mkdtempSync(join(tmpdir(), "repo-init-root-"));
  const dev = join(parent, "repo", "dev");
  const task = join(parent, "repo", "task");
  const output = [];
  const log = console.log;
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", dev, "HEAD"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "task", task, "HEAD"], { stdio: "ignore" });
    mkdirSync(join(parent, "repo", ".worktrees", "generated", ".git"), { recursive: true });
    console.log = (...args) => output.push(args.join(" "));

    assert.deepEqual(discoverRepositories(parent), []);
    assert.match(output.join("\n"), new RegExp(`SKIPPED.*${regexpEscape(dev)}.*current branch dev`));
    assert.match(output.join("\n"), new RegExp(`SKIPPED.*${regexpEscape(task)}.*current branch task`));
  } finally {
    console.log = log;
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", dev], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", task], { stdio: "ignore" });
    rmSync(root, { recursive: true, force: true });
    rmSync(parent, { recursive: true, force: true });
  }
});

test("bootstraps from the main checkout when an external dev worktree already exists", { skip: shimSkip }, () => {
  const parent = mkdtempSync(join(tmpdir(), "repo-init-bootstrap-e2e-"));
  const repository = join(parent, "repo");
  const dev = join(parent, "external-dev");
  const binDir = join(parent, "bin");
  const statePath = join(parent, "herdr-state.json");
  mkdirSync(binDir);
  try {
    execFileSync("git", ["init", "-q", "-b", "main", repository], { stdio: "ignore" });
    execFileSync("git", ["-C", repository, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", repository, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", repository, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    const origin = join(parent, "origin.git");
    execFileSync("git", ["init", "--bare", "-q", origin], { stdio: "ignore" });
    execFileSync("git", ["-C", repository, "remote", "add", "origin", origin], { stdio: "ignore" });
    execFileSync("git", ["-C", repository, "push", "-q", "-u", "origin", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", repository, "worktree", "add", "-b", "dev", dev, "origin/main"], { stdio: "ignore" });
    installFakeHerdr(binDir);
    const result = spawnSync(process.execPath, [script, "--apply", "--bootstrap", "--parent", parent], {
      env: { ...process.env, PATH: `${binDir}:${process.env.PATH}`, HERDR_STATE: statePath },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    const state = JSON.parse(readFileSync(statePath, "utf8"));
    assert.equal(realpathSync(state.cwd), realpathSync(dev));
    assert.equal(state.label, "repo-dev");
    assert.equal(JSON.parse(readFileSync(join(repository, ".pi", "workflow-owner.json"), "utf8")).workflowOwner, "pi-herdr-orchestrator");
    assert.match(execFileSync("git", ["-C", repository, "worktree", "list", "--porcelain"], { encoding: "utf8" }), new RegExp(`worktree ${regexpEscape(realpathSync(dev))}`));
  } finally {
    execFileSync("git", ["-C", repository, "worktree", "remove", "--force", dev], { stdio: "ignore" });
    rmSync(parent, { recursive: true, force: true });
  }
});

test("builds an explicit apply/bootstrap invocation per repository", () => {
  assert.deepEqual(buildInitArgs("/repos/alpha", { apply: true, bootstrap: true }), [
    "--apply", "--bootstrap", "--dir", "/repos/alpha",
  ]);
  assert.deepEqual(buildInitArgs("/repos/alpha", { apply: false, bootstrap: false }), [
    "--dir", "/repos/alpha",
  ]);
});
