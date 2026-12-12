import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { assertInstalledMatchesLive, assertLiveAgentCapabilities, assertManagedPiRuntime, assertWorktreeCapability, assertWorktreeOption, inspectInstalledVsLive, inspectLiveAgentCapabilities, inspectManagedPiRuntime, inspectWorktreeCapability, inspectWorktreeOption, managedInstallRoot, managedReleaseVersionFromPath, parsePiList, piEntrypointFromNodeModules, piEntrypointFromResolvedUrl, readManagedCurrentVersion, resolveManagedPiRuntime } from "./capability-preflight.mjs";

function context(overrides = {}) {
  return {
    options: {},
    defaults: {
      model: { provider: "provider", model: "root-model" },
    },
    capabilities: {
      tools: [],
      skills: ["available-skill"],
      extensions: ["builtin:codemode"],
    },
    availableModels: new Set(["provider/root-model"]),
    ...overrides,
  };
}

test("reports live capability gaps separately from installed package inventory", () => {
  const report = inspectLiveAgentCapabilities({
    context: context({ options: { role: "developer" } }),
    configuration: {
      model: "provider/missing-model:high",
      skills: ["!*", "missing-skill"],
      extensions: ["!*", "builtin:missing"],
    },
    roleHookAvailable: true,
  });

  assert.equal(report.source, "AgentPreparationContext");
  assert.equal(report.live.role.status, "delegated-to-pi-ext-roles");
  assert.deepEqual(report.missing, [
    { kind: "model", name: "provider/missing-model" },
    { kind: "skill", name: "missing-skill" },
    { kind: "extension", name: "builtin:missing" },
  ]);
});

test("does not treat wildcard or excluded selectors as unavailable capabilities", () => {
  const report = inspectLiveAgentCapabilities({
    context: context({ options: { role: "developer" } }),
    configuration: {
      skills: ["!*", "available-skill", "*", "!optional-skill"],
      extensions: ["!*", "builtin:codemode", "builtin:*", "!builtin:optional"],
    },
    roleHookAvailable: true,
  });

  assert.deepEqual(report.missing, []);
  assert.equal(report.live.skills.status, "available");
  assert.equal(report.live.extensions.status, "available");
});

test("blocks a requested role when the pi-ext-roles hook is not live", () => {
  const report = inspectLiveAgentCapabilities({
    context: context({ options: { role: "developer" } }),
    configuration: {
      skills: ["!*"],
      extensions: ["!*"],
    },
    roleHookAvailable: false,
  });

  assert.deepEqual(report.missing, [{ kind: "role", name: "developer" }]);
  assert.equal(report.live.role.status, "unavailable");
});

test("fails closed when the provider override drops the alias target", () => {
  // Reproduces the reported UNKNOWN_MODEL: reviewer-model resolves to
  // cliproxyapi/gpt-5.6-luna, but the live session runs under PI_PROVIDER=opencode-go
  // whose catalog lacks that route. Dispatch must report BLOCKED, never retry blindly.
  const input = {
    context: context({
      options: { role: "reviewer" },
      availableModels: new Set(["opencode-go/deepseek-v4.1-flash", "opencode-go/deepseek-v4-pro"]),
    }),
    configuration: {
      model: "cliproxyapi/gpt-5.6-luna:high",
      skills: ["!*", "available-skill"],
      extensions: ["!*", "builtin:codemode"],
    },
    roleHookAvailable: true,
  };

  const report = inspectLiveAgentCapabilities(input);
  assert.deepEqual(report.live.model, { name: "cliproxyapi/gpt-5.6-luna", status: "unavailable" });
  assert.deepEqual(report.missing, [{ kind: "model", name: "cliproxyapi/gpt-5.6-luna" }]);
  assert.throws(
    () => assertLiveAgentCapabilities(input),
    /Live agent capabilities unavailable before dispatch: model=cliproxyapi\/gpt-5\.6-luna\./,
  );
});

