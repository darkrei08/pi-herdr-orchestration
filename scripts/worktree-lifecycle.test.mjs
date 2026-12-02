import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createIsolatedCommitCandidate, fixtureGit } from "./isolated-commit-fixture.mjs";
import { canonicalPath, inspectWorktreeLifecycle, parseWorktreeEntries } from "./worktree-factory.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "worktree-factory.mjs");
const SLUG = "lifecycle-candidate";
// This test needs a POSIX PATH and an extensionless /bin/sh git shim; Windows supports neither.
const shimSkip = process.platform === "win32" ? "Windows cannot spawn an extensionless /bin/sh PATH shim" : false;

// Compare a git-reported listing with locally built identifiers: git resolves
// symlinks and prints forward slashes, node keeps the input form, and on
// Windows git prints long paths while node may hold short 8.3 names. Match
// by branch (or HEAD for detached worktrees), falling back to path text.
function listingIncludes(listing, { worktree, branch, head } = {}) {
  const entries = parseWorktreeEntries(listing);
  return entries.some((entry) =>
    (worktree !== undefined && entry.path === canonicalPath(worktree))
    || (branch !== undefined && entry.branch === branch)
    || (head !== undefined && entry.head === head));
}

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
  if (base === "HEAD" || base === f.baseline) fixtureGit(f.root, ["update-ref", "refs/remotes/origin/main", "HEAD"]);
  return ["--root", f.root, "--base", base === "HEAD" || base === f.baseline ? "origin/main" : base, "--settings", f.settings];
}

function parse(result) {
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

test("status reports branch, Git worktree, merge and session state without mutation", () => {
  const f = fixture();
  try {
    const result = parse(runCli(["status", SLUG, ...lifecycleArgs(f, f.baseline), "--session", "session-1", "--pane", "pane-1", "--tests", "PASS", "--lint", "PASS", "--strict", "PASS", "--diff", "PASS"]));
    assert.equal(result.branch, `worktree/${SLUG}`);
    const listedPath = parseWorktreeEntries(fixtureGit(f.root, ["worktree", "list", "--porcelain"])).find((entry) => entry.branch === f.branch)?.path;
    assert.equal(result.path, listedPath);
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
    parse(runCli(["merge-check", SLUG, ...lifecycleArgs(f, f.baseline)]));
    const inventory = JSON.parse(readFileSync(join(f.root, ".git", "orchestrator", "worktrees", `${SLUG}.json`), "utf8"));
    assert.deepEqual(inventory.session, { state: "PROVIDED", session: "session-1", pane: "pane-1" });
    assert.deepEqual(inventory.projectChecks, { tests: "PASS", lint: "PASS", strict: "PASS", diff: "PASS" });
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
    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD")]));
    assert.equal(result.applied, false);
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), true);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup refuses an unmerged branch even with a reason", () => {
  const f = fixture();
  try {
    const result = runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "test scope", "--apply"]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /commits not contained in the base/);
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), true);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup refusal clears stale contained publication state", () => {
  const f = fixture();
  try {
    parse(runCli(["status", SLUG, ...lifecycleArgs(f, f.baseline)]));
    const inventoryPath = join(f.root, ".git", "orchestrator", "worktrees", `${SLUG}.json`);
    const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
    inventory.publication = "CONTAINED";
    writeFileSync(inventoryPath, `${JSON.stringify(inventory)}\n`);
    const result = runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "stale state test", "--apply"]);
    assert.equal(result.status, 3);
    assert.equal(JSON.parse(readFileSync(inventoryPath, "utf8")).publication, "UNPUBLISHED");
  } finally {
    cleanup(f.root);
  }
});

test("status clears stale contained publication state after branch divergence", () => {
  const f = fixture();
  try {
    parse(runCli(["status", SLUG, ...lifecycleArgs(f, f.baseline)]));
    const inventoryPath = join(f.root, ".git", "orchestrator", "worktrees", `${SLUG}.json`);
    const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
    inventory.publication = "CONTAINED";
    writeFileSync(inventoryPath, `${JSON.stringify(inventory)}\n`);
    parse(runCli(["status", SLUG, ...lifecycleArgs(f, f.baseline)]));
    assert.equal(JSON.parse(readFileSync(inventoryPath, "utf8")).publication, "UNPUBLISHED");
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
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), false);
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
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), true);
    const result = parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "verified merge with branch deletion", "--publication", "CONTAINED", "--apply", "--delete-branch"]));
    assert.equal(result.branchDeleted, true);
    const branches = fixtureGit(f.root, ["branch", "--format=%(refname:short)"]);
    assert.equal(branches.includes(f.branch), false);
    const inventoryPath = join(f.root, ".git", "orchestrator", "worktrees", `${SLUG}.json`);
    assert.equal(JSON.parse(readFileSync(inventoryPath, "utf8")).publication, "CONTAINED");
    parse(runCli(["status", SLUG, ...lifecycleArgs(f, "HEAD")]));
    assert.equal(JSON.parse(readFileSync(inventoryPath, "utf8")).publication, "CONTAINED");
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

