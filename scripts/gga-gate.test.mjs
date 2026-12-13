import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readReceipt, readHistory, receiptMatches, runGate, stableFindingId } from "./gga-gate.mjs";

const TASK = "I#362";
const RUN = "run-362";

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

// Reviewer attestation INPUT (evidence-binding shape): produced by the
// reviewer workflow before the gate runs; the gate only classifies/verifies
// it. Identity fields mirror mailbox validateEvidenceBinding: task, run and
// candidate on the review object, all required.
function writeAttestation(path, { candidate, findings = [], task = TASK, run = RUN, extra = {} } = {}) {
  const review = { task, run, candidate, findings };
  if (task === null) delete review.task;
  if (run === null) delete review.run;
  if (candidate === null) delete review.candidate;
  writeFileSync(path, JSON.stringify({ task: review.task, run: review.run, candidate: review.candidate, review, ...extra }));
}

function writeFindings(repo, fake, candidate = repo.candidate) {
  const path = join(repo.aux, "findings.json");
  writeAttestation(path, { candidate, findings: fake.scenario.findings ?? [] });
  return path;
}

// Fake verifier honoring the mailbox contract exactly: pinned command,
// invoked as `fake-gga run --ci --no-cache` (verdict = exit code only) or
// `fake-gga --version`. It NEVER writes the findings file; the only
// exception is the opt-in mutation scenario, which appends to it to prove
// the gate detects tampering during the run.
function writeFakeVerifier(dir, scenario) {
  const script = join(dir, "fake-gga.mjs");
  const scenarioPath = join(dir, "scenario.json");
  const calls = join(dir, "calls.log");
  writeFileSync(scenarioPath, JSON.stringify(scenario));
  writeFileSync(script, [
    "#!/usr/bin/env node",
    'import { appendFileSync, readFileSync, writeFileSync } from "node:fs";',
    'const scenario = JSON.parse(readFileSync(process.env.FAKE_GGA_SCENARIO, "utf8"));',
    'if (process.argv[2] === "--version") {',
    '  if (scenario.versionEmpty) process.exit(scenario.versionStatus ?? 0);',
    '  process.stdout.write((scenario.version ?? "fake-gga 1.0.0") + "\\n");',
    '  process.exit(scenario.versionStatus ?? 0);',
    '}',
    'if (process.env.FAKE_GGA_CALLS) appendFileSync(process.env.FAKE_GGA_CALLS, (process.argv[2] || "") + ":" + (process.env.GGA_GATE_CANDIDATE || "") + "\\n");',
    'if (scenario.delayMs) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, scenario.delayMs);',
    'if (scenario.mutatePath) appendFileSync(scenario.mutatePath, "\\n{}");',
    "process.exit(scenario.status ?? 0);",
    "",
  ].join("\n"));
  chmodSync(script, 0o755);
  return { script, scenarioPath, calls, scenario };
}

function gateOpts(repo, fake, extra = {}) {
  return {
    root: repo.root,
    candidate: repo.candidate,
    task: TASK,
    run: RUN,
    env: { ...process.env, ORCH_GGA_VERIFY_COMMAND: fake.script, FAKE_GGA_SCENARIO: fake.scenarioPath, FAKE_GGA_CALLS: fake.calls },
    deterministicChecks: passChecks,
    receiptPath: join(repo.aux, "receipt.json"),
    historyPath: join(repo.aux, "history.jsonl"),
    findingsPath: join(repo.aux, "findings.json"),
    ...extra,
  };
}

function cleanup(repo) {
  rmSync(repo.root, { recursive: true, force: true }); rmSync(repo.aux, { recursive: true, force: true });
}

const passChecks = [{ name: "lint", run: () => ({ status: 0 }) }, { name: "test", run: () => ({ status: 0 }) }];
const introduced = { path: "src.mjs", rule: "no-unused", start_line: 2, end_line: 2, snippet: "export const c = 3;" };
const unrelated = { path: "other.mjs", rule: "legacy-style", start_line: 1, end_line: 1, snippet: "export const b = 2;" };

test("single run PASS with zero blocking; unrelated existing ignored; no re-roll", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [unrelated] });
  try {
    writeFindings(repo, fake);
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
    assert.match(receipt.verifierVersion, /1\.0\.0/);
    assert.ok(receipt.verifierCommand.includes("fake-gga.mjs"));
    assert.equal(receiptMatches(receipt, receipt), true);
  } finally { cleanup(repo); }
});

