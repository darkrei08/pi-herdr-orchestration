import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildTestArgs,
  discoverTestFiles,
  evaluateTestCount,
  parseTapTotal,
  readGitList,
  readTestBaseline,
  runGuard,
  runTests,
} from "./test-all.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baselinePath = join(root, "scripts/test-count-baseline.json");

function tapReport(total) {
  return `TAP version 13\n1..${total}\n# tests ${total}\n# pass ${total}\n# fail 0\n`;
}

function guardHarness({ baseline, tap, status = 0, updateBaseline = false }) {
  const written = [];
  const messages = [];
  const result = runGuard({
    root,
    files: ["a.test.mjs"],
    spawn: () => ({ status }),
    readTap: () => tap,
    readBaseline: () => baseline,
    writeBaseline: (path, tests) => written.push({ path, tests }),
    baselinePath,
    report: (line) => messages.push(line),
    updateBaseline,
  });
  return { result, written, messages };
}

test("discovery includes every tracked test file", () => {
  const tracked = readGitList(root, ["ls-files", "-z", "--cached", "--", "*.test.mjs"]).sort();
  const discovered = discoverTestFiles({ root });
  const missing = tracked.filter((file) => !discovered.includes(file));
  assert.deepEqual(missing, []);
  assert.ok(discovered.length >= tracked.length);
});

test("discovery keeps the files that the old static list skipped", () => {
  const discovered = discoverTestFiles({ root });
  assert.ok(discovered.includes("scripts/graph-plan-rust.test.mjs"));
  assert.ok(discovered.includes("skills/pi-herdr-orchestrator/scripts/execution-graph.test.mjs"));
});

test("discovery is sorted and free of duplicates", () => {
  const discovered = discoverTestFiles({ root });
  assert.deepEqual(discovered, [...new Set(discovered)].sort());
});

test("the npm test script delegates to the discovery runner", () => {
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  assert.equal(manifest.scripts.test, "node scripts/test-all.mjs");
});

test("buildTestArgs refuses an empty file list and a missing report path", () => {
  assert.throws(() => buildTestArgs([]), /no test files discovered/);
  assert.throws(() => buildTestArgs(["a.test.mjs"]), /tap report path is required/);
  assert.deepEqual(buildTestArgs(["a.test.mjs"], "/tmp/report.tap"), [
    "--test",
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    "--test-reporter=tap",
    "--test-reporter-destination=/tmp/report.tap",
    "a.test.mjs",
  ]);
});

test("runTests forwards the discovered files and the machine-readable report", () => {
  const calls = [];
  const result = runTests({
    root,
    files: ["a.test.mjs", "b.test.mjs"],
    tapPath: "/tmp/report.tap",
    readTap: (path) => `tap from ${path}`,
    spawn: (command, args, options) => {
      calls.push({ command, args, options });
      return { status: 0 };
    },
  });
  assert.equal(result.status, 0);
  assert.equal(result.tap, "tap from /tmp/report.tap");
  assert.deepEqual(calls[0].args, buildTestArgs(["a.test.mjs", "b.test.mjs"], "/tmp/report.tap"));
  assert.equal(calls[0].options.cwd, root);
  assert.equal(calls[0].options.stdio, "inherit");
});

test("runTests reports an unreadable TAP report as an empty string", () => {
  const result = runTests({
    root,
    files: ["a.test.mjs"],
    tapPath: "/tmp/missing.tap",
    readTap: () => {
      throw new Error("ENOENT");
    },
    spawn: () => ({ status: 0 }),
  });
  assert.equal(result.tap, "");
  assert.equal(parseTapTotal(result.tap), null);
});

test("runTests removes its own temporary report", () => {
  let reportPath = "";
  const result = runTests({
    root,
    files: ["a.test.mjs"],
    spawn: (command, args) => {
      const destinations = args.filter((arg) => arg.startsWith("--test-reporter-destination="));
      reportPath = destinations[destinations.length - 1].slice("--test-reporter-destination=".length);
      writeFileSync(reportPath, tapReport(7));
      return { status: 0 };
    },
  });
  assert.equal(result.tap, tapReport(7));
  assert.equal(parseTapTotal(result.tap), 7);
  assert.equal(existsSync(reportPath), false);
  assert.equal(existsSync(dirname(reportPath)), false);
});

