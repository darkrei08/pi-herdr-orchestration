import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { buildWorktreePlan, canonicalPath, isRemovableWorktree } from "./worktree-factory.mjs";

const repoRoot = resolve("/repo");
const expectedPath = canonicalPath(`${repoRoot}/.worktrees/runtime-fix`);

test("plans an isolated worktree from origin/main with deterministic names", () => {
  assert.deepEqual(buildWorktreePlan("runtime-fix", "/repo"), {
    branch: "worktree/runtime-fix",
    path: expectedPath,
    nativePath: `${repoRoot}/.worktrees/runtime-fix`,
    args: ["worktree", "add", "-b", "worktree/runtime-fix", expectedPath, "origin/main"],
  });
});

test("rejects invalid worktree slugs", () => {
  assert.throws(() => buildWorktreePlan("../escape", "/repo"), /invalid worktree slug/);
  assert.throws(() => buildWorktreePlan("bad slug", "/repo"), /invalid worktree slug/);
});

test("only allows removal after clean status and exact HEAD verification", () => {
  const safe = { dirty: false, ignored: false, pending: 0, ancestor: true, referenced: false, statusChecked: true, headAligned: true };
  assert.equal(isRemovableWorktree(safe), true);
  assert.equal(isRemovableWorktree({ ...safe, dirty: true }), false);
  assert.equal(isRemovableWorktree({ ...safe, ignored: true }), false);
  assert.equal(isRemovableWorktree({ ...safe, pending: 1, ancestor: false }), false);
  assert.equal(isRemovableWorktree({ ...safe, referenced: true }), false);
  assert.equal(isRemovableWorktree({ ...safe, statusChecked: false }), false);
  assert.equal(isRemovableWorktree({ ...safe, headAligned: false }), false);
});
