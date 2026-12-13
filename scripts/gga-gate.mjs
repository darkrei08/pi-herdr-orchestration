#!/usr/bin/env node
// Candidate-bound GGA gate (#362): deterministic checks, then ONE verifier
// run against the current candidate (mailbox pinned-verifier contract).
// No in-process re-roll: PASS requires that single run to return zero
// blocking findings. Convergence happens across invocations with NEW
// candidate SHAs; the same stable blocking finding on >=3 distinct
// candidate SHAs is STALLED (tracked in the caller-provided --history JSONL
// chain). Receipts bind candidate+base+tree+scope+config+policy+findings
// digest to the tree state the PASS was earned on. They are
// integrity-bound to that tree state only: the caller protects the receipt
// path; receipts are NOT cryptographically signed.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolvePinnedVerifierCommands } from "../skills/pi-herdr-orchestrator/scripts/mailbox.mjs";
import { REVIEW_PROFILE_PATH, buildReviewScope, candidateFileContent, changedPaths, resolveCandidate, sha256, verifyFindings } from "../skills/pi-herdr-orchestrator/scripts/review-contract.mjs";

export const GATE_POLICY_REV = "gga-gate/policy/v2";
export const GATE_STALL_CAP = 3;
export const VERIFIER_TIMEOUT_MS = 900_000;
export const CHECK_TIMEOUT_MS = 900_000;
export const DEFAULT_DETERMINISTIC_CHECKS = Object.freeze([
  { name: "lint", command: "npm", args: ["run", "lint"] },
  { name: "test", command: "npm", args: ["test"] },
]);

function normalizeRules(rules) {
  return [...new Set((Array.isArray(rules) ? rules : []).map(String))].sort();
}

export function gatePolicyRev(policy = {}) {
  return sha256(JSON.stringify({ rev: GATE_POLICY_REV, nonBlockingRules: normalizeRules(policy.nonBlockingRules ?? policy.non_blocking_rules) }));
}

// Stable per-finding identity. mailbox sameFindings is exact whole-array
// JSON equality; mirroring that exactness per finding (path+rule+start+
// end+snippet-hash) avoids the old 10-line bucket guess, which could merge
// distinct findings or split one finding across candidates.
export function stableFindingId(finding) {
  const path = finding?.path ?? finding?.file ?? "";
  const rule = finding?.rule ?? finding?.check ?? "general";
  const start = Number.isSafeInteger(finding?.start_line) ? finding.start_line : Number.isSafeInteger(finding?.line) ? finding.line : null;
  const end = Number.isSafeInteger(finding?.end_line) ? finding.end_line : start;
  const snippetHash = sha256(typeof finding?.snippet === "string" ? finding.snippet : "");
  return `sha256:${sha256([path, rule, start, end, snippetHash].join("|"))}`;
}

function findingPath(finding) {
  return finding?.path ?? finding?.file ?? null;
}

function isArchitectural(finding) {
  const rule = finding?.rule ?? finding?.check ?? "";
  return finding?.architectural === true || String(rule).startsWith("arch");
}

// Fail-closed classification: a finding without a path is malformed and
// blocks (never skipped); introduced findings block regardless of severity
// unless their rule is explicitly listed in policy.nonBlockingRules
// (default: none). Findings on scope-deleted paths are introduced.
export function classifyFindings(findings, scopePaths, { deletedPaths = [], nonBlockingRules = [] } = {}) {
  const scope = scopePaths instanceof Set ? scopePaths : new Set(scopePaths);
  const deleted = deletedPaths instanceof Set ? deletedPaths : new Set(deletedPaths);
  const exempt = new Set(normalizeRules(nonBlockingRules));
  const seen = new Set();
  const entries = [];
  const blockingIds = [];
  let malformed = false;
  for (const finding of Array.isArray(findings) ? findings : []) {
    const path = findingPath(finding);
    const rule = finding?.rule ?? finding?.check ?? "general";
    if (!path || typeof finding !== "object") {
      malformed = true;
      entries.push({ id: `sha256:${sha256(JSON.stringify(finding ?? null))}`, path: null, rule, start_line: null, end_line: null, classification: "malformed", blocking: true });
      continue;
    }
    const id = stableFindingId(finding);
    let classification;
    let blocking = false;
    if (seen.has(id)) {
      classification = "duplicate";
    } else if (exempt.has(String(rule))) {
      classification = scope.has(path) || deleted.has(path) ? "introduced" : "existing-unrelated";
    } else if (isArchitectural(finding)) {
      classification = "architectural";
      blocking = true;
    } else if (scope.has(path) || deleted.has(path)) {
      classification = "introduced";
      blocking = true;
    } else if (finding?.blocking === true || finding?.severity === "blocking") {
      classification = "existing-blocking";
      blocking = true;
    } else {
      classification = "existing-unrelated";
    }
    seen.add(id);
    entries.push({ id, path, rule, start_line: Number.isSafeInteger(finding.start_line) ? finding.start_line : null, end_line: Number.isSafeInteger(finding.end_line) ? finding.end_line : null, classification, blocking });
    if (blocking) blockingIds.push(id);
  }
  return { entries, blockingIds: [...new Set(blockingIds)].sort(), malformed };
}

