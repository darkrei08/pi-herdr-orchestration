#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { discoverTestFiles, readGitList } from "./test-all.mjs";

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
// Runtime dependency markers: the file can load code the static walk cannot see.
const DYNAMIC_IMPORT = /\bimport\s*\(|\brequire\s*\(|\bcreateRequire\b|\bimport\.meta\.resolve\b/;
const SUBPROCESS = /node:child_process|["']child_process["']/;
const STATIC_IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?:[^"'()]*?\s+from\s+)?["']([^"']+)["']/g;
const SOURCE_FILE = /\.(?:mjs|js|ts)$/;

// Conservative change mode: one `git diff` of the working tree against the base
// covers committed, staged and unstaged tracked changes (deletions included),
// and `git ls-files --others` adds untracked files. `--no-renames` reports a
// rename as a deletion plus an addition, so both paths are considered.
export function changedFiles({ base, root = ROOT, git = readGitList } = {}) {
  if (typeof base !== "string" || base.length === 0) throw new Error("--base <ref> is required");
  const diff = git(root, ["diff", "--name-only", "-z", "--no-renames", base]);
  const untracked = git(root, ["ls-files", "-z", "--others", "--exclude-standard"]);
  return [...new Set([...diff, ...untracked].filter((file) => file.length > 0))].sort();
}

function resolveSpecifier(fromFile, specifier, root) {
  if (!specifier.startsWith(".")) return null;
  const target = resolve(root, dirname(fromFile), specifier);
  for (const candidate of [target, `${target}.mjs`, `${target}.js`, `${target}.ts`, join(target, "index.mjs"), join(target, "index.js")]) {
    if (existsSync(candidate)) return candidate.slice(root.length + 1).split(sep).join("/");
  }
  throw new Error(`cannot resolve "${specifier}" from ${fromFile}: inventory incomplete`);
}

function defaultRead(root) {
  return (path) => readFileSync(join(root, path), "utf8");
}

// Transitive static imports of one test file. A file that cannot be read makes
// the inventory incomplete, which is a fail-closed condition, not a silent skip.
export function importedFiles(testFile, { root = ROOT, read = defaultRead(root) } = {}) {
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

// A reached file with a runtime dependency makes its test graph incomplete.
export function hasRuntimeDependency(file, { root = ROOT, read = defaultRead(root) } = {}) {
  if (!SOURCE_FILE.test(file)) return false;
  let source;
  try {
    source = read(file);
  } catch {
    throw new Error(`cannot read ${file}: inventory incomplete`);
  }
  return DYNAMIC_IMPORT.test(source) || SUBPROCESS.test(source);
}

export function fallbackReason(file, { root = ROOT, read = defaultRead(root) } = {}) {
  for (const rule of ALWAYS_FULL) if (rule.pattern.test(file)) return rule.reason;
  if (!SOURCE_FILE.test(file)) return null;
  let source;
  try {
    source = read(file);
  } catch {
    throw new Error(`cannot read ${file}: inventory incomplete`);
  }
  if (DYNAMIC_IMPORT.test(source)) return "dynamic import or require";
  if (SUBPROCESS.test(source)) return "subprocess dependency";
  return null;
}

function fullSelection(file, reason) {
  return { full: true, reasons: [{ file, reason }], selected: [], skipped: [] };
}

export function selectTests({
  base,
  root = ROOT,
  files = changedFiles({ base, root }),
  testFiles = discoverTestFiles({ root }),
  read = defaultRead(root),
} = {}) {
  if (testFiles.length === 0) return fullSelection("(inventory)", "no test files discovered");
  const owners = new Map();
  const runtimeDependent = new Set();
  try {
    for (const testFile of testFiles) {
      const imported = importedFiles(testFile, { root, read });
      for (const file of imported) {
        const list = owners.get(file) ?? [];
        list.push(testFile);
        owners.set(file, list);
      }
      for (const file of imported) {
        if (hasRuntimeDependency(file, { root, read })) {
          runtimeDependent.add(testFile);
          break;
        }
      }
    }
  } catch (error) {
    return fullSelection("(inventory)", error.message);
  }
  const reasons = [];
  const selected = new Set();
  // A test whose graph has a runtime dependency is always selected: the static
  // map cannot prove which code it loads, so it is never treated as complete.
  if (files.length > 0) for (const test of runtimeDependent) selected.add(test);
  for (const file of files) {
    let reason;
    try {
      reason = fallbackReason(file, { root, read });
    } catch (error) {
      return fullSelection(file, error.message);
    }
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
  if (selection.selected.length === 0) {
    lines.push("nothing verified: no test selected; this is not a passing verification");
    return lines.join("\n");
  }
  lines.push(`selected ${selection.selected.length}:`);
  for (const test of selection.selected) lines.push(`  + ${test}`);
  lines.push(`skipped ${selection.skipped.length}:`);
  for (const test of selection.skipped) lines.push(`  - ${test}`);
  lines.push(`run: node --test ${selection.selected.join(" ")}`);
  return lines.join("\n");
}

// Execution mode: run the selection and propagate its exit code. A full-suite
// fallback runs the guarded full suite, never a subset of it.
export function executeSelection({ selection, root = ROOT, spawn = spawnSync } = {}) {
  if (!selection.full && selection.selected.length === 0) return { status: 2, command: null };
  const args = selection.full ? ["scripts/test-all.mjs"] : ["--test", ...selection.selected];
  const result = spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
  return { status: result.status ?? 1, command: [process.execPath, ...args].join(" ") };
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const base = argument("--base") ?? "origin/dev";
    const run = process.argv.includes("--run");
    const files = changedFiles({ base });
    const selection = selectTests({ base, files });
    process.stdout.write(`${formatReport({ files, selection })}\n`);
    if (run) {
      process.exitCode = executeSelection({ selection }).status;
    } else {
      process.exitCode = selection.full || selection.selected.length > 0 ? 0 : 2;
    }
  } catch (error) {
    process.stderr.write(`test-changed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
