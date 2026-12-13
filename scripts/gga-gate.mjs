#!/usr/bin/env node
// Bounded GGA convergence gate (#362): deterministic checks first, then a
// diff-scoped review (review-contract scope_digest) under the
// loop-supervisor cap min(policy, graph budget, 3). Receipts bind
// candidate+base+scope+config, so a PASS is reused only for the exact tree
// it was earned on. Placement: scripts/ beside lint.mjs/test-all.mjs, the
// existing deterministic entrypoints; it wraps the mailbox pinned-verifier
// mechanism instead of adding a parallel launcher.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { maxRounds } from "../skills/pi-herdr-orchestrator/scripts/loop-supervisor.mjs";
import { resolvePinnedVerifierCommands } from "../skills/pi-herdr-orchestrator/scripts/mailbox.mjs";
import { REVIEW_PROFILE_PATH, buildReviewScope, candidateFileContent, resolveCandidate, sha256 } from "../skills/pi-herdr-orchestrator/scripts/review-contract.mjs";

export const GATE_POLICY_REV = "gga-gate/policy/v1";
export const GATE_HARD_CAP = 3;
export const DEFAULT_DETERMINISTIC_CHECKS = Object.freeze([
  { name: "lint", command: "npm", args: ["run", "lint"] },
  { name: "test", command: "npm", args: ["test"] },
]);

export function gatePolicyRev(policy = {}) {
  return sha256(JSON.stringify({ rev: GATE_POLICY_REV, maxRounds: policy.maxRounds ?? null }));
}

export function gateCap(graph, policy = {}) {
  return Math.min(maxRounds(graph, policy), GATE_HARD_CAP);
}

const LINE_BUCKET = 10;

// Stable across rounds and minor line drift: same path+rule in the same
// 10-line bucket is the same finding (sameFindings semantics, deduped).
export function stableFindingId(finding) {
  const path = finding?.path ?? finding?.file ?? "";
  const rule = finding?.rule ?? finding?.check ?? "general";
  const line = Number.isSafeInteger(finding?.start_line) ? finding.start_line : Number.isSafeInteger(finding?.line) ? finding.line : null;
  const bucket = line === null ? "" : String(Math.floor((line - 1) / LINE_BUCKET));
  return `sha256:${sha256(`${path}|${rule}|${bucket}`)}`;
}

function findingPath(finding) {
  return finding?.path ?? finding?.file ?? null;
}

function findingLine(finding) {
  return Number.isSafeInteger(finding?.start_line) ? finding.start_line : Number.isSafeInteger(finding?.line) ? finding.line : null;
}

function isArchitectural(finding) {
  const rule = finding?.rule ?? finding?.check ?? "";
  return finding?.architectural === true || String(rule).startsWith("arch");
}

function isNonBlockingSeverity(finding) {
  return finding?.blocking === false || ["info", "style", "warning"].includes(finding?.severity);
}

// Classifies raw reviewer findings against the scope. `previousIds` are the
// blocking ids of the prior round: rediscovery is a duplicate, absence is
// resolved. Blocking = introduced + existing-blocking + architectural.
export function classifyFindings(findings, scopePaths, previousIds = []) {
  const previous = new Set(previousIds);
  const scope = scopePaths instanceof Set ? scopePaths : new Set(scopePaths);
  const seen = new Set();
  const entries = [];
  const blockingIds = [];
  for (const finding of Array.isArray(findings) ? findings : []) {
    const path = findingPath(finding);
    if (!path) continue;
    const id = stableFindingId(finding);
    let classification;
    let blocking = false;
    if (seen.has(id)) {
      classification = "duplicate";
    } else if (isArchitectural(finding)) {
      classification = "architectural";
      blocking = true;
    } else if (scope.has(path)) {
      classification = "introduced";
      blocking = !isNonBlockingSeverity(finding);
    } else if (finding?.blocking === true || finding?.severity === "blocking") {
      classification = "existing-blocking";
      blocking = true;
    } else {
      classification = "existing-unrelated";
    }
    seen.add(id);
    entries.push({ id, path, rule: finding?.rule ?? finding?.check ?? "general", line: findingLine(finding), classification });
    if (blocking && !blockingIds.includes(id)) blockingIds.push(id);
  }
  const resolved = [...previous].filter((id) => !blockingIds.includes(id));
  for (const id of resolved) entries.push({ id, path: null, rule: null, line: null, classification: "resolved" });
  const duplicates = entries.filter((entry) => entry.classification === "duplicate").length;
  return { entries, blockingIds, resolvedIds: resolved, duplicateCount: duplicates };
}

export function receiptMatches(receipt, expected) {
  if (!receipt || typeof receipt !== "object") return false;
  return receipt.candidateSha === expected.candidateSha
    && receipt.baseSha === expected.baseSha
    && receipt.scopeDigest === expected.scopeDigest
    && receipt.configDigest === expected.configDigest
    && receipt.policyRev === expected.policyRev;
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

function gitOut(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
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
  const result = spawnSync(check.command, check.args ?? [], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { status: result.status ?? 1 };
}

function parseVerifierOutput(stdout) {
  const text = String(stdout ?? "").trim();
  const candidates = [text, ...text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean).reverse()];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      const findings = Array.isArray(parsed) ? parsed : parsed?.findings;
      if (Array.isArray(findings)) return findings;
    } catch {
      // try the next candidate line
    }
  }
  return null;
}