export function receiptMatches(receipt, expected) {
  if (!receipt || typeof receipt !== "object") return false;
  return receipt.candidateSha === expected.candidateSha
    && receipt.baseSha === expected.baseSha
    && receipt.treeSha === expected.treeSha
    && receipt.scopeDigest === expected.scopeDigest
    && receipt.configDigest === expected.configDigest
    && receipt.policyRev === expected.policyRev
    && typeof receipt.findingsDigest === "string"
    && receipt.findingsDigest === expected.findingsDigest;
}

export function readReceipt(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function writeReceipt(path, receipt) {
  if (path) writeFileSync(path, `${JSON.stringify(receipt, null, 2)}\n`);
}

export function readHistory(path) {
  if (!path || !existsSync(path)) return [];
  const entries = [];
  for (const line of readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean)) {
    const entry = JSON.parse(line);
    if (!entry || typeof entry.candidateSha !== "string" || !Array.isArray(entry.findingIds)) {
      throw new Error(`malformed history line in ${path}`);
    }
    entries.push(entry);
  }
  return entries;
}

function appendHistory(path, candidateSha, findingIds, existing) {
  if (!path || existing.some((entry) => entry.candidateSha === candidateSha)) return;
  appendFileSync(path, `${JSON.stringify({ candidateSha, findingIds })}\n`);
}

// Distinct candidate SHAs per blocking id, current candidate included once.
function stallIds(history, candidateSha, blockingIds) {
  const byId = new Map();
  for (const entry of [...history, { candidateSha, findingIds: blockingIds }]) {
    for (const id of entry.findingIds) {
      const set = byId.get(id) ?? new Set();
      set.add(entry.candidateSha);
      byId.set(id, set);
    }
  }
  return blockingIds.filter((id) => (byId.get(id)?.size ?? 0) >= GATE_STALL_CAP);
}

function gitOut(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: CHECK_TIMEOUT_MS });
  return result.status === 0 ? result.stdout.trim() : null;
}

function baseShaOf(root, candidate) {
  const parents = gitOut(root, ["rev-list", "--parents", "-n", "1", candidate]);
  return parents ? parents.split(/\s+/).slice(1)[0] ?? null : null;
}

// Same formula as mailbox gitCandidateReview: rules + tracked profile only.
function configDigestOf(root, candidate) {
  const rules = candidateFileContent(root, candidate, "AGENTS.md");
  const profile = candidateFileContent(root, candidate, REVIEW_PROFILE_PATH);
  if (rules === null || profile === null) throw new Error("gate config (AGENTS.md / reviewer profile) is absent from candidate");
  return createHash("sha256").update("AGENTS.md\0").update(rules).update(`${REVIEW_PROFILE_PATH}\0`).update(profile).digest("hex");
}

function runCheck(check, root) {
  if (typeof check?.run === "function") return check.run() ?? { status: 1 };
  const result = spawnSync(check.command, check.args ?? [], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: check.timeoutMs ?? CHECK_TIMEOUT_MS });
  return { status: result.status ?? 1, error: result.error ?? null };
}

function findingsDigestOf(path) {
  if (!path || !existsSync(path)) return null;
  return sha256(readFileSync(path));
}

