import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, classifyLiveness, storeEvidence, readEvidence, deriveLifecycle, fileFor, report, ask, reply, runDir, validateEvidenceBinding, STATES, LIFECYCLE_STATES } from "./mailbox.mjs";
import { withLock } from "./lock.mjs";

const now = Date.parse("2026-10-09T12:00:00Z");
const min = 60_000;
const entry = (state, agoMin = 0, extra = {}) => ({
  state,
  updated_at: new Date(now - agoMin * min).toISOString(),
  ...extra
});
const live = (agent_status) => ({ agent_status });

test("classify flags what needs master action", () => {
  assert.equal(classify(entry("WORKING"), live("working"), now, 10 * min), "OK");
  assert.equal(classify(entry("WORKING", 11), live("working"), now, 10 * min), "STALE");
  assert.equal(classify(entry("WORKING"), live("idle"), now, 10 * min), "SILENT");
  assert.equal(classify(entry("ASSIGNED"), live("done"), now, 10 * min), "SILENT");
  assert.equal(classify(entry("WORKING"), live("blocked"), now, 10 * min), "NEEDS_HUMAN");
  assert.equal(classify(entry("WORKING"), undefined, now, 10 * min), "DECIDE");
  assert.equal(classify(entry("READY"), live("idle"), now, 10 * min), "DECIDE");
  assert.equal(classify(entry("BLOCKED"), live("working"), now, 10 * min), "DECIDE");
  assert.equal(classify(entry("CLOSED"), undefined, now, 10 * min), "DECIDE");
  assert.equal(classify(entry("WORKING"), live("unknown"), now, 10 * min), "DECIDE");
  assert.equal(classify(entry("BLOCKED", 0, { pending_ask: { question: "Q?" } }), live("idle"), now, 10 * min), "ASK");
  assert.equal(classify(entry("BLOCKED", 0, { pending_ask: { question: "Q?" } }), live("unknown"), now, 10 * min), "DECIDE");
});

const sessionPath = "/root/.pi/agent/sessions/x--/2026-10-31T15-47-02-621Z_01a192a4-975c-7524-b395-6fc6e737f235.jsonl";
const recorded = { pane: "w7D:p1", session: "01a192a4-975c-7524-b395-6fc6e737f235" };
const liveAgent = (agent_status, pane_id, session) => ({ agent_status, pane_id, agent_session: { value: session } });
const candidateAtHead = () => spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
const candidateReview = (task, candidate, version = "2.10.1") => {
  const changed = spawnSync("git", ["diff-tree", "--root", "--no-commit-id", "--name-only", "-z", "-r", candidate], { encoding: "utf8" }).stdout;
  const file_hashes = {};
  for (const path of changed.split("\0").filter(Boolean)) {
    const file = spawnSync("git", ["show", `${candidate}:${path}`], { encoding: null }).stdout;
    file_hashes[path] = createHash("sha256").update(file).digest("hex");
  }
  const rules = spawnSync("git", ["show", `${candidate}:AGENTS.md`], { encoding: null }).stdout;
  const gga = readFileSync(".gga");
  const config_digest = createHash("sha256")
    .update("AGENTS.md\\0").update(rules)
    .update(".gga\\0").update(gga)
    .digest("hex");
  return { task, run: "run-test", candidate, provider: "gga", status: "PASS", version, config_digest, file_hashes };
};
const memoryEvidence = (dir, task, candidate, observation = "obs-test") => {
  const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: `engram:${observation}` };
  memory.receipt = storeEvidence(dir, JSON.stringify(memory));
  return memory;
};

