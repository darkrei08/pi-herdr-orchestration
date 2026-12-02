#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { option } from "./cli-options.mjs";

// Canonical form for comparing a locally built path with a git-reported path.
// Git resolves symlinks (macOS /var -> /private/var) and prints forward
// slashes (Windows), while node keeps the input form. Comparison only:
// filesystem and git invocations receive native paths unchanged.
export function canonicalPath(value) {
  let resolved = value;
  try {
    resolved = realpathSync(value);
  } catch {
    // Planned paths do not exist yet; fall back to the unresolved input.
  }
  // Node may return extended-length paths (\\?\C:\...) on Windows; git
  // does not understand that prefix, so strip it before comparing.
  // UNC shares keep their absolute form: \\?\UNC\server\share -> \\server\share.
  const unprefixed = resolved
    .replace(/^\\\\\?\\UNC\\/, "\\\\")
    .replace(/^\\\\\?\\/, "");
  const unified = unprefixed.replaceAll("\\", "/");
  return process.platform === "win32" ? unified.toLowerCase() : unified;
}

export function parseWorktreePaths(porcelain) {
  return parseWorktreeEntries(porcelain).map((entry) => entry.path);
}

// One entry per `worktree` block: git's own path spelling plus the branch
// and HEAD reported in that block (both null for bare checkouts).
// The branch (or HEAD for detached worktrees) is the stable join key:
// path spellings vary between node (unresolved input, short 8.3 names)
// and git (resolved, long names).
export function parseWorktreeEntries(porcelain) {
  const entries = [];
  let current = null;
  for (const rawLine of porcelain.split("\n")) {
    const line = rawLine.replace(/\r$/, "");
    if (line.startsWith("worktree ")) {
      current = { path: canonicalPath(line.slice("worktree ".length).trim()), branch: null, head: null };
      entries.push(current);
    } else if (line.startsWith("branch refs/heads/")) {
      if (current !== null) current.branch = line.slice("branch refs/heads/".length).trim();
    } else if (line.startsWith("HEAD ")) {
      if (current !== null) current.head = line.slice("HEAD ".length).trim();
    } else if (line === "") {
      current = null;
    }
  }
  return entries;
}

// Map branch short names to git's own spelling of the worktree path.
export function parseWorktreeBranches(porcelain) {
  const entries = new Map();
  for (const { path, branch } of parseWorktreeEntries(porcelain)) {
    if (branch !== null) entries.set(branch, path);
  }
  return entries;
}

const SLUG = /^[a-z0-9][a-z0-9-]{0,47}$/;
const DEFAULT_SETTINGS = join(homedir(), ".pi/agent/settings.json");

export function buildWorktreePlan(slug, root, base = "dev") {
  if (typeof slug !== "string" || !SLUG.test(slug)) throw new Error("invalid worktree slug: use lowercase letters, digits and dashes");
  const repoRoot = canonicalPath(resolve(root));
  const branch = `worktree/${slug}`;
  const path = `${repoRoot}/.worktrees/${slug}`;
  // Native form is kept for settings matching: user settings may record the unresolved input path.
  const nativePath = resolve(root, ".worktrees", slug);
  return { branch, path, nativePath, args: ["worktree", "add", "-b", branch, path, base] };
}

export function buildDevelopmentPlan(root, base = "origin/main") {
  if (base !== "origin/main") throw new Error("development worktree requires origin/main");
  const repoRoot = canonicalPath(resolve(root));
  const path = `${repoRoot}/.worktrees/dev`;
  return { branch: "dev", path, args: ["worktree", "add", "-b", "dev", path, base] };
}

export function buildPromotionCheckPlan(source = "dev", target = "origin/main") {
  if (source !== "dev" || target !== "origin/main") throw new Error("promotion check requires dev and origin/main");
  return { source, target, args: ["merge-tree", "--write-tree", target, source] };
}

export function buildPromotionPlan(source, target) {
  const taskBranch = /^worktree\/[a-z0-9][a-z0-9-]{0,47}$/;
  const valid = (source === "dev" && target === "main") || (taskBranch.test(source) && target === "dev");
  if (!valid) throw new Error("promotion requires worktree/<slug> -> dev or dev -> main");
  return { source, target, check: ["merge-tree", "--write-tree", target, source] };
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
  if (!settingsPath || !existsSync(settingsPath)) return { checked: false, valid: false, text: "" };
  const text = readFileSync(settingsPath, "utf8");
  try {
    JSON.parse(text);
    return { checked: true, valid: true, text };
  } catch {
    return { checked: true, valid: false, text };
  }
}