test("fails closed when design-taste is requested but unavailable live", () => {
  const input = {
    context: context({ options: { role: "developer" } }),
    configuration: {
      skills: ["!*", "design-taste"],
      extensions: ["!*", "builtin:codemode"],
    },
    roleHookAvailable: true,
  };

  const report = inspectLiveAgentCapabilities(input);
  assert.deepEqual(report.live.skills, {
    requested: ["design-taste"],
    status: "unavailable",
    missing: ["design-taste"],
  });
  assert.deepEqual(report.missing, [{ kind: "skill", name: "design-taste" }]);
  assert.throws(
    () => assertLiveAgentCapabilities(input),
    /Live agent capabilities unavailable before dispatch: skill=design-taste\./,
  );
});

test("accepts a direct top-level call without script tools", () => {
  const report = assertWorktreeCapability({ requested: true, layer: "top-level", callForm: "direct" });
  assert.equal(report.status, "supported");
  assert.deepEqual(report.problems, []);
});

test("rejects withWorktree from a subagent script before launch, naming the layer and the alternative", () => {
  const report = inspectWorktreeCapability({ requested: true, layer: "subagent", callForm: "direct" });
  assert.equal(report.status, "unsupported");
  assert.deepEqual(report.problems.map((problem) => problem.kind), ["layer"]);
  assert.throws(
    () => assertWorktreeCapability({ requested: true, layer: "subagent", callForm: "direct" }),
    /withWorktree from a subagent script is rejected by the runtime with INVALID_METADATA.*herdr worktree create --base origin\/dev/,
  );
});

test("fails closed when the layer or the call form is not stated", () => {
  const report = inspectWorktreeCapability({ requested: true });
  assert.equal(report.status, "unsupported");
  assert.deepEqual(report.problems.map((problem) => problem.kind), ["layer", "call-form"]);
  assert.match(report.problems[0].message, /from a unknown script/);
  assert.match(report.problems[1].message, /called as unknown/);
});

test("rejects an aliased or indirect withWorktree call", () => {
  for (const callForm of ["alias", "indirect"]) {
    assert.throws(
      () => assertWorktreeCapability({ requested: true, layer: "top-level", callForm }),
      new RegExp(`withWorktree called as ${callForm} is rejected by the runtime with INVALID_METADATA`),
    );
  }
});

test("rejects withWorktree when the scoped step needs script tools", () => {
  const report = inspectWorktreeCapability({ requested: true, layer: "top-level", callForm: "direct", usesScriptTools: true });
  assert.equal(report.status, "unsupported");
  assert.deepEqual(report.problems.map((problem) => problem.kind), ["script-tools"]);
  assert.throws(
    () => assertWorktreeCapability({ requested: true, layer: "top-level", callForm: "direct", usesScriptTools: true }),
    /tools\.\* calls are unavailable inside withWorktree/,
  );
});

test("reports every worktree problem at once and stays silent when not requested", () => {
  const both = inspectWorktreeCapability({ requested: true, layer: "subagent", callForm: "alias", usesScriptTools: true });
  assert.deepEqual(both.problems.map((problem) => problem.kind), ["layer", "call-form", "script-tools"]);
  assert.deepEqual(inspectWorktreeCapability(), { status: "not-requested", layer: null, problems: [] });
});

const STALE_ENTRYPOINT = "/root/.pi/agent/install/releases/1.6.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js";
// The production resolver joins with path.join, so expected paths use the platform separator.
const platformPath = (posixPath) => posixPath.split("/").join(sep);
// Windows paths contain backslashes, which a RegExp reads as escapes.
const regexpEscape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

test("reports a missing captured Pi entrypoint with the missing release, current version, and remedy", () => {
  const report = inspectManagedPiRuntime({ currentVersion: "1.8.0", entrypoint: STALE_ENTRYPOINT, exists: () => false });
  assert.equal(report.status, "missing");
  // The resolver reports the captured entrypoint verbatim; only paths it builds itself use path.join.
  assert.equal(report.missingPath, STALE_ENTRYPOINT);
  assert.equal(report.missingRelease, "1.6.0");
  assert.throws(
    () => assertManagedPiRuntime({ currentVersion: "1.8.0", entrypoint: STALE_ENTRYPOINT, exists: () => false }),
    (error) => {
      assert.match(error.message, /Stale Pi runtime before launch/);
      assert.match(error.message, new RegExp(regexpEscape(STALE_ENTRYPOINT)));
      assert.match(error.message, /release 1\.6\.0/);
      assert.match(error.message, /Current Pi version \(install\/current-version\): 1\.8\.0/);
      assert.match(error.message, /Remedy: restart the parent Pi pane\/session/);
      assert.doesNotMatch(error.message, /Cannot find module/);
      return true;
    },
  );
});

