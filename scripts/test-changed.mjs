#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { discoverTestFiles, readGitList, TEST_GLOB } from "./test-all.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Fail-closed triggers: any of these makes a static import map unable to prove
// which tests a change can break, so the caller must run the full suite.
const ALWAYS_FULL = [
  { pattern: /^package(-lock)?\.json$/, reason: "package manifest" },
  { pattern: /^\.github\//, reason: "CI workflow" },
  { pattern: /^scripts\/test-count-baseline\.json$/, reason: "test baseline" },
  { pattern: /(^|\/)tsconfig.*\.json$/, reason: "build configuration" },
  { pattern: /(^|\/)(fixtures?|testdata)\//, reason: "fixture" },
];
const DYNAMIC_IMPORT = /\bimport\s*\(|\brequire\s*\(/;
const SUBPROCESS = /node:child_process|["']child_process["']/;
const STATIC_IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?:[^"'()]*?\s+from\s+)?["']([^"']+)["']/g;

export function changedFiles({ base, root = ROOT, git = readGitList } = {}) {
  if (typeof base !== "string" || base.length === 0) throw new Error("--base <ref> is required");
  const diff = git(root, ["diff", "--name-only", "-z", "--diff-filter=ACMR", `${base}...HEAD`]);
  const untracked = git(root, ["ls-files", "-z", "--others", "--exclude-standard"]);
  return [...new Set([...diff, ...untracked].filter((file) => file.length > 0 && !file.endsWith(".jsonl")))].sort();
}

function resolveSpecifier(fromFile, specifier, root) {
  if (!specifier.startsWith(".")) return null;
  const target = resolve(root, dirname(fromFile), specifier);
  for (const candidate of [target, `${target}.mjs`, `${target}.js`, `${target}.ts`, join(target, "index.mjs"), join(target, "index.js")]) {
    if (existsSync(candidate)) return candidate.slice(root.length + 1).split(sep).join("/");
  }
  return null;
}

// Transitive static imports of one test file. A file that cannot be read makes
// the inventory incomplete, which is a fail-closed condition, not a silent skip.
export function importedFiles(testFile, { root = ROOT, read = (path) => readFileSync(join(root, path), "utf8") } = {}) {
  const seen = new Set();
  const queue = [testFile];
  while (queue.length > 0) {
    const current = queue.pop();
    if (seen.has(current)) continue;
    seen.add(current);
    let source;
    try {
      source = read(current);
    } catch {
      throw new Error(`cannot read ${current}: inventory incomplete`);
    }
    for (const match of source.matchAll(STATIC_IMPORT)) {
      const resolved = resolveSpecifier(current, match[1], root);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return seen;
}

export function fallbackReason(file, { root = ROOT, read = (path) => readFileSync(join(root, path), "utf8") } = {}) {
  for (const rule of ALWAYS_FULL) if (rule.pattern.test(file)) return rule.reason;
  if (!file.endsWith(".mjs") && !file.endsWith(".js")) return null;
  const source = read(file);
  if (DYNAMIC_IMPORT.test(source)) return "dynamic import or require";
  if (SUBPROCESS.test(source)) return "subprocess dependency";
  return null;
}

export function selectTests({
  base,
  root = ROOT,
  files = changedFiles({ base, root }),
  testFiles = discoverTestFiles({ root }),
  read = (path) => readFileSync(join(root, path), "utf8"),
} = {}) {
  if (testFiles.length === 0) return { full: true, reasons: [{ file: "(inventory)", reason: "no test files discovered" }], selected: [], skipped: [] };
  let owners;
  try {
    owners = new Map();
    for (const testFile of testFiles) {
      for (const imported of importedFiles(testFile, { root, read })) {
        const list = owners.get(imported) ?? [];
        list.push(testFile);
        owners.set(imported, list);
      }
    }
  } catch (error) {
    return { full: true, reasons: [{ file: "(inventory)", reason: error.message }], selected: [], skipped: [] };
  }
  const reasons = [];
  const selected = new Set();
  for (const file of files) {
    const reason = fallbackReason(file, { root, read });
    if (reason) {
      reasons.push({ file, reason });
      continue;
    }
    const tests = owners.get(file) ?? [];
    if (tests.length === 0) {
      reasons.push({ file, reason: "unmapped: no test imports it" });
      continue;
    }
    for (const test of tests) selected.add(test);
  }
  const ordered = [...selected].sort();
  const skipped = testFiles.filter((test) => !selected.has(test));
  return { full: reasons.length > 0, reasons, selected: ordered, skipped };
}

export function formatReport({ files, selection }) {
  const lines = [`test-changed: ${files.length} changed file(s)`];
  for (const { file, reason } of selection.reasons) lines.push(`fallback: ${file} (${reason})`);
  if (selection.full) {
    lines.push(`full suite required: ${selection.reasons.length} reason(s); run "npm test"`);
    return lines.join("\n");
  }
  lines.push(`selected ${selection.selected.length}:`);
  for (const test of selection.selected) lines.push(`  + ${test}`);
  lines.push(`skipped ${selection.skipped.length}:`);
  for (const test of selection.skipped) lines.push(`  - ${test}`);
  lines.push(`run: node --test ${selection.selected.join(" ")}`);
  return lines.join("\n");
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const base = argument("--base") ?? "origin/dev";
    const files = changedFiles({ base });
    const report = formatReport({ files, selection: selectTests({ base, files }) });
    process.stdout.write(`${report}\n`);
    process.exitCode = 0;
  } catch (error) {
    process.stderr.write(`test-changed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