test("cleanup refuses a Windows-style live-referenced worktree path", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    const windowsStylePath = f.worktree.replaceAll("/", "\\").toUpperCase();
    writeFileSync(f.settings, JSON.stringify({ activeWorktree: windowsStylePath }) + "\n");
    const result = runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "Windows path reference test", "--apply"]);
    assert.equal(result.status, 3);
    assert.match(result.stderr, /referenced by live settings/);
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), true);
  } finally {
    cleanup(f.root);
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
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), true);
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
    assert.equal(listingIncludes(fixtureGit(detached.root, ["worktree", "list", "--porcelain"]), { worktree: detached.worktree, head: detached.candidate }), true);

    rmSync(unreadable.worktree, { recursive: true, force: true });
    const unreadableResult = runCli(["cleanup", SLUG, ...lifecycleArgs(unreadable, "HEAD"), "--reason", "unreadable test", "--apply"]);
    assert.equal(unreadableResult.status, 3);
    assert.match(unreadableResult.stderr, /status could not be verified/);
    assert.equal(listingIncludes(fixtureGit(unreadable.root, ["worktree", "list", "--porcelain"]), { worktree: unreadable.worktree, branch: unreadable.branch }), true);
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
    const missingResult = runCli(["cleanup", SLUG, ...lifecycleArgs(missing, "HEAD"), "--apply"]);
    assert.equal(missingResult.status, 2);
    assert.equal(missingResult.stderr, message);
    assert.equal(listingIncludes(fixtureGit(missing.root, ["worktree", "list", "--porcelain"]), { worktree: missing.worktree, branch: missing.branch }), true);

    fixtureGit(flagValue.root, ["merge", "--ff-only", flagValue.branch]);
    const flagResult = runCli(["cleanup", SLUG, ...lifecycleArgs(flagValue, "HEAD"), "--reason", "--apply"]);
    assert.equal(flagResult.status, 2);
    assert.equal(flagResult.stderr, message);
    assert.equal(listingIncludes(fixtureGit(flagValue.root, ["worktree", "list", "--porcelain"]), { worktree: flagValue.worktree, branch: flagValue.branch }), true);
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

test("create refuses a base that is not origin/main or dev before mutating", () => {
  const f = fixture();
  try {
    const before = fixtureGit(f.root, ["worktree", "list", "--porcelain"]);
    const result = runCli(["create", "invalid-base-candidate", "--root", f.root, "--base", f.branch, "--settings", f.settings]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /requires --base origin\/main/);
    assert.equal(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), before);
  } finally {
    cleanup(f.root);
  }
});

test("cleanup refuses a self-referential base", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    const result = runCli(["cleanup", SLUG, ...lifecycleArgs(f, f.branch), "--reason", "self base test", "--apply"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /requires --base origin\/main/);
    assert.equal(listingIncludes(fixtureGit(f.root, ["worktree", "list", "--porcelain"]), { worktree: f.worktree, branch: f.branch }), true);
  } finally {
    cleanup(f.root);
  }
});

