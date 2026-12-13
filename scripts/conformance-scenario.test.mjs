import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { STAGES, isMergeEligible } from "./conformance-scenario.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts/conformance-scenario.mjs");

const EXPECTED_NAMES = [
  "discovery",
  "bootstrap-check",
  "research",
  "skill-selection",
  "model-selection",
  "wayfinder-ticket",
  "workflow-delegation",
  "worktree-isolation",
  "implementation",
  "tests",
  "independent-review",
  "gga",
  "pr-agent",
  "ci",
  "merge-eligibility",
  "release-simulation",
  "memory-sync",
];

const EXPECTED_REAL = new Set([
  "discovery",
  "bootstrap-check",
  "worktree-isolation",
  "implementation",
  "tests",
  "ci",
  "merge-eligibility",
  "release-simulation",
]);

function runScenarioCli(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd: ROOT, encoding: "utf8" });
}

function parseReport(result) {
  return JSON.parse(result.stdout);
}

test("stage definitions have the exact names, order and kinds", () => {
  assert.deepEqual(STAGES.map((stage) => stage.name), EXPECTED_NAMES);
  for (const stage of STAGES) {
    assert.equal(stage.kind, EXPECTED_REAL.has(stage.name) ? "real" : "simulated", stage.name);
  }
});

test("happy path exits 0 with every stage PASS and honest kinds", () => {
  const result = runScenarioCli(["--json"]);
  assert.equal(result.status, 0, result.stderr);
  const report = parseReport(result);
  assert.deepEqual(report.map((entry) => entry.name), EXPECTED_NAMES);
  for (const entry of report) {
    assert.equal(entry.status, "PASS", `${entry.name}: ${entry.detail}`);
    assert.equal(entry.kind, EXPECTED_REAL.has(entry.name) ? "real" : "simulated", entry.name);
  }
});

test("broken contract exits nonzero naming the bootstrap stage first", () => {
  const result = runScenarioCli(["--json", "--broken-contract"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /FAILED stage bootstrap-check/);
  const report = parseReport(result);
  const firstFailed = report.find((entry) => entry.status === "FAIL");
  assert.equal(firstFailed.name, "bootstrap-check");
  assert.equal(report.find((entry) => entry.name === "discovery").status, "PASS");
});

test("fixture cleanup removes the temp base unless kept", () => {
  const root = mkdtempSync(join(tmpdir(), "conformance-test-root-"));
  try {
    const cleaned = runScenarioCli(["--json", "--root", root]);
    assert.equal(cleaned.status, 0, cleaned.stderr);
    const leftovers = readdirSync(root).filter((name) => name.startsWith("conformance-fixture-"));
    assert.deepEqual(leftovers, []);

    const kept = runScenarioCli(["--json", "--root", root, "--keep-fixture"]);
    assert.equal(kept.status, 0, kept.stderr);
    const fixtureLine = kept.stderr.split("\n").find((line) => line.startsWith("fixture: "));
    assert.ok(fixtureLine, `kept fixture path missing from stderr: ${kept.stderr}`);
    const keptFixture = fixtureLine.slice("fixture: ".length).trim();
    assert.ok(existsSync(keptFixture), `kept fixture missing: ${keptFixture}`);
    rmSync(dirname(keptFixture), { recursive: true, force: true });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("merge eligibility requires all prior PASS and a matching receipt SHA", () => {
  const passing = [
    { name: "tests", kind: "real", status: "PASS", detail: "" },
    { name: "ci", kind: "real", status: "PASS", detail: "" },
  ];
  assert.equal(isMergeEligible(passing, "abc123", "abc123"), true);
  const withFailure = [...passing, { name: "tests", kind: "real", status: "FAIL", detail: "boom" }];
  assert.equal(isMergeEligible(withFailure, "abc123", "abc123"), false);
  assert.equal(isMergeEligible(passing, "other", "abc123"), false);
  assert.equal(isMergeEligible([], "abc123", "abc123"), false);
  assert.equal(isMergeEligible(passing, null, "abc123"), false);
});
