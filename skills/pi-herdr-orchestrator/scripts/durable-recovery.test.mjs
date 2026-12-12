// ORCH-09 (#292) durable recovery matrix. One real test per locally-owned
// failure mode; upstream-owned slices are recorded as accepted-risk below,
// never faked locally:
//
// 1. Agent crash (kill -9 mid-lock): test below (subprocess, real lock).
// 2. Parent restart: test below (fresh child process re-reads state).
// 3. Workflow interruption: ACCEPTED-RISK upstream. Resume/replay of an
//    interrupted pi-extensible-workflows run and cold recovery on
//    session_start are owned by pi-extensible-workflows (workflow_resume /
//    host cold-recovery). Local slice only: this repo reads journal
//    state.json that already exists (pew-run-reader) and refuses binds/
//    claims on terminal runs; that slice is tested below.
// 4. Quota exhaustion: ACCEPTED-RISK upstream. Token/wall enforcement and
//    workflow_resume with a fresh budget are owned by
//    pi-extensible-workflows (PEW is sole budget authority, ORCH-05 E6).
//    Local slice only: mailbox budget_block is advisory and loop/graph
//    caps are pure decisions; both tested below.
// 5. Worker timeout: test below (fanout-retry classification). Killing a
//    hung worker is host-owned (Herdr/Pi): ACCEPTED-RISK sub-gap; this
//    repo only classifies.
// 6. Lost IPC: test below (liveAgents null => NO_HERDR, persist proceeds).
// 7. Stale worktrees: test below (manual dir removal fail-closed, then
//    operator `git worktree prune` restores inspectability).
// 8. Concurrent retry: test below (two real concurrent binds, one winner).
// 9. Failed reviewer: slice below (failed review never READY/CLOSED and
//    loop BLOCKED->retry stays bounded). Real GGA/Gentle/Engram verifier
//    binaries are NOT exercised here: ACCEPTED-RISK sub-gap, verifiers are
//    injected fakes in unit tests by design (F6 pins paths, not execution).
//10. Terminal-state persistence failure: tests below. ACCEPTED-RISK:
//    no fsyncSync exists in skills/pi-herdr-orchestrator/scripts/*.mjs, so
//    durability is guaranteed against process crash only, never power-loss.
//
// Latency is measured in-test around the recovery call only (fixtures and
// deliberate sleeps excluded) and asserted against generous bounds taken
// from the code (lock waiter 5000ms, stale-reclaim gate 15000ms). Measured
// numbers are recorded in docs/durable-recovery.md.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createGraphState, loadGraphState, persistGraphState, planSupervisorRecovery, saveGraphState, stepGraphState } from "./graph-supervisor.mjs";
import { withLock } from "./lock.mjs";
import { classify, createMailboxSupervisor, fileFor, latestReport, notifyAgent, readReports, report, runDir, status } from "./mailbox.mjs";
import { resolveFanout } from "./fanout-retry.mjs";
import { planLoopStep } from "./loop-supervisor.mjs";
import { inspectWorktreeLifecycle } from "../../../scripts/worktree-factory.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const MAILBOX = join(HERE, "mailbox.mjs");
const RUN_A = "11111111-1111-4111-8111-111111111111";
const RUN_B = "22222222-2222-4222-8222-222222222222";
const SESSION_A = "aaaaaaaa-1111-4111-8111-111111111111";
const skipWin = process.platform === "win32" ? { skip: "subprocess kill/barrier harness needs POSIX signals and /bin/sh" } : false;

function writePewRun(root, runId, overrides = {}) {
  const dir = join(root, "projects", "proj", "sessions", "sess", "runs", runId);
  mkdirSync(dir, { recursive: true });
  const state = {
    id: runId, state: "running", parentRunId: null, retry: null, cwd: null, sessionId: null,
    budget: { tokens: { soft: 100000, hard: 200000 }, agentLaunches: { hard: 32 } }, budgetVersion: 1,
    agents: [{ id: `${runId}:1`, name: "dev", label: "dev", state: "running", parentId: null, structuralPath: [], model: { provider: "p", model: "m", thinking: "high" }, requestedModel: null, sessionId: SESSION_A, sessionIds: [SESSION_A] }],
    ...overrides,
  };
  writeFileSync(join(dir, "state.json"), JSON.stringify(state));
  return dir;
}

