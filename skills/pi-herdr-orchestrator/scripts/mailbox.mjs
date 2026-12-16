#!/usr/bin/env node
// Report-back mailbox and orchestration coordination.
// Shared by every linked worktree under <git-common-dir>/orchestrator/<run>/ and never tracked.
// Features borrowed and adapted from fleet architecture (pi-herdsman):
//   - Atomic lock-based file mutations (zero race conditions across panes)
//   - Semantic result & evidence storage (large logs/diffs hashed to files; context remains clean)
//   - Bi-directional ask/reply protocol (workers can query master without hanging)
//   - Status dashboard joining mailbox records with Herdr agent liveness
//   - Preserved uppercase public states with optional derived lowercase lifecycle states
//   - Non-blocking notification dispatch and fail-closed handling for unknown states
import { spawn, spawnSync } from "node:child_process";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { accessSync, appendFileSync, constants, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { delimiter, basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { withLock } from "./lock.mjs";
import { buildReviewScope, changedPaths as reviewChangedPaths, fullCandidateCoverage as reviewFullCandidateCoverage, verifyFindings } from "./review-contract.mjs";
export { changedPathsBetween } from "./review-contract.mjs";
import { canonicalPath, parseWorktreeEntries } from "../../../scripts/worktree-factory.mjs";
import { createPewRunReader } from "./pew-run-reader.mjs";

export const STATES = ["ASSIGNED", "WORKING", "READY", "DEVELOPMENT", "BLOCKED", "FAILED", "CLOSED"];
export const LIFECYCLE_STATES = ["pending", "running", "ready", "blocked", "failed", "closed"];

// A metric the runtime never exposed is unknown, never zero: zero would let a
// run claim it stayed inside a ceiling it never measured.
const UNKNOWN = "unknown";
const RUN_BUDGET_DIMENSIONS = ["agent_launches", "wall_ms", "tokens", "cost_usd"];

export const STATE_TO_LIFECYCLE = Object.freeze({
  ASSIGNED: "pending",
  WORKING: "running",
  READY: "ready",
  DEVELOPMENT: "running",
  BLOCKED: "blocked",
  FAILED: "failed",
  CLOSED: "closed",
});

export function deriveLifecycle(state) {
  if (!state || typeof state !== "string") return "unknown";
  const upper = state.toUpperCase();
  if (STATE_TO_LIFECYCLE[upper]) {
    return STATE_TO_LIFECYCLE[upper];
  }
  const lower = state.toLowerCase();
  if (LIFECYCLE_STATES.includes(lower)) {
    return lower;
  }
  return "unknown";
}

// Talking pane label: derived only from the stored task id and its lifecycle,
// never from caller free text. Upper case keeps the title scannable.
export function paneLabel(task, state) {
  return `${task} ${deriveLifecycle(state).toUpperCase()}`;
}

// Presentation only, called by the orch_report tool after the mailbox write:
// an unknown pane or an absent Herdr warns and returns null, it never fails
// the report that is already persisted.
export function renamePane(pane, label, { run = spawnSync, warn = (message) => process.emitWarning(message) } = {}) {
  const target = String(pane ?? "").trim();
  if (!target) {
    warn(`[ORCH_PANE_LABEL_SKIPPED] no pane identity for label '${label}'; report is still persisted`);
    return null;
  }
  try {
    const result = run("herdr", ["pane", "rename", target, label], { encoding: "utf8" });
    if (result?.error || (result?.status !== null && result?.status !== undefined && result.status !== 0)) {
      const reason = result?.error?.message ?? result?.stderr?.trim() ?? `exit ${result?.status}`;
      warn(`[ORCH_PANE_LABEL_SKIPPED] herdr pane rename ${target} failed: ${reason}; report is still persisted`);
      return null;
    }
    return label;
  } catch (error) {
    warn(`[ORCH_PANE_LABEL_SKIPPED] herdr unavailable: ${error.message}; report is still persisted`);
    return null;
  }
}

const PENDING = new Set(["ASSIGNED", "WORKING"]);
// E1 (invariant 1): an execution is active in these states; a second one for
// the same task must be refused unless it legitimately supersedes (invariant 2).
const ACTIVE_STATES = new Set(["ASSIGNED", "WORKING", "DEVELOPMENT"]);
// PEW journal-terminal states; a WORKING report claiming a terminal run is a
// zombie execution, and a terminal bound run may be superseded. NOTE:
// budget_exhausted is NOT terminal here: PEW resumes it in place under the
// same runId (workflow_resume), so it must keep its binding.
const PEW_TERMINAL_STATES = new Set(["completed", "failed", "stopped", "interrupted", "cancelled"]);
const CHECKS = new Set(["PASS", "FAIL", "BLOCKED", "NOT RUN"]);
const HERDR_AGENT_NAME = /^[a-z][a-z0-9_-]{0,31}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const EVIDENCE_HASH = /^[0-9a-f]{16,64}$/;
const PI_SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const GIT_MAX_BUFFER = 64 * 1024 * 1024;
const REVIEW_PROFILE_PATH = "skills/pi-herdr-orchestrator/reviewer-profile.gga";
const IDENTITY_FIELDS = ["pane", "session"];
//NOTE: "gentle" here names a review-evidence provider: a supervisor-pinned
//external verifier command (ORCH_GENTLE_VERIFY_COMMAND, pinned below) that
//produces a candidate-bound review receipt. It is not gentle-ai subagent
//delegation, which stays outside the supported path (AGENTS.md;
//docs/issue-254-loop-and-lessons-design.md).
const REVIEW_PROVIDERS = new Set(["gga", "gentle"]);
const REVIEW_STATUSES = new Set(["PASS", "FAIL", "BLOCKED", "NOT RUN", "UNVERIFIED"]);
const MEMORY_STATUSES = new Set(["PERSISTED", "BLOCKED", "NOT RUN", "UNVERIFIED"]);
const REVIEW_REF = /^ref:sha256:[0-9a-f]{64}$/;
// E8 guard (invariant 8): the review/memory objects in a developer
// evidence binding may carry ONLY the fields evidencePart emits (the
// allowlist below). Any other key at any nesting level — reviewer
// identity in any spelling, a nested reviewer object, a free session
// field — is unverifiable and BLOCKS instead of being silently dropped
// by evidencePart. The only reviewer link allowed is report_ref/
// report_digest, validated against the stored report artifact in
// validateStoredReviewEvidence (stored layer, never shape-only).
//NOTE: that check proves a separate report artifact exists bound to the
// candidate; reviewer/developer distinctness needs an E3-joined reviewer
// identity; distinctness is now enforced in enforceAdmission for bound
// terminal evidence (see ORCH-03 self-review refusal there).
// Provider-only evidence carrying only allowlisted fields is unaffected.
const EVIDENCE_PART_FIELDS = ["task", "run", "candidate", "provider", "status", "ref", "receipt", "reason", "version", "config_digest", "output_digest", "file_hashes", "deleted_files", "scope_digest", "findings", "report_ref", "report_digest"];
const DELETED_FILE_FIELDS = new Set(["path", "diff_hash"]);
const FINDING_FIELDS = new Set(["path", "start_line", "end_line", "snippet"]);
const ENGRAM_REF = /^engram:[A-Za-z0-9._:-]+$/;

function isPresent(value) {
  return value !== undefined && value !== null && value !== "";
}

function requestId(kind, supplied, payload) {
  if (isPresent(supplied)) return String(supplied);
  return `${kind}:${createHash("sha256").update(JSON.stringify(payload)).digest("hex")}`;
}

function messageWasSeen(prev, id) {
  return id && (prev.message_id === id || (Array.isArray(prev.message_ids) && prev.message_ids.includes(id)));
}

function messageHistory(prev, id) {
  return [...new Set([
    ...(Array.isArray(prev.message_ids) ? prev.message_ids : []),
    prev.message_id,
    id
  ].filter(Boolean))];
}

function normalizeIdentifier(value) {
  return typeof value === "string" ? (value.match(SESSION_UUID)?.[0] ?? value) : value;
}

function normalizeIdentity(source) {
  if (!source || typeof source !== "object") return undefined;
  const identity = {};
  for (const field of IDENTITY_FIELDS) {
    if (isPresent(source[field])) identity[field] = normalizeIdentifier(source[field]);
  }
  return Object.keys(identity).length ? identity : undefined;
}

function liveIdentity(agent) {
  return normalizeIdentity({
    pane: agent?.pane_id ?? agent?.pane,
    session: agent?.agent_session?.value ?? agent?.session,
  });
}

const identityText = (identity) => JSON.stringify(identity ?? {});

function evidencePart(source) {
  if (!source || typeof source !== "object") return undefined;
  const part = {};
  for (const field of EVIDENCE_PART_FIELDS) {
    if (isPresent(source[field])) part[field] = source[field];
  }
  return Object.keys(part).length ? part : undefined;
}

const NO_NESTED_EVIDENCE_FIELDS = new Set();

// Allowlist walk (E8): returns the first key path outside the emitted
// evidence shape, or null. file_hashes keys are paths (their values must
// be scalars), deleted_files/findings items have their own small
// allowlists, and any other nested object may carry no keys at all — so
// a nested reviewer object or a free identity field in any spelling
// blocks here instead of being dropped downstream.
function findDisallowedEvidenceKey(value, allowed, path) {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      const hit = findDisallowedEvidenceKey(item, allowed, `${path}[${index}]`);
      if (hit) return hit;
    }
    return null;
  }
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) return `${path}.${key}`;
    const child = value[key];
    const childPath = `${path}.${key}`;
    let hit = null;
    if (key === "file_hashes" && child && typeof child === "object" && !Array.isArray(child)) {
      for (const [entry, entryValue] of Object.entries(child)) {
        hit = findDisallowedEvidenceKey(entryValue, NO_NESTED_EVIDENCE_FIELDS, `${childPath}.${entry}`);
        if (hit) return hit;
      }
      continue;
    } else if (key === "deleted_files") {
      hit = findDisallowedEvidenceKey(child, DELETED_FILE_FIELDS, childPath);
    } else if (key === "findings") {
      hit = findDisallowedEvidenceKey(child, FINDING_FIELDS, childPath);
    } else {
      hit = findDisallowedEvidenceKey(child, NO_NESTED_EVIDENCE_FIELDS, childPath);
    }
    if (hit) return hit;
  }
  return null;
}

function evidenceAllowlistViolation(source, label) {
  const hit = findDisallowedEvidenceKey(source, new Set(EVIDENCE_PART_FIELDS), label);
  if (!hit) return null;
  return `${hit} is outside the evidence allowlist; reviewer or free identity fields in the developer evidence binding are unverifiable without an E3-joined reviewer report and block instead of being silently dropped`;
}

function evidenceBindingRecord(binding, result, providerVerification) {
  return {
    task: binding?.task ?? null,
    run: binding?.run ?? null,
    candidate: binding?.candidate ?? null,
    review: evidencePart(binding?.review) ?? null,
    memory: evidencePart(binding?.memory) ?? null,
    provider_verification: providerVerification ?? binding?.provider_verification ?? null,
    status: result.status,
    reason: result.reason,
  };
}

// E9 bounded override scopes. The only waivable failure is a
// provider-layer "unverified" result (verifyProviderEvidence) after the
// stored attestation already verified. Identity mismatch, allowlist
// violations, blocked shape/stored results, failing checks and admission
// throws are NEVER waivable. Malformed/absent/expired overrides fail
// closed = current behaviour. A consumed override is persisted on the
// mailbox record (auditable) and its overrideId can never be reused.
// Authorization model (operator decision, ORCH-05 residuals slice):
// supplying a well-formed override IS the explicit act. Any reporter
// able to submit a terminal report can supply one; the boundedness is
// the scope restriction (provider_unverified only), the real-clock
// expiry, the one-shot persisted consumption, and the audit record
// (overrideId, reason, consumedAt) on the mailbox entry. There is no
// second authorization channel by design: acceptance #288 requires
// "an explicit, bounded, auditable" override path with default-deny
// otherwise, which this satisfies structurally.
const OVERRIDE_WAIVABLE_SCOPES = new Set(["provider_unverified"]);

function normalizeOverride(raw, expected) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const reason = typeof raw.reason === "string" ? raw.reason.trim() : "";
  const scope = raw.scope ?? raw.invariant;
  if (!reason || !OVERRIDE_WAIVABLE_SCOPES.has(scope)) return null;
  const expiresAt = raw.expires_at ?? raw.expiresAt;
  const expiresMs = typeof expiresAt === "string" ? Date.parse(expiresAt) : NaN;
  if (!Number.isFinite(expiresMs)) return null;
  if (isPresent(raw.task) && raw.task !== expected.task) return null;
  if (isPresent(raw.run) && raw.run !== expected.run) return null;
  if (isPresent(raw.candidate) && raw.candidate !== expected.candidate) return null;
  if (!isPresent(raw.overrideId)) return null;
  return {
    overrideId: String(raw.overrideId),
    reason,
    scope,
    expires_at: expiresAt,
    expiresMs,
    task: expected.task,
    run: expected.run ?? null,
    candidate: expected.candidate ?? null,
  };
}

function overrideRecord(normalized, nowIso) {
  return {
    overrideId: normalized.overrideId,
    reason: normalized.reason,
    scope: normalized.scope,
    task: normalized.task,
    run: normalized.run,
    candidate: normalized.candidate,
    expires_at: normalized.expires_at,
    consumedAt: nowIso,
  };
}

export function validateEvidenceBinding(binding, expected) {
  if (!binding || typeof binding !== "object") {
    return { status: "unverified", reason: "evidence binding unavailable" };
  }

  const bindingMismatch = identityMismatch(binding, expected ?? {}, "evidence binding");
  if (bindingMismatch) return { status: "blocked", reason: bindingMismatch };

  const review = binding.review;
  const memory = binding.memory;
  if (!review || typeof review !== "object" || !memory || typeof memory !== "object") {
    return { status: "unverified", reason: "review or memory evidence is unavailable" };
  }
  const reviewAllowlistViolation = evidenceAllowlistViolation(review, "review");
  if (reviewAllowlistViolation) return { status: "blocked", reason: reviewAllowlistViolation };
  const memoryAllowlistViolation = evidenceAllowlistViolation(memory, "memory");
  if (memoryAllowlistViolation) return { status: "blocked", reason: memoryAllowlistViolation };
  const reviewMismatch = identityMismatch(review, expected, "review evidence");
  if (reviewMismatch) return { status: "blocked", reason: reviewMismatch };
  if (!REVIEW_PROVIDERS.has(review.provider) || !REVIEW_STATUSES.has(review.status)) {
    return { status: "blocked", reason: "review evidence provider or status is invalid" };
  }
  if (review.status === "PASS" && !REVIEW_REF.test(review.ref ?? "")) {
    return { status: "blocked", reason: "passing review evidence requires a content reference" };
  }
  if (review.status === "PASS" && (!isPresent(review.version) || !isPresent(review.config_digest) || !/^[0-9a-f]{64}$/.test(review.output_digest ?? ""))) {
    return { status: "blocked", reason: "passing review evidence requires reviewer version, configuration digest, and exact provider output digest" };
  }
  if (review.status === "PASS" && (!review.file_hashes || typeof review.file_hashes !== "object" || Array.isArray(review.file_hashes) || Object.values(review.file_hashes).some((hash) => !/^[0-9a-f]{64}$/.test(hash)))) {
    return { status: "blocked", reason: "passing review evidence requires full reviewed file hashes" };
  }
  if (review.status === "PASS" && (!Array.isArray(review.deleted_files ?? []) || (review.deleted_files ?? []).some((item) => !item || typeof item.path !== "string" || !/^[0-9a-f]{64}$/.test(item.diff_hash)))) {
    return { status: "blocked", reason: "passing review evidence requires full reviewed deletion hashes" };
  }
  const hasScopeDigest = isPresent(review.scope_digest);
  const hasFindings = isPresent(review.findings);
  if (review.status === "PASS" && hasScopeDigest !== hasFindings) {
    return { status: "blocked", reason: "passing review evidence requires both a review scope digest and a findings array" };
  }
  if (review.status === "PASS" && hasScopeDigest && !/^[0-9a-f]{64}$/.test(review.scope_digest)) {
    return { status: "blocked", reason: "passing review evidence requires a valid bounded review scope digest" };
  }
  if (review.status === "PASS" && hasFindings && !Array.isArray(review.findings)) {
    return { status: "blocked", reason: "passing review evidence requires a review findings array" };
  }
  if (memory.provider !== "engram" || !MEMORY_STATUSES.has(memory.status)) {
    return { status: "blocked", reason: "memory evidence provider or status is invalid" };
  }
  const memoryMismatch = identityMismatch(memory, expected, "memory evidence");
  if (memoryMismatch) return { status: "blocked", reason: memoryMismatch };
  if (memory.status === "PERSISTED" && !ENGRAM_REF.test(memory.ref ?? "")) {
    return { status: "blocked", reason: "persisted memory evidence requires an Engram observation reference" };
  }
  if (memory.status === "PERSISTED" && !REVIEW_REF.test(memory.receipt ?? "")) {
    return { status: "unverified", reason: "persisted memory evidence requires a provider receipt" };
  }
  if (review.status === "FAIL" || memory.status === "BLOCKED") {
    return { status: "blocked", reason: "review or memory evidence reports a blocking outcome" };
  }
  if (review.status !== "PASS" || memory.status !== "PERSISTED") {
    return { status: "unverified", reason: "review or memory evidence is unavailable or uncertain" };
  }
  return { status: "verified", reason: "review and memory evidence match the exact task candidate identity" };
}

export function parseEngramIdentity(content) {
  if (typeof content !== "string") return null;
  try {
    const value = JSON.parse(content);
    if (value && typeof value === "object" && ["task", "run", "candidate"].every((field) => typeof value[field] === "string")) {
      return { task: value.task, run: value.run, candidate: value.candidate };
    }
  } catch {
    return null;
  }
  return null;
}

function identityMismatch(evidence, expected, label) {
  for (const field of ["task", "run", "candidate"]) {
    if (!isPresent(evidence[field]) || evidence[field] !== expected[field]) {
      return `${label} ${field} does not match the exact task candidate identity`;
    }
  }
  return null;
}

function sameIdentity(left, right) {
  return Boolean(left && typeof left === "object"
    && right && typeof right === "object"
    && ["task", "run", "candidate"].every((field) => left[field] === right[field]));
}

function sameFileHashes(left, right) {
  if (!left || typeof left !== "object" || Array.isArray(left) || !right || typeof right !== "object" || Array.isArray(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return JSON.stringify(leftKeys) === JSON.stringify(rightKeys)
    && leftKeys.every((key) => left[key] === right[key]);
}

function normalizeDeletedFiles(files) {
  if (!Array.isArray(files)) return [];
  return files.map((item) => ({ path: item.path, diff_hash: item.diff_hash })).sort((a, b) => a.path.localeCompare(b.path));
}

function sameDeletedFiles(left, right) {
  return JSON.stringify(normalizeDeletedFiles(left)) === JSON.stringify(normalizeDeletedFiles(right));
}

function sameFindings(left, right) {
  const normalize = (findings) => (Array.isArray(findings) ? findings : []);
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

//NOTE (D1, #353 consultation; ADR-003): COMMIT-LEVEL verification is measured against the candidate commit's parent(s) by design — the E8 evidence contract attests the exact candidate commit, mirroring review-contract.mjs changedPaths/scope_digest, and mailbox READY keeps that attestation unchanged. FULL-CANDIDATE verification is the separate integration-gate contract: fullCandidateCoverage measures baseCommit..candidate (baseCommit stamped on the binding at bind time) and must cover every changed path before integration. Per-commit receipts plus the full-candidate gate were chosen over squash-only (ADR-003).
function gitCandidateReview(candidate, fileHashes, deletedFiles = [], startCwd = null) {
  const repo = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: startCwd ?? undefined, encoding: "utf8" });
  if (repo.status !== 0) return null;
  const root = repo.stdout.trim();
  const resolved = spawnSync("git", ["rev-parse", "--verify", `${candidate}^{commit}`], { cwd: root, encoding: "utf8" });
  if (resolved.status !== 0) return null;
  const commit = resolved.stdout.trim();
  if (candidate !== commit) {
    return { status: "blocked", reason: "review candidate must be an immutable commit id" };
  }
  const parents = spawnSync("git", ["rev-list", "--parents", "-n", "1", commit], { cwd: root, encoding: "utf8" });
  if (parents.status !== 0) return { status: "blocked", reason: "candidate parent inventory is unavailable" };
  const parentIds = parents.stdout.trim().split(/\s+/).slice(1);
  const uniqueChangedPaths = reviewChangedPaths(root, commit);
  if (uniqueChangedPaths === null) return { status: "blocked", reason: "candidate changed-file inventory is unavailable" };
  const normalizedDeleted = normalizeDeletedFiles(deletedFiles);
  const reviewedPaths = [...Object.keys(fileHashes), ...normalizedDeleted.map((item) => item.path)].sort();
  if (JSON.stringify(uniqueChangedPaths) !== JSON.stringify(reviewedPaths)) {
    return { status: "blocked", reason: "review evidence must cover every file changed by the candidate" };
  }
  const actualHashes = {};
  for (const path of Object.keys(fileHashes)) {
    if (isAbsolute(path) || path.split(/[\\/]+/).includes("..")) {
      return { status: "blocked", reason: "review file hash path is not repository-relative" };
    }
    const content = spawnSync("git", ["show", `${commit}:${path}`], { cwd: root, encoding: null, maxBuffer: GIT_MAX_BUFFER });
    if (content.status !== 0) {
      return { status: "blocked", reason: `review file is absent from candidate; list it in deleted_files: ${path}` };
    }
    actualHashes[path] = createHash("sha256").update(content.stdout).digest("hex");
  }
  const actualDeleted = [];
  for (const item of normalizedDeleted) {
    if (isAbsolute(item.path) || item.path.split(/[\\/]+/).includes("..") || !/^[0-9a-f]{64}$/.test(item.diff_hash)) {
      return { status: "blocked", reason: "review deletion evidence is malformed" };
    }
    const content = spawnSync("git", ["show", `${commit}:${item.path}`], { cwd: root, encoding: null, maxBuffer: GIT_MAX_BUFFER });
    if (content.status === 0 || !parentIds.length) {
      return { status: "blocked", reason: `review deletion is not present in the candidate tree: ${item.path}` };
    }
    const deletion = parentIds
      .map((parentId) => spawnSync("git", ["diff", "--binary", parentId, commit, "--", item.path], { cwd: root, encoding: null, maxBuffer: GIT_MAX_BUFFER }))
      .find((result) => result.status === 0 && result.stdout?.length > 0
        && createHash("sha256").update(result.stdout).digest("hex") === item.diff_hash);
    if (!deletion) {
      return { status: "blocked", reason: `review deletion evidence does not match the candidate change: ${item.path}` };
    }
    actualDeleted.push({ path: item.path, diff_hash: item.diff_hash });
  }
  let rules;
  let profile;
  try {
    rules = spawnSync("git", ["show", `${commit}:AGENTS.md`], { cwd: root, encoding: null, maxBuffer: GIT_MAX_BUFFER });
    if (rules.status !== 0) return { status: "blocked", reason: "review rules are absent from candidate" };
    profile = spawnSync("git", ["show", `${commit}:${REVIEW_PROFILE_PATH}`], { cwd: root, encoding: null, maxBuffer: GIT_MAX_BUFFER });
    if (profile.status !== 0) return { status: "blocked", reason: "review profile is absent from candidate" };
    const configDigest = createHash("sha256")
      .update("AGENTS.md\\0").update(rules.stdout)
      .update(`${REVIEW_PROFILE_PATH}\\0`).update(profile.stdout)
      .digest("hex");
    return { status: "verified", fileHashes: actualHashes, deletedFiles: actualDeleted, configDigest };
  } catch {
    return { status: "blocked", reason: "review configuration is unavailable" };
  }
}

function verifyReviewContract(candidate, review, startCwd = null) {
  const repo = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: startCwd ?? undefined, encoding: "utf8" });
  if (repo.status !== 0) {
    return { status: "unverified", reason: "candidate repository is unavailable for review scope verification" };
  }
  const root = repo.stdout.trim();
  try {
    const scope = buildReviewScope({ root, candidate });
    if (isPresent(review.scope_digest) && scope.scope_digest !== review.scope_digest) {
      return { status: "blocked", reason: "review scope digest does not match the candidate tree" };
    }
    return verifyFindings(root, candidate, review.findings);
  } catch (error) {
    return { status: "blocked", reason: `review scope artifact cannot be rebuilt from the candidate: ${error.message}` };
  }
}

