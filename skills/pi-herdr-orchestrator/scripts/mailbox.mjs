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
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { withLock } from "./lock.mjs";

export const STATES = ["ASSIGNED", "WORKING", "READY", "DEVELOPMENT", "BLOCKED", "FAILED", "CLOSED"];
export const LIFECYCLE_STATES = ["pending", "running", "ready", "blocked", "failed", "closed"];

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

const PENDING = new Set(["ASSIGNED", "WORKING"]);
const CHECKS = new Set(["PASS", "FAIL", "BLOCKED", "NOT RUN"]);
const HERDR_AGENT_NAME = /^[a-z][a-z0-9_-]{0,31}$/;
const RUN_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const EVIDENCE_HASH = /^[0-9a-f]{16,64}$/;
const PI_SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const IDENTITY_FIELDS = ["pane", "session"];
const REVIEW_PROVIDERS = new Set(["gga", "gentle"]);
const REVIEW_STATUSES = new Set(["PASS", "FAIL", "BLOCKED", "NOT RUN", "UNVERIFIED"]);
const MEMORY_STATUSES = new Set(["PERSISTED", "BLOCKED", "NOT RUN", "UNVERIFIED"]);
const REVIEW_REF = /^ref:sha256:[0-9a-f]{64}$/;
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
  for (const field of ["task", "run", "candidate", "provider", "status", "ref", "receipt", "reason", "version", "config_digest", "file_hashes"]) {
    if (isPresent(source[field])) part[field] = source[field];
  }
  return Object.keys(part).length ? part : undefined;
}

function evidenceBindingRecord(binding, result) {
  return {
    task: binding?.task ?? null,
    run: binding?.run ?? null,
    candidate: binding?.candidate ?? null,
    review: evidencePart(binding?.review) ?? null,
    memory: evidencePart(binding?.memory) ?? null,
    status: result.status,
    reason: result.reason,
  };
}

