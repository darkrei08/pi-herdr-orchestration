import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, join } from "node:path";
import { test } from "node:test";

const root = join(import.meta.dirname, "../../..");
const script = join(root, "skills/pi-herdr-orchestrator/scripts/init-repository.mjs");
const shimSkip = process.platform === "win32" ? "Windows cannot spawn an extensionless /bin/sh PATH shim" : false;

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "orch-init-"));
  const binDir = join(dir, "bin");
  const logPath = join(dir, "codegraph.log");
  const sqzLogPath = join(dir, "sqz.log");
  const herdrLogPath = join(dir, "herdr.log");
  const herdrListPath = join(dir, "herdr-list.json");
  const git = spawnSync("git", ["init", "-q", "-b", "main", dir], { encoding: "utf8" });
  assert.equal(git.status, 0, git.stderr);
  mkdirSync(binDir);
  return { dir, binDir, logPath, sqzLogPath, herdrLogPath, herdrListPath };
}

function snapshot(directory) {
  const files = [];
  const visit = (current, prefix = "") => {
    for (const entry of readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const relative = join(prefix, entry.name);
      const path = join(current, entry.name);
      if (entry.isSymbolicLink()) files.push([relative, Buffer.from(`symlink:${readlinkSync(path)}`)]);
      else if (entry.isDirectory()) visit(path, relative);
      else files.push([relative, readFileSync(path)]);
    }
  };
  visit(directory);
  return files;
}

function installFakeCodegraph(binDir) {
  const binary = join(binDir, "codegraph");
  writeFileSync(binary, `#!/bin/sh
if [ "$1" = "--version" ]; then exit 0; fi
printf '%s\\n' "$*" >> "$CODEGRAPH_LOG"
if [ "$1" = "init" ] && [ "$2" = "-i" ]; then mkdir -p "$3/.codegraph"; fi
`);
  chmodSync(binary, 0o755);
}

function installFakeSqz(binDir) {
  const binary = join(binDir, "sqz");
  writeFileSync(binary, `#!/bin/sh
if [ "$1" = "--version" ]; then exit 0; fi
printf '%s\\n' "$*" >> "$SQZ_LOG"
`);
  chmodSync(binary, 0o755);
}

function installFakeHerdr(binDir) {
  const binary = join(binDir, "herdr");
  writeFileSync(binary, `#!/bin/sh
if [ "$1" = "--version" ]; then exit 0; fi
printf '%s\\n' "$*" >> "$HERDR_LOG"
if [ "$1" = "workspace" ] && [ "$2" = "list" ]; then cat "$HERDR_LIST"; fi
`);
  chmodSync(binary, 0o755);
}

function runInit({ dir, binDir, logPath, sqzLogPath, herdrLogPath, herdrListPath }, extraArgs = [], options = {}) {
  const args = [script];
  if (options.apply !== false) args.push("--apply");
  args.push("--dir", dir);
  if (options.codegraph) args.push("--codegraph");
  if (options.sqz) args.push("--sqz");
  args.push(...extraArgs);
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.toLowerCase() === "path") delete env[key];
  }
  env.PATH = process.platform === "win32"
    ? [binDir, process.env.Path ?? process.env.PATH].filter(Boolean).join(delimiter)
    : `${binDir}:/usr/bin:/bin`;
  return spawnSync(process.execPath, args, {
    env: {
      ...env,
      CODEGRAPH_LOG: logPath,
      SQZ_LOG: sqzLogPath,
      HERDR_LOG: herdrLogPath,
      HERDR_LIST: herdrListPath,
      // os.homedir() reads HOME on POSIX and USERPROFILE on Windows.
      ...(options.home ? { HOME: options.home, USERPROFILE: options.home } : {}),
    },
    encoding: "utf8",
  });
}

function cleanup(dir) {
  rmSync(dir, { recursive: true, force: true });
}

function invocations(logPath) {
  try {
    return readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

test("CodeGraph indexes a worktree only when --codegraph is requested", { skip: shimSkip }, () => {
  const fixture = setup();
  try {
    installFakeCodegraph(fixture.binDir);
    const result = runInit(fixture, [], { codegraph: true });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.logPath), [`init -i ${fixture.dir}`]);
  } finally {
    cleanup(fixture.dir);
  }
});