// F6 (invariant 12, fail-closed provenance): verifier commands are pinned by
// the supervisor at construction time. Reporter env read per report and
// per-report injected callbacks can no longer manufacture a provider receipt.
// A bare name is resolved through PATH once, here; a relative path with a
// separator or an unresolvable command pins to null and fails closed downstream.
function isExecutableFile(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return process.platform === "win32" && existsSync(path);
  }
}

function pinVerifierCommand(raw, env) {
  if (typeof raw !== "string" || !raw) return null;
  if (isAbsolute(raw)) {
    return existsSync(raw) && isExecutableFile(raw) ? realpathSync(raw) : null;
  }
  if (raw.includes("/") || raw.includes("\\")) return null;
  for (const dir of String(env?.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, raw);
    if (existsSync(candidate) && isExecutableFile(candidate)) return realpathSync(candidate);
  }
  return null;
}

export function resolvePinnedVerifierCommands(env = process.env) {
  return Object.freeze({
    gga: pinVerifierCommand(env?.ORCH_GGA_VERIFY_COMMAND ?? "gga", env),
    gentle: pinVerifierCommand(env?.ORCH_GENTLE_VERIFY_COMMAND, env),
    engram: pinVerifierCommand(env?.ORCH_ENGRAM_VERIFY_COMMAND ?? "engram", env),
  });
}

function verifyExternalEvidence(binding, verifierCommands, worktreePath = null) {
  // Verify in the bound task worktree when one is supplied: HEAD/clean
  // checks and the provider run target that checkout, not the process
  // cwd (which for a master-side replay is the master worktree).
  const repo = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: worktreePath ?? undefined, encoding: "utf8" });
  if (repo.status !== 0) return { status: "unverified", reason: "candidate repository is unavailable for provider verification" };
  const root = repo.stdout.trim();
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
  if (head.status !== 0 || head.stdout.trim() !== binding.candidate) {
    return { status: "unverified", reason: "the provider can only verify the candidate currently checked out at HEAD" };
  }
  const status = spawnSync("git", ["status", "--porcelain", "--untracked-files=all"], { cwd: root, encoding: "utf8" });
  if (status.status !== 0 || status.stdout.trim()) {
    return { status: "unverified", reason: "the provider requires a clean worktree for immutable candidate verification" };
  }
  const provider = binding.review.provider;
  const candidateEvidence = gitCandidateReview(binding.candidate, binding.review.file_hashes, binding.review.deleted_files, root);
  if (!candidateEvidence || candidateEvidence.status !== "verified"
    || candidateEvidence.configDigest !== binding.review.config_digest
    || !sameFileHashes(candidateEvidence.fileHashes, binding.review.file_hashes)
    || !sameDeletedFiles(candidateEvidence.deletedFiles, binding.review.deleted_files)) {
    return { status: "unverified", reason: "provider evidence metadata is not bound to the candidate tree" };
  }
  const command = provider === "gga"
    ? verifierCommands?.gga
    : verifierCommands?.gentle;
  if (!command) {
    return { status: "unverified", reason: `no verifier is configured for review provider ${provider}` };
  }
  if (provider === "gga" && !/^[0-9a-f]{64}$/.test(binding.review.output_digest ?? "")) {
    return { status: "unverified", reason: "GGA review evidence must include the exact provider output digest" };
  }
  const args = provider === "gga" ? ["run", "--ci", "--no-cache"] : [];
  let providerVersion = binding.review.version;
  if (provider === "gga") {
    const version = spawnSync(command, ["version"], { cwd: root, encoding: "utf8", timeout: 30_000 });
    const match = `${version.stdout ?? ""}\n${version.stderr ?? ""}`.match(/(?:v|version\s+)(\d+\.\d+\.\d+)/i);
    if (version.error || version.status !== 0 || !match || match[1] !== binding.review.version) {
      return { status: "unverified", reason: "provider version does not match the claimed review receipt" };
    }
    providerVersion = match[1];
  }
  const review = spawnSync(command, args, {
    cwd: root,
    encoding: "utf8",
    timeout: 900_000,
    env: {
      ...process.env,
      ORCH_EVIDENCE_TASK: binding.task,
      ORCH_EVIDENCE_RUN: binding.run,
      ORCH_EVIDENCE_CANDIDATE: binding.candidate,
      ORCH_EVIDENCE_PROVIDER: provider,
    },
  });
  if (review.error || review.status !== 0) {
    return { status: "unverified", reason: `${provider} did not provide a successful review receipt for the bound candidate` };
  }
  const providerReceipt = {
    task: binding.task,
    run: binding.run,
    candidate: binding.candidate,
    provider,
    status: "PASS",
    version: providerVersion,
    config_digest: candidateEvidence.configDigest,
    file_hashes: candidateEvidence.fileHashes,
    deleted_files: candidateEvidence.deletedFiles,
    output_digest: createHash("sha256").update(`${review.stdout ?? ""}\n${review.stderr ?? ""}`).digest("hex")
  };
  if (providerReceipt.version !== binding.review.version
    || providerReceipt.config_digest !== binding.review.config_digest
    || providerReceipt.output_digest !== binding.review.output_digest
    || !sameFileHashes(providerReceipt.file_hashes, binding.review.file_hashes)
    || !sameDeletedFiles(providerReceipt.deleted_files, binding.review.deleted_files)) {
    return { status: "unverified", reason: "provider receipt does not match the claimed candidate-bound review" };
  }
  const contract = verifyReviewContract(binding.candidate, binding.review, root);
  if (contract.status !== "verified") return contract;

  if (!verifierCommands?.engram) {
    return { status: "unverified", reason: "Engram verifier is not pinned by the supervisor" };
  }
  const receiptFile = join(root, `.orch-engram-${process.pid}-${randomUUID()}.json`);
  try {
    const memory = spawnSync(verifierCommands.engram, ["export", receiptFile], {
      cwd: root,
      encoding: "utf8",
      timeout: 30_000,
    });
    if (memory.error || memory.status !== 0) {
      return { status: "unverified", reason: "Engram did not provide an observation export" };
    }
    const exported = JSON.parse(readFileSync(receiptFile, "utf8"));
    const observation = String(binding.memory.ref).replace(/^engram:/, "");
    const match = (exported.observations ?? []).find((item) =>
      String(item.id) === observation || item.sync_id === observation
    );
    if (!match) {
      return { status: "unverified", reason: "Engram export does not contain the exact observation reference" };
    }
    const identity = match.evidence_binding ?? match.binding ?? parseEngramIdentity(match.content) ?? match;
    if (!sameIdentity(identity, binding)) {
      return { status: "unverified", reason: "Engram observation does not contain the exact task candidate identity" };
    }
    return { status: "verified", reason: "GGA and Engram independently verified the bound provider receipts" };
  } catch {
    return { status: "unverified", reason: "Engram observation export is unavailable or malformed" };
  } finally {
    rmSync(receiptFile, { force: true });
  }
}

function verifyProviderEvidence(binding, providerVerifier, worktreePath = null) {
  if (typeof providerVerifier !== "function") {
    return { status: "unverified", reason: "provider verification requires a supervisor-configured verifier" };
  }
  try {
    const result = providerVerifier({ binding, worktreePath });
    return result ?? { status: "unverified", reason: "provider verification returned no result" };
  } catch {
    return { status: "unverified", reason: "provider verification failed" };
  }
}

function validateStoredReviewEvidence(dir, binding, result, worktreePath = null) {
  if (result.status !== "verified") return result;
  try {
    const content = readEvidence(dir, binding.review.ref);
    const attestation = JSON.parse(content);
    const review = binding.review;
    if (!attestation || typeof attestation !== "object"
      || attestation.task !== review.task
      || attestation.run !== review.run
      || attestation.candidate !== review.candidate
      || attestation.provider !== review.provider
      || attestation.status !== review.status
      || attestation.version !== review.version
      || attestation.config_digest !== review.config_digest
      || (isPresent(review.output_digest) && attestation.output_digest !== review.output_digest)
      || !sameFileHashes(attestation.file_hashes, review.file_hashes)
      || !sameDeletedFiles(attestation.deleted_files, review.deleted_files)
      || attestation.scope_digest !== review.scope_digest
      || !sameFindings(attestation.findings, review.findings)) {
      return { status: "blocked", reason: "review evidence attestation does not match its candidate metadata" };
    }
    // E8: a PASS binding must link to a distinct reviewer-report artifact
    // in the evidence store. The report must carry the same identity,
    // provider, provider output digest and review scope as the binding,
    // and its content hash must equal report_digest. A self-authored
    // attestation alone (valid review.ref, no/forged report link) BLOCKS.
    if (!REVIEW_REF.test(review.report_ref ?? "") || !/^[0-9a-f]{64}$/.test(review.report_digest ?? "")) {
      return { status: "blocked", reason: "review evidence must link to a reviewer report artifact via report_ref/report_digest" };
    }
    if (review.report_ref === review.ref) {
      return { status: "blocked", reason: "reviewer report artifact must be distinct from the review attestation artifact" };
    }
    const reportContent = readEvidence(dir, review.report_ref);
    if (createHash("sha256").update(reportContent).digest("hex") !== review.report_digest) {
      return { status: "blocked", reason: "reviewer report digest does not match the stored reviewer report artifact" };
    }
    let reviewerReport;
    try {
      reviewerReport = JSON.parse(reportContent);
    } catch {
      return { status: "blocked", reason: "reviewer report artifact is malformed" };
    }
    if (!reviewerReport || typeof reviewerReport !== "object"
      || reviewerReport.task !== review.task
      || reviewerReport.run !== review.run
      || reviewerReport.candidate !== review.candidate
      || reviewerReport.provider !== review.provider
      || reviewerReport.status !== review.status
      || reviewerReport.output_digest !== review.output_digest
      || reviewerReport.scope_digest !== review.scope_digest) {
      return { status: "blocked", reason: "reviewer report does not match the candidate-bound review identity" };
    }
    const candidateReview = gitCandidateReview(review.candidate, review.file_hashes, review.deleted_files, worktreePath);
    if (!candidateReview) return { status: "blocked", reason: "review candidate is not an immutable Git commit" };
    if (candidateReview.status === "blocked") return candidateReview;
    if (!sameFileHashes(candidateReview.fileHashes, review.file_hashes)
      || !sameDeletedFiles(candidateReview.deletedFiles, review.deleted_files)
      || candidateReview.configDigest !== review.config_digest) {
      return { status: "blocked", reason: "review evidence hashes or configuration digest do not match the candidate" };
    }
    const contract = verifyReviewContract(review.candidate, review, worktreePath);
    if (contract.status !== "verified") return contract;
    const memory = binding.memory;
    const receipt = JSON.parse(readEvidence(dir, memory.receipt));
    if (!receipt || typeof receipt !== "object"
      || receipt.task !== memory.task
      || receipt.run !== memory.run
      || receipt.candidate !== memory.candidate
      || receipt.provider !== memory.provider
      || receipt.status !== memory.status
      || receipt.ref !== memory.ref) {
      return { status: "blocked", reason: "memory evidence receipt does not match the persisted observation" };
    }
    return result;
  } catch {
    return { status: "blocked", reason: "review evidence reference is unavailable or malformed" };
  }
}

// --- ORCH-05 slice 2 (E1/E2/E4): supervisor-pinned PEW admission binding ---
// The PEW run reader is pinned at supervisor construction (same seam as the
// F6 provider verifier): a report caller may only *claim* a pew_run_id, and
// the claim is validated against the local journal record the reader returns.
// A bound task (stamped by bindTask before launch) can only be reported by
// the bound run, or by a legitimate successor (invariant 2): the bound run
// journal-terminal, or the new run citing the bound run as retry source or
// parent. Candidate identity is recomputed from the bound worktree with git,
// never taken from the reporter.
function pewRecordFor(reader, runId) {
  try {
    return reader({ runId });
  } catch (error) {
    throw new Error(`PEW run ${runId} cannot be read from the local journal: ${error.message}`);
  }
}

function isPewTerminal(state) {
  return PEW_TERMINAL_STATES.has(state);
}

// Worktree identity compares a PEW-stored path with a git-reported path:
// git prints the long resolved spelling (forward slashes; expanded on
// Windows) while the record may hold an 8.3 short backslash spelling
// (RUNNER~1). Plain realpathSync preserves 8.3 names on Windows, so
// resolve natively first (expands short names and symlinks), fall back to
// lexical resolve for paths that do not exist yet, then apply the shared
// canonical form (slash unification, extended-prefix strip, win32
// lowercase). Comparison stays exact after normalization.
function normalizeWorktreePath(value) {
  let resolved;
  try {
    resolved = (realpathSync.native ?? realpathSync)(value);
  } catch {
    resolved = resolve(value);
  }
  return canonicalPath(resolved);
}

export function sameWorktreePath(left, right) {
  if (typeof left !== "string" || !left || typeof right !== "string" || !right) return false;
  return normalizeWorktreePath(left) === normalizeWorktreePath(right);
}

// baseCommit stamp (#360 D1, ADR-003): pinned once at first bind and never
// moved by refresh/successor stamps. Sound sources, in order: (1) the
// journal worktree entry's own `base` (the commit the worktree was created
// from), validated ONLY in the journal-recorded worktree (never the process
// cwd or record.cwd — no recorded/existing worktree leaves it unstamped),
// (2) HEAD of the bound worktree at FIRST bind only, (3) the bound branch
// tip resolved only inside the journal-recorded cwd. Refresh passes
// journalBaseOnly: it may fill source (1) but never invents a base from a
// later HEAD/branch tip; absent stays absent (fail-closed downstream).
function resolveBaseCommit({ record = null, branch = null, worktreePath = null, base = null, journalBaseOnly = false } = {}) {
  const resolves = (value, cwd) => {
    if (typeof value !== "string" || !/^[0-9a-f]{40,64}$/i.test(value)) return null;
    const r = spawnSync("git", ["rev-parse", "--verify", `${value}^{commit}`], { cwd, encoding: "utf8" });
    return r.status === 0 && r.stdout.trim().toLowerCase() === value.toLowerCase() ? r.stdout.trim() : null;
  };
  if (base) {
    if (worktreePath && existsSync(worktreePath)) {
      const found = resolves(base, worktreePath);
      if (found) return found;
    }
    return null;
  }
  if (journalBaseOnly) return null;
  if (worktreePath && existsSync(worktreePath)) {
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: worktreePath, encoding: "utf8" });
    if (head.status === 0 && /^[0-9a-f]{40,64}$/i.test(head.stdout.trim())) return head.stdout.trim();
  }
  if (branch && record?.cwd && existsSync(record.cwd)) {
    const tip = spawnSync("git", ["rev-parse", "--verify", `${branch}^{commit}`], { cwd: record.cwd, encoding: "utf8" });
    if (tip.status === 0) return tip.stdout.trim();
  }
  return null;
}

function bindingFromRecord(record, { branch = null, worktreePath = null, expectedRole = null, expectedAgentId = null, rolePinPending = false, predecessorSession = null, baseCommit = null, journalBaseOnly = false } = {}) {
  const worktree = record.worktrees?.find((item) => branch && item.branch === branch)
    ?? record.worktrees?.find((item) => worktreePath && sameWorktreePath(item.path, worktreePath))
    ?? record.worktrees?.[0]
    ?? null;
  const resolvedBaseCommit = baseCommit ?? resolveBaseCommit({ record, branch: branch ?? worktree?.branch ?? null, worktreePath: worktreePath ?? worktree?.path ?? null, base: worktree?.base ?? null, journalBaseOnly });
  return {
    runId: record.id,
    parentRunId: record.parentRunId ?? null,
    sourceRunId: record.retry?.sourceRunId ?? null,
    state: record.state ?? null,
    branch: branch ?? worktree?.branch ?? null,
    worktreePath: worktreePath ?? worktree?.path ?? null,
    owner: worktree?.owner ?? null,
    ...(expectedRole ? { expectedRole } : {}),
    ...(expectedAgentId ? { expectedAgentId } : {}),
    ...(resolvedBaseCommit ? { baseCommit: resolvedBaseCommit } : {}),
    ...(rolePinPending ? { rolePinPending: true } : {}),
    ...(predecessorSession ? { predecessorSession } : {}),
  };
}

// Integration-gate contract (#360 D1, ADR-003): full-candidate coverage of
// baseCommit..candidate. With {task, dir} the pinned baseCommit and the
// reviewed set (stored evidence_binding review hashes/deleted files) are
// read read-only from the bound mailbox record; explicit arguments win.
// The repository is the bound worktree when the record names one, else
// root/dir. Mailbox READY itself keeps commit-level attestation (above).
export function fullCandidateCoverage({ baseCommit, candidate, dir, root, task, fileHashes, deletedFiles, reviewedPaths } = {}) {
  let record = null;
  if (task && dir) {
    try { record = latestReport(dir, task); } catch { record = null; }
  }
  const binding = record?.pew_binding && typeof record.pew_binding === "object" ? record.pew_binding : null;
  let hashes = fileHashes;
  let deleted = deletedFiles;
  if (reviewedPaths === undefined && hashes === undefined && deleted === undefined) {
    const review = record?.evidence_binding?.review;
    if (review) { hashes = review.file_hashes ?? {}; deleted = review.deleted_files ?? []; }
  }
  return reviewFullCandidateCoverage({
    baseCommit: baseCommit ?? binding?.baseCommit ?? null,
    candidate,
    dir: root ?? binding?.worktreePath ?? dir,
    fileHashes: hashes,
    deletedFiles: deleted,
    reviewedPaths,
  });
}

function refreshBinding(binding, record) {
  if (!record) return binding;
  // Fill only still-null ownership fields from the journal record: a task
  // bound before its run recorded a worktree stays pathless otherwise and
  // cross-task ownership checks (and candidate resolution) miss it once
  // the journal later identifies the worktree. Pinned fields never move.
  const identified = bindingFromRecord(record, {
    branch: binding.branch ?? null,
    worktreePath: binding.worktreePath ?? null,
    journalBaseOnly: true,
  });
  return {
    ...binding,
    state: record.state ?? binding.state ?? null,
    parentRunId: record.parentRunId ?? binding.parentRunId ?? null,
    sourceRunId: record.retry?.sourceRunId ?? binding.sourceRunId ?? null,
    branch: binding.branch ?? identified.branch ?? null,
    worktreePath: binding.worktreePath ?? identified.worktreePath ?? null,
    owner: binding.owner ?? identified.owner ?? null,
    // baseCommit is pinned at first bind: refresh fills it only from a
    // journal-recorded worktree base when the stored binding lacks it,
    // never from a later HEAD, and never moves a stamped value.
    ...(binding.baseCommit || identified.baseCommit ? { baseCommit: binding.baseCommit ?? identified.baseCommit } : {}),
  };
}

// Successor binding from the NEW run's own journal record (E4): prefer the
// worktree the successor itself identifies that matches the old binding;
// otherwise its first journal-identified worktree. Never force the old
// binding's branch/path/owner onto a run whose journal does not identify
// them: with no worktree references the successor stamp is pathless.
function successorBinding(record, bound, predecessorSession = null) {
  const owned = record.worktrees?.find((item) => bound?.branch && item.branch === bound.branch)
    ?? record.worktrees?.find((item) => bound?.worktreePath && sameWorktreePath(item.path, bound.worktreePath))
    ?? null;
  // Successor identity is fresh: the predecessor's expectedRole/
  // expectedAgentId (...often the developer's pinned agent) must never be
  // inherited by a distinct successor run. The successor role re-pins
  // deferred at its first report carrying a session
  // (resolveDeferredRolePin, ORCH-05 E3); terminal evidence additionally
  // re-pins expectedAgentId to the successor reporter agent in
  // enforceAdmission, so assertE3Join admits that distinct agent.
  const expected = {
    expectedRole: null,
    expectedAgentId: null,
    rolePinPending: true,
    predecessorSession,
  };
  // The pinned baseCommit carries over to the successor: full-candidate
  // coverage is measured from the original task base, not the successor's
  // worktree HEAD. A successor of an unstamped binding derives its own.
  if (owned) return bindingFromRecord(record, { branch: owned.branch ?? bound.branch, worktreePath: owned.path ?? bound.worktreePath, baseCommit: bound?.baseCommit ?? null, ...expected });
  return bindingFromRecord(record, { baseCommit: bound?.baseCommit ?? null, ...expected });
}

