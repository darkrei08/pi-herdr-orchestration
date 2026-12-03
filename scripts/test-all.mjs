#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const TEST_GLOB = "*.test.mjs";
export const BASELINE_PATH = "scripts/test-count-baseline.json";
export const UPDATE_BASELINE_FLAG = "--update-baseline";

export function readGitList(root, args) {
  const output = execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return output.split("\0").filter((entry) => entry.length > 0);
}

export function discoverTestFiles({ root = ROOT, gitList = readGitList } = {}) {
  const tracked = gitList(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", TEST_GLOB]);
  return [...new Set(tracked)].sort();
}

export function buildTestArgs(files, tapPath) {
  if (!Array.isArray(files) || files.length === 0) throw new Error("no test files discovered");
  if (typeof tapPath !== "string" || tapPath.length === 0) throw new Error("tap report path is required");
  return [
    "--test",
    "--test-reporter=spec",
    "--test-reporter-destination=stdout",
    "--test-reporter=tap",
    `--test-reporter-destination=${tapPath}`,
    ...files,
  ];
}

export function runTests({
  root = ROOT,
  files = discoverTestFiles({ root }),
  spawn = spawnSync,
  tapPath,
  readTap = (path) => readFileSync(path, "utf8"),
} = {}) {
  // NOTE: a per-run directory, not a PID-derived name, so a stale report from an
  // earlier run can never be read as this run's total, and nothing is left behind.
  const ownsReport = typeof tapPath !== "string" || tapPath.length === 0;
  let reportDir = null;
  try {
    let reportPath = tapPath;
    if (ownsReport) {
      reportDir = mkdtempSync(join(tmpdir(), "pi-herdr-test-all-"));
      reportPath = join(reportDir, "report.tap");
    }
    const args = buildTestArgs(files, reportPath);
    const result = spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
    let tap = "";
    try {
      tap = readTap(reportPath);
    } catch {
      // NOTE: a missing report means "unparseable", which the guard treats as a hard failure.
      tap = "";
    }
    return { files, status: result.status, tap };
  } finally {
    if (reportDir !== null) rmSync(reportDir, { recursive: true, force: true });
  }
}

export function parseTapTotal(tap) {
  if (typeof tap !== "string") return null;
  const matches = [...tap.matchAll(/^# tests (\d+)\r?$/gm)];
  // NOTE: test stdout is echoed as "# ..." lines, so only the last summary counts.
  return matches.length === 0 ? null : Number.parseInt(matches[matches.length - 1][1], 10);
}

export function readTestBaseline(path, readFile = (target) => JSON.parse(readFileSync(target, "utf8"))) {
  const parsed = readFile(path);
  if (!Number.isInteger(parsed?.tests) || parsed.tests <= 0) {
    throw new Error(`${path}: expected {"tests": <positive integer>}`);
  }
  return parsed.tests;
}

export function writeTestBaseline(
  path,
  tests,
  writeFile = (target, value) => writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`),
) {
  writeFile(path, { tests });
}

export function evaluateTestCount({ observed, baselineTests, suiteStatus = 0, updateBaseline = false }) {
  const suiteExit = Number.isInteger(suiteStatus) ? suiteStatus : 1;
  if (observed === null) {
    return {
      exitCode: 1,
      action: "parse-failed",
      message: "test-all: could not read the executed test total from the TAP report; failing instead of passing silently",
    };
  }
  if (updateBaseline) {
    if (suiteExit !== 0) {
      return {
        exitCode: suiteExit,
        action: "update-refused",
        message: `test-all: --update-baseline needs a passing suite (exit ${suiteExit}); baseline kept at ${baselineTests}`,
      };
    }
    return {
      exitCode: 0,
      action: "updated",
      message: `test-all: baseline updated from ${baselineTests} to ${observed} tests`,
    };
  }
  if (observed < baselineTests) {
    return {
      exitCode: 1,
      action: "regressed",
      message: `test-all: test count regression: executed ${observed} tests, baseline requires ${baselineTests} (${baselineTests - observed} missing). Restore the removed or skipped tests, or run "node scripts/test-all.mjs --update-baseline" if the drop is intended.`,
    };
  }
  return {
    exitCode: suiteExit,
    action: observed > baselineTests ? "increased" : "matched",
    message: `test-all: executed ${observed} tests, baseline ${baselineTests}`,
  };
}

export function runGuard({
  root = ROOT,
  files = discoverTestFiles({ root }),
  spawn = spawnSync,
  updateBaseline = false,
  baselinePath = resolve(root, BASELINE_PATH),
  tapPath,
  readTap,
  readBaseline = readTestBaseline,
  writeBaseline = writeTestBaseline,
  report = (line) => process.stderr.write(`${line}\n`),
} = {}) {
  const { status, tap } = runTests({ root, files, spawn, ...(tapPath ? { tapPath } : {}), ...(readTap ? { readTap } : {}) });
  const baselineTests = readBaseline(baselinePath);
  const observed = parseTapTotal(tap);
  const outcome = evaluateTestCount({ observed, baselineTests, suiteStatus: status, updateBaseline });
  if (outcome.action === "updated") writeBaseline(baselinePath, observed);
  report(outcome.message);
  return { ...outcome, observed, baselineTests };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.exitCode = runGuard({ updateBaseline: process.argv.includes(UPDATE_BASELINE_FLAG) }).exitCode;
  } catch (error) {
    process.stderr.write(`test-all: ${error.message}\n`);
    process.exitCode = 1;
  }
}
