// CAME-02 (#395): persistent mission authorization at bind time.
// A mission record alone never authorizes; assertMissionScope runs inside
// bindTaskWithSupervisor after the typed-budget gate, before persist.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { assertMissionScope, createMailboxSupervisor, fileFor, parse } from "./mailbox.mjs";

const RUN_A = "11111111-1111-4111-8111-111111111111";
const SESSION_A = "aaaaaaaa-1111-4111-8111-111111111111";
const MISSION_ID = "mission-came02";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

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
      id: `${id}:1`, name: "dev", label: "dev", state: "running", parentId: null,
      structuralPath: [], model: { provider: "p", model: "m", thinking: "high" },
      requestedModel: null, sessionId: SESSION_A, sessionIds: [SESSION_A],
    }],
    budget: { tokens: { soft: 100000, hard: 200000 }, agentLaunches: { hard: 32 } },
    budgetVersion: 1,
    worktrees: [],
    ...overrides,
    id,
  };
}

function supervisorWith(runs) {
  return createMailboxSupervisor({
    providerVerifier: () => ({ status: "verified" }),
    pewRunReader: ({ runId }) => runs.get(runId) ?? null,
  });
}

function missionRecord(overrides = {}) {
  return {
    v: "repo-orchestrator/mission/v1",
    mission_id: MISSION_ID,
    status: "active",
    issued_by: { role: "master", session: SESSION_A },
    issued_at: "2026-12-15T00:00:00.000Z",
    expires_at: "2027-12-15T00:00:00.000Z",
    repositories: [{ slug: "example/example" }],
    permitted_operations: ["commit_local"],
    protected_operations: ["merge_to_main", "publish"],
    required_checks: ["unit"],
    ...overrides,
  };
}

function writeMission(mailboxDir, record = missionRecord()) {
  const missionsDir = join(mailboxDir, "missions");
  mkdirSync(missionsDir, { recursive: true });
  writeFileSync(join(missionsDir, `${record.mission_id}.json`), JSON.stringify(record));
}

function gitRepo(origin = "https://github.com/example/example.git") {
  const dir = mkdtempSync(join(tmpdir(), "orch-mission-repo-"));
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
  if (origin) git(["remote", "add", "origin", origin]);
  git(["checkout", "-qb", "ticket/395-mission"]);
  writeFileSync(join(dir, "file.txt"), "work\n");
  git(["commit", "-qam", "bound work"]);
  return { dir, base, branch: "ticket/395-mission" };
}

function missionRun(repo) {
  return pewRun({
    cwd: repo.dir,
    worktrees: [{ owner: "owner-a", path: repo.dir, branch: repo.branch, cwd: repo.dir, base: repo.base }],
  });
}

function readRecord(dir, task) {
  return JSON.parse(readFileSync(join(dir, fileFor(task)), "utf8"));
}

function bindOpts(mailboxDir, repo, extra = {}) {
  return { dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A, mission_id: MISSION_ID, ...extra };
}