export function runGate({ root = process.cwd(), candidate, base = null, graph = null, policy = {}, env = process.env, deterministicChecks = DEFAULT_DETERMINISTIC_CHECKS, verifierCommand = null, receiptPath = null } = {}) {
  const commit = resolveCandidate(root, candidate);
  if (!commit) throw new Error("gate candidate must be an immutable commit id");
  const scope = buildReviewScope({ root, candidate: commit });
  const binding = {
    candidateSha: commit,
    baseSha: base ?? baseShaOf(root, commit),
    scopeDigest: scope.scope_digest,
    configDigest: configDigestOf(root, commit),
    policyRev: gatePolicyRev(policy),
  };
  const cap = gateCap(graph, policy);
  const scopePaths = scope.groups.flatMap((group) => group.files.map((file) => file.path));
  const receipt = (verdict, round, findingIds, classifications) => ({ ...binding, round, findingIds, verdict, classifications });

  for (const check of deterministicChecks) {
    if (runCheck(check, root).status !== 0) {
      writeReceipt(receiptPath, receipt("FAIL", 0, [], []));
      return { verdict: "FAIL", exitCode: 1, reused: false, round: 0, failedCheck: check.name, classifications: [], unresolvedFindingIds: [], requiredDecision: null, ...binding };
    }
  }

  const prior = receiptPath && existsSync(receiptPath) ? readReceipt(receiptPath) : null;
  if (prior?.verdict === "PASS" && receiptMatches(prior, binding)) {
    return { verdict: "PASS", exitCode: 0, reused: true, round: prior.round ?? 0, classifications: prior.classifications ?? [], unresolvedFindingIds: [], requiredDecision: null, ...binding };
  }

  const command = verifierCommand ?? resolvePinnedVerifierCommands(env).gga;
  if (!command) {
    writeReceipt(receiptPath, receipt("BLOCKED", 0, [], []));
    return { verdict: "BLOCKED", exitCode: 2, reused: false, round: 0, classifications: [], unresolvedFindingIds: [], requiredDecision: "pin a GGA verifier (ORCH_GGA_VERIFY_COMMAND)", ...binding };
  }

  const seenIds = new Set();
  const classifications = [];
  let previousBlocking = [];
  let unresolved = [];
  for (let round = 1; round <= cap; round++) {
    const focus = classifications.filter((entry) => entry.classification === "introduced" && previousBlocking.includes(entry.id)).map((entry) => entry.id);
    const run = spawnSync(command, ["run", "--ci", "--no-cache"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        ...env,
        GGA_GATE_ROUND: String(round),
        GGA_GATE_CANDIDATE: commit,
        GGA_GATE_SCOPE_DIGEST: binding.scopeDigest,
        GGA_GATE_FOCUS_IDS: round > 1 ? JSON.stringify([...new Set(focus)]) : "",
      },
    });
    const findings = run.status === 0 && !run.error ? parseVerifierOutput(run.stdout) : null;
    if (findings === null) {
      writeReceipt(receiptPath, receipt("BLOCKED", round, [...seenIds].sort(), classifications));
      return { verdict: "BLOCKED", exitCode: 2, reused: false, round, classifications, unresolvedFindingIds: [...seenIds].sort(), requiredDecision: "fix the verifier invocation; no model rotation will chase a PASS", ...binding };
    }
    const { entries, blockingIds } = classifyFindings(findings, scopePaths, previousBlocking);
    for (const entry of entries) {
      if (entry.classification === "duplicate") continue;
      if (seenIds.has(entry.id) && entry.classification !== "resolved") entry.classification = "duplicate";
      classifications.push(entry);
      seenIds.add(entry.id);
    }
    const current = [...new Set(blockingIds)].sort();
    const sameAsPrevious = round > 1 && current.length > 0 && current.every((id) => previousBlocking.includes(id)) && current.length === previousBlocking.length;
    previousBlocking = current;
    unresolved = current;
    if (current.length === 0) {
      writeReceipt(receiptPath, receipt("PASS", round, [...seenIds].sort(), classifications));
      return { verdict: "PASS", exitCode: 0, reused: false, round, classifications, unresolvedFindingIds: [], requiredDecision: null, ...binding };
    }
    if (sameAsPrevious || round === cap) {
      writeReceipt(receiptPath, receipt("STALLED", round, [...seenIds].sort(), classifications));
      return {
        verdict: "STALLED",
        exitCode: 2,
        reused: false,
        round,
        classifications,
        unresolvedFindingIds: unresolved,
        requiredDecision: sameAsPrevious ? "operator decision: same finding rediscovered, no progress" : "operator decision: round cap reached with unresolved findings",
        ...binding,
      };
    }
  }
  return { verdict: "STALLED", exitCode: 2, reused: false, round: cap, classifications, unresolvedFindingIds: unresolved, requiredDecision: "operator decision", ...binding };
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), policy: {} };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "");
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for ${argv[i - 1]}`);
    if (key === "candidate") opts.candidate = value;
    else if (key === "root") opts.root = resolve(value);
    else if (key === "base") opts.base = value;
    else if (key === "receipt") opts.receiptPath = value;
    else if (key === "max-rounds") opts.policy.maxRounds = Number(value);
    else throw new Error(`unknown option --${key}`);
  }
  return opts;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (!opts.candidate) throw new Error("--candidate is required");
    const result = runGate(opts);
    if (result.verdict === "STALLED") {
      process.stdout.write(`STALLED unresolved=${result.unresolvedFindingIds.join(",")} requiredDecision=${result.requiredDecision}\n`);
    } else {
      process.stdout.write(`${result.verdict} candidate=${result.candidateSha} scope=${result.scopeDigest} round=${result.round}\n`);
    }
    process.exitCode = result.exitCode;
  } catch (error) {
    process.stderr.write(`gga-gate: ${error.message}\n`);
    process.exitCode = 2;
  }
}

