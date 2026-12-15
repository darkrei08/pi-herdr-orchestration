// ORCH-05 slice 2 (E1/E2/E4): PEW run binding is supervisor-pinned and
// validated against the local PEW journal reader, never trusted from the
// reporter. Each forge path gets one failing-first test here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ask, createMailboxSupervisor, fileFor, fullCandidateCoverage, sameWorktreePath, validateEvidenceBinding } from "./mailbox.mjs";
import { readPewRun } from "./pew-run-reader.mjs";

const RUN_A = "11111111-1111-4111-8111-111111111111";
const RUN_B = "22222222-2222-4222-8222-222222222222";
const SESSION_A = "aaaaaaaa-1111-4111-8111-111111111111";
const SESSION_B = "bbbbbbbb-2222-4222-8222-222222222222";

function pewRun(overrides = {}) {
  const id = overrides.id ?? RUN_A;
  return {
    id: RUN_A,
    state: "running",
    parentRunId: null,
    retry: null,
    cwd: null,
    sessionId: null,
    agents: [{
      id: `${id}:1`,
      name: "dev",
      label: "dev",
      state: "running",
      parentId: null,
      structuralPath: [],
      model: { provider: "p", model: "m", thinking: "high" },
      requestedModel: null,
      sessionId: SESSION_A,
      sessionIds: [SESSION_A],
    }],
    // Typed PEW budget (invariant 7): bindTask refuses a journal record
    // without it, so fixtures carry one unless a test overrides it away.
    budget: { tokens: { soft: 100000, hard: 200000 }, agentLaunches: { hard: 32 } },
    budgetVersion: 1,
    worktrees: [],
    ...overrides,
    id,
  };
}

// Supervisor-pinned fake journal: tests inject it only at construction.
function supervisorWith(runs) {
  const reader = ({ runId }) => runs.get(runId) ?? null;
  return createMailboxSupervisor({
    providerVerifier: () => ({ status: "verified" }),
    pewRunReader: reader,
  });
}

function readRecord(dir, task) {
  return JSON.parse(readFileSync(join(dir, fileFor(task)), "utf8"));
}