test("T1: in-scope mission bind stamps mission_binding and persists it; active rebind stays idempotent", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    assert.deepEqual(bound.mission_binding, { mission_id: MISSION_ID, v: "repo-orchestrator/mission/v1", status: "active", operation: "commit_local" });
    assert.equal(readRecord(mailboxDir, "I#395").mission_binding.mission_id, MISSION_ID);
    assert.equal(readRecord(mailboxDir, "I#395").mission_binding.operation, "commit_local");
    const again = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    assert.equal(again.seq, bound.seq);
    assert.equal(again.mission_binding.mission_id, MISSION_ID);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T2: out-of-scope repository and unverifiable origin are rejected with nothing persisted", () => {
  const repo = gitRepo();
  const noOrigin = gitRepo(null);
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ repositories: ["other-org/other"] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" })),
      /mission .*example\/example.*not authorized|out of scope.*example\/example/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);

    writeMission(mailboxDir);
    const sup2 = supervisorWith(new Map([[RUN_A, missionRun(noOrigin)]]));
    assert.throws(
      () => sup2.bindTask(bindOpts(mailboxDir, noOrigin, { operation: "commit_local" })),
      /mission .*repository.*unverifiable|cannot verify.*mission/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(noOrigin.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T3: a protected operation is rejected even when also permitted; merge_to_main/publish are never mission-grantable", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({
      permitted_operations: ["commit_local", "merge_to_main", "publish"],
      protected_operations: ["merge_to_main"],
    }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "merge_to_main" })),
      /protected operation merge_to_main/,
    );
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "publish" })),
      /protected operation publish/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T4: suspended, revoked and expired missions are rejected, including rebind after revoke", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    for (const [label, record, pattern] of [
      ["suspended", missionRecord({ status: "suspended" }), /mission .*status is suspended/],
      ["revoked", missionRecord({ status: "revoked" }), /mission .*status is revoked/],
      ["expired", missionRecord({ expires_at: "2026-01-01T00:00:00.000Z" }), /mission .*expired/],
    ]) {
      writeMission(mailboxDir, record);
      assert.throws(() => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local", task: `I#395-${label}` })), pattern);
      assert.throws(() => readRecord(mailboxDir, `I#395-${label}`), /ENOENT/);
    }

    writeMission(mailboxDir);
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    writeMission(mailboxDir, missionRecord({ status: "revoked" }));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" })),
      /mission .*status is revoked/,
    );
    assert.equal(readRecord(mailboxDir, "I#395").seq, bound.seq);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T5: mission-mode without --mission-id is rejected and the legacy non-mission bind is unchanged", () => {
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, pewRun()]]));
    assert.throws(
      () => sup.bindTask({ dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A, operation: "commit_local" }),
      /mission-mode bind requires --mission-id/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
    assert.equal(parse(["--mission-id", MISSION_ID]).mission_id, MISSION_ID);

    const bound = sup.bindTask({ dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A });
    assert.equal(bound.pew_binding.runId, RUN_A);
    assert.equal("mission_binding" in bound, false);
    assert.equal("mission_binding" in readRecord(mailboxDir, "I#395"), false);
  } finally {
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T6: the mission schema parses, pins the required shape, and the hand-rolled validator rejects missing fields", () => {
  const schema = JSON.parse(readFileSync(join(ROOT, "schemas", "repo-orchestrator-mission-v1.json"), "utf8"));
  assert.equal(schema.$schema, "https://json-schema.org/draft/2020-12/schema");
  assert.equal(schema.$id, "repo-orchestrator/mission/v1");
  assert.equal(schema.additionalProperties, true);
  assert.equal(schema.properties.v.const, "repo-orchestrator/mission/v1");
  assert.deepEqual(
    [...schema.required].sort(),
    ["expires_at", "issued_at", "issued_by", "mission_id", "permitted_operations", "protected_operations", "repositories", "required_checks", "status", "v"],
  );
  for (const def of ["repository", "operation", "budget_ref"]) {
    assert.ok(schema.$defs[def], `missing $defs/${def}`);
  }
  const valid = missionRecord();
  assert.deepEqual(
    assertMissionScope(valid, { repository: "example/example", operation: "commit_local", now: Date.parse("2026-12-15T00:00:00.000Z") }),
    { mission_id: MISSION_ID, v: "repo-orchestrator/mission/v1", status: "active", operation: "commit_local" },
  );
  for (const field of schema.required) {
    const broken = { ...valid };
    delete broken[field];
    assert.throws(
      () => assertMissionScope(broken, { repository: "example/example", operation: "commit_local", now: Date.parse("2026-12-15T00:00:00.000Z") }),
      new RegExp(field),
      `missing ${field} must be rejected`,
    );
  }
  for (const issuedBy of [
    { role: "worker", session: SESSION_A },
    { role: "master", session: "" },
    { role: "master" },
    "master",
  ]) {
    assert.throws(
      () => assertMissionScope({ ...valid, issued_by: issuedBy }, { repository: "example/example", operation: "commit_local", now: Date.parse("2026-12-15T00:00:00.000Z") }),
      /issued_by.*master|master.*issued_by/,
      `issued_by ${JSON.stringify(issuedBy)} must be rejected`,
    );
  }
  // Schema drift: issued_by is the {role, session} object the validator
  // requires, both fields required, no extra keys (graph budget precedent).
  const issuedBy = schema.properties.issued_by;
  assert.equal(issuedBy.type, "object");
  assert.deepEqual([...issuedBy.required].sort(), ["role", "session"]);
  assert.equal(issuedBy.additionalProperties, false);
  assert.deepEqual(Object.keys(issuedBy.properties).sort(), ["role", "session"]);
  for (const field of ["role", "session"]) {
    assert.equal(issuedBy.properties[field].type, "string");
    assert.equal(issuedBy.properties[field].minLength, 1);
  }
  assert.deepEqual(Object.keys(valid.issued_by).sort(), Object.keys(issuedBy.properties).sort());
  assert.throws(() => assertMissionScope(null, {}), /mission .*missing|mission record/);
  assert.throws(
    () => assertMissionScope({ ...valid, v: "repo-orchestrator/mission/v2" }, { repository: "example/example", now: Date.now() }),
    /mission .*v\b|unsupported mission/,
  );
});

