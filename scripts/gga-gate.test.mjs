import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { readReceipt, receiptMatches, runGate, stableFindingId } from "./gga-gate.mjs";

function git(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), "orch-gga-gate-"));
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.email", "test@example.invalid"]);
  git(root, ["config", "user.name", "Test"]);
  mkdirSync(join(root, "skills", "pi-herdr-orchestrator"), { recursive: true });
  writeFileSync(join(root, "AGENTS.md"), "# Review rules\n");
  writeFileSync(join(root, "skills", "pi-herdr-orchestrator", "reviewer-profile.gga"), 'RULES_FILE="AGENTS.md"\nMAX_FILES_PER_GROUP="40"\nTOKEN_BUDGET="4000"\n');
  writeFileSync(join(root, "src.mjs"), "export const a = 1;\n");
  writeFileSync(join(root, "other.mjs"), "export const b = 2;\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "base"]);
  const base = git(root, ["rev-parse", "HEAD"]);
  writeFileSync(join(root, "src.mjs"), "export const a = 2;\nexport const c = 3;\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "candidate"]);
  const candidate = git(root, ["rev-parse", "HEAD"]);
  return { root, base, candidate };
}

function writeFakeVerifier(dir, rounds) {
  const script = join(dir, "fake-gga.mjs");
  const scenario = join(dir, "scenario.json");
  const calls = join(dir, "calls.log");
  writeFileSync(scenario, JSON.stringify(rounds));
  writeFileSync(script, [
    "#!/usr/bin/env node",
    'import { appendFileSync, readFileSync } from "node:fs";',
    'if (process.env.FAKE_GGA_CALLS) appendFileSync(process.env.FAKE_GGA_CALLS, process.env.GGA_GATE_ROUND + ":" + (process.env.GGA_GATE_FOCUS_IDS || "") + "\\n");',
    'const rounds = JSON.parse(readFileSync(process.env.FAKE_GGA_SCENARIO, "utf8"));',
    'const round = Number(process.env.GGA_GATE_ROUND || "1");',
    "process.stdout.write(JSON.stringify({ findings: rounds[round - 1] ?? [] }));",
    "",
  ].join("\n"));
  chmodSync(script, 0o755);
  return { script, scenario, calls };
}

function gateEnv(fake) {
  return {
    ...process.env,
    ORCH_GGA_VERIFY_COMMAND: fake.script,
    FAKE_GGA_SCENARIO: fake.scenario,
    FAKE_GGA_CALLS: fake.calls,
  };
}

const passChecks = [{ name: "lint", run: () => ({ status: 0 }) }, { name: "test", run: () => ({ status: 0 }) }];
const introduced = { path: "src.mjs", rule: "no-unused", start_line: 2 };
const unrelated = { path: "other.mjs", rule: "legacy-style", start_line: 1 };

test("converges on round 2 with dedup and ignores existing-unrelated", () => {
  const { root, candidate } = makeRepo();
  const fake = writeFakeVerifier(root, [[introduced, unrelated], [unrelated]]);
  try {
    const result = runGate({ root, candidate, env: gateEnv(fake), deterministicChecks: passChecks, receiptPath: join(root, "receipt.json") });
    assert.equal(result.verdict, "PASS");
    assert.equal(result.exitCode, 0);
    assert.equal(result.round, 2);
    const firstClass = (id) => result.classifications.find((entry) => entry.id === id)?.classification;
    assert.equal(firstClass(stableFindingId(introduced)), "introduced");
    assert.equal(firstClass(stableFindingId(unrelated)), "existing-unrelated");
    assert.ok(result.classifications.some((entry) => entry.id === stableFindingId(introduced) && entry.classification === "resolved"));
    const receipt = readReceipt(join(root, "receipt.json"));
    assert.equal(receipt.candidateSha, candidate);
    assert.match(receipt.scopeDigest, /^[0-9a-f]{64}$/);
    assert.ok(receipt.findingIds.includes(stableFindingId(introduced)));
    assert.equal(receiptMatches(receipt, receipt), true);
    const calls = readFileSync(fake.calls, "utf8").trim().split("\n");
    assert.equal(calls.length, 2);
    assert.ok(calls[1].includes(stableFindingId(introduced)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("same finding rediscovered counts once and stalls before the cap", () => {
  const { root, candidate } = makeRepo();
  const shifted = { ...introduced, start_line: 4 };
  const fake = writeFakeVerifier(root, [[introduced], [shifted], [shifted]]);
  try {
    const result = runGate({ root, candidate, env: gateEnv(fake), deterministicChecks: passChecks, receiptPath: join(root, "receipt.json") });
    assert.equal(result.verdict, "STALLED");
    assert.equal(result.exitCode, 2);
    assert.equal(result.round, 2);
    assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
    assert.match(result.requiredDecision, /operator/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("cap exhaustion stalls with unresolved finding ids", () => {
  const { root, candidate } = makeRepo();
  const a = { path: "src.mjs", rule: "rule-a", start_line: 1 };
  const b = { path: "src.mjs", rule: "rule-b", start_line: 2 };
  const fake = writeFakeVerifier(root, [[a], [b]]);
  try {
    const result = runGate({ root, candidate, env: gateEnv(fake), deterministicChecks: passChecks, policy: { maxRounds: 2 }, receiptPath: join(root, "receipt.json") });
    assert.equal(result.verdict, "STALLED");
    assert.equal(result.exitCode, 2);
    assert.equal(result.round, 2);
    assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(b)]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("candidate change invalidates a PASS receipt and re-runs review", () => {
  const { root, candidate } = makeRepo();
  const fake = writeFakeVerifier(root, [[], []]);
  try {
    const receiptPath = join(root, "receipt.json");
    const opts = { root, env: gateEnv(fake), deterministicChecks: passChecks, receiptPath };
    const first = runGate({ ...opts, candidate });
    assert.equal(first.verdict, "PASS");
    assert.equal(first.reused, false);
    const reused = runGate({ ...opts, candidate });
    assert.equal(reused.verdict, "PASS");
    assert.equal(reused.reused, true);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    writeFileSync(join(root, "src.mjs"), "export const a = 3;\n");
    git(root, ["add", "."]);
    git(root, ["commit", "-m", "candidate-2"]);
    const candidate2 = git(root, ["rev-parse", "HEAD"]);
    const rerun = runGate({ ...opts, candidate: candidate2 });
    assert.equal(rerun.verdict, "PASS");
    assert.equal(rerun.reused, false);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 2);
    assert.equal(readReceipt(receiptPath).candidateSha, candidate2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("deterministic-check failure skips review entirely", () => {
  const { root, candidate } = makeRepo();
  const fake = writeFakeVerifier(root, [[]]);
  try {
    const failing = [{ name: "lint", run: () => ({ status: 1 }) }];
    const result = runGate({ root, candidate, env: gateEnv(fake), deterministicChecks: failing, receiptPath: join(root, "receipt.json") });
    assert.equal(result.verdict, "FAIL");
    assert.equal(result.exitCode, 1);
    assert.equal(existsSync(fake.calls), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("existing-blocking and architectural findings block", () => {
  const { root, candidate } = makeRepo();
  const blockingOld = { path: "other.mjs", rule: "unsafe", start_line: 1, severity: "blocking" };
  const arch = { path: "src.mjs", rule: "arch:layering", start_line: 1 };
  const fake = writeFakeVerifier(root, [[blockingOld, arch]]);
  try {
    const result = runGate({ root, candidate, env: gateEnv(fake), deterministicChecks: passChecks, policy: { maxRounds: 1 }, receiptPath: join(root, "receipt.json") });
    assert.equal(result.verdict, "STALLED");
    const classes = result.classifications.map((entry) => entry.classification);
    assert.ok(classes.includes("existing-blocking"));
    assert.ok(classes.includes("architectural"));
    assert.equal(result.unresolvedFindingIds.length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
