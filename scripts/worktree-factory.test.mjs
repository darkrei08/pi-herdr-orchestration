import assert from "node:assert/strict";
import { resolve } from "node:path";
import test from "node:test";
import { buildDevelopmentPlan, buildPromotionCheckPlan, buildPromotionPlan, buildWorktreePlan, canonicalPath, isRemovableWorktree, parseWorktreeBranches, parseWorktreeEntries, settingsContainValue } from "./worktree-factory.mjs";

const repoRoot = resolve("/repo");
const expectedPath = canonicalPath(`${repoRoot}/.worktrees/runtime-fix`);

test("plans an isolated worktree from dev with deterministic names", () => {
  assert.deepEqual(buildWorktreePlan("runtime-fix", "/repo"), {
    branch: "worktree/runtime-fix",
    path: expectedPath,
    nativePath: resolve(repoRoot, ".worktrees", "runtime-fix"),
    args: ["worktree", "add", "-b", "worktree/runtime-fix", expectedPath, "dev"],
  });
});

test("plans the shared dev integration worktree from origin/main", () => {
  assert.deepEqual(buildDevelopmentPlan("/repo"), {
    branch: "dev",
    path: expectedPath.replace("runtime-fix", "dev"),
    args: ["worktree", "add", "-b", "dev", expectedPath.replace("runtime-fix", "dev"), "origin/main"],
  });
});

test("plans a read-only dev to main promotion check", () => {
  assert.deepEqual(buildPromotionCheckPlan(), {
    source: "dev",
    target: "origin/main",
    args: ["merge-tree", "--write-tree", "origin/main", "dev"],
  });
});

test("plans authorized fast-forward promotion from task branch to dev and dev to main", () => {
  assert.deepEqual(buildPromotionPlan("worktree/runtime-fix", "dev"), {
    source: "worktree/runtime-fix",
    target: "dev",
    check: ["merge-tree", "--write-tree", "dev", "worktree/runtime-fix"],
  });
  assert.deepEqual(buildPromotionPlan("dev", "main"), {
    source: "dev",
    target: "main",
    check: ["merge-tree", "--write-tree", "main", "dev"],
  });
});

test("rejects promotion paths that bypass dev", () => {
  assert.throws(() => buildPromotionPlan("worktree/runtime-fix", "main"), /worktree\/<slug> -> dev/);
  assert.throws(() => buildPromotionPlan("main", "dev"), /worktree\/<slug> -> dev/);
});

test("allows task worktrees to start from the dev integration branch", () => {
  assert.deepEqual(buildWorktreePlan("runtime-fix", "/repo", "dev").args, [
    "worktree", "add", "-b", "worktree/runtime-fix", expectedPath, "dev",
  ]);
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

test("matches Windows-style settings paths regardless of separators and case", () => {
  const settings = {
    checked: true,
    valid: true,
    text: JSON.stringify({ worktree: "C:\\Repo\\.worktrees\\Runtime-Fix" }),
  };
  assert.equal(settingsContainValue(settings, ["c:/repo/.worktrees/runtime-fix"]), true);
});

test("matches worktrees by branch when git spells the path differently", () => {
  // Windows prints the long form while node may hold the short 8.3 form.
  const porcelain = [
    "worktree C:/Users/runneradmin/AppData/Local/Temp/wt-1",
    "HEAD abc123",
    "branch refs/heads/worktree/candidate",
    "",
    "worktree C:/repo",
    "HEAD def456",
    "branch refs/heads/main",
    "",
  ].join("\r\n");
  const entries = parseWorktreeBranches(porcelain);
  assert.equal(entries.get("worktree/candidate"), canonicalPath("C:/Users/runneradmin/AppData/Local/Temp/wt-1"));
  assert.equal(entries.has("worktree/missing"), false);
  const detailed = parseWorktreeEntries(porcelain);
  assert.equal(detailed.length, 2);
  assert.equal(detailed[0].branch, "worktree/candidate");
  assert.equal(detailed[0].head, "abc123");
});

test("keeps UNC paths absolute when stripping extended-length prefixes", () => {
  assert.equal(canonicalPath("\\\\?\\UNC\\server\\share\\repo"), "//server/share/repo");
  const drive = process.platform === "win32" ? "c:/repo" : "C:/repo";
  assert.equal(canonicalPath("\\\\?\\C:\\repo"), drive);
});