test("E2: a WORKING report claiming an invented PEW run is refused and persists nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-invented-"));
  try {
    const sup = supervisorWith(new Map());
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: "invented", summary: "forge", silent: true, nonBlocking: true }),
      /PEW run invented is not found/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E2: a WORKING report claiming a terminal PEW run is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-terminal-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ state: "completed" })]]));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "zombie", silent: true, nonBlocking: true }),
      /PEW run .* is terminal \(completed\)/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E2: per-report pewRunReader injection is supervisor-only", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-inject-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, pewRunReader: () => pewRun(), silent: true, nonBlocking: true }),
      /pewRunReader is supervisor-only/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a second active execution for a bound task is refused and the holder record is preserved", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-double-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B })]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const first = sup.report({
      dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
      pane: "w1:p1", session: SESSION_A, summary: "holder", silent: true, nonBlocking: true,
    });
    assert.throws(
      () => sup.report({
        dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B,
        pane: "w1:p2", session: SESSION_B, summary: "second execution", silent: true, nonBlocking: true,
      }),
      /second active execution|bound to PEW run/,
    );
    const saved = readRecord(dir, "I#288");
    assert.equal(saved.seq, first.seq);
    assert.equal(saved.pew_binding.runId, RUN_A);
    assert.deepEqual(saved.identity, { pane: "w1:p1", session: SESSION_A });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a bound task report that omits the PEW run claim is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-omit-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", summary: "no claim", silent: true, nonBlocking: true }),
      /must claim pew_run_id/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: legitimate retry supersede is allowed when the bound run is journal-terminal and the new run cites it as source", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-retry-"));
  try {
    const runs = new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "attempt 1", silent: true, nonBlocking: true });
    sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "attempt 1 failed", silent: true, nonBlocking: true });
    runs.set(RUN_A, pewRun({ state: "failed" }));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_B });
    assert.equal(bound.pew_binding.runId, RUN_B);
    assert.equal(bound.pew_binding.sourceRunId, RUN_A);
    const resumed = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "attempt 2", silent: true, nonBlocking: true });
    assert.equal(resumed.state, "WORKING");
    assert.equal(resumed.pew_binding.runId, RUN_B);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a second active legacy execution with a conflicting session is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-legacy-"));
  try {
    const sup = supervisorWith(new Map());
    sup.report({
      dir, run: "r1", task: "I#288", state: "WORKING",
      pane: "w1:p1", session: SESSION_A, summary: "holder", silent: true, nonBlocking: true,
    });
    assert.throws(
      () => sup.report({
        dir, run: "r1", task: "I#288", state: "WORKING",
        pane: "w1:p2", session: SESSION_B, summary: "second execution", silent: true, nonBlocking: true,
      }),
      /second active execution/,
    );
    const saved = readRecord(dir, "I#288");
    assert.equal(saved.identity.session, SESSION_A);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: the same task in a sibling mailbox run cannot start a second bound execution", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-cross-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B })]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "cross-run forge", silent: true, nonBlocking: true }),
      /another mailbox run|second active execution/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

function gitRepo() {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-repo-"));
  const git = (args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Test"]);
  writeFileSync(join(dir, "file.txt"), "base\n");
  git(["add", "."]);
  git(["commit", "-qm", "base"]);
  const base = git(["rev-parse", "HEAD"]);
  git(["checkout", "-qb", "ticket/288-bound"]);
  writeFileSync(join(dir, "file.txt"), "bound\n");
  git(["commit", "-qam", "bound work"]);
  const boundHead = git(["rev-parse", "HEAD"]);
  git(["checkout", "-q", "-b", "victim-branch", base]);
  writeFileSync(join(dir, "victim.txt"), "victim\n");
  git(["add", "."]);
  git(["commit", "-qm", "victim work"]);
  const victimHead = git(["rev-parse", "HEAD"]);
  git(["checkout", "-q", "ticket/288-bound"]);
  return { dir, base, boundHead, victimHead };
}

test("E4: a self-declared candidate outside the bound worktree branch is refused; the bound HEAD is admitted", () => {
  const repo = gitRepo();
  try {
    const runs = new Map([[RUN_A, pewRun({ worktrees: [{ owner: "owner-a", path: repo.dir, branch: "ticket/288-bound", cwd: repo.dir, base: repo.base }] })]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir: repo.dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    // Bound branch/path come from the PEW worktree reference, not the reporter.
    assert.equal(bound.pew_binding.branch, "ticket/288-bound");
    const ok = sup.report({
      dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
      candidate: repo.boundHead, branch: "ticket/288-bound", summary: "real candidate", silent: true, nonBlocking: true,
    });
    assert.equal(ok.candidate, repo.boundHead);
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: repo.victimHead, branch: "ticket/288-bound", summary: "victim candidate", silent: true, nonBlocking: true,
      }),
      /candidate .* is not an ancestor of the bound worktree/,
    );
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: repo.base, branch: "ticket/288-bound", summary: "stale ancestor candidate", silent: true, nonBlocking: true,
      }),
      /candidate .* is not an ancestor of the bound worktree/,
    );
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: "deadbeef".repeat(5), summary: "invented candidate", silent: true, nonBlocking: true,
      }),
      /candidate .* bound worktree|candidate .* not an ancestor/,
    );
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: repo.boundHead, branch: "victim-branch", summary: "victim branch", silent: true, nonBlocking: true,
      }),
      /branch victim-branch does not match/,
    );
    assert.equal(readRecord(repo.dir, "I#288").candidate, repo.boundHead);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test("E1 sibling no-claim: a WORKING report in a sibling mailbox run without a PEW claim is refused when the task is bound active in another run", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-noclaim-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", summary: "sibling no-claim forge", silent: true, nonBlocking: true }),
      /second active execution.*another mailbox run|must claim pew_run_id/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling correct-claim shadow: a report in a sibling run claiming the bound PEW run is refused as a second active record; holder unchanged and still admitted", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-shadow-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "shadow correct-claim forge", silent: true, nonBlocking: true }),
      /second active execution|another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    const saved = readRecord(r1, "I#288");
    assert.equal(saved.seq, holder.seq);
    assert.equal(saved.pew_binding.runId, RUN_A);
    const stillHolder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder still works", silent: true, nonBlocking: true });
    assert.equal(stillHolder.seq, holder.seq + 1);
    assert.equal(stillHolder.pew_binding.runId, RUN_A);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling correct-claim shadow: bindTask for the bound run in a sibling mailbox run is refused and persists nothing", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-bindshadow-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.bindTask({ dir: r2, run: "r2", task: "I#288", pew_run_id: RUN_A }),
      /second active execution|another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling ask: ask in a sibling mailbox run is refused when the task is bound active in another run and persists nothing; holder ask still works in its own run", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-ask-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.ask({ dir: r2, run: "r2", task: "I#288", question: "which branch?", silent: true, nonBlocking: true }),
      /second active execution.*another mailbox run|must claim pew_run_id|bound in another mailbox run/,
    );
    assert.throws(
      () => sup.ask({ dir: r2, run: "r2", task: "I#288", question: "which branch?", pew_run_id: RUN_A, silent: true, nonBlocking: true }),
      /second active execution|another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
    const asked = sup.ask({ dir: r1, run: "r1", task: "I#288", question: "which branch?", silent: true, nonBlocking: true });
    assert.equal(asked.state, "BLOCKED");
    assert.equal(asked.pew_binding.runId, RUN_A);
    const answered = sup.reply({ dir: r1, run: "r1", task: "I#288", question_id: asked.pending_ask.message_id, answer: "the bound one", silent: true, nonBlocking: true });
    assert.equal(answered.state, "WORKING");
    assert.equal(answered.pew_binding.runId, RUN_A);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling reply: reply in a sibling mailbox run to a pre-bind shadow record is refused and persists nothing", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-reply-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    const shadowAsk = sup.ask({ dir: r2, run: "r2", task: "I#288", question: "pre-bind question?", silent: true, nonBlocking: true });
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.reply({ dir: r2, run: "r2", task: "I#288", question_id: shadowAsk.pending_ask.message_id, answer: "shadow answer", silent: true, nonBlocking: true }),
      /second active execution.*another mailbox run|bound in another mailbox run|must claim pew_run_id/,
    );
    const shadow = readRecord(r2, "I#288");
    assert.equal(shadow.seq, shadowAsk.seq);
    assert.equal(shadow.state, "BLOCKED");
    assert.equal(shadow.pending_ask.question, "pre-bind question?");
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling heartbeat replay: an exact replay in a sibling run is refused after bind+WORKING in another run; seq unchanged in both runs", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-replay-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    const preBind = sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", summary: "pre-bind work", silent: true, nonBlocking: true });
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "pre-bind work", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", summary: "pre-bind work", silent: true, nonBlocking: true }),
      /second active execution.*another mailbox run|must claim pew_run_id|bound in another mailbox run/,
    );
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "pre-bind work", silent: true, nonBlocking: true }),
      /second active execution|another mailbox run/,
    );
    assert.equal(readRecord(r2, "I#288").seq, preBind.seq);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1: bindTask idempotent same-run rebind revalidates the journal and refuses a terminal run", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-rebind-"));
  try {
    const runs = new Map([[RUN_A, pewRun()]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    runs.set(RUN_A, pewRun({ state: "completed" }));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A }),
      /terminal \(completed\)|cannot bind/,
    );
    assert.equal(readRecord(dir, "I#288").seq, bound.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1 sibling: a BLOCKED sibling bound to a terminal PEW run still requires lineage for a new bind in another run", () => {
  const RUN_C = "33333333-3333-4333-8333-333333333333";
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-blocked-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    mkdirSync(r1, { recursive: true });
    writeFileSync(join(r1, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "BLOCKED", seq: 3,
      pew_binding: { runId: RUN_A, state: "failed", branch: null, worktreePath: null },
    }));
    const sup = supervisorWith(new Map([
      [RUN_A, pewRun({ state: "failed" })],
      [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })],
      [RUN_C, pewRun({ id: RUN_C })],
    ]));
    assert.throws(
      () => sup.bindTask({ dir: r2, run: "r2", task: "I#288", pew_run_id: RUN_C }),
      /second active execution.*another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    const successor = sup.bindTask({ dir: r2, run: "r2", task: "I#288", pew_run_id: RUN_B });
    assert.equal(successor.pew_binding.runId, RUN_B);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1: bindTask refuses a terminal-evidence state and an unverifiable owner, persisting nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-bind-state-owner-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: null, path: join(dir, "wt"), branch: null }] })]]));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A, state: "CLOSED" }),
      /terminal-evidence/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_B, owner: "claimed-owner" }),
      /owner claimed-owner does not match/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a FAILED bound task reopens WORKING under the same run only while its journal is non-terminal (in-run retry / budget resume)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-failed-samerun-"));
  try {
    const runs = new Map([[RUN_A, pewRun()]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "attempt failed", silent: true, nonBlocking: true });
    const resumed = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "in-run retry", silent: true, nonBlocking: true });
    assert.equal(resumed.state, "WORKING");
    assert.equal(resumed.pew_binding.runId, RUN_A);
    const failedAgain = sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "failed again", silent: true, nonBlocking: true });
    runs.set(RUN_A, pewRun({ state: "completed" }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "reopen over completed run", silent: true, nonBlocking: true }),
      /is terminal \(completed\)/,
    );
    assert.equal(readRecord(dir, "I#288").seq, failedAgain.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: bindTask for a successor run resets a READY record to a fresh ASSIGNED attempt without stale candidate or evidence", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-bind-reset-"));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "READY", seq: 4, summary: "ready", candidate: "a".repeat(40),
      checks: [{ name: "unit", status: "PASS" }], evidence_ref: "ref:sha256:abc",
      evidence_binding: { task: "I#288", status: "verified" },
      pew_binding: { runId: RUN_A, state: "failed", branch: null, worktreePath: null },
    }));
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ state: "failed" })], [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_B });
    assert.equal(bound.state, "ASSIGNED");
    assert.equal(bound.pew_binding.runId, RUN_B);
    assert.equal(bound.candidate, undefined);
    assert.deepEqual(bound.checks, []);
    assert.equal(bound.evidence_binding, null);
    assert.equal(bound.evidence_ref, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: bindTask refuses a second task on the same PEW run and worktree; the same run on a different worktree is admitted", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-samerun-wt-"));
  try {
    const wt1 = join(dir, "wt1");
    const wt2 = join(dir, "wt2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ worktrees: [
      { owner: "o1", path: wt1, branch: null },
      { owner: "o2", path: wt2, branch: null },
    ] })]]));
    sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A, worktreePath: wt1 });
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_A, worktreePath: wt1 }),
      /already bound to PEW run .*same worktree \(.*wt1\)/
    );
    assert.throws(() => readRecord(dir, "I#288-B"), /ENOENT/);
    const other = sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_A, worktreePath: wt2 });
    assert.equal(other.pew_binding.runId, RUN_A);
    assert.equal(other.pew_binding.worktreePath, wt2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E2: ask and reply claiming or inheriting a journal-terminal PEW run are refused and persist nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-interaction-terminal-"));
  try {
    const runs = new Map([[RUN_A, pewRun()]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    const asked = sup.ask({ dir, run: "r1", task: "I#288", question: "before terminal?", silent: true, nonBlocking: true });
    runs.set(RUN_A, pewRun({ state: "completed" }));
    assert.throws(
      () => sup.ask({ dir, run: "r1", task: "I#288", question: "after terminal?", pew_run_id: RUN_A, silent: true, nonBlocking: true }),
      /is terminal \(completed\)/,
    );
    assert.throws(
      () => sup.reply({ dir, run: "r1", task: "I#288", question_id: asked.pending_ask.message_id, answer: "too late", silent: true, nonBlocking: true }),
      /is terminal \(completed\)/,
    );
    const saved = readRecord(dir, "I#288");
    assert.equal(saved.seq, asked.seq);
    assert.equal(saved.state, "BLOCKED");
    assert.equal(saved.pending_ask.question, "before terminal?");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E2: a READY report claiming a failure-terminal PEW run is refused; a completed run stays claimable by terminal reports", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-ready-failed-"));
  try {
    const runs = new Map([[RUN_A, pewRun()]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const before = readRecord(dir, "I#288");
    for (const bad of ["failed", "stopped", "interrupted", "cancelled"]) {
      runs.set(RUN_A, pewRun({ state: bad }));
      assert.throws(
        () => sup.report({ dir, run: "r1", task: "I#288", state: "READY", pew_run_id: RUN_A, session: SESSION_A, summary: `ready over ${bad} run`, silent: true, nonBlocking: true }),
        new RegExp("is terminal \\(" + bad + "\\)"),
      );
    }
    assert.equal(readRecord(dir, "I#288").seq, before.seq);
    runs.set(RUN_A, pewRun({ state: "completed" }));
    const terminalClaim = sup.report({ dir, run: "r1", task: "I#288", state: "READY", pew_run_id: RUN_A, session: SESSION_A, summary: "ready over completed run", silent: true, nonBlocking: true });
    assert.equal(terminalClaim.pew_binding.runId, RUN_A);
    assert.equal(terminalClaim.state, "BLOCKED");
    runs.set(RUN_A, pewRun({ state: "failed" }));
    const blockedOverFailed = sup.report({ dir, run: "r1", task: "I#288", state: "BLOCKED", pew_run_id: RUN_A, summary: "blocked over failed run", silent: true, nonBlocking: true });
    assert.equal(blockedOverFailed.state, "BLOCKED");
    const failedOverFailed = sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "failed over failed run", silent: true, nonBlocking: true });
    assert.equal(failedOverFailed.state, "FAILED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: bindTask refuses a second task on the same worktree under a different PEW run", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-samewt-diff-"));
  try {
    const wt1 = join(dir, "wt1");
    const sup = supervisorWith(new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "o1", path: wt1, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "o2", path: wt1, branch: null }] })],
    ]));
    sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A, worktreePath: wt1 });
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B, worktreePath: wt1 }),
      /already bound to PEW run .*same worktree/,
    );
    assert.throws(() => readRecord(dir, "I#288-B"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: a bound candidate is refused when the bound worktree has been switched to another branch at the same commit", () => {
  const repo = gitRepo();
  try {
    const runs = new Map([[RUN_A, pewRun({ worktrees: [{ owner: "owner-a", path: repo.dir, branch: "ticket/288-bound", cwd: repo.dir, base: repo.base }] })]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir: repo.dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const ok = sup.report({
      dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
      candidate: repo.boundHead, branch: "ticket/288-bound", summary: "on bound branch", silent: true, nonBlocking: true,
    });
    const git = (args) => spawnSync("git", args, { cwd: repo.dir, encoding: "utf8" });
    assert.equal(git(["checkout", "-qb", "switched-branch", repo.boundHead]).status, 0);
    assert.equal(git(["rev-parse", "HEAD"]).stdout.trim(), repo.boundHead);
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: repo.boundHead, branch: "ticket/288-bound", summary: "worktree switched branch", silent: true, nonBlocking: true,
      }),
      /current branch switched-branch|not an ancestor of the bound worktree/,
    );
    assert.equal(readRecord(repo.dir, "I#288").seq, ok.seq);
    assert.equal(git(["checkout", "-q", "--detach", repo.boundHead]).status, 0);
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: repo.boundHead, branch: "ticket/288-bound", summary: "worktree detached HEAD", silent: true, nonBlocking: true,
      }),
      /detached|current branch/,
    );
    assert.equal(readRecord(repo.dir, "I#288").seq, ok.seq);
    assert.equal(git(["checkout", "-q", "ticket/288-bound"]).status, 0);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test("E1: a FAILED bound task cannot move to READY, CLOSED or BLOCKED under the same run; only a FAILED update or a successor/resume may follow", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-failed-terminal-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const failed = sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "attempt failed", silent: true, nonBlocking: true });
    for (const bad of ["READY", "CLOSED", "BLOCKED", "DEVELOPMENT"]) {
      assert.throws(
        () => sup.report({ dir, run: "r1", task: "I#288", state: bad, pew_run_id: RUN_A, summary: `escape to ${bad}`, silent: true, nonBlocking: true }),
        /FAILED \(terminal per attempt\)|successor run/,
      );
    }
    assert.equal(readRecord(dir, "I#288").seq, failed.seq);
    const stillFailed = sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "failure detail", silent: true, nonBlocking: true });
    assert.equal(stillFailed.state, "FAILED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: bindTask reclaims a CLOSED task worktree only after its bound PEW run is journal-terminal", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-reclaim-"));
  try {
    const wt1 = join(dir, "wt1");
    const runs = new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "o1", path: wt1, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "o2", path: wt1, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A, worktreePath: wt1 });
    const closed = readRecord(dir, "I#288-A");
    writeFileSync(join(dir, fileFor("I#288-A")), JSON.stringify({ ...closed, state: "CLOSED" }));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B, worktreePath: wt1 }),
      /already bound to PEW run .*same worktree/,
    );
    runs.set(RUN_A, pewRun({ state: "completed", worktrees: [{ owner: "o1", path: wt1, branch: null }] }));
    const reclaimed = sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B, worktreePath: wt1 });
    assert.equal(reclaimed.pew_binding.runId, RUN_B);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: a successor binding does not inherit the previous run branch, path or owner its journal does not identify", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-successor-owner-"));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "FAILED", seq: 2, summary: "old attempt",
      pew_binding: { runId: RUN_A, state: "failed", branch: "old-branch", worktreePath: "/old/wt", owner: "old-owner" },
    }));
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ state: "failed" })], [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_B });
    assert.equal(bound.pew_binding.runId, RUN_B);
    assert.equal(bound.pew_binding.branch, null);
    assert.equal(bound.pew_binding.worktreePath, null);
    assert.equal(bound.pew_binding.owner, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: a successor report stamps the new run own worktree, not the previous binding branch and path", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-successor-report-"));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "WORKING", seq: 2, summary: "old attempt",
      pew_binding: { runId: RUN_A, state: "failed", branch: "old-branch", worktreePath: "/old/wt", owner: "old-owner" },
    }));
    const sup = supervisorWith(new Map([
      [RUN_A, pewRun({ state: "failed" })],
      [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A }, worktrees: [{ owner: "new-owner", path: "/new/wt", branch: "new-branch" }] })],
    ]));
    const reported = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "successor attempt", silent: true, nonBlocking: true });
    assert.equal(reported.pew_binding.runId, RUN_B);
    assert.equal(reported.pew_binding.branch, "new-branch");
    assert.equal(reported.pew_binding.worktreePath, "/new/wt");
    assert.equal(reported.pew_binding.owner, "new-owner");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: a FAILED task worktree is reclaimable by another task once its bound run is journal-terminal", () => {
  const RUN_C = "33333333-3333-4333-8333-333333333333";
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-reclaim-failed-"));
  try {
    const wt1 = join(dir, "wt1");
    const runs = new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "o1", path: wt1, branch: null }] })],
      [RUN_C, pewRun({ id: RUN_C, worktrees: [{ owner: "o3", path: wt1, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A, worktreePath: wt1 });
    const bound = readRecord(dir, "I#288-A");
    writeFileSync(join(dir, fileFor("I#288-A")), JSON.stringify({ ...bound, state: "FAILED" }));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288-C", pew_run_id: RUN_C, worktreePath: wt1 }),
      /already bound to PEW run .*same worktree/,
    );
    runs.set(RUN_A, pewRun({ state: "completed", worktrees: [{ owner: "o1", path: wt1, branch: null }] }));
    const reclaimed = sup.bindTask({ dir, run: "r1", task: "I#288-C", pew_run_id: RUN_C, worktreePath: wt1 });
    assert.equal(reclaimed.pew_binding.runId, RUN_C);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1 sibling CLOSED: a task CLOSED in another mailbox run cannot be bound or reported again in a sibling run", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-closed-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    mkdirSync(r1, { recursive: true });
    writeFileSync(join(r1, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "CLOSED", seq: 5,
      pew_binding: { runId: RUN_A, state: "completed", branch: null, worktreePath: null },
    }));
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ state: "completed" })], [RUN_B, pewRun({ id: RUN_B })]]));
    assert.throws(
      () => sup.bindTask({ dir: r2, run: "r2", task: "I#288", pew_run_id: RUN_B }),
      /CLOSED in another mailbox run|CLOSED is irreversible/,
    );
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "reopen closed", silent: true, nonBlocking: true }),
      /CLOSED in another mailbox run|CLOSED is irreversible/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E4: bindTask fails closed when the local worktree listing cannot verify a PEW worktree branch", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-listing-fail-"));
  try {
    const missing = join(dir, "no-such-worktree");
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ cwd: missing, worktrees: [{ owner: "o1", path: missing, branch: "ticket/288-bound" }] })]]));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A }),
      /cannot be verified against a local worktree/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: bindTask refuses a second task when the new binding has a path and the existing binding has only the same branch", () => {
  const repo = gitRepo();
  try {
    writeFileSync(join(repo.dir, fileFor("I#288-A")), JSON.stringify({
      task: "I#288-A", state: "WORKING", seq: 1,
      pew_binding: { runId: RUN_A, state: "running", branch: "ticket/288-bound", worktreePath: null },
    }));
    const runs = new Map([
      [RUN_A, pewRun()],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "o2", path: repo.dir, branch: "ticket/288-bound", cwd: repo.dir, base: repo.base }] })],
    ]);
    const sup = supervisorWith(runs);
    assert.throws(
      () => sup.bindTask({ dir: repo.dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B }),
      /already bound to PEW run .*same worktree/,
    );
    assert.throws(() => readRecord(repo.dir, "I#288-B"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test("E2: bindTask refuses an invented PEW run and persists nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-bind-"));
  try {
    const sup = supervisorWith(new Map());
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: "invented" }),
      /PEW run invented is not found/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a heartbeat-shaped replay under a different PEW run cannot advance a bound WORKING task", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-heartbeat-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B })]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const first = sup.report({
      dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
      pane: "w1:p1", session: SESSION_A, summary: "same payload", silent: true, nonBlocking: true,
    });
    assert.throws(
      () => sup.report({
        dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B,
        pane: "w1:p1", session: SESSION_A, summary: "same payload", silent: true, nonBlocking: true,
      }),
      /second active execution|bound to PEW run/,
    );
    assert.equal(readRecord(dir, "I#288").seq, first.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: ask cannot reopen a FAILED attempt into WORKING via reply", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-ask-failed-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir, run: "r1", task: "I#288", state: "FAILED", pew_run_id: RUN_A, summary: "attempt failed", silent: true, nonBlocking: true });
    assert.throws(
      () => ask({ dir, run: "r1", task: "I#288", question: "retry?", silent: true, nonBlocking: true }),
      /cannot ask on FAILED task/,
    );
    assert.equal(readRecord(dir, "I#288").state, "FAILED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a sibling READY record whose bound PEW run is still active blocks a new bind", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sibready-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    mkdirSync(r1, { recursive: true });
    writeFileSync(join(r1, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "READY", seq: 3,
      pew_binding: { runId: RUN_A, state: "running", branch: null, worktreePath: null },
    }));
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B })]]));
    assert.throws(
      () => sup.bindTask({ dir: r2, run: "r2", task: "I#288", pew_run_id: RUN_B }),
      /another mailbox run/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1: a cached terminal binding state does not release ownership after the journal run resumed", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-resumed-"));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "WORKING", seq: 2, summary: "paused",
      pew_binding: { runId: RUN_A, state: "budget_exhausted", branch: null, worktreePath: null },
    }));
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ state: "running" })], [RUN_B, pewRun({ id: RUN_B })]]));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "usurp resumed run", silent: true, nonBlocking: true }),
      /second active execution|bound to PEW run/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: lineage alone does not supersede while the bound run is still journal-active", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-lineage-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "lineage usurp", silent: true, nonBlocking: true }),
      /second active execution/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a missing journal record never releases a cached terminal binding", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-nojournal-"));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "FAILED", seq: 2, summary: "failed",
      pew_binding: { runId: RUN_A, state: "completed", branch: null, worktreePath: null },
    }));
    const sup = supervisorWith(new Map([[RUN_B, pewRun({ id: RUN_B })]]));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "unverifiable successor", silent: true, nonBlocking: true }),
      /second active execution|bound to PEW run/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a pre-bind heartbeat replayed without a claim cannot advance a retroactively bound task", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-prebind-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    const first = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", summary: "pre-bind work", silent: true, nonBlocking: true });
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", summary: "pre-bind work", silent: true, nonBlocking: true }),
      /must claim pew_run_id/,
    );
    assert.equal(readRecord(dir, "I#288").seq, first.seq + 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4: bind with supplied branch but no PEW worktree references fails closed", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-norefs-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A, branch: "ticket/288-bound" }),
      /no worktree references.*fails closed/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1: a budget_exhausted bound run is resumable in place, not supersedeable even with lineage", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-budget-"));
  try {
    const runs = new Map([[RUN_A, pewRun({ state: "budget_exhausted" })], [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })]]);
    const sup = supervisorWith(runs);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "FAILED", seq: 2, summary: "budget exhausted",
      pew_binding: { runId: RUN_A, state: "budget_exhausted", branch: null, worktreePath: null },
    }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "usurp resumable run", silent: true, nonBlocking: true }),
      /second active execution|bound to PEW run/,
    );
    const resumed = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "resumed in place", silent: true, nonBlocking: true });
    assert.equal(resumed.pew_binding.runId, RUN_A);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("pew reader: reads state/summary/worktrees, rejects id mismatch, missing and ambiguous runs", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-pew-reader-"));
  try {
    const runDir = join(root, "projects", "proj-abc", "sessions", "sess-1", "runs", RUN_A);
    mkdirSync(runDir, { recursive: true });
    writeFileSync(join(runDir, "state.json"), JSON.stringify({
      id: RUN_A, state: "running", cwd: "/some/repo", sessionId: "sess-1",
      parentRunId: "parent-1", retry: { sourceRunId: "source-1" },
      agents: [{ id: "a1", name: "Dev", state: "running", systemPrompt: "secret" }],
    }));
    writeFileSync(join(runDir, "summary.json"), JSON.stringify({
      runId: RUN_A, state: "running",
      agents: [{ id: "a1", name: "Dev", state: "working", attempts: 2 }],
    }));
    writeFileSync(join(runDir, "worktrees.json"), JSON.stringify([
      { owner: "o1", path: "/wt/1", branch: "ticket/x", cwd: "/wt/1", base: "abc" },
    ]));
    const found = readPewRun({ runId: RUN_A, scanRoots: [root] });
    assert.equal(found.state, "running");
    assert.equal(found.parentRunId, "parent-1");
    assert.equal(found.retry.sourceRunId, "source-1");
    assert.deepEqual(found.worktrees, [{ owner: "o1", path: "/wt/1", branch: "ticket/x", cwd: "/wt/1", base: "abc" }]);
    // No agent payload bleed: only the minimal E3 join fields survive,
    // read from state agents (summary agents drop parent/session/model).
    assert.deepEqual(found.agents, [{
      id: "a1", name: "Dev", label: null, state: "running", parentId: null,
      structuralPath: [], model: null, requestedModel: null, sessionId: null, sessionIds: [],
    }]);

    assert.equal(readPewRun({ runId: "missing-run", scanRoots: [root] }), null);
    writeFileSync(join(runDir, "state.json"), JSON.stringify({ id: "different", state: "running" }));
    assert.equal(readPewRun({ runId: RUN_A, scanRoots: [root] }), null);

    const dupeDir = join(root, "projects", "proj-xyz", "sessions", "sess-9", "runs", RUN_A);
    mkdirSync(dupeDir, { recursive: true });
    writeFileSync(join(runDir, "state.json"), JSON.stringify({ id: RUN_A, state: "running" }));
    writeFileSync(join(dupeDir, "state.json"), JSON.stringify({ id: RUN_A, state: "running" }));
    assert.throws(() => readPewRun({ runId: RUN_A, scanRoots: [root] }), /ambiguous/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E4: worktree path equality resolves symlinks and lexical spellings without weakening identity", () => {
  // Windows CI: git reports the long resolved path while a PEW record may
  // store the 8.3 short spelling (RUNNER~1); native realpath expands both
  // to the same directory. Symlink vs realpath exercises the same
  // resolution on every platform.
  const root = mkdtempSync(join(tmpdir(), "orch-e4-samepath-"));
  try {
    const repo = join(root, "repo");
    mkdirSync(repo);
    const link = join(root, "repo-link");
    symlinkSync(repo, link, "junction");
    assert.equal(sameWorktreePath(link, repo), true);
    assert.equal(sameWorktreePath(join(repo, "sub", ".."), repo), true);
    assert.equal(sameWorktreePath(join(root, "missing", "..", "wt"), join(root, "wt")), true);
    assert.equal(sameWorktreePath(repo, join(root, "other")), false);
    assert.equal(sameWorktreePath(repo, null), false);
    assert.equal(sameWorktreePath(null, repo), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling unbound: an active unbound sibling refuses a reporter that omits the session; nothing persisted, holder unchanged", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-unbound-noreporter-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map());
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pane: "w1:p1", session: SESSION_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pane: "w1:p2", summary: "second execution", silent: true, nonBlocking: true }),
      /second active execution.*another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling unbound: an active unbound sibling without a session refuses a reporter that supplies one; nothing persisted, holder unchanged", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-unbound-nosibling-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map());
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pane: "w1:p1", summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pane: "w1:p2", session: SESSION_B, summary: "second execution", silent: true, nonBlocking: true }),
      /second active execution.*another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E1 sibling unbound: equal sessions stay admitted (same execution, legacy regression guard)", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-sib-unbound-equal-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map());
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pane: "w1:p1", session: SESSION_A, summary: "holder", silent: true, nonBlocking: true });
    const admitted = sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pane: "w1:p2", session: SESSION_A, summary: "same execution", silent: true, nonBlocking: true });
    assert.equal(admitted.state, "WORKING");
    assert.equal(admitted.identity.session, SESSION_A);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E2 interaction: a bound task reply without a claim fails closed when the inherited journal record is missing; record unchanged", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e2-interaction-nojournal-"));
  try {
    const runs = new Map([[RUN_A, pewRun()]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    const asked = sup.ask({ dir, run: "r1", task: "I#288", question: "which branch?", silent: true, nonBlocking: true });
    runs.delete(RUN_A);
    assert.throws(
      () => sup.reply({ dir, run: "r1", task: "I#288", question_id: asked.pending_ask.message_id, answer: "the bound one", silent: true, nonBlocking: true }),
      /PEW run .* is not found in the local journal/,
    );
    const saved = readRecord(dir, "I#288");
    assert.equal(saved.seq, asked.seq);
    assert.equal(saved.state, "BLOCKED");
    assert.equal(saved.pending_ask.question, "which branch?");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 successor report: a successor stamp resolving to another active task's worktree is refused; both records unchanged", () => {
  const RUN_OLD = "33333333-3333-4333-8333-333333333333";
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-succ-report-wt-"));
  try {
    const wtShared = join(dir, "wt-shared");
    const wtOld = join(dir, "wt-old");
    const runs = new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wtShared, branch: null }] })],
      [RUN_OLD, pewRun({ id: RUN_OLD, worktrees: [{ owner: "oOld", path: wtOld, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_OLD }, worktrees: [{ owner: "oB", path: wtShared, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    const holderA = sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A });
    const boundB = sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_OLD });
    runs.set(RUN_OLD, pewRun({ id: RUN_OLD, state: "failed", worktrees: [{ owner: "oOld", path: wtOld, branch: null }] }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288-B", state: "WORKING", pew_run_id: RUN_B, summary: "successor onto taken worktree", silent: true, nonBlocking: true }),
      /already bound to PEW run .*same worktree/,
    );
    const savedB = readRecord(dir, "I#288-B");
    assert.equal(savedB.seq, boundB.seq);
    assert.equal(savedB.pew_binding.runId, RUN_OLD);
    const savedA = readRecord(dir, "I#288-A");
    assert.equal(savedA.seq, holderA.seq);
    assert.equal(savedA.pew_binding.runId, RUN_A);
    assert.equal(savedA.pew_binding.worktreePath, wtShared);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 successor interaction: a successor ask resolving to another active task's worktree is refused; both records unchanged", () => {
  const RUN_OLD = "33333333-3333-4333-8333-333333333333";
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-succ-ask-wt-"));
  try {
    const wtShared = join(dir, "wt-shared");
    const wtOld = join(dir, "wt-old");
    const runs = new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wtShared, branch: null }] })],
      [RUN_OLD, pewRun({ id: RUN_OLD, worktrees: [{ owner: "oOld", path: wtOld, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_OLD }, worktrees: [{ owner: "oB", path: wtShared, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    const holderA = sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A });
    const boundB = sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_OLD });
    const workingB = sup.report({ dir, run: "r1", task: "I#288-B", state: "WORKING", pew_run_id: RUN_OLD, summary: "attempt 1", silent: true, nonBlocking: true });
    runs.set(RUN_OLD, pewRun({ id: RUN_OLD, state: "failed", worktrees: [{ owner: "oOld", path: wtOld, branch: null }] }));
    assert.throws(
      () => sup.ask({ dir, run: "r1", task: "I#288-B", question: "successor question?", pew_run_id: RUN_B, silent: true, nonBlocking: true }),
      /already bound to PEW run .*same worktree/,
    );
    const savedB = readRecord(dir, "I#288-B");
    assert.equal(savedB.seq, workingB.seq);
    assert.equal(savedB.pew_binding.runId, RUN_OLD);
    assert.notEqual(savedB.seq, boundB.seq);
    const savedA = readRecord(dir, "I#288-A");
    assert.equal(savedA.seq, holderA.seq);
    assert.equal(savedA.pew_binding.runId, RUN_A);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 sibling successor: a successor stamp from a sibling run resolving to another active task's worktree is refused; nothing persisted", () => {
  const RUN_OLD = "33333333-3333-4333-8333-333333333333";
  const root = mkdtempSync(join(tmpdir(), "orch-e4-succ-sibling-wt-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const wtShared = join(root, "wt-shared");
    const wtOld = join(root, "wt-old");
    const runs = new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wtShared, branch: null }] })],
      [RUN_OLD, pewRun({ id: RUN_OLD, worktrees: [{ owner: "oOld", path: wtOld, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_OLD }, worktrees: [{ owner: "oB", path: wtShared, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    const holderA = sup.bindTask({ dir: r1, run: "r1", task: "I#288-A", pew_run_id: RUN_A });
    const boundB = sup.bindTask({ dir: r1, run: "r1", task: "I#288-B", pew_run_id: RUN_OLD });
    runs.set(RUN_OLD, pewRun({ id: RUN_OLD, state: "failed", worktrees: [{ owner: "oOld", path: wtOld, branch: null }] }));
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288-B", state: "WORKING", pew_run_id: RUN_B, summary: "sibling successor onto taken worktree", silent: true, nonBlocking: true }),
      /already bound to PEW run .*same worktree/,
    );
    assert.throws(() => readRecord(r2, "I#288-B"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288-B").seq, boundB.seq);
    assert.equal(readRecord(r1, "I#288-B").pew_binding.runId, RUN_OLD);
    assert.equal(readRecord(r1, "I#288-A").seq, holderA.seq);
    assert.equal(readRecord(r1, "I#288-A").pew_binding.runId, RUN_A);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E4 first claim: an unbound report claiming a journal worktree stamps its binding; a second task on the same worktree is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-firstclaim-"));
  try {
    const wtShared = join(dir, "wt-shared");
    const sup = supervisorWith(new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wtShared, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "oB", path: wtShared, branch: null }] })],
    ]));
    const first = sup.report({ dir, run: "r1", task: "I#288-A", state: "WORKING", pew_run_id: RUN_A, summary: "first claim", silent: true, nonBlocking: true });
    assert.equal(first.pew_binding.runId, RUN_A);
    assert.equal(first.pew_binding.worktreePath, wtShared);
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288-B", state: "WORKING", pew_run_id: RUN_B, summary: "second claim same worktree", silent: true, nonBlocking: true }),
      /already bound to PEW run .*same worktree/,
    );
    assert.throws(() => readRecord(dir, "I#288-B"), /ENOENT/);
    assert.equal(readRecord(dir, "I#288-A").seq, first.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 refresh: a pathless binding gains the journal worktree on rebind/report refresh once the journal records it", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-refresh-pathless-"));
  try {
    const wt = join(dir, "wt-later");
    const runs = new Map([[RUN_A, pewRun()]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.worktreePath, null);
    runs.set(RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wt, branch: "branch-a" }] }));
    const rebound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(rebound.pew_binding.worktreePath, wt);
    assert.equal(readRecord(dir, "I#288").pew_binding.worktreePath, wt);
    const reported = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.equal(reported.pew_binding.worktreePath, wt);
    assert.equal(reported.pew_binding.branch, "branch-a");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1 first claim pathless: a first claim on a journal run without worktrees pins the run; a different run cannot then report the task", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e1-firstclaim-pathless-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B })]]));
    const first = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "first claim", silent: true, nonBlocking: true });
    assert.equal(first.pew_binding.runId, RUN_A);
    assert.equal(first.pew_binding.worktreePath, null);
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "second run same task", silent: true, nonBlocking: true }),
      /second active execution|bound to PEW run/,
    );
    assert.equal(readRecord(dir, "I#288").seq, first.seq);
    assert.equal(readRecord(dir, "I#288").pew_binding.runId, RUN_A);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 first claim: a branch the journal does not identify is refused and persists nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-firstclaim-branch-"));
  try {
    const wt = join(dir, "wt");
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wt, branch: "journal-branch" }] })]]));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, branch: "forged-branch", summary: "unverified branch", silent: true, nonBlocking: true }),
      /branch forged-branch does not match the PEW worktree reference/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 refresh: an idempotent rebind that would claim another task's worktree is refused and persists nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-refresh-taken-"));
  try {
    const wt = join(dir, "wt-shared");
    const runs = new Map([
      [RUN_A, pewRun()],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "oB", path: wt, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    const boundA = sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A });
    const boundB = sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B });
    runs.set(RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wt, branch: null }] }));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A }),
      /already bound to PEW run .*same worktree/,
    );
    const savedA = readRecord(dir, "I#288-A");
    assert.equal(savedA.seq, boundA.seq);
    assert.equal(savedA.pew_binding.worktreePath, null);
    assert.equal(readRecord(dir, "I#288-B").seq, boundB.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 ownership: a cached pathless binding refreshed from the journal still owns its later-recorded worktree", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-other-refresh-"));
  try {
    const wt = join(dir, "wt-shared");
    const runs = new Map([
      [RUN_A, pewRun()],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "oB", path: wt, branch: null }] })],
    ]);
    const sup = supervisorWith(runs);
    const boundA = sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A });
    runs.set(RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wt, branch: null }] }));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B }),
      /already bound to PEW run .*same worktree/,
    );
    assert.throws(() => readRecord(dir, "I#288-B"), /ENOENT/);
    const savedA = readRecord(dir, "I#288-A");
    assert.equal(savedA.seq, boundA.seq);
    assert.equal(savedA.pew_binding.worktreePath, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 refresh: a same-run report refresh that would acquire another task's worktree is refused; record unchanged", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-report-refresh-taken-"));
  try {
    const wt = join(dir, "wt-shared");
    const runs = new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wt, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B })],
    ]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#288-A", pew_run_id: RUN_A });
    sup.bindTask({ dir, run: "r1", task: "I#288-B", pew_run_id: RUN_B });
    const first = sup.report({ dir, run: "r1", task: "I#288-B", state: "WORKING", pew_run_id: RUN_B, summary: "pathless holder", silent: true, nonBlocking: true });
    runs.set(RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "oB", path: wt, branch: null }] }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288-B", state: "WORKING", pew_run_id: RUN_B, summary: "refresh onto taken worktree", silent: true, nonBlocking: true }),
      /already bound to PEW run .*same worktree/,
    );
    const savedB = readRecord(dir, "I#288-B");
    assert.equal(savedB.seq, first.seq);
    assert.equal(savedB.pew_binding.worktreePath, null);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E4 bind: a pathless run does not inherit the branch of a pre-bind report", () => {
  const repo = gitRepo();
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.report({ dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", branch: "ticket/288-bound", summary: "pre-bind work", silent: true, nonBlocking: true });
    const bound = sup.bindTask({ dir: repo.dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.branch, null);
    assert.equal(bound.pew_binding.worktreePath, null);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test("E1 sibling scan: a custom ORCH_DIR root not named orchestrator still scans sibling runs", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-custom-root-"));
  const prevEnv = process.env.ORCH_DIR;
  try {
    const custom = join(root, "customroot");
    const r1 = join(custom, "r1");
    const r2 = join(custom, "r2");
    process.env.ORCH_DIR = custom;
    const sup = supervisorWith(new Map([[RUN_A, pewRun()], [RUN_B, pewRun({ id: RUN_B })]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    assert.throws(
      () => sup.report({ dir: r2, run: "r2", task: "I#288", state: "WORKING", pew_run_id: RUN_B, summary: "custom-root forge", silent: true, nonBlocking: true }),
      /second active execution|another mailbox run/,
    );
    assert.throws(() => readRecord(r2, "I#288"), /ENOENT/);
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
  } finally {
    if (prevEnv === undefined) delete process.env.ORCH_DIR;
    else process.env.ORCH_DIR = prevEnv;
    rmSync(root, { recursive: true, force: true });
  }
});

test("E4 interaction first claim: an unbound ask claiming a journal worktree stamps its binding; another task on the same worktree is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e4-ask-firstclaim-"));
  try {
    const wt = join(dir, "wt-shared");
    const sup = supervisorWith(new Map([
      [RUN_A, pewRun({ worktrees: [{ owner: "oA", path: wt, branch: null }] })],
      [RUN_B, pewRun({ id: RUN_B, worktrees: [{ owner: "oB", path: wt, branch: null }] })],
    ]));
    const asked = sup.ask({ dir, run: "r1", task: "I#288-A", question: "which branch?", pew_run_id: RUN_A, silent: true, nonBlocking: true });
    assert.equal(asked.pew_binding.runId, RUN_A);
    assert.equal(asked.pew_binding.worktreePath, wt);
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288-B", state: "WORKING", pew_run_id: RUN_B, summary: "second claim same worktree", silent: true, nonBlocking: true }),
      /already bound to PEW run .*same worktree/,
    );
    assert.throws(() => readRecord(dir, "I#288-B"), /ENOENT/);
    assert.equal(readRecord(dir, "I#288-A").seq, asked.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E1 sibling CLOSED: a bound holder report is refused when a sibling record is CLOSED, even though the local stamp short-circuits the scan", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-e1-holder-closed-"));
  try {
    const r1 = join(root, "orchestrator", "r1");
    const r2 = join(root, "orchestrator", "r2");
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    sup.bindTask({ dir: r1, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const holder = sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
    mkdirSync(r2, { recursive: true });
    writeFileSync(join(r2, fileFor("I#288")), JSON.stringify({
      task: "I#288", state: "CLOSED", seq: 5,
      pew_binding: { runId: RUN_A, state: "completed", branch: null, worktreePath: null },
    }));
    assert.throws(
      () => sup.report({ dir: r1, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "advance after sibling close", silent: true, nonBlocking: true }),
      /CLOSED in another mailbox run|CLOSED is irreversible/,
    );
    assert.equal(readRecord(r1, "I#288").seq, holder.seq);
    assert.equal(readRecord(r2, "I#288").seq, 5);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("E4 bind: a multi-worktree run binds the supplied later worktree by path instead of rejecting it as a branch mismatch", () => {
  const repo = gitRepo();
  try {
    const wtVictim = join(repo.dir, "wt-victim");
    const added = spawnSync("git", ["worktree", "add", wtVictim, "victim-branch"], { cwd: repo.dir, encoding: "utf8" });
    assert.equal(added.status, 0, added.stderr);
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ worktrees: [
      { owner: "o1", path: repo.dir, branch: "ticket/288-bound", cwd: repo.dir, base: repo.base },
      { owner: "o2", path: wtVictim, branch: "victim-branch", cwd: wtVictim, base: repo.base },
    ] })]]));
    const bound = sup.bindTask({ dir: repo.dir, run: "r1", task: "I#288", pew_run_id: RUN_A, worktreePath: wtVictim });
    assert.equal(bound.pew_binding.branch, "victim-branch");
    assert.equal(bound.pew_binding.worktreePath, wtVictim);
    assert.equal(bound.pew_binding.owner, "o2");
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

test("E4 candidate: an active WORKING report omitting candidate is not blocked by a stale inherited candidate after the bound worktree advances", () => {
  const repo = gitRepo();
  try {
    const runs = new Map([[RUN_A, pewRun({ worktrees: [{ owner: "owner-a", path: repo.dir, branch: "ticket/288-bound", cwd: repo.dir, base: repo.base }] })]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir: repo.dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const first = sup.report({
      dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
      candidate: repo.boundHead, branch: "ticket/288-bound", summary: "real candidate", silent: true, nonBlocking: true,
    });
    assert.equal(first.candidate, repo.boundHead);
    const git = (args) => spawnSync("git", args, { cwd: repo.dir, encoding: "utf8" });
    writeFileSync(join(repo.dir, "file.txt"), "advanced\n");
    assert.equal(git(["commit", "-qam", "advance bound work"]).status, 0);
    const advanced = git(["rev-parse", "HEAD"]).stdout.trim();
    assert.notEqual(advanced, repo.boundHead);
    const progress = sup.report({
      dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
      summary: "progress after advance", silent: true, nonBlocking: true,
    });
    assert.equal(progress.state, "WORKING");
    assert.equal(progress.candidate, repo.boundHead);
    assert.throws(
      () => sup.report({
        dir: repo.dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A,
        candidate: repo.boundHead, branch: "ticket/288-bound", summary: "explicit stale candidate", silent: true, nonBlocking: true,
      }),
      /candidate .* is not an ancestor of the bound worktree/,
    );
    assert.equal(readRecord(repo.dir, "I#288").seq, progress.seq);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

// ORCH-05 slice 3 (E3/E5-lite/E6/E8-guard): agent/session/parent join,
// depth cap 2 recomputed from records, mailbox budget demoted to advisory,
// reviewer free fields blocked. F17 role equality is enforced only from the
// journal-persisted settings stamp (expectedRole pinned at bind); without a
// stamp the role join fails closed instead of trusting the brief.

test("E3 inv12: a bound report claiming a session no AgentRecord in the run carries is refused and persists nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-session-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, pane: "w1:p2", session: SESSION_B, summary: "forged session", silent: true, nonBlocking: true }),
      /session .* does not match any agent record|no agent record.*session/i,
    );
    assert.equal(readRecord(dir, "I#288").seq, bound.seq);
    const ok = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, pane: "w1:p1", session: SESSION_A, summary: "journal session", silent: true, nonBlocking: true });
    assert.equal(ok.state, "WORKING");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv5: an agent record with an unknown parentId is refused at bind and persists nothing", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-parent-"));
  try {
    const run = pewRun({ agents: [{ id: `${RUN_A}:2`, name: "child", label: "child", state: "running", parentId: "ghost", structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_A, sessionIds: [SESSION_A] }] });
    const sup = supervisorWith(new Map([[RUN_A, run]]));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A }),
      /unknown parent|parentId/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv6: a depth-3 agent (parent chain edges > 1) is refused; a depth-2 child is admitted", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-depth-"));
  try {
    const agent = (n, parentId) => ({ id: `${RUN_A}:${n}`, name: `a${n}`, label: `a${n}`, state: "running", parentId, structuralPath: [n === 3 ? "lies-about-depth" : "x"], model: null, requestedModel: null, sessionId: n === 1 ? SESSION_A : null, sessionIds: n === 1 ? [SESSION_A] : [] });
    const deep = pewRun({ agents: [agent(1, null), agent(2, `${RUN_A}:1`), agent(3, `${RUN_A}:2`)] });
    const supDeep = supervisorWith(new Map([[RUN_A, deep]]));
    assert.throws(
      () => supDeep.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A }),
      /depth|parent chain/,
    );
    assert.throws(() => readRecord(dir, "I#288"), /ENOENT/);
    const shallow = pewRun({ agents: [agent(1, null), agent(2, `${RUN_A}:1`)] });
    const supShallow = supervisorWith(new Map([[RUN_A, shallow]]));
    const bound = supShallow.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.runId, RUN_A);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E6 inv7: an exceeded mailbox budget is recorded advisory and never blocks the transition (PEW is sole budget authority)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e6-demotion-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ budget: { tokens: { soft: 100000, hard: 200000 } }, budgetVersion: 2 })]]));
    sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    const reported = sup.report({
      dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A,
      summary: "over the stale mailbox ceiling", usage: { tokens: 500 }, budget: { tokens: 10 },
      silent: true, nonBlocking: true,
    });
    assert.equal(reported.state, "WORKING");
    assert.deepEqual(reported.budget_block, { dimension: "tokens", limit: 10, observed: 500 });
    assert.deepEqual(reported.run_budget, { tokens: 10 });
    assert.equal(readRecord(dir, "I#288").state, "WORKING");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv3: expectedRole pinned at bind is enforced from the journal settings stamp; absent or mismatched stamp fails closed", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-role-"));
  try {
    const runs = new Map([[RUN_A, pewRun({ agentConfigurations: [{ label: "dev", model: { provider: "p", model: "m", thinking: "high" }, settingsRole: "reviewer" }] })]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A, expectedRole: "developer" });
    assert.equal(bound.pew_binding.expectedRole, "developer");
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "stamped reviewer, brief says developer", silent: true, nonBlocking: true }),
      /role/,
    );
    assert.equal(readRecord(dir, "I#288").seq, bound.seq);
    runs.set(RUN_A, pewRun({ agentConfigurations: [] }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "no stamp at all", silent: true, nonBlocking: true }),
      /role/,
    );
    runs.set(RUN_A, pewRun({ agentConfigurations: [{ label: "dev", model: { provider: "p", model: "m", thinking: "high" }, settingsRole: "developer" }] }));
    const ok = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "stamp matches", silent: true, nonBlocking: true });
    assert.equal(ok.state, "WORKING");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E5-lite: a requestedModel alias resolving to a different model than the AgentRecord model is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e5-alias-"));
  try {
    const agent = { id: `${RUN_A}:1`, name: "dev", label: "dev", state: "running", parentId: null, structuralPath: [], model: { provider: "p", model: "m", thinking: "high" }, requestedModel: "dev-model", sessionId: SESSION_A, sessionIds: [SESSION_A] };
    const run = pewRun({ agents: [agent], modelAliases: { "dev-model": "other/other-model" } });
    const sup = supervisorWith(new Map([[RUN_A, run]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "alias contradicts record", silent: true, nonBlocking: true }),
      /model/,
    );
    assert.equal(readRecord(dir, "I#288").seq, bound.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E8 inv8 allowlist: any review/memory key outside the emitted evidence shape blocks, in every probed spelling, never silently dropped", () => {
  const expected = { task: "I#288", run: "r1", candidate: "a".repeat(40) };
  const validReview = () => ({
    task: expected.task, run: expected.run, candidate: expected.candidate,
    provider: "gga", status: "PASS", ref: `ref:sha256:${"d".repeat(64)}`,
    version: "2.10.1", config_digest: "e".repeat(64), output_digest: "f".repeat(64),
    file_hashes: { "mailbox.mjs": "a".repeat(64) }, deleted_files: [],
    scope_digest: "b".repeat(64), findings: [],
  });
  const validMemory = () => ({
    task: expected.task, run: expected.run, candidate: expected.candidate,
    provider: "engram", status: "PERSISTED", ref: "engram:obs-288", receipt: `ref:sha256:${"c".repeat(64)}`,
  });
  // Provider-only PASS with only allowlisted fields stands unchanged.
  assert.equal(validateEvidenceBinding({ ...expected, review: validReview(), memory: validMemory() }, expected).status, "verified");
  const reviewExtras = [
    ["reviewerSessionId", { reviewerSessionId: SESSION_B }],
    ["reviewer_session_id", { reviewer_session_id: SESSION_B }],
    ["reviewer_session", { reviewer_session: SESSION_B }],
    ["reviewerAgentId", { reviewerAgentId: `${RUN_A}:9` }],
    ["reviewer_agent_id", { reviewer_agent_id: `${RUN_A}:9` }],
    ["reviewerId", { reviewerId: SESSION_B }],
    ["reviewer_id", { reviewer_id: SESSION_B }],
    ["reviewerSession", { reviewerSession: SESSION_B }],
    ["reviewerAgent", { reviewerAgent: `${RUN_A}:9` }],
    ["sessionId", { sessionId: SESSION_B }],
    ["session_id", { session_id: SESSION_B }],
    ["agentId", { agentId: `${RUN_A}:9` }],
    ["reviewer object", { reviewer: { sessionId: SESSION_B } }],
    ["reviewer nested session", { reviewer: { session: { sessionId: SESSION_B } } }],
    ["unknown free field", { attestedBy: "someone" }],
  ];
  for (const [label, extra] of reviewExtras) {
    const result = validateEvidenceBinding({ ...expected, review: { ...validReview(), ...extra }, memory: validMemory() }, expected);
    assert.equal(result.status, "blocked", `review ${label} must block`);
    assert.match(result.reason, /allowlist/);
  }
  const memoryExtras = [
    ["reviewerSessionId", { reviewerSessionId: SESSION_B }],
    ["reviewer_session", { reviewer_session: SESSION_B }],
    ["sessionId", { sessionId: SESSION_B }],
    ["reviewer object", { reviewer: { sessionId: SESSION_B } }],
    ["unknown free field", { writtenBy: "someone" }],
  ];
  for (const [label, extra] of memoryExtras) {
    const result = validateEvidenceBinding({ ...expected, review: validReview(), memory: { ...validMemory(), ...extra } }, expected);
    assert.equal(result.status, "blocked", `memory ${label} must block`);
    assert.match(result.reason, /allowlist/);
  }
  const nestedFinding = validateEvidenceBinding({
    ...expected,
    review: { ...validReview(), findings: [{ path: "mailbox.mjs", start_line: 1, end_line: 1, snippet: "x", reviewerSessionId: SESSION_B }] },
    memory: validMemory(),
  }, expected);
  assert.equal(nestedFinding.status, "blocked");
  assert.match(nestedFinding.reason, /allowlist/);
  const nestedDeletion = validateEvidenceBinding({
    ...expected,
    review: { ...validReview(), deleted_files: [{ path: "old.mjs", diff_hash: "a".repeat(64), sessionId: SESSION_B }] },
    memory: validMemory(),
  }, expected);
  assert.equal(nestedDeletion.status, "blocked");
  assert.match(nestedDeletion.reason, /allowlist/);
});

