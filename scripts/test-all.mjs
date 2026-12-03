#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const TEST_GLOB = "*.test.mjs";

export function readGitList(root, args) {
  const output = execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return output.split("\0").filter((entry) => entry.length > 0);
}

export function discoverTestFiles({ root = ROOT, gitList = readGitList } = {}) {
  const tracked = gitList(root, ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", TEST_GLOB]);
  return [...new Set(tracked)].sort();
}

export function buildTestArgs(files) {
  if (!Array.isArray(files) || files.length === 0) throw new Error("no test files discovered");
  return ["--test", ...files];
}

export function runTests({ root = ROOT, files = discoverTestFiles({ root }), spawn = spawnSync } = {}) {
  const args = buildTestArgs(files);
  const result = spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
  return { files, status: result.status };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { files, status } = runTests();
  if (files.length === 0) process.stderr.write("test-all: no test files discovered\n");
  process.exitCode = status ?? 1;
}
