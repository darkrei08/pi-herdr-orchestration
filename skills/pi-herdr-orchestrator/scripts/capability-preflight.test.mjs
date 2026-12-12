import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { assertLiveAgentCapabilities, assertManagedPiRuntime, assertWorktreeCapability, assertWorktreeOption, inspectLiveAgentCapabilities, inspectManagedPiRuntime, inspectWorktreeCapability, inspectWorktreeOption, managedInstallRoot, managedReleaseVersionFromPath, piEntrypointFromNodeModules, piEntrypointFromResolvedUrl, readManagedCurrentVersion, resolveManagedPiRuntime } from "./capability-preflight.mjs";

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
    assert.equal(resolved.entrypoint, STALE_ENTRYPOINT);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("derives the Pi entrypoint from the resolved package bin.pi, not a hardcoded release path", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-pi-pkg-"));
  try {
    const pkgRoot = join(root, "releases", "9.9.9", "node_modules", "@earendil-works", "pi-coding-agent");
    mkdirSync(join(pkgRoot, "dist"), { recursive: true });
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