function boundRunIsTerminal(reader, binding) {
  if (!binding) return false;
  // The journal is authoritative: a cached terminal state must never release
  // ownership after the run resumed (e.g. budget_exhausted -> resumed), and
  // a missing journal record can never authorize replacement (invariant 12).
  const record = pewRecordFor(reader, binding.runId);
  return Boolean(record && isPewTerminal(record.state));
}

// Supersede (invariant 2) requires BOTH: the bound run journal-terminal AND
// explicit lineage from it (retry source or parent). Either alone is not
// enough: lineage while active leaves two executions, and terminal-without-
// lineage would let an unrelated run take over the task.
function canSupersede(reader, bound, record) {
  if (!bound || !record) return false;
  return boundRunIsTerminal(reader, bound) && lineageFrom(record, bound);
}

function lineageFrom(record, binding) {
  return Boolean(record && binding && (record.retry?.sourceRunId === binding.runId || record.parentRunId === binding.runId));
}

// Sibling mailbox runs live under <git-common>/orchestrator/<run>/ or,
// with a custom ORCH_DIR root, under <ORCH_DIR>/<run>/; only those layouts
// are scanned (a bare opts.dir in /tmp has no meaningful siblings).
function siblingScanRoot(dir) {
  const parent = dirname(dir);
  if (basename(parent) === "orchestrator") return parent;
  if (process.env.ORCH_DIR && parent === resolve(process.env.ORCH_DIR)) return parent;
  return null;
}

function siblingTaskEntries(dir, file) {
  const parent = siblingScanRoot(dir);
  if (!parent) return [];
  let names;
  try {
    names = readdirSync(parent, { withFileTypes: true });
  } catch {
    return [];
  }
  const entries = [];
  for (const item of names) {
    if (!item.isDirectory() || item.name === basename(dir)) continue;
    const siblingFile = join(parent, item.name, basename(file));
    if (!existsSync(siblingFile)) continue;
    entries.push({ dir: join(parent, item.name), entry: readEntry(siblingFile) });
  }
  return entries;
}

function candidateProblem(candidate, binding) {
  const fail = (reason) => `candidate ${candidate} is not an ancestor of the bound worktree (${binding.branch ?? binding.worktreePath ?? "unknown"}): ${reason}`;
  if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/i.test(candidate)) return fail("not a full immutable commit id");
  const worktreePath = binding.worktreePath;
  if (worktreePath && !existsSync(worktreePath)) return fail("bound worktree path does not exist");
  const cwd = worktreePath ?? process.cwd();
  const resolved = spawnSync("git", ["rev-parse", "--verify", `${candidate}^{commit}`], { cwd, encoding: "utf8" });
  if (resolved.status !== 0 || resolved.stdout.trim() !== candidate) return fail("not an immutable commit in the bound worktree repository");
  let target = null;
  if (worktreePath) {
    // Exact checkout identity: the candidate must be the bound worktree HEAD,
    // not merely an ancestor the worker chooses to present as current.
    const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: worktreePath, encoding: "utf8" });
    if (head.status === 0 && head.stdout.trim() !== candidate) return fail(`bound worktree HEAD is ${head.stdout.trim()}`);
    if (head.status === 0) target = head.stdout.trim();
    if (binding.branch) {
      const current = spawnSync("git", ["branch", "--show-current"], { cwd: worktreePath, encoding: "utf8" });
      const currentBranch = current.status === 0 ? current.stdout.trim() : "";
      if (currentBranch && currentBranch !== binding.branch) return fail(`bound worktree current branch is ${currentBranch}, not ${binding.branch}`);
      if (!currentBranch) return fail(`bound worktree is detached at HEAD, not on bound branch ${binding.branch}`);
    }
  }
  if (!target && binding.branch) {
    const tip = spawnSync("git", ["rev-parse", "--verify", `${binding.branch}^{commit}`], { cwd, encoding: "utf8" });
    if (tip.status === 0) target = tip.stdout.trim();
  }
  if (!target) return fail("bound worktree HEAD cannot be resolved locally");
  const ancestor = spawnSync("git", ["merge-base", "--is-ancestor", candidate, target], { cwd, encoding: "utf8" });
  return ancestor.status === 0 ? null : fail(`bound worktree HEAD is ${target}`);
}

function claimedRunIdOf(opts) {
  return opts.pew_run_id ?? opts.pewRunId ?? opts["pew-run-id"] ?? null;
}

// Invariant 4 cross-task worktree ownership, shared by bindTask and every
// successor stamp: another task's binding owns its worktree/branch until
// its bound PEW run is journal-terminal; the own task is excluded. bindTask
// and successor stamps (report, interaction, sibling) must all pass here
// before anything is persisted, with bindTask's exact semantics.
function assertWorktreeFreeForTask(dir, task, binding, reader) {
  const worktreePath = binding?.worktreePath ?? null;
  const branch = binding?.branch ?? null;
  if (!worktreePath && !branch) return;
  const scanDirs = [dir];
  const admissionRoot = siblingScanRoot(dir);
  if (admissionRoot) {
    try {
      for (const item of readdirSync(admissionRoot, { withFileTypes: true })) {
        if (item.isDirectory() && item.name !== basename(dir)) scanDirs.push(join(admissionRoot, item.name));
      }
    } catch { /* no sibling runs to scan */ }
  }
  for (const scanDir of scanDirs) {
    for (const other of readReports(scanDir)) {
      if (other.task === task) continue;
      const otherBound = other.pew_binding;
      if (!otherBound) continue;
      // Any record (CLOSED, FAILED, BLOCKED, ...) releases its worktree
      // only once its bound PEW run is journal-terminal (ownership
      // reclaim, invariant 4); an active or unverifiable run still owns it.
      if (boundRunIsTerminal(reader, otherBound)) continue;
      // Compare against the journal-refreshed binding: a task bound while
      // pathless owns the worktree its run later records, even though its
      // cached mailbox binding still lacks the path.
      let otherRecord = null;
      try { otherRecord = pewRecordFor(reader, otherBound.runId); } catch { otherRecord = null; }
      const refreshedOther = otherRecord && otherRecord.id === otherBound.runId ? refreshBinding(otherBound, otherRecord) : otherBound;
      const sameWorktree = worktreePath && refreshedOther.worktreePath && sameWorktreePath(refreshedOther.worktreePath, worktreePath);
      const sameBranch = branch && refreshedOther.branch === branch;
      if (sameWorktree || sameBranch) {
        throw new Error(`second task ${other.task} already bound to PEW run ${otherBound.runId} on the same worktree (${worktreePath ?? branch}); task ${task} refused`);
      }
    }
  }
}

// Sibling scan shared by report, ask/reply and bindTask: a task bound active
// in another mailbox run refuses a second active record there, whether the
// claim is missing, mismatched (without supersede lineage), or correct (a
// correct claim in another run is a shadow record, not the holder: the
// binding pins the mailbox run where it was stamped). A legitimate successor
// (bound run journal-terminal AND lineage, canSupersede) returns the binding
// to stamp on the new holder record. When this run's record already carries
// the same binding (a pre-existing duplicate), reporting here is allowed so
// the holder is not stranded by a shadow created before this gate.
function scanSiblings({ task, dir, file, reader, effectiveClaimed, claimedRecord, localBound, suppliedSession }) {
  let siblingStamp = null;
  for (const sibling of siblingTaskEntries(dir, file)) {
    const sib = sibling.entry;
    if (sib.task !== task) continue;
    if (sib.state === "CLOSED") {
      throw new Error(`task ${task} is CLOSED in another mailbox run; CLOSED is irreversible and cannot be bound or reported again`);
    }
    const sibBound = sib.pew_binding && typeof sib.pew_binding === "object" ? sib.pew_binding : null;
    // A bound sibling record gates until CLOSED (skipped above) or a
    // legitimate supersede, even when its mailbox state is not active
    // (e.g. BLOCKED) and its bound run is journal-terminal: without this, an
    // unrelated run could bind the task with no lineage (invariant 2).
    const sibActive = ACTIVE_STATES.has(sib.state) || Boolean(sibBound);
    if (!sibActive) continue;
    if (sibBound) {
      if (!effectiveClaimed) {
        throw new Error(`second active execution for task ${task}: bound in another mailbox run to PEW run ${sibBound.runId}; this run must claim pew_run_id`);
      }
      if (sibBound.runId !== effectiveClaimed) {
        if (!canSupersede(reader, sibBound, claimedRecord)) {
          throw new Error(`second active execution for task ${task}: bound in another mailbox run to PEW run ${sibBound.runId}, claimed ${effectiveClaimed}`);
        }
        assertTypedPewBudget(claimedRecord);
        const candidateStamp = successorBinding(claimedRecord, sibBound, normalizeIdentity(sib.identity)?.session ?? null);
        assertWorktreeFreeForTask(dir, task, candidateStamp, reader);
        siblingStamp ??= candidateStamp;
        continue;
      }
      if (!localBound || localBound.runId !== effectiveClaimed) {
        throw new Error(`second active execution for task ${task}: bound in another mailbox run to PEW run ${sibBound.runId}; a second active record in another mailbox run is refused even when the claim matches`);
      }
      continue;
    }
    // Unbound active sibling: fail closed unless both sessions are present
    // and equal (same execution, legacy). Missing on either side refuses.
    // Two narrow non-reporter exceptions mirror the bound-sibling holder
    // rule above: bindTask passes undefined (supervisor pre-launch pinning
    // has no reporter session; the binding it stamps then gates this
    // sibling as a bound sibling), and a bound holder reporting in its own
    // run (localBound matches the effective claim) is not stranded by an
    // unbound shadow. Reporter paths pass null when the session is omitted.
    const siblingSession = normalizeIdentity(sib.identity)?.session ?? null;
    const boundHolderHere = Boolean(localBound && effectiveClaimed && localBound.runId === effectiveClaimed);
    if (suppliedSession !== undefined && !boundHolderHere
      && !(suppliedSession && siblingSession && suppliedSession === siblingSession)) {
      throw new Error(`second active execution for task ${task}: session ${suppliedSession ?? "missing"} conflicts with the execution in another mailbox run (session ${siblingSession ?? "missing"})`);
    }
  }
  return siblingStamp;
}

// E3 agent join (invariants 3/5/6/12), recomputed from journal records at
// admission — never from a stored depth claim or the reporter's say-so.
// Depth is parentId-chain edges only (root depth 1, child depth 2):
// structuralPath counts script-call nesting, not agent spawning, so it
// must not be used here. Role equality is read only from the persisted
// settings stamp in snapshot agentConfigurations (F17 local stamp);
// without a stamp the join fails closed when expectedRole is pinned.
function recordAgents(record) {
  return Array.isArray(record?.agents) ? record.agents : [];
}

function agentSessionIdsOf(agent) {
  const ids = [];
  const push = (value) => { if (typeof value === "string" && value && !ids.includes(value)) ids.push(value); };
  for (const id of Array.isArray(agent?.sessionIds) ? agent.sessionIds : []) push(id);
  push(agent?.sessionId);
  for (const attempt of Array.isArray(agent?.attempts) ? agent.attempts : []) {
    push(attempt?.session?.sessionId ?? attempt?.sessionId);
  }
  return ids;
}

function assertAgentGraph(record) {
  const agents = recordAgents(record);
  const byId = new Map(agents.filter((agent) => typeof agent?.id === "string").map((agent) => [agent.id, agent]));
  for (const agent of agents) {
    let cursor = agent;
    let edges = 0;
    const seen = new Set(typeof agent?.id === "string" ? [agent.id] : []);
    while (typeof cursor?.parentId === "string" && cursor.parentId) {
      const parent = byId.get(cursor.parentId);
      if (!parent) {
        throw new Error(`PEW agent ${agent.id ?? "(no id)"} in run ${record.id} has unknown parent ${cursor.parentId} (parentId not present in the run); refused`);
      }
      if (seen.has(parent.id)) {
        throw new Error(`PEW agent ${agent.id} in run ${record.id} has a cyclic parentId chain at ${parent.id}; refused`);
      }
      seen.add(parent.id);
      edges += 1;
      if (edges > 1) {
        throw new Error(`PEW agent ${agent.id} in run ${record.id} exceeds the depth cap 2 from the parentId chain (depth ${edges + 1}); refused`);
      }
      cursor = parent;
    }
  }
}

// Invariant 7 (ADR-001): a bound run must carry a typed PEW budget in
// its journal record — WorkflowBudget dimensions (tokens, costUsd,
// durationMs, agentLaunches) each {soft, hard} — plus a budgetVersion.
// PEW stays the sole budget authority; this gate only refuses to bind a
// run the journal cannot prove was launched under a typed budget. The
// mailbox run_budget echo is not a substitute and is never consulted.
const PEW_BUDGET_DIMENSIONS = new Set(["tokens", "costUsd", "durationMs", "agentLaunches"]);

function assertTypedPewBudget(record) {
  const budget = record?.budget;
  const entries = budget && typeof budget === "object" && !Array.isArray(budget) ? Object.entries(budget) : [];
  const typed = entries.length > 0 && entries.every(([dimension, limits]) => (
    PEW_BUDGET_DIMENSIONS.has(dimension)
    && limits && typeof limits === "object" && !Array.isArray(limits)
    && Object.keys(limits).every((key) => key === "soft" || key === "hard")
    && (Number.isFinite(limits.soft) || Number.isFinite(limits.hard))
    && (limits.soft === undefined || Number.isFinite(limits.soft))
    && (limits.hard === undefined || Number.isFinite(limits.hard))
  ));
  const version = record?.budgetVersion;
  const hasVersion = typeof version === "number" && Number.isFinite(version) && version >= 1;
  if (!typed || !hasVersion) {
    throw new Error(`PEW run ${record?.id} has no typed budget in its journal record (budget/budgetVersion missing or untyped); bind refused fail-closed, launch the run with a typed PEW budget first`);
  }
}

// CAME-02 (#395): persistent mission authorization, enforced only at bind
// (after the typed-budget gate, before persist; rebind re-runs it). The
// schema alone never authorizes: this hand-rolled check loads the record
// from <mailbox dir>/missions/<mission_id>.json — in production the
// mailbox dir is runDir(), i.e. <git-common-dir>/orchestrator/<run>/.
// merge_to_main and publish are never grantable by a mission alone
// (master decision 1), so they are protected even if a record lists them
// only as permitted. Non-mission binds keep legacy behavior untouched.
export const MISSION_V = "repo-orchestrator/mission/v1";
export const MISSION_OPERATIONS = Object.freeze([
  "commit_local", "push", "create_pr", "merge_to_dev", "merge_to_main",
  "publish", "close_issue", "delete_branch", "remove_worktree",
]);
const MISSION_REQUIRED_FIELDS = [
  "v", "mission_id", "status", "issued_by", "issued_at", "expires_at",
  "repositories", "permitted_operations", "protected_operations", "required_checks",
];
const MISSION_NEVER_GRANTABLE = new Set(["merge_to_main", "publish"]);

// Canonical repository identity from the origin remote (https, ssh:// or
// scp-like git@host:owner/repo forms): "owner/repo" only for github.com;
// any other host keeps its prefix as "<host>/owner/repo" so a foreign host
// can never masquerade as the same owner/repo. Plain mission slugs parse
// the same way (owner/repo, or host/owner/repo with github.com collapsing
// to owner/repo). Local paths keep the legacy last-two-segments slug;
// a missing origin stays unverifiable (null before this function).
export function repositorySlugFromRemote(remote) {
  if (typeof remote !== "string") return null;
  const value = remote.trim().replace(/\/+$/, "").replace(/\.git$/, "");
  let path = null;
  let host = null;
  const schemeAt = value.indexOf("://");
  if (schemeAt >= 0) {
    const rest = value.slice(schemeAt + 3);
    const slash = rest.indexOf("/");
    if (slash >= 0) {
      path = rest.slice(slash + 1);
      const authority = rest.slice(0, slash);
      host = authority.slice(authority.lastIndexOf("@") + 1).split(":")[0];
    }
  } else {
    const scp = value.match(/^[^/@\s]+@([^:/\s]+):(.+)$/);
    if (scp) { host = scp[1]; path = scp[2]; }
    else path = value;
  }
  if (!path) return null;
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2) return null;
  const [owner, repo] = segments.slice(-2);
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
  const slug = `${owner}/${repo}`.toLowerCase();
  // Plain (hostless) forms: 2 segments = owner/repo; 3 segments =
  // host/owner/repo (github.com collapses); deeper hostless paths are
  // local paths and keep the legacy last-two-segments rule above.
  const isLocalPath = value.startsWith("/") || value.startsWith(".") || value.startsWith("~");
  if (!host && !isLocalPath && segments.length === 3) host = segments[0];
  if (!host) return slug;
  const canonicalHost = host.toLowerCase();
  if (!/^[a-z0-9.-]+$/.test(canonicalHost)) return null;
  return canonicalHost === "github.com" ? slug : `${canonicalHost}/${slug}`;
}

export function repositorySlugForWorktree(worktreePath) {
  if (!worktreePath || !existsSync(worktreePath)) return null;
  return repositorySlugFromRemote(gitOutput(worktreePath, ["remote", "get-url", "origin"]));
}

function missionRepositorySlugs(record) {
  return (record.repositories ?? []).map((entry) => {
    const raw = typeof entry === "string" ? entry : entry?.slug ?? entry?.repository;
    return typeof raw === "string" ? repositorySlugFromRemote(raw) : null;
  }).filter(Boolean);
}

// Validates one mission record against the required shape and scope and
// returns the mission_binding stamp. Throws on any refusal; callers run
// it before persist so a refused bind leaves nothing behind.
export function assertMissionScope(record, { now = Date.now(), repository = null, operation = null } = {}) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error("mission record is missing or corrupt");
  }
  for (const field of MISSION_REQUIRED_FIELDS) {
    if (record[field] === undefined || record[field] === null || record[field] === "") {
      throw new Error(`mission record is missing required field: ${field}`);
    }
  }
  if (record.v !== MISSION_V) {
    throw new Error(`unsupported mission v: ${record.v} (expected ${MISSION_V})`);
  }
  if (typeof record.mission_id !== "string" || !RUN_ID.test(record.mission_id)) {
    throw new Error(`mission record has invalid mission_id: ${record.mission_id}`);
  }
  const id = record.mission_id;
  if (!record.issued_by || typeof record.issued_by !== "object" || Array.isArray(record.issued_by)
    || record.issued_by.role !== "master"
    || typeof record.issued_by.session !== "string" || !record.issued_by.session.trim()
    || !Number.isFinite(Date.parse(record.issued_at))) {
    throw new Error(`mission ${id} issued_by must name the master role with a nonempty session`);
  }
  const expiresAt = Date.parse(record.expires_at);
  if (!Number.isFinite(expiresAt)) {
    throw new Error(`mission ${id} expires_at is invalid: ${record.expires_at}`);
  }
  if (resolveNow(now) >= expiresAt) {
    throw new Error(`mission ${id} is expired (expires_at ${record.expires_at})`);
  }
  if (record.status !== "active") {
    throw new Error(`mission ${id} status is ${record.status}; only an active mission authorizes a bind`);
  }
  if (!Array.isArray(record.repositories) || record.repositories.length === 0) {
    throw new Error(`mission ${id} repositories must be a non-empty array`);
  }
  for (const field of ["permitted_operations", "protected_operations"]) {
    if (!Array.isArray(record[field]) || record[field].some((op) => !MISSION_OPERATIONS.includes(op))) {
      throw new Error(`mission ${id} ${field} must list only known operations`);
    }
  }
  if (!Array.isArray(record.required_checks)) {
    throw new Error(`mission ${id} required_checks must be an array`);
  }
  const authorized = missionRepositorySlugs(record);
  if (!authorized.length) {
    throw new Error(`mission ${id} repositories entries are unverifiable (expected owner/repo slugs)`);
  }
  if (!repository || !authorized.includes(String(repository).toLowerCase())) {
    throw new Error(repository
      ? `mission ${id} repository ${repository} is out of scope (not authorized); authorized repositories: ${authorized.join(", ")}`
      : `mission ${id} bound worktree repository is unverifiable from the origin remote; bind refused`);
  }
  if (operation !== null && operation !== undefined) {
    if (!MISSION_OPERATIONS.includes(operation)) {
      throw new Error(`mission ${id} unknown operation: ${operation}`);
    }
    const protectedOps = new Set([...record.protected_operations, ...MISSION_NEVER_GRANTABLE]);
    if (protectedOps.has(operation)) {
      throw new Error(`mission ${id} protected operation ${operation} is refused even when permitted`);
    }
    if (!record.permitted_operations.includes(operation)) {
      throw new Error(`mission ${id} operation ${operation} is not permitted (out of scope)`);
    }
  }
  return { mission_id: id, v: MISSION_V, status: record.status, ...(operation ? { operation } : {}) };
}

// Canonical JSON for mission signing: object keys sorted recursively,
// arrays keep order, primitives via JSON.stringify. Minimal by design:
// records are plain JSON parsed from disk or built by the master writer.
function canonicalMissionJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalMissionJson).join(",")}]`;
  const parts = Object.keys(value).sort()
    .filter((key) => value[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalMissionJson(value[key])}`);
  return `{${parts.join(",")}}`;
}

function missionSignature(record, key) {
  const { signature: _signature, ...unsigned } = record;
  return createHmac("sha256", key).update(canonicalMissionJson(unsigned)).digest("hex");
}

// Supervisor-pinned signing key (same posture as resolvePinnedVerifierCommands):
// ONLY ORCH_MISSION_HMAC_KEY from the supervisor environment. Callers who
// can write the mission record must never self-sign via an opts/CLI key,
// so opts.mission_signing_key is ignored here by construction. Never from
// the mailbox dir or the record itself.
let missionSigningKeyResolved = false;
let pinnedMissionSigningKey = null;
function missionSigningKeyOf() {
  // Pin once per process: the first resolution wins and later env
  // mutations in this process never change the key a caller can self-sign with.
  if (!missionSigningKeyResolved) {
    pinnedMissionSigningKey = process.env.ORCH_MISSION_HMAC_KEY ?? null;
    missionSigningKeyResolved = true;
  }
  return pinnedMissionSigningKey;
}

