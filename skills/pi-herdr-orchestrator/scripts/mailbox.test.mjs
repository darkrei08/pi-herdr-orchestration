import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { classify, classifyLiveness, storeEvidence, readEvidence, deriveLifecycle, fileFor, history, historyRow, parse, report, ask, reply, runDir, validateEvidenceBinding, createMailboxSupervisor, resolvePinnedVerifierCommands, notifyAgent, readReports, latestReport, STATES, LIFECYCLE_STATES } from "./mailbox.mjs";
import { withLock } from "./lock.mjs";
import { canonicalPath } from "../../../scripts/worktree-factory.mjs";
import { createGraphState, loadGraphState, persistGraphState } from "./graph-supervisor.mjs";

const now = Date.parse("2026-10-09T12:00:00Z");
const min = 60_000;
const PEW_RUN = "run-pew-2";
const PEW_SESSION = "sess-reviewer";
const PEW_RUN_VERIFIER = "run-pew-3";
const PEW_SESSION_VERIFIER = "sess-verifier";
//NOTE: D2 (#353) stub journal: completed reviewer/verifier runs with
//lineage (parentRunId chain) and role stamps, so terminal reports join
//claim+session and satisfy ORCH-03 distinctness (READY=reviewer run,
//CLOSED=verifier successor run).
const pewStubRecord = (id, label, session, parentRunId) => ({
  id,
  state: "completed",
  parentRunId,
  budget: { tokens: { soft: 100000, hard: 200000 }, agentLaunches: { hard: 32 } },
  budgetVersion: 1,
  worktrees: [{ path: process.cwd(), branch: null }],
  agents: [{ id: `${id}:1`, name: label, label, state: "completed", parentId: null, structuralPath: [], model: { provider: "p", model: "m", thinking: "high" }, requestedModel: null, sessionId: session, sessionIds: [session] }],
  agentConfigurations: [{ label, settingsRole: label }],
});
const pewStubReader = ({ runId }) => runId === PEW_RUN
  ? pewStubRecord(PEW_RUN, "reviewer", PEW_SESSION, "run-pew-1")
  : runId === PEW_RUN_VERIFIER
    ? pewStubRecord(PEW_RUN_VERIFIER, "verifier", PEW_SESSION_VERIFIER, PEW_RUN)
    : null;
const stubReport = (providerVerifier = () => ({ status: "verified" })) =>
  createMailboxSupervisor({ providerVerifier, pewRunReader: pewStubReader }).report;
const entry = (state, agoMin = 0, extra = {}) => ({
  state,
  updated_at: new Date(now - agoMin * min).toISOString(),
  ...extra
});
const live = (agent_status) => ({ agent_status });

test("classify flags what needs master action", () => {
  const identity = { pane: "w7D:p1", session: "test-session" };
  const agent = (agent_status) => ({ agent_status, pane_id: identity.pane, agent_session: { value: identity.session } });
  const identified = (state, agoMin = 0, extra = {}) => entry(state, agoMin, { identity, ...extra });
  assert.equal(classify(identified("WORKING"), agent("working"), now, 10 * min), "OK");
  assert.equal(classify(identified("WORKING", 11), agent("working"), now, 10 * min), "STALE");
  assert.equal(classify(identified("WORKING"), agent("idle"), now, 10 * min), "SILENT");
  assert.equal(classify(identified("ASSIGNED"), agent("done"), now, 10 * min), "SILENT");
  assert.equal(classify(identified("WORKING"), agent("blocked"), now, 10 * min), "NEEDS_HUMAN");
  assert.equal(classify(entry("WORKING"), undefined, now, 10 * min), "GONE");
  assert.equal(classify(identified("READY"), agent("idle"), now, 10 * min), "DECIDE");
  assert.equal(classify(identified("BLOCKED"), agent("working"), now, 10 * min), "DECIDE");
  assert.equal(classify(entry("CLOSED"), undefined, now, 10 * min), "GONE");
  assert.equal(classify(identified("WORKING"), agent("unknown"), now, 10 * min), "DECIDE");
  assert.equal(classify(identified("BLOCKED", 0, { pending_ask: { question: "Q?" } }), agent("idle"), now, 10 * min), "ASK");
  assert.equal(classify(identified("BLOCKED", 0, { pending_ask: { question: "Q?" } }), agent("blocked"), now, 10 * min), "ASK");
  assert.equal(classify(identified("BLOCKED", 0, { pending_ask: { question: "Q?" } }), agent("unknown"), now, 10 * min), "DECIDE");
});

const sessionPath = "/root/.pi/agent/sessions/x--/2026-10-31T15-47-02-621Z_01a192a4-975c-7524-b395-6fc6e737f235.jsonl";
const recorded = { pane: "w7D:p1", session: "01a192a4-975c-7524-b395-6fc6e737f235" };
const liveAgent = (agent_status, pane_id, session) => ({ agent_status, pane_id, agent_session: { value: session } });
const candidateAtHead = () => spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
const configDigest = (rules, profile, profilePath = "skills/pi-herdr-orchestrator/reviewer-profile.gga") => createHash("sha256")
  .update("AGENTS.md\\0").update(rules)
  .update(`${profilePath}\\0`).update(profile)
  .digest("hex");
const candidateReview = (task, candidate, version = "2.10.1", cwd) => {
  const git = (args, encoding = "utf8") => spawnSync("git", args, { cwd, encoding });
  const parents = git(["rev-list", "--parents", "-n", "1", candidate]);
  const parentIds = parents.status === 0 ? parents.stdout.trim().split(/\s+/).slice(1) : [];
  const changedCommands = parentIds.length
    ? parentIds.map((parent) => ["diff", "--name-only", "-z", parent, candidate])
    : [["diff-tree", "--root", "--no-commit-id", "--name-only", "-z", "-r", candidate]];
  const changedPaths = new Set();
  for (const args of changedCommands) {
    const changed = git(args);
    if (changed.status === 0) {
      for (const path of changed.stdout.split("\0").filter(Boolean)) {
        changedPaths.add(path);
      }
    }
  }
  const file_hashes = {};
  const deleted_files = [];
  for (const path of changedPaths) {
    const present = git(["cat-file", "-e", `${candidate}:${path}`]);
    if (present.status === 0) {
      const file = git(["show", `${candidate}:${path}`], null).stdout;
      file_hashes[path] = createHash("sha256").update(file).digest("hex");
      continue;
    }
    const deletion = parentIds
      .map((parentId) => git(["diff", "--binary", parentId, candidate, "--", path], null))
      .find((result) => result.status === 0 && result.stdout?.length > 0);
    if (!deletion) throw new Error(`cannot describe deletion of ${path}`);
    deleted_files.push({ path, diff_hash: createHash("sha256").update(deletion.stdout).digest("hex") });
  }
  const rules = git(["show", `${candidate}:AGENTS.md`], null).stdout;
  const profilePath = "skills/pi-herdr-orchestrator/reviewer-profile.gga";
  const profile = git(["show", `${candidate}:${profilePath}`], null).stdout;
  const config_digest = configDigest(rules, profile, profilePath);
  return { task, run: "run-test", candidate, provider: "gga", status: "PASS", version, config_digest, output_digest: "0".repeat(64), file_hashes, deleted_files };
};
const memoryEvidence = (dir, task, candidate, observation = "obs-test") => {
  const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: `engram:${observation}` };
  memory.receipt = storeEvidence(dir, JSON.stringify(memory));
  return memory;
};
// F6 supervisor seam: terminal tests verify through a supervisor-constructed
// mailbox, never through a per-report callback on the production report().
const verifiedReport = () => createMailboxSupervisor({ providerVerifier: () => ({ status: "verified" }), pewRunReader: pewStubReader }).report;
// E8 fixture: store a reviewer-report artifact bound to this review and
// return the review carrying report_ref/report_digest.
const reviewerReportLink = (dir, review) => {
  const report = { task: review.task, run: review.run, candidate: review.candidate, provider: review.provider, status: review.status, output_digest: review.output_digest, scope_digest: review.scope_digest };
  const content = JSON.stringify(report);
  return { ...review, report_ref: storeEvidence(dir, content), report_digest: createHash("sha256").update(content).digest("hex") };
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

  const paneOnly = classifyLiveness(entry("WORKING", 0, { identity: { pane: recorded.pane } }), liveAgent("working", recorded.pane, sessionPath), now, 10 * min);
  assert.equal(paneOnly.flag, "DECIDE");
  assert.equal(paneOnly.state, "unverified");
});

test("legacy record without identity stays unverified", () => {
  const legacy = classifyLiveness(entry("WORKING"), liveAgent("working", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(legacy.flag, "DECIDE");
  assert.equal(legacy.state, "unverified");
  assert.match(legacy.reason, /no identity/);

  const readyWithoutIdentity = classifyLiveness(entry("READY"), liveAgent("idle", "w7D:p1", sessionPath), now, 10 * min);
  assert.equal(readyWithoutIdentity.flag, "DECIDE");
  assert.equal(readyWithoutIdentity.state, "unverified");

  const closed = classifyLiveness(entry("CLOSED"), undefined, now, 10 * min);
  assert.equal(closed.flag, "GONE");
  const contradictoryClosed = classifyLiveness(entry("CLOSED", 0, { lifecycle: "running", identity: recorded }), { agent_status: "working" }, now, 10 * min);
  assert.equal(contradictoryClosed.flag, "DECIDE");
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
    review: { task: "I#106", run: "run-test", candidate: "commit-106", provider: "gga", status: "PASS", ref: `ref:sha256:${"a".repeat(64)}`, version: "2.10.1", config_digest: "b".repeat(64), output_digest: "c".repeat(64), file_hashes: { "mailbox.mjs": "a".repeat(64) } },
    memory: { task: "I#106", run: "run-test", candidate: "commit-106", provider: "engram", status: "PERSISTED", ref: "engram:obs-106", receipt: `ref:sha256:${"c".repeat(64)}` }
  }, { task: "I#106", run: "run-test", candidate: "commit-106" });

  assert.equal(result.status, "verified");
});

