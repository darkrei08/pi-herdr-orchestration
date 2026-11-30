import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    assert.equal(result.statusChecked, true);
    assert.equal(result.headAligned, true);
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
    const inventory = JSON.parse(readFileSync(join(f.root, ".git", "orchestrator", "worktrees", `${SLUG}.json`), "utf8"));
    assert.equal(inventory.commit, f.candidate);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup deletes the local branch only with explicit authorization", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    const invalid = runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "invalid publication", "--publication", "INVALID", "--apply", "--delete-branch"]);
    assert.equal(invalid.status, 2);
    assert.equal(fixtureGit(f.root, ["worktree", "list", "--porcelain"]).includes(f.worktree), true);
    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "verified merge with branch deletion", "--publication", "CONTAINED", "--apply", "--delete-branch"]));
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

test("cleanup refuses ignored local files instead of treating them as clean", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.worktree, ".gitignore"), "ignored.txt\n");
    fixtureGit(f.worktree, ["add", ".gitignore"]);
    fixtureGit(f.worktree, ["commit", "-m", "ignore local file"]);
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    writeFileSync(join(f.worktree, "ignored.txt"), "local configuration\n");

    const result = runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "ignored file test", "--apply"]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /ignored local files/);
    assert.equal(fixtureGit(f.root, ["worktree", "list", "--porcelain"]).includes(f.worktree), true);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup fails closed for detached or unreadable worktrees", () => {
  const detached = fixture();
  const unreadable = fixture();
  try {
    fixtureGit(detached.worktree, ["checkout", "--detach", "HEAD"]);
    const detachedResult = runCli(["cleanup", SLUG, ...lifecycleArgs(detached, "HEAD"), "--reason", "detached test", "--apply"]);
    assert.equal(detachedResult.status, 3);
    assert.match(detachedResult.stderr, /HEAD does not match the planned branch/);
    assert.equal(fixtureGit(detached.root, ["worktree", "list", "--porcelain"]).includes(detached.worktree), true);

    rmSync(unreadable.worktree, { recursive: true, force: true });
    const unreadableResult = runCli(["cleanup", SLUG, ...lifecycleArgs(unreadable, "HEAD"), "--reason", "unreadable test", "--apply"]);
    assert.equal(unreadableResult.status, 3);
    assert.match(unreadableResult.stderr, /status could not be verified/);
    assert.equal(fixtureGit(unreadable.root, ["worktree", "list", "--porcelain"]).includes(unreadable.worktree), true);
  } finally {
    cleanup(detached.root);
    cleanup(unreadable.root);
  }
});

test("cleanup --apply refuses missing and flag-valued reasons", () => {
  const missing = fixture();
  const flagValue = fixture();
  const message = "cleanup --apply requires --reason with the authorized scope and verification method\n";
  try {
    const missingResult = runCli(["cleanup", SLUG, ...lifecycleArgs(missing, missing.baseline), "--apply"]);
    assert.equal(missingResult.status, 2);
    assert.equal(missingResult.stderr, message);
    assert.equal(fixtureGit(missing.root, ["worktree", "list", "--porcelain"]).includes(missing.worktree), true);

    fixtureGit(flagValue.root, ["merge", "--ff-only", flagValue.branch]);
    const flagResult = runCli(["cleanup", SLUG, ...lifecycleArgs(flagValue, "HEAD"), "--reason", "--apply"]);
    assert.equal(flagResult.status, 2);
    assert.equal(flagResult.stderr, message);
    assert.equal(fixtureGit(flagValue.root, ["worktree", "list", "--porcelain"]).includes(flagValue.worktree), true);
  } finally {
    cleanup(missing.root);
    cleanup(flagValue.root);
  }
});

test("cleanup --delete-branch never removes a remote branch", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    const remote = join(f.root, "remote.git");
    fixtureGit(f.root, ["init", "--bare", "-b", "main", remote]);
    fixtureGit(f.root, ["remote", "add", "origin", remote]);
    fixtureGit(f.root, ["push", "origin", `${f.branch}:refs/heads/${f.branch}`]);
    const before = fixtureGit(remote, ["ls-remote", ".", `refs/heads/${f.branch}`]);

    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "temporary repository test", "--publication", "CONTAINED", "--apply", "--delete-branch"]));
    assert.equal(result.branchDeleted, true);
    assert.equal(fixtureGit(remote, ["ls-remote", ".", `refs/heads/${f.branch}`]), before);

    const refused = runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "missing publication decision", "--apply", "--delete-branch"]);
    assert.equal(refused.status, 2);
    assert.match(refused.stderr, /requires --publication CONTAINED/);
  } finally {
    cleanup(f.root);
  }
});

test("merge-check reports conflicts for diverged branches", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.root, "conflict.txt"), "base content\n");
    fixtureGit(f.root, ["add", "conflict.txt"]);
    fixtureGit(f.root, ["commit", "-m", "base conflict file"]);
    writeFileSync(join(f.worktree, "conflict.txt"), "candidate content\n");
    fixtureGit(f.worktree, ["add", "conflict.txt"]);
    fixtureGit(f.worktree, ["commit", "-m", "candidate conflict file"]);

    const result = parse(runCli(["merge-check", SLUG, ...lifecycleArgs(f, "HEAD")]));
    assert.equal(result.mergeable, false);
    assert.deepEqual(result.blockers, ["merge tree reported conflicts or invalid refs"]);
  } finally {
    cleanup(f.root);
  }
});

test("create and audit preserve Git output and invalid slugs report stably", () => {
  function initRoot() {
    const root = mkdtempSync(join(tmpdir(), "worktree-preserve-"));
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# preservation\n");
    fixtureGit(root, ["add", "-A"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    return root;
  }

  const actualRoot = initRoot();
  const expectedRoot = initRoot();
  const rootPair = [actualRoot, expectedRoot];
  try {
    const base = fixtureGit(actualRoot, ["rev-parse", "HEAD"]).trim();
    const expected = fixtureGit(expectedRoot, ["worktree", "add", "-b", "worktree/preserved", join(expectedRoot, ".worktrees", "preserved"), base]);
    const created = runCli(["create", "preserved", "--root", actualRoot, "--base", base]);
    const normalize = (text, root) => text.split(root).join("<ROOT>");
    assert.equal(created.status, 0);
    const inventory = JSON.parse(readFileSync(join(actualRoot, ".git", "orchestrator", "worktrees", "preserved.json"), "utf8"));
    assert.deepEqual(inventory, {
      slug: "preserved",
      branch: "worktree/preserved",
      path: join(actualRoot, ".worktrees", "preserved"),
      commit: fixtureGit(actualRoot, ["rev-parse", "worktree/preserved"]).trim(),
      checks: { creation: "PASS", development: "READY", merge: "PASS", cleanup: "READY" },
      publication: "UNPUBLISHED",
      recorded_at: inventory.recorded_at,
      updated_at: inventory.updated_at,
    });
    assert.equal(normalize(created.stdout, actualRoot), normalize(expected, expectedRoot));

    const audited = runCli(["audit", "--root", actualRoot]);
    assert.equal(audited.status, 0);
    assert.equal(audited.stdout, fixtureGit(actualRoot, ["worktree", "list", "--porcelain"]));

    const invalid = runCli(["create", "../escape", "--root", actualRoot, "--base", base]);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stderr, "invalid worktree slug: use lowercase letters, digits and dashes\n");
  } finally {
    for (const root of rootPair) cleanup(root);
  }
});