// Returns a copy of the record with signature set: HMAC-SHA256 hex over
// the canonical record minus signature. For the master writer and tests.
export function signMissionRecord(record, key) {
  if (!record || typeof record !== "object" || Array.isArray(record)) {
    throw new Error("mission record to sign is missing or corrupt");
  }
  if (!key) throw new Error("mission signing requires a supervisor-pinned signing key (ORCH_MISSION_HMAC_KEY)");
  return { ...record, signature: missionSignature(record, key) };
}

// Authorization model (CAME-02, F1): only the master issues, suspends, or
// revokes a mission, and the loader must not trust any mission JSON found
// in the shared mailbox directory on shape alone. loadMissionRecord
// therefore REQUIRES (1) a supervisor-pinned signing key outside the
// mailbox dir (ORCH_MISSION_HMAC_KEY only, no hardcoded fallback) and
// (2) a valid HMAC-SHA256 signature over the
// canonical record minus signature, compared with timingSafeEqual.
// Missing key, missing/bad signature, or mismatch throws fail-closed and
// nothing persists. issued_by is still shape-checked as defense in depth
// in assertMissionScope, but identity is established by the signature.
//
// Operational boundary: the key is the supervisor-process env
// (ORCH_MISSION_HMAC_KEY), resolved once per process (see
// missionSigningKeyOf). It must be set only in the master/supervisor
// session and never exported into worker pane environments; CLI
// subprocesses launched by workers do not inherit it unless the master
// explicitly passes it. That per-process pinning is the boundary for
// this CLI architecture: each master invocation is its own supervisor
// process.
export function loadMissionRecord(dir, missionId) {
  if (typeof missionId !== "string" || !RUN_ID.test(missionId)) {
    throw new Error(`invalid mission identifier: ${missionId}`);
  }
  const file = join(dir, "missions", `${missionId}.json`);
  let record;
  try {
    record = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`mission ${missionId} record is missing or corrupt at ${file}: ${err.message}`);
  }
  if (!record || typeof record !== "object" || Array.isArray(record) || record.mission_id !== missionId) {
    throw new Error(`mission ${missionId} record mission_id mismatch in ${file}`);
  }
  const key = missionSigningKeyOf();
  if (!key) {
    throw new Error(`mission ${missionId} loading requires a supervisor-pinned signing key (ORCH_MISSION_HMAC_KEY); refusing fail-closed`);
  }
  if (typeof record.signature !== "string" || !/^[0-9a-fA-F]{64}$/.test(record.signature)) {
    throw new Error(`mission ${missionId} record signature is missing or malformed; refusing unsigned mission`);
  }
  const expected = Buffer.from(missionSignature(record, key), "hex");
  const actual = Buffer.from(record.signature, "hex");
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new Error(`mission ${missionId} record signature mismatch; refusing tampered or foreign mission`);
  }
  return record;
}

function missionIdOf(opts) {
  return opts.mission_id ?? opts.missionId ?? opts["mission-id"] ?? null;
}

function missionOperationOf(opts) {
  return opts.operation ?? opts.mission_operation ?? opts["mission-operation"] ?? null;
}

// Returns { binding, requiredChecks } for a mission-mode bind, or null for
// a legacy non-mission bind (byte-for-byte legacy behavior). Mission mode
// is an explicit --mission-id, a declared operation, or a previous
// mission_binding on the record being rebound.
function missionBindingForBind({ opts, dir, prev, record, worktreePath, nowMs }) {
  const missionId = missionIdOf(opts);
  const operation = missionOperationOf(opts);
  const missionMode = Boolean(missionId || operation || opts.mission || prev?.mission_binding);
  if (!missionMode) return null;
  if (!missionId) {
    throw new Error("mission-mode bind requires --mission-id; refusing to bind without an authorized mission");
  }
  if (!operation) {
    throw new Error("mission-mode bind requires --operation; refusing to bind without a requested mission operation");
  }
  const mission = loadMissionRecord(dir, missionId);
  const slugRoot = worktreePath ?? null;
  const repository = slugRoot ? repositorySlugForWorktree(slugRoot) : null;
  const binding = assertMissionScope(mission, { now: nowMs, repository, operation });
  return { binding, requiredChecks: mission.required_checks };
}

// Successor cross-run carry-forward: a successor bind in a fresh mailbox
// run has an empty local prev, so missionBindingForBind alone would see
// no mission intent and stamp a legacy binding, shedding the mission the
// task was bound under in another run. When any scanned sibling run
// carries mission_binding for this task, bind rechecks that exact mission
// (existing mission_id + stamped operation) before stamping; refusal
// throws and nothing persists. Legacy tasks with no mission_binding in
// any scanned run are unchanged.
function siblingMissionBinding(dir, file, task) {
  for (const sibling of siblingTaskEntries(dir, file)) {
    const entry = sibling.entry;
    if (entry.task === task && entry.mission_binding?.mission_id) return entry.mission_binding;
  }
  return null;
}

// First-claim mission gate (GGA Fix 1): an implicit first claim (report
// or interaction stamping a fresh pew_binding instead of bindTask) must
// not create a binding from mission opts without the same authorization
// bind runs. When opts declare mission intent and prev has no
// mission_binding yet, run missionBindingForBind (real clock, env-key
// signature load via loadMissionRecord) BEFORE the implicit binding is
// persisted; refusal throws and nothing persists. On success the caller
// stamps mission_binding and merges required_checks exactly as bind.
// No mission opts: legacy first claim unchanged. Prev already carrying
// mission_binding: carry-forward + recheckMissionBinding cover it, so
// this never double-applies.
function firstClaimMissionBinding({ opts, dir, file, prev, record, worktreePath, siblingStamp = null }) {
  if (prev?.mission_binding) return null;
  if (missionIdOf(opts) || missionOperationOf(opts) || opts.mission) {
    return missionBindingForBind({ opts, dir, prev, record, worktreePath, nowMs: Date.now() });
  }
  // Sibling-successor first claim (report/ask in another mailbox run): no
  // opts mission intent and no local mission_binding, but a scanned sibling
  // run carries one -> recheck that exact mission (sibling mission_id +
  // stamped operation, real clock, env-key signature) before stamping,
  // mirroring the successor bind carry-forward. Legacy everywhere: null.
  if (!siblingStamp || !file) return null;
  const carried = siblingMissionBinding(dir, file, opts.task);
  if (!carried) return null;
  return missionBindingForBind({
    opts: { ...opts, mission_id: carried.mission_id, operation: carried.operation ?? null },
    dir, prev, record, worktreePath, nowMs: Date.now(),
  });
}

// Carry the first-claim mission result on the returned binding without
// persisting it inside pew_binding (non-enumerable: JSON.stringify and
// spreads of the persisted record never see it; only the persist sites
// in this module read it to stamp mission_binding/required_checks).
function attachFirstClaimMission(binding, mission) {
  if (binding && mission) {
    Object.defineProperty(binding, "mission", { value: mission, enumerable: false });
  }
  return binding;
}

// CAME-02 recheck: when the existing entry carries mission_binding,
// reload the mission record and re-run scope with the real clock, the
// stamped operation and the bound worktree's repository slug, before
// persist. Runs on every report/interaction transition, so a mission
// suspended/revoked/expired after bind cannot advance by any state,
// ask or reply. Legacy records without mission_binding are unchanged.
// The repository slug comes only from the pew_binding worktreePath:
// an unresolved worktree path fails closed as unverifiable, never via
// a record.cwd fallback.
function recheckMissionBinding(prev, dir, worktreePath) {
  if (!prev.mission_binding?.mission_id) return;
  const mission = loadMissionRecord(dir, prev.mission_binding.mission_id);
  const repository = worktreePath ? repositorySlugForWorktree(worktreePath) : null;
  assertMissionScope(mission, { now: Date.now(), repository, operation: prev.mission_binding.operation ?? null });
}

// Mission required_checks join the entry's own list at bind: existing
// checks keep their order, mission additions follow, duplicates drop.
// Bind only records them (no check results can exist yet) and performs
// no operation: checksPass enforces them at the terminal report before
// READY, and the master executes the stamped operation only after READY.
function mergeMissionRequiredChecks(existing, missionChecks) {
  return [...new Set([...(Array.isArray(existing) ? existing : []), ...(Array.isArray(missionChecks) ? missionChecks : [])])];
}

// B4 (invariant 3): when the bound agent's journal configuration
// carries the supervisor stamp, pin expectedRole from that stamp at
// bind so later reports are checked against the bind-time journal,
// never a caller claim made at report time. Agent selection reuses
// the existing join inputs: expectedAgentId first, then the supplied
// session, then a sole agent record. When no agent can be selected at
// bind (no session/agentId over zero or multiple agent records, or
// the claimed id/session matches none), the binding records
// rolePinPending and the pin is deferred to the first report or
// interaction carrying a claimed session (resolveDeferredRolePin).
function selectStampAgent(record, { expectedAgentId = null, session = null } = {}) {
  const agents = recordAgents(record);
  if (expectedAgentId) {
    return agents.find((item) => item?.id === expectedAgentId) ?? null;
  }
  if (session) {
    const supplied = normalizeIdentity({ session })?.session ?? null;
    return supplied ? agents.find((item) => agentSessionIdsOf(item).includes(supplied)) ?? null : null;
  }
  return agents.length === 1 ? agents[0] : null;
}

// Distinct settings stamps for one agent, read by the agent's label;
// only the pi-herdr-orchestrator namespace reaches this field (the
// reader extracts settingsRole solely from that namespace). Duplicate
// same-label configurations with different stamps disambiguate through
// the session-selected agent: when the label yields multiple roles,
// the configurations whose model agrees with the selected agent's
// record model narrow the set, and only a single agreeing role counts.
function stampedRolesForAgent(record, agent) {
  const label = agent?.label ?? agent?.name;
  if (!label) return [];
  const configurations = (Array.isArray(record.agentConfigurations) ? record.agentConfigurations : [])
    .filter((config) => config.label === label);
  const roles = [...new Set(configurations.map((config) => config.settingsRole ?? null))];
  if (roles.length > 1 && agent.model) {
    const agreeing = configurations.filter((config) => config.model && modelAgrees(config.model, agent.model));
    const narrowed = [...new Set(agreeing.map((config) => config.settingsRole ?? null))];
    if (narrowed.length === 1) return narrowed;
  }
  return roles;
}

function journalStampedRole(record, { expectedAgentId = null, session = null } = {}) {
  const agent = selectStampAgent(record, { expectedAgentId, session });
  if (!agent) return null;
  const roles = stampedRolesForAgent(record, agent).filter(Boolean);
  return roles.length === 1 ? roles[0] : null;
}

// Deferred pin (B4): at the first report/interaction carrying a claimed
// session, select the agent through the existing E3 session join and
// pin expectedRole from THAT agent's stamp. A caller-pinned
// expectedRole is kept and still checked fail-closed by assertE3Join
// (mismatch or absent stamp refuses). No unique stamp on the selected
// agent and no caller pin clears rolePinPending with no role check:
// the declared pre-stamp residual, reached via the binding state.
// No matching agent returns the binding unchanged so assertE3Join
// refuses on the session join; nothing here persists on refusal.
function resolveDeferredRolePin(binding, record, session) {
  if (!binding?.rolePinPending || !session) return binding;
  const agent = recordAgents(record).find((item) => agentSessionIdsOf(item).includes(session)) ?? null;
  if (!agent) return binding;
  const resolved = { ...binding };
  delete resolved.rolePinPending;
  if (binding.expectedRole) return resolved;
  const roles = stampedRolesForAgent(record, agent).filter(Boolean);
  return roles.length === 1 ? { ...resolved, expectedRole: roles[0] } : resolved;
}

function normalizeModelSpec(value) {
  if (typeof value === "string") {
    const slash = value.indexOf("/");
    if (slash <= 0) return { provider: null, model: value, thinking: null };
    const rest = value.slice(slash + 1);
    const colon = rest.lastIndexOf(":");
    return {
      provider: value.slice(0, slash),
      model: colon > 0 ? rest.slice(0, colon) : rest,
      thinking: colon > 0 ? rest.slice(colon + 1) : null,
    };
  }
  if (!value || typeof value !== "object") return null;
  return {
    provider: typeof value.provider === "string" ? value.provider : null,
    model: typeof value.model === "string" ? value.model : null,
    thinking: typeof value.thinking === "string" ? value.thinking : null,
  };
}

function modelContradicts(left, right) {
  const a = normalizeModelSpec(left);
  const b = normalizeModelSpec(right);
  if (!a || !b) return false;
  if (a.provider && b.provider && a.provider !== b.provider) return true;
  if (a.model && b.model && a.model !== b.model) return true;
  if (a.provider && b.provider && a.model && b.model && a.thinking && b.thinking && a.thinking !== b.thinking) return true;
  return false;
}

function modelAgrees(left, right) {
  const a = normalizeModelSpec(left);
  const b = normalizeModelSpec(right);
  return Boolean(a && b && a.provider && b.provider && a.model && b.model && !modelContradicts(a, b));
}

// E5-lite: refuse only contradictions between journal fields (requested
// alias target vs AgentRecord model, matched configuration model vs
// AgentRecord model). Strict alias equality is deferred: requestedModel
// is usually absent, and config-to-agent exact join is impossible from
// state+snapshot alone (config keys are callsites, labels repeat).
function assertE3Join({ record, binding, session, task }) {
  assertAgentGraph(record);
  const suppliedSession = session ? normalizeIdentity({ session })?.session ?? null : null;
  let matched = null;
  if (suppliedSession) {
    matched = recordAgents(record).find((agent) => agentSessionIdsOf(agent).includes(suppliedSession)) ?? null;
    if (!matched) {
      throw new Error(`session ${suppliedSession} does not match any agent record in PEW run ${record.id} for task ${task}; refused fail-closed`);
    }
  }
  if (binding?.expectedAgentId && (!matched || matched.id !== binding.expectedAgentId)) {
    throw new Error(`session does not match the expected agent ${binding.expectedAgentId} in PEW run ${record.id} for task ${task}; refused fail-closed`);
  }
  if (binding?.expectedRole) {
    if (!matched) {
      throw new Error(`role ${binding.expectedRole} cannot be verified: no agent record matched the reporter session in PEW run ${record.id} for task ${task}; refused fail-closed`);
    }
    const label = matched.label ?? matched.name;
    const configurations = (Array.isArray(record.agentConfigurations) ? record.agentConfigurations : [])
      .filter((config) => label && config.label === label);
    const roles = stampedRolesForAgent(record, matched);
    if (configurations.length === 0 || roles.length !== 1 || roles[0] !== binding.expectedRole) {
      throw new Error(`role stamp mismatch for task ${task} in PEW run ${record.id}: expected role ${binding.expectedRole}, journal settings stamp ${roles.map((role) => role ?? "absent").join(",") || "absent"}; refused fail-closed`);
    }
  }
  if (matched) {
    const requested = matched.requestedModel;
    if (requested && matched.model) {
      const target = typeof requested === "string"
        ? (record.modelAliases && typeof record.modelAliases === "object" ? record.modelAliases[requested] ?? null : null)
        : requested;
      if (target && modelContradicts(target, matched.model)) {
        throw new Error(`model contradiction for task ${task} in PEW run ${record.id}: requested model ${JSON.stringify(requested)} resolves to ${JSON.stringify(target)}, agent record model is ${JSON.stringify(matched.model)}; refused`);
      }
    }
    if (matched.model) {
      const label = matched.label ?? matched.name;
      const withModels = (Array.isArray(record.agentConfigurations) ? record.agentConfigurations : [])
        .filter((config) => label && config.label === label && config.model);
      if (withModels.length && !withModels.some((config) => modelAgrees(config.model, matched.model))) {
        throw new Error(`model contradiction for task ${task} in PEW run ${record.id}: matched configuration model contradicts agent record model ${JSON.stringify(matched.model)}; refused`);
      }
    }
  }
}

// Admission gate for ask/reply (interactions on an existing or new record):
// a supplied claim must match the local binding (or supersede it), and the
// sibling scan refuses creating/advancing a second active record in another
// mailbox run. With no supplied claim the local binding, when present, is
// the effective claim (the interaction happens in the bound mailbox run);
// with no local binding and no claim, a bound sibling refuses (case 1).
function enforceInteractionAdmission({ prev, opts, reader, dir, file }) {
  const bound = prev.pew_binding && typeof prev.pew_binding === "object" ? prev.pew_binding : null;
  const claimed = claimedRunIdOf(opts);
  let claimedRecord = null;
  if (claimed) {
    if (typeof claimed !== "string" || !RUN_ID.test(claimed)) {
      throw new Error(`invalid PEW run identifier: ${claimed}`);
    }
    claimedRecord = pewRecordFor(reader, claimed);
    if (!claimedRecord || claimedRecord.id !== claimed) {
      throw new Error(`PEW run ${claimed} is not found in the local journal`);
    }
  }
  let stamp = null;
  if (bound && claimed) {
    if (claimed === bound.runId) {
      stamp = refreshBinding(bound, claimedRecord);
      if (stamp.worktreePath !== bound.worktreePath || stamp.branch !== bound.branch) {
        assertWorktreeFreeForTask(dir, opts.task, stamp, reader);
      }
    }
    else if (canSupersede(reader, bound, claimedRecord)) {
      assertTypedPewBudget(claimedRecord);
      stamp = successorBinding(claimedRecord, bound, normalizeIdentity(prev.identity)?.session ?? null);
      assertWorktreeFreeForTask(dir, opts.task, stamp, reader);
    }
    else throw new Error(`second active execution for task ${opts.task}: bound to PEW run ${bound.runId}, claimed ${claimed}`);
  }
  const effectiveClaimed = claimed ?? stamp?.runId ?? bound?.runId ?? null;
  if (!claimedRecord && effectiveClaimed) {
    const inherited = pewRecordFor(reader, effectiveClaimed);
    claimedRecord = inherited && inherited.id === effectiveClaimed ? inherited : null;
  }
  // Inherited bound run with no journal record fails closed: proceeding
  // would let an ask/reply advance a bound task (reply -> WORKING) the
  // journal cannot verify. The explicit-claim path already throws above;
  // the successor-stamp path has claimedRecord set and is unaffected.
  if (bound && !claimed && !claimedRecord) {
    throw new Error(`PEW run ${bound.runId} is not found in the local journal; an ask/reply on task ${opts.task} is refused fail-closed`);
  }
  // Terminal-run admission, as in report: an ask/reply claiming (or, with no
  // claim, inheriting from the local binding) a journal-terminal run is a
  // zombie interaction and is refused before any return or persist.
  if (claimedRecord && isPewTerminal(claimedRecord.state)) {
    throw new Error(`PEW run ${effectiveClaimed} is terminal (${claimedRecord.state}); an ask/reply cannot claim it`);
  }
  const siblingStamp = scanSiblings({
    task: opts.task, dir, file, reader, effectiveClaimed, claimedRecord,
    localBound: bound, suppliedSession: normalizeIdentity({ session: opts.session })?.session ?? null,
  });
  // First claim on an unbound task also stamps here (as in report): an
  // ask/reply that only validates the run would persist WORKING/BLOCKED
  // with no binding, leaving the worktree free for another task to claim.
  let firstClaimMission = null;
  if (!stamp && !siblingStamp && !bound && claimedRecord) {
    // Invariant 7 at first claim too: a report/interaction must not bind
    // a run bindTask would refuse (no typed journal budget). Same gate,
    // same fail-closed throw before anything is stamped.
    assertTypedPewBudget(claimedRecord);
    if (opts.branch && !claimedRecord.worktrees?.some((item) => item.branch === opts.branch)) {
      throw new Error(`branch ${opts.branch} does not match the PEW worktree reference for run ${claimedRecord.id}`);
    }
    stamp = bindingFromRecord(claimedRecord, { branch: opts.branch ?? null });
    firstClaimMission = firstClaimMissionBinding({ opts, dir, prev, record: claimedRecord, worktreePath: stamp.worktreePath ?? null });
    assertWorktreeFreeForTask(dir, opts.task, stamp, reader);
  }
  // Sibling-successor first claim: prev (this run) has no mission_binding
  // but the scanned sibling stamp does -> recheck/carry that mission before
  // stamping (opts-declared intent takes the same gate, never double).
  if (!firstClaimMission && siblingStamp && claimedRecord) {
    firstClaimMission = firstClaimMissionBinding({ opts, dir, file, prev, record: claimedRecord, worktreePath: siblingStamp.worktreePath ?? null, siblingStamp });
  }
  const effectiveBinding = stamp ?? siblingStamp ?? bound;
  const interactionSession = normalizeIdentity({ session: opts.session })?.session ?? null;
  const resolvedBinding = claimedRecord && effectiveBinding
    ? resolveDeferredRolePin(effectiveBinding, claimedRecord, interactionSession)
    : effectiveBinding;
  if (claimedRecord && resolvedBinding) {
    // Master ask/reply interactions carry no worker session: the E3
    // role/agent pin join applies only to a supplied reporter session.
    // Without one, keep the journal graph check and skip the pin join so
    // an ordinary master reply to a pinned task is not refused.
    if (opts.session) assertE3Join({ record: claimedRecord, binding: resolvedBinding, session: opts.session, task: opts.task });
    else assertAgentGraph(claimedRecord);
  }
  recheckMissionBinding(prev, dir, (resolvedBinding ?? stamp ?? siblingStamp ?? bound)?.worktreePath ?? null);
  return attachFirstClaimMission(resolvedBinding !== effectiveBinding ? resolvedBinding : stamp ?? siblingStamp, firstClaimMission);
}

