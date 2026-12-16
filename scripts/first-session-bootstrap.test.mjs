import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { assertBootstrapBaseline, BOOTSTRAP_BASELINE_DEFINITION, bootstrapRepository, buildBootstrapPlan, buildDevWorktreePlan, buildTabLabel, UI_MARKER } from "./first-session-bootstrap.mjs";
import { canonicalPath } from "./worktree-factory.mjs";

// Windows cannot spawn the extensionless /bin/sh shim these tests install on PATH.
const shimSkip = process.platform === "win32" ? "Windows cannot spawn an extensionless /bin/sh PATH shim" : false;

// Windows paths contain backslashes, which a RegExp reads as escapes.
const regexpEscape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function gitWorktreePath(root, suffix) {
  const porcelain = execFileSync("git", ["-C", root, "worktree", "list", "--porcelain"], { encoding: "utf8" });
  const entry = porcelain.split("\n").find((line) => line.startsWith("worktree ") && line.trimEnd().endsWith(suffix));
  return entry.slice("worktree ".length).trim();
}

function configureWorkflowSettings(root, value = { extensionSettings: { herdr: { enableFullyInspectableMode: true } } }) {
  mkdirSync(join(root, ".pi", "pi-extensible-workflows"), { recursive: true });
  writeFileSync(join(root, ".pi", "pi-extensible-workflows", "settings.json"), `${JSON.stringify(value)}\n`);
}

function configureBootstrapOrigin(root) {
  execFileSync("git", ["-C", root, "remote", "add", "origin", root]);
  execFileSync("git", ["-C", root, "update-ref", "refs/remotes/origin/main", "HEAD"]);
}

function installFakeHerdr(binDir) {
  const binary = join(binDir, "herdr");
  writeFileSync(binary, `#!/bin/sh
printf '%s\\n' "$*" >> "$HERDR_LOG"
if [ "$1" = "workspace" ] && [ "$2" = "list" ]; then
  printf '%s\\n' "$HERDR_LIST"
elif [ "$1" = "workspace" ] && [ "$2" = "create" ]; then
  printf '%s\\n' '{"workspace":{"workspace_id":"created"}}'
else
  printf '%s\\n' '{}'
fi
`);
  chmodSync(binary, 0o755);
}

function snapshot(directory) {
  const files = [];
  const visit = (current, prefix = "") => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = join(prefix, entry.name);
      const path = join(current, entry.name);
      if (entry.isDirectory()) visit(path, relative);
      else files.push([relative, readFileSync(path)]);
    }
  };
  visit(directory);
  return files;
}

