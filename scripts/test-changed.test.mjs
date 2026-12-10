import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { changedFiles, executeSelection, formatReport, selectTests } from "./test-changed.mjs";

function write(root, files) {
  for (const [path, source] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, source);
  }
}

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "test-changed-"));
  write(root, files);
  return root;
}

// Real Git repository fixture: one base commit, then the test mutates it.
function gitRepo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), "test-changed-git-"));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@example.com");
  git("config", "user.name", "Test");
  write(root, files);
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  return { root, git };
}

const INVENTORY = {
  "a.test.mjs": 'import { a } from "./a.mjs";\n',
  "b.test.mjs": 'import { b } from "./b.mjs";\n',
  "a.mjs": "export const a = 1;\n",
  "b.mjs": "export const b = 1;\n",
  "lonely.mjs": "export const lonely = 1;\n",
};

test("requires a base ref", () => {
  assert.throws(() => changedFiles({}), /--base <ref> is required/);
});

test("reads committed additions, modifications, deletions and .jsonl against the base", () => {
  const { root, git } = gitRepo({ "keep.mjs": "export const keep = 1;\n", "gone.mjs": "export const gone = 1;\n", "data.jsonl": "{}\n" });
  try {
    git("tag", "base");
    write(root, { "keep.mjs": "export const keep = 2;\n", "data.jsonl": '{"a":1}\n', "added.mjs": "export const added = 1;\n" });
    rmSync(join(root, "gone.mjs"));
    git("add", "-A");
    git("commit", "-q", "-m", "change");
    assert.deepEqual(changedFiles({ base: "base", root }), ["added.mjs", "data.jsonl", "gone.mjs", "keep.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("reads staged, unstaged and untracked changes in one union", () => {
  const { root, git } = gitRepo({ "tracked.mjs": "export const a = 1;\n" });
  try {
    write(root, { "tracked.mjs": "export const a = 2;\n", "staged.mjs": "export const b = 1;\n" });
    git("add", "staged.mjs");
    write(root, { "untracked.mjs": "export const c = 1;\n" });
    assert.deepEqual(changedFiles({ base: "HEAD", root }), ["staged.mjs", "tracked.mjs", "untracked.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a rename reports both the old and the new path", () => {
  const { root, git } = gitRepo({ "old.mjs": "export const value = 1;\n" });
  try {
    git("tag", "base");
    git("mv", "old.mjs", "new.mjs");
    git("commit", "-q", "-m", "rename");
    assert.deepEqual(changedFiles({ base: "base", root }), ["new.mjs", "old.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an invalid base ref fails instead of returning an empty change set", () => {
  const { root } = gitRepo({ "a.mjs": "export const a = 1;\n" });
  try {
    assert.throws(() => changedFiles({ base: "no-such-ref", root }), /git/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("selects only the tests that statically import a changed module", () => {
  const root = fixture(INVENTORY);
  try {
    const selection = selectTests({ base: "base", root, files: ["a.mjs"], testFiles: ["a.test.mjs", "b.test.mjs"] });
    assert.equal(selection.full, false);
    assert.deepEqual(selection.selected, ["a.test.mjs"]);
    assert.deepEqual(selection.skipped, ["b.test.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("selects the test file itself when it changes", () => {
  const root = fixture(INVENTORY);
  try {
    const selection = selectTests({ base: "base", root, files: ["b.test.mjs"], testFiles: ["a.test.mjs", "b.test.mjs"] });
    assert.deepEqual(selection.selected, ["b.test.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("falls back to the full suite for an unmapped file instead of selecting nothing", () => {
  const root = fixture(INVENTORY);
  try {
    const selection = selectTests({ base: "base", root, files: ["lonely.mjs"], testFiles: ["a.test.mjs", "b.test.mjs"] });
    assert.equal(selection.full, true);
    assert.deepEqual(selection.reasons, [{ file: "lonely.mjs", reason: "unmapped: no test imports it" }]);
    assert.deepEqual(selection.selected, []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("falls back for a runtime dependency, a manifest and a fixture", () => {
  const root = fixture({
    ...INVENTORY,
    "dynamic.mjs": 'export const load = () => import("./a.mjs");\n',
    "require.mjs": 'const fs = require("node:fs");\nexport const read = () => fs.readFileSync("x");\n',
    "create-require.mjs": 'import { createRequire } from "node:module";\nexport const require = createRequire(import.meta.url);\n',
    "meta-resolve.mjs": 'export const url = import.meta.resolve("./a.mjs");\n',
    "spawn.mjs": 'import { spawnSync } from "node:child_process";\nexport const run = () => spawnSync("git");\n',
    "package.json": "{}\n",
    "testdata/case.json": "{}\n",
  });
  try {
    const cases = [
      ["dynamic.mjs", "dynamic import or require"],
      ["require.mjs", "dynamic import or require"],
      ["create-require.mjs", "dynamic import or require"],
      ["meta-resolve.mjs", "dynamic import or require"],
      ["spawn.mjs", "subprocess dependency"],
      ["package.json", "package manifest"],
      ["testdata/case.json", "fixture"],
      [".github/workflows/validate.yml", "CI workflow"],
    ];
    for (const [file, reason] of cases) {
      const selection = selectTests({ base: "base", root, files: [file], testFiles: ["a.test.mjs"] });
      assert.equal(selection.full, true, `${file} must force the full suite`);
      assert.deepEqual(selection.reasons, [{ file, reason }]);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("always selects a test whose graph has a runtime dependency", () => {
  const root = fixture({
    "a.test.mjs": 'import { a } from "./a.mjs";\n',
    "runtime.test.mjs": 'import "./runtime-helper.mjs";\n',
    "runtime-helper.mjs": 'export const load = () => import("./b.mjs");\n',
    "a.mjs": "export const a = 1;\n",
    "b.mjs": "export const b = 1;\n",
  });
  try {
    const selection = selectTests({ base: "base", root, files: ["a.mjs"], testFiles: ["a.test.mjs", "runtime.test.mjs"] });
    assert.equal(selection.full, false);
    assert.deepEqual(selection.selected, ["a.test.mjs", "runtime.test.mjs"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("fails closed when a relative import cannot be resolved", () => {
  const root = fixture({ "broken.test.mjs": 'import "./missing.mjs";\n' });
  try {
    const selection = selectTests({ base: "base", root, files: ["a.mjs"], testFiles: ["broken.test.mjs"] });
    assert.equal(selection.full, true);
    assert.match(selection.reasons[0].reason, /cannot resolve "\.\/missing\.mjs"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("fails closed when the inventory cannot be read", () => {
  const selection = selectTests({
    base: "base",
    files: ["a.mjs"],
    testFiles: ["a.test.mjs"],
    read: () => {
      throw new Error("EACCES");
    },
  });
  assert.equal(selection.full, true);
  assert.match(selection.reasons[0].reason, /inventory incomplete/);
});

test("fails closed when no test file is discovered", () => {
  const selection = selectTests({ base: "base", files: ["a.mjs"], testFiles: [] });
  assert.equal(selection.full, true);
  assert.deepEqual(selection.reasons, [{ file: "(inventory)", reason: "no test files discovered" }]);
});

test("an empty selection is reported as nothing verified", () => {
  const report = formatReport({ files: [], selection: { full: false, reasons: [], selected: [], skipped: ["a.test.mjs"] } });
  assert.match(report, /nothing verified/);
  assert.doesNotMatch(report, /run: node --test/);
});

test("run mode executes the selected tests and propagates the exit code", () => {
  const calls = [];
  const spawn = (_command, args) => {
    calls.push(args);
    return { status: 3 };
  };
  const selection = { full: false, reasons: [], selected: ["a.test.mjs"], skipped: [] };
  assert.deepEqual(executeSelection({ selection, spawn }), { status: 3, command: `${process.execPath} --test a.test.mjs` });
  assert.deepEqual(calls, [["--test", "a.test.mjs"]]);
});

test("run mode executes the full suite on fallback and refuses an empty selection", () => {
  const calls = [];
  const spawn = (_command, args) => {
    calls.push(args);
    return { status: 0 };
  };
  assert.equal(executeSelection({ selection: { full: true, reasons: [], selected: [], skipped: [] }, spawn }).status, 0);
  assert.deepEqual(calls[0], ["scripts/test-all.mjs"]);
  assert.deepEqual(executeSelection({ selection: { full: false, reasons: [], selected: [], skipped: [] }, spawn }), { status: 2, command: null });
  assert.equal(calls.length, 1);
});