test("runTests creates no temporary directory when the file list is invalid", () => {
  const sandbox = mkdtempSync(join(tmpdir(), "test-all-tmpdir-"));
  const keys = ["TMPDIR", "TMP", "TEMP"];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) process.env[key] = sandbox;
  try {
    assert.throws(() => runTests({ root, files: [], spawn: () => ({ status: 0 }) }), /no test files discovered/);
    assert.deepEqual(readdirSync(sandbox), []);
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    rmSync(sandbox, { recursive: true, force: true });
  }
});

test("parseTapTotal reads the executed total and rejects junk", () => {
  assert.equal(parseTapTotal(tapReport(347)), 347);
  assert.equal(parseTapTotal("not tap at all"), null);
  assert.equal(parseTapTotal(""), null);
  assert.equal(parseTapTotal(undefined), null);
});

test("parseTapTotal takes the last summary line and tolerates CRLF", () => {
  const withTestOutput = `TAP version 13\n# Subtest: noisy\n# tests 5\nok 1 - noisy\n${tapReport(347)}`;
  assert.equal(parseTapTotal(withTestOutput), 347);
  assert.equal(parseTapTotal(tapReport(9).replaceAll("\n", "\r\n")), 9);
});

test("readTestBaseline rejects a baseline without a positive integer total", () => {
  const readFile = () => ({ tests: "many" });
  assert.throws(() => readTestBaseline("baseline.json", readFile), /expected \{"tests": <positive integer>\}/);
  assert.throws(() => readTestBaseline("baseline.json", () => ({ tests: 0 })), /positive integer/);
  assert.throws(() => readTestBaseline("baseline.json", () => ({ tests: -3 })), /positive integer/);
  assert.equal(readTestBaseline("baseline.json", () => ({ tests: 5 })), 5);
});

test("fewer tests than the baseline fails with both numbers", () => {
  const outcome = evaluateTestCount({ observed: 346, baselineTests: 347, suiteStatus: 0 });
  assert.equal(outcome.exitCode, 1);
  assert.equal(outcome.action, "regressed");
  assert.match(outcome.message, /346/);
  assert.match(outcome.message, /347/);
  assert.match(outcome.message, /--update-baseline/);
});

test("an equal count passes with the suite status", () => {
  const outcome = evaluateTestCount({ observed: 347, baselineTests: 347, suiteStatus: 0 });
  assert.equal(outcome.exitCode, 0);
  assert.equal(outcome.action, "matched");
  const failedSuite = evaluateTestCount({ observed: 347, baselineTests: 347, suiteStatus: 1 });
  assert.equal(failedSuite.exitCode, 1);
});

test("a higher count passes without rewriting the baseline", () => {
  const { result, written, messages } = guardHarness({ baseline: 347, tap: tapReport(350) });
  assert.equal(result.exitCode, 0);
  assert.equal(result.action, "increased");
  assert.deepEqual(written, []);
  assert.match(messages[0], /350/);
});

test("--update-baseline rewrites the baseline from the observed total", () => {
  const { result, written } = guardHarness({ baseline: 347, tap: tapReport(349), updateBaseline: true });
  assert.equal(result.exitCode, 0);
  assert.equal(result.action, "updated");
  assert.deepEqual(written, [{ path: baselinePath, tests: 349 }]);
});

test("--update-baseline refuses to rewrite when the suite failed", () => {
  const { result, written } = guardHarness({ baseline: 347, tap: tapReport(349), status: 1, updateBaseline: true });
  assert.equal(result.exitCode, 1);
  assert.equal(result.action, "update-refused");
  assert.deepEqual(written, []);
});

test("a regression inside the guard fails and leaves the baseline alone", () => {
  const { result, written } = guardHarness({ baseline: 347, tap: tapReport(300) });
  assert.equal(result.exitCode, 1);
  assert.equal(result.action, "regressed");
  assert.deepEqual(written, []);
});

test("unparseable output is a hard failure", () => {
  const { result, written, messages } = guardHarness({ baseline: 347, tap: "garbage" });
  assert.equal(result.exitCode, 1);
  assert.equal(result.action, "parse-failed");
  assert.equal(result.observed, null);
  assert.deepEqual(written, []);
  assert.match(messages[0], /could not read the executed test total/);
});

test("the committed baseline holds an integer total", () => {
  const baseline = JSON.parse(readFileSync(baselinePath, "utf8"));
  assert.ok(Number.isInteger(baseline.tests) && baseline.tests > 0);
});
