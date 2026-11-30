#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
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

export function isRemovableWorktree({ dirty, ignored, pending, ancestor, referenced, statusChecked, headAligned }) {
  return statusChecked === true
    && headAligned === true
    && dirty === false
    && ignored === false
    && pending === 0
    && ancestor === true
    && referenced === false;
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

function recordWorktreeState(root, state, publication = null) {
  const commonDir = resolve(root, git(root, ["rev-parse", "--git-common-dir"]).trim());
  const directory = join(commonDir, "orchestrator", "worktrees");
  const file = join(directory, `${state.slug}.json`);
  mkdirSync(directory, { recursive: true });
  let previous = {};
  if (existsSync(file)) {
    try {
      previous = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      previous = {};
    }
  }
  writeFileSync(file, `${JSON.stringify({
    slug: state.slug,
    branch: state.branch,
    path: state.path,
    commit: state.head ?? previous.commit ?? null,
    checks: {
      creation: state.phases.creation,
      development: state.phases.development,
      merge: state.phases.merge,
      cleanup: state.phases.cleanup,
    },
    publication: publication ?? previous.publication ?? "UNPUBLISHED",
    recorded_at: previous.recorded_at ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, null, 2)}\n`);
}

function cleanupReason(argv) {
  const reason = option("reason", "", argv).trim();
  if (!reason || reason.startsWith("--")) return null;
  return reason;
}

function cleanupPublication(argv) {
  const publication = option("publication", "", argv).trim().toUpperCase();
  if (!publication) return null;
  if (publication !== "CONTAINED") throw new Error("cleanup --publication must be CONTAINED");
  return publication;
}

export function inspectWorktreeLifecycle({ slug, root, base = "origin/main", settingsPath = DEFAULT_SETTINGS, session, pane }) {
  const plan = buildWorktreePlan(slug, root, base);
  const listing = gitOutput(root, ["worktree", "list", "--porcelain"]);
  const exists = listing.stdout.includes(`worktree ${plan.path}\n`);
  const status = exists ? gitOutput(plan.path, ["status", "--porcelain=v1", "-uall", "--ignored=matching"]) : null;
  const head = exists ? gitOutput(plan.path, ["rev-parse", "HEAD"]) : null;
  const headBranch = exists ? gitOutput(plan.path, ["symbolic-ref", "--quiet", "--short", "HEAD"]) : null;
  const branchHead = exists ? gitOutput(root, ["rev-parse", "--verify", plan.branch]) : null;
  const pending = gitOutput(root, ["rev-list", "--count", `${base}..${plan.branch}`]);
  const ancestor = gitOutput(root, ["merge-base", "--is-ancestor", plan.branch, base]).code === 0;
  const mergeable = gitOutput(root, ["merge-tree", "--write-tree", base, plan.branch]).code === 0;
  const settings = readSettings(settingsPath);
  const referenced = settings.checked && (settings.text.includes(plan.branch) || settings.text.includes(plan.path));
  const statusChecked = status?.code === 0;
  const statusLines = statusChecked ? status.stdout.split("\n").filter(Boolean) : [];
  const dirty = statusChecked ? statusLines.some((line) => !line.startsWith("!! ")) : null;
  const ignored = statusChecked ? statusLines.some((line) => line.startsWith("!! ")) : null;
  const headValue = head?.code === 0 ? head.stdout.trim() : null;
  const branchHeadValue = branchHead?.code === 0 ? branchHead.stdout.trim() : null;
  const headAligned = exists
    && headBranch?.code === 0
    && headBranch.stdout.trim() === plan.branch
    && headValue !== null
    && branchHeadValue !== null
    && headValue === branchHeadValue;
  const pendingCount = pending.code === 0 ? parseCount(pending.stdout) : null;
  const removable = exists && settings.checked && isRemovableWorktree({
    dirty,
    ignored,
    pending: pendingCount,
    ancestor,
    referenced,
    statusChecked,
    headAligned,
  });

  const blockers = [];
  if (!exists) blockers.push("worktree is not registered");
  if (!settings.checked) blockers.push("live settings path was not checked");
  if (dirty === true) blockers.push("worktree has tracked or untracked changes");
  if (ignored === true) blockers.push("worktree has ignored local files");
  if (dirty === null) blockers.push("worktree status could not be verified");
  if (pendingCount !== 0) blockers.push("branch has commits not contained in the base");
  if (!ancestor) blockers.push("branch is not an ancestor of the base");
  if (headAligned !== true) blockers.push("worktree HEAD does not match the planned branch");
  if (referenced) blockers.push("worktree or branch is referenced by live settings");

  return {
    slug,
    branch: plan.branch,
    path: plan.path,
    base,
    exists,
    head: headValue,
    headBranch: headBranch?.code === 0 ? headBranch.stdout.trim() : null,
    headAligned,
    statusChecked,
    dirty,
    ignored,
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
      const output = git(root, plan.args);
      const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
      recordWorktreeState(root, state);
      process.stdout.write(output);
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
    recordWorktreeState(root, state);
    process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
  } else if (command === "merge-check") {
    const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
    recordWorktreeState(root, state);
    const blockers = state.mergeable ? [] : ["merge tree reported conflicts or invalid refs"];
    process.stdout.write(`${JSON.stringify({ slug: argv[3], base, mergeable: state.mergeable, blockers }, null, 2)}\n`);
  } else if (command === "cleanup") {
    const apply = argv.includes("--apply");
    const deleteBranch = argv.includes("--delete-branch");
    const reason = cleanupReason(argv);
    let publication = null;
    let publicationInvalid = false;
    try {
      publication = cleanupPublication(argv);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
      publicationInvalid = true;
    }
    const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
    const invalidReason = apply && !reason;
    const invalidPublication = publicationInvalid || (apply && deleteBranch && publication !== "CONTAINED");
    if (publicationInvalid) {
      // Do not mutate the worktree, branch or inventory on an invalid request.
    } else if (invalidReason) {
      process.stderr.write("cleanup --apply requires --reason with the authorized scope and verification method\n");
      process.exitCode = 2;
    } else if (invalidPublication) {
      process.stderr.write("cleanup --delete-branch requires --publication CONTAINED\n");
      process.exitCode = 2;
    } else if (!apply) {
      recordWorktreeState(root, state, publication);
      process.stdout.write(`${JSON.stringify({
        slug: state.slug,
        branch: state.branch,
        path: state.path,
        applied: false,
        branchDeleted: false,
        reason,
        blockers: state.blockers,
      }, null, 2)}\n`);
    } else if (!state.removable) {
      recordWorktreeState(root, state, publication);
      process.stderr.write(`cleanup refused: ${state.blockers.join("; ")}\n`);
      process.exitCode = 3;
    } else {
      const finalState = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
      if (!finalState.removable) {
        recordWorktreeState(root, finalState, publication);
        process.stderr.write(`cleanup refused: ${finalState.blockers.join("; ")}\n`);
        process.exitCode = 3;
      } else {
        git(root, ["worktree", "remove", finalState.path]);
        if (deleteBranch) git(root, ["branch", "-d", finalState.branch]);
        recordWorktreeState(root, {
          ...finalState,
          phases: { ...finalState.phases, cleanup: "PASS" },
        }, publication);
        process.stdout.write(`${JSON.stringify({
          slug: finalState.slug,
          branch: finalState.branch,
          path: finalState.path,
          applied: true,
          branchDeleted: deleteBranch,
          reason,
          blockers: finalState.blockers,
        }, null, 2)}\n`);
      }
    }
  } else {
    process.stderr.write("Usage: worktree-factory.mjs create <slug> [--root PATH] [--base REF] | audit [--root PATH] | status <slug> [--root PATH] [--base REF] [--settings PATH] [--session ID] [--pane ID] | merge-check <slug> [--root PATH] [--base REF] | cleanup <slug> [--root PATH] [--base REF] [--settings PATH] [--reason TEXT] [--publication CONTAINED] [--apply] [--delete-branch]\n");
    process.exitCode = 2;
  }
}
