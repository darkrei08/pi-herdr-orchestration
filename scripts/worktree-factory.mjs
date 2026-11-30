#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { option } from "./cli-options.mjs";

const SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;
const DEFAULT_SETTINGS = "/root/.pi/agent/settings.json";

export function buildWorktreePlan(slug, root, base = "origin/main") {
  if (!SLUG.test(slug)) throw new Error("invalid worktree slug: use lowercase letters, digits and dashes");
  const repoRoot = resolve(root);
  const branch = `worktree/${slug}`;
  const path = `${repoRoot}/.worktrees/${slug}`;
  return { branch, path, args: ["worktree", "add", "-b", branch, path, base] };
}

export function isRemovableWorktree({ dirty, pending, ancestor, referenced }) {
  return dirty === false && pending === 0 && ancestor === true && referenced === false;
}

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
}

function gitOutput(root, args) {
  const result = spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  return { code: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function parseCount(output) {
  const value = Number.parseInt(output.trim(), 10);
  return Number.isInteger(value) ? value : null;
}

function readSettings(settingsPath) {
  if (!settingsPath || !existsSync(settingsPath)) return { checked: false, text: "" };
  return { checked: true, text: readFileSync(settingsPath, "utf8") };
}

function cleanupReason(argv) {
  const reason = option("reason", "", argv).trim();
  if (!reason || reason.startsWith("--")) return null;
  return reason;
}

export function inspectWorktreeLifecycle({ slug, root, base = "origin/main", settingsPath = DEFAULT_SETTINGS, session, pane }) {
  const plan = buildWorktreePlan(slug, root, base);
  const listing = gitOutput(root, ["worktree", "list", "--porcelain"]);
  const exists = listing.stdout.includes(`worktree ${plan.path}\n`);
  const status = exists ? gitOutput(plan.path, ["status", "--porcelain=v1", "-uall"]) : null;
  const head = exists ? gitOutput(plan.path, ["rev-parse", "HEAD"]) : null;
  const pending = gitOutput(root, ["rev-list", "--count", `${base}..${plan.branch}`]);
  const ancestor = gitOutput(root, ["merge-base", "--is-ancestor", plan.branch, base]).code === 0;
  const mergeable = gitOutput(root, ["merge-tree", "--write-tree", base, plan.branch]).code === 0;
  const settings = readSettings(settingsPath);
  const referenced = settings.checked && (settings.text.includes(plan.branch) || settings.text.includes(plan.path));
  const dirty = status ? status.stdout.length > 0 : null;
  const pendingCount = pending.code === 0 ? parseCount(pending.stdout) : null;
  const removable = exists && settings.checked && isRemovableWorktree({
    dirty,
    pending: pendingCount,
    ancestor,
    referenced,
  });

  const blockers = [];
  if (!exists) blockers.push("worktree is not registered");
  if (!settings.checked) blockers.push("live settings path was not checked");
  if (dirty === true) blockers.push("worktree has tracked or untracked changes");
  if (pendingCount !== 0) blockers.push("branch has commits not contained in the base");
  if (!ancestor) blockers.push("branch is not an ancestor of the base");
  if (referenced) blockers.push("worktree or branch is referenced by live settings");

  return {
    slug,
    branch: plan.branch,
    path: plan.path,
    base,
    exists,
    head: head && head.code === 0 ? head.stdout.trim() : null,
    dirty,
    pending: pendingCount,
    ancestor,
    referenced,
    settingsChecked: settings.checked,
    mergeable,
    removable,
    phases: {
      creation: exists ? "PASS" : "BLOCKED",
      development: pendingCount === null ? "BLOCKED" : pendingCount > 0 ? "WORKING" : "READY",
      merge: mergeable ? "PASS" : "BLOCKED",
      cleanup: removable ? "READY" : "BLOCKED",
    },
    blockers,
    session: session && pane ? { state: "PROVIDED", session, pane } : { state: "NOT RUN", reason: "session lifecycle is host-owned" },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv;
  const command = argv[2];
  const root = resolve(option("root", process.cwd(), argv));
  const base = option("base", "origin/main", argv);
  const settingsPath = option("settings", DEFAULT_SETTINGS, argv);
  if (command === "create") {
    let plan;
    try {
      plan = buildWorktreePlan(argv[3], root, base);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
    }
    if (plan) {
      git(root, ["rev-parse", "--verify", base]);
      process.stdout.write(git(root, plan.args));
    }
  } else if (command === "audit") {
    process.stdout.write(git(root, ["worktree", "list", "--porcelain"]));
  } else if (command === "status") {
    const state = inspectWorktreeLifecycle({
      slug: argv[3],
      root,
      base,
      settingsPath,
      session: option("session", null, argv),
      pane: option("pane", null, argv),
    });
    process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
  } else if (command === "merge-check") {
    const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
    const blockers = state.mergeable ? [] : ["merge tree reported conflicts or invalid refs"];
    process.stdout.write(`${JSON.stringify({ slug: argv[3], base, mergeable: state.mergeable, blockers }, null, 2)}\n`);
  } else if (command === "cleanup") {
    const apply = argv.includes("--apply");
    const deleteBranch = argv.includes("--delete-branch");
    const reason = cleanupReason(argv);
    const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
    if (apply && !reason) {
      process.stderr.write("cleanup --apply requires --reason with the authorized scope and verification method\n");
      process.exitCode = 2;
    } else if (apply && !state.removable) {
      process.stderr.write(`cleanup refused: ${state.blockers.join("; ")}\n`);
      process.exitCode = 3;
    } else {
      if (apply) {
        git(root, ["worktree", "remove", state.path]);
        if (deleteBranch) git(root, ["branch", "-d", state.branch]);
      }
      process.stdout.write(`${JSON.stringify({
        slug: state.slug,
        branch: state.branch,
        path: state.path,
        applied: apply,
        branchDeleted: apply && deleteBranch,
        reason,
        blockers: state.blockers,
      }, null, 2)}\n`);
    }
  } else {
    process.stderr.write("Usage: worktree-factory.mjs create <slug> [--root PATH] [--base REF] | audit [--root PATH] | status <slug> [--root PATH] [--base REF] [--settings PATH] [--session ID] [--pane ID] | merge-check <slug> [--root PATH] [--base REF] | cleanup <slug> [--root PATH] [--base REF] [--settings PATH] [--reason TEXT] [--apply] [--delete-branch]\n");
    process.exitCode = 2;
  }
}