// Runs inside the task lock before persist; throws (record untouched) on any
// E1/E2/E4 violation. Returns the pew_binding to stamp, or the previous one.
function enforceAdmission({ prev, opts, candidate, reader, dir, file, terminal, terminalJournal = "required" }) {
  const bound = prev.pew_binding && typeof prev.pew_binding === "object" ? prev.pew_binding : null;
  const active = ACTIVE_STATES.has(prev.state);
  const claimed = claimedRunIdOf(opts);
  let claimedRecord = null;
  if (claimed) {
    if (typeof claimed !== "string" || !RUN_ID.test(claimed)) {
      throw new Error(`invalid PEW run identifier: ${claimed}`);
    }
    claimedRecord = pewRecordFor(reader, claimed);
    if (!claimedRecord || claimedRecord.id !== claimed) {
      throw new Error(`PEW run ${claimed} is not found in the local journal`);
    }
    // Terminal-run claimability by report state: a failure-terminal run
    // (failed/stopped/interrupted/cancelled) is recordable only as FAILED
    // or BLOCKED -- it must never become WORKING/READY (invariant 13). A
    // completed run is claimable only by terminal READY/CLOSED reports.
    // Every other active claim on a terminal run is a zombie execution.
    if (isPewTerminal(claimedRecord.state)) {
      const failureTerminal = claimedRecord.state !== "completed";
      const recordable = failureTerminal
        ? (opts.state === "FAILED" || opts.state === "BLOCKED")
        : terminal;
      if (!recordable) {
        throw new Error(`PEW run ${claimed} is terminal (${claimedRecord.state}); a ${opts.state} report cannot claim it`);
      }
    }
  }
  let stamp = null;
  if (bound) {
    if (!claimed) {
      throw new Error(`task ${opts.task} is bound to PEW run ${bound.runId}; report must claim pew_run_id`);
    }
    if (claimed === bound.runId) {
      stamp = refreshBinding(bound, claimedRecord);
      if (stamp.worktreePath !== bound.worktreePath || stamp.branch !== bound.branch) {
        assertWorktreeFreeForTask(dir, opts.task, stamp, reader);
      }
    } else if (canSupersede(reader, bound, claimedRecord)) {
      assertTypedPewBudget(claimedRecord);
      stamp = successorBinding(claimedRecord, bound, normalizeIdentity(prev.identity)?.session ?? null);
      assertWorktreeFreeForTask(dir, opts.task, stamp, reader);
    } else {
      throw new Error(`second active execution for task ${opts.task}: bound to PEW run ${bound.runId}, claimed ${claimed}`);
    }
  }
  // FAILED is terminal per attempt (invariant 2): only a legitimate
  // successor (new runId with lineage, stamp above) may reopen it, or the
  // same run resumed/retrying in place to WORKING while its journal is
  // non-terminal (agent attempt retry stays in-run; workflow_resume from
  // budget_exhausted keeps the runId and returns the journal to running).
  // Any other transition out of FAILED (READY/CLOSED/BLOCKED/DEVELOPMENT,
  // or WORKING over a terminal journal) requires the successor stamp.
  const successorStamp = Boolean(stamp && bound && stamp.runId !== bound.runId);
  const resumableInPlace = Boolean(stamp && opts.state === "WORKING" && claimedRecord && !isPewTerminal(claimedRecord.state));
  if (prev.state === "FAILED" && opts.state !== "FAILED" && !successorStamp && !resumableInPlace) {
    throw new Error(`task ${opts.task} is FAILED (terminal per attempt); a new attempt requires a bindTask-bound PEW successor run, or an in-place resume of a budget_exhausted run`);
  }
  const supplied = normalizeIdentity({ pane: opts.pane, session: opts.session });
  const previousIdentity = normalizeIdentity(prev.identity);
  // ORCH-03: the FIRST successor report must carry a session distinct
  // from the predecessor reporter's. successorContinuing below exempts
  // reusedSession only for continuation after a legitimate
  // distinct-session bind; exempting this initial report would let a
  // successor first reporting WORKING with the developer session
  // poison-bind and then pass its terminal report as continuation.
  // A successor bound by bindTask (ASSIGNED, no successor report yet)
  // is likewise at its first report here.
  const boundPredecessorRunId = bound?.parentRunId ?? bound?.sourceRunId ?? null;
  const firstBoundSuccessorReport = Boolean(
    bound && claimed === bound.runId && boundPredecessorRunId && boundPredecessorRunId !== bound.runId && prev.state === "ASSIGNED",
  );
  if ((successorStamp || firstBoundSuccessorReport) && supplied?.session && previousIdentity?.session && supplied.session === previousIdentity.session) {
    throw new Error(`self-review refused for task ${opts.task}: successor PEW run ${claimed ?? stamp?.runId} first report reuses predecessor session ${supplied.session}; a distinct reviewer/verifier session is required (ORCH-03)`);
  }
  if (!bound && active && supplied?.session && previousIdentity?.session && supplied.session !== previousIdentity.session) {
    throw new Error(`second active execution for task ${opts.task}: session ${supplied.session} conflicts with bound identity session ${previousIdentity.session}`);
  }
  const effectiveClaimed = claimed ?? stamp?.runId ?? bound?.runId ?? null;
  // The sibling scan runs even when this run already produced a stamp:
  // a bound holder here must still refuse a second active binding in a
  // sibling run (scanSiblings itself throws on a CLOSED sibling, and
  // exempts this run only when the local binding is the holder).
  const siblingStamp = scanSiblings({
    task: opts.task, dir, file, reader, effectiveClaimed, claimedRecord,
    localBound: bound, suppliedSession: supplied?.session ?? null,
  });
  stamp ??= siblingStamp;
  // First claim on an unbound task stamps its journal-identified binding
  // and passes the cross-task worktree check, instead of persisting an
  // unowned claim another task (or another run for the same task) could
  // also report against. A pathless claim stamps a run-only binding with
  // no ownership to check, so it still pins the claiming run.
  let firstClaimMission = null;
  if (!stamp && !bound && claimedRecord) {
    assertTypedPewBudget(claimedRecord);
    // Mirror bindTask: a supplied branch the journal does not identify
    // (or no journal worktrees at all) is unverifiable ownership.
    if (opts.branch && !claimedRecord.worktrees?.some((item) => item.branch === opts.branch)) {
      throw new Error(`branch ${opts.branch} does not match the PEW worktree reference for run ${claimedRecord.id}`);
    }
    stamp = bindingFromRecord(claimedRecord, { branch: opts.branch ?? null });
    firstClaimMission = firstClaimMissionBinding({ opts, dir, prev, record: claimedRecord, worktreePath: stamp.worktreePath ?? null });
    assertWorktreeFreeForTask(dir, opts.task, stamp, reader);
  }
  // Sibling-successor first claim: prev (this run) has no mission_binding
  // but the scanned sibling stamp does -> recheck/carry that mission before
  // stamping (opts-declared intent takes the same gate, never double).
  if (!firstClaimMission && siblingStamp && claimedRecord) {
    firstClaimMission = firstClaimMissionBinding({ opts, dir, file, prev, record: claimedRecord, worktreePath: (stamp ?? siblingStamp)?.worktreePath ?? null, siblingStamp });
  }
  const effective = stamp ?? bound;
  if (opts.branch && effective?.branch && opts.branch !== effective.branch) {
    throw new Error(`branch ${opts.branch} does not match the bound worktree branch ${effective.branch} for task ${opts.task}`);
  }
  if (isPresent(candidate) && effective) {
    const problem = candidateProblem(candidate, effective);
    if (problem) throw new Error(problem);
  }
  // Deferred role pin (B4): a bind that could not select an agent left
  // rolePinPending on the binding; this first report carrying a claimed
  // session selects the agent and pins its stamp into the returned
  // binding, which the report persists. assertE3Join below then checks
  // the pinned role (and any caller pin) against the journal stamp.
  let resolvedEffective = effective;
  if (claimedRecord && effective?.rolePinPending && supplied?.session) {
    resolvedEffective = resolveDeferredRolePin(effective, claimedRecord, supplied.session);
    if (resolvedEffective !== effective) stamp = resolvedEffective;
  }
  // E3 join: enforced when a binding exists (prior or stamped here) or on
  // terminal reports. Unbound legacy progress reports keep pre-slice
  // behaviour (the session-conflict check above), preserving pr-follow.
  // ORCH-03 distinct terminal evidence (bound tasks only): a READY/CLOSED
  // report carrying fresh evidence must be E3-joined to a reporter in a
  // DISTINCT successor PEW run (not the bound run itself) whose journal
  // role stamp differs from the bound developer role and, on a
  // state-changing report, whose session differs from the previous
  // reporter session; READY requires a reviewer/tests-expert stamp and
  // CLOSED a verifier stamp. Self-review inside the bound run (same run,
  // same role stamp, or reused developer session) is refused before
  // persist, including the no-stamp-at-bind case.
  // A missing stamp keeps the fail-closed assertE3Join path below
  // unchanged. Same-state terminal replays skip the run/session clauses
  // (the binding then already names the reviewer/verifier run).
  let e3Binding = resolvedEffective;
  const terminalEvidence = terminal && Boolean(opts.evidence_binding ?? opts.evidenceBinding);
  if (claimedRecord && resolvedEffective && terminalEvidence && supplied?.session) {
    const reporterAgent = recordAgents(claimedRecord).find((agent) => agentSessionIdsOf(agent).includes(supplied.session)) ?? null;
    const reporterRoles = reporterAgent ? stampedRolesForAgent(claimedRecord, reporterAgent).filter(Boolean) : [];
    const boundRole = resolvedEffective.expectedRole ?? null;
    const previousSession = normalizeIdentity(prev.identity)?.session ?? null;
    const reusedSession = Boolean(previousSession && supplied.session === previousSession && prev.state !== opts.state);
    const sameRun = Boolean(bound && claimed && claimed === bound.runId && prev.state !== opts.state);
    if (reporterRoles.length === 1) {
      const roleForState = opts.state === "CLOSED"
        ? reporterRoles[0] === "verifier"
        : reporterRoles[0] === "reviewer" || reporterRoles[0] === "tests-expert";
      // Same-state replay from the already-bound successor run: the
      // binding now legitimately pins that successor's own role, so
      // role equality alone is not self-review (roleForState still
      // applies, keeping a wrong-role replay refused).
      const sameStateBoundReplay = Boolean(bound && claimed && claimed === bound.runId && prev.state === opts.state);
      // WORKING->READY/CLOSED continuation by the bound successor itself:
      // the first successor report was refused on predecessor-session
      // reuse above, so this exemption covers only continuation after a
      // legitimate distinct-session bind. The binding already names a successor run (its journal cites the
      // predecessor it succeeded) pinned to the reporter's own
      // reviewer/verifier role, so sameRun/sameRole/reusedSession against
      // that successor binding are not self-review -- the reporter is
      // checked for distinctness from the predecessor worker run it
      // succeeded, not from its own earlier WORKING report. Same-identity
      // WORKING->READY under the original bound worker run (no cited
      // predecessor) still hits sameRun below and is refused.
      const predecessorRunId = bound?.parentRunId ?? bound?.sourceRunId ?? null;
      if (bound?.predecessorSession && supplied.session === bound.predecessorSession) {
        throw new Error(`self-review refused for task ${opts.task}: terminal evidence reporter session ${supplied.session} reuses the predecessor worker session; a distinct reviewer/verifier session is required (ORCH-03)`);
      }
      const boundSuccessor = Boolean(bound && claimed === bound.runId && predecessorRunId && predecessorRunId !== bound.runId);
      const successorContinuing = Boolean(boundSuccessor && boundRole && reporterRoles[0] === boundRole && roleForState);
      // Direct successor report (claimed run differs from bound run): distinctness
      // is against the predecessor's persisted role. The deferred pin
      // above already resolved the successor binding to the reporter's
      // own role, so comparing against boundRole there would refuse
      // every direct reviewer/verifier successor as same-role.
      const directSuccessor = Boolean(bound && claimed && claimed !== bound.runId);
      const distinctBoundRole = directSuccessor ? (bound.expectedRole ?? null) : boundRole;
      const sameRole = Boolean(distinctBoundRole && reporterRoles[0] === distinctBoundRole && !sameStateBoundReplay && !successorContinuing);
      if (sameRole || (reusedSession && !successorContinuing) || (sameRun && !successorContinuing) || !roleForState) {
        throw new Error(`self-review refused for task ${opts.task}: terminal evidence reporter role ${reporterRoles[0]} session ${supplied.session} in PEW run ${claimedRecord.id} is not distinct from the bound developer execution (bound role ${boundRole ?? "unpinned"}, previous session ${previousSession ?? "none"}); a distinct reviewer/verifier run, agent and session are required (ORCH-03)`);
      }
      // Re-pin only on a fresh/deferred successor binding: an already
      // pinned expectedAgentId (bound successor or same-run) must match
      // the reporter, never be replaced by it.
      const pinnedAgentId = resolvedEffective.expectedAgentId ?? null;
      if (pinnedAgentId && reporterAgent?.id && pinnedAgentId !== reporterAgent.id) {
        throw new Error(`self-review refused for task ${opts.task}: terminal evidence reporter agent ${reporterAgent.id} does not match the bound agent ${pinnedAgentId} in PEW run ${claimedRecord.id}; a distinct reviewer/verifier agent is required (ORCH-03)`);
      }
      e3Binding = { ...resolvedEffective, expectedRole: reporterRoles[0], ...(reporterAgent?.id ? { expectedAgentId: pinnedAgentId ?? reporterAgent.id } : {}) };
      delete e3Binding.rolePinPending;
      if (!reporterAgent?.id && !pinnedAgentId) delete e3Binding.expectedAgentId;
      // Persist the successor's real journal role (not the predecessor's
      // copied expectedRole from successorBinding): a later non-terminal
      // report from this reviewer/verifier successor must join under its
      // own role, and a different-role report under it must mismatch.
      stamp = e3Binding;
    } else if (sameRun && !boundRole) {
      // No stamp pinned at bind and no reporter stamp to verify: the
      // distinct-run clause still applies fail-closed. With a pinned
      // role, assertE3Join below owns the refusal (role stamp mismatch).
      throw new Error(`self-review refused for task ${opts.task}: terminal evidence reporter session ${supplied.session} in PEW run ${claimedRecord.id} is the bound run itself with no role stamp to verify; a distinct reviewer/verifier run, agent and session are required (ORCH-03)`);
    } else if (bound && terminalEvidence) {
      // Direct successor (or bound successor) with no journal role stamp
      // on the reporter agent: terminal evidence cannot be joined to a
      // reviewer/verifier role, so refuse fail-closed.
      throw new Error(`self-review refused for task ${opts.task}: terminal evidence reporter session ${supplied.session} in PEW run ${claimedRecord.id} has no reviewer/verifier role stamp to verify; a stamped distinct reviewer/verifier agent is required (ORCH-03)`);
    }
  }
  // No-session bypass: with no pinned role assertE3Join cannot refuse
  // on role grounds, so any bound-run terminal report with evidence
  // (state-changing or same-state) and no reporter session is refused
  // here fail-closed; a distinct successor must be verified through its
  // reporter session. With a pinned role assertE3Join below owns it.
  if (claimedRecord && resolvedEffective && terminalEvidence && !supplied?.session && bound && !resolvedEffective.expectedRole) {
    throw new Error(`self-review refused for task ${opts.task}: terminal evidence reporter session is missing in PEW run ${claimedRecord.id}, with no pinned role stamp to verify; a distinct reviewer/verifier run, agent and session are required (ORCH-03)`);
  }
  // D2 (#353): a transition into READY requires a journal-verified claim
  // joined to the reporter (session matched to a journal agent) or a
  // pinned role/agent binding; a bare run id with neither is not joined.
  // Non-terminal states keep the legacy unbound path, and same-state READY
  // replays are grandfathered. Supervisor-pinned (terminalJournal); legacy
  // mode only at known callsites (CLI main). CLOSED is gated separately by
  // the reporter inventory immediately below (#360), in every mode.
  if (terminalJournal === "required" && opts.state === "READY" && prev.state !== "READY" && prev.state !== "CLOSED") {
    const joined = Boolean(claimedRecord && supplied?.session
      && recordAgents(claimedRecord).some((agent) => agentSessionIdsOf(agent).includes(supplied.session)));
    const pinned = Boolean(resolvedEffective?.expectedRole || resolvedEffective?.expectedAgentId);
    if (!claimedRecord || (!joined && !pinned)) {
      throw new Error(`terminal READY report for task ${opts.task} requires a PEW journal claim joined to the reporter session or a pinned role/agent binding; unbound READY is refused fail-closed (#353 D2)`);
    }
  }
  // CLOSED reporter inventory (#360): doctrine resolved — the default
  // closure path is a verifier SUCCESSOR (the run that succeeds the worker
  // run closes with its own verifier stamp); the master's post-decision act
  // (supervision.md) remains only as the narrow master-act exception (c).
  // A developer/same-run reporter can never close its own work. Bound tasks
  // fail closed (throw, nothing persisted) outside the inventory; unbound
  // records keep the legacy BLOCKED-downgrade path below because no pinned
  // inventory exists to check them against. Allowed:
  //   (a) the bound expectedRole is verifier-class ("verifier"), or
  //   (b) the claimed successor record carries a verifier journal stamp, or
  //   (c) master act: reporter session joins the bound expectedAgentId in
  //       the claimed record AND a fresh evidence binding is present.
  // Same-state CLOSED replays are not transitions and skip this gate.
  if (opts.state === "CLOSED" && prev.state !== "CLOSED" && bound) {
    const verifierClass = (role) => role === "verifier";
    const masterActAgent = claimedRecord && resolvedEffective?.expectedAgentId
      ? recordAgents(claimedRecord).find((agent) => agent.id === resolvedEffective.expectedAgentId) ?? null
      : null;
    const allowed = verifierClass(bound.expectedRole)
      || Boolean(claimedRecord && claimed && claimed !== bound.runId
        && journalStampedRole(claimedRecord, { session: supplied?.session ?? null }) === "verifier")
      || Boolean(terminalEvidence && supplied?.session && masterActAgent
        && agentSessionIdsOf(masterActAgent).includes(supplied.session));
    if (!allowed) {
      throw new Error(`CLOSED refused for task ${opts.task}: reporter is not in the CLOSED inventory (bound role ${bound.expectedRole ?? "unpinned"}, claimed run ${claimed ?? "none"}); close from a verifier-bound task, a verifier-stamped successor run, or as a master act joining the bound expectedAgentId session with a fresh evidence binding (#360)`);
    }
  }
  if (claimedRecord && (resolvedEffective || terminal)) {
    assertE3Join({ record: claimedRecord, binding: e3Binding, session: supplied?.session ?? null, task: opts.task });
  }
  // CAME-02 recheck on every transition (see recheckMissionBinding):
  // refusal throws like every other admission gate (nothing persisted).
  recheckMissionBinding(prev, dir, (stamp ?? bound)?.worktreePath ?? null);
  return attachFirstClaimMission(stamp ?? bound, firstClaimMission);
}