test("E6 inv7 B3: bind refuses a run with no typed PEW budget or no budgetVersion and persists nothing", () => {
  const cases = [
    ["budget null", { budget: null }],
    ["budgetVersion null", { budgetVersion: null }],
    ["budget empty", { budget: {} }],
    ["budget untyped scalar", { budget: { tokens: 1000 } }],
    ["budget unknown dimension", { budget: { widgets: { hard: 1 } } }],
    ["budget dimension without soft/hard", { budget: { tokens: {} } }],
    ["budgetVersion string '1'", { budgetVersion: "1" }],
    ["budgetVersion string 'v9-x'", { budgetVersion: "v9-x" }],
    ["budgetVersion string whitespace", { budgetVersion: " 1 " }],
    ["budgetVersion zero", { budgetVersion: 0 }],
    ["budgetVersion negative", { budgetVersion: -1 }],
    ["budgetVersion NaN", { budgetVersion: Number.NaN }],
    ["budgetVersion Infinity", { budgetVersion: Number.POSITIVE_INFINITY }],
  ];
  for (const [label, overrides] of cases) {
    const dir = mkdtempSync(join(tmpdir(), "orch-e3-budget-bind-"));
    try {
      const sup = supervisorWith(new Map([[RUN_A, pewRun(overrides)]]));
      assert.throws(
        () => sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A }),
        /typed budget/,
        label,
      );
      assert.throws(() => readRecord(dir, "I#288"), /ENOENT/, label);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("E3 inv3 B4: bind without a caller pin pins expectedRole from the journal stamp; later stamp drift is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-autopin-"));
  try {
    const config = (role) => [{ label: "dev", model: { provider: "p", model: "m", thinking: "high" }, settingsRole: role }];
    const runs = new Map([[RUN_A, pewRun({ agentConfigurations: config("developer") })]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.expectedRole, "developer");
    runs.set(RUN_A, pewRun({ agentConfigurations: config("reviewer") }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "journal stamp drifted after bind", silent: true, nonBlocking: true }),
      /role/,
    );
    assert.equal(readRecord(dir, "I#288").seq, bound.seq);
    runs.set(RUN_A, pewRun({ agentConfigurations: config("developer") }));
    const ok = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "stamp still matches bind-time pin", silent: true, nonBlocking: true });
    assert.equal(ok.state, "WORKING");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv3 B4: the journal-stamp pin uses the claimed agentId at bind; absent stamp leaves no pin and no role check", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-autopin-agent-"));
  try {
    const other = { id: `${RUN_A}:2`, name: "rev", label: "rev", state: "running", parentId: null, structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_B, sessionIds: [SESSION_B] };
    const run = pewRun({
      agents: [pewRun().agents[0], other],
      agentConfigurations: [
        { label: "dev", model: null, settingsRole: "developer" },
        { label: "rev", model: null, settingsRole: "reviewer" },
      ],
    });
    const sup = supervisorWith(new Map([[RUN_A, run]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A, expectedAgentId: other.id });
    assert.equal(bound.pew_binding.expectedRole, "reviewer");
    const ok = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_B, summary: "claimed agent stamp matches", silent: true, nonBlocking: true });
    assert.equal(ok.state, "WORKING");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const dir2 = mkdtempSync(join(tmpdir(), "orch-e3-autopin-absent-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ agentConfigurations: [] })]]));
    const bound = sup.bindTask({ dir: dir2, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.expectedRole, undefined);
    assert.equal(bound.pew_binding.rolePinPending, undefined);
    const ok = sup.report({ dir: dir2, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "pre-stamp run: recorded residual, no role check", silent: true, nonBlocking: true });
    assert.equal(ok.state, "WORKING");
  } finally {
    rmSync(dir2, { recursive: true, force: true });
  }
});

