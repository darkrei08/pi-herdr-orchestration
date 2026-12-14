#!/usr/bin/env node
// Build EAHG-13 registry JSON from EAHG-05/06 reports in sibling worktrees.
// Usage: node docs/agent-harness-governance/research/build-registry.mjs --worktrees-root <path> [--force]
// --worktrees-root is required (no hard-coded local layout). Existing outputs are
// refused unless --force is passed, so a re-run never silently overwrites local edits.
// Reads (read-only):
//   <root>/eahg-05/docs/agent-harness-governance/research/eahg-05-inventory.md  (s1.3 table)
//   <root>/eahg-06/docs/agent-harness-governance/research/eahg-06-cascades.md   (s8 TSV)
// Writes installed-components.json + extension-dependencies.json next to ../
// No row is invented: every component/edge comes from a parsed report line.
// Owner mapping is restricted to EAHG-01 s2/s3/s4 citations in OWNER_BASIS below;
// anything else is source-string-only or null/BLOCKED_UNVERIFIED.
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "..");
const argv = process.argv.slice(2);
const worktreesArg = argv[argv.indexOf("--worktrees-root") + 1];
if (!argv.includes("--worktrees-root") || !worktreesArg) {
  console.error("usage: build-registry.mjs --worktrees-root <path> [--force]");
  process.exit(1);
}
const worktrees = resolve(worktreesArg);
const force = argv.includes("--force");

function git(wt, ...args) {
  return execFileSync("git", ["-C", join(worktrees, wt), ...args], { encoding: "utf8" }).trim();
}
// Pin each worktree's HEAD on first lookup and reuse it for both the `git show`
// read and the cited evidence, so a sibling advancing mid-run cannot split them.
const HEAD_CACHE = new Map();
const head = (wt) => {
  if (!HEAD_CACHE.has(wt)) HEAD_CACHE.set(wt, git(wt, "rev-parse", "HEAD"));
  return HEAD_CACHE.get(wt);
};
const branch = (wt) => git(wt, "branch", "--show-current");
// Read report text at the cited HEAD commit (not the working tree), so every
// generated row attributes content to a commit that actually contains it.
const readLines = (wt, rel) => execFileSync("git", ["-C", join(worktrees, wt), "show", `${head(wt)}:${rel}`], { encoding: "utf8" }).split("\n");

// name -> [owner_repo, owner_basis citing EAHG-01]
const OWNER_BASIS = {
  "pi-herdr-orchestration": ["darkrei08/pi-herdr-orchestration", "EAHG-01 s2 pinned inventory line 34; s3 capability row (repository orchestration owner)"],
  "pi-model-fit": ["darkrei08/pi-model-fit", "EAHG-01 s2 pinned inventory line 37; s3 capability row (model/effort/budget evidence)"],
  "pi-ext-roles": ["darkrei08/pi-ext-roles", "EAHG-01 s2 pinned inventory line 42 (fork of vekexasia/pi-ext-roles); s3 role-identity row"],
  "pi-extensible-workflows": ["darkrei08/pi-extensible-workflows", "EAHG-01 s2 pinned inventory line 43 (fork of vekexasia/pi-extensible-workflows); s3 workflow-engine row"],
  "gentle-pi": ["Gentleman-Programming/gentle-ai", "EAHG-01 s3 line 97 (owner gentle-ai upstream; consumer npm:gentle-pi); s2 line 45"],
  "gentle-engram": ["Gentleman-Programming/engram", "EAHG-01 s3 line 94 (owner engram upstream; local fork 0 commits); s2 line 44"],
  "pi-omplike-advisor": ["darkrei08/pi-dotenv", "EAHG-01 s4 line 114 (live config registers packages/pi-omplike-advisor) + s3 managed-Pi-config owner pi-dotenv"],
};
const LIFECYCLE = ["INSTALLED", "LOADED", "ENABLED", "INVOKED", "INACTIVE", "DISABLED", "UNKNOWN"];
const clean = (s) => s.trim().replace(/^`+|`+$/g, "").trim();
const report = (ticket, wt, rel, line) => ({ ticket, branch: branch(wt), commit: head(wt), path: rel, ...(line ? { line } : {}) });
const srcReport = (ticket, wt, rel) => ({ ticket, branch: branch(wt), commit: head(wt), path: rel });

