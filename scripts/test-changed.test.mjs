import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { changedFiles, selectTests } from "./test-changed.mjs";

function fixture(files) {
  const root = mkdtempSync(join(tmpdir(), "test-changed-"));
  for (const [path, source] of Object.entries(files)) {
    const target = join(root, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, source);
  }
  return root;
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

test("reads tracked changes and untracked files from git", () => {
  const calls = [];
  const git = (root, args) => {
    calls.push(args.join(" "));
    return args.includes("--others") ? ["new.mjs"] : ["src/a.mjs", "src/a.mjs"];
  };
  assert.deepEqual(changedFiles({ base: "origin/dev", git }), ["new.mjs", "src/a.mjs"]);
  assert.match(calls[0], /diff --name-only -z --diff-filter=ACMR origin\/dev\.\.\.HEAD/);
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

test("falls back for a dynamic import, a subprocess dependency, a manifest and a fixture", () => {
  const root = fixture({
    ...INVENTORY,
    "dynamic.mjs": 'export const load = () => import("./a.mjs");\n',
    "spawn.mjs": 'import { spawnSync } from "node:child_process";\nexport const run = () => spawnSync("git");\n',
    "package.json": "{}\n",
    "testdata/case.json": "{}\n",
  });
  try {
    const cases = [
      ["dynamic.mjs", "dynamic import or require"],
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