function git(cwd, args) {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.equal(r.status, 0, `${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForFile(file, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (existsSync(file)) return;
    await sleep(25);
  }
  throw new Error(`timed out waiting for ${file}`);
}

function tmpFiles(dir) {
  return readdirSync(dir, { recursive: true }).filter((f) => String(f).endsWith(".tmp"));
}

// -- Mode 8: concurrent retry (real processes, barrier release) ----------

test("mode 8 concurrent retry: two concurrent binds for one task have exactly one winner", skipWin || { timeout: 30000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-concurrent-"));
  const children = [];
  try {
    const pewRoot = join(root, "pew");
    writePewRun(pewRoot, RUN_A);
    writePewRun(pewRoot, RUN_B);
    const orchDir = join(root, "orchestrator");
    mkdirSync(orchDir, { recursive: true });
    const barrier = join(root, "go");
    const harness = join(root, "bind-child.mjs");
    writeFileSync(harness, `
import { createMailboxSupervisor } from ${JSON.stringify(pathToFileURL(MAILBOX).href)};
import { existsSync } from "node:fs";
const sup = createMailboxSupervisor({ pewScanRoots: [process.env.PEW_ROOT] });
const deadline = Date.now() + 15000;
while (!existsSync(process.env.BARRIER) && Date.now() < deadline) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); }
try {
  sup.bindTask({ run: "r1", task: "I#292", pew_run_id: process.env.PEW_RUN, silent: true });
  process.stdout.write("BOUND\\n");
} catch (error) {
  process.stderr.write(String(error.message) + "\\n");
  process.exit(2);
}
`);
    const env = { ...process.env, ORCH_DIR: orchDir, PEW_ROOT: pewRoot, BARRIER: barrier, ORCH_MASTER: "" };
    const launch = (pewRun) => new Promise((resolve) => {
      const child = spawn(process.execPath, [harness], { env: { ...env, PEW_RUN: pewRun }, stdio: ["ignore", "pipe", "pipe"] });
      children.push(child);
      let out = "", err = "";
      child.stdout.on("data", (d) => { out += d; });
      child.stderr.on("data", (d) => { err += d; });
      child.on("close", (code) => resolve({ code, out, err }));
    });
    const started = performance.now();
    const attempts = [launch(RUN_A), launch(RUN_B)];
    await sleep(400); // both children up and spinning on the barrier
    writeFileSync(barrier, "go");
    const results = await Promise.all(attempts);
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 15000, `concurrent binds took ${elapsed}ms`);
    const winners = results.filter((r) => r.code === 0);
    const losers = results.filter((r) => r.code === 2);
    assert.equal(winners.length, 1, `expected 1 winner, got ${JSON.stringify(results)}`);
    assert.equal(losers.length, 1, `expected 1 refused bind: ${JSON.stringify(results)}`);
    assert.match(losers[0].err, /second active execution/);
    assert.doesNotMatch(losers[0].err, /Timed out waiting for lock/);
    // Exactly one persisted record, seq 1, one run bound; events JSON-clean.
    const dir = join(orchDir, "r1");
    const reports = readReports(dir);
    assert.equal(reports.length, 1);
    assert.equal(reports[0].seq, 1);
    assert.ok([RUN_A, RUN_B].includes(reports[0].pew_binding.runId));
    const events = readFileSync(join(dir, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(events.length, 1);
    assert.deepEqual(tmpFiles(root), []);
    // The winner can still report (holder admitted, record not corrupted).
    const holder = createMailboxSupervisor({ pewScanRoots: [pewRoot] });
    const after = holder.report({ dir, run: "r1", task: "I#292", state: "WORKING", pew_run_id: reports[0].pew_binding.runId, pane: "w1:p1", session: SESSION_A, summary: "holder alive", silent: true, nonBlocking: true });
    assert.equal(after.state, "WORKING");
    assert.equal(after.seq, 2);
    console.info(`mode8 concurrent-bind wall=${Math.round(elapsed)}ms`);
  } finally {
    for (const c of children) { try { c.kill("SIGKILL"); } catch { /* already exited */ } }
    rmSync(root, { recursive: true, force: true });
  }
});

// -- Mode 1: agent crash (kill -9 mid-lock) --------------------------------

test("mode 1 agent crash: kill -9 mid-lock, waiter times out at 5s, stale reclaim after 15s gate", skipWin || { timeout: 60000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-crash-"));
  let child = null;
  try {
    const target = join(root, "record.json");
    const ready = join(root, "ready");
    const harness = join(root, "hold-lock.mjs");
    writeFileSync(harness, `
