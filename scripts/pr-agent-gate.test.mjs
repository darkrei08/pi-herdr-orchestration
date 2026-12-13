import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { evaluatePrAgentGate } from "./pr-agent-gate.mjs";

const SHA = "a".repeat(40);
const OTHER_SHA = "b".repeat(40);
const NOW = Date.parse("2026-01-01T12:00:00.000Z");
const HOUR = 3600000;

function check(overrides = {}) {
  return {
    name: "PR-Agent Review",
    status: "completed",
    conclusion: "success",
    head_sha: SHA,
    started_at: new Date(NOW - 2 * HOUR).toISOString(),
    completed_at: new Date(NOW - HOUR).toISOString(),
    output: { title: "ok", summary: "ok" },
    ...overrides,
  };
}

function gate(checks, overrides = {}) {
  return evaluatePrAgentGate({ headSha: SHA, checks, now: NOW, ...overrides });
}

test("pass: fresh success on head SHA is eligible (OK)", () => {
  const verdict = gate([check()]);
  assert.equal(verdict.eligible, true);
  assert.deepEqual(verdict.reasons, ["OK"]);
  assert.equal(verdict.matched?.conclusion, "success");
});

test("failure: completed failure is FAILED and not eligible", () => {
  const verdict = gate([check({ conclusion: "failure" })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["FAILED"]);
});

test("timeout: timed_out conclusion is TIMED_OUT", () => {
  const verdict = gate([check({ conclusion: "timed_out" })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["TIMED_OUT"]);
});

test("quota-title failure: quota output is PROVIDER_QUOTA, distinct from FAILED", () => {
  const titled = check({ conclusion: "failure", output: { title: "Provider quota exceeded", summary: "" } });
  assert.deepEqual(gate([titled]).reasons, ["PROVIDER_QUOTA"]);
  const summarised = check({ conclusion: "failure", output: { title: "error", summary: "HTTP 429 rate-limit" } });
  const verdict = gate([summarised]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["PROVIDER_QUOTA"]);
});

test("neutral: NEUTRAL_NOT_ELIGIBLE and never eligible", () => {
  const verdict = gate([check({ conclusion: "neutral" })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["NEUTRAL_NOT_ELIGIBLE"]);
});

test("skipped: SKIPPED_NOT_ELIGIBLE and never eligible", () => {
  const verdict = gate([check({ conclusion: "skipped" })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["SKIPPED_NOT_ELIGIBLE"]);
});

test("cancelled: CANCELLED and never eligible", () => {
  const verdict = gate([check({ conclusion: "cancelled" })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["CANCELLED"]);
  const usSpelling = gate([check({ conclusion: "canceled" })]);
  assert.equal(usSpelling.eligible, false);
  assert.deepEqual(usSpelling.reasons, ["CANCELLED"]);
});

test("conclusion stale: STALE and never eligible", () => {
  const verdict = gate([check({ conclusion: "stale" })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["STALE"]);
});

test("stale: success with missing or unparseable completed_at fails closed as STALE", () => {
  for (const completedAt of [null, undefined, "not-a-date", ""]) {
    const verdict = gate([check({ completed_at: completedAt })]);
    assert.equal(verdict.eligible, false, String(completedAt));
    assert.deepEqual(verdict.reasons, ["STALE"], String(completedAt));
  }
});

test("invalid inputs: missing/malformed headSha and NaN maxAgeMs fail closed", () => {
  for (const headSha of [undefined, null, "", "abc", SHA.slice(0, 39)]) {
    const verdict = evaluatePrAgentGate({ headSha, checks: [check()], now: NOW });
    assert.equal(verdict.eligible, false, String(headSha));
    assert.deepEqual(verdict.reasons, ["INVALID_HEAD_SHA"], String(headSha));
  }
  for (const maxAgeMs of [Number.NaN, -1, Infinity]) {
    const verdict = gate([check()], { maxAgeMs });
    assert.equal(verdict.eligible, false, String(maxAgeMs));
    assert.deepEqual(verdict.reasons, ["INVALID_MAX_AGE"], String(maxAgeMs));
  }
  // A check_run missing its own head_sha must not match an absent caller SHA.
  const verdict = evaluatePrAgentGate({ checks: [{ name: "PR-Agent Review", status: "completed", conclusion: "success" }], now: NOW });
  assert.deepEqual(verdict.reasons, ["INVALID_HEAD_SHA"]);
});

test("missing: no check with required context is MISSING", () => {
  assert.deepEqual(gate([]), { eligible: false, reasons: ["MISSING"], matched: null });
  const other = gate([check({ name: "Validate" })]);
  assert.equal(other.eligible, false);
  assert.deepEqual(other.reasons, ["MISSING"]);
  assert.equal(other.matched, null);
});

test("pending/in_progress: non-completed status is PENDING", () => {
  for (const status of ["in_progress", "queued", "pending"]) {
    const verdict = gate([check({ status, conclusion: null, completed_at: null })]);
    assert.equal(verdict.eligible, false);
    assert.deepEqual(verdict.reasons, ["PENDING"]);
  }
});

test("wrong-SHA: context exists only for another head SHA is WRONG_SHA", () => {
  const verdict = gate([check({ head_sha: OTHER_SHA })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["WRONG_SHA"]);
  assert.equal(verdict.matched, null);
});

test("stale: success older than maxAgeMs is STALE and not eligible", () => {
  const verdict = gate([check({ completed_at: new Date(NOW - 25 * HOUR).toISOString() })]);
  assert.equal(verdict.eligible, false);
  assert.deepEqual(verdict.reasons, ["STALE"]);
  const custom = gate([check()], { maxAgeMs: 30 * 60000 });
  assert.deepEqual(custom.reasons, ["STALE"]);
});

test("latest-success-after-failure wins among completed checks for the SHA", () => {
  const failed = check({ conclusion: "failure", completed_at: new Date(NOW - 3 * HOUR).toISOString() });
  const succeeded = check({ completed_at: new Date(NOW - HOUR).toISOString() });
  const verdict = gate([failed, succeeded]);
  assert.equal(verdict.eligible, true);
  assert.deepEqual(verdict.reasons, ["OK"]);
  assert.equal(verdict.matched, succeeded);
  const laterFailure = gate([succeeded, check({ conclusion: "failure", completed_at: new Date(NOW - 30 * 60000).toISOString() })]);
  assert.equal(laterFailure.eligible, false);
  assert.deepEqual(laterFailure.reasons, ["FAILED"]);
});

function runCli(args, input) {
  return spawnSync(process.execPath, ["scripts/pr-agent-gate.mjs", ...args], { cwd: process.cwd(), encoding: "utf8", input });
}

test("CLI exit codes: 0 eligible, 1 blocked, 2 usage-or-parse error", () => {
  const dir = mkdtempSync(join(tmpdir(), "pr-agent-gate-"));
  try {
    const good = join(dir, "good.json");
    const bad = join(dir, "bad.json");
    const broken = join(dir, "broken.json");
    writeFileSync(good, JSON.stringify([check({ completed_at: new Date(Date.now() - HOUR).toISOString() })]));
    writeFileSync(bad, JSON.stringify([check({ conclusion: "failure", completed_at: new Date(Date.now() - HOUR).toISOString() })]));
    writeFileSync(broken, "{not json");
    const okRun = runCli(["--head-sha", SHA, good]);
    assert.equal(okRun.status, 0);
    assert.equal(JSON.parse(okRun.stdout).eligible, true);
    const blockedRun = runCli(["--head-sha", SHA, bad]);
    assert.equal(blockedRun.status, 1);
    assert.deepEqual(JSON.parse(blockedRun.stdout).reasons, ["FAILED"]);
    const stdinRun = runCli(["--head-sha", SHA, "-"], JSON.stringify([check({ completed_at: new Date(Date.now() - HOUR).toISOString() })]));
    assert.equal(stdinRun.status, 0);
    const staleByFlag = runCli(["--head-sha", SHA, "--max-age-ms", "60000", good]);
    assert.equal(staleByFlag.status, 1);
    assert.deepEqual(JSON.parse(staleByFlag.stdout).reasons, ["STALE"]);
    assert.equal(runCli(["--head-sha", SHA, "--max-age-ms", "-1", good]).status, 2);
    assert.equal(runCli([good]).status, 2);
    assert.equal(runCli(["--head-sha", SHA, "--bogus", "x", good]).status, 2);
    assert.equal(runCli(["--head-sha", SHA, broken]).status, 2);
    assert.equal(runCli(["--head-sha", SHA, join(dir, "absent.json")]).status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
