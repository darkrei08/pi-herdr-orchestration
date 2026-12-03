import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildTestArgs, discoverTestFiles, readGitList, runTests } from "./test-all.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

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

test("buildTestArgs refuses an empty file list", () => {
  assert.throws(() => buildTestArgs([]), /no test files discovered/);
  assert.deepEqual(buildTestArgs(["a.test.mjs"]), ["--test", "a.test.mjs"]);
});

test("runTests forwards the discovered files to node --test", () => {
  const calls = [];
  const result = runTests({
    root,
    files: ["a.test.mjs", "b.test.mjs"],
    spawn: (command, args, options) => {
      calls.push({ command, args, options });
      return { status: 0 };
    },
  });
  assert.equal(result.status, 0);
  assert.deepEqual(calls[0].args, ["--test", "a.test.mjs", "b.test.mjs"]);
  assert.equal(calls[0].options.cwd, root);
});
