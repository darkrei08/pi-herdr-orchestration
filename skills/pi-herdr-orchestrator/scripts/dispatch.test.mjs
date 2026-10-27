import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = join(import.meta.dirname, "../../..");
const read = (path) => readFileSync(join(root, path), "utf8");

test("trusted project settings enable fully inspectable Herdr workflow agents", () => {
  const settings = JSON.parse(read(".pi/pi-extensible-workflows/settings.json"));
  assert.equal(settings.extensionSettings?.herdr?.enableFullyInspectableMode, true);
});

test("dispatch contract names deterministic workflow fan-out and explicit loadout", () => {
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");

  assert.match(skill, /parallel\(/);
  assert.match(skill, /#1/);
  assert.match(routing, /skills:\s*\[/);
  assert.match(routing, /extensions:\s*\[/);
  assert.match(routing, /label/);
  assert.match(execution, /numbered/);
  assert.match(execution, /label/);
  assert.match(execution, /worktree/);
});

test("repository initialization owns the project workflow settings contract", () => {
  const init = read("skills/pi-herdr-orchestrator/scripts/init-repository.mjs");
  assert.match(init, /pi-extensible-workflows/);
  assert.match(init, /enableFullyInspectableMode/);
  assert.ok(existsSync(join(root, ".pi/pi-extensible-workflows/settings.json")));
});

test("capability report separates the workflow engine from Herdr transport", () => {
  const script = join(root, "skills/pi-herdr-orchestrator/scripts/check-environment.mjs");
  const result = spawnSync(process.execPath, [script, "--json"], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);

  const report = JSON.parse(result.stdout);
  const workflow = report.checks.find(({ id }) => id === "pi-extensible-workflows");
  const herdrPackage = report.checks.find(({ id }) => id === "piewf-herdr");
  const projectTransport = report.checks.find(({ id }) => id === "project-herdr-transport");

  assert.ok(["installed", "missing"].includes(workflow?.status));
  assert.ok(["installed", "missing"].includes(herdrPackage?.status));
  assert.ok(["installed", "missing", "incompatible"].includes(projectTransport?.status));
  assert.equal(projectTransport?.fully_inspectable, true);
});

test("capability report resolves the scoped Herdr package name", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-capability-"));
  try {
    const packageDir = join(dir, "node_modules", "@piewf", "herdr");
    mkdirSync(packageDir, { recursive: true });
    writeFileSync(join(packageDir, "package.json"), JSON.stringify({ name: "@piewf/herdr", version: "9.9.9" }));
    mkdirSync(join(dir, ".pi", "pi-extensible-workflows"), { recursive: true });
    writeFileSync(join(dir, ".pi", "pi-extensible-workflows", "settings.json"), JSON.stringify({
      extensionSettings: { herdr: { enableFullyInspectableMode: true } },
    }));

    const script = join(root, "skills/pi-herdr-orchestrator/scripts/check-environment.mjs");
    const result = spawnSync(process.execPath, [script, "--json"], { cwd: dir, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);

    const report = JSON.parse(result.stdout);
    const herdrPackage = report.checks.find(({ id }) => id === "piewf-herdr");
    assert.equal(herdrPackage?.status, "installed");
    assert.equal(herdrPackage?.version, "9.9.9");
    assert.match(herdrPackage?.path ?? "", /node_modules[\\/]@piewf[\\/]herdr[\\/]package\.json$/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
