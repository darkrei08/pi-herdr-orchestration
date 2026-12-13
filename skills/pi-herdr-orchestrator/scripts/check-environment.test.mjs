import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  codegraphCheck,
  compareVersions,
  findPlugin,
  heelerHostHelper,
  herdrAppPath,
  herdrPluginStatus,
  managedPiRuntimeCheck,
  packageLocalGentleAiBinary,
  parsePluginList,
  piListCheck,
  projectSkillCollisionCheck,
  schemaProtocol,
  tempHeadroomCheck,
} from "./check-environment.mjs";

test("managed Pi runtime check blocks a pruned current release and names the remedy", () => {
  const check = managedPiRuntimeCheck({ currentVersion: "1.6.0", installRoot: "/tmp/pi-install", exists: () => false });
  assert.equal(check.id, "pi-managed-runtime");
  assert.equal(check.status, "blocked");
  assert.equal(check.missing_path, join("/tmp", "pi-install", "releases", "1.6.0"));
  assert.equal(check.missing_release, "1.6.0");
  assert.equal(check.current_version, "1.6.0");
  assert.match(check.remedy, /restart the parent Pi pane\/session/);
});

test("managed Pi runtime check passes an existing release and is not-applicable without managed inputs", () => {
  const present = managedPiRuntimeCheck({ currentVersion: "1.8.0", installRoot: "/tmp/pi-install", exists: () => true });
  assert.equal(present.status, "installed");
  assert.equal(present.missing_path, null);
  assert.equal(managedPiRuntimeCheck({}).status, "not_applicable");
});

test("pi list check blocks listed paths missing on disk and passes present ones", () => {
  const fixture = ["User packages:", "  npm:some-pkg", "    /present/some-pkg", "  npm:gone-pkg", "    /absent/gone-pkg"].join("\n");
  const blocked = piListCheck({ runList: () => fixture, exists: (path) => path === "/present/some-pkg" });
  assert.equal(blocked.id, "pi-list");
  assert.equal(blocked.status, "blocked");
  assert.deepEqual(blocked.missing_paths, ["/absent/gone-pkg"]);
  assert.match(blocked.remedy, /restart the Pi session/);
  const installed = piListCheck({ runList: () => fixture, exists: () => true });
  assert.equal(installed.status, "installed");
  assert.equal(installed.listed, 2);
  assert.equal(piListCheck({ runList: () => null }).status, "blocked");
  // Pi absent mirrors pi-managed-runtime not_applicable; Pi present stays blocked.
  assert.equal(piListCheck({ runList: () => null, piAvailable: false }).status, "not_applicable");
  assert.equal(piListCheck({ runList: () => { throw new Error("boom"); }, piAvailable: false }).status, "not_applicable");
  assert.equal(piListCheck({ runList: () => null, piAvailable: true }).status, "blocked");
  const empty = piListCheck({ runList: () => "User packages:\n", exists: () => false });
  assert.equal(empty.status, "installed");
  assert.equal(empty.listed, 0);
  assert.equal(piListCheck({ runList: () => "totally different output\n", exists: () => true }).status, "blocked");
  assert.equal(piListCheck({ runList: () => { throw new Error("boom"); } }).status, "blocked");
  const incomplete = piListCheck({ runList: () => "User packages:\n  npm:example\n", exists: () => true });
  assert.equal(incomplete.status, "blocked");
  assert.deepEqual(incomplete.missing_paths, ["example"]);
});