function pkgName(source) {
  if (source.startsWith("git:")) {
    const m = source.match(/([^/@]+)(@.*)?$/);
    return m ? m[1] : source;
  }
  if (source.startsWith("npm:")) {
    const m = source.slice(4).match(/^(@[^/]+\/[^@]+|[^@/]+)(@.*)?$/);
    return m ? m[1] : source.slice(4);
  }
  if (source.startsWith("packages/")) return source.split("/").pop();
  return source;
}

function ownerFor(name, source, line) {
  if (OWNER_BASIS[name]) return OWNER_BASIS[name];
  const m = source.match(/^git:github\.com\/([^@]+?)(@.*)?$/);
  if (m) {
    return [m[1], `source-string-only: repository parsed from the git source in EAHG-05 s1.3; not listed in EAHG-01 s2 pinned inventory (lines 34-52). Source line: EAHG-05 line ${line}`];
  }
  return [null, "BLOCKED_UNVERIFIED: npm/local package not listed as owned in EAHG-01 s2/s3; owner not invented. Identity from EAHG-05 s1.3 only"];
}

const REL05 = "docs/agent-harness-governance/research/eahg-05-inventory.md";
const REL06 = "docs/agent-harness-governance/research/eahg-06-cascades.md";
const REL01 = "docs/agent-harness-governance/research/eahg-01-ownership.md";
const ts = new Date().toISOString().slice(0, 19) + "Z";
const GEN = "docs/agent-harness-governance/research/build-registry.mjs";

// --- installed-components.json from EAHG-05 s1.3 ---
const lines05 = readLines("eahg-05", REL05);
const rows = [];
lines05.forEach((line, idx) => {
  if (!/^\| \d+ \|/.test(line)) return;
  const cells = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
  if (cells.length !== 7) throw new Error(`EAHG-05 line ${idx + 1}: expected 7 cells, got ${cells.length}`);
  const [n, srcRaw, version, revision, path, provides, status] = cells;
  const source = srcRaw.replace("**(filtered)**", "").trim().replace(/^`+|`+$/g, "").trim();
  const name = pkgName(source);
  const [ownerRepo, ownerBasis] = ownerFor(name, source, idx + 1);
  const lifecycle = [...new Set(status.match(new RegExp(`\\b(${LIFECYCLE.join("|")})\\b`, "g")))];
  rows.push({
    index: Number(n), name, source, version: clean(version), revision_or_lock: clean(revision),
    path: clean(path), provides, filtered: srcRaw.includes("(filtered)"),
    lifecycle, lifecycle_raw: status, owner_repo: ownerRepo, owner_basis: ownerBasis,
    evidence: report("EAHG-05 (#303)", "eahg-05", REL05, idx + 1),
  });
});
const discrepancies = [];
readLines("eahg-06", REL06).forEach((l, idx) => {
  if (l.includes("Drift since EAHG-05") && l.includes("pi-model-fit") && discrepancies.length === 0) {
    discrepancies.push({
      identity: "pi-model-fit version",
      eahg05_value: rows.find((r) => r.name === "pi-model-fit")?.version ?? null,
      eahg06_value: "0.6.0",
      evidence: report("EAHG-06 (#306)", "eahg-06", REL06, idx + 1),
      note: "Registry keeps the EAHG-05 value (its source); drift is recorded, not resolved here.",
    });
  }
});
const componentsDoc = {
  schema_version: 1, generated_by: GEN, generated_at: ts, ticket: "EAHG-13 (#313)",
  component_count: rows.length,
  source_reports: [srcReport("EAHG-05 (#303)", "eahg-05", REL05), srcReport("EAHG-01 (#301)", "eahg-01", REL01), srcReport("EAHG-06 (#306)", "eahg-06", REL06)],
  components: rows, discrepancies,
};