test("missing-release fixture exits nonzero with the actionable message", () => {
  const href = new URL("./capability-preflight.mjs", import.meta.url).href;
  const script = `import { assertManagedPiRuntime } from "${href}"; assertManagedPiRuntime({ currentVersion: "1.8.0", entrypoint: "${STALE_ENTRYPOINT}", exists: () => false });`;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}${result.stderr}`, new RegExp(regexpEscape(STALE_ENTRYPOINT)));
  assert.match(`${result.stdout}${result.stderr}`, /restart the parent Pi pane/);
});

test("passes a retained previous release and the current release; only missing fails", () => {
  const retained = "/root/.pi/agent/install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js";
  for (const entrypoint of [retained, "/root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js"]) {
    const report = assertManagedPiRuntime({ currentVersion: "1.8.0", entrypoint, exists: () => true });
    assert.equal(report.status, "available");
    assert.deepEqual(report.problems, []);
  }
});

test("fails when the launcher-resolved current release directory is missing", () => {
  const report = inspectManagedPiRuntime({ currentVersion: "1.6.0", installRoot: "/root/.pi/agent/install", exists: () => false });
  assert.equal(report.status, "missing");
  // path.join uses the platform separator (backslashes on win32).
  assert.equal(report.missingPath, join("/root/.pi/agent/install", "releases", "1.6.0"));
  assert.equal(report.missingRelease, "1.6.0");
  assert.match(report.problems[0].message, /restart the parent Pi pane\/session/);
});

test("is not-applicable without managed install inputs and never fails a non-managed install", () => {
  const report = assertManagedPiRuntime({ exists: () => false });
  assert.equal(report.status, "not-applicable");
  assert.deepEqual(report.problems, []);
  assert.equal(managedReleaseVersionFromPath("/elsewhere/pi/dist/bundle/cli.js"), null);
  assert.equal(managedReleaseVersionFromPath(null), null);
  assert.equal(managedReleaseVersionFromPath("C:\\agent\\install\\releases\\1.6.0\\node_modules\\pi\\cli.js"), "1.6.0");
});

test("resolves the managed install root and current version the way the launcher does", () => {
  assert.equal(managedInstallRoot({ env: { PI_MANAGED_INSTALL_ROOT: "/managed" }, homeDir: "/home/op" }), "/managed");
  assert.equal(managedInstallRoot({ env: { PI_CODING_AGENT_DIR: "/agent" }, homeDir: "/home/op" }), join("/agent", "install"));
  assert.equal(managedInstallRoot({ env: {}, homeDir: "/home/op" }), join("/home/op", ".pi", "agent", "install"));
  const root = mkdtempSync(join(tmpdir(), "orch-managed-pi-"));
  try {
    writeFileSync(join(root, "current-version"), "1.8.0\n");
    assert.equal(readManagedCurrentVersion(root), "1.8.0");
    assert.equal(readManagedCurrentVersion(join(root, "absent")), null);
    const resolved = resolveManagedPiRuntime({
      env: { PI_MANAGED_INSTALL_ROOT: root },
      argv: ["node", STALE_ENTRYPOINT],
      resolveModule: () => { throw new Error("must not resolve a package when argv names the parent entrypoint"); },
    });
    assert.equal(resolved.currentVersion, "1.8.0");
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "outside-install-root"), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("derives the Pi entrypoint from the resolved package bin.pi, not a hardcoded release path", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-pi-pkg-"));
  try {
    const pkgRoot = join(root, "releases", "9.9.9", "node_modules", "@earendil-works", "pi-coding-agent");
    mkdirSync(join(pkgRoot, "dist", "bundle"), { recursive: true });
    writeFileSync(join(pkgRoot, "dist", "bundle", "cli.js"), "// cli");
    writeFileSync(join(pkgRoot, "package.json"), JSON.stringify({ name: "@earendil-works/pi-coding-agent", bin: { pi: "dist/bundle/cli.js" } }));
    const resolved = pathToFileURL(join(pkgRoot, "dist", "index.js")).href;
    assert.equal(piEntrypointFromResolvedUrl(resolved), join(pkgRoot, "dist", "bundle", "cli.js"));
    assert.equal(piEntrypointFromResolvedUrl("not-a-url"), null);
    assert.equal(piEntrypointFromResolvedUrl(null), null);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("rejects a worktree passed as an agent option instead of a scope", () => {
  assert.equal(inspectWorktreeOption({}), null);
  assert.equal(inspectWorktreeOption({ label: "#1 [I#42]" }), null);
  const problem = inspectWorktreeOption({ worktree: "issue-42" });
  assert.equal(problem.kind, "worktree-option");
  assert.match(problem.message, /ignored by the runtime and shares the caller checkout/);
  assert.match(problem.message, /withWorktree\(name, callback\)/);
  assert.throws(() => assertWorktreeOption({ worktree: "issue-42" }), /Worktree dispatch unsupported before launch/);
});

// #350 regressions: Pi 1.9.1 (bin-only CLI, exports "." without main),
// pnpm symlink layout, and the stale-session BLOCKED receipt.
test("#350 finds a bin-only Pi package via node_modules walk-up without exports resolution", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-binonly-"));
  try {
    const pkgRoot = join(root, "node_modules", "@earendil-works", "pi-coding-agent");
    mkdirSync(join(pkgRoot, "dist", "bundle"), { recursive: true });
    writeFileSync(join(pkgRoot, "dist", "bundle", "cli.js"), "// cli");
    writeFileSync(join(pkgRoot, "package.json"), JSON.stringify({
      name: "@earendil-works/pi-coding-agent", version: "1.9.1",
      bin: { pi: "dist/bundle/cli.js" },
      exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
    }));
    const nested = join(root, "a", "b");
    mkdirSync(nested, { recursive: true });
    assert.equal(piEntrypointFromNodeModules(nested), join(pkgRoot, "dist", "bundle", "cli.js"));
    assert.equal(piEntrypointFromNodeModules(join(tmpdir(), "orch350-no-pkg-here")), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 piEntrypointFromNodeModules fails closed when a wrong-version candidate is present", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-entrywrong-"));
  try {
    const validRoot = join(root, "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(validRoot, { version: "1.9.1" });
    writePiPackage(join(root, "a", "node_modules", "@earendil-works", "pi-coding-agent"), { version: "1.8.0" });
    const nested = join(root, "a", "b");
    mkdirSync(nested, { recursive: true });
    assert.equal(piEntrypointFromNodeModules(nested, { expectedVersion: "1.9.1" }), null);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 resolveManagedPiRuntime falls back to node_modules when import.meta.resolve fails (exports without main)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-resolve-"));
  try {
    const pkgRoot = join(root, "node_modules", "@earendil-works", "pi-coding-agent");
    mkdirSync(join(pkgRoot, "dist", "bundle"), { recursive: true });
    writeFileSync(join(pkgRoot, "dist", "bundle", "cli.js"), "// cli");
    writeFileSync(join(pkgRoot, "package.json"), JSON.stringify({ name: "@earendil-works/pi-coding-agent", bin: { pi: "dist/bundle/cli.js" }, exports: { ".": { import: "./dist/index.js" } } }));
    const resolved = resolveManagedPiRuntime({
      env: { PI_MANAGED_INSTALL_ROOT: join(root, "install") },
      argv: ["node"],
      startDir: root,
      resolveModule: () => { throw new Error("No exports main defined"); },
    });
    assert.equal(resolved.entrypoint, join(pkgRoot, "dist", "bundle", "cli.js"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

// #351 PR-Agent findings: release root IS the package root in the reported
// layout; pnpm store without a flat bridge; fail-closed validation.
function writePiPackage(pkgRoot, { version, bin = "dist/bundle/cli.js", cliFile = true } = {}) {
  mkdirSync(join(pkgRoot, "dist", "bundle"), { recursive: true });
  if (cliFile) writeFileSync(join(pkgRoot, "dist", "bundle", "cli.js"), "// cli");
  writeFileSync(join(pkgRoot, "package.json"), JSON.stringify({
    name: "@earendil-works/pi-coding-agent", version,
    bin: { pi: bin },
    exports: { ".": { types: "./dist/index.d.ts", import: "./dist/index.js" } },
  }));
}
function writeManagedInstall(root, version) {
  const installRoot = join(root, "install");
  mkdirSync(join(installRoot, "releases", version), { recursive: true });
  writeFileSync(join(installRoot, "current-version"), `${version}\n`);
  return installRoot;
}
const noResolve = () => { throw new Error("No exports main defined"); };

test("#350 release root itself is the package root (package.json + bin.pi)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-relroot-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const releaseRoot = join(installRoot, "releases", "1.9.1");
    writePiPackage(releaseRoot, { version: "1.9.1" });
    const emptyCwd = join(root, "elsewhere");
    mkdirSync(emptyCwd);
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: emptyCwd, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, join(releaseRoot, "dist", "bundle", "cli.js"));
    assert.deepEqual(resolved.problems, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 managed release lockfile root resolves node_modules package at current version", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-lockroot-"));
  try {
    const installRoot = writeManagedInstall(root, "1.10.0");
    const releaseRoot = join(installRoot, "releases", "1.10.0");
    writeFileSync(join(releaseRoot, "package.json"), JSON.stringify({ name: "@earendil-works/pi-coding-agent-install", version: "1.10.0", dependencies: { "@earendil-works/pi-coding-agent": "1.10.0" } }));
    const pkgRoot = join(releaseRoot, "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(pkgRoot, { version: "1.10.0" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, join(pkgRoot, "dist", "bundle", "cli.js"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 resolves a real pnpm symlink into the .pnpm store (no flat bridge needed)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-pnpm-"));
  try {
    const storePkg = join(root, "node_modules", ".pnpm", "@earendil-works+pi-coding-agent@1.9.1_ws@8.23.2", "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(storePkg, { version: "1.9.1" });
    mkdirSync(join(root, "node_modules", "@earendil-works"), { recursive: true });
    symlinkSync(storePkg, join(root, "node_modules", "@earendil-works", "pi-coding-agent"), "dir");
    const nested = join(root, "src", "deep");
    mkdirSync(nested, { recursive: true });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: join(root, "absent-install") }, argv: ["node"], startDir: nested, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, join(storePkg, "dist", "bundle", "cli.js"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 finds the package in the .pnpm store when the flat bridge is absent", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-pnpmstore-"));
  try {
    const storePkg = join(root, "node_modules", ".pnpm", "@earendil-works+pi-coding-agent@1.10.0", "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(storePkg, { version: "1.10.0" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: join(root, "absent-install") }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, join(storePkg, "dist", "bundle", "cli.js"));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 missing bin.pi entrypoint file fails closed with evidence, never a directory", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-noentry-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    writePiPackage(join(installRoot, "releases", "1.9.1"), { version: "1.9.1", cliFile: false });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "missing-entrypoint"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /BLOCKED.*restart the parent Pi pane\/session/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 bin.pi pointing at a directory fails closed (entrypoint must be a file)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-direntry-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const releaseRoot = join(installRoot, "releases", "1.9.1");
    writePiPackage(releaseRoot, { version: "1.9.1", cliFile: false });
    mkdirSync(join(releaseRoot, "dist", "bundle", "cli.js"), { recursive: true });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "missing-entrypoint"), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 string-valued bin without a bin.pi declaration fails closed (not a pi CLI)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-stringbin-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const releaseRoot = join(installRoot, "releases", "1.9.1");
    writePiPackage(releaseRoot, { version: "1.9.1" });
    writeFileSync(join(releaseRoot, "package.json"), JSON.stringify({ name: "@earendil-works/pi-coding-agent", version: "1.9.1", bin: "dist/bundle/cli.js" }));
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "missing-entrypoint"), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 wrong-version managed package is never substituted for the current release", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-wrongver-"));
  try {
    const installRoot = writeManagedInstall(root, "1.10.0");
    writePiPackage(join(installRoot, "releases", "1.10.0"), { version: "1.9.1" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "wrong-version" && /1\.9\.1/.test(problem.message) && /1\.10\.0/.test(problem.message)), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /wrong version/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 two distinct validated packages at the current version are ambiguous and fail closed", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-ambig-"));
  try {
    const installRoot = writeManagedInstall(root, "1.10.0");
    writePiPackage(join(installRoot, "releases", "1.10.0"), { version: "1.10.0" });
    writePiPackage(join(root, "node_modules", "@earendil-works", "pi-coding-agent"), { version: "1.10.0" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "ambiguous"), true);
    assert.equal(resolved.candidates.length, 2);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 stale loaded runtime (argv release pruned) surfaces BLOCKED with restart instruction", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-stale-"));
  try {
    const installRoot = writeManagedInstall(root, "1.8.0");
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node", STALE_ENTRYPOINT], startDir: root });
    assert.throws(() => assertManagedPiRuntime(resolved), /Stale Pi runtime before launch:.*release 1\.6\.0.*Current Pi version.*1\.8\.0.*restart the parent Pi pane\/session/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 loaded argv runtime is validated against the managed current version", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-argvver-"));
  try {
    const installRoot = writeManagedInstall(root, "1.10.0");
    const pkgRoot = join(installRoot, "releases", "1.9.1", "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(pkgRoot, { version: "1.9.1" });
    const loaded = join(pkgRoot, "dist", "bundle", "cli.js");
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node", loaded], startDir: root });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "wrong-version"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /wrong version/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 loaded argv runtime from a differently named release fails closed even when its manifest version is current", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-release-mismatch-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const pkgRoot = join(installRoot, "releases", "1.8.0", "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(pkgRoot, { version: "1.9.1" });
    const loaded = join(pkgRoot, "dist", "bundle", "cli.js");
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node", loaded], startDir: root });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "release-mismatch" && /release 1\.8\.0.*Current Pi version: 1\.9\.1/.test(problem.message)), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /BLOCKED.*restart the parent Pi pane\/session/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 loaded argv runtime outside the install root without a manifest fails closed", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-argvoutside-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const loaded = join(root, "elsewhere", "releases", "1.9.1", "cli.js");
    mkdirSync(join(root, "elsewhere", "releases", "1.9.1"), { recursive: true });
    writeFileSync(loaded, "// cli");
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node", loaded], startDir: root });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "outside-install-root"), true);
    assert.equal(resolved.problems.some((problem) => problem.kind === "missing-manifest"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /BLOCKED.*restart the parent Pi pane\/session/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 import.meta.resolve fallback is reachable when managed sources are absent", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-resolvefallback-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const pkgRoot = join(root, "resolved-pkg");
    writePiPackage(pkgRoot, { version: "1.9.1" });
    const emptyCwd = join(root, "elsewhere");
    mkdirSync(emptyCwd);
    const resolved = resolveManagedPiRuntime({
      env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: emptyCwd,
      resolveModule: () => pathToFileURL(join(pkgRoot, "dist", "index.js")).href,
    });
    assert.equal(resolved.entrypoint, join(pkgRoot, "dist", "bundle", "cli.js"));
    assert.deepEqual(resolved.problems, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 a wrong-version candidate blocks even when another candidate is valid", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-validpluswrong-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const releaseRoot = join(installRoot, "releases", "1.9.1");
    writePiPackage(releaseRoot, { version: "1.9.1" });
    writePiPackage(join(root, "node_modules", "@earendil-works", "pi-coding-agent"), { version: "1.8.0" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.length > 0, true);
    assert.equal(resolved.problems.some((problem) => problem.kind === "wrong-version"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /wrong version/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 regression: one valid candidate does not override a blocking wrong-version candidate", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-validpluswrong-regression-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    writePiPackage(join(installRoot, "releases", "1.9.1"), { version: "1.8.0" });
    writePiPackage(join(root, "node_modules", "@earendil-works", "pi-coding-agent"), { version: "1.9.1" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.length > 0, true);
    assert.equal(resolved.problems.some((problem) => problem.kind === "wrong-version"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /wrong version/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 wrong-version pnpm store candidate is blocking evidence, not silently skipped", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-storewrong-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    writePiPackage(join(root, "node_modules", "@earendil-works", "pi-coding-agent"), { version: "1.9.1" });
    const storePkg = join(root, "node_modules", ".pnpm", "@earendil-works+pi-coding-agent@1.8.0", "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(storePkg, { version: "1.8.0" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "wrong-version" && problem.path === storePkg), true);
    assert.equal(resolved.rejected.some((entry) => entry.kind === "wrong-version" && entry.path === storePkg), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 relative startDir walks absolute ancestors", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-relstart-"));
  const previousCwd = process.cwd();
  try {
    const pkgRoot = join(root, "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(pkgRoot, { version: "1.9.1" });
    const child = join(root, "child");
    mkdirSync(child, { recursive: true });
    process.chdir(child);
    assert.equal(piEntrypointFromNodeModules(".", { expectedVersion: "1.9.1" }), join(pkgRoot, "dist", "bundle", "cli.js"));
  } finally { process.chdir(previousCwd); rmSync(root, { recursive: true, force: true }); }
});

test("#350 pi list keeps an absolute local-package source and its path", () => {
  const listed = parsePiList([
    "User packages:",
    "  /local/some-pkg",
    "    /local/some-pkg",
    "  /local/filtered-pkg (filtered)",
    "    /local/filtered-pkg",
    "  npm:other-pkg",
    "    /present/other-pkg",
    "  npm:filtered-path-pkg",
    "    /local/filtered-path-pkg (filtered)",
  ].join("\n"));
  assert.deepEqual(listed.map((entry) => entry.path), ["/local/some-pkg", "/local/filtered-pkg", "/present/other-pkg", "/local/filtered-path-pkg"]);
  assert.equal(listed[0].name, "/local/some-pkg");
  assert.equal(listed[1].name, "/local/filtered-pkg");
  assert.equal(listed[1].filtered, true);
  // (filtered) on the path line of an already-pending entry marks it filtered.
  assert.equal(listed[3].filtered, true);
  const localReport = inspectInstalledVsLive({ listed, liveNames: new Set(["/local/some-pkg", "other-pkg"]) });
  assert.deepEqual(localReport.missing, []);
  assert.deepEqual(localReport.missingFiltered, ["/local/filtered-pkg", "filtered-path-pkg"]);
});

test("#350 pi list local source after an incomplete npm entry is not its path", () => {
  const listed = parsePiList([
    "User packages:",
    "  npm:incomplete-pkg",
    "  /local/next-pkg",
    "    /local/next-pkg",
  ].join("\n"));
  assert.equal(listed[0].name, "incomplete-pkg");
  assert.equal(listed[0].path, null);
  assert.equal(listed[1].name, "/local/next-pkg");
  assert.equal(listed[1].path, "/local/next-pkg");
});

test("#350 loaded argv runtime without a managed current-version fails closed", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-argvnocur-"));
  try {
    const installRoot = join(root, "install");
    const pkgRoot = join(installRoot, "releases", "1.9.1");
    writePiPackage(pkgRoot, { version: "1.9.1" });
    const loaded = join(pkgRoot, "dist", "bundle", "cli.js");
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node", loaded], startDir: root });
    assert.equal(resolved.currentVersion, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "unverified-version"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /BLOCKED.*restart the parent Pi pane\/session/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 argv walk-up continues past an enclosing non-Pi manifest to the Pi root", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-argvenclosing-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const releaseRoot = join(installRoot, "releases", "1.9.1");
    writePiPackage(releaseRoot, { version: "1.9.1", bin: "inner/cli.js" });
    mkdirSync(join(releaseRoot, "inner"), { recursive: true });
    writeFileSync(join(releaseRoot, "inner", "package.json"), JSON.stringify({ name: "inner-pkg", version: "0.0.1" }));
    writeFileSync(join(releaseRoot, "inner", "cli.js"), "// cli");
    const loaded = join(releaseRoot, "inner", "cli.js");
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node", loaded], startDir: root });
    assert.equal(resolved.entrypoint, loaded);
    assert.deepEqual(resolved.problems, []);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 startDir resolution without a managed current-version is unverified and fails closed", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-unverified-"));
  try {
    const storePkg = join(root, "node_modules", ".pnpm", "@earendil-works+pi-coding-agent@1.10.0", "node_modules", "@earendil-works", "pi-coding-agent");
    writePiPackage(storePkg, { version: "1.10.0" });
    const resolved = resolveManagedPiRuntime({ env: { PI_MANAGED_INSTALL_ROOT: join(root, "absent-install") }, argv: ["node"], startDir: root, resolveModule: noResolve });
    assert.equal(resolved.entrypoint, join(storePkg, "dist", "bundle", "cli.js"));
    assert.equal(resolved.problems.some((problem) => problem.kind === "unverified-version"), true);
    assert.throws(() => assertManagedPiRuntime(resolved), /BLOCKED.*restart the parent Pi pane\/session/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 rejected resolved fallback retains wrong-version evidence", () => {
  const root = mkdtempSync(join(tmpdir(), "orch350-resolvewrong-"));
  try {
    const installRoot = writeManagedInstall(root, "1.9.1");
    const pkgRoot = join(root, "resolved-pkg");
    writePiPackage(pkgRoot, { version: "1.8.0" });
    const emptyCwd = join(root, "elsewhere");
    mkdirSync(emptyCwd);
    const resolved = resolveManagedPiRuntime({
      env: { PI_MANAGED_INSTALL_ROOT: installRoot }, argv: ["node"], startDir: emptyCwd,
      resolveModule: () => pathToFileURL(join(pkgRoot, "dist", "index.js")).href,
    });
    assert.equal(resolved.entrypoint, null);
    assert.equal(resolved.problems.some((problem) => problem.kind === "wrong-version"), true);
    assert.equal(resolved.rejected.some((entry) => entry.kind === "wrong-version" && entry.path === pkgRoot), true);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("#350 pi list parsing and installed-vs-live diff block stale sessions", () => {
  const listed = parsePiList([
    "User packages:",
    "  npm:@piewf/herdr",
    "    /root/.pi/agent/npm/node_modules/@piewf/herdr",
    "  npm:pi-extensible-workflows (filtered)",
    "    /root/.pi/agent/npm/node_modules/pi-extensible-workflows",
    "Project packages:",
    "  git:github.com/vekexasia/chrome-cdp-skill@feat/cdp-ws-url",
    "    /repo/.pi/git/vekexasia/chrome-cdp-skill",
  ].join("\n"));
  assert.deepEqual(listed.map((entry) => entry.name), ["@piewf/herdr", "pi-extensible-workflows", "github.com/vekexasia/chrome-cdp-skill@feat/cdp-ws-url"]);
  assert.equal(listed[1].filtered, true);
  const report = inspectInstalledVsLive({ listed, liveNames: new Set(["@piewf/herdr"]) });
  // Filtered = intentionally not loaded live: absent from the live report it
  // is missing-filtered, never plain missing; plain missing is only the
  // unfiltered entry absent from the live report.
  assert.deepEqual(report.missingFiltered, ["pi-extensible-workflows"]);
  assert.deepEqual(report.missing, ["github.com/vekexasia/chrome-cdp-skill@feat/cdp-ws-url"]);
  assert.throws(
    () => assertInstalledMatchesLive({ listed, liveNames: new Set(["@piewf/herdr"]) }),
    /missing-filtered: pi-extensible-workflows.*BLOCKED: session restart required.*restart the Pi session and redispatch/,
  );
  assert.equal(inspectInstalledVsLive({ listed, liveNames: new Set(listed.map((entry) => entry.name)) }).status, "available");
  // Filtered-only absence is not a stale session: the remedy is the filter.
  assert.throws(
    () => assertInstalledMatchesLive({ listed: listed.filter((entry) => entry.filtered), liveNames: new Set() }),
    /missing-filtered: pi-extensible-workflows\. filtered packages are intentionally excluded by package filters and will not load live on restart; remove the filter/,
  );
});

test("#350 stale role reports BLOCKED with the exact session-restart instruction", () => {
  assert.throws(
    () => assertLiveAgentCapabilities({
      context: context({ options: { role: "scout" } }),
      configuration: { skills: ["!*"], extensions: ["!*"] },
      roleHookAvailable: false,
    }),
    /Live agent capabilities unavailable before dispatch: role=scout\. BLOCKED: session restart required.*restart the Pi session and redispatch/,
  );
});