test("create resets publication state for a reused slug", () => {
  const f = fixture();
  try {
    fixtureGit(f.root, ["merge", "--ff-only", f.branch]);
    parse(runCli(["cleanup", SLUG, ...lifecycleArgs(f, "HEAD"), "--reason", "set contained", "--publication", "CONTAINED", "--apply", "--delete-branch"]));
    const created = runCli(["create", SLUG, "--root", f.root, "--base", "origin/main"]);
    assert.equal(created.status, 0);
    const inventory = JSON.parse(readFileSync(join(f.root, ".git", "orchestrator", "worktrees", `${SLUG}.json`), "utf8"));
    assert.equal(inventory.publication, "UNPUBLISHED");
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

test("programmatic lifecycle inspection defaults to dev for task worktrees", () => {
  const root = mkdtempSync(join(tmpdir(), "worktree-default-lifecycle-"));
  const task = join(root, "task");
  const settings = join(root, "settings.json");
  const slug = "default-lifecycle";
  try {
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# default lifecycle\n");
    fixtureGit(root, ["add", "README.md"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    fixtureGit(root, ["branch", "origin/main"]);
    fixtureGit(root, ["checkout", "-b", "dev"]);
    writeFileSync(join(root, "dev.txt"), "dev\n");
    fixtureGit(root, ["add", "dev.txt"]);
    fixtureGit(root, ["commit", "-m", "dev baseline"]);
    fixtureGit(root, ["worktree", "add", "-b", `worktree/${slug}`, task, "dev"]);
    writeFileSync(settings, "{}\n");

    const state = inspectWorktreeLifecycle({ slug, root, settingsPath: settings });

    assert.equal(state.base, "dev");
    assert.equal(state.pending, 0);
    assert.equal(state.ancestor, true);
    assert.deepEqual(state.blockers, []);
  } finally {
    cleanup(root);
  }
});

test("authorized promotion fast-forwards a task branch through dev to main", () => {
  const root = mkdtempSync(join(tmpdir(), "worktree-promotion-"));
  const task = join(root, "task");
  try {
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# promotion\n");
    fixtureGit(root, ["add", "-A"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    fixtureGit(root, ["branch", "origin/main"]);
    fixtureGit(root, ["branch", "dev"]);
    fixtureGit(root, ["worktree", "add", "-b", "worktree/promotion", task, "dev"]);
    writeFileSync(join(task, "change.txt"), "task\n");
    fixtureGit(task, ["add", "change.txt"]);
    fixtureGit(task, ["commit", "-m", "task"]);
    fixtureGit(root, ["worktree", "remove", task]);
    const intoDev = runCli(["promote", "--root", root, "--source", "worktree/promotion", "--target", "dev", "--apply"]);
    assert.equal(intoDev.status, 0, intoDev.stderr);
    const intoMain = runCli(["promote", "--root", root, "--source", "dev", "--target", "main", "--apply"]);
    assert.equal(intoMain.status, 0, intoMain.stderr);
    assert.equal(fixtureGit(root, ["rev-parse", "main"]), fixtureGit(root, ["rev-parse", "worktree/promotion"]));
  } finally {
    cleanup(root);
  }
});

test("promotion refuses when the target worktree switches branch after inspection", { skip: shimSkip }, () => {
  const root = mkdtempSync(join(tmpdir(), "worktree-promotion-switch-"));
  const bin = mkdtempSync(join(tmpdir(), "worktree-promotion-bin-"));
  const marker = join(bin, "switched");
  try {
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# promotion switch\n");
    fixtureGit(root, ["add", "-A"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    fixtureGit(root, ["branch", "other"]);
    fixtureGit(root, ["checkout", "-q", "-b", "dev"]);
    writeFileSync(join(root, "dev-only.txt"), "dev\n");
    fixtureGit(root, ["add", "dev-only.txt"]);
    fixtureGit(root, ["commit", "-m", "dev work"]);
    fixtureGit(root, ["checkout", "-q", "main"]);
    const mainHead = fixtureGit(root, ["rev-parse", "main"]);
    const realGit = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
    // Switch the target worktree away from main on the status call, after the
    // listing that promotion trusts.
    writeFileSync(join(bin, "git"), `#!/bin/sh\ncase "$*" in\n  *"status --porcelain"*)\n    if [ ! -f "${marker}" ]; then\n      touch "${marker}"\n      "${realGit}" -C "${root}" checkout -q other\n    fi\n    ;;\nesac\nexec "${realGit}" "$@"\n`);
    chmodSync(join(bin, "git"), 0o755);
    const result = spawnSync(process.execPath, [SCRIPT, "promote", "--root", root, "--source", "dev", "--target", "main", "--apply"], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
    assert.equal(result.status, 3, result.stderr);
    assert.match(result.stderr, /switched branch or HEAD/);
    assert.equal(fixtureGit(root, ["rev-parse", "main"]), mainHead);
  } finally {
    rmSync(root, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  }
});

test("rejects non-fast-forward promotion without moving main", () => {
  const root = mkdtempSync(join(tmpdir(), "worktree-promotion-non-ff-"));
  try {
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# non ff\n");
    fixtureGit(root, ["add", "-A"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    fixtureGit(root, ["branch", "dev"]);
    writeFileSync(join(root, "main-only.txt"), "main\n");
    fixtureGit(root, ["add", "main-only.txt"]);
    fixtureGit(root, ["commit", "-m", "main only"]);
    const mainHead = fixtureGit(root, ["rev-parse", "main"]);
    const result = runCli(["promote", "--root", root, "--source", "dev", "--target", "main", "--apply"]);
    assert.equal(result.status, 3, result.stderr);
    assert.match(result.stderr, /target is not an ancestor/);
    assert.equal(fixtureGit(root, ["rev-parse", "main"]), mainHead);
  } finally {
    cleanup(root);
  }
});

test("create defaults task worktrees to the dev integration branch", () => {
  const root = mkdtempSync(join(tmpdir(), "worktree-default-dev-"));
  try {
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# default dev\n");
    fixtureGit(root, ["add", "-A"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    fixtureGit(root, ["branch", "origin/main"]);
    fixtureGit(root, ["branch", "dev"]);
    const result = runCli(["create", "default-dev", "--root", root]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(parseWorktreeEntries(fixtureGit(root, ["worktree", "list", "--porcelain"])).find((entry) => entry.branch === "worktree/default-dev")?.path !== undefined, true);
  } finally {
    cleanup(root);
  }
});

test("create and audit preserve Git output and invalid slugs report stably", () => {
  function initRoot() {
    const root = mkdtempSync(join(tmpdir(), "worktree-preserve-"));
    fixtureGit(root, ["init", "-b", "main"]);
    writeFileSync(join(root, "README.md"), "# preservation\n");
    fixtureGit(root, ["add", "-A"]);
    fixtureGit(root, ["commit", "-m", "baseline"]);
    fixtureGit(root, ["symbolic-ref", "refs/remotes/origin/main", "refs/heads/main"]);
    return root;
  }

  const actualRoot = initRoot();
  const expectedRoot = initRoot();
  const rootPair = [actualRoot, expectedRoot];
  try {
    const settingsPath = join(actualRoot, "settings.json");
    writeFileSync(settingsPath, "{}\n");
    const expected = fixtureGit(expectedRoot, ["worktree", "add", "-b", "worktree/preserved", join(expectedRoot, ".worktrees", "preserved"), "origin/main"]);
    const created = runCli(["create", "preserved", "--root", actualRoot, "--base", "origin/main", "--settings", settingsPath]);
    const normalize = (text, root) => text.split(root).join("<ROOT>");
    assert.equal(created.status, 0);
    const inventory = JSON.parse(readFileSync(join(actualRoot, ".git", "orchestrator", "worktrees", "preserved.json"), "utf8"));
    const preservedPath = parseWorktreeEntries(fixtureGit(actualRoot, ["worktree", "list", "--porcelain"])).find((entry) => entry.branch === "worktree/preserved")?.path;
    assert.deepEqual(inventory, {
      slug: "preserved",
      branch: "worktree/preserved",
      path: preservedPath,
      exists: true,
      commit: fixtureGit(actualRoot, ["rev-parse", "worktree/preserved"]).trim(),
      branch_deleted: null,
      cleanup_reason: null,
      checks: { creation: "PASS", development: "READY", merge: "PASS", cleanup: "READY" },
      verification: {
        commands: [
          "git status --porcelain=v1 -uall --ignored=matching",
          "git rev-parse HEAD",
          "git symbolic-ref --quiet --short HEAD",
          "git rev-parse --verify <branch>",
          "git rev-list --count <base>..<branch>",
          "git merge-base --is-ancestor <branch> <base>",
          "git merge-tree --write-tree <base> <branch>",
        ],
        results: {
          statusChecked: true,
          settingsChecked: true,
          branchHead: fixtureGit(actualRoot, ["rev-parse", "worktree/preserved"]).trim(),
          headAligned: true,
          dirty: false,
          ignored: false,
          pending: 0,
          ancestor: true,
          referenced: false,
        },
      },
      session: { state: "NOT RUN", reason: "session lifecycle is host-owned" },
      projectChecks: { tests: "NOT RUN", lint: "NOT RUN", strict: "NOT RUN", diff: "NOT RUN" },
      publication: "UNPUBLISHED",
      recorded_at: inventory.recorded_at,
      updated_at: inventory.updated_at,
    });
    assert.equal(normalize(created.stdout, actualRoot), normalize(expected, expectedRoot));

    const audited = runCli(["audit", "--root", actualRoot]);
    assert.equal(audited.status, 0);
    assert.equal(audited.stdout, fixtureGit(actualRoot, ["worktree", "list", "--porcelain"]));

    const invalid = runCli(["create", "../escape", "--root", actualRoot, "--base", "origin/main"]);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stderr, "invalid worktree slug: use lowercase letters, digits and dashes\n");
  } finally {
    for (const root of rootPair) cleanup(root);
  }
});