export function validateEvidenceBinding(binding, expected) {
  if (!binding || typeof binding !== "object") {
    return { status: "unverified", reason: "evidence binding unavailable" };
  }

  for (const field of ["task", "run", "candidate"]) {
    if (!isPresent(expected?.[field]) || binding[field] !== expected[field]) {
      return { status: "blocked", reason: `evidence binding ${field} does not match the exact task candidate identity` };
    }
  }

  const review = binding.review;
  const memory = binding.memory;
  if (!review || typeof review !== "object" || !memory || typeof memory !== "object") {
    return { status: "unverified", reason: "review or memory evidence is unavailable" };
  }
  for (const field of ["task", "run", "candidate"]) {
    if (!isPresent(review[field]) || review[field] !== expected[field]) {
      return { status: "blocked", reason: `review evidence ${field} does not match the exact task candidate identity` };
    }
  }
  if (!REVIEW_PROVIDERS.has(review.provider) || !REVIEW_STATUSES.has(review.status)) {
    return { status: "blocked", reason: "review evidence provider or status is invalid" };
  }
  if (review.status === "PASS" && !REVIEW_REF.test(review.ref ?? "")) {
    return { status: "blocked", reason: "passing review evidence requires a content reference" };
  }
  if (review.status === "PASS" && (!isPresent(review.version) || !isPresent(review.config_digest))) {
    return { status: "blocked", reason: "passing review evidence requires reviewer version and configuration digest" };
  }
  if (review.status === "PASS" && (!review.file_hashes || typeof review.file_hashes !== "object" || Array.isArray(review.file_hashes) || Object.keys(review.file_hashes).length === 0 || Object.values(review.file_hashes).some((hash) => !/^[0-9a-f]{64}$/.test(hash)))) {
    return { status: "blocked", reason: "passing review evidence requires full reviewed file hashes" };
  }
  if (memory.provider !== "engram" || !MEMORY_STATUSES.has(memory.status)) {
    return { status: "blocked", reason: "memory evidence provider or status is invalid" };
  }
  for (const field of ["task", "run", "candidate"]) {
    if (!isPresent(memory[field]) || memory[field] !== expected[field]) {
      return { status: "blocked", reason: `memory evidence ${field} does not match the exact task candidate identity` };
    }
  }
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

function sameFileHashes(left, right) {
  if (!left || typeof left !== "object" || Array.isArray(left) || !right || typeof right !== "object" || Array.isArray(right)) return false;
  const leftKeys = Object.keys(left).sort();
  const rightKeys = Object.keys(right).sort();
  return JSON.stringify(leftKeys) === JSON.stringify(rightKeys)
    && leftKeys.every((key) => left[key] === right[key]);
}

function gitCandidateReview(candidate, fileHashes) {
  const repo = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (repo.status !== 0) return null;
  const root = repo.stdout.trim();
  const resolved = spawnSync("git", ["rev-parse", "--verify", `${candidate}^{commit}`], { cwd: root, encoding: "utf8" });
  if (resolved.status !== 0) return null;
  const commit = resolved.stdout.trim();
  if (candidate !== commit) {
    return { status: "blocked", reason: "review candidate must be an immutable commit id" };
  }
  const changed = spawnSync("git", ["diff-tree", "--root", "--no-commit-id", "--name-only", "-z", "-r", commit], { cwd: root, encoding: "utf8" });
  if (changed.status !== 0) return { status: "blocked", reason: "candidate changed-file inventory is unavailable" };
  const changedPaths = changed.stdout.split("\0").filter(Boolean).sort();
  const reviewedPaths = Object.keys(fileHashes).sort();
  if (JSON.stringify(changedPaths) !== JSON.stringify(reviewedPaths)) {
    return { status: "blocked", reason: "review evidence must cover every file changed by the candidate" };
  }
  const parent = spawnSync("git", ["rev-parse", "--verify", `${commit}^`], { cwd: root, encoding: "utf8" });
  const parentCommit = parent.status === 0 ? parent.stdout.trim() : null;
  const actualHashes = {};
  for (const path of Object.keys(fileHashes)) {
    if (isAbsolute(path) || path.split(/[\\/]+/).includes("..")) {
      return { status: "blocked", reason: "review file hash path is not repository-relative" };
    }
    let content = spawnSync("git", ["show", `${commit}:${path}`], { cwd: root, encoding: null });
    if (content.status !== 0 && parentCommit) {
      content = spawnSync("git", ["show", `${parentCommit}:${path}`], { cwd: root, encoding: null });
    }
    if (content.status !== 0) {
      return { status: "blocked", reason: `review file is absent from candidate and its parent: ${path}` };
    }
    actualHashes[path] = createHash("sha256").update(content.stdout).digest("hex");
  }
  let rules;
  try {
    rules = spawnSync("git", ["show", `${commit}:AGENTS.md`], { cwd: root, encoding: null });
    if (rules.status !== 0) return { status: "blocked", reason: "review rules are absent from candidate" };
    const gga = readFileSync(join(root, ".gga"));
    const configDigest = createHash("sha256")
      .update("AGENTS.md\\0").update(rules.stdout)
      .update(".gga\\0").update(gga)
      .digest("hex");
    return { status: "verified", fileHashes: actualHashes, configDigest };
  } catch {
    return { status: "blocked", reason: "review configuration is unavailable" };
  }
}

function verifyExternalEvidence(binding) {
  const repo = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
  if (repo.status !== 0) return { status: "unverified", reason: "candidate repository is unavailable for provider verification" };
  const root = repo.stdout.trim();
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" });
  if (head.status !== 0 || head.stdout.trim() !== binding.candidate) {
    return { status: "unverified", reason: "the provider can only verify the candidate currently checked out at HEAD" };
  }
  const provider = binding.review.provider;
  const command = provider === "gga"
    ? process.env.ORCH_GGA_VERIFY_COMMAND ?? "gga"
    : process.env.ORCH_GENTLE_VERIFY_COMMAND;
  if (!command) {
    return { status: "unverified", reason: `no verifier is configured for review provider ${provider}` };
  }
  const args = provider === "gga" ? ["run", "--ci", "--no-cache"] : [];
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

  const receiptFile = join(root, `.orch-engram-${process.pid}-${randomUUID()}.json`);
  try {
    const memory = spawnSync(process.env.ORCH_ENGRAM_VERIFY_COMMAND ?? "engram", ["export", receiptFile], {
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
    const serialized = JSON.stringify(match);
    if (![binding.task, binding.run, binding.candidate].every((value) => serialized.includes(value))) {
      return { status: "unverified", reason: "Engram observation does not contain the exact task candidate identity" };
    }
    return { status: "verified", reason: "GGA and Engram independently verified the bound provider receipts" };
  } catch {
    return { status: "unverified", reason: "Engram observation export is unavailable or malformed" };
  } finally {
    rmSync(receiptFile, { force: true });
  }
}

function validateStoredReviewEvidence(dir, binding, result, providerVerifier) {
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
      || !sameFileHashes(attestation.file_hashes, review.file_hashes)) {
      return { status: "blocked", reason: "review evidence attestation does not match its candidate metadata" };
    }
    const candidateReview = gitCandidateReview(review.candidate, review.file_hashes);
    if (!candidateReview) return { status: "blocked", reason: "review candidate is not an immutable Git commit" };
    if (candidateReview.status === "blocked") return candidateReview;
    if (!sameFileHashes(candidateReview.fileHashes, review.file_hashes) || candidateReview.configDigest !== review.config_digest) {
      return { status: "blocked", reason: "review evidence hashes or configuration digest do not match the candidate" };
    }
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
    const external = providerVerifier
      ? providerVerifier({ binding })
      : verifyExternalEvidence(binding);
    return external?.status === "verified" ? result : external;
  } catch {
    return { status: "blocked", reason: "review evidence reference is unavailable or malformed" };
  }
}

function replayTerminalEvidence(dir, prev, expected) {
  if (!["READY", "CLOSED"].includes(prev.state)) return null;
  if (!prev.evidence_binding) return { status: "blocked", reason: "terminal reports must retain a candidate-bound evidence binding" };
  const result = validateEvidenceBinding(prev.evidence_binding, expected);
  return validateStoredReviewEvidence(dir, prev.evidence_binding, result);
}

function currentAgentName() {
  return String(process.env.ORCH_AGENT || "").trim();
}

function isHerdrAgentName(value) {
  return HERDR_AGENT_NAME.test(value) && !PI_SESSION_ID.test(value);
}

// Name-only joining credits a pending task to an unrelated live agent when a
// pane or agent name is reused. Correlate only when the record carries
// identity; legacy records and agents that report none remain DECIDE/unverified.
function nameBasedFlag(entry, agent, now, staleMs) {
  const live = agent?.agent_status;
  if (!agent) return "GONE";
  if (!["working", "idle", "done", "blocked", "unknown"].includes(live)) return "DECIDE";
  if (live === "blocked") return "NEEDS_HUMAN";
  if (live === "unknown") return "DECIDE";
  if (entry.pending_ask) return "ASK";
  if (PENDING.has(entry.state) && (live === "idle" || live === "done")) return "SILENT";
  if (PENDING.has(entry.state) && live === "working" && now - Date.parse(entry.updated_at) > staleMs) return "STALE";
  if (!PENDING.has(entry.state)) return "DECIDE";
  return "OK";
}

export function classifyLiveness(entry, agent, now, staleMs) {
  if (entry.state === "CLOSED") {
    const live = agent?.agent_status;
    const record = normalizeIdentity(entry.identity);
    const current = liveIdentity(agent);
    const mismatched = IDENTITY_FIELDS.filter((field) => isPresent(record?.[field]) && isPresent(current?.[field]) && record[field] !== current[field]);
    const incomplete = IDENTITY_FIELDS.filter((field) => isPresent(record?.[field]) && !isPresent(current?.[field]));
    if (!agent || !["working", "idle", "done"].includes(live) || !record || !current || mismatched.length || incomplete.length) {
      return { flag: "DECIDE", state: "decide", reason: "closed task liveness or identity is unavailable; master reconciliation required" };
    }
    return { flag: "OK", state: "closed", reason: `closed task identity matches: record=${identityText(record)} live=${identityText(current)}` };
  }
  // A lifecycle that contradicts the state must not silently close a task.
  if (entry.lifecycle === "closed") return { flag: "DECIDE", state: "decide", reason: `lifecycle says closed but state is ${entry.state}` };
  const flag = nameBasedFlag(entry, agent, now, staleMs);
  if (!agent) return { flag: "DECIDE", state: "decide", reason: "no live agent; master reconciliation required" };

  const record = normalizeIdentity(entry.identity);
  if (!record) {
    if (entry.state === "READY") return { flag: "DECIDE", state: "decide", reason: "ready record has no identity; master reconciliation required" };
    return { flag, state: "unverified", reason: "legacy record has no identity" };
  }

  const live = liveIdentity(agent);
  if (!live) return { flag: "DECIDE", state: "unverified", reason: `record identity ${identityText(record)}; live agent reports no identity` };

  const mismatched = IDENTITY_FIELDS.filter((f) => isPresent(record[f]) && isPresent(live[f]) && record[f] !== live[f]);
  if (mismatched.length) {
    return { flag: "DECIDE", state: "decide", reason: `identity mismatch: record=${identityText(record)} live=${identityText(live)}` };
  }
  const missing = IDENTITY_FIELDS.filter((f) => isPresent(record[f]) && !isPresent(live[f]));
  if (missing.length) {
    return { flag: "DECIDE", state: "unverified", reason: `identity incomplete: record=${identityText(record)} live=${identityText(live)}` };
  }
  return { flag, state: "live", reason: `identity matches: record=${identityText(record)} live=${identityText(live)}` };
}

export function classify(entry, agent, now, staleMs) {
  return classifyLiveness(entry, agent, now, staleMs).flag;
}

export function parse(argv) {
  const opts = { check: [], risk: [] };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "");
    const value = argv[++i];
    if (value === undefined) throw new Error(`missing value for ${argv[i - 1]}`);
    if (key === "check" || key === "checks") opts.check.push(value);
    else if (key === "risk" || key === "risks") opts.risk.push(value);
    else opts[key] = value;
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
  const tempFile = `${file}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tempFile, `${JSON.stringify(entry, null, 2)}\n`, { flag: "wx" });
    renameSync(tempFile, file);
  } finally {
    if (existsSync(tempFile)) {
      try { unlinkSync(tempFile); } catch { /* preserve the completed rename */ }
    }
  }
  appendFileSync(join(dir, "events.jsonl"), `${JSON.stringify(event)}\n`);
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
    if (existsSync(tempFile)) {
      try { unlinkSync(tempFile); } catch { /* another writer completed the same content */ }
    }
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
      child.on("error", () => {
        // Notification failure cannot block report persistence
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

export function report(opts) {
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

  mkdirSync(dir, { recursive: true });
  const file = join(dir, fileFor(opts.task));

  let evidenceRef = null;
  if (opts.evidence) {
    evidenceRef = storeEvidence(dir, opts.evidence);
  }

  const now = new Date().toISOString();
  let entry = null;

  withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
    const run = opts.run ?? process.env.ORCH_RUN ?? prev.run;
    const candidate = opts.candidate ?? prev.candidate;
    const terminalState = ["READY", "CLOSED"].includes(opts.state);
    const suppliedBinding = opts.evidence_binding ?? opts.evidenceBinding;
    const requestedBinding = suppliedBinding ?? (terminalState ? undefined : prev.evidence_binding);
    let messageId = requestId("report", opts.id, {
      task: opts.task,
      run,
      candidate: opts.candidate,
      state: opts.state,
      summary: opts.summary,
      checks: checksArray,
      evidence: evidenceRef,
      evidence_binding: opts.evidence_binding ?? opts.evidenceBinding,
      pane: opts.pane,
      session: opts.session
    });
    const currentChecks = checksArray.map((check) => ({ name: check.split("=")[0], status: check.split("=").slice(1).join("=") }));
    const sameCurrentReport = prev.state === opts.state
      && prev.summary === (opts.summary ?? "")
      && JSON.stringify(prev.checks ?? []) === JSON.stringify(currentChecks)
      && (prev.candidate ?? null) === (candidate ?? null);
    const sameTerminalAttempt = terminalState && prev.state === "BLOCKED" && messageWasSeen(prev, messageId);
    if (!opts.id && !sameTerminalAttempt && !["READY", "CLOSED"].includes(prev.state) && messageWasSeen(prev, messageId) && !sameCurrentReport) {
      messageId = requestId("report", undefined, { task: opts.task, run, candidate: opts.candidate, state: opts.state, summary: opts.summary, checks: checksArray, evidence: evidenceRef, evidence_binding: opts.evidence_binding ?? opts.evidenceBinding, pane: opts.pane, session: opts.session, after: prev.message_id });
    }
    if (messageWasSeen(prev, messageId)) {
      const replayResult = replayTerminalEvidence(dir, prev, { task: opts.task, run: prev.run ?? run, candidate: prev.candidate ?? candidate });
      if (!replayResult || replayResult.status === "verified") {
        entry = prev;
        return;
      }
      const replayed = {
        ...prev,
        seq: (prev.seq ?? 0) + 1,
        message_ids: messageHistory(prev, messageId),
        state: "BLOCKED",
        lifecycle: deriveLifecycle("BLOCKED"),
        evidence_binding: evidenceBindingRecord(prev.evidence_binding, replayResult),
        updated_at: now,
      };
      entry = replayed;
      persistEntry(dir, file, replayed, { ...replayed, checks: replayed.checks?.length ?? 0, replay: true });
      return;
    }
    const evidenceRequired = terminalState || isPresent(candidate) || Boolean(requestedBinding);
    const evidenceBinding = requestedBinding ?? (evidenceRequired ? { task: opts.task, run, candidate } : null);
    const terminalEvidenceMissing = terminalState && (!isPresent(opts.candidate) || !suppliedBinding);
    let bindingResult = terminalEvidenceMissing
      ? { status: "blocked", reason: "terminal reports must supply a candidate and fresh evidence binding" }
      : evidenceBinding
        ? validateEvidenceBinding(evidenceBinding, { task: opts.task, run, candidate })
        : null;
    if (bindingResult && evidenceBinding) bindingResult = validateStoredReviewEvidence(dir, evidenceBinding, bindingResult, opts.providerVerifier);
    const checksIncomplete = ["READY", "CLOSED"].includes(opts.state) && (
      checksArray.length === 0 || checksArray.some((check) => check.split("=").slice(1).join("=") !== "PASS")
    );
    const state = prev.pending_ask
      ? "BLOCKED"
      : checksIncomplete
        ? "BLOCKED"
        : bindingResult && bindingResult.status !== "verified" && terminalState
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
      checks: checksArray.map((c) => ({ name: c.split("=")[0], status: c.split("=").slice(1).join("=") })),
      evidence_ref: evidenceRef ?? prev.evidence_ref ?? null,
      evidence_binding: evidenceBinding
        ? evidenceBindingRecord(evidenceBinding, bindingResult)
        : prev.evidence_binding ?? null,
      pending_ask: prev.pending_ask ?? null,
      risks: risksArray,
      next: opts.next ?? null,
      created_at: prev.created_at ?? now,
      updated_at: now,
    };
    if (isPresent(candidate)) entry.candidate = candidate;
    const supplied = normalizeIdentity({ pane: opts.pane, session: opts.session });
    const identity = supplied ? { ...normalizeIdentity(prev.identity), ...supplied } : normalizeIdentity(prev.identity);
    if (identity) entry.identity = identity;
    persistEntry(dir, file, entry, { ...entry, checks: entry.checks.length });
  });

  const master = opts.notify ?? process.env.ORCH_MASTER;
  const sender = currentAgentName() || (opts.agent === master ? opts.agent : "");
  if (master && master !== sender) {
    const msg = `[REPORT ${entry.task} ${entry.state}] ${entry.summary.slice(0, 160)} (run ${entry.run}: mailbox.mjs status --run ${entry.run})`;
    notifyAgent(master, msg, { nonBlocking: opts.nonBlocking ?? true, sender });
  }
  if (!opts.silent) {
    console.log(`${entry.task} ${entry.state} seq=${entry.seq} -> ${file}`);
  }
  return entry;
}

export function ask(opts) {
  const dir = runDir(opts);
  if (!opts.task) throw new Error("--task is required");
  if (!opts.question) throw new Error("--question is required");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, fileFor(opts.task));
  const now = new Date().toISOString();
  let entry = null;

  withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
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
      entry = prev;
      return;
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
      updated_at: now,
    };
    persistEntry(dir, file, entry, { event: "ask", task: opts.task, question: opts.question, timestamp: now });
  });

  const master = opts.notify ?? process.env.ORCH_MASTER;
  if (master) {
    const msg = `[ASK ${opts.task}] ${opts.question.slice(0, 160)} (run ${entry.run ?? opts.run}: mailbox.mjs reply --task ${opts.task} --answer <msg>)`;
    notifyAgent(master, msg, { nonBlocking: opts.nonBlocking ?? true, sender: currentAgentName() });
  }
  if (!opts.silent) {
    console.log(`Question recorded for ${opts.task}`);
  }
  return entry;
}

export function reply(opts) {
  const dir = runDir(opts);
  if (!opts.task) throw new Error("--task is required");
  if (!opts.answer) throw new Error("--answer is required");
  const file = join(dir, fileFor(opts.task));
  if (!existsSync(file)) throw new Error(`no report file found for task ${opts.task}`);
  const now = new Date().toISOString();
  let workerAgent = null;
  let entry = null;

  withLock(file, () => {
    const prev = readEntry(file);
    assertTaskRecord(prev, opts.task);
    const messageId = requestId("reply", opts.id, {
      task: opts.task,
      run: opts.run ?? process.env.ORCH_RUN ?? prev.run,
      answer: opts.answer,
      question: prev.pending_ask?.question ?? prev.last_reply?.question,
      ask: prev.pending_ask?.message_id ?? prev.last_reply?.ask_message_id
    });
    if (messageWasSeen(prev, messageId)) {
      entry = prev;
      return;
    }
    if (!prev.pending_ask) throw new Error(`no pending question for task ${opts.task}`);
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
        message_id: messageId,
        replied_at: now
      },
      summary: `[ANSWERED] ${opts.answer}`,
      updated_at: now,
    };
    persistEntry(dir, file, entry, { event: "reply", task: opts.task, answer: opts.answer, timestamp: now });
  });

  if (workerAgent) {
    const msg = `[ANSWER from Master] ${opts.answer}`;
    notifyAgent(workerAgent, msg, { nonBlocking: opts.nonBlocking ?? true, sender: currentAgentName() });
  }
  if (!opts.silent) {
    console.log(`Reply sent to ${opts.task}`);
  }
  return entry;
}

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
      evidence: e.evidence_ref ?? "-"
    };
  });
  if (opts.json === "true") return console.log(JSON.stringify(rows, null, 2));
  console.table(rows);
  const open = rows.filter((r) => r.flag !== "OK").length;
  console.log(open ? `${open} task(s) need master action` : "all tasks on track or closed");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === "report") report(parse(rest));
    else if (cmd === "status") status(parse(rest));
    else if (cmd === "ask") ask(parse(rest));
    else if (cmd === "reply") reply(parse(rest));
    else if (cmd === "evidence") {
      const opts = parse(rest);
      const dir = runDir(opts);
      if (opts.ref) console.log(readEvidence(dir, opts.ref));
      else if (opts.content) console.log(storeEvidence(dir, opts.content));
      else throw new Error("--ref or --content required for evidence command");
    }
    else throw new Error("usage: mailbox.mjs report|status|ask|reply|evidence --run R [...]");
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