function bindTaskWithSupervisor(opts, reader) {
  if (!opts?.task) throw new Error("--task is required");
  const runId = opts.pew_run_id ?? opts.pewRunId ?? opts["pew-run-id"] ?? opts.runId ?? null;
  if (!runId) throw new Error("--pew-run-id is required to bind a task to a PEW run");
  if (typeof runId !== "string" || !RUN_ID.test(runId)) throw new Error(`invalid PEW run identifier: ${runId}`);
  // Supervisor-pinned expectations (E3): recorded on the binding and
  // enforced at report time against journal records, never trusted from
  // the reporter. A supervisor caller pin wins; otherwise expectedRole
  // is journal-derived at bind from the bound agent's settings stamp
  // (B4), never caller-supplied at report time. When bind cannot select
  // an agent, the binding records rolePinPending and the first report
  // or interaction carrying a claimed session pins the stamp of the
  // session-selected agent. Absent stamp and no caller pin = recorded
  // residual, no role check. expectedAgentId has no journal-derived
  // fallback.
  const callerExpectedRole = opts.expectedRole ?? opts.expected_role ?? opts["expected-role"] ?? opts.role ?? null;
  let expectedRole = callerExpectedRole;
  const expectedAgentId = opts.expectedAgentId ?? opts.expected_agent_id ?? opts["expected-agent-id"] ?? null;
  const dir = runDir(opts);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, fileFor(opts.task));
  const nowMs = resolveNow(opts.now);
  const now = new Date(nowMs).toISOString();
  let entry = null;
  let alreadyBound = false;
  // Bindings in sibling mailbox runs share one admission lock: per-file locks
  // alone let two concurrent binds in different run directories both pass
  // the sibling scan. Lock order is admission -> file; report never takes
  // the admission lock while holding the file lock, so there is no inversion.
  const runLocked = () => withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
    if (prev.state === "CLOSED") throw new Error(`cannot bind CLOSED task ${opts.task}`);
    const prevBound = prev.pew_binding && typeof prev.pew_binding === "object" ? prev.pew_binding : null;
    if (prevBound?.runId === runId) {
      // Idempotent rebind must not print BOUND on a stale cache: revalidate
      // against the journal (missing or terminal run -> refuse, no persist).
      const existing = pewRecordFor(reader, runId);
      if (!existing || existing.id !== runId) {
        throw new Error(`PEW run ${runId} is not found in the local journal`);
      }
      if (isPewTerminal(existing.state)) {
        throw new Error(`PEW run ${runId} is terminal (${existing.state}); cannot bind a new execution`);
      }
      assertTypedPewBudget(existing);
      assertAgentGraph(existing);
      // CAME-02: a rebind re-runs mission scope (revocation is bind-time
      // effective) before any persist decision below.
      const mission = missionBindingForBind({
        opts, dir, prev, record: existing,
        worktreePath: prevBound.worktreePath ?? null, nowMs: Date.now(),
      });
      const missionBinding = mission?.binding ?? null;
      const mergedRequiredChecks = mission ? mergeMissionRequiredChecks(prev.required_checks, mission.requiredChecks) : null;
      // READY is terminal-verified: an idempotent rebind must not change
      // the mission binding or add unsatisfied mission required_checks
      // while leaving the record READY unverified. Identical rebinds keep
      // the existing no-op; non-READY rebind semantics are unchanged.
      if (prev.state === "READY" && mission) {
        const bindingChanged = Boolean(missionBinding && (!prev.mission_binding
          || missionBinding.mission_id !== prev.mission_binding.mission_id
          || missionBinding.operation !== prev.mission_binding.operation));
        const passedChecks = new Set((Array.isArray(prev.checks) ? prev.checks : [])
          .filter((check) => typeof check === "string" ? check.split("=").slice(1).join("=") === "PASS" : check?.status === "PASS")
          .map((check) => typeof check === "string" ? check.split("=")[0] : check.name)
          .filter(Boolean));
        const addedUnsatisfied = mergedRequiredChecks.filter((name) => !(prev.required_checks ?? []).includes(name) && !passedChecks.has(name));
        if (bindingChanged || addedUnsatisfied.length) {
          throw new Error(`cannot rebind READY task ${opts.task}: the rebind would change the mission binding or add mission required_checks not already satisfied on the READY record; refused (READY record untouched)`);
        }
      }
      // Refresh a still-pathless binding from the journal (worktree
      // recorded after the bind) and persist only that change; an
      // unchanged rebind stays a no-persist idempotent return.
      let refreshed = refreshBinding(prevBound, existing);
      if (!refreshed.expectedRole) {
        const agent = selectStampAgent(existing, {
          expectedAgentId: refreshed.expectedAgentId ?? expectedAgentId,
          session: opts.session ?? null,
        });
        if (!agent) {
          if (!refreshed.rolePinPending) refreshed = { ...refreshed, rolePinPending: true };
        } else {
          const stampedRole = journalStampedRole(existing, {
            expectedAgentId: refreshed.expectedAgentId ?? expectedAgentId,
            session: opts.session ?? null,
          });
          if (stampedRole) {
            refreshed = { ...refreshed, expectedRole: stampedRole };
            delete refreshed.rolePinPending;
          }
        }
      } else if (refreshed.rolePinPending) {
        refreshed = { ...refreshed };
        delete refreshed.rolePinPending;
      }
      const missionChanged = Boolean(missionBinding && (JSON.stringify(prev.mission_binding ?? null) !== JSON.stringify(missionBinding)
        || JSON.stringify(prev.required_checks ?? []) !== JSON.stringify(mergedRequiredChecks)));
      if (JSON.stringify(refreshed) === JSON.stringify(prevBound) && !missionChanged) {
        entry = prev;
      } else {
        assertWorktreeFreeForTask(dir, opts.task, refreshed, reader);
        entry = { ...prev, seq: (prev.seq ?? 0) + 1, updated_at: now, pew_binding: refreshed, ...(missionBinding ? { mission_binding: missionBinding, required_checks: mergedRequiredChecks } : {}) };
        persistEntry(dir, file, entry, { ...entry });
      }
      alreadyBound = true;
      return;
    }
    const record = pewRecordFor(reader, runId);
    if (!record || record.id !== runId) {
      throw new Error(`PEW run ${runId} is not found in the local journal`);
    }
    if (isPewTerminal(record.state)) {
      throw new Error(`PEW run ${runId} is terminal (${record.state}); cannot bind a new execution`);
    }
    // Invariant 7: typed PEW budget on the journal record or the bind
    // refuses before anything is persisted (nothing stamped, no record).
    assertTypedPewBudget(record);
    // E3 graph at bind (unknown parent / cycle / depth > 2 refuse before
    // anything is stamped). The session/role join needs the reporter
    // session, which supervisor pre-launch pinning usually does not
    // supply; when supplied it is enforced here too, otherwise at report.
    assertAgentGraph(record);
    let rolePinPending = false;
    if (!expectedRole) {
      const agent = selectStampAgent(record, { expectedAgentId, session: opts.session ?? null });
      if (!agent) {
        rolePinPending = true;
      } else {
        expectedRole = journalStampedRole(record, { expectedAgentId, session: opts.session ?? null });
      }
    }
    if (opts.session) {
      assertE3Join({ record, binding: { expectedRole, expectedAgentId }, session: opts.session, task: opts.task });
    }
    //NOTE: a pathless bind (no journal worktrees and no supplied ownership)
    // is intentional pre-launch pinning of the run only: there is no
    // worktree ownership to verify or claim. Supplied-but-unverifiable
    // ownership fails closed here, and a journal-identified worktree is
    // ownership-checked by assertWorktreeFreeForTask below.
    if (!record.worktrees?.length && (opts.worktreePath || opts.owner || opts.branch)) {
      throw new Error(`PEW run ${runId} has no worktree references; supplied worktree ownership cannot be verified and fails closed`);
    }
    if (opts.branch && record.worktrees?.length && !record.worktrees.some((item) => item.branch === opts.branch)) {
      throw new Error(`branch ${opts.branch} does not match the PEW worktree reference for run ${runId}`);
    }
    // No branch inheritance from a pre-bind mailbox report: a branch the
    // journal does not identify cannot be bound to this run's worktree.
    // Resolve the worktree first (supplied branch, then supplied path,
    // then first branch-bearing entry): picking the first journal branch
    // before matching a supplied path would reject a valid bind to a
    // later worktree of a multi-worktree run as a branch/path mismatch.
    let worktree = record.worktrees?.find((item) => opts.branch && item.branch === opts.branch)
      ?? record.worktrees?.find((item) => opts.worktreePath && sameWorktreePath(item.path, opts.worktreePath))
      ?? record.worktrees?.find((item) => item.branch)
      ?? record.worktrees?.[0]
      ?? null;
    let branch = opts.branch ?? worktree?.branch ?? null;
    if (opts.worktreePath && record.worktrees?.length
      && !record.worktrees.some((item) => sameWorktreePath(item.path, opts.worktreePath))) {
      throw new Error(`worktree ${opts.worktreePath} does not match the PEW worktree reference for run ${runId}`);
    }
    if (opts.owner && worktree?.owner !== opts.owner) {
      throw new Error(`owner ${opts.owner} does not match the PEW worktree reference owner ${worktree?.owner ?? "none (unverifiable)"} for run ${runId}`);
    }
    let worktreePath = opts.worktreePath ?? worktree?.path ?? null;
    if (branch) {
      const listingRoot = worktreePath && existsSync(worktreePath) ? worktreePath : (record.cwd ?? process.cwd());
      const listing = gitOutput(listingRoot, ["worktree", "list", "--porcelain"]);
      if (listing !== null) {
        const found = parseWorktreeEntries(listing).find((item) => item.branch === branch);
        if (!found) throw new Error(`branch ${branch} is not checked out in a local worktree`);
        if (worktreePath && !sameWorktreePath(found.path, worktreePath)) {
          throw new Error(`branch ${branch} worktree path ${found.path} does not match the bound worktree ${worktreePath}`);
        }
        worktreePath ??= found.path;
      } else {
        throw new Error(`branch ${branch} cannot be verified against a local worktree`);
      }
    }
    if (prevBound) {
      if (!canSupersede(reader, prevBound, record)) {
        throw new Error(`second active execution for task ${opts.task}: bound to PEW run ${prevBound.runId}, claimed ${runId}`);
      }
    }
    scanSiblings({
      task: opts.task, dir, file, reader, effectiveClaimed: runId, claimedRecord: record,
      localBound: prevBound, suppliedSession: undefined,
    });
    // Invariant 4 at the supervisor gate: one task owner per PEW run +
    // worktree. The same run on a different worktree (fanout) stays admitted.
    assertWorktreeFreeForTask(dir, opts.task, { branch, worktreePath }, reader);
    // CAME-02: fail-closed mission gate after the typed-budget gate and
    // worktree resolution, before anything is stamped or persisted.
    // Successor in another run: no local mission_binding and no mission
    // intent in opts, but a sibling run carries one -> recheck and carry
    // that mission forward instead of stamping a legacy binding. Declared
    // mission intent always goes through the normal opts path above.
    const declaresMission = Boolean(missionIdOf(opts) || missionOperationOf(opts) || opts.mission);
    const carriedMission = !declaresMission && !prev?.mission_binding
      ? siblingMissionBinding(dir, file, opts.task)
      : null;
    const mission = carriedMission
      ? missionBindingForBind({ opts: { ...opts, mission_id: carriedMission.mission_id, operation: carriedMission.operation ?? null }, dir, prev, record, worktreePath, nowMs: Date.now() })
      : missionBindingForBind({ opts, dir, prev, record, worktreePath, nowMs: Date.now() });
    const missionBinding = mission?.binding ?? null;
    const binding = {
      ...bindingFromRecord(record, { branch, worktreePath, expectedRole, expectedAgentId, rolePinPending, predecessorSession: prevBound ? (normalizeIdentity(prev.identity)?.session ?? null) : null, baseCommit: prevBound?.baseCommit ?? null }),
      owner: opts.owner ?? worktree?.owner ?? null,
    };
    // Bind creates the pre-launch ASSIGNED record for a fresh binding; it
    // never creates a terminal-evidence state, which only the report path
    // may reach with checks and verified evidence (E7). A new binding does
    // not inherit the previous attempt's state, candidate, checks or
    // evidence: a successor bind on a READY record starts a fresh attempt
    // that must report WORKING and re-earn terminal evidence.
    if (!prev.state && (opts.state === "READY" || opts.state === "CLOSED")) {
      throw new Error(`cannot bind task ${opts.task} in terminal-evidence state ${opts.state}; bind stamps the pre-launch ASSIGNED record`);
    }
    const state = "ASSIGNED";
    const messageId = requestId("bind", opts.id, { task: opts.task, runId });
    entry = {
      ...prev,
      v: "repo-orchestrator/v1",
      kind: "progress",
      run: prev.run ?? opts.run ?? process.env.ORCH_RUN ?? null,
      task: opts.task,
      agent: prev.agent ?? null,
      seq: (prev.seq ?? 0) + 1,
      message_id: messageId,
      message_ids: messageHistory(prev, messageId),
      state,
      lifecycle: deriveLifecycle(state),
      phase: prev.phase ?? null,
      branch: branch ?? (prevBound ? null : prev.branch ?? null),
      summary: prev.summary ?? opts.summary ?? "",
      checks: [],
      // Checks recorded at bind only: no results exist yet and this
      // bind performs no operation. checksPass enforces them at the
      // terminal report before READY; the master executes the stamped
      // operation only after READY.
      required_checks: mission ? mergeMissionRequiredChecks(prev.required_checks, mission.requiredChecks) : (prev.required_checks ?? []),
      evidence_ref: null,
      evidence_binding: null,
      pew_binding: binding,
      ...(missionBinding ? { mission_binding: missionBinding } : {}),
      pending_ask: prev.pending_ask ?? null,
      usage: prev.usage ?? null,
      run_budget: prev.run_budget ?? null,
      budget_block: prev.budget_block ?? null,
      risks: prev.risks ?? [],
      next: prev.next ?? null,
      created_at: prev.created_at ?? now,
      updated_at: now,
    };
    delete entry.candidate;
    persistEntry(dir, file, entry, { ...entry });
  });
  const admissionRoot = siblingScanRoot(dir);
  // Bare run dirs (no sibling root) still serialize admission on a
  // dir-local lock: per-file locks alone let concurrent different-task
  // binds both pass the worktree scan, and concurrent one-shot override
  // consumption race. Lock order stays admission -> file.
  withLock(join(admissionRoot ?? dir, ".admission.lock"), runLocked);
  if (!opts.silent) process.stdout.write(alreadyBound
    ? `${entry.task} BOUND (already bound, journal revalidated) pew=${entry.pew_binding.runId} -> ${file}\n`
    : `${entry.task} BOUND pew=${entry.pew_binding.runId} -> ${file}\n`);
  return entry;
}

// Supervisor-only: the verifier argument must come from a mailbox supervisor
// (createMailboxSupervisor), never from a report caller. With requireProvider
// and no supervisor verifier the chain fails closed instead of reading env.
export function verifyBindingChain(dir, binding, expected, providerVerifier, { requireProvider = false, worktreePath = null } = {}) {
  if (!binding) return { status: "blocked", reason: "evidence binding is unavailable" };
  const shape = validateEvidenceBinding(binding, expected);
  if (shape.status !== "verified") return shape;
  const stored = validateStoredReviewEvidence(dir, binding, shape, worktreePath);
  if (stored.status !== "verified" || !requireProvider) return stored;
  const provider = verifyProviderEvidence(binding, providerVerifier, worktreePath);
  // `source` marks the layer that produced the result so the E9 override
  // in reportWithSupervisor can waive only a provider-layer unverified.
  return { ...provider, source: "provider" };
}

function replayTerminalEvidence(dir, prev, expected, providerVerifier, requireProvider = false) {
  if (!["READY", "CLOSED"].includes(prev.state)) return null;
  if (!prev.evidence_binding) return { status: "blocked", reason: "terminal reports must retain a candidate-bound evidence binding" };
  const result = verifyBindingChain(dir, prev.evidence_binding, expected, providerVerifier, { requireProvider, worktreePath: prev.pew_binding?.worktreePath ?? null });
  // Replay-safe delivery (E9): a terminal state accepted under a consumed
  // override replays as verified when the only failure left is the same
  // provider-layer unverified the override waived. The consumed override
  // is on the persisted record; nothing new is waived here.
  if (result?.status === "unverified" && result.source === "provider") {
    const consumed = Array.isArray(prev.overrides) ? prev.overrides : [];
    // Scope-match the consumed override to this binding: successor records
    // retain predecessor overrides, so task/run/candidate must all match
    // the replayed binding or the waiver does not carry over.
    const waived = consumed.find((item) => item?.scope === "provider_unverified" && item?.overrideId
      && item?.task === expected.task && item?.run === expected.run && item?.candidate === expected.candidate);
    if (waived) return { status: "verified", reason: `provider verification waived by consumed bounded override ${waived.overrideId} (replay)` };
  }
  return result;
}

// The ONLY place a provider verifier or verifier commands may be injected:
// whoever constructs the supervisor (extension entrypoint, mailbox CLI main,
// or a test harness acting as supervisor). Commands supplied here are still
// normalized to pinned absolute paths; a custom verifier function is recorded
// with null pinned commands so the persisted record stays honest.
export function createMailboxSupervisor({ verifierCommands, providerVerifier, pewRunReader, pewScanRoots, terminalJournal = "required" } = {}) {
  if (providerVerifier !== undefined && typeof providerVerifier !== "function") {
    throw new Error("supervisor providerVerifier must be a function");
  }
  if (terminalJournal !== "required" && terminalJournal !== "legacy") {
    throw new Error("supervisor terminalJournal must be required or legacy");
  }
  if (pewRunReader !== undefined && typeof pewRunReader !== "function") {
    throw new Error("supervisor pewRunReader must be a function");
  }
  // Pinned at construction (F6 seam): the default reader scans the local PEW
  // journal roots captured here; per-report injection is refused below.
  const pinnedPewReader = pewRunReader ?? createPewRunReader({ scanRoots: pewScanRoots });
  const pinned = Object.freeze(verifierCommands
    ? {
        gga: pinVerifierCommand(verifierCommands.gga, process.env),
        gentle: pinVerifierCommand(verifierCommands.gentle, process.env),
        engram: pinVerifierCommand(verifierCommands.engram, process.env),
      }
    : providerVerifier
      ? { gga: null, gentle: null, engram: null }
      : resolvePinnedVerifierCommands(process.env));
  const supervisorVerifier = providerVerifier
    ?? (({ binding, worktreePath }) => verifyExternalEvidence(binding, pinned, worktreePath));
  return Object.freeze({
    verifierCommands: pinned,
    pewRunReader: pinnedPewReader,
    report: (opts) => reportWithSupervisor(opts, supervisorVerifier, pinned, pinnedPewReader, terminalJournal),
    bindTask: (opts) => bindTaskWithSupervisor(opts, pinnedPewReader),
    ask: (opts) => askWithSupervisor(opts, pinnedPewReader),
    reply: (opts) => replyWithSupervisor(opts, pinnedPewReader),
    verifyBindingChain: (dir, binding, expected, options = {}) =>
      verifyBindingChain(dir, binding, expected, supervisorVerifier, options),
    replayTerminalEvidence: (dir, prev, expected, requireProvider = false) =>
      replayTerminalEvidence(dir, prev, expected, supervisorVerifier, requireProvider),
  });
}

let defaultSupervisor = null;

export function report(opts) {
  defaultSupervisor ??= createMailboxSupervisor();
  return defaultSupervisor.report(opts);
}

function currentAgentName() {
  return String(process.env.ORCH_AGENT || "").trim();
}

function isHerdrAgentName(value) {
  return HERDR_AGENT_NAME.test(value) && !PI_SESSION_ID.test(value);
}

// Name-only joining credits a pending task to an unrelated live agent when a
// pane or agent name is reused. Correlate only when the record carries
// identity; legacy records remain DECIDE/unverified until reconciled.
function nameBasedFlag(entry, agent, now, staleMs) {
  const live = agent?.agent_status;
  if (!agent) return "GONE";
  if (!["working", "idle", "done", "blocked", "unknown"].includes(live)) return "DECIDE";
  if (live === "unknown") return "DECIDE";
  if (entry.pending_ask) return "ASK";
  if (live === "blocked") return "NEEDS_HUMAN";
  if (PENDING.has(entry.state) && (live === "idle" || live === "done")) return "SILENT";
  if (PENDING.has(entry.state) && live === "working" && now - Date.parse(entry.updated_at) > staleMs) return "STALE";
  if (!PENDING.has(entry.state)) return "DECIDE";
  return "OK";
}

export function classifyLiveness(entry, agent, now, staleMs) {
  if (entry.state === "CLOSED" && entry.lifecycle && entry.lifecycle !== "closed") {
    return { flag: "DECIDE", state: "decide", reason: `lifecycle says ${entry.lifecycle} but state is CLOSED` };
  }
  if (entry.state === "CLOSED") {
    const live = agent?.agent_status;
    const record = normalizeIdentity(entry.identity);
    const current = liveIdentity(agent);
    const mismatched = IDENTITY_FIELDS.filter((field) => isPresent(record?.[field]) && isPresent(current?.[field]) && record[field] !== current[field]);
    const incomplete = IDENTITY_FIELDS.filter((field) => !isPresent(record?.[field]) || !isPresent(current?.[field]));
    if (!agent) return { flag: "GONE", state: "decide", reason: "closed task agent is gone; master reconciliation required" };
    if (!["working", "idle", "done"].includes(live) || !record || !current || mismatched.length || incomplete.length) {
      return { flag: "DECIDE", state: "decide", reason: "closed task liveness or identity is unavailable; master reconciliation required" };
    }
    return { flag: "OK", state: "closed", reason: `closed task identity matches: record=${identityText(record)} live=${identityText(current)}` };
  }
  // A lifecycle that contradicts the state must not silently close a task.
  if (entry.lifecycle === "closed") return { flag: "DECIDE", state: "decide", reason: `lifecycle says closed but state is ${entry.state}` };
  const flag = nameBasedFlag(entry, agent, now, staleMs);
  if (!agent) return { flag: "GONE", state: "decide", reason: "no live agent; master reconciliation required" };

  const record = normalizeIdentity(entry.identity);
  if (!record) return { flag: "DECIDE", state: "unverified", reason: "legacy record has no identity; master reconciliation required" };

  const live = liveIdentity(agent);
  if (!live) return { flag: "DECIDE", state: "unverified", reason: `record identity ${identityText(record)}; live agent reports no identity` };

  const incomplete = IDENTITY_FIELDS.filter((f) => !isPresent(record[f]) || !isPresent(live[f]));
  if (incomplete.length) {
    return { flag: "DECIDE", state: "unverified", reason: `identity incomplete: record=${identityText(record)} live=${identityText(live)}` };
  }
  const mismatched = IDENTITY_FIELDS.filter((f) => isPresent(record[f]) && isPresent(live[f]) && record[f] !== live[f]);
  if (mismatched.length) {
    return { flag: "DECIDE", state: "decide", reason: `identity mismatch: record=${identityText(record)} live=${identityText(live)}` };
  }
  return { flag, state: "live", reason: `identity matches: record=${identityText(record)} live=${identityText(live)}` };
}

export function classify(entry, agent, now, staleMs) {
  return classifyLiveness(entry, agent, now, staleMs).flag;
}

function normalizeRunBudget(budget) {
  if (!isPresent(budget)) return null;
  let value = budget;
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { throw new Error("run budget must be a JSON object"); }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("run budget must be a JSON object");
  const normalized = {};
  for (const [dimension, limit] of Object.entries(value)) {
    if (!RUN_BUDGET_DIMENSIONS.includes(dimension)) throw new Error(`unknown run budget dimension: ${dimension}`);
    if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 0) {
      throw new Error(`run budget ${dimension} must be a non-negative number`);
    }
    normalized[dimension] = limit;
  }
  return Object.keys(normalized).length ? normalized : null;
}

// Documented knobs, in order: the report's own budget, then ORCH_RUN_BUDGET as
// JSON, then no ceiling at all.
// E6: this mailbox ceiling is an ADVISORY echo only (F15). PEW WorkflowBudget
// is the sole budget authority; budget_exhausted resumes in place via
// workflow_resume with a PEW-raised budget under the same runId. The echo
// is recorded (run_budget/budget_block) but never blocks a transition, so
// a stale mailbox ceiling can never veto a PEW-raised budget. The hard
// typed-budget gate lives at bindTask (assertTypedPewBudget, invariant
// 7): a run whose journal record lacks a typed budget/budgetVersion
// cannot be bound at all, so the advisory echo is never load-bearing.
function resolveRunBudget(opts = {}) {
  return normalizeRunBudget(opts.budget ?? process.env.ORCH_RUN_BUDGET);
}

function resolveNow(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && Number.isFinite(Date.parse(value))) return Date.parse(value);
  return Date.now();
}