import { withLock } from ${JSON.stringify(pathToFileURL(join(HERE, "lock.mjs")).href)};
import { writeFileSync } from "node:fs";
withLock(process.argv[2], () => {
  writeFileSync(process.argv[3], "locked");
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 120000);
});
`);
    child = spawn(process.execPath, [harness, target, ready], { stdio: "ignore" });
    await waitForFile(ready);
    const lockDir = join(root, ".record.json.lock");
    assert.ok(existsSync(join(lockDir, "owner.json")), "lock owner published before kill");
    child.kill("SIGKILL");
    await new Promise((resolve) => child.once("close", resolve));
    child = null;
    // (c) no record was ever written: nothing truncated to repair.
    assert.equal(existsSync(target), false);
    // (a) immediate acquire attempt: lock is fresh (<15s) so reclaim is
    // refused and the waiter expires on its own 5s timeout.
    const t0 = performance.now();
    assert.throws(() => withLock(target, () => {}, 5000), /Timed out waiting for lock/);
    const waiterMs = performance.now() - t0;
    assert.ok(waiterMs >= 4500 && waiterMs < 10000, `waiter=${waiterMs}ms`);
    // (b) backdate the lock past the 15s reclaim gate; owner pid is dead.
    const past = new Date(Date.now() - 20000);
    utimesSync(lockDir, past, past);
    const t1 = performance.now();
    let acquired = false;
    withLock(target, () => { acquired = true; });
    const reclaimMs = performance.now() - t1;
    assert.equal(acquired, true);
    assert.ok(reclaimMs < 5000, `reclaim=${reclaimMs}ms`);
    assert.equal(existsSync(lockDir), false, "reclaimed lock released cleanly");
    console.info(`mode1 waiter-timeout=${Math.round(waiterMs)}ms reclaim-after-backdate=${Math.round(reclaimMs)}ms`);
  } finally {
    if (child) { try { child.kill("SIGKILL"); } catch { /* noop */ } }
    rmSync(root, { recursive: true, force: true });
  }
});

// -- Mode 2 + pending ask / stale: fresh process restart -------------------

test("mode 2 parent restart: fresh process re-reads bind, pending ask, graph and stale flag", skipWin || { timeout: 30000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-restart-"));
  try {
    const pewRoot = join(root, "pew");
    writePewRun(pewRoot, RUN_A);
    const orchDir = join(root, "orchestrator");
    const dir = join(orchDir, "r1");
    mkdirSync(dir, { recursive: true });
    const sup = createMailboxSupervisor({ pewScanRoots: [pewRoot] });
    sup.bindTask({ dir, run: "r1", task: "I#292", pew_run_id: RUN_A, silent: true });
    sup.report({ dir, run: "r1", task: "I#292", state: "WORKING", pew_run_id: RUN_A, agent: "dev", pane: "w1:p1", session: SESSION_A, summary: "phase 1", silent: true, nonBlocking: true });
    const asked = sup.ask({ dir, run: "r1", task: "I#292", pew_run_id: RUN_A, agent: "dev", question: "Which contract?", session: SESSION_A, silent: true });
    assert.ok(asked.pending_ask?.message_id);
    // Graph persisted by the "old parent".
    const graphDir = join(root, "graph");
    let graph = createGraphState({ runId: "run-restart", nodes: [{ id: "task:I#292", type: "task", status: "running" }] });
    graph = stepGraphState(graph, { type: "fail", nodeId: "task:I#292", reason: "blocked" });
    persistGraphState(graphDir, graph);
    const before = latestReport(dir, "I#292");

    // Fresh child process: parent restart, no in-process state survives.
    const reader = join(root, "restart-reader.mjs");
    writeFileSync(reader, `