function normalizeSettingsValue(value) {
  const windowsPath = value.includes("\\") || /^[A-Za-z]:[\\/]|^\\\\/.test(value);
  const normalized = value.replaceAll("\\", "/").replaceAll(/\/{2,}/g, "/");
  return process.platform === "win32" || windowsPath ? normalized.toLowerCase() : normalized;
}

export function settingsContainValue(settings, values) {
  if (!settings.checked || !settings.valid) return settings.checked;
  const normalizedValues = values.map(normalizeSettingsValue);
  const matches = (value) => {
    const normalizedValue = normalizeSettingsValue(value);
    return normalizedValues.some((candidate) => normalizedValue === candidate
      || (candidate.includes("/") && normalizedValue.startsWith(`${candidate}/`)));
  };
  try {
    const root = JSON.parse(settings.text);
    const visit = (value) => {
      if (typeof value === "string") return matches(value);
      if (Array.isArray(value)) return value.some(visit);
      if (value && typeof value === "object") {
        return Object.entries(value).some(([key, child]) => matches(key) || visit(child));
      }
      return false;
    };
    return visit(root);
  } catch {
    // Malformed live configuration is unsafe to interpret; fail closed on any path hint.
    const normalizedText = normalizeSettingsValue(settings.text);
    return normalizedValues.some((value) => normalizedText.includes(value));
  }
}

function recordWorktreeState(root, state, publication = null, fresh = false) {
  const base = state.base ?? "origin/main";
  const commonDir = resolve(root, git(root, ["rev-parse", "--git-common-dir"]).trim());
  const directory = join(commonDir, "orchestrator", "worktrees");
  const file = join(directory, `${state.slug}.json`);
  mkdirSync(directory, { recursive: true });
  let previous = {};
  if (!fresh && existsSync(file)) {
    try {
      previous = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      previous = {};
    }
  }
  const canonicalPendingResult = gitOutput(root, ["rev-list", "--count", `${base}..${state.branch}`]);
  const canonicalPending = canonicalPendingResult.code === 0 ? parseCount(canonicalPendingResult.stdout) : null;
  const canonicalContained = state.headAligned === true
    && canonicalPending === 0
    && gitOutput(root, ["merge-base", "--is-ancestor", state.branch, base]).code === 0;
  const previousCommitContained = previous.commit
    && gitOutput(root, ["merge-base", "--is-ancestor", previous.commit, base]).code === 0;
  const cleanupAfterRemoval = state.exists === false
    && state.head === null
    && previous.publication === "CONTAINED"
    && previousCommitContained
    && (state.branchHead === null || state.branchHead === previous.commit);
  const verifiedContained = canonicalContained || cleanupAfterRemoval;
  const requestedPublication = publication === "CONTAINED" && !verifiedContained ? "UNPUBLISHED" : publication;
  const inventoryPublication = requestedPublication ?? (fresh
    ? "UNPUBLISHED"
    : previous.publication === "CONTAINED" && !verifiedContained
      ? "UNPUBLISHED"
      : previous.publication ?? "UNPUBLISHED");
  const inventorySession = state.session?.state === "NOT RUN" ? previous.session ?? state.session : state.session;
  const inventoryCommit = state.head ?? state.branchHead ?? previous.commit ?? null;
  const commitChanged = previous.commit && inventoryCommit && previous.commit !== inventoryCommit;
  const worktreeChanged = state.dirty !== false || state.ignored !== false;
  const projectChecks = {
    ...{ tests: "NOT RUN", lint: "NOT RUN", strict: "NOT RUN", diff: "NOT RUN" },
    ...(commitChanged || worktreeChanged ? {} : previous.projectChecks),
    ...state.projectChecks,
  };
  writeFileSync(file, `${JSON.stringify({
    slug: state.slug,
    branch: state.branch,
    path: state.path,
    exists: state.exists,
    commit: inventoryCommit,
    branch_deleted: state.branchDeleted ?? previous.branch_deleted ?? null,
    cleanup_reason: state.cleanupReason ?? previous.cleanup_reason ?? null,
    checks: {
      creation: state.phases.creation,
      development: state.phases.development,
      merge: state.phases.merge,
      cleanup: state.phases.cleanup,
    },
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
        statusChecked: state.statusChecked,
        settingsChecked: state.settingsChecked,
        branchHead: state.branchHead,
        headAligned: state.headAligned,
        dirty: state.dirty,
        ignored: state.ignored,
        pending: state.pending,
        ancestor: state.ancestor,
        referenced: state.referenced,
      },
    },
    session: inventorySession,
    projectChecks,
    publication: inventoryPublication,
    recorded_at: fresh ? new Date().toISOString() : previous.recorded_at ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, null, 2)}\n`);
}