function bootstrapFixture(mutateOnPrompt = () => {}, prepareBeforePrompt = () => {}) {
  const root = mkdtempSync(join(tmpdir(), "first-session-bootstrap-state-"));
  // A real Herdr transport reports the canonical worktree path, not the symlinked
  // tmpdir spelling; the pane prints it in native form, as a shell `pwd` does.
  const dev = `${canonicalPath(root)}/.worktrees/dev`;
  const devNative = resolve(dev);
  execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
  execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
  execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
  writeFileSync(join(root, "tracked.txt"), "baseline\n");
  execFileSync("git", ["-C", root, "add", "tracked.txt"]);
  execFileSync("git", ["-C", root, "commit", "-m", "baseline"], { stdio: "ignore" });
  configureBootstrapOrigin(root);
  configureWorkflowSettings(root);
  const baselineCommit = execFileSync("git", ["-C", root, "rev-parse", "origin/main"], { encoding: "utf8" }).trim();
  const calls = [];
  let created = false;
  let prompted = false;
  let token = "BOOTSTRAP_CHECK";
  let tabLabel = "";
  const run = (args) => {
    calls.push(args);
    if (args[0] === "workspace" && args[1] === "list") return { workspaces: [] };
    if (args[0] === "workspace" && args[1] === "create") {
      prepareBeforePrompt(dev);
      return { workspace_id: "w1", tab: { tab_id: "w1:t0" } };
    };
    if (args[0] === "tab" && args[1] === "create") {
      created = true;
      tabLabel = args[args.indexOf("--label") + 1];
      return { tab: { tab_id: "w1:t1", label: tabLabel, focused: true, workspace_id: "w1" }, root_pane: { tab_id: "w1:t1", pane_id: "w1:p1", workspace_id: "w1" } };
    }
    if (args[0] === "agent" && args[1] === "get") {
      const name = args[2];
      return { agent: { name, agent: name, pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev } };
    }
    if (args[0] === "agent" && args[1] === "prompt") {
      prompted = true;
      mutateOnPrompt(dev);
      token = args.join(" ").match(/BOOTSTRAP_[a-f0-9]+/)?.[0] ?? token;
      return {};
    }
    if (args[0] === "tab" && args[1] === "list") return { tabs: created ? [{ tab_id: "w1:t1", label: tabLabel, focused: true, workspace_id: "w1" }] : [] };
    if (args[0] === "tab" && args[1] === "get") return { tab: { tab_id: "w1:t1", label: tabLabel, focused: true, workspace_id: "w1" } };
    if (args[0] === "pane" && args[1] === "list") return { panes: [{ pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev, revision: prompted ? 2 : 1 }] };
    if (args[0] === "pane" && args[1] === "read") {
      return { text: prompted ? `${token}\n${devNative}\ndev\n${token}_END\n${UI_MARKER}` : `${devNative}\n${UI_MARKER}` };
    }
    return {};
  };
  return { root, dev, baselineCommit, calls, run };
}

test("plans the shared dev worktree from origin/main", () => {
  const root = resolve("/repo");
  const dev = `${canonicalPath(root)}/.worktrees/dev`;
  assert.deepEqual(buildDevWorktreePlan(root), {
    branch: "dev",
    path: dev,
    args: ["worktree", "add", "-b", "dev", dev, "origin/main"],
  });
});