import { loadGraphState, planSupervisorRecovery } from ${JSON.stringify(pathToFileURL(join(HERE, "graph-supervisor.mjs")).href)};
import { latestReport, readReports } from ${JSON.stringify(pathToFileURL(MAILBOX).href)};
const t0 = performance.now();
const reports = readReports(process.argv[2]);
const latest = latestReport(process.argv[2], "I#292");
const loaded = loadGraphState(process.argv[3]);
const actions = planSupervisorRecovery(reports, [{ name: "other-agent" }], { master: "master" });
process.stdout.write(JSON.stringify({ ms: performance.now() - t0, latest, loaded, actions }));
`);
    const t0 = performance.now();
    const r = spawnSync(process.execPath, [reader, dir, graphDir], { encoding: "utf8", timeout: 20000 });
    const wallMs = performance.now() - t0;
    assert.equal(r.status, 0, r.stderr);
    const got = JSON.parse(r.stdout);
    assert.ok(got.ms < 5000, `in-child recovery=${got.ms}ms`);
    assert.equal(got.latest.seq, before.seq);
    assert.equal(got.latest.state, "BLOCKED");
    assert.equal(got.latest.pending_ask.message_id, before.pending_ask.message_id);
    assert.equal(got.latest.pew_binding.runId, RUN_A);
    assert.deepEqual(got.loaded, loadGraphState(graphDir));
    assert.equal(got.loaded.transition_count, 1);
    assert.deepEqual(got.actions, [{ type: "pending-ask", task: "I#292", from: "dev", to: "master", question_id: before.pending_ask.message_id, question: "Which contract?", state: "BLOCKED", reason: "pending-ask" }]);
    // Stale classification survives restart too: backdated WORKING + staleMs.
    const staleEntry = { ...before, state: "WORKING", pending_ask: null, updated_at: new Date(Date.now() - 11 * 60000).toISOString() };
    assert.equal(classify(staleEntry, { agent_status: "working", pane_id: "w1:p1", agent_session: { value: SESSION_A } }, Date.now(), 10 * 60000), "STALE");
    console.info(`mode2 restart wall=${Math.round(wallMs)}ms in-child=${Math.round(got.ms)}ms`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// -- Mode 5: worker timeout (fanout classification, subprocess-free) -------

test("mode 5 worker timeout: TIMEOUT/NONE retries once then blocks; side effects unknown blocks immediately", () => {
  const graph = createGraphState({ runId: "run-fanout", budget: { maxRetries: 1 }, nodes: [{ id: "task:I#292", type: "task", status: "running" }] });
  const timeout = { task: "I#292", agent: "dev", outcome: "TIMEOUT", cause: "TIMEOUT", liveness: "STALE", side_effects: "NONE", evidence: "ref:sha256:" + "a".repeat(64) };
  const t0 = performance.now();
  const first = resolveFanout({ run: "run-fanout", branches: [timeout], graph });
  const ms = performance.now() - t0;
  assert.ok(ms < 5000, `fanout classify=${ms}ms`);
  assert.equal(first.branches[0].decision, "RETRY");
  assert.equal(first.reason, "FANOUT_RETRY_BOUNDED");
  // Apply the retry actions, then the same timeout exhausts the bound.
  let retried = graph;
  for (const action of first.actions) retried = stepGraphState(retried, action);
  assert.equal(retried.nodes[0].retry_count, 1);
  const second = resolveFanout({ run: "run-fanout", branches: [timeout], graph: retried });
  assert.equal(second.branches[0].decision, "BLOCK");
  assert.equal(second.reason, "FANOUT_RETRY_EXHAUSTED");
  const unknown = resolveFanout({ run: "run-fanout", branches: [{ ...timeout, side_effects: "UNKNOWN" }], graph });
  assert.equal(unknown.branches[0].decision, "BLOCK");
  assert.equal(unknown.reason, "FANOUT_SIDE_EFFECTS_UNCERTAIN");
  console.info(`mode5 fanout-classify=${Math.round(ms)}ms`);
});

// -- Mode 6: lost IPC -------------------------------------------------------

test("mode 6 lost IPC: missing herdr degrades status to NO_HERDR and never blocks persistence", () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-noipc-"));
  try {
    const dir = join(root, "orchestrator", "r1");
    mkdirSync(dir, { recursive: true });
    const gone = spawnSync("herdr", ["agent", "list"], { encoding: "utf8" });
    const herdrAvailable = gone.status === 0 && !gone.error;
    // notifyAgent to a bogus agent must return, not throw, with or without herdr.
    assert.equal(typeof notifyAgent("no-such-agent-xyz", "hi", { nonBlocking: false }), "boolean");
    report({ dir, run: "r1", task: "I#292", state: "WORKING", summary: "persisted without IPC", silent: true, nonBlocking: true });
    const t0 = performance.now();
    // status() prints; capture by running the CLI in a child with a PATH
    // that cannot resolve herdr, so liveAgents() sees ENOENT => null.
    const emptyBin = join(root, "bin");
    mkdirSync(emptyBin);
    const cli = spawnSync(process.execPath, [MAILBOX, "status", "--run", "r1", "--json"], {
      encoding: "utf8", timeout: 20000,
      env: { ...process.env, ORCH_DIR: join(root, "orchestrator"), PATH: emptyBin },
    });
    const ms = performance.now() - t0;
    assert.equal(cli.status, 0, cli.stderr);
    const rows = JSON.parse(cli.stdout);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].state, "WORKING");
    // PATH held only the node binary's dir-less env: herdr unresolvable => null.
    assert.equal(rows[0].flag, "NO_HERDR", `expected NO_HERDR with herdr off PATH, got ${rows[0].flag}`);
    assert.ok(ms < 15000, `status=${ms}ms`);
    console.info(`mode6 status-no-herdr=${Math.round(ms)}ms herdrAvailable=${herdrAvailable}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// -- Mode 7: stale worktrees ------------------------------------------------