test("T6b: worker-issued and session-less missions are rejected at bind with nothing persisted", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    for (const [label, issuedBy] of [
      ["worker", { role: "worker", session: SESSION_A }],
      ["empty-session", { role: "master", session: "" }],
    ]) {
      writeMission(mailboxDir, missionRecord({ issued_by: issuedBy }));
      assert.throws(
        () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local", task: `I#395-${label}` })),
        /issued_by.*master|master.*issued_by/,
      );
      assert.throws(() => readRecord(mailboxDir, `I#395-${label}`), /ENOENT/);
    }
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T7: mission required_checks merge into the bound record (existing first, deduped); legacy bind unchanged", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ required_checks: ["unit", "lint"] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const legacyBox = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
    try {
      const legacySup = supervisorWith(new Map([[RUN_A, pewRun()]]));
      const legacy = legacySup.bindTask({ dir: legacyBox, run: "r1", task: "I#395-legacy", pew_run_id: RUN_A });
      assert.deepEqual(legacy.required_checks, []);
      assert.equal("mission_binding" in legacy, false);
    } finally {
      rmSync(legacyBox, { recursive: true, force: true });
    }

    sup.bindTask({ dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A });
    sup.report({
      dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
      session: SESSION_A, summary: "working", checks: ["build=PASS"], required_checks: ["build", "unit"],
      silent: true, nonBlocking: true,
    });
    const rebound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    assert.deepEqual(rebound.required_checks, ["build", "unit", "lint"]);
    assert.deepEqual(readRecord(mailboxDir, "I#395").required_checks, ["build", "unit", "lint"]);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("READY recheck: a suspended mission cannot reach READY after bind; the refusal persists nothing", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    writeMission(mailboxDir, missionRecord({ status: "suspended" }));
    assert.throws(
      () => sup.report({
        dir: mailboxDir, run: "r1", task: "I#395", state: "READY", pew_run_id: RUN_A,
        session: SESSION_A, summary: "ready under suspended mission", checks: ["unit=PASS"],
        required_checks: ["unit"], silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    const saved = readRecord(mailboxDir, "I#395");
    assert.equal(saved.seq, bound.seq);
    assert.notEqual(saved.state, "READY");
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("G1: a mission-mode bind without a requested operation is refused and persists nothing; the legacy bind needs none", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo)),
      /mission-mode bind requires --operation/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
    const legacy = sup.bindTask({ dir: mailboxDir, run: "r1", task: "I#395-legacy", pew_run_id: RUN_A });
    assert.equal("mission_binding" in legacy, false);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("T8: a mission-mode bind without --pew-run-id is refused and persists nothing; mission_binding without pew_binding is unreachable via bindTask", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask({ dir: mailboxDir, run: "r1", task: "I#398", mission_id: MISSION_ID, operation: "commit_local" }),
      /--pew-run-id is required/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#398"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("G1: READY recheck revalidates the stamped operation against the current mission record", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    assert.equal(bound.mission_binding.operation, "commit_local");
    const ready = () => sup.report({
      dir: mailboxDir, run: "r1", task: "I#395", state: "READY", pew_run_id: RUN_A,
      session: SESSION_A, summary: "ready", checks: ["unit=PASS"],
      required_checks: ["unit"], silent: true, nonBlocking: true,
    });
    writeMission(mailboxDir, missionRecord({ permitted_operations: ["push"] }));
    assert.throws(ready, /mission .*operation commit_local is not permitted/);
    assert.equal(readRecord(mailboxDir, "I#395").seq, bound.seq);
    writeMission(mailboxDir, missionRecord({ protected_operations: ["merge_to_main", "publish", "commit_local"] }));
    assert.throws(ready, /mission .*protected operation commit_local/);
    assert.equal(readRecord(mailboxDir, "I#395").seq, bound.seq);
    assert.notEqual(readRecord(mailboxDir, "I#395").state, "READY");
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});