test("standalone bootstrap blocks invalid PiWorkflow settings before mutation", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-cli-settings-"));
  const settings = "{ not json";
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-qm", "baseline"]);
    configureBootstrapOrigin(root);
    configureWorkflowSettings(root);
    writeFileSync(join(root, ".pi", "pi-extensible-workflows", "settings.json"), settings);
    const result = spawnSync(process.execPath, [import.meta.dirname + "/first-session-bootstrap.mjs", "--apply", "--dir", root], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /invalid PiWorkflow settings/);
    assert.equal(readFileSync(join(root, ".pi", "pi-extensible-workflows", "settings.json"), "utf8"), settings);
    assert.equal(existsSync(join(root, ".worktrees")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("standalone bootstrap blocks a missing baseline before mutating", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-cli-baseline-"));
  try {
    configureWorkflowSettings(root);
    const before = snapshot(root);
    const result = spawnSync(process.execPath, [import.meta.dirname + "/first-session-bootstrap.mjs", "--apply", "--dir", root], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /BLOCKED: target is not a Git repository/);
    assert.deepEqual(snapshot(root), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("standalone bootstrap accepts detached origin/main and rejects feature or detached-elsewhere checkouts", () => {
  const detachedMainRoot = mkdtempSync(join(tmpdir(), "first-session-detached-main-baseline-"));
  const featureRoot = mkdtempSync(join(tmpdir(), "first-session-feature-baseline-"));
  const detachedRoot = mkdtempSync(join(tmpdir(), "first-session-detached-baseline-"));
  try {
    for (const root of [detachedMainRoot, featureRoot, detachedRoot]) {
      execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
      execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
      execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
      execFileSync("git", ["-C", root, "commit", "--allow-empty", "-qm", "baseline"]);
      configureBootstrapOrigin(root);
    }
    execFileSync("git", ["-C", detachedMainRoot, "switch", "--detach", "HEAD"]);
    assert.doesNotThrow(() => assertBootstrapBaseline(detachedMainRoot));

    execFileSync("git", ["-C", featureRoot, "switch", "-c", "feature/ticket"]);
    assert.throws(() => assertBootstrapBaseline(featureRoot), /current branch feature\/ticket/);

    execFileSync("git", ["-C", detachedRoot, "commit", "--allow-empty", "-qm", "other"]);
    execFileSync("git", ["-C", detachedRoot, "switch", "--detach", "HEAD"]);
    assert.throws(() => assertBootstrapBaseline(detachedRoot), /detached HEAD/);
  } finally {
    rmSync(detachedMainRoot, { recursive: true, force: true });
    rmSync(featureRoot, { recursive: true, force: true });
    rmSync(detachedRoot, { recursive: true, force: true });
  }
});

test("standalone bootstrap refuses a same-label foreign workspace before mutation", { skip: shimSkip }, () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-workspace-conflict-"));
  const binDir = mkdtempSync(join(tmpdir(), "first-session-workspace-conflict-bin-"));
  const foreign = join(root, "foreign-checkout");
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-qm", "baseline"]);
    configureBootstrapOrigin(root);
    configureWorkflowSettings(root);
    installFakeHerdr(binDir);
    const list = JSON.stringify({ result: { workspaces: [{ workspace_id: "foreign", label: "shared-project", worktree: { repo_root: foreign } }] } });
    const env = { ...process.env, HERDR_LIST: list, HERDR_LOG: join(binDir, "herdr.log"), PATH: `${binDir}:${process.env.PATH}` };
    const before = snapshot(root);
    const apply = spawnSync(process.execPath, [import.meta.dirname + "/first-session-bootstrap.mjs", "--apply", "--dir", root, "--name", "shared-project"], { encoding: "utf8", env });
    assert.equal(apply.status, 1);
    assert.match(apply.stderr, new RegExp(`target ${regexpEscape(root)}.*${regexpEscape(foreign)}`));
    assert.deepEqual(snapshot(root), before);
    assert.equal(readFileSync(join(binDir, "herdr.log"), "utf8"), "workspace list\n");

    const dryRunBefore = snapshot(root);
    const dryRun = spawnSync(process.execPath, [import.meta.dirname + "/first-session-bootstrap.mjs", "--dir", root, "--name", "shared-project"], { encoding: "utf8", env });
    assert.equal(dryRun.status, 1);
    assert.match(dryRun.stdout, /PLAN: bootstrap shared-project/);
    assert.match(dryRun.stderr, new RegExp(`target ${regexpEscape(root)}.*${regexpEscape(foreign)}`));
    assert.deepEqual(snapshot(root), dryRunBefore);
    assert.equal(readFileSync(join(binDir, "herdr.log"), "utf8"), "workspace list\nworkspace list\n");
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(binDir, { recursive: true, force: true });
  }
});

test("does not reuse a workspace through pane cwd fallback", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-pane-cwd-conflict-"));
  const foreign = join(root, "foreign-checkout");
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-qm", "baseline"]);
    configureBootstrapOrigin(root);
    configureWorkflowSettings(root);
    const calls = [];
    const run = (args) => {
      calls.push(args);
      if (args[0] === "workspace" && args[1] === "list") {
        return { workspaces: [{ workspace_id: "foreign", label: "shared-project", worktree: { repo_root: foreign } }] };
      }
      if (args[0] === "pane" && args[1] === "list") return { panes: [{ cwd: root }] };
      return {};
    };
    const before = snapshot(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, projectName: "shared-project", run }), new RegExp(`target ${regexpEscape(root)}.*${regexpEscape(foreign)}`));
    assert.deepEqual(snapshot(root), before);
    assert.equal(calls.some((args) => args[0] === "workspace" && args[1] === "create"), false);
    assert.equal(calls.some((args) => args[0] === "pane" && args[1] === "list"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("direct bootstrap reports a non-Git baseline before missing PiWorkflow settings", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-baseline-non-git-"));
  try {
    const before = snapshot(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /target is not a Git repository/);
    assert.deepEqual(snapshot(root), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("direct bootstrap blocks a Git repository without origin before mutating", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-baseline-no-origin-"));
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-qm", "baseline"]);
    configureWorkflowSettings(root);
    const before = snapshot(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /origin remote is missing/);
    assert.deepEqual(snapshot(root), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("direct bootstrap blocks an origin without origin/main before mutating", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-baseline-no-main-"));
  const origin = join(root, "origin.git");
  try {
    execFileSync("git", ["-C", root, "init", "-q", "-b", "main"]);
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-qm", "baseline"]);
    execFileSync("git", ["init", "--bare", "-q", origin]);
    execFileSync("git", ["-C", root, "remote", "add", "origin", origin]);
    configureWorkflowSettings(root);
    const before = snapshot(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /origin\/main is not resolvable/);
    assert.deepEqual(snapshot(root), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("bootstraps a clean dev worktree and verifies the lead pane", () => {
  const fixture = bootstrapFixture();
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, true);
    assert.equal(result.checks.commit, true);
    assert.equal(result.checks.worktree, true);
    assert.equal(result.checks.previousCommit, fixture.baselineCommit);
    assert.equal(result.checks.currentCommit, fixture.baselineCommit);
    assert.deepEqual(result.checks.changedPaths, []);
    assert.equal(result.branch, "dev");
    assert.equal(result.worktree, fixture.dev);
    assert.equal(result.commit, fixture.baselineCommit);
    assert.equal(result.publication, "NOT PUBLISHED");
    assert.ok(fixture.calls.some((args) => args[0] === "tab" && args[1] === "create"));
    assert.ok(fixture.calls.some((args) => args[0] === "agent" && args[1] === "start"));
    assert.ok(fixture.calls.some((args) => args[0] === "agent" && args[1] === "prompt"));
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("fails bootstrap when the lead moves HEAD", () => {
  const fixture = bootstrapFixture((dev) => execFileSync("git", ["-C", dev, "commit", "--allow-empty", "-m", "lead moved HEAD"], { stdio: "ignore" }));
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.commit, false);
    assert.equal(result.checks.worktree, true);
    assert.equal(result.checks.previousCommit, fixture.baselineCommit);
    assert.notEqual(result.checks.currentCommit, fixture.baselineCommit);
    assert.deepEqual(result.checks.changedPaths, []);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("fails bootstrap when the lead modifies a tracked file", () => {
  const fixture = bootstrapFixture((dev) => writeFileSync(join(dev, "tracked.txt"), "changed\n"));
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.commit, true);
    assert.equal(result.checks.worktree, false);
    assert.equal(result.checks.previousCommit, fixture.baselineCommit);
    assert.equal(result.checks.currentCommit, fixture.baselineCommit);
    assert.deepEqual(result.checks.changedPaths, ["tracked.txt"]);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("fails bootstrap when the lead adds an untracked file", () => {
  const fixture = bootstrapFixture((dev) => writeFileSync(join(dev, "added.txt"), "added\n"));
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.commit, true);
    assert.equal(result.checks.worktree, false);
    assert.equal(result.checks.previousCommit, fixture.baselineCommit);
    assert.equal(result.checks.currentCommit, fixture.baselineCommit);
    assert.deepEqual(result.checks.changedPaths, ["added.txt"]);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("fails bootstrap when the lead adds an ignored file", () => {
  const fixture = bootstrapFixture(
    (dev) => writeFileSync(join(dev, "ignored.log"), "ignored\n"),
    (dev) => writeFileSync(join(dev, ".gitignore"), "ignored.log\n"),
  );
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.commit, true);
    assert.equal(result.checks.worktree, false);
    assert.deepEqual(result.checks.changedPaths, ["ignored.log"]);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("fails bootstrap when the lead commits a tracked file", () => {
  const fixture = bootstrapFixture((dev) => {
    writeFileSync(join(dev, "tracked.txt"), "committed\n");
    execFileSync("git", ["-C", dev, "commit", "-am", "lead commit"], { stdio: "ignore" });
  });
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.commit, false);
    assert.equal(result.checks.worktree, true);
    assert.deepEqual(result.checks.changedPaths, ["tracked.txt"]);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("ignores pre-existing dirty paths that the lead leaves unchanged", () => {
  const fixture = bootstrapFixture(() => {}, (dev) => writeFileSync(join(dev, "tracked.txt"), "pre-existing\n"));
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, true);
    assert.equal(result.checks.worktree, true);
    assert.deepEqual(result.checks.changedPaths, []);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("reports only paths changed after a pre-existing dirty path", () => {
  const fixture = bootstrapFixture(
    (dev) => writeFileSync(join(dev, "added.txt"), "added\n"),
    (dev) => writeFileSync(join(dev, "tracked.txt"), "pre-existing\n"),
  );
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.worktree, false);
    assert.deepEqual(result.checks.changedPaths, ["added.txt"]);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("reports rename paths without Git quoting", () => {
  const fixture = bootstrapFixture((dev) => execFileSync("git", ["-C", dev, "mv", "tracked.txt", "renamed file.txt"]));
  try {
    const result = bootstrapRepository({ targetDir: fixture.root, run: fixture.run });
    assert.equal(result.pass, false);
    assert.equal(result.checks.commit, true);
    assert.equal(result.checks.worktree, false);
    assert.deepEqual(result.checks.changedPaths, ["renamed file.txt", "tracked.txt"]);
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("rejects a conflicting workflow owner before creating a worktree", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-owner-conflict-"));
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    mkdirSync(join(root, ".pi"));
    writeFileSync(join(root, ".pi", "workflow-owner.json"), '{"workflowOwner":"other-orchestrator"}\n');
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /workflow owner.*manual takeover/);
    assert.equal(existsSync(join(root, ".worktrees", "dev")), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("plans the focused Herdr lead tab and exact first-session checks", () => {
  const plan = buildBootstrapPlan({
    workspaceId: "w1",
    cwd: "/repo/.worktrees/dev",
    projectName: "repo",
    paneId: "w1:p2",
    rootTabId: "w1:t0",
  });

  assert.equal(plan.label, buildTabLabel("repo"));
  assert.deepEqual(plan.commands, [
    ["tab", "create", "--workspace", "w1", "--cwd", "/repo/.worktrees/dev", "--label", buildTabLabel("repo"), "--focus"],
    ["agent", "start", "lead-repo", "--kind", "pi", "--pane", "w1:p2"],
    ["agent", "prompt", "lead-repo", "Run exactly: printf '%s\\n' 'BOOTSTRAP_CHECK'; pwd; git branch --show-current; printf '%s\\n' 'BOOTSTRAP_CHECK_END'; report the exact command output and make no changes."],
    ["pane", "read", "w1:p2", "--source", "recent", "--format", "text", "--lines", "200"],
    ["tab", "close", "w1:t0"],
  ]);
  assert.equal(plan.expectedBranch, "dev");
  assert.equal(plan.expectedMarker, UI_MARKER);
});

test("reuses an existing external dev worktree and verifies its lead tab", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-idempotent-"));
  let dev = join(realpathSync(root), "external-dev");
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", dev, "origin/main"], { stdio: "ignore" });
    dev = gitWorktreePath(root, "external-dev");
    configureWorkflowSettings(root);
    const calls = [];
    let prompted = false;
    let token = "BOOTSTRAP_CHECK";
    const run = (args) => {
      calls.push(args);
      if (args[0] === "workspace" && args[1] === "list") return { workspaces: [{ workspace_id: "w1", worktree: { repo_root: root }, active_tab_id: "w1:t1" }] };
      if (args[0] === "tab" && args[1] === "list") return { tabs: [{ tab_id: "w1:t1", workspace_id: "w1", label: buildTabLabel("repository"), focused: true }] };
      if (args[0] === "tab" && args[1] === "get") return { tab: { tab_id: "w1:t1", workspace_id: "w1", label: buildTabLabel("repository"), focused: true } };
      if (args[0] === "pane" && args[1] === "list") return { panes: [{ pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev, agent: "pi", revision: prompted ? 3 : 2 }] };
      if (args[0] === "agent" && args[1] === "get") return { agent: { name: "lead-repository", agent: "lead-repository", pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev, agent_status: "idle" } };
      if (args[0] === "agent" && args[1] === "prompt") {
        prompted = true;
        token = args.join(" ").match(/BOOTSTRAP_[a-f0-9]+/)?.[0] ?? token;
        return {};
      }
      if (args[0] === "pane" && args[1] === "read") {
        return { text: prompted ? `${token}\n${dev}\ndev\n${token}_END\n${UI_MARKER}` : `${dev}\n${UI_MARKER}` };
      }
      return {};
    };
    const result = bootstrapRepository({ targetDir: root, projectName: "repository", run });
    assert.equal(result.pass, true);
    assert.ok(calls.some((args) => args[0] === "tab" && args[1] === "get"));
    assert.equal(calls.some((args) => args[0] === "tab" && args[1] === "create"), false);
    assert.equal(calls.some((args) => args[0] === "agent" && args[1] === "start"), false);
  } finally {
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", dev], { stdio: "ignore" });
    rmSync(root, { recursive: true, force: true });
  }
});

test("preserves the active tab in an existing Herdr workspace", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-root-tab-"));
  let dev = join(realpathSync(root), "external-dev");
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", dev, "origin/main"], { stdio: "ignore" });
    dev = gitWorktreePath(root, "external-dev");
    configureWorkflowSettings(root);
    const calls = [];
    let prompted = false;
    let created = false;
    let token = "BOOTSTRAP_CHECK";
    const run = (args) => {
      calls.push(args);
      if (args[0] === "workspace" && args[1] === "list") return { workspaces: [{ workspace_id: "w1", worktree: { repo_root: root }, active_tab_id: "w1:t0" }] };
      if (args[0] === "tab" && args[1] === "list") return { tabs: created ? [{ tab_id: "w1:t1", workspace_id: "w1", label: "repo-dev", focused: true }] : [{ tab_id: "w1:t0", workspace_id: "w1", label: "root", focused: true }] };
      if (args[0] === "tab" && args[1] === "get") return { tab: { tab_id: "w1:t1", label: "repo-dev", focused: true, workspace_id: "w1" } };
      if (args[0] === "tab" && args[1] === "create") {
        created = true;
        return { tab: { tab_id: "w1:t1", label: "repo-dev", focused: true, workspace_id: "w1" }, root_pane: { tab_id: "w1:t1", pane_id: "w1:p1", workspace_id: "w1" } };
      }
      if (args[0] === "pane" && args[1] === "list") return { panes: [{ pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev, revision: prompted ? 2 : 1 }] };
      if (args[0] === "agent" && args[1] === "start") return {};
      if (args[0] === "agent" && args[1] === "get") return { agent: { name: "lead-repo", agent: "lead-repo", pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev } };
      if (args[0] === "agent" && args[1] === "prompt") {
        prompted = true;
        token = args.join(" ").match(/BOOTSTRAP_[a-f0-9]+/)?.[0] ?? token;
        return {};
      }
      if (args[0] === "pane" && args[1] === "read") return { text: prompted ? `${token}\n${dev}\ndev\n${token}_END\n${UI_MARKER}` : `${dev}\n${UI_MARKER}` };
      return {};
    };
    const result = bootstrapRepository({ targetDir: root, projectName: "repo", run });
    assert.equal(result.pass, true);
    assert.equal(calls.some((args) => args[0] === "tab" && args[1] === "close" && args[2] === "w1:t0"), false);
  } finally {
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", dev], { stdio: "ignore" });
    rmSync(root, { recursive: true, force: true });
  }
});

test("preserves the root tab when bootstrap verification fails", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-failed-response-"));
  let dev = join(realpathSync(root), "external-dev");
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", dev, "origin/main"], { stdio: "ignore" });
    dev = gitWorktreePath(root, "external-dev");
    configureWorkflowSettings(root);
    const calls = [];
    let prompted = false;
    let created = false;
    const run = (args) => {
      calls.push(args);
      if (args[0] === "workspace" && args[1] === "list") return { workspaces: [{ workspace_id: "w1", worktree: { repo_root: root }, active_tab_id: "w1:t0" }] };
      if (args[0] === "tab" && args[1] === "list") return { tabs: created ? [{ tab_id: "w1:t1", workspace_id: "w1", label: "repo-dev", focused: true }] : [{ tab_id: "w1:t0", workspace_id: "w1", label: "root", focused: true }] };
      if (args[0] === "tab" && args[1] === "get") return { tab: { tab_id: "w1:t1", label: "repo-dev", focused: true, workspace_id: "w1" } };
      if (args[0] === "tab" && args[1] === "create") {
        created = true;
        return { tab: { tab_id: "w1:t1", label: "repo-dev", focused: true, workspace_id: "w1" }, root_pane: { tab_id: "w1:t1", pane_id: "w1:p1", workspace_id: "w1" } };
      }
      if (args[0] === "pane" && args[1] === "list") return { panes: [{ pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev, revision: prompted ? 2 : 1 }] };
      if (args[0] === "agent" && args[1] === "start") return {};
      if (args[0] === "agent" && args[1] === "get") return { agent: { name: "lead-repo", agent: "lead-repo", pane_id: "w1:p1", tab_id: "w1:t1", workspace_id: "w1", cwd: dev } };
      if (args[0] === "agent" && args[1] === "prompt") {
        prompted = true;
        return {};
      }
      if (args[0] === "pane" && args[1] === "read") return { text: prompted ? `${dev}\ninvalid response\n${UI_MARKER}` : `${dev}\n${UI_MARKER}` };
      return {};
    };
    const result = bootstrapRepository({ targetDir: root, projectName: "repo", timeoutMs: 25, run });
    assert.equal(result.pass, false);
    assert.equal(calls.some((args) => args[0] === "tab" && args[1] === "close" && args[2] === "w1:t0"), false);
  } finally {
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", dev], { stdio: "ignore" });
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects a prunable dev worktree registration", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-prunable-dev-"));
  const dev = join(root, "external-dev");
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", dev, "origin/main"], { stdio: "ignore" });
    configureWorkflowSettings(root);
    rmSync(dev, { recursive: true, force: true });
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /stale or prunable/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("standalone bootstrap rejects the dev integration branch before creating a dev worktree", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-root-dev-"));
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "switch", "-c", "dev"], { stdio: "ignore" });
    configureWorkflowSettings(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), new RegExp(`current branch dev; ${BOOTSTRAP_BASELINE_DEFINITION}`));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects a stale local dev branch before attaching a worktree", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-stale-local-dev-"));
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "branch", "dev"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "main-only"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "update-ref", "refs/remotes/origin/main", "main"]);
    configureWorkflowSettings(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /existing dev branch is not based on origin\/main/);
    assert.equal(execFileSync("git", ["-C", root, "worktree", "list", "--porcelain"], { encoding: "utf8" }).includes(".worktrees/dev"), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects an existing dev branch that is stale against origin/main", () => {
  const root = mkdtempSync(join(tmpdir(), "first-session-baseline-"));
  const other = join(root, "other");
  try {
    execFileSync("git", ["-C", root, "init", "-b", "main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "config", "user.email", "test@example.invalid"]);
    execFileSync("git", ["-C", root, "config", "user.name", "Test"]);
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "baseline"], { stdio: "ignore" });
    configureBootstrapOrigin(root);
    execFileSync("git", ["-C", root, "worktree", "add", "-b", "dev", other, "origin/main"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "commit", "--allow-empty", "-m", "main-only"], { stdio: "ignore" });
    execFileSync("git", ["-C", root, "update-ref", "refs/remotes/origin/main", "main"]);
    configureWorkflowSettings(root);
    assert.throws(() => bootstrapRepository({ targetDir: root, run: () => ({}) }), /existing dev branch is not based on origin\/main/);
  } finally {
    execFileSync("git", ["-C", root, "worktree", "remove", "--force", other], { stdio: "ignore" });
    rmSync(root, { recursive: true, force: true });
  }
});