function usageDelta(value, label) {
  if (!isPresent(value)) return UNKNOWN;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${label} must be a non-negative number`);
  }
  return value;
}

function addUsage(total, delta) {
  return total === UNKNOWN || delta === UNKNOWN ? UNKNOWN : total + delta;
}

function accumulateUsage(prev, opts, nowMs) {
  const prior = prev.usage ?? {};
  const input = opts.usage ?? {};
  const previousAt = Date.parse(prev.updated_at ?? "");
  // Wall clock is measurable from the injected clock, so it starts at a true
  // zero; elapsed time between reports is credited to the reporting phase.
  const elapsed = Number.isFinite(previousAt) ? Math.max(0, nowMs - previousAt) : 0;
  const phase = opts.phase ?? prev.phase ?? "unphased";
  const deltas = {
    agent_launches: usageDelta(input.agent_launches, "usage.agent_launches"),
    tokens: usageDelta(input.tokens, "usage.tokens"),
    cost_usd: usageDelta(input.cost_usd, "usage.cost_usd"),
    wall_ms: elapsed,
    phase,
  };
  const phases = { ...(prior.phases ?? {}) };
  phases[phase] = (phases[phase] ?? 0) + elapsed;
  // A metric absent from the prior record has no history yet, so its total is
  // the new delta; a prior recorded as unknown keeps the total unknown.
  const base = (metric) => (prior[metric] === undefined ? 0 : prior[metric]);
  return {
    agent_launches: addUsage(base("agent_launches"), deltas.agent_launches),
    tokens: addUsage(base("tokens"), deltas.tokens),
    cost_usd: addUsage(base("cost_usd"), deltas.cost_usd),
    wall_ms: addUsage(base("wall_ms"), elapsed),
    phases,
    last: deltas,
  };
}

function budgetExceeded(usage, budget) {
  if (!budget) return null;
  for (const dimension of RUN_BUDGET_DIMENSIONS) {
    const limit = budget[dimension];
    const observed = usage[dimension];
    if (typeof limit === "number" && typeof observed === "number" && observed > limit) {
      return { dimension, limit, observed };
    }
  }
  return null;
}

const formatDuration = (ms) => (ms >= 60_000 ? `${Math.round(ms / 60_000)}m` : `${Math.round(ms / 1000)}s`);

// Compact usage column reused by the status dashboards and the CLI.
export function usageSummary(usage, budgetBlock = null) {
  if (!usage) return "-";
  const metric = (value) => (typeof value === "number" ? String(value) : UNKNOWN);
  const wall = typeof usage.wall_ms === "number" ? formatDuration(usage.wall_ms) : UNKNOWN;
  const prefix = budgetBlock ? `!${budgetBlock.dimension} ${budgetBlock.observed}>${budgetBlock.limit} ` : "";
  return `${prefix}launches=${metric(usage.agent_launches)} wall=${wall} tokens=${metric(usage.tokens)} cost=${metric(usage.cost_usd)}`;
}

export function parse(argv) {
  const opts = { check: [], risk: [] };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "");
    const next = argv[i + 1];
    if (key === "json" && (next === undefined || next.startsWith("--"))) {
      opts.json = "true";
      continue;
    }
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for ${argv[i - 1]}`);
    if (key === "check" || key === "checks") opts.check.push(value);
    else if (key === "risk" || key === "risks") opts.risk.push(value);
    else if (key === "question-id") opts.question_id = value;
    else if (key === "required-check" || key === "required-checks") {
      opts.required_checks ??= [];
      opts.required_checks.push(value);
    } else if (key === "mission-id") opts.mission_id = value;
    else if (key === "operation") opts.operation = value;
    else if (key === "pew-run-id") opts.pew_run_id = value;
    else if (key === "override") {
      opts.override = JSON.parse(value);
    } else if (key === "evidence-binding") {
      opts.evidence_binding = JSON.parse(value);
    } else opts[key] = value;
  }
  return opts;
}

export function runDir(opts) {
  if (opts?.dir) {
    const dir = String(opts.dir);
    if (!isAbsolute(dir) || dir.split(/[\\/]+/).includes("..")) throw new Error(`invalid orchestration directory: ${opts.dir}`);
    return resolve(dir);
  }
  const run = opts?.run ?? process.env.ORCH_RUN;
  if (!run) throw new Error("--run (or ORCH_RUN) is required");
  if (typeof run !== "string" || !RUN_ID.test(run)) throw new Error(`invalid run identifier: ${run}`);
  if (process.env.ORCH_DIR) return resolve(process.env.ORCH_DIR, run);
  const git = spawnSync("git", ["rev-parse", "--git-common-dir"], { encoding: "utf8" });
  if (git.status !== 0) throw new Error("not inside a git repository; set ORCH_DIR");
  return join(resolve(git.stdout.trim()), "orchestrator", run);
}

export const fileFor = (task) => `${task.replace(/[^A-Za-z0-9._-]/g, "-")}.json`;

function assertTaskRecord(prev, task) {
  if (prev.task && prev.task !== task) {
    throw new Error(`task mailbox collision: ${task} maps to a record for ${prev.task}`);
  }
}

// A missing record is a first write; a corrupt one must not be overwritten
// silently, because that discards the only persisted state of a task.
function readEntry(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return {};
    throw err;
  }
}

function persistEntry(dir, file, entry, event) {
  const eventsFile = join(dir, "events.jsonl");
  const eventId = event.event_id ?? createHash("sha256")
    .update(`${entry.task ?? ""}\0${entry.message_id ?? ""}\0${entry.seq ?? ""}`)
    .digest("hex");
  const persistedEvent = { ...event, event_id: eventId };
  const existingEvents = existsSync(eventsFile)
    ? readFileSync(eventsFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
    : [];
  const tempFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tempFile, `${JSON.stringify(entry, null, 2)}\n`, { flag: "wx" });
    renameSync(tempFile, file);
  } finally {
    cleanupTempFile(tempFile);
  }
  if (!existingEvents.some((item) => item.event_id === eventId)) {
    appendFileSync(eventsFile, `${JSON.stringify(persistedEvent)}\n`);
  }
}

function notifyMaster(opts, message) {
  const master = opts.notify ?? process.env.ORCH_MASTER;
  const sender = currentAgentName() || (opts.agent === master ? opts.agent : "");
  if (master && master !== sender) notifyAgent(master, message, { nonBlocking: opts.nonBlocking ?? true, sender });
}

function cleanupTempFile(tempFile) {
  if (!existsSync(tempFile)) return;
  try { unlinkSync(tempFile); } catch (error) { if (error.code !== "ENOENT") process.emitWarning(`[ORCH_EVIDENCE_CLEANUP_FAILED] ${error.message}`); }
}

