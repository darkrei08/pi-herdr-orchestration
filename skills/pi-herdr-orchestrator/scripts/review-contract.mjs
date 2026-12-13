#!/usr/bin/env node
// Bounded, hashed review scope contract.
// Emits a deterministic file grouping of a candidate's changed files before
// Guardian Angel runs, so a review can never exceed the declared bounds and
// its scope digest can be re-derived from the immutable candidate tree.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const SCOPE_SCHEMA = "pi-herdr-orchestration/review-scope/v1";
export const REVIEW_PROFILE_PATH = "skills/pi-herdr-orchestrator/reviewer-profile.gga";
export const DEFAULT_RULES_FILE = "AGENTS.md";
export const DEFAULT_MAX_FILES_PER_GROUP = 40;
export const DEFAULT_TOKEN_BUDGET = 4000;
export const TOKEN_ESTIMATOR = "bytes/4";

const GIT_MAX_BUFFER = 64 * 1024 * 1024;

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

// Deterministic token estimate: code averages about four UTF-8 bytes per
// token, so the bound stays reproducible across machines and models.
export function estimateTokens(text) {
  const bytes = typeof text === "string" ? Buffer.byteLength(text, "utf8") : text.length;
  return Math.ceil(bytes / 4);
}

export function parseProfile(text) {
  const values = {};
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/^([A-Z0-9_]+)="(.*)"$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function positiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function git(root, args, { binary = false } = {}) {
  return spawnSync("git", args, {
    cwd: root,
    encoding: binary ? null : "utf8",
    maxBuffer: GIT_MAX_BUFFER,
  });
}

export function resolveCandidate(root, candidate) {
  const resolved = git(root, ["rev-parse", "--verify", `${candidate}^{commit}`]);
  if (resolved.status !== 0) return null;
  const commit = resolved.stdout.trim();
  return candidate === commit ? commit : null;
}

function isUnsafePath(path) {
  return typeof path !== "string" || path.length === 0 || path.startsWith("/") || path.split(/[\\/]+/).includes("..");
}

export function changedPaths(root, candidate) {
  const commit = resolveCandidate(root, candidate);
  if (!commit) return null;
  const parents = git(root, ["rev-list", "--parents", "-n", "1", commit]);
  if (parents.status !== 0) return null;
  const parentIds = parents.stdout.trim().split(/\s+/).slice(1);
  const commands = parentIds.length
    ? parentIds.map((parent) => ["diff", "--name-only", "-z", parent, commit])
    : [["diff-tree", "--root", "--no-commit-id", "--name-only", "-z", "-r", commit]];
  const paths = [];
  for (const args of commands) {
    const result = git(root, args);
    if (result.status !== 0) return null;
    paths.push(...result.stdout.split("\0").filter(Boolean));
  }
  return [...new Set(paths)].sort();
}

// Full-candidate diff inventory (#360 D1): every path changed between the
// pinned baseCommit and the candidate. Distinct from changedPaths, which
// measures only parent(s)..candidate (tip-commit / commit-level scope).
// Returns null when either side is not an immutable commit in root.
export function changedPathsBetween(root, baseCommit, candidate) {
  const base = resolveCandidate(root, baseCommit);
  const commit = resolveCandidate(root, candidate);
  if (!base || !commit) return null;
  const ancestor = git(root, ["merge-base", "--is-ancestor", base, commit]);
  if (ancestor.status !== 0) return null;
  const result = git(root, ["diff", "--name-only", "-z", base, commit]);
  if (result.status !== 0) return null;
  return [...new Set(result.stdout.split("\0").filter(Boolean))].sort();
}

// Integration-gate contract (#360 D1, ADR-003): the reviewed set must cover
// EVERY path in baseCommit..candidate, not only the tip commit. Mailbox READY
// attestation stays commit-level (parent..candidate, unchanged); this check
// is the whole-branch/merge-gate property a multi-commit candidate must pass
// before integration. A missing baseCommit or reviewed set fails closed.
export function fullCandidateCoverage({ baseCommit, candidate, dir, root, fileHashes, deletedFiles, reviewedPaths } = {}) {
  const repoRoot = root ?? dir ?? process.cwd();
  const blocked = (reason, changedPaths = [], uncoveredPaths = []) => ({
    status: "blocked", reason, baseCommit: baseCommit ?? null, candidate: candidate ?? null, changedPaths, uncoveredPaths,
  });
  if (!baseCommit) return blocked("full-candidate coverage requires a pinned baseCommit stamp; re-bind the task or supply baseCommit");
  const changedPaths = changedPathsBetween(repoRoot, baseCommit, candidate);
  if (changedPaths === null) {
    return blocked(`full-candidate diff ${baseCommit}..${candidate} is unavailable: baseCommit and candidate must be immutable commits in the repository, with baseCommit an ancestor of candidate`);
  }
  let reviewed = null;
  if (reviewedPaths !== undefined) reviewed = [...reviewedPaths];
  else if (fileHashes !== undefined || deletedFiles !== undefined) {
    reviewed = [...Object.keys(fileHashes ?? {}), ...(deletedFiles ?? []).map((item) => item.path)];
  }
  if (reviewed === null) {
    return blocked("full-candidate coverage requires a reviewed-path set (fileHashes/deletedFiles or reviewedPaths); no coverage was supplied", changedPaths, changedPaths);
  }
  const reviewedSet = new Set(reviewed);
  const uncoveredPaths = changedPaths.filter((path) => !reviewedSet.has(path));
  if (uncoveredPaths.length) {
    return blocked(`full-candidate coverage incomplete: ${uncoveredPaths.join(", ")} changed between baseCommit and candidate but were not reviewed`, changedPaths, uncoveredPaths);
  }
  // Hash-bound mode (fileHashes/deletedFiles, not bare reviewedPaths):
  // recompute every supplied hash from the candidate tree, mirroring
  // mailbox gitCandidateReview — present files by SHA-256 of contents,
  // deletions by SHA-256 of the base..candidate diff. Any mismatch,
  // malformed hash, or absent content fails closed.
  if (reviewedPaths === undefined) {
    for (const [path, expected] of Object.entries(fileHashes ?? {})) {
      if (isUnsafePath(path) || !/^[0-9a-f]{64}$/.test(expected ?? "")) {
        return blocked(`full-candidate file hash evidence is malformed: ${path}`, changedPaths, uncoveredPaths);
      }
      const content = candidateFileContent(repoRoot, candidate, path);
      if (content === null) {
        return blocked(`full-candidate file hash cannot be verified, file is absent from candidate: ${path}`, changedPaths, uncoveredPaths);
      }
      if (sha256(content) !== expected) {
        return blocked(`full-candidate file hash mismatch: ${path}`, changedPaths, uncoveredPaths);
      }
    }
    for (const item of deletedFiles ?? []) {
      const path = typeof item === "string" ? item : item?.path;
      const expected = typeof item === "string" ? null : item?.diff_hash;
      if (isUnsafePath(path) || !/^[0-9a-f]{64}$/.test(expected ?? "")) {
        return blocked(`full-candidate deletion evidence is malformed: ${path ?? "unknown"}`, changedPaths, uncoveredPaths);
      }
      if (candidateFileContent(repoRoot, candidate, path) !== null) {
        return blocked(`full-candidate deletion is not present in the candidate tree: ${path}`, changedPaths, uncoveredPaths);
      }
      const deletion = git(repoRoot, ["diff", "--binary", baseCommit, candidate, "--", path], { binary: true });
      if (deletion.status !== 0 || !deletion.stdout?.length || sha256(deletion.stdout) !== expected) {
        return blocked(`full-candidate deletion evidence does not match the base..candidate change: ${path}`, changedPaths, uncoveredPaths);
      }
    }
  }
  return { status: "verified", reason: "reviewed set covers every path changed between baseCommit and candidate", baseCommit, candidate, changedPaths, uncoveredPaths: [] };
}

export function candidateFileContent(root, candidate, path) {
  const commit = resolveCandidate(root, candidate);
  if (!commit || isUnsafePath(path)) return null;
  const result = git(root, ["show", `${commit}:${path}`], { binary: true });
  return result.status === 0 ? result.stdout : null;
}

export function candidateFileLines(root, candidate, path) {
  const content = candidateFileContent(root, candidate, path);
  return content === null ? null : content.toString("utf8").split(/\r?\n/);
}

export function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function scopeDigest(scope) {
  const { scope_digest, ...rest } = scope;
  return sha256(stableStringify(rest));
}

export function buildReviewScope({ root, candidate, maxFilesPerGroup, tokenBudget, profilePath = REVIEW_PROFILE_PATH, rulesFile } = {}) {
  const commit = resolveCandidate(root, candidate);
  if (!commit) throw new Error("review candidate must be an immutable commit id");
  const profileContent = candidateFileContent(root, commit, profilePath);
  if (profileContent === null) throw new Error("review profile is absent from candidate");
  const profile = parseProfile(profileContent.toString("utf8"));
  const effectiveRulesFile = rulesFile ?? profile.RULES_FILE ?? DEFAULT_RULES_FILE;
  const rulesContent = candidateFileContent(root, commit, effectiveRulesFile);
  if (rulesContent === null) throw new Error("review rules file is absent from candidate");
  const effectiveMax = positiveInt(maxFilesPerGroup ?? profile.MAX_FILES_PER_GROUP, DEFAULT_MAX_FILES_PER_GROUP);
  const effectiveBudget = positiveInt(tokenBudget ?? profile.TOKEN_BUDGET, DEFAULT_TOKEN_BUDGET);
  const paths = changedPaths(root, commit);
  if (paths === null) throw new Error("candidate changed-file inventory is unavailable");
  const rulesText = rulesContent.toString("utf8");
  const rulesSha256 = sha256(rulesContent);
  const files = [];
  for (const path of paths) {
    const content = candidateFileContent(root, commit, path);
    // NOTE: deletions carry no content here; they stay bound by the
    // deleted_files attestation on the review evidence.
    if (content === null) continue;
    files.push({
      path,
      sha256: sha256(content),
      tokens: estimateTokens(content),
      rules_sha256: rulesSha256,
    });
  }
  const groups = [];
  let current = null;
  for (const file of files) {
    if (!current || current.files.length >= effectiveMax || current.tokens + file.tokens > effectiveBudget) {
      if (current) groups.push(current);
      current = { id: `group-${groups.length + 1}`, files: [], files_count: 0, tokens: 0 };
    }
    current.files.push(file);
    current.files_count = current.files.length;
    current.tokens += file.tokens;
  }
  if (current) groups.push(current);
  const scope = {
    schema: SCOPE_SCHEMA,
    candidate: commit,
    profile: { file: profilePath, sha256: sha256(profileContent) },
    rules: { file: effectiveRulesFile, sha256: rulesSha256, text: rulesText },
    config: { max_files_per_group: effectiveMax, token_budget: effectiveBudget, token_estimator: TOKEN_ESTIMATOR },
    groups,
  };
  scope.scope_digest = scopeDigest(scope);
  return scope;
}

export function verifyFinding(root, candidate, finding) {
  if (!finding || typeof finding !== "object") {
    return { status: "blocked", reason: "review finding is malformed" };
  }
  if (isUnsafePath(finding.path)) {
    return { status: "blocked", reason: "review finding path is not repository-relative" };
  }
  if (!Number.isInteger(finding.start_line) || !Number.isInteger(finding.end_line)
    || finding.start_line < 1 || finding.end_line < finding.start_line) {
    return { status: "blocked", reason: "review finding line range is invalid" };
  }
  if (typeof finding.snippet !== "string" || finding.snippet.length === 0) {
    return { status: "blocked", reason: "review finding has no quoted snippet; ambiguous match rejected" };
  }
  const lines = candidateFileLines(root, candidate, finding.path);
  if (lines === null) {
    return { status: "blocked", reason: `review finding file is absent from candidate: ${finding.path}` };
  }
  if (finding.end_line > lines.length) {
    return { status: "blocked", reason: `review finding range exceeds the candidate file: ${finding.path}` };
  }
  const expectedSpan = finding.end_line - finding.start_line + 1;
  if (finding.snippet.split("\n").length !== expectedSpan) {
    return { status: "blocked", reason: `review finding snippet span is ambiguous for the declared range: ${finding.path}` };
  }
  const actual = lines.slice(finding.start_line - 1, finding.end_line).join("\n");
  if (actual !== finding.snippet) {
    return { status: "blocked", reason: `review finding snippet does not match the candidate lines: ${finding.path}` };
  }
  return { status: "verified", reason: `finding verified at ${finding.path}:${finding.start_line}-${finding.end_line}` };
}

export function verifyFindings(root, candidate, findings) {
  if (findings === undefined) return { status: "verified", reason: "no review findings to verify" };
  if (!Array.isArray(findings)) {
    return { status: "blocked", reason: "review findings must be an array" };
  }
  for (const finding of findings) {
    const result = verifyFinding(root, candidate, finding);
    if (result.status !== "verified") return result;
  }
  return { status: "verified", reason: "all review findings verified against the candidate tree" };
}

function parseArgs(argv) {
  const opts = { root: process.cwd() };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "");
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for ${argv[i - 1]}`);
    if (key === "candidate") opts.candidate = value;
    else if (key === "root") opts.root = value;
    else if (key === "max-files-per-group") opts.maxFilesPerGroup = Number(value);
    else if (key === "token-budget") opts.tokenBudget = Number(value);
    else if (key === "out") opts.out = value;
    else throw new Error(`unknown option --${key}`);
  }
  return opts;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (!opts.candidate) throw new Error("--candidate is required");
    const scope = buildReviewScope(opts);
    const json = `${JSON.stringify(scope, null, 2)}\n`;
    if (opts.out) writeFileSync(opts.out, json);
    else process.stdout.write(json);
  } catch (error) {
    console.error(error.message);
    process.exit(2);
  }
}
