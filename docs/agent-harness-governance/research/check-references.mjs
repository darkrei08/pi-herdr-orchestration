#!/usr/bin/env node
// Broken-reference scan for research/index.md s3 (report index).
// Usage: node docs/agent-harness-governance/research/check-references.mjs --worktrees-root <path>
// For every AVAILABLE row: report file must exist in its worktree AND at the cited
// commit (`git cat-file -e <sha>:<path>`), and worktree HEAD/branch must match the row.
// PENDING rows: HEAD/branch checked, and the absence of any eahg-<n>-*.md report verified.
// Exits 1 if any AVAILABLE row fails.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const argv = process.argv.slice(2);
const rootArg = argv[argv.indexOf("--worktrees-root") + 1];
if (!argv.includes("--worktrees-root") || !rootArg) {
  console.error("usage: check-references.mjs --worktrees-root <path>");
  process.exit(1);
}
const worktrees = resolve(rootArg);
const indexPath = join(dirname(fileURLToPath(import.meta.url)), "index.md");

function git(wtPath, ...args) {
  return execFileSync("git", ["-C", wtPath, ...args], { encoding: "utf8" }).trim();
}

let ok = 0;
let fail = 0;
let pending = 0;
for (const line of readFileSync(indexPath, "utf8").split("\n")) {
  if (!/^\| EAHG-/.test(line)) continue;
  const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim().replace(/^`+|`+$/g, ""));
  if (cells.length !== 4) {
    console.log(`FAIL bad row: ${line.slice(0, 80)}`);
    fail += 1;
    continue;
  }
  const [ticket, citedBranch, citedSha, pathCell] = cells;
  if (pathCell === "this directory") continue; // this seed; its own commit cannot cite itself
  const wtName = `eahg-${ticket.split(" ")[0].split("-")[1]}`;
  const wtPath = join(worktrees, wtName);
  const head = git(wtPath, "rev-parse", "HEAD");
  const br = git(wtPath, "branch", "--show-current");
  const matches = head === citedSha && br === citedBranch;
  if (pathCell.includes("PENDING")) {
    pending += 1;
    const slug = `eahg-${ticket.split(" ")[0].split("-")[1]}-`;
    const researchDir = join(wtPath, "docs/agent-harness-governance/research");
    const present = existsSync(researchDir) && readdirSync(researchDir).some((f) => f.startsWith(slug) && f.endsWith(".md"));
    console.log(`${ticket} PENDING head_match=${head === citedSha} branch_match=${br === citedBranch} report_absent=${!present}`);
    if (!matches || present) fail += 1;
    continue;
  }
  let catExit = 0;
  try {
    execFileSync("git", ["-C", wtPath, "cat-file", "-e", `${citedSha}:${pathCell}`], { encoding: "utf8" });
  } catch {
    catExit = 1;
  }
  const wtExists = existsSync(join(wtPath, pathCell));
  const good = matches && catExit === 0 && wtExists;
  console.log(`${ticket} ${good ? "OK" : "FAIL"} cat_exit=${catExit} worktree_exists=${wtExists} head_match=${head === citedSha} branch_match=${br === citedBranch}`);
  if (good) ok += 1; else fail += 1;
}
console.log(`available_ok=${ok} fail=${fail} pending=${pending}`);
process.exit(fail === 0 ? 0 : 1);