test("validateEvidenceBinding accepts candidate deletion evidence separately from file hashes", () => {
  const result = validateEvidenceBinding({
    task: "I#106-delete",
    run: "run-test",
    candidate: "commit-106-delete",
    review: {
      task: "I#106-delete",
      run: "run-test",
      candidate: "commit-106-delete",
      provider: "gga",
      status: "PASS",
      ref: `ref:sha256:${"a".repeat(64)}`,
      version: "2.10.1",
      config_digest: "b".repeat(64),
      output_digest: "e".repeat(64),
      file_hashes: {},
      deleted_files: [{ path: "obsolete.mjs", diff_hash: "c".repeat(64) }]
    },
    memory: {
      task: "I#106-delete",
      run: "run-test",
      candidate: "commit-106-delete",
      provider: "engram",
      status: "PERSISTED",
      ref: "engram:obs-106-delete",
      receipt: `ref:sha256:${"d".repeat(64)}`
    }
  }, { task: "I#106-delete", run: "run-test", candidate: "commit-106-delete" });

  assert.equal(result.status, "verified");
});

test("a passing review without candidate-bound hashes is blocked", () => {
  const base = {
    task: "I#125",
    run: "run-test",
    candidate: "commit-125",
    provider: "gga",
    status: "PASS",
    ref: `ref:sha256:${"a".repeat(64)}`,
    version: "2.10.1",
    config_digest: "b".repeat(64),
    output_digest: "c".repeat(64),
    file_hashes: { "mailbox.mjs": "a".repeat(64) }
  };
  const memory = { task: "I#125", run: "run-test", candidate: "commit-125", provider: "engram", status: "PERSISTED", ref: "engram:obs-125", receipt: `ref:sha256:${"c".repeat(64)}` };
  const expected = { task: "I#125", run: "run-test", candidate: "commit-125" };
  for (const [field, review] of [
    ["file_hashes", { ...base, file_hashes: undefined }],
    ["version", { ...base, version: undefined }],
    ["config_digest", { ...base, config_digest: undefined }],
    ["output_digest", { ...base, output_digest: undefined }]
  ]) {
    const result = validateEvidenceBinding({ ...expected, review, memory }, expected);
    assert.equal(result.status, "blocked", `${field} must be required`);
  }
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
    const result = stubReport()({
      dir,
      run: "run-test",
      task: "I#107",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate: candidateAtHead(),
      state: "READY",
      summary: "Review unavailable",
      evidence_binding: {
        task: "I#107",
        run: "run-test",
        candidate: candidateAtHead(),
        review: { task: "I#107", run: "run-test", candidate: candidateAtHead(), provider: "gga", status: "UNVERIFIED", reason: "GGA unavailable" },
        memory: { task: "I#107", run: "run-test", candidate: candidateAtHead(), provider: "engram", status: "PERSISTED", ref: "engram:obs-107" }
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

test("terminal reports retain required checks from earlier reports", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-required-checks-"));
  try {
    report({
      dir,
      run: "run-test",
      task: "I#113",
      state: "WORKING",
      checks: ["unit=PASS"],
      required_checks: ["build"],
      silent: true,
      nonBlocking: true
    });
    const result = stubReport()({
      dir,
      run: "run-test",
      task: "I#113",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate: candidateAtHead(),
      state: "READY",
      checks: ["unit=PASS"],
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "BLOCKED");
    assert.deepEqual(result.required_checks, ["build"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report blocks a candidate from becoming ready without evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-binding-missing-"));
  try {
    const result = stubReport()({
      dir,
      run: "run-test",
      task: "I#108",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate: candidateAtHead(),
      state: "READY",
      summary: "Evidence missing",
      silent: true,
      nonBlocking: true
    });

    assert.equal(result.state, "BLOCKED");
    assert.equal(result.evidence_binding.status, "blocked");
    assert.match(result.evidence_binding.reason, /fresh evidence binding/);
    const retried = stubReport()({
      dir,
      run: "run-test",
      task: "I#108",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate: candidateAtHead(),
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
    const binding = {
      task: "I#108",
      run: "run-test",
      candidate,
      review: reviewerReportLink(dir, { ...review, ref: reviewRef }),
      memory: memoryEvidence(dir, "I#108", candidate, "obs-108")
    };
    const result = verifiedReport()({
      dir,
      run: "run-test",
      task: "I#108",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Evidence verified",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true
    });

    assert.equal(result.state, "READY");
    assert.equal(result.candidate, candidate);
    assert.equal(result.evidence_binding.status, "verified");

    const replay = verifiedReport()({
      dir,
      run: "run-test",
      task: "I#108",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Evidence verified",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true
    });
    assert.equal(replay.state, "READY");
    assert.equal(replay.seq, result.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("D2: unbound READY without a journal claim is refused fail-closed by default; legacy opt-out downgrades instead", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-d2-unbound-"));
  try {
    // Default (required): no claim, no session -> throw before persist.
    assert.throws(
      () => verifiedReport()({ dir, run: "run-test", task: "I#d2-a", state: "READY", summary: "self declared", checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true }),
      /requires a PEW journal claim/,
    );
    assert.throws(() => readFileSync(join(dir, fileFor("I#d2-a")), "utf8"), /ENOENT/);
    // Claim whose session joins no journal agent -> throw before persist.
    assert.throws(
      () => verifiedReport()({ dir, run: "run-test", task: "I#d2-b", pew_run_id: PEW_RUN, session: "sess-nobody", state: "READY", summary: "agentless", checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true }),
      /requires a PEW journal claim joined to the reporter session/,
    );
    assert.throws(() => readFileSync(join(dir, fileFor("I#d2-b")), "utf8"), /ENOENT/);
    // Legacy opt-out: same unbound READY downgrades to BLOCKED on write.
    const legacy = createMailboxSupervisor({ providerVerifier: () => ({ status: "verified" }), pewRunReader: pewStubReader, terminalJournal: "legacy" }).report;
    const downgraded = legacy({ dir, run: "run-test", task: "I#d2-c", state: "READY", summary: "self declared", checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true });
    assert.equal(downgraded.state, "BLOCKED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("resolvePinnedVerifierCommands pins absolute and PATH-resolved commands, rejects relative paths", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-pin-verifier-"));
  try {
    const bin = join(dir, "bin");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "fake-gga"), "#!/bin/sh\nexit 0\n");
    chmodSync(join(bin, "fake-gga"), 0o755);
    const fake = join(bin, "fake-gga");
    const pinned = resolvePinnedVerifierCommands({
      PATH: bin,
      ORCH_GGA_VERIFY_COMMAND: "fake-gga",
      ORCH_GENTLE_VERIFY_COMMAND: "relative/gentle",
      ORCH_ENGRAM_VERIFY_COMMAND: fake,
    });
    assert.equal(pinned.gga, realpathSync(fake));
    assert.equal(pinned.gentle, null);
    assert.equal(pinned.engram, realpathSync(fake));
    const missing = resolvePinnedVerifierCommands({ PATH: "", ORCH_GGA_VERIFY_COMMAND: join(dir, "nope") });
    assert.equal(missing.gga, null);
    assert.equal(missing.engram, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("F6 invariant 12: reporter callback and post-pin env cannot manufacture a terminal PASS", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-f6-forge-"));
  const savedEnv = {
    ORCH_GGA_VERIFY_COMMAND: process.env.ORCH_GGA_VERIFY_COMMAND,
    ORCH_ENGRAM_VERIFY_COMMAND: process.env.ORCH_ENGRAM_VERIFY_COMMAND,
  };
  try {
    const candidate = candidateAtHead();
    const review = candidateReview("I#288", candidate, "4.6.0");
    const binding = {
      task: "I#288",
      run: "run-test",
      candidate,
      review: reviewerReportLink(dir, { ...review, ref: storeEvidence(dir, JSON.stringify(review)) }),
      memory: memoryEvidence(dir, "I#288", candidate, "obs-288")
    };
    const terminalOpts = {
      dir,
      run: "run-test",
      task: "I#288",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Forged terminal attempt",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true
    };
    // Callback forge through the production report(): refused before persistence.
    assert.throws(
      () => report({ ...terminalOpts, providerVerifier: () => ({ status: "verified" }) }),
      /providerVerifier is supervisor-only/
    );
    assert.equal(readReports(dir).length, 0);
    // Env forge after the supervisor pinned its commands: env is never re-read.
    const pinnedReport = createMailboxSupervisor({
      verifierCommands: { gga: null, gentle: null, engram: null },
      pewRunReader: pewStubReader,
    }).report;
    process.env.ORCH_GGA_VERIFY_COMMAND = "/tmp/fake-gga-forge";
    process.env.ORCH_ENGRAM_VERIFY_COMMAND = "/tmp/fake-engram-forge";
    const blocked = pinnedReport(terminalOpts);
    assert.equal(blocked.state, "BLOCKED");
    assert.equal(blocked.evidence_binding.status, "unverified");
    assert.deepEqual(blocked.evidence_binding.provider_verification, { gga: null, gentle: null, engram: null });
  } finally {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test("F6 invariant 12: supervisor-configured verification passes and records the pinned commands", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-f6-supervisor-"));
  try {
    const binFile = join(dir, "pinned-gga");
    writeFileSync(binFile, "#!/bin/sh\nexit 0\n");
    chmodSync(binFile, 0o755);
    const candidate = candidateAtHead();
    const review = candidateReview("I#289", candidate, "4.6.0");
    const binding = {
      task: "I#289",
      run: "run-test",
      candidate,
      review: reviewerReportLink(dir, { ...review, ref: storeEvidence(dir, JSON.stringify(review)) }),
      memory: memoryEvidence(dir, "I#289", candidate, "obs-289")
    };
    const supervisor = createMailboxSupervisor({
      verifierCommands: { gga: binFile, gentle: null, engram: null },
      providerVerifier: () => ({ status: "verified" }),
      pewRunReader: pewStubReader,
    });
    const result = supervisor.report({
      dir,
      run: "run-test",
      task: "I#289",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Supervisor verified",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "READY");
    assert.equal(result.evidence_binding.status, "verified");
    assert.equal(result.evidence_binding.provider_verification.gga, realpathSync(binFile));
    assert.equal(result.evidence_binding.provider_verification.engram, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report retries the same blocked terminal message when provider verification recovers", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-provider-empty-"));
  try {
    const candidate = candidateAtHead();
    let available = false;
    const review = candidateReview("I#109", candidate, "4.6.0");
    const reviewRef = storeEvidence(dir, JSON.stringify(review));
    const binding = {
      task: "I#109",
      run: "run-test",
      candidate,
      review: reviewerReportLink(dir, { ...review, ref: reviewRef }),
      memory: memoryEvidence(dir, "I#109", candidate, "obs-109")
    };
    const supervisorReport = createMailboxSupervisor({
      providerVerifier: () => available ? ({ status: "verified" }) : undefined,
      pewRunReader: pewStubReader,
    }).report;
    const result = supervisorReport({
      dir,
      run: "run-test",
      task: "I#109",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Provider returned no result",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "BLOCKED");
    assert.equal(result.evidence_binding.status, "unverified");
    const eventsAfterBlocked = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n");

    available = true;
    const retry = supervisorReport({
      dir,
      run: "run-test",
      task: "I#109",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Provider returned no result",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true
    });
    assert.equal(retry.state, "READY");
    const eventsAfterRetry = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n");
    assert.equal(eventsAfterRetry.length, eventsAfterBlocked.length + 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report verifies merge candidates with complete changed-file coverage", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-merge-candidate-"));
  const evidenceDir = mkdtempSync(join(tmpdir(), "orch-merge-evidence-"));
  const runGit = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
  const previousCwd = process.cwd();
  try {
    runGit(["init", "-b", "main"]);
    runGit(["config", "user.email", "test@example.invalid"]);
    runGit(["config", "user.name", "Test"]);
    writeFileSync(join(root, "AGENTS.md"), "# Test rules\\n");
    writeFileSync(join(root, ".gga"), "provider: test\\n");
    mkdirSync(join(root, "skills", "pi-herdr-orchestrator"), { recursive: true });
    writeFileSync(join(root, "skills", "pi-herdr-orchestrator", "reviewer-profile.gga"), "PROVIDER=\"kilo:reviewer-model\"\\n");
    writeFileSync(join(root, "base.txt"), "base\\n");
    runGit(["add", "."]);
    runGit(["commit", "-m", "base"]);
    runGit(["checkout", "-b", "side"]);
    writeFileSync(join(root, "side-only.txt"), "side-only\\n");
    runGit(["add", "side-only.txt"]);
    runGit(["commit", "-m", "side"]);
    runGit(["checkout", "main"]);
    writeFileSync(join(root, "main.txt"), "main\\n");
    runGit(["add", "main.txt"]);
    runGit(["commit", "-m", "main"]);
    runGit(["merge", "--no-ff", "side", "--no-edit"]);
    const candidate = runGit(["rev-parse", "HEAD"]).stdout.trim();
    const parentResult = runGit(["rev-list", "--parents", "-n", "1", candidate]);
    const parents = parentResult.stdout.trim().split(/\s+/).slice(1);
    assert.equal(parents.length, 2);
    const review = candidateReview("I#merge", candidate, "2.10.1", root);
    const reviewRef = storeEvidence(evidenceDir, JSON.stringify(review));
    process.chdir(root);
    const result = verifiedReport()({
      dir: evidenceDir,
      run: "run-test",
      task: "I#merge",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Merge evidence verified",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: {
        task: "I#merge",
        run: "run-test",
        candidate,
        review: reviewerReportLink(evidenceDir, { ...review, ref: reviewRef }),
        memory: memoryEvidence(evidenceDir, "I#merge", candidate, "obs-merge")
      },
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "READY");
  } finally {
    process.chdir(previousCwd);
    rmSync(root, { recursive: true, force: true });
    rmSync(evidenceDir, { recursive: true, force: true });
  }
});

test("report blocks review hashes that do not match the immutable candidate", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-evidence-candidate-"));
  try {
    const candidate = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
    const fileHashes = { "skills/pi-herdr-orchestrator/scripts/mailbox.mjs": "a".repeat(64) };
    const review = { task: "I#110", run: "run-test", candidate, provider: "gga", status: "PASS", version: "2.10.1", config_digest: "b".repeat(64), output_digest: "c".repeat(64), file_hashes: fileHashes };
    const reviewRef = storeEvidence(dir, JSON.stringify(review));
    const result = stubReport()({
      dir,
      run: "run-test",
      task: "I#110",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Stale review",
      checks: ["unit=PASS"],
      evidence_binding: {
        task: "I#110",
        run: "run-test",
        candidate,
        review: reviewerReportLink(dir, { ...review, ref: reviewRef }),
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
    let owner;
    withLock(testFile, () => {
      executed = true;
      owner = JSON.parse(readFileSync(join(dir, ".data.json.lock", "owner.json"), "utf8"));
    });
    assert.equal(executed, true);
    assert.equal(owner.pid, process.pid);
    assert.match(owner.id, /^[0-9a-f-]{36}$/);
    if (process.platform === "linux") {
      assert.equal(typeof owner.linuxBirth?.bootId, "string");
      assert.equal(typeof owner.linuxBirth?.startTicks, "string");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("fileFor sanitizes task names correctly", () => {
  assert.equal(fileFor("I#42"), "I-42.json");
  assert.equal(fileFor("PR#127"), "PR-127.json");
  assert.equal(fileFor("task:sub"), "task-sub.json");
});

test("parse maps the documented question-id and evidence-binding options", () => {
  assert.equal(parse(["--question-id", "ask-1"]).question_id, "ask-1");
  const binding = { task: "I#106", candidate: "commit-106" };
  assert.deepEqual(parse(["--evidence-binding", JSON.stringify(binding)]).evidence_binding, binding);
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
  // Upstream Herdsman public states: only `working` overlaps; unlisted ones fail closed.
  assert.equal(deriveLifecycle("working"), "running");
  assert.equal(deriveLifecycle("settling"), "unknown");
  assert.equal(deriveLifecycle("lost"), "unknown");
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

test("withLock reclaims a stale lock when the PID was recycled", { skip: process.platform !== "linux" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-lock-recycled-"));
  const testFile = join(dir, "data.json");
  const lockDir = join(dir, ".data.json.lock");
  try {
    mkdirSync(lockDir);
    writeFileSync(join(lockDir, "owner.json"), JSON.stringify({
      pid: process.pid,
      id: "old-owner",
      linuxBirth: { bootId: "00000000-0000-0000-0000-000000000000", startTicks: "0" },
    }));
    const stale = new Date(Date.now() - 60_000);
    utimesSync(lockDir, stale, stale);
    let executed = false;
    withLock(testFile, () => { executed = true; });
    assert.equal(executed, true);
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
    const entry1 = verifiedReport()({
      dir,
      run: "run-test",
      task: "I#101",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      lifecycle: "closed",
      summary: "Completed work",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: {
        task: "I#101",
        run: "run-test",
        candidate,
        review: reviewerReportLink(dir, { ...review, ref: reviewRef }),
        memory: memoryEvidence(dir, "I#101", candidate, "obs-101")
      },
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

test("CLOSED inherits a prior candidate when the master supplies fresh proof", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-closed-inherit-candidate-"));
  try {
    const candidate = candidateAtHead();
    const firstReview = candidateReview("I#118", candidate);
    const firstReviewRef = storeEvidence(dir, JSON.stringify(firstReview));
    const first = verifiedReport()({
      dir,
      run: "run-test",
      task: "I#118",
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Ready for master decision",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: {
        task: "I#118",
        run: "run-test",
        candidate,
        review: reviewerReportLink(dir, { ...firstReview, ref: firstReviewRef }),
        memory: memoryEvidence(dir, "I#118", candidate, "obs-118-ready")
      },
      silent: true,
      nonBlocking: true
    });
    assert.equal(first.state, "READY");

    const closeReview = candidateReview("I#118", candidate);
    const closeReviewRef = storeEvidence(dir, JSON.stringify(closeReview));
    const closed = verifiedReport()({
      dir,
      run: "run-test",
      task: "I#118",
      pew_run_id: PEW_RUN_VERIFIER,
      session: PEW_SESSION_VERIFIER,
      state: "CLOSED",
      summary: "Master accepted the ready candidate",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: {
        task: "I#118",
        run: "run-test",
        candidate,
        review: reviewerReportLink(dir, { ...closeReview, ref: closeReviewRef }),
        memory: memoryEvidence(dir, "I#118", candidate, "obs-118-closed")
      },
      silent: true,
      nonBlocking: true
    });
    assert.equal(closed.state, "CLOSED");
    assert.throws(
      () => report({ dir, run: "run-test", task: "I#118", state: "CLOSED", summary: "replace", checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true }),
      /cannot update CLOSED task/
    );
    assert.throws(
      () => report({ dir, run: "run-test", task: "I#118", state: "WORKING", summary: "reopen", silent: true, nonBlocking: true }),
      /cannot reopen CLOSED task/
    );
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
        review: { task: "I#109", run: "run-test", candidate: "commit-109", provider: "gga", status: "PASS", ref: reviewRef, version: "2.10.1", config_digest: "b".repeat(64), output_digest: "c".repeat(64), file_hashes: { "mailbox.mjs": "a".repeat(64) } },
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

test("CLOSED without a candidate and evidence binding stays blocked", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-closed-no-code-"));
  try {
    const result = report({
      dir,
      run: "run-test",
      task: "I#112",
      state: "CLOSED",
      summary: "Duplicate task; no code changes required",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "BLOCKED");
    assert.equal(result.lifecycle, "blocked");
    assert.equal(result.evidence_binding.status, "blocked");
    assert.match(result.evidence_binding.reason, /fresh evidence binding/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a failed review never becomes READY or CLOSED", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-review-fail-"));
  try {
    const candidate = candidateAtHead();
    const failed = { ...candidateReview("I#122", candidate), status: "FAIL" };
    const reviewRef = storeEvidence(dir, JSON.stringify(failed));
    const binding = {
      task: "I#122",
      run: "run-test",
      candidate,
      review: { ...failed, ref: reviewRef },
      memory: memoryEvidence(dir, "I#122", candidate, "obs-122")
    };
    for (const state of ["READY", "CLOSED"]) {
      const result = verifiedReport()({
        dir,
        run: "run-test",
        task: "I#122",
        pew_run_id: state === "CLOSED" ? PEW_RUN_VERIFIER : PEW_RUN,
        session: state === "CLOSED" ? PEW_SESSION_VERIFIER : PEW_SESSION,
        candidate,
        state,
        summary: `Review failed before ${state}`,
        checks: ["unit=PASS"],
        required_checks: ["unit"],
        evidence_binding: binding,
        silent: true,
        nonBlocking: true
      });
      assert.equal(result.state, "BLOCKED");
      assert.equal(result.evidence_binding.status, "blocked");
      assert.match(result.evidence_binding.reason, /blocking outcome/);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CLOSED rejects review evidence bound to another candidate", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-closed-cross-candidate-"));
  try {
    const candidate = candidateAtHead();
    const review = { ...candidateReview("I#123", candidate), candidate: "f".repeat(40) };
    const result = verifiedReport()({
      dir,
      run: "run-test",
      task: "I#123",
      candidate,
      state: "CLOSED",
      summary: "Review belongs to another candidate",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: {
        task: "I#123",
        run: "run-test",
        candidate,
        review: reviewerReportLink(dir, { ...review, ref: storeEvidence(dir, JSON.stringify(review)) }),
        memory: memoryEvidence(dir, "I#123", candidate, "obs-123")
      },
      silent: true,
      nonBlocking: true
    });
    assert.equal(result.state, "BLOCKED");
    assert.match(result.evidence_binding.reason, /candidate does not match/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("verified READY and CLOSED never authorize or perform push or merge", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-terminal-no-delivery-"));
  const git = (args) => spawnSync("git", args, { encoding: "utf8" });
  const snapshot = () => ({
    head: git(["rev-parse", "HEAD"]).stdout.trim(),
    refs: git(["for-each-ref", "--format=%(refname) %(objectname)"]).stdout.trim(),
    status: git(["status", "--porcelain"]).stdout
  });
  try {
    const before = snapshot();
    const candidate = before.head;
    const binding = (observation) => {
      const review = candidateReview("I#124", candidate);
      return {
        task: "I#124",
        run: "run-test",
        candidate,
        review: reviewerReportLink(dir, { ...review, ref: storeEvidence(dir, JSON.stringify(review)) }),
        memory: memoryEvidence(dir, "I#124", candidate, observation)
      };
    };
    const terminal = (state, observation) => verifiedReport()({
      dir,
      run: "run-test",
      task: "I#124",
      pew_run_id: state === "CLOSED" ? PEW_RUN_VERIFIER : PEW_RUN,
      session: state === "CLOSED" ? PEW_SESSION_VERIFIER : PEW_SESSION,
      candidate,
      state,
      summary: `${state} for delivery review`,
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding(observation),
      silent: true,
      nonBlocking: true
    });
    const ready = terminal("READY", "obs-124-ready");
    const closed = terminal("CLOSED", "obs-124-closed");
    assert.equal(ready.state, "READY");
    assert.equal(closed.state, "CLOSED");
    assert.deepEqual(snapshot(), before);
    for (const entry of [ready, closed]) {
      assert.equal("push" in entry, false);
      assert.equal("merge" in entry, false);
      assert.equal("authorization" in entry, false);
    }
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
      question_id: askEntry.pending_ask.message_id,
      answer: "Use v1 schema",
      silent: true,
      nonBlocking: true
    });
    assert.equal(replyEntry.state, "WORKING");
    assert.equal(replyEntry.lifecycle, "running");
    assert.equal(replyEntry.pending_ask, null);
    assert.equal(replyEntry.last_reply.answer, "Use v1 schema");
    const pending = ask({ dir, run: "run-test", task: "I#103", question: "Which schema version?", silent: true, nonBlocking: true });
    //NOTE: legacy supervisor for the pending-ask probe: no claim, so no binding is stamped and the later bare reply stays on the unbound path (D2 gate is exercised by the dedicated #353 tests).
    const premature = createMailboxSupervisor({ providerVerifier: () => ({ status: "verified" }), pewRunReader: pewStubReader, terminalJournal: "legacy" }).report({ dir, run: "run-test", task: "I#103", state: "READY", summary: "Finished", silent: true, nonBlocking: true });
    assert.equal(premature.state, "BLOCKED");
    assert.deepEqual(premature.pending_ask, pending.pending_ask);
    const sameAnswerReply = reply({ dir, run: "run-test", task: "I#103", question_id: pending.pending_ask.message_id, answer: "Use v1 schema", silent: true, nonBlocking: true });
    assert.equal(sameAnswerReply.last_reply.answer, "Use v1 schema");
    assert.throws(
      () => reply({ dir, run: "run-test", task: "I#103", question_id: pending.pending_ask.message_id, answer: "Duplicate", silent: true, nonBlocking: true }),
      /no pending question/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ask rejects a reused id after its question was answered", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ask-stale-"));
  try {
    const asked = ask({ dir, run: "run-test", task: "I#114", id: "ask-114", question: "Use which schema?", silent: true, nonBlocking: true });
    reply({ dir, run: "run-test", task: "I#114", question_id: asked.pending_ask.message_id, answer: "v1", silent: true, nonBlocking: true });
    assert.throws(
      () => ask({ dir, run: "run-test", task: "I#114", id: "ask-114", question: "Use which schema now?", silent: true, nonBlocking: true }),
      /stale ask message/
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a report with a new candidate does not inherit PASS checks from a prior candidate", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-report-candidate-checks-"));
  try {
    report({
      dir,
      run: "run-test",
      task: "I#121",
      candidate: "commit-alpha",
      state: "WORKING",
      summary: "First candidate passed",
      checks: ["unit=PASS"],
      silent: true,
      nonBlocking: true
    });
    const updated = report({
      dir,
      run: "run-test",
      task: "I#121",
      candidate: "commit-beta",
      state: "WORKING",
      summary: "Second candidate with no checks yet",
      silent: true,
      nonBlocking: true
    });
    assert.deepEqual(updated.checks, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reports retain prior check outcomes and append full check evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-report-check-history-"));
  try {
    report({ dir, run: "run-test", task: "I#120", state: "WORKING", summary: "checks", checks: ["lint=FAIL"], silent: true, nonBlocking: true });
    const updated = report({ dir, run: "run-test", task: "I#120", state: "WORKING", summary: "checks", checks: ["unit=PASS"], silent: true, nonBlocking: true });
    assert.deepEqual(updated.checks, [
      { name: "lint", status: "FAIL" },
      { name: "unit", status: "PASS" }
    ]);
    const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
    assert.deepEqual(events[1].checks, updated.checks);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("repeated WORKING reports advance the heartbeat sequence and event stream", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-report-heartbeat-"));
  try {
    const first = report({ dir, run: "run-test", task: "I#119", state: "WORKING", summary: "same", silent: true, nonBlocking: true });
    const second = report({ dir, run: "run-test", task: "I#119", state: "WORKING", summary: "same", silent: true, nonBlocking: true });
    const events = readFileSync(join(dir, "events.jsonl"), "utf8").trim().split("\n");
    assert.equal(second.seq, first.seq + 1);
    assert.notEqual(second.message_id, first.message_id);
    assert.equal(events.length, 2);
    assert.equal(JSON.parse(events[1]).heartbeat, true);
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

    const answered = reply({ dir, run: "run-test", task: "I#104", question_id: pending.pending_ask.message_id, answer: "Use v1 schema", silent: true, nonBlocking: true });
    const retriedReply = reply({ dir, run: "run-test", task: "I#104", question_id: pending.pending_ask.message_id, answer: "Use v1 schema", silent: true, nonBlocking: true });
    assert.equal(retriedReply.seq, answered.seq);
    assert.equal(retriedReply.last_reply.answer, answered.last_reply.answer);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reply rejects an out-of-order answer for a replaced question", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ask-order-"));
  try {
    const first = ask({ dir, run: "run-test", task: "I#105", question: "First?", silent: true, nonBlocking: true });
    const second = ask({ dir, run: "run-test", task: "I#105", question: "Second?", silent: true, nonBlocking: true });
    assert.notEqual(first.pending_ask.message_id, second.pending_ask.message_id);
    assert.throws(
      () => reply({ dir, run: "run-test", task: "I#105", question_id: first.pending_ask.message_id, answer: "First answer", silent: true, nonBlocking: true }),
      /stale question reply/
    );
    const answered = reply({ dir, run: "run-test", task: "I#105", question_id: second.pending_ask.message_id, answer: "Second answer", silent: true, nonBlocking: true });
    assert.equal(answered.state, "WORKING");
    assert.equal(answered.last_reply.question_id, second.pending_ask.message_id);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("notifyAgent sends the exact argv without creating a prompt file and rejects self-targets", { skip: process.platform === "win32" ? "a .cmd shim cannot spawn with exact argv on Windows" : false }, () => {
  const root = mkdtempSync(join(tmpdir(), "orch-notify-"));
  const bin = join(root, "bin");
  const capture = join(root, "argv.json");
  const originalPath = process.env.PATH;
  const originalCapture = process.env.ORCH_NOTIFY_CAPTURE;
  mkdirSync(bin);
  const script = join(bin, "herdr.mjs");
  writeFileSync(script, `import { writeFileSync } from "node:fs";
writeFileSync(process.env.ORCH_NOTIFY_CAPTURE, JSON.stringify(process.argv.slice(2)));
`);
  const herdr = join(bin, "herdr");
  writeFileSync(herdr, `#!/usr/bin/env node\nimport "./herdr.mjs";\n`);
  chmodSync(herdr, 0o755);
  process.env.PATH = `${bin}${process.platform === "win32" ? ";" : ":"}${dirname(process.execPath)}`;
  process.env.ORCH_NOTIFY_CAPTURE = capture;
  try {
    const message = "<task>line & value $ 'quoted'</task>";
    assert.equal(notifyAgent("worker-1", message, { nonBlocking: false, sender: "master" }), true);
    assert.deepEqual(JSON.parse(readFileSync(capture, "utf8")), ["agent", "prompt", "worker-1", message]);
    assert.equal(notifyAgent("master", "self", { nonBlocking: false, sender: "master" }), false);
    assert.deepEqual(readdirSync(root).filter((name) => name.includes("prompt")), []);
  } finally {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalCapture === undefined) delete process.env.ORCH_NOTIFY_CAPTURE;
    else process.env.ORCH_NOTIFY_CAPTURE = originalCapture;
    rmSync(root, { recursive: true, force: true });
  }
});

async function runExtensionStatus({ identity, agent, missingHerdr = false }) {
  const root = mkdtempSync(join(tmpdir(), "orch-status-"));
  const dir = join(root, "status-run");
  const bin = join(root, "bin");
  const fixture = join(root, "herdr.json");
  const originalDir = process.env.ORCH_DIR;
  const originalPath = process.env.PATH;
  const originalFixture = process.env.HERDR_FIXTURE;

  try {
    process.env.ORCH_DIR = root;
    mkdirSync(bin);

  const reportOptions = {
    dir,
    run: "status-run",
    task: "I#301",
    state: "WORKING",
    summary: "Working",
    agent: "worker",
    silent: true,
    nonBlocking: true,
  };
  if (identity) {
    reportOptions.pane = identity.pane;
    reportOptions.session = identity.session;
  }
  report(reportOptions);

  if (!missingHerdr) {
    writeFileSync(fixture, JSON.stringify({ result: { agents: [{ name: "worker", ...agent }] } }));
    const herdr = join(bin, "herdr");
    writeFileSync(herdr, `#!/usr/bin/env node
const { readFileSync } = require("node:fs");
process.stdout.write(readFileSync(process.env.HERDR_FIXTURE));
`);
    chmodSync(herdr, 0o755);
    process.env.HERDR_FIXTURE = fixture;
  } else {
    delete process.env.HERDR_FIXTURE;
  }
  process.env.PATH = `${bin}${process.platform === "win32" ? ";" : ":"}${dirname(process.execPath)}`;

    const { default: registerExtension } = await import("../../../extensions/index.mjs");
    const tools = new Map();
    registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} });
    const result = await tools.get("orch_status").execute("status", { run: "status-run", json: true });
    return JSON.parse(result.content[0].text)[0];
  } finally {
    if (originalDir === undefined) delete process.env.ORCH_DIR;
    else process.env.ORCH_DIR = originalDir;
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
    if (originalFixture === undefined) delete process.env.HERDR_FIXTURE;
    else process.env.HERDR_FIXTURE = originalFixture;
    rmSync(root, { recursive: true, force: true });
  }
}

test("extension orch_status reports NO_HERDR when herdr is unavailable", async () => {
  const missingHerdr = await runExtensionStatus({ missingHerdr: true });
  assert.equal(missingHerdr.flag, "NO_HERDR");
  assert.equal(missingHerdr.liveness, "unverified");
  assert.equal(missingHerdr.reason, "Herdr liveness unavailable; mailbox and Git evidence decide");
});

test("extension orch_status preserves liveness state and reason in JSON", { skip: process.platform === "win32" ? "an extensionless /usr/bin/env node shim cannot spawn on Windows" : false }, async () => {
  const matching = await runExtensionStatus({
    identity: recorded,
    agent: { agent_status: "working", pane_id: "w7D:p1", agent_session: { value: sessionPath } },
  });
  assert.equal(matching.flag, "OK");
  assert.equal(matching.liveness, "live");
  assert.match(matching.reason, /identity matches/);

  const reusedPane = await runExtensionStatus({
    identity: recorded,
    agent: { agent_status: "working", pane_id: "w7D:p9", agent_session: { value: sessionPath } },
  });
  assert.equal(reusedPane.flag, "DECIDE");
  assert.equal(reusedPane.liveness, "decide");
  assert.match(reusedPane.reason, /identity mismatch/);

  const reusedSession = await runExtensionStatus({
    identity: recorded,
    agent: { agent_status: "working", pane_id: "w7D:p1", agent_session: { value: "/tmp/2026-10-31T15-47-02-621Z_01a19999-975c-7524-b395-6fc6e737f235.jsonl" } },
  });
  assert.equal(reusedSession.flag, "DECIDE");
  assert.equal(reusedSession.liveness, "decide");
  assert.match(reusedSession.reason, /identity mismatch/);

  const legacy = await runExtensionStatus({
    agent: { agent_status: "working", pane_id: "w7D:p1", agent_session: { value: sessionPath } },
  });
  assert.equal(legacy.flag, "DECIDE");
  assert.equal(legacy.liveness, "unverified");
  assert.match(legacy.reason, /legacy record/);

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
    assert.ok(tools.get("orch_reply").parameters.properties.question_id);
    assert.deepEqual(tools.get("orch_reply").parameters.required, ["task", "question_id", "answer"]);

    const askRes = await tools.get("orch_ask").execute("call-ask", {
      run: "ext-run",
      task: "I#202",
      question: "Which contract?"
    });
    const questionId = askRes.content[0].text.match(/question_id=([^.;]+)/)?.[1];
    assert.ok(questionId);
    const statusRes = await tools.get("orch_status").execute("call-status", { run: "ext-run", json: true });
    const statusRows = JSON.parse(statusRes.content[0].text);
    assert.equal(statusRows.find((row) => row.task === "I#202").question_id, questionId);
    const replyRes = await tools.get("orch_reply").execute("call-reply", {
      run: "ext-run",
      task: "I#202",
      question_id: questionId,
      answer: "Use the current contract"
    });
    assert.match(replyRes.content[0].text, /Reply delivered/);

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

    const longRes = await tools.get("orch_evidence").execute("call-4", {
      run: "ext-run",
      content: "0123456789ABCDEFGHIJ"
    });
    const longRef = longRes.content[0].text.match(/ref:sha256:[0-9a-f]{64}/)[0];
    const previewRes = await tools.get("orch_evidence").execute("call-5", {
      run: "ext-run",
      ref: longRef,
      offset: 5,
      limit: 5
    });
    assert.equal(previewRes.content[0].text, "56789\n[truncated; read offset 10 to continue]");
  } finally {
    if (origEnv !== undefined) process.env.ORCH_DIR = origEnv;
    else delete process.env.ORCH_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("report accumulates usage deltas and records unknown metrics as unknown", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-usage-"));
  try {
    const start = Date.parse("2026-11-26T10:00:00Z");
    const first = report({
      dir,
      run: "run-usage",
      task: "I#401",
      state: "WORKING",
      phase: "PLAN",
      summary: "Planning",
      now: start,
      usage: { agent_launches: 1, tokens: 1000, cost_usd: 0.25 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(first.usage.agent_launches, 1);
    assert.equal(first.usage.tokens, 1000);
    assert.equal(first.usage.cost_usd, 0.25);
    assert.equal(first.usage.wall_ms, 0);
    assert.deepEqual(first.usage.phases, { PLAN: 0 });

    const second = report({
      dir,
      run: "run-usage",
      task: "I#401",
      state: "WORKING",
      phase: "IMPLEMENT",
      summary: "Implementing",
      now: start + 120_000,
      usage: { agent_launches: 2 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(second.usage.agent_launches, 3);
    assert.equal(second.usage.wall_ms, 120_000);
    assert.deepEqual(second.usage.phases, { PLAN: 0, IMPLEMENT: 120_000 });
    assert.equal(second.usage.tokens, "unknown");
    assert.equal(second.usage.cost_usd, "unknown");
    assert.deepEqual(second.usage.last, { agent_launches: 2, tokens: "unknown", cost_usd: "unknown", wall_ms: 120_000, phase: "IMPLEMENT" });

    const third = report({
      dir,
      run: "run-usage",
      task: "I#402",
      state: "WORKING",
      summary: "No usage exposed",
      now: start,
      silent: true,
      nonBlocking: true
    });
    assert.equal(third.usage.agent_launches, "unknown");
    assert.equal(third.usage.tokens, "unknown");
    assert.equal(third.usage.cost_usd, "unknown");
    assert.equal(third.usage.wall_ms, 0);

    const saved = JSON.parse(readFileSync(join(dir, "I-401.json"), "utf8"));
    assert.equal(saved.usage.tokens, "unknown");
    assert.doesNotMatch(JSON.stringify(saved.usage), /"tokens":0/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an exceeded mailbox run budget is recorded advisory and names the dimension without blocking (E6 demotion)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-budget-"));
  try {
    const start = Date.parse("2026-11-26T11:00:00Z");
    const unbounded = report({
      dir,
      run: "run-budget",
      task: "I#501",
      state: "WORKING",
      phase: "IMPLEMENT",
      summary: "Within budget",
      now: start,
      usage: { agent_launches: 1, tokens: 400 },
      budget: { tokens: 10_000, agent_launches: 5, wall_ms: 3_600_000 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(unbounded.state, "WORKING");
    assert.equal(unbounded.budget_block, null);
    assert.deepEqual(unbounded.run_budget, { tokens: 10_000, agent_launches: 5, wall_ms: 3_600_000 });

    const blocked = report({
      dir,
      run: "run-budget",
      task: "I#501",
      state: "WORKING",
      phase: "IMPLEMENT",
      summary: "Ninth dev cycle",
      now: start + 4_000,
      usage: { agent_launches: 1, tokens: 10_001 },
      budget: { tokens: 10_000 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(blocked.state, "WORKING");
    assert.equal(blocked.lifecycle, "running");
    assert.deepEqual(blocked.budget_block, { dimension: "tokens", limit: 10_000, observed: 10_401 });
    const saved = JSON.parse(readFileSync(join(dir, "I-501.json"), "utf8"));
    assert.equal(saved.state, "WORKING");
    assert.equal(saved.budget_block.dimension, "tokens");

    // An unknown dimension can never prove the ceiling was exceeded.
    const unknown = report({
      dir,
      run: "run-budget-unknown",
      task: "I#502",
      state: "WORKING",
      summary: "Runtime exposes no tokens",
      now: start,
      budget: { tokens: 1 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(unknown.state, "WORKING");
    assert.equal(unknown.usage.tokens, "unknown");
    assert.equal(unknown.budget_block, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a WORKING heartbeat replay that exceeds the recorded mailbox budget stays WORKING with an advisory block (E6 demotion)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-budget-heartbeat-"));
  try {
    const start = Date.parse("2026-11-26T11:00:00Z");
    const first = report({
      dir,
      run: "run-budget",
      task: "I#503",
      state: "WORKING",
      summary: "still working",
      now: start,
      usage: { tokens: 400 },
      budget: { tokens: 10_000, wall_ms: 3_600_000 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(first.state, "WORKING");
    assert.equal(first.budget_block, null);
    const heartbeat = report({
      dir,
      run: "run-budget",
      task: "I#503",
      state: "WORKING",
      summary: "still working",
      now: start + 4_000,
      usage: { tokens: 10_001 },
      silent: true,
      nonBlocking: true
    });
    assert.equal(heartbeat.seq, first.seq + 1);
    assert.equal(heartbeat.state, "WORKING");
    assert.equal(heartbeat.lifecycle, "running");
    assert.deepEqual(heartbeat.budget_block, { dimension: "tokens", limit: 10_000, observed: 10_401 });
    const saved = JSON.parse(readFileSync(join(dir, "I-503.json"), "utf8"));
    assert.equal(saved.state, "WORKING");
    assert.equal(saved.budget_block.dimension, "tokens");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extension reports and shows accumulated usage; an exceeded mailbox budget is advisory (E6 demotion)", async () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-ext-usage-"));
  const origEnv = process.env.ORCH_DIR;
  process.env.ORCH_DIR = dir;
  try {
    const { default: registerExtension } = await import("../../../extensions/index.mjs");
    const tools = new Map();
    registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} });
    const tool = tools.get("orch_report");
    assert.ok(tool.parameters.properties.usage);
    assert.ok(tool.parameters.properties.budget);

    const first = await tool.execute("usage-1", {
      run: "ext-usage",
      task: "I#601",
      state: "WORKING",
      phase: "PLAN",
      summary: "Planning",
      usage: { agent_launches: 1, tokens: 900 }
    });
    assert.match(first.content[0].text, /I#601 WORKING/);

    const statusRes = await tools.get("orch_status").execute("usage-status", { run: "ext-usage", json: true });
    const row = JSON.parse(statusRes.content[0].text).find((item) => item.task === "I#601");
    assert.match(row.usage, /launches=1/);
    assert.match(row.usage, /tokens=900/);
    assert.match(row.usage, /cost=unknown/);

    const blocked = await tool.execute("usage-2", {
      run: "ext-usage",
      task: "I#601",
      state: "WORKING",
      phase: "IMPLEMENT",
      summary: "Over budget",
      usage: { tokens: 200 },
      budget: { tokens: 1000 }
    });
    assert.match(blocked.content[0].text, /I#601 WORKING/);
    assert.match(blocked.content[0].text, /BUDGET tokens/);
  } finally {
    if (origEnv !== undefined) process.env.ORCH_DIR = origEnv;
    else delete process.env.ORCH_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("readReports returns the same entries as the status dashboard", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-reports-"));
  const original = process.env.ORCH_DIR;
  process.env.ORCH_DIR = root;
  try {
    const run = "run-1";
    report({ run, task: "I#1", state: "WORKING", summary: "working" });
    report({ run, task: "I#2", state: "BLOCKED", summary: "blocked" });
    const directory = join(root, run);
    const entries = readReports(directory);
    assert.deepEqual(entries.map(({ task, state }) => ({ task, state })), [
      { task: "I#1", state: "WORKING" },
      { task: "I#2", state: "BLOCKED" },
    ]);
    assert.equal(latestReport(directory, "I#2").state, "BLOCKED");
    assert.equal(latestReport(directory, "I#9"), null);
    assert.deepEqual(readReports(join(root, "missing")), []);
    const cli = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "mailbox.mjs"), "status", "--run", run, "--json", "true"], {
      encoding: "utf8",
      env: { ...process.env, ORCH_DIR: root, PATH: dirname(process.execPath) },
    });
    assert.equal(cli.status, 0, cli.stderr);
    const rows = JSON.parse(cli.stdout);
    assert.deepEqual(rows.map(({ task, state }) => ({ task, state })), entries.map(({ task, state }) => ({ task, state })));
  } finally {
    if (original !== undefined) process.env.ORCH_DIR = original;
    else delete process.env.ORCH_DIR;
    rmSync(root, { recursive: true, force: true });
  }
});

test("extension orch_loop_step persists a retry transition and a DEVELOPMENT round report", async () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-loop-ext-"));
  const original = process.env.ORCH_DIR;
  process.env.ORCH_DIR = dir;
  try {
    const run = "loop-ext";
    report({ run, task: "I#254", state: "BLOCKED", checks: ["unit=FAIL"], branch: "feat/254-brain-looped-pipeline" });
    const graphDirectory = join(dir, run, "graph");
    persistGraphState(graphDirectory, createGraphState({
      runId: run,
      nodes: [{ id: "task:I#254", type: "task", status: "failed", worktree: ".worktrees/issue-254-brain-loop" }],
    }));
    const { default: registerExtension } = await import("../../../extensions/index.mjs");
    const tools = new Map();
    registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} }, { lessonsProvider: () => ({ observations: [] }) });
    assert.ok(tools.has("orch_loop_step"));

    const result = await tools.get("orch_loop_step").execute("loop-1", { run, task: "I#254" });
    const record = JSON.parse(result.content[0].text);
    assert.equal(record.decision, "retry");
    assert.equal(record.round, 1);
    assert.deepEqual(record.reexecute.stages, ["implement", "verify"]);

    const graph = loadGraphState(graphDirectory);
    assert.equal(graph.nodes[0].retry_count, 1);
    assert.equal(graph.nodes[0].status, "pending");
    assert.match(graph.transitions.at(-1).action.reason, /loop round=1 finding=sha256:[0-9a-f]{64} evidence=ref:sha256:[0-9a-f]{64}/);

    const entry = latestReport(join(dir, run), "I#254");
    assert.equal(entry.state, "DEVELOPMENT");
    assert.equal(entry.phase, "IMPLEMENT");
    assert.equal(entry.next, "fix stage");
    assert.equal(entry.summary, "round 1: unit=FAIL");
    const stored = JSON.parse(readEvidence(join(dir, run), entry.evidence_ref));
    assert.equal(stored.decision, "retry");
    assert.equal(stored.entry.finding_ref, graph.transitions.at(-1).action.reason.match(/evidence=(ref:sha256:[0-9a-f]{64})/)[1]);

    const replay = await tools.get("orch_loop_step").execute("loop-2", { run, task: "I#254" });
    assert.equal(JSON.parse(replay.content[0].text).decision, "replay");
    assert.equal(loadGraphState(graphDirectory).nodes[0].retry_count, 1);
  } finally {
    if (original !== undefined) process.env.ORCH_DIR = original;
    else delete process.env.ORCH_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extension orch_loop_step refuses a node that is not failed or blocked", async () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-loop-wait-"));
  const original = process.env.ORCH_DIR;
  process.env.ORCH_DIR = dir;
  try {
    const run = "loop-wait";
    const graphDirectory = join(dir, run, "graph");
    persistGraphState(graphDirectory, createGraphState({ runId: run, nodes: [{ id: "task:I#254", type: "task", status: "running" }] }));
    const { default: registerExtension } = await import("../../../extensions/index.mjs");
    const tools = new Map();
    registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} }, { lessonsProvider: () => ({ observations: [] }) });
    const result = await tools.get("orch_loop_step").execute("loop-wait", { run, task: "I#254" });
    const record = JSON.parse(result.content[0].text);
    assert.equal(record.decision, "wait");
    assert.equal(record.exit.code, "wait");
    assert.equal(loadGraphState(graphDirectory).transition_count, 0);
    assert.equal(latestReport(join(dir, run), "I#254"), null);
  } finally {
    if (original !== undefined) process.env.ORCH_DIR = original;
    else delete process.env.ORCH_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("extension orch_loop_step reads advisory lessons without changing the decision", async () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-loop-lessons-"));
  const original = process.env.ORCH_DIR;
  process.env.ORCH_DIR = dir;
  try {
    const run = "loop-lessons";
    report({ run, task: "I#254", state: "BLOCKED", checks: ["unit=FAIL"], branch: "feat/254-brain-looped-pipeline" });
    const graphDirectory = join(dir, run, "graph");
    persistGraphState(graphDirectory, createGraphState({
      runId: run,
      nodes: [{ id: "task:I#254", type: "task", status: "failed", worktree: ".worktrees/issue-254-brain-loop" }],
    }));
    const stamp = new Date().toISOString();
    const lesson = {
      v: "repo-orchestrator/lesson/v1",
      kind: "lesson",
      project: "pi-herdr-orchestration",
      scope: "project",
      statement: "A new candidate invalidates every prior PASS check.",
      trigger: { paths: ["skills/pi-herdr-orchestrator/scripts/mailbox.mjs"], checks: ["unit"] },
      validity: { created_at: stamp, last_validated_at: stamp },
      confidence: "verified",
    };
    const { default: registerExtension } = await import("../../../extensions/index.mjs");
    const tools = new Map();
    registerExtension({ registerTool: (tool) => tools.set(tool.name, tool), registerCommand: () => {} }, {
      project: "pi-herdr-orchestration",
      lessonsProvider: () => ({ observations: [{ id: "obs-1", content: JSON.stringify(lesson) }] }),
    });

    const result = await tools.get("orch_loop_step").execute("loop-lessons", { run, task: "I#254" });
    const record = JSON.parse(result.content[0].text);
    assert.equal(record.decision, "retry");
    assert.equal(record.lessons.status, "PERSISTED");
    assert.equal(record.lessons.applied.length, 1);
    assert.match(record.lessons.applied[0], /^sha256:[0-9a-f]{64}$/);
    assert.deepEqual(record.lessons.proposed, []);
    assert.deepEqual(record.entry.checks, [{ name: "unit", status: "FAIL" }]);
  } finally {
    if (original !== undefined) process.env.ORCH_DIR = original;
    else delete process.env.ORCH_DIR;
    rmSync(dir, { recursive: true, force: true });
  }
});

// Git prints the resolved long path (forward slashes on Windows), while
// mkdtemp keeps the input spelling, which can be an 8.3 short name there.
// Resolve natively before applying the shared canonical comparison form.
const canonicalWorktree = (value) => canonicalPath(realpathSync.native(value));

function historyGit(cwd, ...args) {
  const result = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout.trim();
}

function historyFixture() {
  const root = mkdtempSync(join(tmpdir(), "orch-history-"));
  const repo = join(root, "repo");
  mkdirSync(repo);
  historyGit(repo, "init", "-q", "-b", "main");
  historyGit(repo, "config", "user.email", "history@example.com");
  historyGit(repo, "config", "user.name", "History Test");
  writeFileSync(join(repo, "README.md"), "initial\n");
  historyGit(repo, "add", "README.md");
  historyGit(repo, "commit", "-q", "-m", "initial");
  const worktree = join(root, "wt-247");
  historyGit(repo, "worktree", "add", "-q", "-b", "ticket/247-history", worktree);
  writeFileSync(join(worktree, "change.txt"), "change\n");
  historyGit(worktree, "add", "change.txt");
  historyGit(worktree, "commit", "-q", "-m", "change");
  historyGit(repo, "branch", "--set-upstream-to=main", "ticket/247-history");
  const candidate = historyGit(worktree, "rev-parse", "HEAD");
  const orchestrator = join(root, "orchestrator");
  const runDir = join(orchestrator, "run-a");
  const siblingRunDir = join(orchestrator, "run-b");
  mkdirSync(runDir, { recursive: true });
  mkdirSync(siblingRunDir, { recursive: true });
  const evidence = createHash("sha256").update("mailbox evidence\n").digest("hex");
  mkdirSync(join(runDir, "evidence"));
  writeFileSync(join(runDir, "evidence", `${evidence}.txt`), "mailbox evidence\n");
  const joined = { run: "run-a", branch: "ticket/247-history", candidate, checks: [{ name: "unit", status: "PASS" }], evidence_ref: `ref:sha256:${evidence}` };
  writeFileSync(join(runDir, "events.jsonl"), `${JSON.stringify({
    ...joined, task: "I#247", state: "WORKING", lifecycle: "running", seq: 1, message_id: "event-1", event_id: "event-1", updated_at: "2026-10-09T10:00:00.000Z",
  })}
`);
  writeFileSync(join(runDir, "I#247.json"), JSON.stringify({
    ...joined, task: "I#247", state: "CLOSED", lifecycle: "closed", seq: 2, message_id: "record-2", updated_at: "2026-10-09T12:00:00.000Z",
  }, null, 2));
  writeFileSync(join(runDir, "I#248.json"), JSON.stringify({
    task: "I#248", run: "run-a", state: "BLOCKED", seq: 1, message_id: "record-248", updated_at: "2026-10-09T11:00:00.000Z",
  }));
  writeFileSync(join(siblingRunDir, "I#999.json"), JSON.stringify({
    task: "I#999", run: "run-b", state: "CLOSED", seq: 1, message_id: "record-999", branch: "ticket/247-history", updated_at: "2026-10-09T13:00:00.000Z",
  }));
  return { root, repo, worktree, candidate, orchestrator, runDir, evidence };
}

test("history joins run entries with worktree, upstream state, checks and evidence", () => {
  const fixture = historyFixture();
  try {
    const result = history({ dir: fixture.runDir, run: "run-a", root: fixture.repo });
    assert.equal(result.run, "run-a");
    assert.equal(result.dir, fixture.runDir);
    assert.deepEqual(result.entries.map(({ task, seq }) => [task, seq]), [["I#247", 1], ["I#248", 1], ["I#247", 2]]);
    const [event, , closed] = result.entries;
    assert.equal(event.source, "event");
    assert.equal(closed.source, "record");
    assert.equal(canonicalWorktree(closed.worktree), canonicalWorktree(fixture.worktree));
    assert.equal(closed.worktree_state, "present");
    assert.equal(closed.branch, "ticket/247-history");
    assert.equal(closed.upstream, "main");
    assert.equal(closed.upstream_state, "tracking");
    assert.equal(closed.ahead, 1);
    assert.equal(closed.behind, 0);
    assert.equal(closed.candidate, fixture.candidate);
    assert.equal(closed.candidate_state, "present");
    assert.equal(closed.candidate_ahead, 1);
    assert.deepEqual(closed.checks, [{ name: "unit", status: "PASS" }]);
    assert.equal(closed.evidence, `ref:sha256:${fixture.evidence}`);
    assert.ok(!result.entries.some((entry) => entry.task === "I#999"), "sibling run entries are not listed");
    const filtered = history({ dir: fixture.runDir, run: "run-a", root: fixture.repo, task: "I#248" });
    assert.deepEqual(filtered.entries.map((entry) => entry.task), ["I#248"]);
    const display = historyRow(closed);
    assert.equal(canonicalWorktree(display.worktree), canonicalWorktree(fixture.worktree));
    assert.equal(display.upstream, "main +1/-0");
    assert.equal(display.checks, "unit=PASS");
    assert.equal(display.evidence, `ref:sha256:${fixture.evidence}`);

    const cli = (args) => spawnSync(
      process.execPath,
      [join(dirname(fileURLToPath(import.meta.url)), "mailbox.mjs"), "history", "--run", "run-a", "--root", fixture.repo, ...args],
      { encoding: "utf8", env: { ...process.env, ORCH_DIR: fixture.orchestrator } },
    );
    const json = cli(["--json"]);
    assert.equal(json.status, 0, json.stderr);
    assert.deepEqual(JSON.parse(json.stdout), result);
    const text = cli([]);
    assert.equal(text.status, 0, text.stderr);
    for (const expected of [closed.worktree, "ticket/247-history", "main +1/-0", "unit=PASS", `ref:sha256:${fixture.evidence}`]) {
      assert.ok(text.stdout.includes(expected), `text listing is missing ${expected}`);
    }
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

test("history renders a removed worktree instead of failing", () => {
  const fixture = historyFixture();
  try {
    historyGit(fixture.repo, "worktree", "remove", fixture.worktree);
    const result = history({ dir: fixture.runDir, run: "run-a", root: fixture.repo });
    const closed = result.entries.find((entry) => entry.task === "I#247" && entry.seq === 2);
    assert.equal(closed.worktree, null);
    assert.equal(closed.worktree_state, "missing");
    assert.equal(closed.branch_state, "present");
    assert.equal(closed.upstream_state, "tracking");
    assert.equal(historyRow(closed).worktree, "(missing)");
  } finally {
    rmSync(fixture.root, { recursive: true, force: true });
  }
});

// --- ORCH-05 residuals (#288) E8/E9/E5 ---
function e8Binding(dir, task) {
  const candidate = candidateAtHead();
  const review = candidateReview(task, candidate, "4.6.0");
  const linked = reviewerReportLink(dir, { ...review, ref: storeEvidence(dir, JSON.stringify(review)) });
  return { candidate, binding: { task, run: "run-test", candidate, review: linked, memory: memoryEvidence(dir, task, candidate, `obs-${task.replace(/[^A-Za-z0-9-]/g, "")}`) } };
}
const terminalOpts = (dir, task, candidate, binding, extra = {}) => ({ dir, run: "run-test", task, candidate, state: "READY", summary: "residuals test", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: binding, pew_run_id: PEW_RUN, session: PEW_SESSION, silent: true, nonBlocking: true, now, ...extra });
// Expiry is checked against the real clock (see mailbox.mjs E9 gate), so
// fixtures must be relative to Date.now(), not the injected report clock.
const futureExpiry = new Date(Date.now() + 60 * min).toISOString();
const pastExpiry = new Date(Date.now() - min).toISOString();

test("E8: a PASS attestation without a reviewer-report link is BLOCKED, never READY (mutation: removing the E8 check flips it to READY)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e8-forge-"));
  try {
    const { candidate, binding } = e8Binding(dir, "I#e8-forge");
    const unlinked = { ...binding.review };
    delete unlinked.report_ref; delete unlinked.report_digest;
    const result = verifiedReport()(terminalOpts(dir, "I#e8-forge", candidate, { ...binding, review: unlinked }));
    assert.equal(result.state, "BLOCKED");
    assert.equal(result.evidence_binding.status, "blocked");
    assert.match(result.evidence_binding.reason, /reporter report|reviewer report/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("E8: a forged reviewer-report digest or mismatched report identity is BLOCKED; a real linked report is READY and persisted", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e8-link-"));
  try {
    const { candidate, binding } = e8Binding(dir, "I#e8-link");
    const forgedDigest = { ...binding.review, report_digest: "0".repeat(64) };
    assert.equal(verifiedReport()(terminalOpts(dir, "I#e8-link", candidate, { ...binding, review: forgedDigest })).state, "BLOCKED");
    const wrongReport = { task: "I#e8-link", run: "run-test", candidate: "f".repeat(40), provider: binding.review.provider, status: "PASS", output_digest: binding.review.output_digest, scope_digest: binding.review.scope_digest };
    const wrongContent = JSON.stringify(wrongReport);
    const mismatched = { ...binding.review, report_ref: storeEvidence(dir, wrongContent), report_digest: createHash("sha256").update(wrongContent).digest("hex") };
    assert.equal(verifiedReport()(terminalOpts(dir, "I#e8-link", candidate, { ...binding, review: mismatched })).state, "BLOCKED");
    const good = verifiedReport()(terminalOpts(dir, "I#e8-link", candidate, binding));
    assert.equal(good.state, "READY");
    assert.equal(good.evidence_binding.review.report_ref, binding.review.report_ref);
    assert.equal(good.evidence_binding.review.report_digest, binding.review.report_digest);
    const replay = verifiedReport()(terminalOpts(dir, "I#e8-link", candidate, binding));
    assert.equal(replay.state, "READY");
    assert.equal(replay.seq, good.seq);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("E9: a bounded override waives only provider-unverified, persists consumption, and cannot be reused (mutation: removing it makes the first assertion BLOCKED)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e9-waive-"));
  try {
    const { candidate, binding } = e8Binding(dir, "I#e9-waive");
    const unverifiedReport = createMailboxSupervisor({ providerVerifier: () => ({ status: "unverified", reason: "provider unavailable" }), pewRunReader: pewStubReader }).report;
    const override = { overrideId: "ov-1", reason: "provider outage accepted by master", scope: "provider_unverified", expires_at: futureExpiry, task: "I#e9-waive", run: "run-test" };
    assert.equal(unverifiedReport(terminalOpts(dir, "I#e9-waive", candidate, binding)).state, "BLOCKED");
    const waived = unverifiedReport(terminalOpts(dir, "I#e9-waive", candidate, binding, { override, summary: "waived terminal" }));
    assert.equal(waived.state, "READY");
    assert.equal(waived.overrides.length, 1);
    assert.equal(waived.overrides[0].overrideId, "ov-1");
    assert.equal(waived.overrides[0].candidate, candidate);
    assert.ok(waived.overrides[0].consumedAt);
    assert.match(waived.evidence_binding.reason, /waived/);
    // Same overrideId on a fresh terminal attempt: one-shot spent, BLOCKED.
    const reuse = unverifiedReport(terminalOpts(dir, "I#e9-waive", candidate, binding, { override, summary: "reuse attempt" }));
    assert.equal(reuse.state, "BLOCKED");
    assert.equal(reuse.overrides.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("E9: malformed, expired, wrong-scope and identity-mismatch overrides never waive (default-deny)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e9-deny-"));
  try {
    const { candidate, binding } = e8Binding(dir, "I#e9-deny");
    const unverifiedReport = createMailboxSupervisor({ providerVerifier: () => ({ status: "unverified", reason: "provider unavailable" }), pewRunReader: pewStubReader }).report;
    const base = { overrideId: "ov-x", reason: "r", scope: "provider_unverified", expires_at: futureExpiry };
    for (const override of [
      { ...base, reason: "" },
      { ...base, expires_at: pastExpiry },
      { ...base, scope: "identity" },
      { ...base, task: "I#other" },
      { reason: "r", scope: "provider_unverified", expires_at: futureExpiry },
      "not-an-object",
    ]) {
      assert.equal(unverifiedReport(terminalOpts(dir, "I#e9-deny", candidate, binding, { override, summary: `deny ${JSON.stringify(override).slice(0, 30)}` })).state, "BLOCKED");
    }
    // Identity mismatch is blocked at the shape layer: override must not rescue it.
    const wrongCandidate = { ...binding, review: { ...binding.review, candidate: "f".repeat(40) } };
    const rescued = unverifiedReport(terminalOpts(dir, "I#e9-deny", candidate, wrongCandidate, { override: { ...base, overrideId: "ov-id" }, summary: "identity rescue attempt" }));
    assert.equal(rescued.state, "BLOCKED");
    assert.equal(rescued.evidence_binding.status, "blocked");
    // Failing checks still gate even with a valid override.
    const failing = unverifiedReport(terminalOpts(dir, "I#e9-deny", candidate, binding, { override: { ...base, overrideId: "ov-checks" }, checks: ["unit=FAIL"], summary: "override with failing checks" }));
    assert.equal(failing.state, "BLOCKED");
    assert.equal(failing.overrides.length, 0);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("E5: a FAILED unbound task cannot reach READY inline even with fresh valid evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e5-unbound-"));
  try {
    const { candidate, binding } = e8Binding(dir, "I#e5-unbound");
    verifiedReport()({ dir, run: "run-test", task: "I#e5-unbound", state: "FAILED", summary: "attempt failed", silent: true, nonBlocking: true, now });
    assert.throws(() => verifiedReport()(terminalOpts(dir, "I#e5-unbound", candidate, binding)), /FAILED \(terminal per attempt\)/);
    const saved = JSON.parse(readFileSync(join(dir, fileFor("I#e5-unbound")), "utf8"));
    assert.equal(saved.state, "FAILED");
    assert.throws(() => verifiedReport()({ dir, run: "run-test", task: "I#e5-unbound", state: "WORKING", summary: "inline resume", silent: true, nonBlocking: true, now }), /FAILED \(terminal per attempt\)/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("E5: BLOCKED without fresh proof stays BLOCKED; the legal provider-recovery retry still reaches READY", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e5-blocked-"));
  try {
    const { candidate, binding } = e8Binding(dir, "I#e5-blocked");
    let available = false;
    const reportFn = createMailboxSupervisor({ providerVerifier: () => available ? ({ status: "verified" }) : ({ status: "unverified", reason: "provider unavailable" }), pewRunReader: pewStubReader }).report;
    const blocked = reportFn(terminalOpts(dir, "I#e5-blocked", candidate, binding));
    assert.equal(blocked.state, "BLOCKED");
    const stillBlocked = reportFn(terminalOpts(dir, "I#e5-blocked", candidate, binding, { summary: "retry without proof" }));
    assert.equal(stillBlocked.state, "BLOCKED");
    available = true;
    const recovered = reportFn(terminalOpts(dir, "I#e5-blocked", candidate, binding, { summary: "retry after recovery" }));
    assert.equal(recovered.state, "READY");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("report BLOCKED persists a validated caller blocker; derivation covers pending_ask/budget/review/check signals", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-blocker-"));
  try {
    const start = Date.parse("2026-12-15T00:00:00Z");
    const caller = {
      class: "test", summary: "unit red", scope: "ticket", owner: "agent",
      recovery: { kind: "dependency", ref: "task:p" }, decision_class: "autonomous", retry_eligible: true,
    };
    const blocked = report({
      dir, run: "run-blocker", task: "I#901", state: "BLOCKED", summary: "unit red",
      checks: ["unit=FAIL"], required_checks: ["unit"], blocker: caller,
      now: start, silent: true, nonBlocking: true,
    });
    assert.equal(blocked.state, "BLOCKED");
    assert.deepEqual(blocked.blocker, { ...caller, recorded_at: new Date(start).toISOString() });
    const saved = JSON.parse(readFileSync(join(dir, "I-901.json"), "utf8"));
    assert.deepEqual(saved.blocker, blocked.blocker);

    assert.throws(() => report({
      dir, run: "run-blocker", task: "I#902", state: "BLOCKED", summary: "bad class",
      blocker: { ...caller, class: "bogus" }, now: start, silent: true, nonBlocking: true,
    }));

    const longSummary = report({
      dir, run: "run-blocker", task: "I#903", state: "BLOCKED", summary: "x".repeat(600),
      blocker: { ...caller, summary: "y".repeat(600) }, now: start, silent: true, nonBlocking: true,
    });
    assert.equal(longSummary.blocker.summary.length, 512);

    const working = report({
      dir, run: "run-blocker", task: "I#904", state: "WORKING", summary: "progress",
      blocker: caller, now: start, silent: true, nonBlocking: true,
    });
    assert.equal(working.blocker, undefined);

    ask({ dir, run: "run-blocker", task: "I#905", question: "Which contract?", silent: true, nonBlocking: true });
    const asked = report({
      dir, run: "run-blocker", task: "I#905", state: "BLOCKED", summary: "blocked on ask",
      now: start + 1000, silent: true, nonBlocking: true,
    });
    assert.equal(asked.state, "BLOCKED");
    assert.equal(asked.blocker.class, "operator");
    assert.equal(asked.blocker.decision_class, "operator");

    const quota = report({
      dir, run: "run-blocker", task: "I#906", state: "BLOCKED", summary: "over token budget",
      usage: { tokens: 10_001 }, budget: { tokens: 10_000 },
      now: start, silent: true, nonBlocking: true,
    });
    assert.equal(quota.state, "BLOCKED");
    assert.ok(quota.budget_block);
    assert.equal(quota.blocker.class, "quota");

    const testDerived = report({
      dir, run: "run-blocker", task: "I#907", state: "BLOCKED", summary: "unit red",
      checks: ["unit=FAIL"], required_checks: ["unit"],
      now: start, silent: true, nonBlocking: true,
    });
    assert.equal(testDerived.blocker.class, "test");
    assert.equal(testDerived.blocker.decision_class, "autonomous");
    assert.equal(testDerived.blocker.retry_eligible, true);

    report({
      dir, run: "run-blocker", task: "I#908", state: "DEVELOPMENT", summary: "review pending",
      checks: ["unit=PASS"],
      evidence_binding: { task: "I#908", run: "run-blocker", candidate: "c".repeat(40), review: { status: "FAIL" } },
      now: start, silent: true, nonBlocking: true,
    });
    const reviewDerived = report({
      dir, run: "run-blocker", task: "I#908", state: "BLOCKED", summary: "review failed",
      checks: ["unit=PASS"], required_checks: ["unit"],
      now: start + 1000, silent: true, nonBlocking: true,
    });
    assert.equal(reviewDerived.state, "BLOCKED");
    assert.equal(reviewDerived.blocker.class, "review");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