test("CodeGraph skips an existing worktree-local index", () => {
  const fixture = setup();
  try {
    installFakeCodegraph(fixture.binDir);
    mkdirSync(join(fixture.dir, ".codegraph"));
    const result = runInit(fixture, [], { codegraph: true });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.logPath), []);
    assert.match(result.stdout, /SKIPPED\s+codegraph.*\.codegraph/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("CodeGraph reports a missing binary as skipped", () => {
  const fixture = setup();
  try {
    const result = runInit(fixture, [], { codegraph: true });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.logPath), []);
    assert.match(result.stdout, /SKIPPED\s+codegraph.*not installed/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("CodeGraph does not run by default", () => {
  const fixture = setup();
  try {
    installFakeCodegraph(fixture.binDir);
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.logPath), []);
    assert.match(result.stdout, /SKIPPED\s+codegraph.*not requested/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("repository initialization does not install or configure retired semantic tooling", () => {
  const fixture = setup();
  try {
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /Serena|serena/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("repository initialization blocks an existing Git repository outside the approved baseline", () => {
  const fixture = setup();
  try {
    const branch = spawnSync("git", ["switch", "-c", "feature/ticket"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(branch.status, 0, branch.stderr);
    const before = snapshot(fixture.dir);

    const result = runInit(fixture);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /BLOCKED\s+git-baseline.*feature\/ticket/);
    assert.deepEqual(snapshot(fixture.dir), before);

    const dryRun = runInit(fixture, [], { apply: false });
    assert.equal(dryRun.status, 0, dryRun.stderr);
    assert.match(dryRun.stdout, /BLOCKED\s+git-baseline.*feature\/ticket/);
    // #331 (T8): dry-run no longer stops at the baseline block; it reports the plan and writes nothing.
    assert.match(dryRun.stdout, /PLAN:/);
    assert.match(dryRun.stdout, /PENDING\s+gitignore/);
    assert.deepEqual(snapshot(fixture.dir), before);
  } finally {
    cleanup(fixture.dir);
  }
});

test("repository initialization accepts a detached HEAD at origin/main", () => {
  const fixture = setup();
  try {
    const commit = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "baseline"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(commit.status, 0, commit.stderr);
    const originMain = spawnSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(originMain.status, 0, originMain.stderr);
    const detached = spawnSync("git", ["switch", "--detach", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(detached.status, 0, detached.stderr);

    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /CONFIGURED\s+git.*existing Git repository detected/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("repository initialization blocks a detached HEAD that is not origin/main", () => {
  const fixture = setup();
  try {
    const baseline = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "baseline"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(baseline.status, 0, baseline.stderr);
    const originMain = spawnSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(originMain.status, 0, originMain.stderr);
    const other = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "other"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(other.status, 0, other.stderr);
    const detached = spawnSync("git", ["switch", "--detach", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(detached.status, 0, detached.stderr);
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: fixture.dir, encoding: "utf8" }).stdout.trim();
    const before = snapshot(fixture.dir);

    const result = runInit(fixture);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, new RegExp(`BLOCKED\\s+git-baseline.*detached HEAD ${head}`));
    assert.deepEqual(snapshot(fixture.dir), before);
  } finally {
    cleanup(fixture.dir);
  }
});

test("initial repository detection finds a target nested inside a parent repository", () => {
  const fixture = setup();
  const nestedDir = join(fixture.dir, "nested");
  rmSync(join(fixture.dir, ".git"), { recursive: true, force: true });
  mkdirSync(nestedDir);
  try {
    const git = spawnSync("git", ["init", "-q", "-b", "main"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(git.status, 0, git.stderr);
    const result = runInit({ ...fixture, dir: nestedDir });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /CONFIGURED\s+git.*existing Git repository detected/);
    assert.doesNotMatch(result.stdout, /RUN:\s+git init/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("sqz skips an existing Claude hook even when --sqz is requested", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".claude", "settings.local.json");
  const settings = '{"existing":true}\n';
  try {
    installFakeSqz(fixture.binDir);
    mkdirSync(join(fixture.dir, ".claude"));
    writeFileSync(settingsPath, settings);
    const result = runInit(fixture, [], { sqz: true });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.sqzLogPath), []);
    assert.equal(readFileSync(settingsPath, "utf8"), settings);
    assert.match(result.stdout, /CONFIGURED\s+sqz.*project hook detected/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("sqz receives the constrained Claude hook arguments when --sqz is requested", { skip: shimSkip }, () => {
  const fixture = setup();
  try {
    installFakeSqz(fixture.binDir);
    const result = runInit(fixture, [], { sqz: true });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.sqzLogPath), ["init -y --only claude"]);
  } finally {
    cleanup(fixture.dir);
  }
});

test("repository initialization resolves the first-session bootstrap from the repository root", () => {
  const source = readFileSync(join(root, "skills/pi-herdr-orchestrator/scripts/init-repository.mjs"), "utf8");
  assert.match(source, /import\("\.\.\/\.\.\/\.\.\/scripts\/first-session-bootstrap\.mjs"\)/);
});

test("repository initialization writes the workflow owner marker", () => {
  const fixture = setup();
  try {
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    const owner = JSON.parse(readFileSync(join(fixture.dir, ".pi", "workflow-owner.json"), "utf8"));
    assert.deepEqual(owner, { workflowOwner: "pi-herdr-orchestrator" });
    assert.match(result.stdout, /CONFIGURED\s+workflow-owner.*pi-herdr-orchestrator/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("repository initialization refuses a conflicting workflow owner", () => {
  const fixture = setup();
  const ownerPath = join(fixture.dir, ".pi", "workflow-owner.json");
  const existing = '{"workflowOwner":"other-orchestrator"}\n';
  try {
    mkdirSync(join(fixture.dir, ".pi"), { recursive: true });
    writeFileSync(ownerPath, existing);
    const result = runInit(fixture, ["--bootstrap"]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /BLOCKED\s+workflow-owner.*other-orchestrator/);
    assert.equal(readFileSync(ownerPath, "utf8"), existing);
    assert.equal(existsSync(join(fixture.dir, ".gitignore")), false);
    assert.deepEqual(invocations(fixture.herdrLogPath), []);
  } finally {
    cleanup(fixture.dir);
  }
});

test("bootstrap blocks before mutating a non-Git directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-init-cold-start-"));
  const fixture = {
    dir,
    binDir: join(dir, "bin"),
    logPath: join(dir, "codegraph.log"),
    sqzLogPath: join(dir, "sqz.log"),
    herdrLogPath: join(dir, "herdr.log"),
    herdrListPath: join(dir, "herdr-list.json"),
  };
  try {
    const before = snapshot(dir);
    const result = runInit(fixture, ["--bootstrap"]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /BLOCKED\s+bootstrap-baseline.*Git repository/);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test("bootstrap entrypoints share the missing-baseline verdict for an empty .git directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-init-empty-git-"));
  const fixture = {
    dir,
    binDir: join(dir, "bin"),
    logPath: join(dir, "codegraph.log"),
    sqzLogPath: join(dir, "sqz.log"),
    herdrLogPath: join(dir, "herdr.log"),
    herdrListPath: join(dir, "herdr-list.json"),
  };
  try {
    mkdirSync(join(dir, ".git"));
    mkdirSync(join(dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(join(dir, ".pi", "pi-extensible-workflows", "settings.json"), '{"extensionSettings":{"herdr":{"enableFullyInspectableMode":true}}}\n');
    const before = snapshot(dir);
    const standalone = spawnSync(process.execPath, [join(root, "scripts/first-session-bootstrap.mjs"), "--apply", "--dir", dir], { encoding: "utf8" });
    assert.equal(standalone.status, 1, standalone.stderr);
    assert.match(standalone.stderr, /BLOCKED: target is not a Git repository; bootstrap requires origin\/main/);
    const init = runInit(fixture, ["--bootstrap"]);
    assert.equal(init.status, 1, init.stderr);
    assert.match(init.stdout, /BLOCKED\s+bootstrap-baseline.*target is not a Git repository; bootstrap requires origin\/main/);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test("bootstrap blocks a Git repository without an origin remote before mutating", () => {
  const fixture = setup();
  rmSync(join(fixture.dir, ".git"), { recursive: true, force: true });
  try {
    const git = spawnSync("git", ["init", "-q", "-b", "main"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(git.status, 0, git.stderr);
    const before = snapshot(fixture.dir);
    const result = runInit(fixture, ["--bootstrap"]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /BLOCKED\s+bootstrap-baseline.*origin remote is missing/);
    assert.deepEqual(snapshot(fixture.dir), before);
  } finally {
    cleanup(fixture.dir);
  }
});

test("bootstrap blocks a Git repository without origin/main before mutating", () => {
  const fixture = setup();
  const origin = join(fixture.dir, "origin.git");
  rmSync(join(fixture.dir, ".git"), { recursive: true, force: true });
  try {
    const git = spawnSync("git", ["init", "-q", "-b", "main"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(git.status, 0, git.stderr);
    const remote = spawnSync("git", ["init", "--bare", "-q", origin], { encoding: "utf8" });
    assert.equal(remote.status, 0, remote.stderr);
    const addRemote = spawnSync("git", ["remote", "add", "origin", origin], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(addRemote.status, 0, addRemote.stderr);
    const before = snapshot(fixture.dir);
    const result = runInit(fixture, ["--bootstrap"]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /BLOCKED\s+bootstrap-baseline.*origin\/main is not resolvable/);
    assert.deepEqual(snapshot(fixture.dir), before);
  } finally {
    cleanup(fixture.dir);
  }
});

test("bootstrap dry run blocks a non-Git directory without mutating", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-init-cold-start-dry-run-"));
  const fixture = {
    dir,
    binDir: join(dir, "bin"),
    logPath: join(dir, "codegraph.log"),
    sqzLogPath: join(dir, "sqz.log"),
    herdrLogPath: join(dir, "herdr.log"),
    herdrListPath: join(dir, "herdr-list.json"),
  };
  try {
    const before = snapshot(dir);
    const result = runInit(fixture, ["--bootstrap"], { apply: false });
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /BLOCKED\s+bootstrap-baseline.*Git repository/);
    assert.deepEqual(snapshot(dir), before);
  } finally {
    cleanup(dir);
  }
});

test("PiWorkflow writes fully inspectable Herdr mode when no project settings exist", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
  try {
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
    assert.equal(settings.extensionSettings.herdr.enableFullyInspectableMode, true);
    assert.match(result.stdout, /WROTE .*settings\.json/);
    assert.match(result.stdout, /PENDING\s+pi-workflow-herdr.*fully inspectable Herdr transport/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("PiWorkflow rejects an explicitly disabled setting without mutating the repository", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
  const settings = `{\n  "unrelated": { "keep": true },\n  "extensionSettings": {\n    "other": { "value": 7 },\n    "herdr": { "enableFullyInspectableMode": false, "local": "preserve" }\n  }\n}\n`;
  try {
    mkdirSync(join(fixture.dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(settingsPath, settings);
    const before = snapshot(fixture.dir);
    const result = runInit(fixture);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /MISCONFIGURED\s+pi-workflow-herdr/);
    assert.ok(result.stdout.includes(settingsPath));
    assert.match(result.stdout, /enableFullyInspectableMode must be true/);
    assert.equal(readFileSync(settingsPath, "utf8"), settings);
    assert.deepEqual(snapshot(fixture.dir), before);
  } finally {
    cleanup(fixture.dir);
  }
});

test("PiWorkflow enables an absent fully inspectable setting and preserves existing settings", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
  const settings = `{\n  "extensionSettings": {\n    "herdr": { "local": "preserve" }\n  }\n}\n`;
  try {
    mkdirSync(join(fixture.dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(settingsPath, settings);
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    const updated = JSON.parse(readFileSync(settingsPath, "utf8"));
    assert.equal(updated.extensionSettings.herdr.enableFullyInspectableMode, true);
    assert.equal(updated.extensionSettings.herdr.local, "preserve");
    assert.match(result.stdout, /PENDING\s+pi-workflow-herdr.*fully inspectable Herdr transport/);
    assert.match(result.stdout, /setting absent/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("PiWorkflow preserves fully inspectable settings byte for byte", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
  const settings = `{\n  "extensionSettings": {\n    "herdr": {\n      "enableFullyInspectableMode": true\n    }\n  },\n  "retention": { "olderThanDays": 14 }\n}\n`;
  try {
    mkdirSync(join(fixture.dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(settingsPath, settings);
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(settingsPath, "utf8"), settings);
    assert.doesNotMatch(result.stdout, /WROTE .*settings\.json/);
    assert.match(result.stdout, /CONFIGURED\s+pi-workflow-herdr.*fully inspectable Herdr transport/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("PiWorkflow reports misconfigured project settings without rewriting them", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
  const settings = "{ not json";
  try {
    mkdirSync(join(fixture.dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(settingsPath, settings);
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /MISCONFIGURED\s+pi-workflow-herdr/);
    assert.equal(readFileSync(settingsPath, "utf8"), settings);
  } finally {
    cleanup(fixture.dir);
  }
});

test("PiWorkflow rejects non-object PiWorkflow settings without rewriting them", () => {
  for (const [level, invalidValues] of Object.entries({
    extensionSettings: [[], "invalid", 7],
    "extensionSettings.herdr": [[], "invalid", 7],
  })) {
    for (const invalidValue of invalidValues) {
      const fixture = setup();
      const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
      const settingsObject = level === "extensionSettings"
        ? { extensionSettings: invalidValue }
        : { extensionSettings: { herdr: invalidValue } };
      const settings = `${JSON.stringify(settingsObject)}\n`;
      try {
        mkdirSync(join(fixture.dir, ".pi", "pi-extensible-workflows"), { recursive: true });
        writeFileSync(settingsPath, settings);

        const applyBefore = readFileSync(settingsPath);
        const applyResult = runInit(fixture);
        assert.equal(applyResult.status, 1, `${level}=${JSON.stringify(invalidValue)}: ${applyResult.stderr}`);
        assert.match(applyResult.stdout, /MISCONFIGURED\s+pi-workflow-herdr/);
        assert.ok(applyResult.stdout.includes(settingsPath));
        assert.ok(applyResult.stdout.includes(level));
        assert.deepEqual(readFileSync(settingsPath), applyBefore);

        const dryRunBefore = readFileSync(settingsPath);
        const dryRunResult = runInit(fixture, [], { apply: false });
        assert.equal(dryRunResult.status, 0, `${level}=${JSON.stringify(invalidValue)}: ${dryRunResult.stderr}`);
        assert.match(dryRunResult.stdout, /MISCONFIGURED\s+pi-workflow-herdr/);
        assert.ok(dryRunResult.stdout.includes(settingsPath));
        assert.ok(dryRunResult.stdout.includes(level));
        assert.deepEqual(readFileSync(settingsPath), dryRunBefore);
      } finally {
        cleanup(fixture.dir);
      }
    }
  }
});

test("PiWorkflow blocks bootstrap before mutating a repository with invalid settings", () => {
  const fixture = setup();
  const settingsPath = join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json");
  const settings = "{ not json";
  try {
    const commit = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "baseline"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(commit.status, 0, commit.stderr);
    const remote = spawnSync("git", ["remote", "add", "origin", fixture.dir], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(remote.status, 0, remote.stderr);
    const originMain = spawnSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(originMain.status, 0, originMain.stderr);
    installFakeHerdr(fixture.binDir);
    mkdirSync(join(fixture.dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(settingsPath, settings);
    const before = snapshot(fixture.dir);
    const result = runInit(fixture, ["--bootstrap"]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /MISCONFIGURED\s+pi-workflow-herdr/);
    assert.match(result.stdout, /Result: failed \(1\)/);
    assert.deepEqual(snapshot(fixture.dir), before);
    assert.deepEqual(invocations(fixture.herdrLogPath), []);
  } finally {
    cleanup(fixture.dir);
  }
});

test("existing skill registries migrate stale absolute skill paths", () => {
  const fixture = setup();
  const registryPath = join(fixture.dir, ".atl", "skill-registry.md");
  try {
    mkdirSync(join(fixture.dir, ".atl"), { recursive: true });
    writeFileSync(registryPath, "# Custom header\n\n| Skill | Trigger / description | Scope | Path |\n| --- | --- | --- | --- |\n| `engineering-excellence` | Keep this description | user | `/root/.agents/skills/engineering-excellence/SKILL.md` |\n| `code-review` | Legacy location | user | `/usr/local/legacy/code-review/SKILL.md` |\n");
    const result = runInit(fixture, [], { home: "/portable-home" });
    assert.equal(result.status, 0, result.stderr);
    const registry = readFileSync(registryPath, "utf8");
    assert.doesNotMatch(registry, /`\/root\/\.agents\/skills\//);
    assert.doesNotMatch(registry, /\/usr\/local\/legacy\//);
    assert.match(registry, /`\/portable-home\/\.agents\/skills\/engineering-excellence\/SKILL\.md`/);
    assert.match(registry, /`\/portable-home\/\.agents\/skills\/code-review\/SKILL\.md`/);
    assert.match(result.stdout, /PENDING\s+skill-registry.*rewrote 2 non-portable paths/);
    assert.match(registry, /Keep this description/);
    assert.match(registry, /Legacy location/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("incomplete skill registries gain the missing documented rows and keep operator rows", () => {
  const fixture = setup();
  const registryPath = join(fixture.dir, ".atl", "skill-registry.md");
  const operatorRow = "| `my-own-skill` | Operator-maintained skill | project | `skills/my-own-skill/SKILL.md` |";
  try {
    mkdirSync(join(fixture.dir, ".atl"), { recursive: true });
    writeFileSync(registryPath, `# Custom header\n\n| Skill | Trigger / description | Scope | Path |\n| --- | --- | --- | --- |\n| \`tdd\` | Local wording | user | \`/usr/local/legacy/tdd/SKILL.md\` |\n${operatorRow}\n`);
    const result = runInit(fixture, [], { home: "/portable-home" });
    assert.equal(result.status, 0, result.stderr);
    const registry = readFileSync(registryPath, "utf8");
    const lines = registry.split("\n");
    assert.match(result.stdout, /PENDING\s+skill-registry.*rewrote 1 non-portable path.*appended 10 missing documented skills/);
    assert.match(registry, /`\/portable-home\/\.agents\/skills\/tdd\/SKILL\.md`/);
    assert.ok(lines.includes(operatorRow), "operator row must survive verbatim");
    assert.ok(lines.includes("| `pi-herdr-orchestrator` | Deterministic multi-agent repository orchestration | project | `skills/pi-herdr-orchestrator/SKILL.md` |"));
    assert.ok(lines.includes("| `judgment-day` | Dual blind or adversarial reviews | user | `/portable-home/.agents/skills/judgment-day/SKILL.md` |"));
    assert.ok(lines.indexOf("| `tdd` | Local wording | user | `/portable-home/.agents/skills/tdd/SKILL.md` |") < lines.indexOf(operatorRow), "existing row order is preserved");
    assert.ok(lines.indexOf(operatorRow) < lines.indexOf("| `judgment-day` | Dual blind or adversarial reviews | user | `/portable-home/.agents/skills/judgment-day/SKILL.md` |"), "appended rows follow the existing table");
    assert.match(registry, /^# Custom header$/m);
  } finally {
    cleanup(fixture.dir);
  }
});

test("a skill registry that matches the documented catalog is left byte-identical", () => {
  const fixture = setup();
  const registryPath = join(fixture.dir, ".atl", "skill-registry.md");
  try {
    const created = runInit(fixture, [], { home: "/portable-home" });
    assert.equal(created.status, 0, created.stderr);
    const registry = readFileSync(registryPath, "utf8");
    const second = runInit(fixture, [], { home: "/portable-home" });
    assert.equal(second.status, 0, second.stderr);
    assert.equal(readFileSync(registryPath, "utf8"), registry);
    assert.match(second.stdout, /CONFIGURED\s+skill-registry/);
    assert.doesNotMatch(second.stdout, /WROTE .*skill-registry/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("generated skill registry uses portable locators instead of Linux-only absolute paths", () => {
  const fixture = setup();
  try {
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    const registry = readFileSync(join(fixture.dir, ".atl", "skill-registry.md"), "utf8");
    assert.equal(registry.includes(join(homedir(), ".agents", "skills").replaceAll("\\", "/")), true);
    assert.equal(registry.includes("skills/pi-herdr-orchestrator/SKILL.md"), true);
  } finally {
    cleanup(fixture.dir);
  }
});

test("Herdr workspace creation is deterministic and precedes workflow dispatch", { skip: shimSkip }, () => {
  const fixture = setup();
  try {
    installFakeHerdr(fixture.binDir);
    writeFileSync(fixture.herdrListPath, '{"result":{"workspaces":[]}}\n');
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.herdrLogPath), [
      "workspace list",
      `workspace create --cwd ${fixture.dir} --label ${basename(fixture.dir)} --no-focus`,
    ]);
    assert.match(result.stdout, /PENDING\s+herdr.*create Herdr workspace/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("Herdr workspace registration is skipped when the workspace already exists", { skip: shimSkip }, () => {
  const fixture = setup();
  try {
    installFakeHerdr(fixture.binDir);
    const existing = { result: { workspaces: [{ label: basename(fixture.dir), workspace_id: "ws_1", worktree: { repo_root: fixture.dir } }] } };
    writeFileSync(fixture.herdrListPath, `${JSON.stringify(existing)}\n`);
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.herdrLogPath), ["workspace list"]);
    assert.match(result.stdout, /CONFIGURED\s+herdr/);
  } finally {
    cleanup(fixture.dir);
  }
});

test("Herdr reuses a workspace through the Git common directory of a linked checkout", { skip: shimSkip }, () => {
  const fixture = setup();
  const linked = join(fixture.dir, "linked-checkout");
  try {
    const commit = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "baseline"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(commit.status, 0, commit.stderr);
    const originMain = spawnSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(originMain.status, 0, originMain.stderr);
    const worktree = spawnSync("git", ["worktree", "add", "--detach", linked, "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(worktree.status, 0, worktree.stderr);
    installFakeHerdr(fixture.binDir);
    const commonDir = spawnSync("git", ["-C", linked, "rev-parse", "--git-common-dir"], { encoding: "utf8" }).stdout.trim();
    const existing = { result: { workspaces: [{ label: basename(fixture.dir), workspace_id: "ws_common", worktree: { repo_root: commonDir } }] } };
    writeFileSync(fixture.herdrListPath, `${JSON.stringify(existing)}\n`);
    const result = runInit({ ...fixture, dir: linked }, ["--name", basename(fixture.dir)]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(invocations(fixture.herdrLogPath), ["workspace list"]);
    assert.match(result.stdout, /CONFIGURED\s+herdr.*ws_common/);
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", linked], { cwd: fixture.dir, encoding: "utf8" });
    cleanup(fixture.dir);
  }
});

test("Herdr rejects a same-label workspace belonging to another checkout before mutation", { skip: shimSkip }, () => {
  const fixture = setup();
  const foreignPath = join(fixture.dir, "foreign-repository");
  try {
    installFakeHerdr(fixture.binDir);
    const existing = { result: { workspaces: [{ label: "shared-project", workspace_id: "foreign", worktree: { repo_root: foreignPath } }] } };
    writeFileSync(fixture.herdrListPath, `${JSON.stringify(existing)}\n`);
    const before = snapshot(fixture.dir).filter(([path]) => path !== "herdr.log");
    const result = runInit(fixture, ["--name", "shared-project"]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, new RegExp(`CONFLICT\\s+herdr.*${fixture.dir}.*${foreignPath}`));
    assert.deepEqual(snapshot(fixture.dir).filter(([path]) => path !== "herdr.log"), before);
    assert.deepEqual(invocations(fixture.herdrLogPath), ["workspace list"]);

    const dryRunBefore = snapshot(fixture.dir).filter(([path]) => path !== "herdr.log");
    const dryRun = runInit(fixture, ["--name", "shared-project"], { apply: false });
    assert.equal(dryRun.status, 0, dryRun.stderr);
    assert.match(dryRun.stdout, new RegExp(`CONFLICT\\s+herdr.*${fixture.dir}.*${foreignPath}`));
    assert.deepEqual(snapshot(fixture.dir).filter(([path]) => path !== "herdr.log"), dryRunBefore);
    assert.deepEqual(invocations(fixture.herdrLogPath), ["workspace list", "workspace list"]);
  } finally {
    cleanup(fixture.dir);
  }
});

// --- #331 B3 matrix (EAHG-04 section 3), mapped to this slice ---
// T1 normal init, T2 already-initialized/idempotent, T3 linked worktree canonical
// identity, T4 broken symlink, T5 missing dependency, T6 interrupted init
// (journal/lock leftovers), T7 operator conflicts, T8 non-baseline branch.
// NOT implemented here: T9 (husky core.hooksPath) and the aimem/graphify owner
// steps (S2/S6/S9) — init-repository has no hooks step and calls no `aimem init`
// in this slice, so there is no hooksPath or missing-aimem surface to probe;
// T5 is therefore mapped through the git probe (--check) and an explicitly
// requested --codegraph binary. T6 simulates a kill -9 via journal/lock
// leftovers instead of timing a real SIGKILL mid-write.
function runCheck(fixture, extraArgs = [], options = {}) {
  return runInit(fixture, ["--check", ...extraArgs], { ...options, apply: false });
}
function snapshotWithoutJournal(directory) {
  return snapshot(directory).filter(([path]) => !path.startsWith(join(".git", "bootstrap")));
}

test("B3 T1/T2: check fails before init, apply initializes, check passes, rerun is idempotent", () => {
  const fixture = setup();
  try {
    const before = snapshot(fixture.dir);
    const check1 = runCheck(fixture);
    assert.equal(check1.status, 1, check1.stderr);
    assert.match(check1.stdout, /CODE: NOT_INITIALIZED/);
    assert.deepEqual(snapshot(fixture.dir), before);
    assert.equal(existsSync(join(fixture.dir, ".git", "bootstrap.lock")), false);
    assert.equal(existsSync(join(fixture.dir, ".git", "bootstrap-journal.jsonl")), false);

    const applied = runInit(fixture);
    assert.equal(applied.status, 0, applied.stderr);
    const identityPath = join(fixture.dir, ".git", "engram-project-identity.json");
    const identity = JSON.parse(readFileSync(identityPath, "utf8"));
    assert.equal(identity.project, basename(fixture.dir));
    assert.match(identity.id, /^[0-9a-f]{32}$/);
    assert.equal(existsSync(join(fixture.dir, ".git", "bootstrap.lock")), false, "lock released after apply");
    assert.match(readFileSync(join(fixture.dir, ".git", "bootstrap-journal.jsonl"), "utf8"), /"phase":"begin"/);
    assert.deepEqual(readdirSync(fixture.dir).filter((name) => name.includes(".init-bootstrap-")), []);

    const check2 = runCheck(fixture);
    assert.equal(check2.status, 0, check2.stdout);
    assert.match(check2.stdout, /CODE: OK/);
    assert.match(check2.stdout, /initialized-ok/);

    const initialized = snapshotWithoutJournal(fixture.dir);
    const rerun = runInit(fixture);
    assert.equal(rerun.status, 0, rerun.stderr);
    assert.doesNotMatch(rerun.stdout, /WROTE /);
    assert.deepEqual(snapshotWithoutJournal(fixture.dir), initialized);
    assert.equal(readFileSync(identityPath, "utf8"), JSON.stringify(identity, null, 2) + "\n");
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3 T3: linked worktree resolves the same canonical identity and creates no per-worktree file", () => {
  const fixture = setup();
  const linked = join(fixture.dir, "linked-checkout");
  try {
    const applied = runInit(fixture);
    assert.equal(applied.status, 0, applied.stderr);
    writeFileSync(join(fixture.dir, ".worktrees", ".gitkeep"), "");
    const addAll = spawnSync("git", ["add", "-A", "-f"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(addAll.status, 0, addAll.stderr);
    const commit = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "initialized"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(commit.status, 0, commit.stderr);
    const originMain = spawnSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(originMain.status, 0, originMain.stderr);
    const worktree = spawnSync("git", ["worktree", "add", "--detach", linked, "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(worktree.status, 0, worktree.stderr);

    const identityPath = join(fixture.dir, ".git", "engram-project-identity.json");
    const identityBefore = readFileSync(identityPath, "utf8");
    const linkedFixture = { ...fixture, dir: linked };
    const check = runCheck(linkedFixture);
    assert.equal(check.status, 0, check.stdout);
    assert.match(check.stdout, /CONFIGURED\s+engram.*project identity/);
    const appliedLinked = runInit(linkedFixture);
    assert.equal(appliedLinked.status, 0, appliedLinked.stderr);
    assert.equal(readFileSync(identityPath, "utf8"), identityBefore, "canonical identity is not rewritten from a worktree");
    const perWorktreeIdentity = readdirSync(join(fixture.dir, ".git", "worktrees"))
      .some((name) => existsSync(join(fixture.dir, ".git", "worktrees", name, "engram-project-identity.json")));
    assert.equal(perWorktreeIdentity, false, "no per-worktree identity file is created");
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", linked], { cwd: fixture.dir, encoding: "utf8" });
    cleanup(fixture.dir);
  }
});

test("B3 T3b: a divergent per-worktree identity is reported, never created or overwritten", () => {
  const fixture = setup();
  const linked = join(fixture.dir, "linked-checkout");
  try {
    const commit = spawnSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "baseline"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(commit.status, 0, commit.stderr);
    const originMain = spawnSync("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(originMain.status, 0, originMain.stderr);
    const worktree = spawnSync("git", ["worktree", "add", "--detach", linked, "HEAD"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(worktree.status, 0, worktree.stderr);
    const worktreeGitDir = readdirSync(join(fixture.dir, ".git", "worktrees"))[0];
    const perWorktreePath = join(fixture.dir, ".git", "worktrees", worktreeGitDir, "engram-project-identity.json");
    const divergent = `${JSON.stringify({ version: 1, id: "deadbeef", project: "someone-else" }, null, 2)}\n`;
    writeFileSync(perWorktreePath, divergent);
    const linkedFixture = { ...fixture, dir: linked };
    for (const [label, result] of [["check", runCheck(linkedFixture)], ["apply", runInit(linkedFixture)], ["dry-run", runInit(linkedFixture, [], { apply: false })]]) {
      assert.equal(result.status, 1, `${label}: ${result.stdout}`);
      assert.match(result.stdout, /CODE IDENTITY_DIVERGENT/);
      assert.match(result.stdout, /CODE: IDENTITY_DIVERGENT/);
    }
    assert.equal(readFileSync(perWorktreePath, "utf8"), divergent);
    assert.equal(existsSync(join(fixture.dir, ".git", "engram-project-identity.json")), false, "no canonical file is silently created over a divergence");
    assert.equal(existsSync(join(linked, ".gitignore")), false);
  } finally {
    spawnSync("git", ["worktree", "remove", "--force", linked], { cwd: fixture.dir, encoding: "utf8" });
    cleanup(fixture.dir);
  }
});

test("B3 T4: a broken .gga symlink is a coded failure in every mode and is never overwritten", { skip: shimSkip }, () => {
  const fixture = setup();
  const ggaPath = join(fixture.dir, ".gga");
  try {
    symlinkSync(join(fixture.dir, "no-such-target"), ggaPath);
    const before = snapshot(fixture.dir);
    for (const [label, result] of [["check", runCheck(fixture)], ["apply", runInit(fixture)], ["dry-run", runInit(fixture, [], { apply: false })]]) {
      assert.equal(result.status, 1, `${label}: ${result.stdout}`);
      assert.match(result.stdout, /BLOCKED\s+gga.*CODE BROKEN_SYMLINK/);
      assert.match(result.stdout, /CODE: BROKEN_SYMLINK/);
    }
    assert.equal(readlinkSync(ggaPath), join(fixture.dir, "no-such-target"));
    assert.deepEqual(snapshot(fixture.dir), before);
    assert.equal(existsSync(join(fixture.dir, ".git", "bootstrap-journal.jsonl")), false);
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3 T4b: a valid .gga symlink counts as operator-managed and its target is untouched", { skip: shimSkip }, () => {
  const fixture = setup();
  const profile = join(fixture.dir, "profile.gga");
  const content = 'PROVIDER="operator"\n';
  try {
    writeFileSync(profile, content);
    symlinkSync(profile, join(fixture.dir, ".gga"));
    const result = runInit(fixture);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /CONFIGURED\s+gga/);
    assert.equal(readFileSync(profile, "utf8"), content);
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3 T4c: a symlinked parent directory (.pi -> outside) blocks the write through it", { skip: shimSkip }, () => {
  const fixture = setup();
  const outside = join(fixture.dir, "..", `outside-${process.pid}-${Date.now()}`);
  try {
    mkdirSync(outside, { recursive: true });
    writeFileSync(join(outside, "sentinel.txt"), "keep-me\n");
    symlinkSync(outside, join(fixture.dir, ".pi"), "dir");
    const result = runInit(fixture);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout, /CODE SYMLINK_PARENT/);
    assert.equal(readFileSync(join(outside, "sentinel.txt"), "utf8"), "keep-me\n");
    assert.equal(existsSync(join(outside, "pi-extensible-workflows", "settings.json")), false, "rename must not write through the symlinked parent");
  } finally {
    cleanup(fixture.dir);
    cleanup(outside);
  }
});

test("B3 T6c: a second apply launched while the first holds a stolen stale lock is LOCK_HELD, with no claim leftovers", { skip: shimSkip }, async () => {
  const fixture = setup();
  const rawDir = join(fixture.dir, "..", `raw-${process.pid}-${Date.now()}`);
  const shimBin = join(fixture.dir, "..", `gitshim-${process.pid}-${Date.now()}`);
  try {
    // Raw uninitialized repo (setup() fixture is pre-initialized and its apply path never takes the lock).
    mkdirSync(rawDir, { recursive: true });
    assert.equal(spawnSync("git", ["init", "-q", "-b", "main", rawDir], { encoding: "utf8" }).status, 0);
    // Git shim that sleeps only for process A (env-gated) and only on git-common-dir, which the script re-resolves during the write phase too: A therefore holds the lock for seconds while fast process B reaches its lock check.
    mkdirSync(shimBin, { recursive: true });
    writeFileSync(join(shimBin, "git"), "#!/bin/sh\nif [ -n \"$SLOW_GIT_COMMON_DIR\" ]; then case \"$*\" in *git-common-dir*) sleep 3;; esac; fi\nexec /usr/bin/git \"$@\"\n");
    chmodSync(join(shimBin, "git"), 0o755);
    const deadPid = spawnSync(process.execPath, ["-e", ""]).pid;
    const lockPath = join(rawDir, ".git", "bootstrap.lock");
    writeFileSync(lockPath, `${JSON.stringify({ pid: deadPid, ts: "2026-01-01T00:00:00.000Z" })}\n`);
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (key.toLowerCase() === "path") delete env[key];
    env.PATH = `${shimBin}:${fixture.binDir}:/usr/bin:/bin`;
    const run = (extraEnv) => new Promise((resolvePromise, rejectPromise) => {
      const child = spawn(process.execPath, [script, "--apply", "--dir", rawDir], { env: { ...env, ...extraEnv }, encoding: "utf8" });
      let stdout = "";
      child.stdout.on("data", (chunk) => { stdout += chunk; });
      child.stderr.on("data", (chunk) => { stdout += chunk; });
      child.on("error", rejectPromise);
      child.on("close", (status) => resolvePromise({ status, stdout }));
    });
    const aPromise = run({ SLOW_GIT_COMMON_DIR: "1" });
    // Launch B only after A observably holds the lock (stolen stale lock now carries A's pid).
    let holderPid = deadPid;
    for (let attempt = 0; attempt < 600 && holderPid === deadPid; attempt += 1) {
      try { holderPid = JSON.parse(readFileSync(lockPath, "utf8")).pid; } catch {}
      if (holderPid === deadPid) await new Promise((resolvePromise) => setTimeout(resolvePromise, 25));
    }
    assert.notEqual(holderPid, deadPid, "process A never acquired the stolen lock");
    const bPromise = run({});
    const [a, b] = await Promise.all([aPromise, bPromise]);
    assert.equal(a.status, 0, a.stdout);
    assert.equal(b.status, 1, b.stdout);
    assert.match(b.stdout, /LOCK_HELD/);
    assert.equal(readdirSync(join(rawDir, ".git")).some((entry) => entry.includes(".steal-")), false, "no claim leftovers");
    assert.equal(existsSync(lockPath), false, "winner released its lock on exit");
  } finally {
    cleanup(fixture.dir);
    cleanup(rawDir);
    cleanup(shimBin);
  }
});

test("B3 T5: --check without git on PATH is BLOCKED_UNVERIFIED (exit 2), and an explicitly requested missing --codegraph binary is too", () => {
  const fixture = setup();
  try {
    const env = { ...process.env, PATH: fixture.binDir };
    for (const key of Object.keys(env)) if (key.toLowerCase() === "path" && key !== "PATH") delete env[key];
    env.PATH = fixture.binDir;
    const noGit = spawnSync(process.execPath, [script, "--check", "--dir", fixture.dir], { env, encoding: "utf8" });
    assert.equal(noGit.status, 2, noGit.stdout);
    assert.match(noGit.stdout, /CODE MISSING_DEPENDENCY/);
    assert.match(noGit.stdout, /CODE: MISSING_DEPENDENCY/);

    const applied = runInit(fixture);
    assert.equal(applied.status, 0, applied.stderr);
    const withCodegraph = runCheck(fixture, [], { codegraph: true });
    assert.equal(withCodegraph.status, 2, withCodegraph.stdout);
    assert.match(withCodegraph.stdout, /CODE: BLOCKED_UNVERIFIED/);
    assert.equal(runCheck(fixture).status, 0);
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3 T6: an interrupted journal makes --check exit 2 INTERRUPTED and --apply resumes to a clean check", () => {
  const fixture = setup();
  const journalPath = join(fixture.dir, ".git", "bootstrap-journal.jsonl");
  const identityPath = join(fixture.dir, ".git", "engram-project-identity.json");
  try {
    const dangling = `${JSON.stringify({ ts: "2026-01-01T00:00:00.000Z", phase: "begin", step: "engram", target: identityPath, before: "absent", result: "planned" })}\n`;
    writeFileSync(journalPath, dangling);
    const before = snapshot(fixture.dir);
    const check = runCheck(fixture);
    assert.equal(check.status, 2, check.stdout);
    assert.match(check.stdout, /CODE INTERRUPTED/);
    assert.deepEqual(snapshot(fixture.dir), before);

    const resumed = runInit(fixture);
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.match(readFileSync(journalPath, "utf8"), /"phase":"resume"/);
    assert.equal(existsSync(join(fixture.dir, ".git", "bootstrap.lock")), false);
    assert.equal(runCheck(fixture).status, 0);
    for (const jsonPath of [identityPath, join(fixture.dir, ".pi", "workflow-owner.json"), join(fixture.dir, ".pi", "pi-extensible-workflows", "settings.json")]) {
      assert.doesNotThrow(() => JSON.parse(readFileSync(jsonPath, "utf8")), `${jsonPath} must not be truncated`);
    }
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3 T6b: a held lock refuses apply with LOCK_HELD, a dead-pid lock is stolen and released", () => {
  const fixture = setup();
  const lockPath = join(fixture.dir, ".git", "bootstrap.lock");
  try {
    writeFileSync(lockPath, `${JSON.stringify({ pid: process.pid, ts: new Date().toISOString() })}\n`);
    const before = snapshot(fixture.dir);
    const held = runInit(fixture);
    assert.equal(held.status, 1, held.stdout);
    assert.match(held.stdout, /CODE: LOCK_HELD/);
    assert.deepEqual(snapshot(fixture.dir), before);
    const heldCheck = runCheck(fixture);
    assert.equal(heldCheck.status, 2, heldCheck.stdout);
    assert.match(heldCheck.stdout, /CODE: LOCK_HELD/);

    writeFileSync(lockPath, `${JSON.stringify({ pid: 2147483647, ts: "2026-01-01T00:00:00.000Z" })}\n`);
    const staleCheck = runCheck(fixture);
    assert.equal(staleCheck.status, 2, staleCheck.stdout);
    assert.match(staleCheck.stdout, /CODE: STALE_LOCK/);
    const resumed = runInit(fixture);
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal(existsSync(lockPath), false);
    assert.equal(runCheck(fixture).status, 0);
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3 T7/T8: conflicts fail --check with codes and zero writes; check/dry-run are exempt from the baseline block", { skip: shimSkip }, () => {
  const fixture = setup();
  const ownerPath = join(fixture.dir, ".pi", "workflow-owner.json");
  const existing = '{"workflowOwner":"other-orchestrator"}\n';
  try {
    mkdirSync(join(fixture.dir, ".pi"), { recursive: true });
    writeFileSync(ownerPath, existing);
    const before = snapshot(fixture.dir);
    const conflictCheck = runCheck(fixture);
    assert.equal(conflictCheck.status, 1, conflictCheck.stdout);
    assert.match(conflictCheck.stdout, /CODE WORKFLOW_OWNER_CONFLICT/);
    assert.deepEqual(snapshot(fixture.dir), before);
    rmSync(ownerPath);

    const applied = runInit(fixture);
    assert.equal(applied.status, 0, applied.stderr);
    const branch = spawnSync("git", ["switch", "-c", "feature/ticket-331"], { cwd: fixture.dir, encoding: "utf8" });
    assert.equal(branch.status, 0, branch.stderr);
    const exemptCheck = runCheck(fixture);
    assert.equal(exemptCheck.status, 0, exemptCheck.stdout);
    assert.match(exemptCheck.stdout, /BLOCKED\s+git-baseline.*feature\/ticket-331/);
    assert.match(exemptCheck.stdout, /CODE: OK/);
    const exemptDry = runInit(fixture, [], { apply: false });
    assert.equal(exemptDry.status, 0, exemptDry.stderr);
    assert.match(exemptDry.stdout, /BLOCKED\s+git-baseline/);

    installFakeHerdr(fixture.binDir);
    const foreign = { result: { workspaces: [{ label: basename(fixture.dir), workspace_id: "foreign", worktree: { repo_root: join(fixture.dir, "elsewhere") } }] } };
    writeFileSync(fixture.herdrListPath, `${JSON.stringify(foreign)}\n`);
    const beforeHerdr = snapshot(fixture.dir).filter(([path]) => path !== "herdr.log");
    const herdrCheck = runCheck(fixture);
    assert.equal(herdrCheck.status, 1, herdrCheck.stdout);
    assert.match(herdrCheck.stdout, /CODE: HERDR_WORKSPACE_CONFLICT/);
    assert.deepEqual(snapshot(fixture.dir).filter(([path]) => path !== "herdr.log"), beforeHerdr);
  } finally {
    cleanup(fixture.dir);
  }
});

test("B3: --apply combined with --check is a usage error (exit 2) and --help writes nothing", () => {
  const fixture = setup();
  try {
    const before = snapshot(fixture.dir);
    const usage = runInit(fixture, ["--check"]);
    assert.equal(usage.status, 2, usage.stdout);
    assert.match(usage.stdout, /CODE: USAGE_ERROR/);
    const help = spawnSync(process.execPath, [script, "--help", "--dir", fixture.dir], { encoding: "utf8" });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /--check/);
    assert.deepEqual(snapshot(fixture.dir), before);
  } finally {
    cleanup(fixture.dir);
  }
});
