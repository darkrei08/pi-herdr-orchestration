// ORCH-05 slice 2 (E1/E2/E4): PEW run binding is supervisor-pinned and
// validated against the local PEW journal reader, never trusted from the
// reporter. Each forge path gets one failing-first test here.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ask, createMailboxSupervisor, fileFor } from "./mailbox.mjs";
import { readPewRun } from "./pew-run-reader.mjs";

const RUN_A = "11111111-1111-4111-8111-111111111111";
const RUN_B = "22222222-2222-4222-8222-222222222222";
const SESSION_A = "aaaaaaaa-1111-4111-8111-111111111111";
const SESSION_B = "bbbbbbbb-2222-4222-8222-222222222222";

function pewRun(overrides = {}) {
  return {
    id: RUN_A,
    state: "running",
    parentRunId: null,
    retry: null,
    cwd: null,
    sessionId: null,
    agents: [],
    worktrees: [],
    ...overrides,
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
    // No agent payload bleed: only the minimal join fields survive.
    assert.deepEqual(found.agents, [{ id: "a1", name: "Dev", state: "working" }]);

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