test("blocking introduced finding FAILs in one run regardless of severity label", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [{ ...introduced, severity: "info" }] });
  try {
    writeFindings(repo, fake);
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "FAIL");
    assert.equal(result.exitCode, 1);
    assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
    assert.equal(result.classifications[0].classification, "introduced");
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    const history = readHistory(join(repo.aux, "history.jsonl"));
    assert.deepEqual(history, [{ candidateSha: repo.candidate, findingIds: [stableFindingId(introduced)] }]);
  } finally { cleanup(repo); }
});

test("policy-listed rule id is explicitly non-blocking", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [introduced] });
  try {
    writeFindings(repo, fake);
    const result = runGate(gateOpts(repo, fake, { policy: { nonBlockingRules: ["no-unused"] } }));
    assert.equal(result.verdict, "PASS");
    assert.equal(result.classifications[0].classification, "introduced");
    assert.equal(result.classifications[0].blocking, false);
  } finally { cleanup(repo); }
});

test("same finding across 3 distinct candidate SHAs STALLED; same SHA re-invoke never increments", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [introduced] });
  try {
    writeFindings(repo, fake);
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
      const candidate = git(repo.root, ["rev-parse", "HEAD"]);
      writeFindings(repo, fake, candidate);
      const result = runGate({ ...opts, candidate });
      assert.equal(result.verdict, verdict);
      if (verdict === "STALLED") assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
    }
    assert.equal(readHistory(join(repo.aux, "history.jsonl")).length, 3);
  } finally { cleanup(repo); }
});

test("dirty tree and HEAD mismatch are BLOCKED before any verifier run", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    writeFindings(repo, fake);
    writeFileSync(join(repo.root, "src.mjs"), "export const a = 99;\n");
    const dirty = runGate(gateOpts(repo, fake));
    assert.equal(dirty.verdict, "BLOCKED");
    assert.match(dirty.reason, /dirty candidate/);
    assert.equal(existsSync(fake.calls), false);
    git(repo.root, ["checkout", "--", "src.mjs"]);
    writeAttestation(join(repo.aux, "findings.json"), { candidate: repo.base, findings: [] });
    const mismatch = runGate(gateOpts(repo, fake, { candidate: repo.base }));
    assert.equal(mismatch.verdict, "BLOCKED");
    assert.match(mismatch.reason, /not checked out at HEAD/);
    assert.equal(existsSync(fake.calls), false);
  } finally { cleanup(repo); }
});

test("malformed finding without path is BLOCKED, never skipped", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [{ rule: "x", start_line: 1, end_line: 1, snippet: "y" }] });
  try {
    writeFindings(repo, fake);
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "BLOCKED");
    assert.equal(result.exitCode, 2);
    assert.equal(result.classifications[0].classification, "malformed");
  } finally { cleanup(repo); }
});

test("unverifiable snippet is BLOCKED; verifier non-zero is BLOCKED but findings classified", () => {
  const repo = makeRepo();
  try {
    const badSnippet = writeFakeVerifier(repo.aux, { findings: [{ ...introduced, snippet: "export const nope = 0;" }] });
    writeFindings(repo, badSnippet);
    assert.equal(runGate(gateOpts(repo, badSnippet)).verdict, "BLOCKED");
    const failing = writeFakeVerifier(repo.aux, { status: 1, findings: [introduced] });
    writeFindings(repo, failing);
    const result = runGate(gateOpts(repo, failing));
    assert.equal(result.verdict, "BLOCKED");
    assert.equal(result.classifications[0].classification, "introduced");
    assert.deepEqual(result.unresolvedFindingIds, [stableFindingId(introduced)]);
  } finally { cleanup(repo); }
});

test("finding on a scope-deleted path is classified introduced", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [{ path: "other.mjs", rule: "gone", start_line: 1, end_line: 1, snippet: "export const b = 2;" }] });
  try {
    git(repo.root, ["rm", "-q", "other.mjs"]);
    git(repo.root, ["commit", "-m", "delete other"]);
    writeFindings(repo, fake, git(repo.root, ["rev-parse", "HEAD"]));
    const result = runGate(gateOpts(repo, fake, { candidate: git(repo.root, ["rev-parse", "HEAD"]) }));
    assert.equal(result.verdict, "FAIL");
    assert.equal(result.classifications[0].classification, "introduced");
  } finally { cleanup(repo); }
});