// --- extension-dependencies.json from EAHG-06 s8 TSV ---
const lines06 = readLines("eahg-06", REL06);
const s8 = lines06.findIndex((l) => l.startsWith("## 8."));
const s9 = lines06.findIndex((l) => l.startsWith("## 9."));
const claimMatch = (lines06[s8 + 2] ?? "").match(/\((\d+)\)/);
const claimed = claimMatch ? Number(claimMatch[1]) : null;
const edges = [];
for (let i = s8; i < s9; i += 1) {
  if ((lines06[i].match(/\t/g) ?? []).length !== 3) continue;
  const [src, cls, tgt, ev] = lines06[i].split("\t").map((c) => c.trim());
  edges.push({ from: src, to: tgt, type: cls, evidence: ev, source_line: i + 1 });
}
const depDiscrepancy = claimed !== null && claimed !== edges.length ? {
  claimed_edge_count: claimed, extracted_edge_count: edges.length, delta: edges.length - claimed,
  evidence: report("EAHG-06 (#306)", "eahg-06", REL06, s8 + 3),
  note: "Report claims 63 edges (s8 line and s11 verdict table); the TSV fence between markers contains 61 lines with exactly 3 tabs. No edge invented to close the gap.",
} : null;
const depsDoc = {
  schema_version: 1, generated_by: GEN, generated_at: ts, ticket: "EAHG-13 (#313)",
  claimed_edge_count: claimed, extracted_edge_count: edges.length, discrepancy: depDiscrepancy,
  source_reports: [srcReport("EAHG-06 (#306)", "eahg-06", REL06)], edges,
};

// Fail before writing anything if a source format changed under us: an empty
// parse must never replace a good registry with an incomplete one.
if (rows.length === 0) throw new Error("no component rows parsed from EAHG-05 s1.3; refusing to write");
if (s8 < 0 || s9 < 0 || claimed === null) throw new Error("EAHG-06 s8 section markers or claimed count not found; refusing to write");
if (edges.length === 0) throw new Error("no edges parsed from EAHG-06 s8 TSV; refusing to write");
for (const f of ["installed-components.json", "extension-dependencies.json"]) {
  const target = join(outDir, f);
  if (existsSync(target) && !force) {
    console.error(`refusing to overwrite existing ${f} (pass --force to regenerate)`);
    process.exit(1);
  }
  if (existsSync(target) && force) {
    // Even --force never clobbers local edits: refuse when the tracked file
    // differs from HEAD (staged or unstaged edits). Commit/stash/revert first.
    const repoRoot = resolve(here, "..", "..", "..");
    const rel = `docs/agent-harness-governance/${f}`;
    let tracked = true;
    try { execFileSync("git", ["-C", repoRoot, "cat-file", "-e", `HEAD:${rel}`], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { tracked = false; }
    if (!tracked) {
      console.error(`refusing --force overwrite of ${f}: existing file is untracked at HEAD (commit it or remove it first)`);
      process.exit(1);
    }
    if (tracked) {
      let dirty = false;
      try { execFileSync("git", ["-C", repoRoot, "diff", "--quiet", "HEAD", "--", rel], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { dirty = true; }
      if (dirty) {
        console.error(`refusing --force overwrite of ${f}: local edits differ from HEAD (commit, stash, or revert first)`);
        process.exit(1);
      }
    }
  }
}
writeFileSync(join(outDir, "installed-components.json"), JSON.stringify(componentsDoc, null, 2) + "\n");
writeFileSync(join(outDir, "extension-dependencies.json"), JSON.stringify(depsDoc, null, 2) + "\n");
console.log(`components=${rows.length} edges=${edges.length} claimed=${claimed} discrepancy=${depDiscrepancy !== null}`);
console.log(`out_dir=${outDir} generated_at=${ts}`);