test("identity correlation decides on a reused pane or session", () => {
  const trace = entry("WORKING", 0, { identity: recorded });

  const match = classifyLiveness(trace, liveAgent("working", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(match.flag, "OK");
  assert.equal(match.state, "live");

  const reusedPane = classifyLiveness(trace, liveAgent("working", "w7D:p9", sessionPath), now, 10 * min);
  assert.equal(reusedPane.flag, "DECIDE");
  assert.equal(reusedPane.state, "decide");
  assert.match(reusedPane.reason, /w7D:p1/);
  assert.match(reusedPane.reason, /w7D:p9/);

  const reusedSession = classifyLiveness(trace, liveAgent("working", "w7D:p1", "/tmp/2026-10-31T15-47-02-621Z_01a19999-975c-7524-b395-6fc6e737f235.jsonl"), now, 10 * min);
  assert.equal(reusedSession.flag, "DECIDE");

  const silentLive = classifyLiveness(trace, liveAgent("working", "w7D:p1", undefined), now, 10 * min);
  assert.equal(silentLive.flag, "DECIDE");
  assert.equal(silentLive.state, "unverified");
});

test("legacy record without identity stays unverified", () => {
  const legacy = classifyLiveness(entry("WORKING"), liveAgent("working", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(legacy.flag, "OK");
  assert.equal(legacy.state, "unverified");
  assert.match(legacy.reason, /no identity/);

  const readyWithoutIdentity = classifyLiveness(entry("READY"), liveAgent("idle", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(readyWithoutIdentity.flag, "DECIDE");
  assert.equal(readyWithoutIdentity.state, "decide");

  const closed = classifyLiveness(entry("CLOSED"), undefined, now, 10 * min);
  assert.equal(closed.flag, "DECIDE");
  assert.equal(closed.state, "decide");

  const closedWithIdentity = classifyLiveness(entry("CLOSED", 0, { identity: recorded }), liveAgent("idle", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(closedWithIdentity.flag, "OK");
  assert.equal(closedWithIdentity.state, "closed");
});

test("report records pane and session identity and preserves it across reports", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-identity-"));
  try {
    const first = report({
      dir,
      run: "run-test",
      task: "I#103",
      state: "ASSIGNED",
      summary: "Assigned",
      pane: "w7D:p1",
      session: sessionPath,
      silent: true,
      nonBlocking: true
    });
    assert.deepEqual(first.identity, recorded);

    const second = report({ dir, run: "run-test", task: "I#103", state: "WORKING", summary: "Working", silent: true, nonBlocking: true });
    assert.deepEqual(second.identity, recorded);

    const saved = JSON.parse(readFileSync(join(dir, "I-103.json"), "utf8"));
    assert.deepEqual(saved.identity, recorded);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a partial identity report preserves the field it does not supply", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-identity-merge-"));
  try {
    report({ dir, run: "run-test", task: "I#105", state: "ASSIGNED", summary: "a", pane: "w7D:p1", session: sessionPath, silent: true, nonBlocking: true });
    const second = report({ dir, run: "run-test", task: "I#105", state: "WORKING", summary: "b", pane: "w7D:p2", silent: true, nonBlocking: true });
    assert.deepEqual(second.identity, { pane: "w7D:p2", session: recorded.session });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a lifecycle that contradicts the state is not treated as closed", () => {
  const contradictory = entry("WORKING", 0, { lifecycle: "closed" });
  const result = classifyLiveness(contradictory, liveAgent("working", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(result.flag, "DECIDE");
  assert.equal(result.state, "decide");
  assert.match(result.reason, /state is WORKING/);
});

test("a corrupt record is refused instead of silently overwritten", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-corrupt-"));
  try {
    const file = join(dir, "I-104.json");
    writeFileSync(file, "{ not json");
    assert.throws(() => report({ dir, run: "run-test", task: "I#104", state: "WORKING", summary: "x", silent: true, nonBlocking: true }));
    assert.equal(readFileSync(file, "utf8"), "{ not json");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("storeEvidence hashes and stores files deduplicated", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-test-"));
  try {
    const content = "Very large test log output that would pollute context windows";
    const ref1 = storeEvidence(dir, content);
    const ref2 = storeEvidence(dir, content);
    assert.equal(ref1, ref2);
    assert.ok(ref1.startsWith("ref:sha256:"));
    writeFileSync(join(dir, "evidence", `${ref1.slice("ref:sha256:".length)}.txt`), "tampered");
    assert.throws(() => storeEvidence(dir, content), /evidence file hash mismatch/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("validateEvidenceBinding accepts review and memory evidence for the exact candidate", () => {
  const result = validateEvidenceBinding({
    task: "I#106",
    run: "run-test",
    candidate: "commit-106",
    review: { task: "I#106", run: "run-test", candidate: "commit-106", provider: "gga", status: "PASS", ref: `ref:sha256:${"a".repeat(64)}`, version: "2.10.1", config_digest: "b".repeat(64), file_hashes: { "mailbox.mjs": "a".repeat(64) } },
    memory: { task: "I#106", run: "run-test", candidate: "commit-106", provider: "engram", status: "PERSISTED", ref: "engram:obs-106", receipt: `ref:sha256:${"c".repeat(64)}` }
  }, { task: "I#106", run: "run-test", candidate: "commit-106" });

  assert.equal(result.status, "verified");
});

test("validateEvidenceBinding blocks evidence from another task or candidate", () => {
  const result = validateEvidenceBinding({
    task: "I#106",
    run: "run-test",
    candidate: "commit-106",
    review: { task: "I#106", run: "run-test", candidate: "commit-other", provider: "gga", status: "PASS", ref: `ref:sha256:${"a".repeat(64)}`, version: "2.10.1", config_digest: "b".repeat(64), file_hashes: { "mailbox.mjs": "a".repeat(64) } },
    memory: { task: "I#106", run: "run-test", candidate: "commit-106", provider: "engram", status: "PERSISTED", ref: "engram:obs-106", receipt: `ref:sha256:${"c".repeat(64)}` }
  }, { task: "I#106", run: "run-test", candidate: "commit-106" });

  assert.equal(result.status, "blocked");
  assert.match(result.reason, /candidate/);
});

test("report keeps unavailable review or memory evidence blocked", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-binding-"));
  try {
    const result = report({
      dir,
      run: "run-test",
      task: "I#107",
      candidate: "commit-107",
      state: "READY",
      summary: "Review unavailable",
      evidence_binding: {
        task: "I#107",
        run: "run-test",
        candidate: "commit-107",
        review: { task: "I#107", run: "run-test", candidate: "commit-107", provider: "gga", status: "UNVERIFIED", reason: "GGA unavailable" },
        memory: { task: "I#107", run: "run-test", candidate: "commit-107", provider: "engram", status: "PERSISTED", ref: "engram:obs-107" }
      },
      silent: true,
      nonBlocking: true
    });

    assert.equal(result.state, "BLOCKED");
    assert.equal(result.evidence_binding.status, "unverified");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("terminal checks require a check name", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-check-name-"));
  try {
    assert.throws(() => report({ dir, run: "run-test", task: "I#112", state: "READY", checks: ["=PASS"], silent: true, nonBlocking: true }), /must be name/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report blocks a candidate from becoming ready without evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-binding-missing-"));
  try {
    const result = report({
      dir,
      run: "run-test",
      task: "I#108",
      candidate: "commit-108",
      state: "READY",
      summary: "Evidence missing",
      silent: true,
      nonBlocking: true
    });

    assert.equal(result.state, "BLOCKED");
    assert.equal(result.evidence_binding.status, "blocked");
    assert.match(result.evidence_binding.reason, /fresh evidence binding/);
    const retried = report({
      dir,
      run: "run-test",
      task: "I#108",
      candidate: "commit-108",
      state: "READY",
      summary: "Evidence missing",
      silent: true,
      nonBlocking: true
    });
    assert.equal(retried.seq, result.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report persists a verified evidence binding with the candidate", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-binding-ready-"));
  try {
    const candidate = candidateAtHead();
    const review = candidateReview("I#108", candidate, "4.6.0");
    const reviewRef = storeEvidence(dir, JSON.stringify(review));
    const result = report({
      dir,
      run: "run-test",
      task: "I#108",
      candidate,
      state: "READY",
      summary: "Evidence verified",
      checks: ["unit=PASS"],
      evidence_binding: {
        task: "I#108",
        run: "run-test",
        candidate,
        review: { ...review, ref: reviewRef },
        memory: memoryEvidence(dir, "I#108", candidate, "obs-108")
      },
      providerVerifier: () => ({ status: "verified" }),
      silent: true,
      nonBlocking: true
    });

    assert.equal(result.state, "READY");
    assert.equal(result.candidate, candidate);
    assert.equal(result.evidence_binding.status, "verified");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report blocks review hashes that do not match the immutable candidate", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-candidate-"));
  try {
    const candidate = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
    const fileHashes = { "skills/pi-herdr-orchestrator/scripts/mailbox.mjs": "a".repeat(64) };
    const review = { task: "I#110", run: "run-test", candidate, provider: "gga", status: "PASS", version: "2.10.1", config_digest: "b".repeat(64), file_hashes: fileHashes };
    const reviewRef = storeEvidence(dir, JSON.stringify(review));
    const result = report({
      dir,
      run: "run-test",
      task: "I#110",
      candidate,
      state: "READY",
      summary: "Stale review",
      checks: ["unit=PASS"],
      evidence_binding: {
        task: "I#110",
        run: "run-test",
        candidate,
        review: { ...review, ref: reviewRef },
        memory: memoryEvidence(dir, "I#110", candidate, "obs-110")
      },
      silent: true,
      nonBlocking: true
    });

    assert.equal(result.state, "BLOCKED");
    assert.match(result.evidence_binding.reason, /do not match the candidate|cover every file changed/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("withLock protects critical sections", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-lock-"));
  const testFile = join(dir, "data.json");
  try {
    let executed = false;
    withLock(testFile, () => {
      executed = true;
    });
    assert.equal(executed, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("fileFor sanitizes task names correctly", () => {
  assert.equal(fileFor("I#42"), "I-42.json");
  assert.equal(fileFor("PR#127"), "PR-127.json");
  assert.equal(fileFor("task:sub"), "task-sub.json");
});

test("report refuses a sanitized task-name collision", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-collision-"));
  try {
    report({ dir, run: "run-test", task: "I#42", state: "WORKING", summary: "first", silent: true, nonBlocking: true });
    assert.throws(
      () => report({ dir, run: "run-test", task: "I-42", state: "WORKING", summary: "second", silent: true, nonBlocking: true }),
      /task mailbox collision/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("deriveLifecycle maps legacy uppercase states and respects overrides", () => {
  assert.deepEqual(STATES, ["ASSIGNED", "WORKING", "READY", "DEVELOPMENT", "BLOCKED", "FAILED", "CLOSED"]);
  assert.equal(deriveLifecycle("ASSIGNED"), "pending");
  assert.equal(deriveLifecycle("WORKING"), "running");
  assert.equal(deriveLifecycle("READY"), "ready");
  assert.equal(deriveLifecycle("DEVELOPMENT"), "running");
  assert.equal(deriveLifecycle("BLOCKED"), "blocked");
  assert.equal(deriveLifecycle("FAILED"), "failed");
  assert.equal(deriveLifecycle("CLOSED"), "closed");
  assert.equal(deriveLifecycle("running"), "running");
  assert.equal(deriveLifecycle("unknown-state"), "unknown");
});

test("runDir rejects path traversal in run identifiers", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-run-"));
  const original = process.env.ORCH_DIR;
  process.env.ORCH_DIR = dir;
  try {
    assert.throws(() => runDir({ dir: "../outside" }), /invalid orchestration directory/);
    assert.throws(() => runDir({ dir: `${dir}/../outside` }), /invalid orchestration directory/);
    assert.throws(() => runDir({ run: "../outside" }), /invalid run identifier/);
    assert.throws(() => runDir({ run: "nested/run" }), /invalid run identifier/);
    assert.equal(runDir({ dir }), dir);
    assert.equal(runDir({ run: "repo-20261009" }), join(dir, "repo-20261009"));
  } finally {
    if (original === undefined) delete process.env.ORCH_DIR;
    else process.env.ORCH_DIR = original;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("readEvidence rejects path traversal references", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ev-safe-"));
  try {
    assert.throws(() => readEvidence(dir, "ref:sha256:../../outside"), /invalid evidence reference/);
    assert.throws(() => readEvidence(dir, "ref:sha256:short"), /invalid evidence reference/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("withLock reclaims stale locks only when the recorded owner is gone", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-lock-stale-"));
  const testFile = join(dir, "data.json");
  const lockDir = join(dir, ".data.json.lock");
  try {
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: Number.MAX_SAFE_INTEGER }));
    const stale = new Date(Date.now() - 60_000);
    utimesSync(lockDir, stale, stale);
    let executed = false;
    withLock(testFile, () => { executed = true; });
    assert.equal(executed, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("withLock does not reclaim stale locks owned by a live process", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-lock-live-"));
  const testFile = join(dir, "data.json");
  const lockDir = join(dir, ".data.json.lock");
  try {
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({ pid: process.pid }));
    const stale = new Date(Date.now() - 60_000);
    utimesSync(lockDir, stale, stale);
    assert.throws(() => withLock(testFile, () => {}, 100), /Timed out waiting for lock/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("storeEvidence creates full SHA-256 reference and readEvidence retrieves content", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ev-"));
  try {
    const content = "Large diff content to be stored out-of-band";
    const ref = storeEvidence(dir, content);
    assert.match(ref, /^ref:sha256:[0-9a-f]{64}$/);
    const retrieved = readEvidence(dir, ref);
    assert.equal(retrieved, content);

    // Prefix reference backward compatibility
    const prefixRef = ref.slice(0, 27); // ref:sha256: + 16 hex chars
    const retrievedFromPrefix = readEvidence(dir, prefixRef);
    assert.equal(retrievedFromPrefix, content);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("readEvidence rejects content changed after hashing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ev-tamper-"));
  try {
    const ref = storeEvidence(dir, "original evidence");
    writeFileSync(join(dir, "evidence", `${ref.slice("ref:sha256:".length)}.txt`), "tampered evidence");
    assert.throws(() => readEvidence(dir, ref), /hash mismatch/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report preserves uppercase state, adds derived lifecycle, and persists atomically", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-rep-"));
  try {
    const candidate = candidateAtHead();
    const review = candidateReview("I#101", candidate);
    const reviewRef = storeEvidence(dir, JSON.stringify(review));
    const entry1 = report({
      dir,
      run: "run-test",
      task: "I#101",
      candidate,
      state: "READY",
      lifecycle: "closed",
      summary: "Completed work",
      checks: ["unit=PASS"],
      evidence_binding: {
        task: "I#101",
        run: "run-test",
        candidate,
        review: { ...review, ref: reviewRef },
        memory: memoryEvidence(dir, "I#101", candidate, "obs-101")
      },
      providerVerifier: () => ({ status: "verified" }),
      silent: true,
      nonBlocking: true
    });
    assert.equal(entry1.state, "READY");
    assert.equal(entry1.lifecycle, "ready");
    assert.equal(entry1.checks[0].name, "unit");
    assert.equal(entry1.checks[0].status, "PASS");

    const saved = JSON.parse(readFileSync(join(dir, "I-101.json"), "utf8"));
    assert.equal(saved.state, "READY");
    assert.equal(saved.lifecycle, "ready");
    assert.equal(saved.task, "I#101");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("closed reports with failing checks stay blocked", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-closed-checks-"));
  try {
    const reviewRef = storeEvidence(dir, JSON.stringify({ task: "I#109", run: "run-test", candidate: "commit-109", version: "2.10.1", config_digest: "b".repeat(64), file_hashes: { "mailbox.mjs": "a".repeat(64) } }));
    const result = report({
      dir,
      run: "run-test",
      task: "I#109",
      candidate: "commit-109",
      state: "CLOSED",
      summary: "Failed check",
      checks: ["unit=FAIL"],
      evidence_binding: {
        task: "I#109",
        run: "run-test",
        candidate: "commit-109",
        review: { task: "I#109", run: "run-test", candidate: "commit-109", provider: "gga", status: "PASS", ref: reviewRef, version: "2.10.1", config_digest: "b".repeat(64), file_hashes: { "mailbox.mjs": "a".repeat(64) } },
        memory: memoryEvidence(dir, "I#109", "commit-109", "obs-109")
      },
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "BLOCKED");
    assert.equal(result.checks[0].status, "FAIL");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("notification failure does not block report persistence or turn report into failure", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-notify-"));
  try {
    // Specify a notify target that fails or triggers non-blocking fallback
    const entryNotify = report({
      dir,
      run: "run-test",
      task: "I#102",
      state: "WORKING",
      summary: "In progress",
      notify: "nonexistent-agent-to-trigger-failed-notify",
      silent: true,
      nonBlocking: true
    });
    assert.equal(entryNotify.state, "WORKING");
    assert.equal(entryNotify.lifecycle, "running");

    const saved = JSON.parse(readFileSync(join(dir, "I-102.json"), "utf8"));
    assert.equal(saved.state, "WORKING");
    assert.equal(saved.summary, "In progress");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ask and reply update state and lifecycle consistently", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ask-reply-"));
  try {
    const askEntry = ask({
      dir,
      run: "run-test",
      task: "I#103",
      question: "Which schema version?",
      silent: true,
      nonBlocking: true
    });
    assert.equal(askEntry.state, "BLOCKED");
    assert.equal(askEntry.lifecycle, "blocked");
    assert.equal(askEntry.pending_ask.question, "Which schema version?");

    const replyEntry = reply({
      dir,
      run: "run-test",
      task: "I#103",
      answer: "Use v1 schema",
      silent: true,
      nonBlocking: true
    });
    assert.equal(replyEntry.state, "WORKING");
    assert.equal(replyEntry.lifecycle, "running");
    assert.equal(replyEntry.pending_ask, null);
    assert.equal(replyEntry.last_reply.answer, "Use v1 schema");
    const pending = ask({ dir, run: "run-test", task: "I#103", question: "Which schema version?", silent: true, nonBlocking: true });
    const premature = report({ dir, run: "run-test", task: "I#103", state: "READY", summary: "Finished", silent: true, nonBlocking: true });
    assert.equal(premature.state, "BLOCKED");
    assert.deepEqual(premature.pending_ask, pending.pending_ask);
    const sameAnswerReply = reply({ dir, run: "run-test", task: "I#103", answer: "Use v1 schema", silent: true, nonBlocking: true });
    assert.equal(sameAnswerReply.last_reply.answer, "Use v1 schema");
    assert.throws(
      () => reply({ dir, run: "run-test", task: "I#103", answer: "Duplicate", silent: true, nonBlocking: true }),
      /no pending question/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reports with the same no-id payload can return after an intervening state", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-report-return-"));
  try {
    const first = report({ dir, run: "run-test", task: "I#111", state: "WORKING", summary: "same", silent: true, nonBlocking: true });
    report({ dir, run: "run-test", task: "I#111", state: "BLOCKED", summary: "waiting", silent: true, nonBlocking: true });
    const returned = report({ dir, run: "run-test", task: "I#111", state: "WORKING", summary: "same", silent: true, nonBlocking: true });
    assert.equal(returned.state, "WORKING");
    assert.equal(returned.summary, "same");
    assert.notEqual(returned.message_id, first.message_id);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("mailbox retries do not replay or reopen older messages", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-replay-"));
  try {
    report({ dir, run: "run-test", task: "I#104", id: "report-old", state: "WORKING", summary: "old", silent: true, nonBlocking: true });
    report({ dir, run: "run-test", task: "I#104", id: "report-new", state: "WORKING", summary: "new", silent: true, nonBlocking: true });
    let current;
    for (let i = 0; i < 40; i++) {
      current = report({ dir, run: "run-test", task: "I#104", id: `report-${i}`, state: "WORKING", summary: `current-${i}`, silent: true, nonBlocking: true });
    }
    const replayedReport = report({ dir, run: "run-test", task: "I#104", id: "report-old", state: "FAILED", summary: "replayed", silent: true, nonBlocking: true });
    assert.equal(replayedReport.seq, current.seq);
    assert.equal(replayedReport.summary, current.summary);

    const pending = ask({ dir, run: "run-test", task: "I#104", question: "Which schema version?", silent: true, nonBlocking: true });
    const retriedAsk = ask({ dir, run: "run-test", task: "I#104", question: "Which schema version?", silent: true, nonBlocking: true });
    assert.equal(retriedAsk.seq, pending.seq);
    assert.equal(retriedAsk.pending_ask.question, pending.pending_ask.question);

    const answered = reply({ dir, run: "run-test", task: "I#104", answer: "Use v1 schema", silent: true, nonBlocking: true });
    const retriedReply = reply({ dir, run: "run-test", task: "I#104", answer: "Use v1 schema", silent: true, nonBlocking: true });
    assert.equal(retriedReply.seq, answered.seq);
    assert.equal(retriedReply.last_reply.answer, answered.last_reply.answer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extension tools integrate with mailbox and support evidence reading", async () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ext-"));
  const origEnv = process.env.ORCH_DIR;
  process.env.ORCH_DIR = dir;
  try {
    const { default: registerExtension } = await import("../../../extensions/index.mjs");
    const tools = new Map();
    registerExtension({
      registerTool: (t) => tools.set(t.name, t),
      registerCommand: () => {}
    });

    assert.ok(tools.has("orch_report"));
    assert.ok(tools.has("orch_evidence"));
    assert.ok(tools.has("orch_ask"));
    assert.ok(tools.has("orch_reply"));
    assert.ok(tools.get("orch_report").parameters.properties.evidence_binding);
    assert.ok(tools.get("orch_report").parameters.properties.pane);
    assert.ok(tools.get("orch_report").parameters.properties.session);
    assert.ok(tools.get("orch_reply").parameters.properties.id);

    // Test orch_report
    const reportRes = await tools.get("orch_report").execute("call-1", {
      run: "ext-run",
      task: "I#201",
      state: "ASSIGNED",
      summary: "Assigned worker"
    });
    assert.ok(reportRes.content[0].text.includes("I#201 ASSIGNED"));

    // Test orch_evidence store and read
    const evRes = await tools.get("orch_evidence").execute("call-2", {
      run: "ext-run",
      content: "Detailed error logs and stack trace"
    });
    const match = evRes.content[0].text.match(/ref:sha256:[0-9a-f]{64}/);
    assert.ok(match, "should return full sha256 ref");
    const evRef = match[0];

    // Read back via orch_evidence
    const readRes = await tools.get("orch_evidence").execute("call-3", {
      run: "ext-run",
      ref: evRef
    });
    assert.equal(readRes.content[0].text, "Detailed error logs and stack trace");
  } finally {
    if (origEnv !== undefined) process.env.ORCH_DIR = origEnv;
    else delete process.env.ORCH_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
});