// Store large evidence payloads into deduplicated files to protect context windows
export function storeEvidence(dir, content) {
  const hash = createHash("sha256").update(content).digest("hex");
  const evidenceDir = join(dir, "evidence");
  mkdirSync(evidenceDir, { recursive: true });
  const evidenceFile = join(evidenceDir, `${hash}.txt`);
  const tempFile = `${evidenceFile}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tempFile, content, { flag: "wx" });
    try {
      linkSync(tempFile, evidenceFile);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const existing = readFileSync(evidenceFile, "utf8");
      if (createHash("sha256").update(existing).digest("hex") !== hash) {
        throw new Error(`evidence file hash mismatch: ${evidenceFile}`);
      }
    }
  } finally {
    cleanupTempFile(tempFile);
  }
  return `ref:sha256:${hash}`;
}

export function readEvidence(dir, ref) {
  if (!ref || typeof ref !== "string" || !ref.startsWith("ref:sha256:")) {
    throw new Error(`invalid evidence reference: ${ref}`);
  }
  const hash = ref.replace(/^ref:sha256:/, "").trim();
  if (!EVIDENCE_HASH.test(hash)) throw new Error(`invalid evidence reference: ${ref}`);
  const evidenceDir = join(dir, "evidence");
  const exactFile = join(evidenceDir, `${hash}.txt`);
  const candidates = existsSync(exactFile)
    ? [exactFile]
    : existsSync(evidenceDir)
      ? readdirSync(evidenceDir).filter((f) => f.startsWith(hash) && f.endsWith(".txt")).map((f) => join(evidenceDir, f))
      : [];
  for (const file of candidates) {
    const content = readFileSync(file, "utf8");
    if (createHash("sha256").update(content).digest("hex").startsWith(hash)) return content;
  }
  throw new Error(`evidence not found or hash mismatch for reference: ${ref}`);
}

// One reader for the dashboard, the loop and any other consumer, so they can
// never disagree about which records exist.
export function readReports(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => readEntry(join(directory, file)))
    .filter((entry) => typeof entry?.task === "string" && entry.task);
}

export function latestReport(directory, task) {
  return readReports(directory)
    .filter((entry) => entry.task === task)
    .sort((left, right) => (left.seq ?? 0) - (right.seq ?? 0) || String(left.updated_at).localeCompare(String(right.updated_at)))
    .at(-1) ?? null;
}

//NOTE: the herdr CLI below is this control plane's own runtime surface
//(pane/agent prompts and liveness), not pi-herdsman delegation tools
//(docs/pi-herdsman-boundary.md: sharing the Herdr runtime is allowed).
export function notifyAgent(agent, message, { nonBlocking = true, sender = currentAgentName() } = {}) {
  const recipient = String(agent ?? "").trim();
  const current = String(sender ?? "").trim();
  if (!isHerdrAgentName(recipient) || (current && recipient === current)) return false;
  try {
    if (nonBlocking) {
      const child = spawn("herdr", ["agent", "prompt", recipient, message], {
        stdio: "ignore",
        detached: true,
      });
      child.on("error", (error) => {
        process.emitWarning(`[ORCH_NOTIFY_FAILED] ${error.message}`);
      });
      child.unref?.();
      return true;
    }
    const sent = spawnSync("herdr", ["agent", "prompt", recipient, message], { encoding: "utf8" });
    if (sent.error || (sent.status !== null && sent.status !== 0)) {
      console.error(`notify to '${agent}' failed; report is still in the mailbox`);
      return false;
    }
    return true;
  } catch {
    // Notification failure cannot block report persistence
    return false;
  }
}

function reportWithSupervisor(opts, supervisorVerifier, providerVerification, pewReader = createPewRunReader(), terminalJournal = "required") {
  if (opts && typeof opts === "object" && (opts.pewRunReader !== undefined || opts.pewScanRoots !== undefined)) {
    throw new Error("pewRunReader is supervisor-only: construct a mailbox supervisor (createMailboxSupervisor) instead of injecting a PEW reader per report (ORCH-05 E2, invariant 12)");
  }
  if (opts && typeof opts === "object"
    && (opts.providerVerifier !== undefined || opts["provider-verifier"] !== undefined || opts.verifierCommands !== undefined)) {
    throw new Error("providerVerifier is supervisor-only: construct a mailbox supervisor (createMailboxSupervisor) instead of injecting a verifier per report (F6, invariant 12)");
  }
  const dir = runDir(opts);
  if (!opts.task) throw new Error("--task is required");
  if (!STATES.includes(opts.state)) throw new Error(`--state must be one of ${STATES.join(", ")}`);

  const rawChecks = opts.checks ?? opts.check ?? [];
  const checksArray = Array.isArray(rawChecks) ? rawChecks : [rawChecks];
  for (const c of checksArray) {
    const [name, ...statusParts] = typeof c === "string" ? c.split("=") : [];
    const status = statusParts.join("=");
    if (!name || !CHECKS.has(status)) throw new Error(`--check must be name=${[...CHECKS].join("|")}: ${c}`);
  }

  const rawRisks = opts.risks ?? opts.risk ?? [];
  const risksArray = Array.isArray(rawRisks) ? rawRisks : [rawRisks];
  const rawRequiredChecks = opts.required_checks ?? opts.requiredChecks ?? [];
  const requiredChecks = Array.isArray(rawRequiredChecks) ? rawRequiredChecks : [rawRequiredChecks];

  mkdirSync(dir, { recursive: true });
  const file = join(dir, fileFor(opts.task));

  let evidenceRef = null;
  if (opts.evidence) {
    evidenceRef = storeEvidence(dir, opts.evidence);
  }

  const nowMs = resolveNow(opts.now);
  const now = new Date(nowMs).toISOString();
  const terminalState = ["READY", "CLOSED"].includes(opts.state);
  const suppliedBinding = opts.evidence_binding ?? opts.evidenceBinding;
  let entry = null;

  // Same admission lock order as bindTask (admission -> file) so concurrent
  // reports/binds in sibling mailbox runs serialize their sibling scans.
  const runLocked = () => withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
    if (prev.state === "CLOSED" && opts.state !== "CLOSED") {
      throw new Error(`cannot reopen CLOSED task ${opts.task}`);
    }
    const run = opts.run ?? process.env.ORCH_RUN ?? prev.run;
    const candidate = opts.candidate ?? prev.candidate;
    let effectiveRequiredChecks = [...new Set([
      ...(Array.isArray(prev.required_checks) ? prev.required_checks : []),
      ...requiredChecks,
    ])];
    const candidateChanged = isPresent(opts.candidate) && opts.candidate !== (prev.candidate ?? null);
    const checksByName = new Map((!candidateChanged && Array.isArray(prev.checks) ? prev.checks : []).map((check) => [check.name, check.status]));
    for (const check of checksArray) {
      checksByName.set(check.split("=")[0], check.split("=").slice(1).join("="));
    }
    const currentChecks = [...checksByName].map(([name, status]) => ({ name, status }));
    const currentCheckStrings = currentChecks.map(({ name, status }) => `${name}=${status}`);
    const requiresTerminalEvidence = terminalState;
    const requestedBinding = suppliedBinding ?? (terminalState ? undefined : prev.evidence_binding);
    const reportIdPayload = {
      task: opts.task,
      run,
      candidate: opts.candidate,
      state: opts.state,
      summary: opts.summary,
      checks: currentCheckStrings,
      required_checks: effectiveRequiredChecks,
      evidence: evidenceRef,
      evidence_binding: opts.evidence_binding ?? opts.evidenceBinding,
      // E9: the override is part of report identity, so a replayed terminal
      // report cannot smuggle a consumed override past the one-shot check.
      override: opts.override ?? null,
      pane: opts.pane,
      session: opts.session,
      // The claimed PEW run is part of report identity: a heartbeat-shaped
      // replay under a different run id must reach admission, not replay.
      pew_run_id: claimedRunIdOf(opts),
      branch: opts.branch ?? prev.branch ?? null
    };
    let messageId = requestId("report", opts.id, reportIdPayload);
    if (prev.state === "CLOSED" && !messageWasSeen(prev, messageId)) {
      throw new Error(`cannot update CLOSED task ${opts.task}`);
    }
    const sameCurrentReport = prev.state === opts.state
      && prev.summary === (opts.summary ?? "")
      && JSON.stringify(prev.checks ?? []) === JSON.stringify(currentChecks)
      && (prev.candidate ?? null) === (candidate ?? null)
      && (opts.branch ?? prev.branch ?? null) === (prev.branch ?? null);
    const sameTerminalAttempt = terminalState && prev.state === "BLOCKED" && messageWasSeen(prev, messageId);
    if (!opts.id && !sameTerminalAttempt && !["READY", "CLOSED"].includes(prev.state) && messageWasSeen(prev, messageId) && !sameCurrentReport) {
      messageId = requestId("report", undefined, { ...reportIdPayload, after: prev.message_id });
    }
    const retryUnverifiedTerminal = prev.state === "BLOCKED" && terminalState && prev.evidence_binding?.status === "unverified";
    if (messageWasSeen(prev, messageId) && !retryUnverifiedTerminal) {
      // Replay must not bypass admission: a report first written before the
      // task was bound can heartbeat under an omitted or foreign claim, in
      // this run or a sibling one. The replay passes the same admission and
      // sibling scan as a fresh report before any return or persist; a
      // replay that is no longer the active binding is refused. Terminal
      // (READY/CLOSED) replays also re-verify candidate freshness against
      // the bound worktree; WORKING heartbeat replays keep the accepted
      // residual of a stale candidate (candidate: null for active states).
      if (prev.pew_binding?.runId && claimedRunIdOf(opts) !== prev.pew_binding.runId) {
        throw new Error(`task ${opts.task} is bound to PEW run ${prev.pew_binding.runId}; report must claim pew_run_id`);
      }
      enforceAdmission({ prev, opts, candidate: terminalState ? candidate : null, reader: pewReader, dir, file, terminal: terminalState, terminalJournal });
      if (prev.state === "CLOSED") {
        const replayResult = requiresTerminalEvidence
          ? replayTerminalEvidence(dir, prev, { task: opts.task, run: prev.run ?? run, candidate: prev.candidate ?? candidate }, supervisorVerifier, true)
          : null;
        if (replayResult && replayResult.status !== "verified") {
          throw new Error(`closed report evidence verification failed for ${opts.task}: ${replayResult.reason ?? "unverified evidence"}`);
        }
        entry = prev;
        return;
      }
      const replayResult = requiresTerminalEvidence
        ? replayTerminalEvidence(dir, prev, { task: opts.task, run: prev.run ?? run, candidate: prev.candidate ?? candidate }, supervisorVerifier, terminalState)
        : null;
      if (!replayResult || replayResult.status === "verified" || (prev.state === "BLOCKED" && sameTerminalAttempt)) {
        if (!opts.id && sameCurrentReport && prev.state === "WORKING") {
          const heartbeatMessageId = requestId("report", randomUUID(), {
            task: opts.task,
            run,
            state: opts.state,
            summary: opts.summary,
            pew_run_id: claimedRunIdOf(opts),
            branch: opts.branch ?? prev.branch ?? null,
            after: prev.message_id,
            heartbeat: true
          });
          // A heartbeat accumulates usage like a fresh report: recompute
          // the advisory budget block (effective budget: supplied/env,
          // else the recorded run_budget) and record it, but never block
          // on it (E6 demotion: PEW is the sole budget authority).
          const heartbeatUsage = accumulateUsage(prev, opts, nowMs);
          const heartbeatBudget = resolveRunBudget(opts) ?? prev.run_budget ?? null;
          const heartbeatBlock = budgetExceeded(heartbeatUsage, heartbeatBudget);
          entry = {
            ...prev,
            seq: (prev.seq ?? 0) + 1,
            message_id: heartbeatMessageId,
            message_ids: messageHistory(prev, heartbeatMessageId),
            usage: heartbeatUsage,
            run_budget: heartbeatBudget,
            budget_block: heartbeatBlock,
            updated_at: now
          };
          persistEntry(dir, file, entry, { ...entry, heartbeat: true });
        } else {
          entry = prev;
        }
        return;
      }
      const replayed = {
        ...prev,
        seq: (prev.seq ?? 0) + 1,
        message_ids: messageHistory(prev, messageId),
        state: "BLOCKED",
        lifecycle: deriveLifecycle("BLOCKED"),
        evidence_binding: evidenceBindingRecord(prev.evidence_binding, replayResult, providerVerification),
        updated_at: now,
      };
      entry = replayed;
      persistEntry(dir, file, replayed, { ...replayed, checks: replayed.checks?.length ?? 0, replay: true });
      return;
    }
    // E1/E2/E4 admission (after idempotent replay, before persist): a bound
    // task only advances under its bound PEW run (or a legitimate successor),
    // and a claimed candidate must recompute against the bound worktree.
    // Only an explicitly supplied candidate (or any terminal candidate) is
    // admission-checked: an active progress report that omits candidate
    // inherits the previous one for the record, and a stale inherited
    // candidate must not block progress after the worktree advances.
    const admissionBinding = enforceAdmission({ prev, opts, candidate: terminalState || isPresent(opts.candidate) ? candidate : null, reader: pewReader, dir, file, terminal: terminalState, terminalJournal });
    // First-claim mission (GGA Fix 1): merge its required_checks exactly
    // as bind does, before checksPass/entry below consume them.
    const firstClaimMission = admissionBinding?.mission ?? null;
    if (firstClaimMission) effectiveRequiredChecks = mergeMissionRequiredChecks(effectiveRequiredChecks, firstClaimMission.requiredChecks);
    const evidenceRequired = requiresTerminalEvidence || isPresent(candidate) || Boolean(requestedBinding);
    const evidenceBinding = requestedBinding ?? (evidenceRequired ? { task: opts.task, run, candidate } : null);
    const terminalEvidenceMissing = requiresTerminalEvidence && (!isPresent(candidate) || !suppliedBinding);
    let bindingResult = terminalEvidenceMissing
      ? { status: "blocked", reason: "terminal reports must supply a candidate and fresh evidence binding" }
      : verifyBindingChain(dir, evidenceBinding, { task: opts.task, run, candidate }, supervisorVerifier, { requireProvider: terminalState, worktreePath: admissionBinding?.worktreePath ?? null });
    // E9 bounded override (see OVERRIDE_WAIVABLE_SCOPES): waives ONLY a
    // provider-layer unverified result. Blocked results (identity,
    // allowlist, stored-layer) are never waivable; failing checks still
    // gate below via checksPass. Consumption is persisted only when the
    // terminal state actually lands, so a downgraded attempt does not burn
    // the one-shot override.
    let consumedOverride = null;
    if (terminalState && bindingResult?.status === "unverified" && bindingResult.source === "provider") {
      const normalized = normalizeOverride(opts.override ?? null, { task: opts.task, run, candidate });
      // One-shot is global per overrideId within this mailbox run dir:
      // the same ID consumed by any task entry in dir (or a sibling run
      // dir) cannot waive again. Fresh/successor attempts re-scan disk.
      const overrideIdConsumedElsewhere = (candidateOverrideId) => {
        const own = Array.isArray(prev.overrides) && prev.overrides.some((item) => item?.overrideId === candidateOverrideId);
        if (own) return true;
        let names = [];
        try { names = readdirSync(dir, { withFileTypes: true }); } catch { names = []; }
        for (const item of names) {
          if (!item.isFile() || !item.name.endsWith(".json")) continue;
          const other = readEntry(join(dir, item.name));
          if (other && other !== prev && Array.isArray(other.overrides)
            && other.overrides.some((entry) => entry?.overrideId === candidateOverrideId)) return true;
        }
        // Sibling runs: scan every task file, not only this task's basename,
        // so an ID consumed by a different task in another run still counts.
        const parent = siblingScanRoot(dir);
        if (!parent) return false;
        let runNames = [];
        try { runNames = readdirSync(parent, { withFileTypes: true }); } catch { return false; }
        for (const runItem of runNames) {
          if (!runItem.isDirectory() || runItem.name === basename(dir)) continue;
          const runDir = join(parent, runItem.name);
          let files = [];
          try { files = readdirSync(runDir, { withFileTypes: true }); } catch { continue; }
          for (const siblingFile of files) {
            if (!siblingFile.isFile() || !siblingFile.name.endsWith(".json")) continue;
            const entry = readEntry(join(runDir, siblingFile.name));
            if (entry && Array.isArray(entry.overrides)
              && entry.overrides.some((entryOverride) => entryOverride?.overrideId === candidateOverrideId)) return true;
          }
        }
        return false;
      };
      const alreadyConsumed = Boolean(normalized && overrideIdConsumedElsewhere(normalized.overrideId));
      // Expiry is checked against the real clock only: opts.now is
      // caller-suppliable (tests, replay determinism) and must not be
      // able to resurrect an expired override by backdating.
      if (normalized && normalized.expiresMs > Date.now() && !alreadyConsumed) {
        consumedOverride = overrideRecord(normalized, now);
        bindingResult = { status: "verified", reason: `provider verification waived by bounded override ${normalized.overrideId}: ${normalized.reason}` };
      }
    }
    const providerResult = terminalState && bindingResult?.status === "verified" ? bindingResult : null;
    const checkResults = new Map(currentChecks.map(({ name, status }) => [name, status]));
    const checksPass = !terminalState || (
      currentChecks.length > 0
      && effectiveRequiredChecks.length > 0
      && currentChecks.every(({ status }) => status === "PASS")
      && effectiveRequiredChecks.every((name) => checkResults.get(name) === "PASS")
    );
    const terminalProofPass = !requiresTerminalEvidence || (
      !terminalEvidenceMissing
      && bindingResult?.status === "verified"
      && providerResult?.status === "verified"
    );
    const usage = accumulateUsage(prev, opts, nowMs);
    const runBudget = resolveRunBudget(opts);
    // E6 demotion: the mailbox ceiling is recorded advisory below
    // (run_budget/budget_block) and never drives the state transition;
    // PEW budget_exhausted/workflow_resume owns budget enforcement. An
    // unknown metric can never prove a breach.
    const budgetBlock = opts.state === "CLOSED" ? null : budgetExceeded(usage, runBudget);
    const state = prev.pending_ask || !checksPass || !terminalProofPass
      ? "BLOCKED"
      : opts.state;
    entry = {
      v: "repo-orchestrator/v1",
      kind: state === "ASSIGNED" || state === "WORKING" ? "progress" : "result",
      run,
      task: opts.task,
      agent: opts.agent ?? process.env.ORCH_AGENT ?? prev.agent ?? null,
      seq: (prev.seq ?? 0) + 1,
      message_id: messageId,
      message_ids: messageHistory(prev, messageId),
      state,
      lifecycle: deriveLifecycle(state),
      phase: opts.phase ?? prev.phase ?? null,
      branch: opts.branch ?? prev.branch ?? null,
      summary: opts.summary ?? "",
      checks: currentChecks,
      required_checks: effectiveRequiredChecks,
      evidence_ref: evidenceRef ?? prev.evidence_ref ?? null,
      evidence_binding: evidenceBinding
        ? evidenceBindingRecord(evidenceBinding, bindingResult, providerVerification)
        : prev.evidence_binding ?? null,
      overrides: [...(Array.isArray(prev.overrides) ? prev.overrides : []), ...(consumedOverride && terminalState && state === opts.state ? [consumedOverride] : [])],
      pending_ask: prev.pending_ask ?? null,
      usage,
      run_budget: runBudget,
      budget_block: budgetBlock,
      risks: risksArray,
      next: opts.next ?? null,
      created_at: prev.created_at ?? now,
      updated_at: now,
    };
    if (requiresTerminalEvidence && (state === "READY" || state === "CLOSED") && providerResult?.status !== "verified") {
      throw new Error("terminal evidence provider verification must complete before persistence");
    }
    if (isPresent(candidate)) entry.candidate = candidate;
    if (admissionBinding) entry.pew_binding = admissionBinding;
    // Carry the mission binding forward on this fresh entry (all other
    // construction sites spread ...prev): without this the generalized
    // recheck silently stops applying after the first report. Legacy
    // records without mission_binding stay unchanged.
    if (prev.mission_binding) entry.mission_binding = prev.mission_binding;
    else if (firstClaimMission) entry.mission_binding = firstClaimMission.binding;
    const supplied = normalizeIdentity({ pane: opts.pane, session: opts.session });
    const identity = supplied ? { ...normalizeIdentity(prev.identity), ...supplied } : normalizeIdentity(prev.identity);
    if (identity) entry.identity = identity;
    persistEntry(dir, file, entry, { ...entry });
  });
  const admissionRoot = siblingScanRoot(dir);
  // Bare run dirs (no sibling root) still serialize admission on a
  // dir-local lock: per-file locks alone let concurrent different-task
  // binds both pass the worktree scan, and concurrent one-shot override
  // consumption race. Lock order stays admission -> file.
  withLock(join(admissionRoot ?? dir, ".admission.lock"), runLocked);

  const persisted = readEntry(file);
  if (persisted.message_id !== entry.message_id) entry = persisted;
  notifyMaster(opts, `[REPORT ${entry.task} ${entry.state}] ${entry.summary.slice(0, 160)} (run ${entry.run}: mailbox.mjs status --run ${entry.run})`);
  if (!opts.silent) {
    process.stdout.write(`${entry.task} ${entry.state} seq=${entry.seq} -> ${file}\n`);
  }
  return entry;
}

function askWithSupervisor(opts, pewReader) {
  if (opts && typeof opts === "object" && (opts.pewRunReader !== undefined || opts.pewScanRoots !== undefined)) {
    throw new Error("pewRunReader is supervisor-only: construct a mailbox supervisor (createMailboxSupervisor) instead of injecting a PEW reader per ask (ORCH-05 E2, invariant 12)");
  }
  const dir = runDir(opts);
  if (!opts.task) throw new Error("--task is required");
  if (!opts.question) throw new Error("--question is required");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, fileFor(opts.task));
  const now = new Date().toISOString();
  let entry = null;

  const runLocked = () => withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
    if (prev.state === "CLOSED") throw new Error(`cannot ask on CLOSED task ${opts.task}`);
    // FAILED is terminal per attempt (invariant 2): ask/reply must not reopen
    // it into WORKING around the report-path successor binding.
    if (prev.state === "FAILED") throw new Error(`cannot ask on FAILED task ${opts.task}; a new attempt requires a bindTask-bound PEW successor run`);
    // Same admission gate as report before persist (or idempotent return):
    // an ask in a sibling mailbox run must not create a second active record
    // for a task bound active in another run.
    const admissionBinding = enforceInteractionAdmission({ prev, opts, reader: pewReader, dir, file });
    const run = opts.run ?? process.env.ORCH_RUN ?? prev.run;
    const askPayload = { task: opts.task, run, question: opts.question };
    if (!opts.id && prev.pending_ask?.question === opts.question) {
      entry = prev;
      return;
    }
    let messageId = requestId("ask", opts.id, askPayload);
    if (!opts.id && messageWasSeen(prev, messageId)) {
      messageId = requestId("ask", undefined, { ...askPayload, after: prev.message_id });
    }
    if (messageWasSeen(prev, messageId)) {
      if (prev.pending_ask?.message_id === messageId) {
        entry = prev;
        return;
      }
      throw new Error(`stale ask message ${messageId} for task ${opts.task}`);
    }
    entry = {
      ...prev,
      v: "repo-orchestrator/v1",
      run,
      task: opts.task,
      agent: opts.agent ?? process.env.ORCH_AGENT ?? prev.agent ?? null,
      state: "BLOCKED",
      lifecycle: deriveLifecycle("BLOCKED"),
      seq: (prev.seq ?? 0) + 1,
      message_id: messageId,
      message_ids: messageHistory(prev, messageId),
      pending_ask: { question: opts.question, message_id: messageId, asked_at: now },
      summary: `[QUESTION] ${opts.question}`,
      created_at: prev.created_at ?? now,
      updated_at: now,
    };
    if (admissionBinding) entry.pew_binding = admissionBinding;
    if (admissionBinding?.mission) {
      entry.mission_binding = admissionBinding.mission.binding;
      entry.required_checks = mergeMissionRequiredChecks(prev.required_checks, admissionBinding.mission.requiredChecks);
    }
    persistEntry(dir, file, entry, { event: "ask", task: opts.task, question: opts.question, timestamp: now });
  });
  const admissionRoot = siblingScanRoot(dir);
  // Bare run dirs (no sibling root) still serialize admission on a
  // dir-local lock: per-file locks alone let concurrent different-task
  // binds both pass the worktree scan, and concurrent one-shot override
  // consumption race. Lock order stays admission -> file.
  withLock(join(admissionRoot ?? dir, ".admission.lock"), runLocked);

  notifyMaster(opts, `[ASK ${opts.task}] ${opts.question.slice(0, 160)} (question ${entry.pending_ask.message_id}; run ${entry.run ?? opts.run}: mailbox.mjs reply --task ${opts.task} --question-id ${entry.pending_ask.message_id} --answer <msg>)`);
  if (!opts.silent) {
    process.stdout.write(`Question recorded for ${opts.task}\n`);
  }
  return entry;
}

function replyWithSupervisor(opts, pewReader) {
  if (opts && typeof opts === "object" && (opts.pewRunReader !== undefined || opts.pewScanRoots !== undefined)) {
    throw new Error("pewRunReader is supervisor-only: construct a mailbox supervisor (createMailboxSupervisor) instead of injecting a PEW reader per reply (ORCH-05 E2, invariant 12)");
  }
  const dir = runDir(opts);
  if (!opts.task) throw new Error("--task is required");
  if (!opts.answer) throw new Error("--answer is required");
  if (!opts.question_id) throw new Error("--question-id is required");
  const file = join(dir, fileFor(opts.task));
  if (!existsSync(file)) throw new Error(`no report file found for task ${opts.task}`);
  const now = new Date().toISOString();
  let workerAgent = null;
  let entry = null;

  const runLocked = () => withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
    if (prev.state === "CLOSED") throw new Error(`cannot reply on CLOSED task ${opts.task}`);
    if (prev.state === "FAILED") throw new Error(`cannot reply on FAILED task ${opts.task}; a new attempt requires a bindTask-bound PEW successor run`);
    // Analogous to ask: a reply advances the record to WORKING, so it passes
    // the same admission/sibling gate before any return or persist.
    const admissionBinding = enforceInteractionAdmission({ prev, opts, reader: pewReader, dir, file });
    const messageId = requestId("reply", opts.id, {
      task: opts.task,
      run: opts.run ?? process.env.ORCH_RUN ?? prev.run,
      answer: opts.answer,
      question_id: opts.question_id,
      question: prev.pending_ask?.question ?? prev.last_reply?.question,
      ask: prev.pending_ask?.message_id ?? prev.last_reply?.ask_message_id
    });
    if (messageWasSeen(prev, messageId)) {
      if (prev.pending_ask) throw new Error(`reply message ${messageId} was already used while question ${prev.pending_ask.message_id} is pending`);
      entry = prev;
      return;
    }
    if (!prev.pending_ask) throw new Error(`no pending question for task ${opts.task}`);
    if (opts.question_id !== prev.pending_ask.message_id) {
      throw new Error(`stale question reply for task ${opts.task}; expected ${prev.pending_ask.message_id}`);
    }
    workerAgent = prev.agent;
    entry = {
      ...prev,
      seq: (prev.seq ?? 0) + 1,
      message_id: messageId,
      message_ids: messageHistory(prev, messageId),
      state: "WORKING",
      lifecycle: deriveLifecycle("WORKING"),
      pending_ask: null,
      last_reply: {
        answer: opts.answer,
        question: prev.pending_ask.question,
        ask_message_id: prev.pending_ask.message_id,
        question_id: prev.pending_ask.message_id,
        message_id: messageId,
        replied_at: now
      },
      summary: `[ANSWERED] ${opts.answer}`,
      updated_at: now,
    };
    if (admissionBinding) entry.pew_binding = admissionBinding;
    if (admissionBinding?.mission) {
      entry.mission_binding = admissionBinding.mission.binding;
      entry.required_checks = mergeMissionRequiredChecks(prev.required_checks, admissionBinding.mission.requiredChecks);
    }
    persistEntry(dir, file, entry, { event: "reply", task: opts.task, answer: opts.answer, timestamp: now });
  });
  const admissionRoot = siblingScanRoot(dir);
  // Bare run dirs (no sibling root) still serialize admission on a
  // dir-local lock: per-file locks alone let concurrent different-task
  // binds both pass the worktree scan, and concurrent one-shot override
  // consumption race. Lock order stays admission -> file.
  withLock(join(admissionRoot ?? dir, ".admission.lock"), runLocked);

  if (workerAgent) {
    const msg = `[ANSWER from Master] ${opts.answer}`;
    notifyAgent(workerAgent, msg, { nonBlocking: opts.nonBlocking ?? true, sender: currentAgentName() });
  }
  if (!opts.silent) {
    process.stdout.write(`Reply sent to ${opts.task}\n`);
  }
  return entry;
}

export function ask(opts) {
  defaultSupervisor ??= createMailboxSupervisor();
  return defaultSupervisor.ask(opts);
}

export function reply(opts) {
  defaultSupervisor ??= createMailboxSupervisor();
  return defaultSupervisor.reply(opts);
}

//NOTE: herdr agent list is control-plane liveness only (see notifyAgent).
export function liveAgents() {
  try {
    const list = spawnSync("herdr", ["agent", "list"], { encoding: "utf8" });
    if (list.error || list.status !== 0) return null;
    const byName = new Map();
    for (const a of JSON.parse(list.stdout).result.agents) if (a.name) byName.set(a.name, a);
    return byName;
  } catch {
    return null;
  }
}

export function status(opts) {
  const dir = runDir(opts);
  const staleMs = Number(opts["stale-min"] ?? 10) * 60_000;
  const live = liveAgents();
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")) : [];
  const rows = files.map((f) => {
    const e = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const agent = live?.get(e.agent);
    const assessment = live
      ? classifyLiveness(e, agent, Date.now(), staleMs)
      : { flag: "NO_HERDR", state: "unverified", reason: "Herdr liveness unavailable; mailbox and Git evidence decide" };
    const age = Math.round((Date.now() - Date.parse(e.updated_at)) / 60_000);
    return {
      task: e.task,
      agent: e.agent,
      herdr: agent?.agent_status ?? "-",
      state: e.state,
      lifecycle: e.lifecycle ?? deriveLifecycle(e.state),
      seq: e.seq,
      age_min: age,
      flag: assessment.flag,
      liveness: assessment.state,
      reason: assessment.reason,
      summary: e.summary.slice(0, 60),
      question_id: e.pending_ask?.message_id ?? null,
      evidence: e.evidence_ref ?? "-",
      run_budget: e.run_budget ?? null,
      budget_block: e.budget_block ?? null,
      usage: usageSummary(e.usage, e.budget_block),
    };
  });
  if (opts.json === "true") {
    process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
    return;
  }
  console.table(rows);
  const open = rows.filter((r) => r.flag !== "OK").length;
  process.stdout.write(`${open ? `${open} task(s) need master action` : "all tasks on track or closed"}\n`);
}

function gitOutput(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: GIT_MAX_BUFFER });
  return result.status === 0 ? result.stdout.trim() : null;
}

function readEvents(directory, task) {
  const file = join(directory, "events.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter((event) => typeof event?.task === "string" && (!task || event.task === task));
}

// Every persisted entry of a run: each events.jsonl snapshot plus the latest
// task record when events.jsonl does not already contain it.
function runEntries(directory, task) {
  const events = readEvents(directory, task);
  const seen = new Map();
  for (const event of events) {
    if (!seen.has(event.task)) seen.set(event.task, new Set());
    for (const id of [event.message_id, ...(event.message_ids ?? [])]) {
      if (id) seen.get(event.task).add(id);
    }
  }
  const records = readReports(directory)
    .filter((record) => !task || record.task === task)
    .filter((record) => !seen.get(record.task)?.has(record.message_id));
  return [...events, ...records].sort((left, right) =>
    String(left.updated_at).localeCompare(String(right.updated_at))
    || String(left.task).localeCompare(String(right.task))
    || (left.seq ?? 0) - (right.seq ?? 0));
}

function worktreeBranches(root) {
  const listing = gitOutput(root, ["worktree", "list", "--porcelain"]);
  if (listing === null) return null;
  return new Map(parseWorktreeEntries(listing).filter((entry) => entry.branch).map((entry) => [entry.branch, entry.path]));
}

// Cached Git lookups: every entry of a run repeats the same branch.
function gitRefs(root) {
  const commits = new Map();
  const upstreams = new Map();
  const counts = new Map();
  const exists = (ref) => {
    if (!ref) return false;
    if (!commits.has(ref)) commits.set(ref, gitOutput(root, ["rev-parse", "--verify", `${ref}^{commit}`]) !== null);
    return commits.get(ref);
  };
  const upstreamOf = (ref) => {
    if (!upstreams.has(ref)) {
      upstreams.set(ref, exists(ref) ? gitOutput(root, ["rev-parse", "--abbrev-ref", "--symbolic-full-name", `${ref}@{upstream}`]) : null);
    }
    return upstreams.get(ref);
  };
  const aheadBehind = (base, ref) => {
    const key = `${base}\0${ref}`;
    if (!counts.has(key)) {
      const value = exists(base) && exists(ref) ? gitOutput(root, ["rev-list", "--left-right", "--count", `${base}...${ref}`]) : null;
      const [behind, ahead] = value ? value.split(/\s+/).map(Number) : [null, null];
      counts.set(key, { ahead, behind });
    }
    return counts.get(key);
  };
  return { exists, upstreamOf, aheadBehind };
}

function historyEntry(entry, { repository, worktrees, refs }) {
  const branch = entry.branch ?? null;
  const candidate = entry.candidate ?? null;
  const worktree = branch ? worktrees?.get(branch) ?? null : null;
  const branchState = !branch || !repository ? "unknown" : refs.exists(branch) ? "present" : "missing";
  const upstream = branchState === "present" ? refs.upstreamOf(branch) : null;
  let upstreamState = "unknown";
  let ahead = null;
  let behind = null;
  if (branchState === "present") {
    if (!upstream) {
      upstreamState = "no-upstream";
    } else if (!refs.exists(upstream)) {
      upstreamState = "gone";
    } else {
      ({ ahead, behind } = refs.aheadBehind(upstream, branch));
      upstreamState = ahead === null ? "unknown" : "tracking";
    }
  }
  const candidateState = !candidate || !repository ? "unknown" : refs.exists(candidate) ? "present" : "missing";
  const base = upstream && refs.exists(upstream) ? upstream : branchState === "present" ? branch : null;
  const candidateCounts = candidateState === "present" ? refs.aheadBehind(base, candidate) : { ahead: null, behind: null };
  return {
    task: entry.task,
    seq: entry.seq ?? null,
    state: entry.state ?? null,
    lifecycle: entry.lifecycle ?? deriveLifecycle(entry.state),
    updated_at: entry.updated_at ?? null,
    source: entry.event_id ? "event" : "record",
    branch,
    candidate,
    worktree,
    worktree_state: !branch ? "unknown" : worktree ? "present" : repository ? "missing" : "unknown",
    branch_state: branchState,
    upstream,
    upstream_state: upstreamState,
    ahead,
    behind,
    candidate_state: candidateState,
    candidate_ahead: candidateCounts.ahead,
    candidate_behind: candidateCounts.behind,
    checks: Array.isArray(entry.checks) ? entry.checks : [],
    evidence: entry.evidence_ref ?? null,
  };
}

// Read-only join of a run's mailbox entries with the Git worktree inventory.
// A removed worktree, a deleted branch or a missing repository root is a
// rendered state, never an error.
export function history(opts = {}) {
  const dir = runDir(opts);
  const root = resolve(opts.root ?? process.cwd());
  const worktrees = worktreeBranches(root);
  const refs = gitRefs(root);
  const entries = runEntries(dir, opts.task)
    .map((entry) => historyEntry(entry, { repository: worktrees !== null, worktrees, refs }));
  return { run: opts.run ?? process.env.ORCH_RUN ?? null, dir, root, entries };
}

export function historyRow(entry) {
  const upstream = entry.upstream_state === "tracking"
    ? `${entry.upstream} +${entry.ahead}/-${entry.behind}`
    : entry.upstream_state;
  const candidate = entry.candidate
    ? `${entry.candidate.slice(0, 12)} ${entry.candidate_state}${entry.candidate_ahead === null ? "" : ` +${entry.candidate_ahead}/-${entry.candidate_behind}`}`
    : "-";
  return {
    task: entry.task,
    seq: entry.seq ?? "-",
    state: entry.state ?? "-",
    lifecycle: entry.lifecycle,
    updated_at: entry.updated_at ?? "-",
    worktree: entry.worktree ?? `(${entry.worktree_state})`,
    branch: entry.branch ?? "-",
    upstream,
    candidate,
    checks: entry.checks.map(({ name, status }) => `${name}=${status}`).join(",") || "-",
    evidence: entry.evidence ?? "-",
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  // Supervisor pinned once at CLI startup from this process env; per-report
  // argv cannot inject a verifier (F6). Residual accepted in the slice-1
  // commit (df17334): a self-launched CLI is still reporter-launched, so a
  // forged ORCH_*_VERIFY_COMMAND at process start pins a forged verifier
  // path; the pinned paths are recorded in the evidence binding so a master
  // supervisor can re-verify on replay. Removing reporter-launched terminal
  // CLI reports is deferred hardening, not this slice.
  //NOTE: CLI main stays on the legacy unbound terminal path (#353 D2 sunset: manual CLI reporters have no PEW journal identity; the extension supervisor defaults to required). Remove once CLI terminal reports carry a journal claim.
  const supervisor = createMailboxSupervisor({ verifierCommands: resolvePinnedVerifierCommands(process.env), terminalJournal: "legacy" });
  try {
    if (cmd === "report") supervisor.report(parse(rest));
    else if (cmd === "bind") supervisor.bindTask(parse(rest));
    else if (cmd === "status") status(parse(rest));
    else if (cmd === "history") {
      const opts = parse(rest);
      const result = history(opts);
      if (opts.json === "true") process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      else console.table(result.entries.map(historyRow));
    }
    else if (cmd === "ask") ask(parse(rest));
    else if (cmd === "reply") reply(parse(rest));
    else if (cmd === "evidence") {
      const opts = parse(rest);
      const dir = runDir(opts);
      if (opts.ref) process.stdout.write(`${readEvidence(dir, opts.ref)}\n`);
      else if (opts.content) process.stdout.write(`${storeEvidence(dir, opts.content)}\n`);
      else throw new Error("--ref or --content required for evidence command");
    }
    else throw new Error("usage: mailbox.mjs report|bind|status|history|ask|reply|evidence --run R [...]");
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