function projectChecks(argv) {
  const allowed = new Set(["PASS", "FAIL", "BLOCKED", "NOT RUN"]);
  return Object.fromEntries(["tests", "lint", "strict", "diff"].flatMap((name) => {
    const value = option(name, "", argv).trim().toUpperCase();
    return allowed.has(value) ? [[name, value]] : [];
  }));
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

export function inspectWorktreeLifecycle({ slug, root, base = "dev", settingsPath = DEFAULT_SETTINGS, session, pane }) {
  const plan = buildWorktreePlan(slug, root, base);
  const canonicalRoot = canonicalPath(resolve(root));
  const listing = gitOutput(root, ["worktree", "list", "--porcelain"]);
  const branches = parseWorktreeBranches(listing.stdout);
  const registeredPath = branches.get(plan.branch);
  const exists = registeredPath !== undefined || parseWorktreePaths(listing.stdout).includes(plan.path);
  // Prefer git's own spelling for every later git invocation on the worktree.
  const worktreePath = registeredPath ?? plan.path;
  const status = exists ? gitOutput(worktreePath, ["status", "--porcelain=v1", "-uall", "--ignored=matching"]) : null;
  const head = exists ? gitOutput(worktreePath, ["rev-parse", "HEAD"]) : null;
  const headBranch = exists ? gitOutput(worktreePath, ["symbolic-ref", "--quiet", "--short", "HEAD"]) : null;
  const branchHead = gitOutput(root, ["rev-parse", "--verify", plan.branch]);
  const pending = gitOutput(root, ["rev-list", "--count", `${base}..${plan.branch}`]);
  const ancestor = gitOutput(root, ["merge-base", "--is-ancestor", plan.branch, base]).code === 0;
  const mergeable = gitOutput(root, ["merge-tree", "--write-tree", base, plan.branch]).code === 0;
  const settings = readSettings(settingsPath);
  const relativePath = plan.path.slice(canonicalRoot.length + 1);
  const nativeRelativePath = plan.nativePath.slice(resolve(root).length + 1);
  const escapedPath = plan.path.replaceAll("/", "\\/");
  const nativeEscapedPath = plan.nativePath.replaceAll("/", "\\/");
  const referenced = settingsContainValue(settings, [plan.branch, plan.path, relativePath, escapedPath, worktreePath, worktreePath.slice(canonicalRoot.length + 1), worktreePath.replaceAll("/", "\\/"), plan.nativePath, nativeRelativePath, nativeEscapedPath]);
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
    path: worktreePath,
    base,
    exists,
    head: headValue,
    branchHead: branchHeadValue,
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv;
  const command = argv[2];
  const root = resolve(option("root", process.cwd(), argv));
  const base = option("base", command === "cleanup" ? "origin/main" : "dev", argv);
  const settingsPath = option("settings", DEFAULT_SETTINGS, argv);
  if (command === "create") {
    const creationBase = base;
    if (creationBase !== "origin/main" && creationBase !== "dev") {
      process.stderr.write("create requires --base origin/main or --base dev\n");
      process.exit(2);
    }
    let plan;
    try {
      plan = buildWorktreePlan(argv[3], root, creationBase);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
    }
    if (plan) {
      git(root, ["rev-parse", "--verify", creationBase]);
      const output = git(root, plan.args);
      const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
      recordWorktreeState(root, state, null, true);
      process.stdout.write(output);
    }
  } else if (command === "audit") {
    process.stdout.write(git(root, ["worktree", "list", "--porcelain"]));
  } else if (command === "status") {
    if (base !== "origin/main" && base !== "dev") {
      process.stderr.write("status requires --base origin/main or --base dev\n");
      process.exitCode = 2;
    } else {
      const state = inspectWorktreeLifecycle({
        slug: argv[3],
        root,
        base,
        settingsPath,
        session: option("session", null, argv),
        pane: option("pane", null, argv),
      });
      state.projectChecks = projectChecks(argv);
      recordWorktreeState(root, state);
      process.stdout.write(`${JSON.stringify(state, null, 2)}\n`);
    }
  } else if (command === "merge-check") {
    if (base !== "origin/main" && base !== "dev") {
      process.stderr.write("merge-check requires --base origin/main or --base dev\n");
      process.exitCode = 2;
    } else {
      const state = inspectWorktreeLifecycle({ slug: argv[3], root, base, settingsPath });
      recordWorktreeState(root, state);
      const blockers = state.mergeable ? [] : ["merge tree reported conflicts or invalid refs"];
      process.stdout.write(`${JSON.stringify({ slug: argv[3], base, mergeable: state.mergeable, blockers }, null, 2)}\n`);
    }
  } else if (command === "promote-check") {
    const promotion = buildPromotionCheckPlan();
    const result = gitOutput(root, promotion.args);
    process.stdout.write(`${JSON.stringify({ ...promotion, mergeable: result.code === 0, stderr: result.stderr.trim() }, null, 2)}\n`);
    if (result.code !== 0) process.exitCode = 3;
  } else if (command === "promote") {
    const source = option("source", "dev", argv);
    const target = option("target", "main", argv);
    const apply = argv.includes("--apply");
    let promotion;
    try {
      promotion = buildPromotionPlan(source, target);
    } catch (error) {
      process.stderr.write(`${error.message}\n`);
      process.exitCode = 2;
    }
    if (promotion) {
      const sourceHead = gitOutput(root, ["rev-parse", "--verify", promotion.source]);
      const targetHead = gitOutput(root, ["rev-parse", "--verify", promotion.target]);
      const merge = gitOutput(root, promotion.check);
      const fastForward = gitOutput(root, ["merge-base", "--is-ancestor", promotion.target, promotion.source]);
      if (sourceHead.code !== 0 || targetHead.code !== 0) {
        process.stderr.write("promotion refused: source or target ref does not exist\n");
        process.exitCode = 3;
      } else if (merge.code !== 0) {
        process.stderr.write(`promotion refused: merge-tree reported conflicts${merge.stderr.trim() ? `: ${merge.stderr.trim()}` : ""}\n`);
        process.exitCode = 3;
      } else if (fastForward.code !== 0) {
        process.stderr.write("promotion refused: target is not an ancestor of source\n");
        process.exitCode = 3;
      } else if (!apply) {
        process.stdout.write(`${JSON.stringify({ ...promotion, applied: false, mergeable: true }, null, 2)}\n`);
      } else {
        const entries = parseWorktreeEntries(git(root, ["worktree", "list", "--porcelain"]));
        const targetWorktree = entries.find((entry) => entry.branch === promotion.target);
        if (targetWorktree) {
          const status = gitOutput(targetWorktree.path, ["status", "--porcelain=v1", "-uall", "--ignored=matching"]);
          if (status.code !== 0 || status.stdout.trim()) {
            process.stderr.write("promotion refused: target worktree is dirty or unreadable\n");
            process.exitCode = 3;
          } else {
            const latestSource = gitOutput(root, ["rev-parse", "--verify", promotion.source]);
            const latestTarget = gitOutput(root, ["rev-parse", "--verify", promotion.target]);
            const latestFastForward = latestSource.code === 0 && latestTarget.code === 0
              ? gitOutput(root, ["merge-base", "--is-ancestor", latestTarget.stdout.trim(), latestSource.stdout.trim()])
              : { code: 1 };
            if (latestFastForward.code !== 0) {
              process.stderr.write("promotion refused: target is not an ancestor of source\n");
              process.exitCode = 3;
            } else {
              const currentBranch = gitOutput(targetWorktree.path, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
              const currentHead = gitOutput(targetWorktree.path, ["rev-parse", "--verify", "HEAD"]);
              if (currentBranch.code !== 0 || currentBranch.stdout.trim() !== promotion.target || currentHead.code !== 0 || currentHead.stdout.trim() !== latestTarget.stdout.trim()) {
                process.stderr.write("promotion refused: target worktree switched branch or HEAD since inspection\n");
                process.exitCode = 3;
              } else {
                git(targetWorktree.path, ["merge", "--ff-only", promotion.source]);
                process.stdout.write(`${JSON.stringify({ ...promotion, applied: true, targetWorktree: targetWorktree.path }, null, 2)}\n`);
              }
            }
          }
        } else {
          const latestSource = gitOutput(root, ["rev-parse", "--verify", promotion.source]);
          const latestTarget = gitOutput(root, ["rev-parse", "--verify", promotion.target]);
          const latestFastForward = latestSource.code === 0 && latestTarget.code === 0
            ? gitOutput(root, ["merge-base", "--is-ancestor", latestTarget.stdout.trim(), latestSource.stdout.trim()])
            : { code: 1 };
          if (latestFastForward.code !== 0) {
            process.stderr.write("promotion refused: target is not an ancestor of source\n");
            process.exitCode = 3;
          } else {
            git(root, ["update-ref", `refs/heads/${promotion.target}`, latestSource.stdout.trim(), latestTarget.stdout.trim()]);
            process.stdout.write(`${JSON.stringify({ ...promotion, applied: true }, null, 2)}\n`);
          }
        }
      }
    }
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
    const cleanupBase = "origin/main";
    const state = inspectWorktreeLifecycle({ slug: argv[3], root, base: cleanupBase, settingsPath });
    const invalidReason = apply && !reason;
    const invalidBase = base !== cleanupBase;
    // Keeping the branch permits deferred publication; deleting it requires the explicit CONTAINED decision.
    const invalidPublication = publicationInvalid || (apply && deleteBranch && publication !== "CONTAINED");
    if (invalidBase) {
      process.stderr.write("cleanup requires --base origin/main; the removal gate compares against the canonical baseline\n");
      process.exitCode = 2;
    } else if (publicationInvalid) {
      // Do not mutate the worktree, branch or inventory on an invalid request.
    } else if (invalidReason) {
      process.stderr.write("cleanup --apply requires --reason with the authorized scope and verification method\n");
      process.exitCode = 2;
    } else if (invalidPublication) {
      process.stderr.write("cleanup --delete-branch requires --publication CONTAINED\n");
      process.exitCode = 2;
    } else if (!apply) {
      recordWorktreeState(root, state);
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
      recordWorktreeState(root, state);
      process.stderr.write(`cleanup refused: ${state.blockers.join("; ")}\n`);
      process.exitCode = 3;
    } else {
      const finalState = inspectWorktreeLifecycle({ slug: argv[3], root, base: cleanupBase, settingsPath });
      if (!finalState.removable) {
        recordWorktreeState(root, finalState);
        process.stderr.write(`cleanup refused: ${finalState.blockers.join("; ")}\n`);
        process.exitCode = 3;
      } else {
        const removalHead = gitOutput(finalState.path, ["rev-parse", "HEAD"]);
        const removalBranch = gitOutput(finalState.path, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
        const removalStatus = gitOutput(finalState.path, ["status", "--porcelain=v1", "-uall", "--ignored=matching"]);
        const removalBranchHead = gitOutput(root, ["rev-parse", "--verify", finalState.branch]);
        const removalSettings = readSettings(settingsPath);
        const removalStatusLines = removalStatus.code === 0 ? removalStatus.stdout.split("\n").filter(Boolean) : [];
        const removalDirty = removalStatusLines.some((line) => !line.startsWith("!! "));
        const removalIgnored = removalStatusLines.some((line) => line.startsWith("!! "));
        const removalPlan = buildWorktreePlan(argv[3], root, cleanupBase);
        const removalCanonicalRoot = canonicalPath(resolve(root));
        const removalSettingsSafe = removalSettings.checked
          && !settingsContainValue(removalSettings, [
            removalPlan.branch,
            finalState.branch,
            finalState.path,
            finalState.path.slice(removalCanonicalRoot.length + 1),
            finalState.path.replaceAll("/", "\\/"),
            removalPlan.path,
            removalPlan.path.slice(removalCanonicalRoot.length + 1),
            removalPlan.path.replaceAll("/", "\\/"),
            removalPlan.nativePath,
            removalPlan.nativePath.slice(resolve(root).length + 1),
            removalPlan.nativePath.replaceAll("/", "\\/"),
          ]);
        const removalStable = removalHead.code === 0
          && removalBranch.code === 0
          && removalStatus.code === 0
          && removalBranchHead.code === 0
          && removalHead.stdout.trim() === finalState.head
          && removalBranch.stdout.trim() === finalState.branch
          && removalBranchHead.stdout.trim() === finalState.head
          && removalDirty === false
          && removalIgnored === false
          && removalSettingsSafe;
        if (!removalStable) {
          const removalState = {
            ...finalState,
            removable: false,
            blockers: [...finalState.blockers, "worktree HEAD or branch changed before removal"],
            phases: { ...finalState.phases, cleanup: "BLOCKED" },
          };
          recordWorktreeState(root, removalState, "UNPUBLISHED");
          process.stderr.write(`cleanup refused: ${removalState.blockers.join("; ")}\n`);
          process.exitCode = 3;
        } else {
          git(root, ["worktree", "remove", finalState.path]);
          recordWorktreeState(root, {
            ...finalState,
            phases: { ...finalState.phases, cleanup: "PASS" },
          }, publication ?? "UNPUBLISHED");
          let branchDeleted = false;
          let applied = true;
          if (deleteBranch) {
            const branchRef = `refs/heads/${finalState.branch}`;
            const branchBeforeDelete = gitOutput(root, ["rev-parse", "--verify", branchRef]);
            // The base may have moved since the containment check (fetch/force-update).
            // Re-resolve it and require ancestry now, otherwise the only local ref
            // to these commits could be deleted after containment was lost.
            const baseBeforeDelete = gitOutput(root, ["rev-parse", "--verify", cleanupBase]);
            const containedBeforeDelete = baseBeforeDelete.code === 0
              && gitOutput(root, ["merge-base", "--is-ancestor", finalState.head, cleanupBase]).code === 0;
            if (!containedBeforeDelete) {
              process.stderr.write("cleanup refused: base changed before branch deletion (worktree already removed)\n");
              process.exitCode = 3;
              applied = false;
            } else if (branchBeforeDelete.code !== 0 || branchBeforeDelete.stdout.trim() !== finalState.head) {
              process.stderr.write("cleanup refused: branch changed before deletion (worktree already removed)\n");
              process.exitCode = 3;
              applied = false;
            } else {
              try {
                // The expected old value makes deletion atomic if another process moves the branch.
                git(root, ["update-ref", "-d", branchRef, finalState.head]);
                branchDeleted = true;
                // The base may have moved between the containment check and the
                // deletion. If containment was lost, restore the branch at once:
                // it may be the only local ref to these commits.
                const baseAfterDelete = gitOutput(root, ["rev-parse", "--verify", cleanupBase]);
                const containedAfterDelete = baseAfterDelete.code === 0
                  && gitOutput(root, ["merge-base", "--is-ancestor", finalState.head, cleanupBase]).code === 0;
                if (!containedAfterDelete) {
                  branchDeleted = false;
                  // Empty old value makes creation atomic: it fails when the
                  // ref already exists, so a concurrent recreation wins and
                  // is never overwritten.
                  const restored = gitOutput(root, ["update-ref", branchRef, finalState.head, ""]).code === 0;
                  process.stderr.write(restored
                    ? "cleanup refused: base changed during branch deletion, branch restored (worktree already removed)\n"
                    : "cleanup refused: base changed during branch deletion and branch was recreated concurrently (worktree already removed)\n");
                  process.exitCode = 3;
                  applied = false;
                }
              } catch (error) {
                process.stderr.write(`cleanup refused: branch deletion failed (worktree already removed): ${error.stderr?.toString() ?? error.message}\n`);
                process.exitCode = 3;
                applied = false;
              }
            }
          }
          const postRemovalState = inspectWorktreeLifecycle({ slug: argv[3], root, base: cleanupBase, settingsPath });
          recordWorktreeState(root, {
            ...postRemovalState,
            branchDeleted,
            cleanupReason: reason,
            phases: { ...postRemovalState.phases, cleanup: applied ? "PASS" : "BLOCKED" },
          }, publication ?? "UNPUBLISHED");
          process.stdout.write(`${JSON.stringify({
            slug: finalState.slug,
            branch: finalState.branch,
            path: finalState.path,
            applied,
            worktreeRemoved: true,
            branchDeleted,
            reason,
            blockers: finalState.blockers,
          }, null, 2)}\n`);
        }
      }
    }
  } else {
    process.stderr.write("Usage: worktree-factory.mjs create <slug> [--root PATH] [--base REF] | audit [--root PATH] | status <slug> [--root PATH] [--base REF] [--settings PATH] [--session ID] [--pane ID] [--tests RESULT] [--lint RESULT] [--strict RESULT] [--diff RESULT] | merge-check <slug> [--root PATH] [--base REF] | cleanup <slug> [--root PATH] [--base REF] [--settings PATH] [--reason TEXT] [--publication CONTAINED] [--apply] [--delete-branch]\n");
    process.exitCode = 2;
  }
}