test("PASS receipt reused only on full match including findings digest", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    writeFindings(repo, fake);
    const opts = gateOpts(repo, fake);
    assert.equal(runGate(opts).reused, false);
    assert.equal(runGate(opts).reused, true);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    writeAttestation(join(repo.aux, "findings.json"), { candidate: repo.candidate, findings: [], extra: { tampered: true } });
    const rerun = runGate(opts);
    assert.equal(rerun.verdict, "PASS");
    assert.equal(rerun.reused, false);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 2);
  } finally { cleanup(repo); }
});

test("verifier and check timeouts are BLOCKED, never hang; check failure skips review", () => {
  const repo = makeRepo();
  try {
    const slow = writeFakeVerifier(repo.aux, { delayMs: 5000, findings: [] });
    writeFindings(repo, slow);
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
  } finally { cleanup(repo); }
});

test("stale-candidate findings are BLOCKED with zero verifier runs", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    writeAttestation(join(repo.aux, "findings.json"), { candidate: repo.base, findings: [] });
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "BLOCKED");
    assert.equal(result.exitCode, 2);
    assert.match(result.reason, /candidate/);
    assert.equal(existsSync(fake.calls), false);
  } finally { cleanup(repo); }
});

test("findings mutated during the verifier run are BLOCKED", () => {
  const repo = makeRepo();
  const findingsPath = join(repo.aux, "findings.json");
  const fake = writeFakeVerifier(repo.aux, { findings: [], mutatePath: findingsPath });
  try {
    writeAttestation(findingsPath, { candidate: repo.candidate, findings: [] });
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "BLOCKED");
    assert.match(result.reason, /changed during/);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
  } finally { cleanup(repo); }
});

test("missing findings file is BLOCKED before checks and verifier", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "BLOCKED");
    assert.match(result.reason, /findings file is missing/);
    assert.equal(existsSync(fake.calls), false);
  } finally { cleanup(repo); }
});

test("absent or mismatched identity fields are BLOCKED fail-closed, mirroring mailbox", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [] });
  try {
    const path = join(repo.aux, "findings.json");
    for (const payload of [
      { findings: [] },
      { review: { candidate: repo.candidate, findings: [] } },
      { review: { task: TASK, candidate: repo.candidate, findings: [] } },
    ]) {
      writeFileSync(path, JSON.stringify(payload));
      const result = runGate(gateOpts(repo, fake));
      assert.equal(result.verdict, "BLOCKED");
      assert.match(result.reason, /identity/);
    }
    writeAttestation(path, { candidate: repo.candidate, findings: [], task: "I#other" });
    const mismatched = runGate(gateOpts(repo, fake));
    assert.equal(mismatched.verdict, "BLOCKED");
    assert.match(mismatched.reason, /identity/);
    assert.equal(existsSync(fake.calls), false);
  } finally { cleanup(repo); }
});

test("verifier version change invalidates the PASS receipt and re-runs the verifier", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [], version: "fake-gga 1.0.0" });
  try {
    writeFindings(repo, fake);
    const opts = gateOpts(repo, fake);
    assert.equal(runGate(opts).reused, false);
    assert.equal(runGate(opts).reused, true);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 1);
    writeFileSync(fake.scenarioPath, JSON.stringify({ ...fake.scenario, version: "fake-gga 2.0.0" }));
    const rerun = runGate(opts);
    assert.equal(rerun.verdict, "PASS");
    assert.equal(rerun.reused, false);
    assert.equal(readFileSync(fake.calls, "utf8").trim().split("\n").length, 2);
    const receipt = readReceipt(join(repo.aux, "receipt.json"));
    assert.match(receipt.verifierVersion, /2\.0\.0/);
  } finally { cleanup(repo); }
});

test("unavailable verifier version is BLOCKED before any verifier run", () => {
  const repo = makeRepo();
  const fake = writeFakeVerifier(repo.aux, { findings: [], versionStatus: 1 });
  try {
    writeFindings(repo, fake);
    const result = runGate(gateOpts(repo, fake));
    assert.equal(result.verdict, "BLOCKED");
    assert.match(result.reason, /verifier version unavailable/);
    assert.equal(existsSync(fake.calls), false);
  } finally { cleanup(repo); }
});
