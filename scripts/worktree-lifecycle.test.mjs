import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createIsolatedCommitCandidate, fixtureGit } from "./isolated-commit-fixture.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "worktree-factory.mjs");
const SLUG = "lifecycle-candidate";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "worktree-lifecycle-"));
  const created = createIsolatedCommitCandidate(root, { slug: SLUG, subject: "[I#48] Lifecycle candidate" });
  const settings = join(root, "settings.json");
  writeFileSync(settings, "{}\n");
  return { root, settings, ...created };
}

function cleanup(root) {
  rmSync(root, { recursive: true, force: true });
}

function runCli(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
}

function lifecycleArgs(f, base) {
  return ["--root", f.root, "--base", base, "--settings", f.settings];
}

function parse(result) {
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

test("status reports branch, Git worktree, merge and session state without mutation", () => {
  const f = fixture();
  try {
    const result = parse(runCli(["status", SLUG, ...lifecycleArgs(f, f.baseline), "--session", "session-1", "--pane", "pane-1"]));
    assert.equal(result.branch, `worktree/${SLUG}`);
    assert.equal(result.path, join(f.root, ".worktrees", SLUG));
    assert.equal(result.exists, true);
    assert.equal(result.dirty, false);
    assert.equal(result.pending, 1);
    assert.equal(result.ancestor, false);
    assert.equal(result.mergeable, true);
    assert.equal(result.removable, false);
    assert.deepEqual(result.phases, { creation: "PASS", development: "WORKING", merge: "PASS", cleanup: "BLOCKED" });
    assert.deepEqual(result.session, { state: "PROVIDED", session: "session-1", pane: "pane-1" });
    assert.equal(fixtureGit(f.worktree, ["status", "--porcelain"]), "");
  } finally {
    cleanup(f.root);
  }
});

test("merge-check passes for a non-conflicting candidate", () => {
  const f = fixture();
  try {
    const result = parse(runCli(["merge-check", SLUG, ...lifecycleArgs(f, f.baseline)]));
    assert.equal(result.mergeable, true);
    assert.deepEqual(result.blockers, []);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup dry-run never mutates the worktree", () => {
  const f = fixture();
  try {
    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, f.baseline)]));
    assert.equal(result.applied, false);
    assert.equal(fixtureGit(f.root, ["worktree", "list", "--porcelain"]).includes(f.worktree), true);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup refuses an unmerged branch even with a reason", () => {
  const f = fixture();
  try {
    const result = runCli(["cleanup", SLUG, ...lifecycleArgs(f, f.baseline), "--reason", "test scope", "--apply"]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /commits not contained in the base/);
    assert.equal(fixtureGit(f.root, ["worktree", "list", "--porcelain"]).includes(f.worktree), true);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup removes a contained worktree and keeps the branch by default", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "verified merge in temporary repository", "--apply"]));
    assert.equal(result.applied, true);
    assert.equal(result.branchDeleted, false);
    assert.equal(fixtureGit(f.root, ["worktree", "list", "--porcelain"]).includes(f.worktree), false);
    assert.equal(fixtureGit(f.root, ["rev-parse", "--verify", f.branch]).trim(), f.candidate);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup deletes the local branch only with explicit authorization", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "verified merge with branch deletion", "--apply", "--delete-branch"]));
    assert.equal(result.branchDeleted, true);
    const branches = fixtureGit(f.root, ["branch", "--format=%(refname:short)"]);
    assert.equal(branches.includes(f.branch), false);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup refuses dirty and live-referenced worktrees", () => {
  const dirty = fixture();
  const referenced = fixture();
  try {
    fixtureGit(dirty.root, ["merge", "--ff-only", dirty.branch]);
    writeFileSync(join(dirty.worktree, "local.txt"), "not committed\n");
    const dirtyResult = runCli(["cleanup", SLUG, ...lifecycleArgs(dirty, "HEAD"), "--reason", "dirty test", "--apply"]);
    assert.equal(dirtyResult.status, 3);
    assert.match(dirtyResult.stderr, /tracked or untracked changes/);

    fixtureGit(referenced.root, ["merge", "--ff-only", referenced.branch]);
    writeFileSync(referenced.settings, `${referenced.branch}\n`);
    const referencedResult = runCli(["cleanup", SLUG, ...lifecycleArgs(referenced, "HEAD"), "--reason", "referenced test", "--apply"]);
    assert.equal(referencedResult.status, 3);
    assert.match(referencedResult.stderr, /referenced by live settings/);
  } finally {
    cleanup(dirty.root);
    cleanup(referenced.root);
  }
});