function readFindingsFile(path) {
  if (!path || !existsSync(path)) return { findings: null, reason: "findings file is missing" };
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    const findings = Array.isArray(parsed) ? parsed : parsed?.findings;
    return Array.isArray(findings) ? { findings, reason: null } : { findings: null, reason: "findings file must be a JSON findings array or {findings:[...]}" };
  } catch (error) {
    return { findings: null, reason: `findings file is malformed JSON: ${error.message}` };
  }
}

export function runGate({ root = process.cwd(), candidate, base = null, policy = {}, env = process.env, deterministicChecks = DEFAULT_DETERMINISTIC_CHECKS, verifierCommand = null, verifierTimeoutMs = VERIFIER_TIMEOUT_MS, receiptPath = null, historyPath = null, findingsPath = null } = {}) {
  const commit = resolveCandidate(root, candidate);
  if (!commit) throw new Error("gate candidate must be an immutable commit id");
  const scope = buildReviewScope({ root, candidate: commit });
  const allChanged = changedPaths(root, commit) ?? [];
  const present = new Set(scope.groups.flatMap((group) => group.files.map((file) => file.path)));
  const deletedFiles = allChanged.filter((path) => !present.has(path));
  const binding = {
    candidateSha: commit,
    baseSha: base ?? baseShaOf(root, commit),
    treeSha: gitOut(root, ["rev-parse", `${commit}^{tree}`]),
    scopeDigest: scope.scope_digest,
    configDigest: configDigestOf(root, commit),
    policyRev: gatePolicyRev(policy),
  };
  const findingsAbs = findingsPath ? resolve(root, findingsPath) : null;
  const done = (verdict, exitCode, extra, classifications = [], findingIds = []) => {
    const result = { verdict, exitCode, reused: false, classifications, unresolvedFindingIds: [], requiredDecision: null, ...binding, ...extra };
    writeReceipt(receiptPath, { ...binding, findingsDigest: result.findingsDigest ?? findingsDigestOf(findingsAbs), verdict, classifications, findingIds });
    return result;
  };

  const head = gitOut(root, ["rev-parse", "HEAD"]);
  if (head !== commit) {
    return done("BLOCKED", 2, { reason: "candidate is not checked out at HEAD", requiredDecision: "check out the candidate commit before running the gate" });
  }
  const porcelain = spawnSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8", timeout: CHECK_TIMEOUT_MS });
  if (porcelain.status !== 0 || porcelain.stdout.trim()) {
    return done("BLOCKED", 2, { reason: "dirty candidate: tracked tree is not clean", requiredDecision: "commit or stash candidate changes before running the gate" });
  }

  for (const check of deterministicChecks) {
    const run = runCheck(check, root);
    if (run.error) {
      return done("BLOCKED", 2, { reason: `deterministic check timed out or failed to spawn: ${check.name}`, failedCheck: check.name, requiredDecision: "fix the deterministic check invocation" });
    }
    if (run.status !== 0) {
      return done("FAIL", 1, { failedCheck: check.name });
    }
  }

  const prior = receiptPath && existsSync(receiptPath) ? readReceipt(receiptPath) : null;
  const preDigest = findingsDigestOf(findingsAbs);
  if (prior?.verdict === "PASS" && receiptMatches(prior, { ...binding, findingsDigest: preDigest })) {
    return { verdict: "PASS", exitCode: 0, reused: true, classifications: prior.classifications ?? [], unresolvedFindingIds: [], requiredDecision: null, findingsDigest: preDigest, ...binding };
  }

  const command = verifierCommand ?? resolvePinnedVerifierCommands(env).gga;
  if (!command) {
    return done("BLOCKED", 2, { requiredDecision: "pin a GGA verifier (ORCH_GGA_VERIFY_COMMAND)", reason: "no pinned verifier command" });
  }

  let history = [];
  try {
    history = readHistory(historyPath);
  } catch (error) {
    return done("BLOCKED", 2, { reason: error.message, requiredDecision: "fix the history chain file" });
  }

  // Mailbox contract, mirrored: pinned command, ["run","--ci","--no-cache"],
  // 900s timeout. The verifier's findings arrive via the --findings file
  // (GGA_GATE_FINDINGS), never invented from verifier stdout.
  const run = spawnSync(command, ["run", "--ci", "--no-cache"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: verifierTimeoutMs,
    env: { ...process.env, ...env, GGA_GATE_CANDIDATE: commit, GGA_GATE_SCOPE_DIGEST: binding.scopeDigest, GGA_GATE_FINDINGS: findingsAbs ?? "" },
  });
  const postDigest = findingsDigestOf(findingsAbs);
  const read = readFindingsFile(findingsAbs);
  const findings = read.findings ?? [];
  const normalized = findings.map((finding) => (finding && typeof finding === "object" && !finding.path && finding.file ? { ...finding, path: finding.file } : finding));
  const { entries, blockingIds, malformed } = classifyFindings(normalized, present, { deletedPaths: deletedFiles, nonBlockingRules: policy.nonBlockingRules ?? policy.non_blocking_rules });
  const allIds = [...new Set(entries.map((entry) => entry.id))].sort();

  if (run.error || run.status !== 0) {
    return done("BLOCKED", 2, { reason: run.error ? `verifier timed out or failed to spawn: ${run.error.message}` : `verifier exited non-zero (${run.status})`, requiredDecision: "fix the verifier/provider verdict; findings are classified for reporting only", unresolvedFindingIds: blockingIds, findingsDigest: postDigest }, entries, allIds);
  }
  // Deleted-path findings cannot be snippet-verified against the candidate
  // (the file is absent by definition); every other finding is verified.
  const verifiable = normalized.filter((finding) => findingPath(finding) && !deletedFiles.includes(findingPath(finding)));
  const verified = verifyFindings(root, commit, verifiable);
  if (malformed || verified.status !== "verified") {
    const reason = malformed ? "malformed finding without path" : verified.reason;
    return done("BLOCKED", 2, { reason, requiredDecision: "produce verifiable findings bound to the candidate tree", unresolvedFindingIds: blockingIds, findingsDigest: postDigest }, entries, allIds);
  }
  if (read.findings === null) {
    return done("BLOCKED", 2, { reason: read.reason, requiredDecision: "produce the --findings evidence file", findingsDigest: postDigest }, entries, allIds);
  }

  if (blockingIds.length === 0) {
    return done("PASS", 0, { findingsDigest: postDigest }, entries, allIds);
  }

  appendHistory(historyPath, commit, blockingIds, history);
  const stalled = stallIds(history, commit, blockingIds);
  if (stalled.length > 0) {
    return done("STALLED", 2, { unresolvedFindingIds: stalled, requiredDecision: "operator decision: same blocking finding across 3 distinct candidates", findingsDigest: postDigest }, entries, allIds);
  }
  return done("FAIL", 1, { unresolvedFindingIds: blockingIds, requiredDecision: "fix the blocking findings and commit a new candidate", findingsDigest: postDigest }, entries, allIds);
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), policy: {} };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const key = flag.replace(/^--/, "");
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for ${flag}`);
    if (key === "candidate") opts.candidate = value;
    else if (key === "root") opts.root = resolve(value);
    else if (key === "base") opts.base = value;
    else if (key === "receipt") opts.receiptPath = value;
    else if (key === "history") opts.historyPath = value;
    else if (key === "findings") opts.findingsPath = value;
    else if (key === "policy") opts.policy = JSON.parse(readFileSync(resolve(value), "utf8"));
    else throw new Error(`unknown option --${key}`);
  }
  return opts;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    opts.candidate ??= gitOut(opts.root, ["rev-parse", "HEAD"]) ?? undefined;
    if (!opts.candidate) throw new Error("--candidate is required");
    const result = runGate(opts);
    if (result.verdict === "STALLED") {
      process.stdout.write(`STALLED unresolved=${result.unresolvedFindingIds.join(",")} requiredDecision=${result.requiredDecision}\n`);
    } else if (result.reason) {
      process.stdout.write(`${result.verdict} candidate=${result.candidateSha} reason=${result.reason}\n`);
    } else {
      process.stdout.write(`${result.verdict} candidate=${result.candidateSha} scope=${result.scopeDigest}\n`);
    }
    process.exitCode = result.exitCode;
  } catch (error) {
    process.stderr.write(`gga-gate: ${error.message}\n`);
    process.exitCode = 2;
  }
}
