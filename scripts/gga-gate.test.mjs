import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readReceipt, readHistory, receiptMatches, runGate, stableFindingId } from "./gga-gate.mjs";

function git(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function makeRepo() {
  const root = mkdtempSync(join(tmpdir(), "orch-gga-gate-"));
  const aux = mkdtempSync(join(tmpdir(), "orch-gga-gate-aux-"));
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
  return { root, aux, base, candidate };
}

// Fake verifier honoring the mailbox contract: invoked as
// `fake-gga run --ci --no-cache`, exit code carries the provider verdict,
// and findings are written to the GGA_GATE_FINDINGS file (never stdout JSON).
function writeFakeVerifier(dir, scenario) {
  const script = join(dir, "fake-gga.mjs");
  const scenarioPath = join(dir, "scenario.json");
  const calls = join(dir, "calls.log");
  writeFileSync(scenarioPath, JSON.stringify(scenario));
  writeFileSync(script, [
    "#!/usr/bin/env node",
    'import { appendFileSync, readFileSync, writeFileSync } from "node:fs";',
    'if (process.env.FAKE_GGA_CALLS) appendFileSync(process.env.FAKE_GGA_CALLS, (process.argv[2] || "") + ":" + (process.env.GGA_GATE_CANDIDATE || "") + "\\n");',
    'const scenario = JSON.parse(readFileSync(process.env.FAKE_GGA_SCENARIO, "utf8"));',
    'if (scenario.delayMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, scenario.delayMs);',
    'if (process.env.GGA_GATE_FINDINGS) writeFileSync(process.env.GGA_GATE_FINDINGS, JSON.stringify({ findings: scenario.findings ?? [] }));',
    "process.exit(scenario.status ?? 0);",
    "",
  ].join("\n"));
  chmodSync(script, 0o755);
  return { script, scenarioPath, calls };
}

function gateOpts(repo, fake, extra = {}) {
  return {
    root: repo.root,
    candidate: repo.candidate,
    env: { ...process.env, ORCH_GGA_VERIFY_COMMAND: fake.script, FAKE_GGA_SCENARIO: fake.scenarioPath, FAKE_GGA_CALLS: fake.calls },
    deterministicChecks: passChecks,
    receiptPath: join(repo.aux, "receipt.json"),
    historyPath: join(repo.aux, "history.jsonl"),
    findingsPath: join(repo.aux, "findings.json"),
    ...extra,
  };
}

const passChecks = [{ name: "lint", run: () => ({ status: 0 }) }, { name: "test", run: () => ({ status: 0 }) }];
const introduced = { path: "src.mjs", rule: "no-unused", start_line: 2, end_line: 2, snippet: "export const c = 3;" };
const unrelated = { path: "other.mjs", rule: "legacy-style", start_line: 1, end_line: 1, snippet: "export const b = 2;" };

test("single run PASS with zero blocking; unrelated existing ignored; no re-roll", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [unrelated] });
  try {
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "PASS");
    assert.equal(result.exitCode, 0);
    assert.equal(result.reused, false);
    const entry = result.classifications.find((e) => e.id === stableFindingId(unrelated));
    assert.equal(entry.classification, "existing-unrelated");
    assert.equal(entry.blocking, false);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    const receipt = readReceipt(join(repo.aux, "receipt.json"));
    assert.equal(receipt.candidateSha, repo.candidate);
    assert.equal(receipt.treeSha, git(repo.root, ["rev-parse", "HEAD^{tree}"]));
    assert.match(receipt.findingsDigest, /^[0-9a-f]{64}$/);
    assert.equal(receiptMatches(receipt, receipt), true);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("blocking introduced finding FAILs in one run regardless of severity label", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [{ ...introduced, severity: "info" }] });
  try {
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "FAIL");
    assert.equal(result.exitCode, 1);
    assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
    assert.equal(result.classifications[0].classification, "introduced");
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    const history = readHistory(join(repo.aux, "history.jsonl"));
    assert.deepEqual(history, [{ candidateSha: repo.candidate, findingIds: [stableFindingId(introduced)] }]);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("policy-listed rule id is explicitly non-blocking", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [introduced] });
  try {
    const result = runGate(gateOpts(repo, fake, { policy: { nonBlockingRules: ["no-unused"] } }));
    assert.equal(result.verdict, "PASS");
    assert.equal(result.classifications[0].classification, "introduced");
    assert.equal(result.classifications[0].blocking, false);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("same finding across 3 distinct candidate SHAs STALLED; same SHA re-invoke never increments", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [introduced] });
  try {
    const opts = gateOpts(repo, fake);
    const firstRun = runGate(opts);
    const reinvoke = runGate(opts);
    assert.equal(firstRun.verdict, "FAIL");
    assert.equal(reinvoke.verdict, "FAIL");
    assert.equal(readHistory(join(repo.aux, "history.jsonl")).length, 1);
    for (const [n, verdict] of [[3, "FAIL"], [4, "STALLED"]]) {
      writeFileSync(join(repo.root, "src.mjs"), `export const a = ${n};\nexport const c = 3;\n`);
      git(repo.root, ["add", "."]);
      git(repo.root, ["commit", "-m", `candidate-${n}`]);
      const result = runGate({ ...opts, candidate: git(repo.root, ["rev-parse", "HEAD"]) });
      assert.equal(result.verdict, verdict);
      if (verdict === "STALLED") assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
    }
    assert.equal(readHistory(join(repo.aux, "history.jsonl")).length, 3);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("dirty tree and HEAD mismatch are BLOCKED before any verifier run", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    writeFileSync(join(repo.root, "src.mjs"), "export const a = 99;\n");
    const dirty = runGate(gateOpts(repo, fake));
    assert.equal(dirty.verdict, "BLOCKED");
    assert.match(dirty.reason, /dirty candidate/);
    assert.equal(existsSync(fake.calls), false);
    git(repo.root, ["checkout", "--", "src.mjs"]);
    const mismatch = runGate(gateOpts(repo, fake, { candidate: repo.base }));
    assert.equal(mismatch.verdict, "BLOCKED");
    assert.match(mismatch.reason, /not checked out at HEAD/);
    assert.equal(existsSync(fake.calls), false);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("malformed finding without path is BLOCKED, never skipped", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [{ rule: "x", start_line: 1, end_line: 1, snippet: "y" }] });
  try {
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "BLOCKED");
    assert.equal(result.exitCode, 2);
    assert.equal(result.classifications[0].classification, "malformed");
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("unverifiable snippet is BLOCKED; verifier non-zero is BLOCKED but findings classified", () => {
  const repo = makeRepo();
  try {
    const badSnippet = writeFakeVerifier(repo.aux, { findings: [{ ...introduced, snippet: "export const nope = 0;" }] });
    assert.equal(runGate(gateOpts(repo, badSnippet)).verdict, "BLOCKED");
    const failing = writeFakeVerifier(repo.aux, { status: 1, findings: [introduced] });
    const result = runGate(gateOpts(repo, failing));
    assert.equal(result.verdict, "BLOCKED");
    assert.equal(result.classifications[0].classification, "introduced");
    assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("finding on a scope-deleted path is classified introduced", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [{ path: "other.mjs", rule: "gone", start_line: 1, end_line: 1, snippet: "export const b = 2;" }] });
  try {
    git(repo.root, ["rm", "-q", "other.mjs"]);
    git(repo.root, ["commit", "-m", "delete other"]);
    const result = runGate(gateOpts(repo, fake, { candidate: git(repo.root, ["rev-parse", "HEAD"]) }));
    assert.equal(result.verdict, "FAIL");
    assert.equal(result.classifications[0].classification, "introduced");
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("PASS receipt reused only on full match including findings digest", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    const opts = gateOpts(repo, fake);
    assert.equal(runGate(opts).reused, false);
    assert.equal(runGate(opts).reused, true);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    writeFileSync(join(repo.aux, "findings.json"), JSON.stringify({ findings: [], tampered: true }));
    const rerun = runGate(opts);
    assert.equal(rerun.verdict, "PASS");
    assert.equal(rerun.reused, false);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 2);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});

test("verifier and check timeouts are BLOCKED, never hang; check failure skips review", () => {
  const repo = makeRepo();
  try {
    const slow = writeFakeVerifier(repo.aux, { delayMs: 5000, findings: [] });
    const timedOut = runGate(gateOpts(repo, slow, { verifierTimeoutMs: 200 }));
    assert.equal(timedOut.verdict, "BLOCKED");
    assert.match(timedOut.reason, /timed out/);
    const slowCheck = runGate(gateOpts(repo, slow, { deterministicChecks: [{ name: "lint", command: process.execPath, args: ["-e", "setTimeout(()=>{},5000)"], timeoutMs: 200 }] }));
    assert.equal(slowCheck.verdict, "BLOCKED");
    assert.match(slowCheck.reason, /timed out/);
    mkdirSync(join(repo.aux, "f2"), { recursive: true });
    const fake = writeFakeVerifier(join(repo.aux, "f2"), { findings: [] });
    const failing = runGate(gateOpts(repo, fake, { deterministicChecks: [{ name: "lint", run: () => ({ status: 1 }) }] }));
    assert.equal(failing.verdict, "FAIL");
    assert.equal(failing.failedCheck, "lint");
    assert.equal(existsSync(fake.calls), false);
  } finally {
    rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
  }
});
