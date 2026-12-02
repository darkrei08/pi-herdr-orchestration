#!/usr/bin/env node
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bootstrapBaselineFailure, isBootstrapBaseline, readBootstrapBaseline } from "./first-session-bootstrap.mjs";
import { canonicalPath } from "./worktree-factory.mjs";

const initScript = join(dirname(fileURLToPath(import.meta.url)), "..", "skills", "pi-herdr-orchestrator", "scripts", "init-repository.mjs");

function gitOutput(directory, args) {
  const result = spawnSync("git", ["-C", directory, ...args], { encoding: "utf8" });
  return result.error || result.status !== 0 ? null : result.stdout.trim();
}

function repositoryIdentity(directory) {
  const commonDir = gitOutput(directory, ["rev-parse", "--git-common-dir"]);
  return commonDir ? canonicalPath(resolve(directory, commonDir)) : canonicalPath(directory);
}



export function discoverRepositories(parent) {
  const root = resolve(parent);
  const repositories = new Map();
  const visit = (directory) => {
    if (existsSync(join(directory, ".git"))) {
      const identity = repositoryIdentity(directory);
      const candidate = { directory, ...readBootstrapBaseline(directory) };
      const existing = repositories.get(identity) ?? [];
      existing.push(candidate);
      repositories.set(identity, existing);
      return;
    }
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === ".git" || entry.name === ".worktrees" || entry.name === "node_modules") continue;
      visit(join(directory, entry.name));
    }
  };
  visit(root);
  const selected = [];
  for (const checkouts of repositories.values()) {
    const canonical = checkouts.find((candidate) => isBootstrapBaseline(candidate) && candidate.branch)
      ?? checkouts.find((candidate) => isBootstrapBaseline(candidate));
    if (canonical) {
      selected.push(canonical.directory);
      continue;
    }
    for (const candidate of checkouts) {
      console.log(`SKIPPED: ${candidate.directory} - ${bootstrapBaselineFailure(candidate)}`);
    }
  }
  return selected.sort();
}

export function buildInitArgs(repository, { apply = false, bootstrap = false } = {}) {
  return [
    ...(apply ? ["--apply"] : []),
    ...(bootstrap ? ["--bootstrap"] : []),
    "--dir", repository,
  ];
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Usage: node scripts/init-repositories.mjs [--apply] [--bootstrap] --parent <directory>");
    return;
  }
  const parentIndex = args.indexOf("--parent");
  if (parentIndex === -1 || !args[parentIndex + 1]) throw new Error("--parent is required");
  const parent = resolve(args[parentIndex + 1]);
  const apply = args.includes("--apply");
  const bootstrap = args.includes("--bootstrap");
  const repositories = discoverRepositories(parent);
  console.log(`${apply ? "APPLY" : "PLAN"}: ${repositories.length} repositories under ${parent}`);
  let failures = 0;
  for (const repository of repositories) {
    const child = spawnSync(process.execPath, [initScript, ...buildInitArgs(repository, { apply, bootstrap })], {
      cwd: repository,
      stdio: "inherit",
    });
    if (child.error || child.status !== 0) failures += 1;
  }
  if (failures > 0) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`BLOCKED: ${error.message}`);
    process.exitCode = 1;
  }
}