test("project skill collision check rejects a physical project copy that shadows a universal skill", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-skill-collision-"));
  const globalRoot = join(root, "global");
  const projectRoot = join(root, "project");
  mkdirSync(join(globalRoot, "to-spec"), { recursive: true });
  mkdirSync(join(projectRoot, ".git"), { recursive: true });
  mkdirSync(join(projectRoot, ".agents", "skills", "to-spec"), { recursive: true });
  writeFileSync(join(globalRoot, "to-spec", "SKILL.md"), "name: to-spec\n");
  writeFileSync(join(projectRoot, ".agents", "skills", "to-spec", "SKILL.md"), "name: to-spec\n");
  try {
    const check = projectSkillCollisionCheck(projectRoot, globalRoot);
    assert.equal(check.status, "incompatible");
    assert.deepEqual(check.collisions.map((entry) => entry.name), ["to-spec"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("project skill collision check accepts a link to the universal skill", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-skill-link-"));
  const globalRoot = join(root, "global");
  const projectRoot = join(root, "project");
  mkdirSync(join(globalRoot, "to-spec"), { recursive: true });
  mkdirSync(join(projectRoot, ".git"), { recursive: true });
  mkdirSync(join(projectRoot, ".agents", "skills"), { recursive: true });
  writeFileSync(join(globalRoot, "to-spec", "SKILL.md"), "name: to-spec\n");
  symlinkSync(join(globalRoot, "to-spec"), join(projectRoot, ".agents", "skills", "to-spec"), "dir");
  try {
    const check = projectSkillCollisionCheck(projectRoot, globalRoot);
    assert.equal(check.status, "installed");
    assert.deepEqual(check.collisions, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("temporary filesystem headroom blocks dispatch below ten percent free", () => {
  const check = tempHeadroomCheck("/tmp", () => ({ bavail: 9, blocks: 100, bsize: 1 }));
  assert.equal(check.id, "temp-headroom");
  assert.equal(check.status, "blocked");
  assert.equal(check.free_bytes, 9);
  assert.equal(check.total_bytes, 100);
});

test("temporary filesystem headroom passes at or above ten percent free", () => {
  const check = tempHeadroomCheck("/tmp", () => ({ bavail: 10, blocks: 100, bsize: 1 }));
  assert.equal(check.status, "installed");
  assert.equal(check.free_ratio, 0.1);
});

test("temporary filesystem headroom fails closed when statfs is unavailable", () => {
  const check = tempHeadroomCheck("/tmp", () => {
    throw new Error("statfs failed");
  });
  assert.equal(check.status, "blocked");
  assert.equal(check.error, "statfs failed");
});

test("package-local Gentle AI detection finds a versioned binary independently of package version", () => {
  const packagePath = join("/tmp", "node_modules", "gentle-pi", "package.json");
  const binaryPath = join("/tmp", "node_modules", "gentle-pi", ".gentle-ai", "v4.6.0", "gentle-ai");
  const found = packageLocalGentleAiBinary(
    packagePath,
    () => ["v4.6.0"],
    (path) => path === binaryPath,
  );
  assert.equal(found, binaryPath);
});

test("package-local Gentle AI detection reports a missing binary", () => {
  const found = packageLocalGentleAiBinary(
    "/tmp/node_modules/gentle-pi/package.json",
    () => ["v5.0.0"],
    () => false,
  );
  assert.equal(found, null);
});

test("Herdr plugin list parsing accepts the CLI JSON envelope and rejects other payloads", () => {
  const envelope = '{"id":"cli:plugin","result":{"plugins":[{"plugin_id":"heeler"}],"type":"plugin_list"}}';
  assert.equal(parsePluginList(envelope).length, 1);
  assert.equal(parsePluginList('{"result":{"plugins":[]}}').length, 0);
  assert.equal(parsePluginList("not json"), null);
  assert.equal(parsePluginList('{"result":{"plugins":{}}}'), null);
  assert.equal(parsePluginList('{"plugins":[]}'), null);
});

test("Herdr plugin selection matches the exact plugin identifier", () => {
  const plugins = [{ plugin_id: "agent-notify" }, { plugin_id: "heeler", version: "0.10.1" }];
  assert.equal(findPlugin(plugins, "heeler").version, "0.10.1");
  assert.equal(findPlugin(plugins, "heel"), null);
  assert.equal(findPlugin(null, "heeler"), null);
});

test("Herdr versions compare numerically and tolerate command prefixes", () => {
  assert.equal(compareVersions("0.9.5", "0.10.0"), -1);
  assert.equal(compareVersions("0.10.0", "0.9.5"), 1);
  assert.equal(compareVersions("herdr 0.9.5", "0.9.5"), 0);
  assert.equal(compareVersions("hc 0.1.21", "0.1.21"), 0);
  assert.equal(compareVersions("0.9.5-beta.1", "0.9.5"), -1);
  assert.equal(compareVersions("0.9.5", "0.9.5-beta.1"), 1);
  assert.equal(compareVersions("unknown", "0.9.5"), null);
  assert.equal(compareVersions(null, "0.9.5"), null);
});

test("Heeler plugin status preserves installed, incompatible, disabled, blocked and missing", () => {
  const plugin = { plugin_id: "heeler", version: "0.10.1", min_herdr_version: "0.7.5", enabled: true };
  assert.equal(herdrPluginStatus(plugin, "herdr 0.9.5"), "installed");
  assert.equal(herdrPluginStatus({ ...plugin, min_herdr_version: "0.10.0" }, "herdr 0.9.5"), "incompatible");
  assert.equal(herdrPluginStatus({ ...plugin, enabled: false }, "herdr 0.9.5"), "disabled");
  assert.equal(herdrPluginStatus(plugin, null), "blocked");
  assert.equal(herdrPluginStatus(plugin, "not-a-version"), "blocked");
  assert.equal(herdrPluginStatus(null, "herdr 0.9.5"), "missing");
  assert.equal(herdrPluginStatus({ plugin_id: "heeler", enabled: true }, "herdr 0.9.5"), "installed");
});

test("Herdr socket API protocol is read from the bundled schema metadata", () => {
  assert.equal(schemaProtocol('{"protocol":22,"schema_version":1}'), 22);
  assert.equal(schemaProtocol('{"protocol":"22"}'), null);
  assert.equal(schemaProtocol('{"schemas":{}}'), null);
  assert.equal(schemaProtocol("not json"), null);
});

test("Heeler host-helper version is read from the known local path", () => {
  const root = join("/home", "operator", ".local", "share", "heeler", "host-helper");
  const metadataPath = join(root, "app", "version.json");
  const files = new Map([[metadataPath, { version: "0.5.12" }]]);
  const check = heelerHostHelper(root, (path) => files.has(path), (path) => files.get(path) ?? null);
  assert.equal(check.id, "heeler-host-helper");
  assert.equal(check.status, "installed");
  assert.equal(check.version, "0.5.12");
  assert.equal(check.path, metadataPath);
});

test("Heeler host-helper reports a missing path and unreadable metadata", () => {
  assert.equal(heelerHostHelper("/absent", () => false, () => null).status, "missing");
  assert.equal(heelerHostHelper("/root", () => true, () => null).status, "blocked");
  assert.equal(heelerHostHelper("/root", () => true, () => ({})).status, "blocked");
  assert.equal(heelerHostHelper("/root", () => true, () => ({ version: 5 })).status, "blocked");
});

test("Herdr desktop app presence uses documented per-platform install paths", () => {
  const linuxPath = join("/home", "operator", ".local", "bin", "herdr-app");
  assert.equal(herdrAppPath({ platform: "linux", home: "/home/operator", env: {} }, (path) => path === linuxPath), linuxPath);
  assert.equal(herdrAppPath({ platform: "linux", home: "/home/operator", env: {} }, () => false), null);

  const macPath = join("/Applications", "Herdr.app", "Contents", "MacOS", "Herdr");
  assert.equal(herdrAppPath({ platform: "darwin", home: "/Users/operator", env: {} }, (path) => path === macPath), macPath);

  const localAppData = join("/users", "operator", "AppData", "Local");
  const windowsPath = join(localAppData, "Programs", "herdr-app", "herdr-app.exe");
  const probe = { platform: "win32", home: "/users/operator", env: { LOCALAPPDATA: localAppData } };
  assert.equal(herdrAppPath(probe, (path) => path === windowsPath), windowsPath);
  assert.equal(herdrAppPath({ platform: "win32", home: "/users/operator", env: {} }, (path) => path.includes("AppData")), join(
    "/users", "operator", "AppData", "Local", "Programs", "herdr-app", "herdr-app.exe",
  ));
});

test("CodeGraph capability is installed when the CLI version is available", () => {
  const check = codegraphCheck("/repo", "1.2.3", () => false);
  assert.equal(check.id, "codegraph");
  assert.equal(check.status, "installed");
  assert.equal(check.version, "1.2.3");
  assert.equal(check.index_path, null);
});

test("CodeGraph capability is installed when a worktree-local index exists", () => {
  const indexPath = join("/repo", ".codegraph");
  const check = codegraphCheck("/repo", null, (path) => path === indexPath);
  assert.equal(check.status, "installed");
  assert.equal(check.version, null);
  assert.equal(check.index_path, indexPath);
});

test("CodeGraph capability is missing without CLI or index", () => {
  const check = codegraphCheck("/repo", null, () => false);
  assert.equal(check.status, "missing");
  assert.equal(check.index_path, null);
});