test("E3 inv3 B4 deferred: bind without session/agentId over two stamped agents records rolePinPending; first session report pins that agent's stamp and later tamper is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-deferred-pin-"));
  try {
    const devAgent = pewRun().agents[0];
    const revAgent = { id: `${RUN_A}:2`, name: "rev", label: "rev", state: "running", parentId: null, structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_B, sessionIds: [SESSION_B] };
    const agents = [devAgent, revAgent];
    const configs = (revRole) => [
      { label: "dev", model: null, settingsRole: "developer" },
      { label: "rev", model: null, settingsRole: revRole },
    ];
    const runs = new Map([[RUN_A, pewRun({ agents, agentConfigurations: configs("reviewer") })]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.expectedRole, undefined);
    assert.equal(bound.pew_binding.rolePinPending, true);
    // A report without a claimed session cannot select the agent: the
    // pin stays pending and no role check runs yet.
    const anonymous = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, summary: "no session yet", silent: true, nonBlocking: true });
    assert.equal(anonymous.state, "WORKING");
    assert.equal(anonymous.pew_binding.rolePinPending, true);
    assert.equal(anonymous.pew_binding.expectedRole, undefined);
    // The first report carrying the reviewer session pins reviewer.
    const pinned = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_B, summary: "reviewer session", silent: true, nonBlocking: true });
    assert.equal(pinned.state, "WORKING");
    assert.equal(pinned.pew_binding.expectedRole, "reviewer");
    assert.equal(pinned.pew_binding.rolePinPending, undefined);
    assert.equal(readRecord(dir, "I#288").pew_binding.expectedRole, "reviewer");
    // Tampering the journal stamp after the pin mismatches -> refused,
    // and the persisted seq does not move.
    runs.set(RUN_A, pewRun({ agents, agentConfigurations: configs("developer") }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_B, summary: "stamp tampered after pin", silent: true, nonBlocking: true }),
      /role stamp mismatch/,
    );
    assert.equal(readRecord(dir, "I#288").seq, pinned.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv3 B4 deferred: duplicate same-label agents with different stamps are disambiguated by the session-selected agent", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-deferred-duplicate-"));
  try {
    const model = (m) => ({ provider: "p", model: m, thinking: "high" });
    const agentA = { id: `${RUN_A}:1`, name: "dev", label: "dev", state: "running", parentId: null, structuralPath: [], model: model("m1"), requestedModel: null, sessionId: SESSION_A, sessionIds: [SESSION_A] };
    const agentB = { ...agentA, id: `${RUN_A}:2`, sessionId: SESSION_B, sessionIds: [SESSION_B], model: model("m2") };
    const run = pewRun({
      agents: [agentA, agentB],
      agentConfigurations: [
        { label: "dev", model: model("m1"), settingsRole: "developer" },
        { label: "dev", model: model("m2"), settingsRole: "reviewer" },
      ],
    });
    const sup = supervisorWith(new Map([[RUN_A, run]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.rolePinPending, true);
    assert.equal(bound.pew_binding.expectedRole, undefined);
    // Session B selects agentB, whose same-label stamp is reviewer.
    const pinned = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_B, summary: "second same-label agent", silent: true, nonBlocking: true });
    assert.equal(pinned.state, "WORKING");
    assert.equal(pinned.pew_binding.expectedRole, "reviewer");
    assert.equal(pinned.pew_binding.rolePinPending, undefined);
    // Session A selects the developer-stamped agent: mismatch, refused.
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "wrong same-label agent", silent: true, nonBlocking: true }),
      /role stamp mismatch/,
    );
    assert.equal(readRecord(dir, "I#288").seq, pinned.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv3 B4 deferred: selected agent unstamped with no caller pin is admitted and clears rolePinPending (pre-stamp residual)", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-deferred-unstamped-"));
  try {
    const devAgent = pewRun().agents[0];
    const revAgent = { id: `${RUN_A}:2`, name: "rev", label: "rev", state: "running", parentId: null, structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_B, sessionIds: [SESSION_B] };
    const run = pewRun({
      agents: [devAgent, revAgent],
      agentConfigurations: [{ label: "dev", model: null, settingsRole: "developer" }],
    });
    const sup = supervisorWith(new Map([[RUN_A, run]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.rolePinPending, true);
    const admitted = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_B, summary: "selected agent has no stamp", silent: true, nonBlocking: true });
    assert.equal(admitted.state, "WORKING");
    assert.equal(admitted.pew_binding.expectedRole, undefined);
    assert.equal(admitted.pew_binding.rolePinPending, undefined);
    const saved = readRecord(dir, "I#288");
    assert.equal(saved.pew_binding.rolePinPending, undefined);
    assert.equal(saved.pew_binding.expectedRole, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("E3 inv3 B4 deferred: an ask carrying the session pins the selected agent's stamp; a tampered reply is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-e3-deferred-ask-"));
  try {
    const devAgent = pewRun().agents[0];
    const revAgent = { id: `${RUN_A}:2`, name: "rev", label: "rev", state: "running", parentId: null, structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_B, sessionIds: [SESSION_B] };
    const agents = [devAgent, revAgent];
    const configs = (revRole) => [
      { label: "dev", model: null, settingsRole: "developer" },
      { label: "rev", model: null, settingsRole: revRole },
    ];
    const runs = new Map([[RUN_A, pewRun({ agents, agentConfigurations: configs("reviewer") })]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.rolePinPending, true);
    const asked = sup.ask({ dir, run: "r1", task: "I#288", question: "which stamp?", pew_run_id: RUN_A, session: SESSION_B, silent: true, nonBlocking: true });
    assert.equal(asked.pew_binding.expectedRole, "reviewer");
    assert.equal(asked.pew_binding.rolePinPending, undefined);
    assert.equal(readRecord(dir, "I#288").pew_binding.expectedRole, "reviewer");
    runs.set(RUN_A, pewRun({ agents, agentConfigurations: configs("developer") }));
    assert.throws(
      () => sup.reply({ dir, run: "r1", task: "I#288", question_id: asked.pending_ask.message_id, answer: "tampered", pew_run_id: RUN_A, session: SESSION_B, silent: true, nonBlocking: true }),
      /role stamp mismatch/,
    );
    assert.equal(readRecord(dir, "I#288").seq, asked.seq);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ORCH-12 successor: pinned developer agentId is not inherited by the reviewer successor; its WORKING->READY is admitted while same-identity WORKING->READY is refused", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-successor-agentid-"));
  try {
    const revAgent = { id: `${RUN_B}:1`, name: "rev", label: "rev", state: "running", parentId: null, structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_B, sessionIds: [SESSION_B] };
    const runs = new Map([[RUN_A, pewRun({ agentConfigurations: [{ label: "dev", model: null, settingsRole: "developer" }] })]]);
    const sup = supervisorWith(runs);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A, expectedAgentId: `${RUN_A}:1` });
    assert.equal(bound.pew_binding.expectedAgentId, `${RUN_A}:1`);
    assert.equal(bound.pew_binding.expectedRole, "developer");
    const working = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "developer working", silent: true, nonBlocking: true });
    // Same-identity WORKING->READY under the original bound run: refused.
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "READY", pew_run_id: RUN_A, session: SESSION_A, summary: "developer self-review", evidence_binding: { task: "I#288" }, checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true }),
      /self-review refused/,
    );
    assert.equal(readRecord(dir, "I#288").seq, working.seq);
    // Distinct reviewer successor of the completed developer run: its
    // first WORKING report clears the inherited developer pin (deferred
    // role re-pin to reviewer, no inherited agentId), then READY is
    // admitted past admission and re-pins agentId to the reviewer agent.
    // The dummy evidence only gates the persisted state to BLOCKED; the
    // admission outcome is what this test pins.
    runs.set(RUN_A, pewRun({ state: "completed", agentConfigurations: [{ label: "dev", model: null, settingsRole: "developer" }] }));
    // Poison-bind attempt: the successor's first WORKING reusing the
    // developer session must be refused before it can bind (ORCH-03),
    // with the record unchanged; only a distinct-session first report
    // may bind the successor (successorContinuing then covers READY).
    runs.set(RUN_B, pewRun({ id: RUN_B, parentRunId: RUN_A, agents: [{ ...revAgent, sessionId: SESSION_A, sessionIds: [SESSION_A] }], agentConfigurations: [{ label: "rev", model: null, settingsRole: "reviewer" }] }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, session: SESSION_A, summary: "reviewer successor reusing developer session", silent: true, nonBlocking: true }),
      /self-review refused/,
    );
    assert.equal(readRecord(dir, "I#288").seq, working.seq);
    assert.equal(readRecord(dir, "I#288").pew_binding.runId, RUN_A);
    runs.set(RUN_B, pewRun({ id: RUN_B, parentRunId: RUN_A, agents: [revAgent], agentConfigurations: [{ label: "rev", model: null, settingsRole: "reviewer" }] }));
    const revWorking = sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_B, session: SESSION_B, summary: "reviewer successor working", silent: true, nonBlocking: true });
    assert.equal(revWorking.pew_binding.runId, RUN_B);
    assert.equal(revWorking.pew_binding.expectedRole, "reviewer");
    assert.equal(revWorking.pew_binding.expectedAgentId, undefined);
    // Session-swap bypass: after a legitimate distinct-session WORKING,
    // a READY stamped by a reviewer agent running on the developer
    // session must still be refused (predecessor session is pinned).
    runs.set(RUN_B, pewRun({ id: RUN_B, parentRunId: RUN_A, agents: [{ ...revAgent, id: `${RUN_B}:2`, sessionId: SESSION_A, sessionIds: [SESSION_A] }, revAgent], agentConfigurations: [{ label: "rev", model: null, settingsRole: "reviewer" }] }));
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#288", state: "READY", pew_run_id: RUN_B, session: SESSION_A, summary: "reviewer successor ready on developer session", evidence_binding: { task: "I#288" }, checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true }),
      /self-review refused/,
    );
    assert.equal(readRecord(dir, "I#288").seq, revWorking.seq);
    runs.set(RUN_B, pewRun({ id: RUN_B, parentRunId: RUN_A, agents: [revAgent], agentConfigurations: [{ label: "rev", model: null, settingsRole: "reviewer" }] }));
    const revReady = sup.report({ dir, run: "r1", task: "I#288", state: "READY", pew_run_id: RUN_B, session: SESSION_B, summary: "reviewer successor ready", evidence_binding: { task: "I#288" }, checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true });
    assert.equal(revReady.pew_binding.runId, RUN_B);
    assert.equal(revReady.pew_binding.expectedRole, "reviewer");
    assert.equal(revReady.pew_binding.expectedAgentId, `${RUN_B}:1`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reader: state agents expose parent/session/model join fields, snapshot exposes budget/aliases/configurations, malformed snapshot reads empty", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-reader-"));
  try {
    const runDirPath = join(root, "projects", "slug", "sessions", "sess", "runs", RUN_A);
    mkdirSync(runDirPath, { recursive: true });
    writeFileSync(join(runDirPath, "state.json"), JSON.stringify({
      id: RUN_A, state: "running", parentRunId: null, retry: null, cwd: "/repo", sessionId: null,
      budget: { tokens: { soft: 1, hard: 2 } }, budgetVersion: 3,
      agents: [{
        id: `${RUN_A}:1`, name: "dev", label: "dev", state: "running", parentId: null, structuralPath: [],
        model: { provider: "p", model: "m", thinking: "high" }, requestedModel: "dev-model",
        attempts: 1,
        attemptDetails: [{ attempt: 1, session: { sessionId: SESSION_A } }],
      }],
      worktrees: [],
    }));
    writeFileSync(join(runDirPath, "summary.json"), JSON.stringify({ agents: [{ id: "summary-only", name: "x", state: "running", attempts: 1 }] }));
    writeFileSync(join(runDirPath, "snapshot.json"), JSON.stringify({
      budget: { tokens: { soft: 1, hard: 2 } },
      modelAliases: { "dev-model": "p/m" },
      agentConfigurations: {
        "agent/callsite%3A1/occurrence%3A1": {
          label: "dev",
          model: { provider: "p", model: "m", thinking: "high" },
          settings: { "pi-herdr-orchestrator": { role: "developer" }, herdr: {} },
        },
      },
    }));
    const record = readPewRun({ runId: RUN_A, scanRoots: [root] });
    assert.equal(record.agents.length, 1);
    assert.equal(record.agents[0].id, `${RUN_A}:1`);
    assert.equal(record.agents[0].sessionId, SESSION_A);
    assert.deepEqual(record.agents[0].sessionIds, [SESSION_A]);
    assert.equal(record.agents[0].parentId, null);
    assert.equal(record.agents[0].requestedModel, "dev-model");
    assert.deepEqual(record.agents[0].model, { provider: "p", model: "m", thinking: "high" });
    assert.deepEqual(record.budget, { tokens: { soft: 1, hard: 2 } });
    assert.equal(record.budgetVersion, 3);
    assert.deepEqual(record.modelAliases, { "dev-model": "p/m" });
    assert.equal(record.agentConfigurations.length, 1);
    assert.equal(record.agentConfigurations[0].settingsRole, "developer");
    assert.equal(record.agentConfigurations[0].label, "dev");
    writeFileSync(join(runDirPath, "snapshot.json"), "{not json");
    const degraded = readPewRun({ runId: RUN_A, scanRoots: [root] });
    assert.deepEqual(degraded.agentConfigurations, []);
    assert.deepEqual(degraded.modelAliases, {});
    // B1: a caller-claimed pi-ext-roles settings entry is not a stamp.
    writeFileSync(join(runDirPath, "snapshot.json"), JSON.stringify({
      budget: { tokens: { soft: 1, hard: 2 } },
      modelAliases: {},
      agentConfigurations: {
        "agent/callsite%3A1/occurrence%3A1": {
          label: "dev",
          model: { provider: "p", model: "m", thinking: "high" },
          settings: { "pi-ext-roles": { role: "developer" } },
        },
      },
    }));
    const claimedOnly = readPewRun({ runId: RUN_A, scanRoots: [root] });
    assert.equal(claimedOnly.agentConfigurations.length, 1);
    assert.equal(claimedOnly.agentConfigurations[0].settingsRole, null);
    // B1 end-to-end: snapshot carries only a pi-ext-roles claim and the
    // supervisor pinned expectedRole developer at bind -> REFUSED,
    // because the supervisor stamp is absent, not because it mismatches.
    const dir = mkdtempSync(join(tmpdir(), "orch-e3-claimed-role-"));
    try {
      const sup = createMailboxSupervisor({
        providerVerifier: () => ({ status: "verified" }),
        pewRunReader: ({ runId }) => readPewRun({ runId, scanRoots: [root] }),
      });
      const bound = sup.bindTask({ dir, run: "r1", task: "I#288", pew_run_id: RUN_A, expectedRole: "developer" });
      assert.throws(
        () => sup.report({ dir, run: "r1", task: "I#288", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "pi-ext-roles claim is not a stamp", silent: true, nonBlocking: true }),
        /role/,
      );
      assert.equal(readRecord(dir, "I#288").seq, bound.seq);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// #360 D1: baseCommit is stamped at first bind (journal worktree base wins,
// else bound-worktree HEAD) and survives in the persisted binding.
test("#360 D1: bindTask stamps baseCommit from the journal worktree base, else bound-worktree HEAD", () => {
  const repo = gitRepo();
  try {
    const dirA = mkdtempSync(join(tmpdir(), "orch-360-base-a-"));
    const dirB = mkdtempSync(join(tmpdir(), "orch-360-base-b-"));
    try {
      const withBase = supervisorWith(new Map([[RUN_A, pewRun({ worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound", base: repo.base }] })]]));
      const boundA = withBase.bindTask({ dir: dirA, run: "r1", task: "I#360-a", pew_run_id: RUN_A });
      assert.equal(boundA.pew_binding.baseCommit, repo.base);
      assert.equal(readRecord(dirA, "I#360-a").pew_binding.baseCommit, repo.base);
      const noBase = supervisorWith(new Map([[RUN_A, pewRun({ worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound" }] })]]));
      const boundB = noBase.bindTask({ dir: dirB, run: "r1", task: "I#360-b", pew_run_id: RUN_A });
      assert.equal(boundB.pew_binding.baseCommit, repo.boundHead);
    } finally {
      rmSync(dirA, { recursive: true, force: true });
      rmSync(dirB, { recursive: true, force: true });
    }
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
  }
});

// #360 residual: verification must resolve the candidate in the BOUND
// worktree, never the process cwd fallback (cwd here is the harness repo).
test("#360: candidate verification resolves in bound worktree, not process cwd", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-360-wt-cwd-"));
  const git = (args, cwd = dir) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.email", "test@example.com"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(join(dir, "file.txt"), "base\n");
    git(["add", "."]);
    git(["commit", "-qm", "base"]);
    const base = git(["rev-parse", "HEAD"]);
    const wt = join(dir, "linked");
    git(["worktree", "add", "-q", "-b", "ticket/360-wt", wt]);
    writeFileSync(join(wt, "file.txt"), "linked\n");
    git(["commit", "-qam", "linked work"], wt);
    const head = git(["rev-parse", "HEAD"], wt);
    assert.notEqual(wt, process.cwd());
    const sup = supervisorWith(new Map([[RUN_A, pewRun({ worktrees: [{ owner: "o", path: wt, branch: "ticket/360-wt", base }] })]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#360-wt", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.baseCommit, base);
    const ok = sup.report({ dir, run: "r1", task: "I#360-wt", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, candidate: head, summary: "bound worktree candidate", silent: true, nonBlocking: true });
    assert.equal(ok.state, "WORKING");
    // A candidate that is not the bound worktree HEAD is refused there,
    // not resolved against the harness cwd repository.
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#360-wt", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, candidate: base, summary: "stale candidate", silent: true, nonBlocking: true }),
      /bound worktree HEAD is/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// #360: every successor stamp site refuses a successor run with no typed
// PEW budget (bindTask, report claim, interaction claim, sibling scan).
test("#360 inv7: successor stamp sites refuse an untyped-budget successor run", () => {
  const successor = (overrides = {}) => pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A }, budget: null, ...overrides });
  // bindTask successor site
  {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-budget-bind-"));
    try {
      const runs = new Map([[RUN_A, pewRun()], [RUN_B, successor()]]);
      const sup = supervisorWith(runs);
      sup.bindTask({ dir, run: "r1", task: "I#360", pew_run_id: RUN_A });
      runs.set(RUN_A, pewRun({ state: "failed" }));
      const before = readRecord(dir, "I#360");
      assert.throws(() => sup.bindTask({ dir, run: "r1", task: "I#360", pew_run_id: RUN_B }), /typed budget/);
      assert.equal(readRecord(dir, "I#360").seq, before.seq);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // report successor-claim site
  {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-budget-report-"));
    try {
      const runs = new Map([[RUN_A, pewRun()], [RUN_B, successor()]]);
      const sup = supervisorWith(runs);
      sup.bindTask({ dir, run: "r1", task: "I#360", pew_run_id: RUN_A });
      sup.report({ dir, run: "r1", task: "I#360", state: "WORKING", pew_run_id: RUN_A, summary: "attempt 1", silent: true, nonBlocking: true });
      runs.set(RUN_A, pewRun({ state: "failed" }));
      const before = readRecord(dir, "I#360");
      assert.throws(
        () => sup.report({ dir, run: "r1", task: "I#360", state: "WORKING", pew_run_id: RUN_B, summary: "untyped successor", silent: true, nonBlocking: true }),
        /typed budget/,
      );
      assert.equal(readRecord(dir, "I#360").seq, before.seq);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // interaction (ask) successor site
  {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-budget-ask-"));
    try {
      const runs = new Map([[RUN_A, pewRun()], [RUN_B, successor()]]);
      const sup = supervisorWith(runs);
      sup.bindTask({ dir, run: "r1", task: "I#360", pew_run_id: RUN_A });
      sup.report({ dir, run: "r1", task: "I#360", state: "WORKING", pew_run_id: RUN_A, summary: "attempt 1", silent: true, nonBlocking: true });
      runs.set(RUN_A, pewRun({ state: "completed" }));
      const before = readRecord(dir, "I#360");
      assert.throws(
        () => sup.ask({ dir, run: "r1", task: "I#360", question: "untyped successor?", pew_run_id: RUN_B, silent: true, nonBlocking: true }),
        /typed budget/,
      );
      assert.equal(readRecord(dir, "I#360").seq, before.seq);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // sibling-scan successor site: holder in r1, successor claimed from r2
  {
    const root = mkdtempSync(join(tmpdir(), "orch-360-budget-sibling-"));
    try {
      const r1 = join(root, "orchestrator", "r1");
      const r2 = join(root, "orchestrator", "r2");
      const runs = new Map([[RUN_A, pewRun()], [RUN_B, successor()]]);
      const sup = supervisorWith(runs);
      sup.bindTask({ dir: r1, run: "r1", task: "I#360", pew_run_id: RUN_A });
      sup.report({ dir: r1, run: "r1", task: "I#360", state: "WORKING", pew_run_id: RUN_A, summary: "holder", silent: true, nonBlocking: true });
      runs.set(RUN_A, pewRun({ state: "failed" }));
      assert.throws(
        () => sup.report({ dir: r2, run: "r2", task: "I#360", state: "WORKING", pew_run_id: RUN_B, summary: "sibling successor", silent: true, nonBlocking: true }),
        /typed budget/,
      );
      assert.throws(() => readRecord(r2, "I#360"), /ENOENT/);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
  // first-claim report site: unbound task claimed by an untyped run
  {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-budget-first-report-"));
    try {
      const sup = supervisorWith(new Map([[RUN_A, pewRun({ budget: null })]]));
      assert.throws(
        () => sup.report({ dir, run: "r1", task: "I#360-first", state: "WORKING", pew_run_id: RUN_A, summary: "first claim", silent: true, nonBlocking: true }),
        /typed budget/,
      );
      assert.throws(() => readRecord(dir, "I#360-first"), /ENOENT/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // first-claim interaction site: unbound task asked by an untyped run
  {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-budget-first-ask-"));
    try {
      const sup = supervisorWith(new Map([[RUN_A, pewRun({ budget: null })]]));
      assert.throws(
        () => sup.ask({ dir, run: "r1", task: "I#360-first-ask", question: "first ask?", pew_run_id: RUN_A, silent: true, nonBlocking: true }),
        /typed budget/,
      );
      assert.throws(() => readRecord(dir, "I#360-first-ask"), /ENOENT/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  // idempotent rebind site: same run rebinds after its journal budget is gone
  {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-budget-rebind-"));
    try {
      const runs = new Map([[RUN_A, pewRun()]]);
      const sup = supervisorWith(runs);
      const bound = sup.bindTask({ dir, run: "r1", task: "I#360-rebind", pew_run_id: RUN_A });
      runs.set(RUN_A, pewRun({ budget: null }));
      assert.throws(() => sup.bindTask({ dir, run: "r1", task: "I#360-rebind", pew_run_id: RUN_A }), /typed budget/);
      assert.equal(readRecord(dir, "I#360-rebind").seq, bound.seq);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
});

// #360 CLOSED inventory: a bound task may close only from the verifier
// inventory. A developer-stamped reporter in the bound run is refused
// fail-closed (throw, nothing persisted) instead of the BLOCKED downgrade
// that unbound legacy CLOSED reports keep.
test("#360 CLOSED inventory: developer-stamped bound reporter cannot CLOSED; unbound CLOSED keeps BLOCKED downgrade", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-360-closed-"));
  try {
    const devRun = pewRun({ agentConfigurations: [{ label: "dev", settingsRole: "developer" }] });
    const sup = supervisorWith(new Map([[RUN_A, devRun]]));
    const bound = sup.bindTask({ dir, run: "r1", task: "I#360-closed", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.expectedRole, "developer");
    sup.report({ dir, run: "r1", task: "I#360-closed", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "dev work", silent: true, nonBlocking: true });
    const before = readRecord(dir, "I#360-closed");
    assert.throws(
      () => sup.report({ dir, run: "r1", task: "I#360-closed", state: "CLOSED", pew_run_id: RUN_A, session: SESSION_A, summary: "dev self-close", checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true }),
      /CLOSED inventory|CLOSED.*verifier|verifier.*CLOSED/,
    );
    assert.equal(readRecord(dir, "I#360-closed").seq, before.seq);
    // Unbound legacy path (no pew_binding, no claim): CLOSED without
    // candidate/evidence downgrades to BLOCKED, never throws here. The
    // bound throw above is what distinguishes a pinned task: its reporter
    // inventory is knowable, so ambiguity must fail closed, while an
    // unbound record has no inventory to check against.
    const legacy = sup.report({ dir, run: "r1", task: "I#360-unbound", state: "CLOSED", summary: "no code", checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true });
    assert.equal(legacy.state, "BLOCKED");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// #360 D1: full-candidate coverage catches a commit-2 file the tip-only
// (parent..candidate) reviewed set never attested.
test("#360 D1: fullCandidateCoverage(base..candidate) catches uncovered earlier-commit file", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-360-fullcand-"));
  const git = (args) => {
    const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.email", "test@example.com"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(join(dir, "seed.txt"), "seed\n");
    git(["add", "."]);
    git(["commit", "-qm", "base"]);
    const base = git(["rev-parse", "HEAD"]);
    writeFileSync(join(dir, "commit1.txt"), "one\n");
    git(["add", "."]);
    git(["commit", "-qm", "commit1"]);
    writeFileSync(join(dir, "commit2.txt"), "two\n");
    git(["add", "."]);
    git(["commit", "-qm", "commit2"]);
    const candidate = git(["rev-parse", "HEAD"]);
    // Tip-only reviewed set (parent..candidate): passes commit-level,
    // fails the full-candidate gate on commit1.txt.
    const tipOnly = fullCandidateCoverage({ baseCommit: base, candidate, dir, reviewedPaths: ["commit2.txt"] });
    assert.equal(tipOnly.status, "blocked");
    assert.deepEqual(tipOnly.uncoveredPaths, ["commit1.txt"]);
    const sha = (text) => createHash("sha256").update(text).digest("hex");
    const full = fullCandidateCoverage({ baseCommit: base, candidate, dir, fileHashes: { "commit1.txt": sha("one\n"), "commit2.txt": sha("two\n") } });
    assert.equal(full.status, "verified");
    const bogus = fullCandidateCoverage({ baseCommit: base, candidate, dir, fileHashes: { "commit1.txt": "a".repeat(64), "commit2.txt": sha("two\n") } });
    assert.equal(bogus.status, "blocked");
    assert.match(bogus.reason, /hash/);
    assert.deepEqual(full.changedPaths, ["commit1.txt", "commit2.txt"]);
    const missingBase = fullCandidateCoverage({ candidate, dir, reviewedPaths: ["commit1.txt", "commit2.txt"] });
    assert.equal(missingBase.status, "blocked");
    assert.match(missingBase.reason, /baseCommit/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// #360 residual: deletion diff hashes are recomputed from base..candidate,
// not trusted from the supplied reviewed set.
test("#360 D1: fullCandidateCoverage recomputes deletion diff hashes", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-360-fullcand-del-"));
  const git = (args, encoding = "utf8") => {
    const r = spawnSync("git", args, { cwd: dir, encoding });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  try {
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.email", "test@example.com"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(join(dir, "gone.txt"), "gone\n");
    git(["add", "."]);
    git(["commit", "-qm", "base"]);
    const base = git(["rev-parse", "HEAD"]).trim();
    git(["rm", "-q", "gone.txt"]);
    writeFileSync(join(dir, "keep.txt"), "keep\n");
    git(["add", "."]);
    git(["commit", "-qm", "delete and keep"]);
    const candidate = git(["rev-parse", "HEAD"]).trim();
    const sha = (data) => createHash("sha256").update(data).digest("hex");
    const diffHash = sha(git(["diff", "--binary", base, candidate, "--", "gone.txt"], null));
    const ok = fullCandidateCoverage({ baseCommit: base, candidate, dir, fileHashes: { "keep.txt": sha("keep\n") }, deletedFiles: [{ path: "gone.txt", diff_hash: diffHash }] });
    assert.equal(ok.status, "verified", ok.reason);
    const bad = fullCandidateCoverage({ baseCommit: base, candidate, dir, fileHashes: { "keep.txt": sha("keep\n") }, deletedFiles: [{ path: "gone.txt", diff_hash: "a".repeat(64) }] });
    assert.equal(bad.status, "blocked");
    assert.match(bad.reason, /deletion/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// #360 residual: a successor bindTask stamps the predecessor's pinned
// baseCommit, never the successor worktree HEAD.
test("#360: successor bindTask preserves original baseCommit when successor HEAD differs", () => {
  const repo = gitRepo();
  try {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-base-successor-"));
    try {
      const runs = new Map([
        [RUN_A, pewRun({ worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound", base: repo.base }] })],
        [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A }, worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound" }] })],
      ]);
      const sup = supervisorWith(runs);
      const first = sup.bindTask({ dir, run: "r1", task: "I#360-succ", pew_run_id: RUN_A });
      assert.equal(first.pew_binding.baseCommit, repo.base);
      runs.set(RUN_A, pewRun({ state: "failed", worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound", base: repo.base }] }));
      const successor = sup.bindTask({ dir, run: "r1", task: "I#360-succ", pew_run_id: RUN_B });
      assert.equal(successor.pew_binding.runId, RUN_B);
      assert.equal(successor.pew_binding.baseCommit, repo.base);
      assert.notEqual(successor.pew_binding.baseCommit, repo.boundHead);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

// #360 residual: refreshBinding never invents a base from worktree HEAD;
// it fills only from a journal-recorded worktree base, else stays absent.
test("#360: refreshBinding fills baseCommit only from journal base, never HEAD", () => {
  const repo = gitRepo();
  try {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-base-refresh-"));
    try {
      const runs = new Map([[RUN_A, pewRun()]]);
      const sup = supervisorWith(runs);
      const bound = sup.bindTask({ dir, run: "r1", task: "I#360-refresh", pew_run_id: RUN_A });
      assert.equal(bound.pew_binding.baseCommit, undefined);
      runs.set(RUN_A, pewRun({ worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound" }] }));
      sup.report({ dir, run: "r1", task: "I#360-refresh", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "journal worktree, no base", silent: true, nonBlocking: true });
      assert.equal(readRecord(dir, "I#360-refresh").pew_binding.baseCommit, undefined);
      runs.set(RUN_A, pewRun({ worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound", base: repo.base }] }));
      sup.report({ dir, run: "r1", task: "I#360-refresh", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "journal base recorded", silent: true, nonBlocking: true });
      assert.equal(readRecord(dir, "I#360-refresh").pew_binding.baseCommit, repo.base);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

// #360 CLOSED inventory master-act join: a verifier-bound successor whose
// reporter session joins the bound expectedAgentId with fresh evidence is
// admitted past the inventory (clause c; overlaps clause a here because the
// E3 gate pre-empts an exclusive same-run master act). Dummy evidence only
// gates the persisted terminal state, as in the ORCH-12 pattern.
test("#360 CLOSED: session joining bound expectedAgentId with fresh evidence passes inventory", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-360-closed-master-"));
  try {
    const revAgent = { id: `${RUN_B}:1`, name: "rev", label: "rev", state: "running", parentId: null, structuralPath: [], model: null, requestedModel: null, sessionId: SESSION_B, sessionIds: [SESSION_B] };
    const runs = new Map([[RUN_A, pewRun({ agentConfigurations: [{ label: "dev", model: null, settingsRole: "developer" }] })]]);
    const sup = supervisorWith(runs);
    sup.bindTask({ dir, run: "r1", task: "I#360-master", pew_run_id: RUN_A, expectedAgentId: `${RUN_A}:1` });
    sup.report({ dir, run: "r1", task: "I#360-master", state: "WORKING", pew_run_id: RUN_A, session: SESSION_A, summary: "developer working", silent: true, nonBlocking: true });
    runs.set(RUN_A, pewRun({ state: "completed", agentConfigurations: [{ label: "dev", model: null, settingsRole: "developer" }] }));
    runs.set(RUN_B, pewRun({ id: RUN_B, parentRunId: RUN_A, agents: [revAgent], agentConfigurations: [{ label: "rev", model: null, settingsRole: "verifier" }] }));
    const successor = sup.bindTask({ dir, run: "r1", task: "I#360-master", pew_run_id: RUN_B, expectedAgentId: `${RUN_B}:1` });
    assert.equal(successor.pew_binding.expectedAgentId, `${RUN_B}:1`);
    const working = sup.report({ dir, run: "r1", task: "I#360-master", state: "WORKING", pew_run_id: RUN_B, session: SESSION_B, summary: "verifier successor working", silent: true, nonBlocking: true });
    const closed = sup.report({ dir, run: "r1", task: "I#360-master", state: "CLOSED", pew_run_id: RUN_B, session: SESSION_B, summary: "verifier-bound close joining expectedAgentId", evidence_binding: { task: "I#360-master" }, checks: ["unit=PASS"], required_checks: ["unit"], silent: true, nonBlocking: true });
    assert.ok(closed.seq > working.seq);
    assert.equal(closed.pew_binding.expectedAgentId, `${RUN_B}:1`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// #360 residual (a): unstamped-predecessor successor derivation
// (mailbox.mjs successorBinding passes bound.baseCommit ?? null, so an
// unstamped predecessor lets the successor derive its own base via
// bindingFromRecord/resolveBaseCommit). Journal worktree base wins.
test("#360 residual (a): successor of unstamped predecessor derives baseCommit from successor journal worktree base", () => {
  const repo = gitRepo();
  try {
    const dir = mkdtempSync(join(tmpdir(), "orch-360-base-unstamped-journal-"));
    try {
      const runs = new Map([
        [RUN_A, pewRun()],
        [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A }, worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound", base: repo.base }] })],
      ]);
      const sup = supervisorWith(runs);
      const first = sup.bindTask({ dir, run: "r1", task: "I#360-unstamped-journal", pew_run_id: RUN_A });
      assert.equal(first.pew_binding.baseCommit, undefined);
      runs.set(RUN_A, pewRun({ state: "failed" }));
      const successor = sup.bindTask({ dir, run: "r1", task: "I#360-unstamped-journal", pew_run_id: RUN_B });
      assert.equal(successor.pew_binding.runId, RUN_B);
      assert.equal(successor.pew_binding.baseCommit, repo.base);
      assert.equal(readRecord(dir, "I#360-unstamped-journal").pew_binding.baseCommit, repo.base);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

// #360 residual (a): without a journal base the successor derives the
// bound-worktree HEAD at successor bind; with no derivation source at all
// the stamp stays absent and full-candidate coverage fails closed.
// GAP #360: deriving HEAD narrows the coverage window to successor-bind
// time instead of the original task base (ADR-003 intent); pinned as-is,
// product fix is out of scope for this test-only addendum.
test("#360 residual (a): unstamped-predecessor successor derives HEAD without journal base, stays unstamped with no source and blocks coverage", () => {
  const repo = gitRepo();
  try {
    // Journal worktree without base: HEAD of the bound worktree wins.
    {
      const dir = mkdtempSync(join(tmpdir(), "orch-360-base-unstamped-head-"));
      try {
        const runs = new Map([
          [RUN_A, pewRun()],
          [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A }, worktrees: [{ owner: "o", path: repo.dir, branch: "ticket/288-bound" }] })],
        ]);
        const sup = supervisorWith(runs);
        assert.equal(sup.bindTask({ dir, run: "r1", task: "I#360-unstamped-head", pew_run_id: RUN_A }).pew_binding.baseCommit, undefined);
        runs.set(RUN_A, pewRun({ state: "failed" }));
        const successor = sup.bindTask({ dir, run: "r1", task: "I#360-unstamped-head", pew_run_id: RUN_B });
        assert.equal(successor.pew_binding.baseCommit, repo.boundHead);
        assert.notEqual(successor.pew_binding.baseCommit, repo.base);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
    // No worktree, no cwd: nothing to derive from, stamp stays absent.
    {
      const dir = mkdtempSync(join(tmpdir(), "orch-360-base-unstamped-none-"));
      try {
        const runs = new Map([
          [RUN_A, pewRun()],
          [RUN_B, pewRun({ id: RUN_B, retry: { sourceRunId: RUN_A } })],
        ]);
        const sup = supervisorWith(runs);
        sup.bindTask({ dir, run: "r1", task: "I#360-unstamped-none", pew_run_id: RUN_A });
        runs.set(RUN_A, pewRun({ state: "failed" }));
        const successor = sup.bindTask({ dir, run: "r1", task: "I#360-unstamped-none", pew_run_id: RUN_B });
        assert.equal(successor.pew_binding.runId, RUN_B);
        assert.equal(successor.pew_binding.baseCommit, undefined);
        const coverage = fullCandidateCoverage({ task: "I#360-unstamped-none", dir, candidate: repo.boundHead });
        assert.equal(coverage.status, "blocked");
        assert.match(coverage.reason, /baseCommit/);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  } finally { rmSync(repo.dir, { recursive: true, force: true }); }
});

test("CAME-02: a mission-mode claim without --mission-id is refused at bind and persists nothing; a legacy bind stays unstamped", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-came02-mode-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#395", pew_run_id: RUN_A, operation: "commit_local" }),
      /mission-mode bind requires --mission-id/,
    );
    assert.throws(() => readRecord(dir, "I#395"), /ENOENT/);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#395", pew_run_id: RUN_A });
    assert.equal("mission_binding" in bound, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CAME-02 G1: a mission bind without --operation is refused at bind and persists nothing; a legacy bind needs no operation", () => {
  const dir = mkdtempSync(join(tmpdir(), "orch-came02-noop-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    assert.throws(
      () => sup.bindTask({ dir, run: "r1", task: "I#395", pew_run_id: RUN_A, mission_id: "mission-came02" }),
      /mission-mode bind requires --operation/,
    );
    assert.throws(() => readRecord(dir, "I#395"), /ENOENT/);
    const bound = sup.bindTask({ dir, run: "r1", task: "I#395", pew_run_id: RUN_A });
    assert.equal("mission_binding" in bound, false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