test("mode 7 stale worktree: manually removed dir stays fail-closed until git worktree prune", skipWin || { timeout: 30000 }, () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-stale-wt-"));
  try {
    git(root, ["init", "-q", "-b", "dev"]);
    git(root, ["config", "user.email", "test@example.com"]);
    git(root, ["config", "user.name", "Test"]);
    writeFileSync(join(root, "file.txt"), "base\n");
    git(root, ["add", "."]);
    git(root, ["commit", "-qm", "base"]);
    git(root, ["worktree", "add", "-q", "-b", "worktree/stale-wt", join(root, ".worktrees", "stale-wt"), "dev"]);
    const settings = join(root, "settings.json");
    writeFileSync(settings, "{}\n");
    const t0 = performance.now();
    const healthy = inspectWorktreeLifecycle({ slug: "stale-wt", root, base: "dev", settingsPath: settings });
    assert.equal(healthy.exists, true);
    assert.equal(healthy.statusChecked, true);
    // Operator deletes the directory by hand: git still lists a worktree
    // whose path is gone; inspect must fail closed, not crash.
    rmSync(join(root, ".worktrees", "stale-wt"), { recursive: true, force: true });
    const stale = inspectWorktreeLifecycle({ slug: "stale-wt", root, base: "dev", settingsPath: settings });
    assert.equal(stale.exists, true, "git registration survives manual rm");
    assert.equal(stale.statusChecked, false);
    assert.equal(stale.dirty, null);
    assert.equal(stale.removable, false);
    assert.ok(stale.blockers.includes("worktree status could not be verified"));
    // The documented operator step (absent from the repo CLI by design).
    git(root, ["worktree", "prune"]);
    const pruned = inspectWorktreeLifecycle({ slug: "stale-wt", root, base: "dev", settingsPath: settings });
    assert.equal(pruned.exists, false);
    assert.ok(pruned.blockers.includes("worktree is not registered"));
    const ms = performance.now() - t0;
    assert.ok(ms < 20000, `inspect x3=${ms}ms`);
    console.info(`mode7 inspect-x3=${Math.round(ms)}ms`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// -- Modes 3/4 local slices + 9 slice ---------------------------------------

test("mode 3 slice: interrupted PEW run refuses bind/claim locally (resume is upstream)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-interrupted-"));
  try {
    const pewRoot = join(root, "pew");
    writePewRun(pewRoot, RUN_A, { state: "interrupted" });
    const dir = join(root, "orchestrator", "r1");
    mkdirSync(dir, { recursive: true });
    const sup = createMailboxSupervisor({ pewScanRoots: [pewRoot] });
    assert.throws(() => sup.bindTask({ dir, run: "r1", task: "I#292", pew_run_id: RUN_A, silent: true }), /is terminal \(interrupted\)/);
    assert.equal(readReports(dir).length, 0, "refused bind persisted nothing");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("mode 4 slice: mailbox budget_block is advisory; loop and graph caps stay bounded", () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-quota-"));
  try {
    const dir = join(root, "orchestrator", "r1");
    mkdirSync(dir, { recursive: true });
    const start = Date.parse("2026-11-26T11:00:00Z");
    report({ dir, run: "r1", task: "I#292", state: "WORKING", summary: "within", now: start, usage: { tokens: 400 }, budget: { tokens: 10000 }, silent: true, nonBlocking: true });
    const t0 = performance.now();
    const over = report({ dir, run: "r1", task: "I#292", state: "WORKING", summary: "over quota", now: start + 4000, usage: { tokens: 10001 }, budget: { tokens: 10000 }, silent: true, nonBlocking: true });
    const ms = performance.now() - t0;
    assert.equal(over.state, "WORKING", "advisory only (E6): report still persisted");
    assert.deepEqual(over.budget_block, { dimension: "tokens", limit: 10000, observed: 10401 });
    // Local pure caps: loop decision on budget, graph budget-exhausted.
    const task = "I#292";
    const graphBudget = createGraphState({ runId: "run-quota", budget: { maxTransitions: 1 }, nodes: [{ id: `task:${task}`, type: "task", status: "ready" }] });
    const stepped = stepGraphState(graphBudget, { type: "start", nodeId: `task:${task}` });
    const budgetPlan = planLoopStep({ graph: stepped, reports: [{ task, state: "BLOCKED", checks: [{ name: "unit", status: "FAIL" }] }], policy: { task } });
    assert.equal(budgetPlan.decision, "budget");
    assert.equal(budgetPlan.graph_action, null);
    assert.ok(ms < 5000, `advisory report=${ms}ms`);
    console.info(`mode4 advisory-report=${Math.round(ms)}ms`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("mode 9 slice: failed reviewer never READY/CLOSED and loop retry stays bounded", () => {
  const task = "I#292";
  const entry = {
    task, run: "r1", state: "BLOCKED", seq: 3, message_id: "report:x", message_ids: ["report:x"],
    checks: [{ name: "unit", status: "PASS" }], required_checks: ["unit"], summary: "review failed",
    evidence_binding: { review: { status: "FAIL", provider: "gga", reason: "candidate rejected" } },
  };
  const graph = createGraphState({ runId: "run-review", budget: { maxRetries: 1 }, nodes: [{ id: `task:${task}`, type: "task", status: "failed", retry_count: 1 }] });
  const t0 = performance.now();
  const plan = planLoopStep({ graph, reports: [entry], policy: { task } });
  const ms = performance.now() - t0;
  assert.ok(ms < 5000, `loop plan=${ms}ms`);
  assert.equal(plan.decision, "cap", "retry budget consumed: no unbounded re-review");
  assert.equal(plan.graph_action, null);
  console.info(`mode9 loop-plan=${Math.round(ms)}ms`);
});

// -- Mode 10: terminal-state persistence failure -----------------------------

test("mode 10a terminal persistence: corrupt record is never overwritten; CLOSED stays irreversible", () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-terminal-"));
  try {
    const dir = join(root, "orchestrator", "r1");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, fileFor("I#292"));
    writeFileSync(file, "{corrupt");
    assert.throws(() => report({ dir, run: "r1", task: "I#292", state: "WORKING", summary: "x", silent: true, nonBlocking: true }), /JSON|Unexpected|position/);
    assert.equal(readFileSync(file, "utf8"), "{corrupt", "corrupt record preserved, never silently replaced");
    writeFileSync(file, JSON.stringify({ task: "I#292", state: "CLOSED", seq: 9, message_id: "report:closed", message_ids: ["report:closed"], summary: "done" }));
    assert.throws(() => report({ dir, run: "r1", task: "I#292", state: "WORKING", summary: "zombie", silent: true, nonBlocking: true }), /CLOSED/);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).state, "CLOSED");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("mode 10b graph events: save backfills every missing transition, not only the last", () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-graph-events-"));
  try {
    const dir = join(root, "graph");
    let state = createGraphState({ runId: "run-events", nodes: [{ id: "a", type: "task", status: "ready" }, { id: "b", type: "task", status: "pending" }] });
    state = stepGraphState(state, { type: "start", nodeId: "a" }, { now: "2026-11-18T12:00:00.000Z" });
    state = stepGraphState(state, { type: "wait", nodeId: "b" }, { now: "2026-11-18T12:01:00.000Z" });
    state = stepGraphState(state, { type: "poll", nodeId: "b", satisfied: true }, { now: "2026-11-18T12:02:00.000Z" });
    assert.equal(state.transitions.length, 3);
    persistGraphState(dir, state);
    // Simulate crash-after-rename: graph.json has 3 transitions, events.jsonl only the first.
    const eventsFile = join(dir, "events.jsonl");
    writeFileSync(eventsFile, `${JSON.stringify(state.transitions[0])}\n`);
    const t0 = performance.now();
    saveGraphState(dir, state);
    const ms = performance.now() - t0;
    const events = readFileSync(eventsFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    assert.deepEqual(events.map((e) => e.index), [1, 2, 3], "all missing transitions backfilled on next save");
    assert.deepEqual(loadGraphState(dir), state);
    assert.ok(ms < 5000, `backfill save=${ms}ms`);
    console.info(`mode10b backfill-save=${Math.round(ms)}ms`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// -- Mode 8 bonus: concurrent graph saves ------------------------------------

test("mode 8 concurrent graph saves: two child processes cannot corrupt graph.json or events.jsonl", skipWin || { timeout: 30000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), "orch09-graph-concurrent-"));
  const children = [];
  try {
    const dir = join(root, "graph");
    const base = createGraphState({ runId: "run-graph-concurrent", nodes: [{ id: "task-a", type: "task", status: "ready" }, { id: "task-b", type: "task", status: "ready" }] });
    persistGraphState(dir, base);
    const harness = join(root, "graph-child.mjs");
    writeFileSync(harness, `
import { stepGraphState, loadGraphState, saveGraphState } from ${JSON.stringify(pathToFileURL(join(HERE, "graph-supervisor.mjs")).href)};
const deadline = Date.now() + 15000;
while (!process.env.BARRIER_EXISTS && Date.now() < deadline) {
  const { existsSync } = await import("node:fs");
  if (existsSync(process.env.BARRIER)) break;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
}
let state = loadGraphState(process.argv[2]);
state = stepGraphState(state, { type: "start", nodeId: process.env.NODE_ID });
saveGraphState(process.argv[2], state);
process.stdout.write("saved transition=" + state.transition_count + "\\n");
`);
    const barrier = join(root, "go");
    const launch = (nodeId) => new Promise((resolve) => {
      const child = spawn(process.execPath, [harness, dir], { env: { ...process.env, BARRIER: barrier, NODE_ID: nodeId }, stdio: ["ignore", "pipe", "pipe"] });
      children.push(child);
      let out = "", err = "";
      child.stdout.on("data", (d) => { out += d; });
      child.stderr.on("data", (d) => { err += d; });
      child.on("close", (code) => resolve({ code, out, err }));
    });
    const started = performance.now();
    const attempts = [launch("task-a"), launch("task-b")];
    await sleep(400);
    writeFileSync(barrier, "go");
    const results = await Promise.all(attempts);
    const elapsed = performance.now() - started;
    // Both children load-then-save the same base under the graph lock with
    // no CAS. Exactly one wins; the stale other is refused by the
    // payload/prefix gate (exit 1, "saveGraphState refused") instead of
    // silently overwriting, or reloads after the first save and appends
    // its own transition (exit 0). Never both-refused, never corrupted.
    const refused = results.filter((r) => r.code === 1 && /saveGraphState refused/.test(r.err));
    const succeeded = results.filter((r) => r.code === 0);
    assert.equal(succeeded.length + refused.length, 2, JSON.stringify(results));
    assert.ok(succeeded.length >= 1, `at least one save must land: ${JSON.stringify(results)}`);
    assert.ok(elapsed < 15000, `graph saves=${elapsed}ms`);
    const final = loadGraphState(dir);
    assert.ok(final, "graph.json is valid JSON with a readable shape");
    assert.equal(final.transition_count, final.transitions.length);
    const events = readFileSync(join(dir, "events.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
    const indexes = events.map((e) => e.index);
    assert.equal(new Set(indexes).size, indexes.length, `duplicate event indexes: ${indexes}`);
    // Invariant under every interleaving: events.jsonl indexes are unique
    // and exactly the indexes in the surviving graph.json transitions.
    // A refused stale save leaves the winner's graph+log untouched; a
    // reloaded second save appends transition 2. No dup, no hole, no
    // payload divergence.
    assert.deepEqual(indexes, final.transitions.map((t) => t.index));
    assert.equal(final.transition_count, indexes.length);
    assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith(".tmp")), []);
    console.info(`mode8 graph-concurrent wall=${Math.round(elapsed)}ms indexes=${indexes.join(",")}`);
  } finally {
    for (const c of children) { try { c.kill("SIGKILL"); } catch { /* already exited */ } }
    rmSync(root, { recursive: true, force: true });
  }
});
