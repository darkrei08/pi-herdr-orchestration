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
import { assertMissionScope, createMailboxSupervisor, fileFor, parse, signMissionRecord } from "./mailbox.mjs";

const TEST_MISSION_KEY = "test-mission-hmac-key";
process.env.ORCH_MISSION_HMAC_KEY = TEST_MISSION_KEY;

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

function writeMission(mailboxDir, record = missionRecord(), { signed = true } = {}) {
  const missionsDir = join(mailboxDir, "missions");
  mkdirSync(missionsDir, { recursive: true });
  const stored = signed ? signMissionRecord(record, TEST_MISSION_KEY) : record;
  writeFileSync(join(missionsDir, `${record.mission_id}.json`), JSON.stringify(stored));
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

// Fresh-process bind with no ORCH_MISSION_HMAC_KEY in env: the signing key
// is pinned once per process (Fix 2), so the no-key scenario can only be
// exercised in a child that never resolved a key. Returns its stdout.
function spawnNoKeyBind(opts) {
  const mailboxUrl = new URL("./mailbox.mjs", import.meta.url).href;
  const script = `
    import { createMailboxSupervisor } from ${JSON.stringify(mailboxUrl)};
    const run = ${JSON.stringify(RUN_A)};
    const sup = createMailboxSupervisor({
      providerVerifier: () => ({ status: "verified" }),
      pewRunReader: () => ({
        id: run, state: "running", parentRunId: null, retry: null, cwd: null, sessionId: null,
        agents: [{ id: run + ":1", name: "dev", label: "dev", state: "running", parentId: null, structuralPath: [], model: { provider: "p", model: "m", thinking: "high" }, requestedModel: null, sessionId: ${JSON.stringify(SESSION_A)}, sessionIds: [${JSON.stringify(SESSION_A)}] }],
        budget: { tokens: { soft: 100000, hard: 200000 }, agentLaunches: { hard: 32 } }, budgetVersion: 1, worktrees: [],
      }),
    });
    try {
      sup.bindTask(JSON.parse(process.env.CHILD_BIND_OPTS));
      console.log("BOUND-UNEXPECTED");
    } catch (err) {
      console.log("REFUSED:" + err.message);
    }
  `;
  const env = { ...process.env, CHILD_BIND_OPTS: JSON.stringify(opts) };
  delete env.ORCH_MISSION_HMAC_KEY;
  const r = spawnSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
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

test("CLI --operation: parse pins opts.operation and a parse-driven bind reaches the operation check", () => {
  const opts = parse(["--mission-id", MISSION_ID, "--operation", "commit_local", "--custom-flag", "x"]);
  assert.equal(opts.mission_id, MISSION_ID);
  assert.equal(opts.operation, "commit_local");
  assert.equal(opts["custom-flag"], "x");
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const cliOpts = (operation) => parse([
      "--dir", mailboxDir, "--run", "r1", "--task", "I#395",
      "--pew-run-id", RUN_A, "--mission-id", MISSION_ID, "--operation", operation,
    ]);
    assert.throws(() => sup.bindTask(cliOpts("merge_to_main")), /mission .*protected operation merge_to_main/);
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
    const bound = sup.bindTask(cliOpts("commit_local"));
    assert.equal(bound.mission_binding.operation, "commit_local");
    assert.equal(readRecord(mailboxDir, "I#395").mission_binding.operation, "commit_local");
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

test("F2: a mission expired in real time cannot bind via a caller-supplied now before expiry; nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    const pastExpiry = new Date(Date.now() - 86_400_000).toISOString();
    const beforeExpiry = new Date(Date.now() - 2 * 86_400_000).toISOString();
    writeMission(mailboxDir, missionRecord({ expires_at: pastExpiry }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local", now: beforeExpiry })),
      /mission .*expired/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F2: the READY recheck ignores a caller-supplied now before a real-time expiry; nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    const pastExpiry = new Date(Date.now() - 86_400_000).toISOString();
    const beforeExpiry = new Date(Date.now() - 2 * 86_400_000).toISOString();
    writeMission(mailboxDir, missionRecord({ expires_at: pastExpiry }));
    assert.throws(
      () => sup.report({
        dir: mailboxDir, run: "r1", task: "I#395", state: "READY", pew_run_id: RUN_A,
        session: SESSION_A, summary: "ready after real-time expiry", checks: ["unit=PASS"],
        required_checks: ["unit"], silent: true, nonBlocking: true, now: beforeExpiry,
      }),
      /mission .*expired/,
    );
    const saved = readRecord(mailboxDir, "I#395");
    assert.equal(saved.seq, bound.seq);
    assert.notEqual(saved.state, "READY");
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F4: a mission bind with no journal worktree path fails closed unverifiable instead of falling back to record.cwd; nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    // Pathless journal run: no worktrees, so no bound worktreePath; only
    // record.cwd points at a repo whose origin matches an authorized slug.
    const pathlessRun = pewRun({ cwd: repo.dir, worktrees: [] });
    const sup = supervisorWith(new Map([[RUN_A, pathlessRun]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" })),
      /unverifiable/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F3: a suspended mission refuses the first WORKING report after bind; nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    writeMission(mailboxDir, missionRecord({ status: "suspended" }));
    assert.throws(
      () => sup.report({
        dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
        session: SESSION_A, summary: "working under suspended mission", silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    const saved = readRecord(mailboxDir, "I#395");
    assert.equal(saved.seq, bound.seq);
    assert.notEqual(saved.state, "WORKING");
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F3: a suspended mission refuses an ask on the bound task; nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    writeMission(mailboxDir, missionRecord({ status: "suspended" }));
    assert.throws(
      () => sup.ask({
        dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A,
        question: "under suspended mission?", silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    const saved = readRecord(mailboxDir, "I#395");
    assert.equal(saved.seq, bound.seq);
    assert.equal(saved.pending_ask, null);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F1: an unsigned mission record is refused at bind and persists nothing", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord(), { signed: false });
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" })),
      /mission .*signature|signature.*mission/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F1: a tampered signed mission record is refused at bind and persists nothing", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    const signed = signMissionRecord(missionRecord(), TEST_MISSION_KEY);
    writeMission(mailboxDir, { ...signed, permitted_operations: ["push"] }, { signed: false });
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" })),
      /mission .*signature.*mismatch|signature.*mission/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("F1: without a supervisor-pinned signing key, mission loading refuses fail-closed and persists nothing (fresh process: the key is pinned once per process)", () => {
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const out = spawnNoKeyBind({ dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A, mission_id: MISSION_ID, operation: "commit_local" });
    assert.match(out, /^REFUSED:.*ORCH_MISSION_HMAC_KEY|signing key/);
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix1: mission_binding survives report #1 and the recheck still refuses report #2 after suspension; nothing beyond report #1 persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    const report1 = sup.report({
      dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
      session: SESSION_A, summary: "working round 1", silent: true, nonBlocking: true,
    });
    assert.deepEqual(report1.mission_binding, bound.mission_binding);
    assert.deepEqual(readRecord(mailboxDir, "I#395").mission_binding, bound.mission_binding);
    writeMission(mailboxDir, missionRecord({ status: "suspended" }));
    assert.throws(
      () => sup.report({
        dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
        session: SESSION_A, summary: "working round 2 under suspended mission", silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    const saved = readRecord(mailboxDir, "I#395");
    assert.equal(saved.seq, report1.seq);
    assert.equal(saved.summary, "working round 1");
    assert.deepEqual(saved.mission_binding, bound.mission_binding);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix2: a record signed with an attacker key is refused even when the caller passes that key via opts; env key wins alone", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    const attackerKey = "attacker-controlled-key";
    writeMission(mailboxDir, signMissionRecord(missionRecord(), attackerKey), { signed: false });
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local", mission_signing_key: attackerKey })),
      /mission .*signature.*mismatch|signature.*mission/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
    // Hyphenated opt spelling is equally ignored.
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local", "mission-signing-key": attackerKey })),
      /mission .*signature.*mismatch|signature.*mission/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix1(a): a first report (no prior bind) carrying mission_id+operation stamps mission_binding and merges mission required_checks", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ required_checks: ["unit", "lint"] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const reported = sup.report({
      dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
      mission_id: MISSION_ID, operation: "commit_local",
      session: SESSION_A, summary: "first claim under mission", silent: true, nonBlocking: true,
    });
    assert.deepEqual(reported.mission_binding, { mission_id: MISSION_ID, v: "repo-orchestrator/mission/v1", status: "active", operation: "commit_local" });
    assert.deepEqual(reported.required_checks, ["unit", "lint"]);
    const saved = readRecord(mailboxDir, "I#395");
    assert.deepEqual(saved.mission_binding, reported.mission_binding);
    assert.deepEqual(saved.required_checks, ["unit", "lint"]);
    assert.equal(saved.pew_binding.runId, RUN_A);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix1(a-interaction): a first ask (no prior bind) carrying mission_id+operation stamps mission_binding and merges mission required_checks", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ required_checks: ["unit", "lint"] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const asked = sup.ask({
      dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A,
      mission_id: MISSION_ID, operation: "commit_local",
      question: "first claim under mission?", silent: true, nonBlocking: true,
    });
    assert.deepEqual(asked.mission_binding, { mission_id: MISSION_ID, v: "repo-orchestrator/mission/v1", status: "active", operation: "commit_local" });
    assert.deepEqual(asked.required_checks, ["unit", "lint"]);
    const saved = readRecord(mailboxDir, "I#395");
    assert.deepEqual(saved.mission_binding, asked.mission_binding);
    assert.deepEqual(saved.required_checks, ["unit", "lint"]);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix1(b): a first report under a suspended mission is refused and nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ status: "suspended" }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.report({
        dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
        mission_id: MISSION_ID, operation: "commit_local",
        session: SESSION_A, summary: "first claim under suspended mission", silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix1(c): a first report declaring an operation without mission_id is refused (not legacy) and nothing persists", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.report({
        dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
        operation: "commit_local",
        session: SESSION_A, summary: "operation without mission", silent: true, nonBlocking: true,
      }),
      /mission-mode bind requires --mission-id/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix1(d): a legacy first report without any mission opts is unchanged (no mission_binding, no merged checks)", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ required_checks: ["unit", "lint"] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const reported = sup.report({
      dir: mailboxDir, run: "r1", task: "I#395", state: "WORKING", pew_run_id: RUN_A,
      session: SESSION_A, summary: "legacy first claim", silent: true, nonBlocking: true,
    });
    assert.equal("mission_binding" in reported, false);
    assert.deepEqual(reported.required_checks, []);
    const saved = readRecord(mailboxDir, "I#395");
    assert.equal("mission_binding" in saved, false);
    assert.deepEqual(saved.required_checks, []);
    assert.equal(saved.pew_binding.runId, RUN_A);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Fix2(pin): the signing key is resolved once per process; a later env mutation does not change it", () => {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  const attackerKey = "attacker-mutated-key";
  try {
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    // Earlier tests in this process already resolved the key (TEST_MISSION_KEY).
    process.env.ORCH_MISSION_HMAC_KEY = attackerKey;
    writeMission(mailboxDir);
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local", task: "I#395-pin-orig" }));
    assert.equal(bound.mission_binding.mission_id, MISSION_ID);
    const repo2 = gitRepo();
    const mailboxDir2 = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
    try {
      writeMission(mailboxDir2, signMissionRecord(missionRecord(), attackerKey), { signed: false });
      const sup2 = supervisorWith(new Map([[RUN_A, missionRun(repo2)]]));
      assert.throws(
        () => sup2.bindTask(bindOpts(mailboxDir2, repo2, { operation: "commit_local", task: "I#395-pin-attacker" })),
        /mission .*signature.*mismatch|signature.*mission/,
      );
      assert.throws(() => readRecord(mailboxDir2, "I#395-pin-attacker"), /ENOENT/);
    } finally {
      rmSync(repo2.dir, { recursive: true, force: true });
      rmSync(mailboxDir2, { recursive: true, force: true });
    }
  } finally {
    process.env.ORCH_MISSION_HMAC_KEY = TEST_MISSION_KEY;
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

const RUN_B = "22222222-2222-4222-8222-222222222222";

function successorRun(repo) {
  return pewRun({
    id: RUN_B, retry: { sourceRunId: RUN_A }, cwd: repo.dir,
    worktrees: [{ owner: "owner-a", path: repo.dir, branch: repo.branch, cwd: repo.dir, base: repo.base }],
  });
}

// Bound under a mission in run dir r1, then RUN_A goes journal-terminal so
// RUN_B (a lineage successor) may bind the same task in sibling run r2.
function successorSetup(missionOverrides = {}) {
  const repo = gitRepo();
  const root = mkdtempSync(join(tmpdir(), "orch-mission-succ-"));
  const r1 = join(root, "orchestrator", "r1");
  const r2 = join(root, "orchestrator", "r2");
  const runs = new Map([[RUN_A, missionRun(repo)]]);
  const sup = supervisorWith(runs);
  writeMission(r1, missionRecord(missionOverrides));
  writeMission(r2, missionRecord(missionOverrides));
  const bound = sup.bindTask({ dir: r1, run: "r1", task: "I#395", pew_run_id: RUN_A, mission_id: MISSION_ID, operation: "commit_local" });
  runs.set(RUN_A, { ...missionRun(repo), state: "failed" });
  runs.set(RUN_B, successorRun(repo));
  return { repo, root, r1, r2, runs, sup, bound };
}

function cleanupSuccessor(s) {
  rmSync(s.repo.dir, { recursive: true, force: true });
  rmSync(s.root, { recursive: true, force: true });
}

test("S1: successor bind in another run without --mission-id is refused when the original mission is suspended; nothing persists in the new run", () => {
  const s = successorSetup();
  try {
    writeMission(s.r1, missionRecord({ status: "suspended" }));
    writeMission(s.r2, missionRecord({ status: "suspended" }));
    assert.throws(
      () => s.sup.bindTask({ dir: s.r2, run: "r2", task: "I#395", pew_run_id: RUN_B }),
      /mission .*status is suspended/,
    );
    assert.throws(() => readRecord(s.r2, "I#395"), /ENOENT/);
  } finally { cleanupSuccessor(s); }
});

test("S2: successor bind in another run without --mission-id succeeds with the mission binding carried/rechecked while the mission stays active", () => {
  const s = successorSetup({ required_checks: ["unit", "lint"] });
  try {
    const bound2 = s.sup.bindTask({ dir: s.r2, run: "r2", task: "I#395", pew_run_id: RUN_B });
    assert.deepEqual(bound2.mission_binding, s.bound.mission_binding);
    assert.deepEqual(bound2.required_checks, ["unit", "lint"]);
    const saved = readRecord(s.r2, "I#395");
    assert.deepEqual(saved.mission_binding, s.bound.mission_binding);
    assert.deepEqual(saved.required_checks, ["unit", "lint"]);
  } finally { cleanupSuccessor(s); }
});

test("S3: successor bind with an explicit different --mission-id goes through that mission's check (refused when invalid)", () => {
  const s = successorSetup();
  try {
    writeMission(s.r2, missionRecord({ mission_id: "mission-other", status: "suspended" }));
    assert.throws(
      () => s.sup.bindTask({ dir: s.r2, run: "r2", task: "I#395", pew_run_id: RUN_B, mission_id: "mission-other", operation: "commit_local" }),
      /mission mission-other .*status is suspended/,
    );
    assert.throws(() => readRecord(s.r2, "I#395"), /ENOENT/);
  } finally { cleanupSuccessor(s); }
});

test("Slug(a): a non-GitHub origin host is not matched by a plain owner/repo mission slug (out of scope, nothing persists)", () => {
  const repo = gitRepo("https://other-host/owner/repo.git");
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ repositories: [{ slug: "owner/repo" }] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    assert.throws(
      () => sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" })),
      /mission .*other-host\/owner\/repo.*out of scope|out of scope.*other-host\/owner\/repo/,
    );
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Slug(b): a non-GitHub origin binds when the mission lists the host-prefixed canonical slug", () => {
  const repo = gitRepo("https://other-host/owner/repo.git");
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir, missionRecord({ repositories: [{ slug: "other-host/owner/repo" }] }));
    const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
    const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
    assert.equal(bound.mission_binding.mission_id, MISSION_ID);
    assert.equal(readRecord(mailboxDir, "I#395").mission_binding.mission_id, MISSION_ID);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});

test("Slug(c): github.com origins (https and scp-like) still bind against a plain owner/repo slug", () => {
  for (const origin of ["https://github.com/example/example.git", "git@github.com:example/example.git"]) {
    const repo = gitRepo(origin);
    const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
    try {
      writeMission(mailboxDir);
      const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
      const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
      assert.equal(bound.mission_binding.mission_id, MISSION_ID, origin);
    } finally {
      rmSync(repo.dir, { recursive: true, force: true });
      rmSync(mailboxDir, { recursive: true, force: true });
    }
  }
});

test("Fix1-succ(a): a successor first REPORT in another run without --mission-id is refused when the predecessor mission is suspended; nothing persists in run B", () => {
  const s = successorSetup({ required_checks: ["unit", "lint"] });
  try {
    writeMission(s.r1, missionRecord({ required_checks: ["unit", "lint"], status: "suspended" }));
    writeMission(s.r2, missionRecord({ required_checks: ["unit", "lint"], status: "suspended" }));
    assert.throws(
      () => s.sup.report({
        dir: s.r2, run: "r2", task: "I#395", state: "WORKING", pew_run_id: RUN_B,
        session: SESSION_A, summary: "successor first report", silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    assert.throws(() => readRecord(s.r2, "I#395"), /ENOENT/);
  } finally { cleanupSuccessor(s); }
});

test("Fix1-succ(b): a successor first REPORT in another run without --mission-id succeeds with mission_binding stamped and required_checks merged while the mission stays active", () => {
  const s = successorSetup({ required_checks: ["unit", "lint"] });
  try {
    const reported = s.sup.report({
      dir: s.r2, run: "r2", task: "I#395", state: "WORKING", pew_run_id: RUN_B,
      session: SESSION_A, summary: "successor first report", silent: true, nonBlocking: true,
    });
    assert.deepEqual(reported.mission_binding, s.bound.mission_binding);
    assert.deepEqual(reported.required_checks, ["unit", "lint"]);
    const saved = readRecord(s.r2, "I#395");
    assert.deepEqual(saved.mission_binding, s.bound.mission_binding);
    assert.deepEqual(saved.required_checks, ["unit", "lint"]);
    assert.equal(saved.pew_binding.runId, RUN_B);
  } finally { cleanupSuccessor(s); }
});

test("Fix1-succ(c): a successor first ASK in another run without --mission-id is refused when the predecessor mission is suspended; nothing persists in run B", () => {
  const s = successorSetup({ required_checks: ["unit", "lint"] });
  try {
    writeMission(s.r1, missionRecord({ required_checks: ["unit", "lint"], status: "suspended" }));
    writeMission(s.r2, missionRecord({ required_checks: ["unit", "lint"], status: "suspended" }));
    assert.throws(
      () => s.sup.ask({
        dir: s.r2, run: "r2", task: "I#395", pew_run_id: RUN_B,
        question: "successor first ask?", silent: true, nonBlocking: true,
      }),
      /mission .*status is suspended/,
    );
    assert.throws(() => readRecord(s.r2, "I#395"), /ENOENT/);
  } finally { cleanupSuccessor(s); }
});

function readyMissionSetup(missionOverrides = {}) {
  const repo = gitRepo();
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  const sup = supervisorWith(new Map([[RUN_A, missionRun(repo)]]));
  writeMission(mailboxDir, missionRecord(missionOverrides));
  const bound = sup.bindTask(bindOpts(mailboxDir, repo, { operation: "commit_local" }));
  const file = join(mailboxDir, fileFor("I#395"));
  const ready = { ...bound, state: "READY", lifecycle: "ready", checks: [{ name: "unit", status: "PASS" }] };
  writeFileSync(file, JSON.stringify(ready));
  return { repo, mailboxDir, sup, bound, ready };
}

test("Fix2(a): rebinding a READY task that would ADD a mission-required check not satisfied on the READY record is refused; the READY record is untouched", () => {
  const s = readyMissionSetup();
  try {
    writeMission(s.mailboxDir, missionRecord({ required_checks: ["unit", "lint"] }));
    assert.throws(
      () => s.sup.bindTask(bindOpts(s.mailboxDir, s.repo, { operation: "commit_local" })),
      /READY.*required|required.*READY|READY.*mission|mission.*READY/,
    );
    const saved = readRecord(s.mailboxDir, "I#395");
    assert.equal(saved.state, "READY");
    assert.equal(saved.seq, s.ready.seq);
    assert.deepEqual(saved.required_checks, ["unit"]);
    assert.deepEqual(saved.mission_binding, s.bound.mission_binding);
  } finally {
    rmSync(s.repo.dir, { recursive: true, force: true });
    rmSync(s.mailboxDir, { recursive: true, force: true });
  }
});

test("Fix2(b): rebinding a READY task that would CHANGE the mission operation is refused; the READY record is untouched", () => {
  const s = readyMissionSetup({ permitted_operations: ["commit_local", "push"] });
  try {
    assert.throws(
      () => s.sup.bindTask(bindOpts(s.mailboxDir, s.repo, { operation: "push" })),
      /READY.*required|required.*READY|READY.*mission|mission.*READY|READY.*binding|binding.*READY/,
    );
    const saved = readRecord(s.mailboxDir, "I#395");
    assert.equal(saved.state, "READY");
    assert.equal(saved.seq, s.ready.seq);
    assert.deepEqual(saved.mission_binding, s.bound.mission_binding);
  } finally {
    rmSync(s.repo.dir, { recursive: true, force: true });
    rmSync(s.mailboxDir, { recursive: true, force: true });
  }
});

test("Fix2(c): an idempotent READY rebind with identical binding and checks stays a no-op success", () => {
  const s = readyMissionSetup();
  try {
    const again = s.sup.bindTask(bindOpts(s.mailboxDir, s.repo, { operation: "commit_local" }));
    assert.equal(again.state, "READY");
    assert.equal(again.seq, s.ready.seq);
    assert.deepEqual(again.mission_binding, s.bound.mission_binding);
    assert.deepEqual(again.required_checks, ["unit"]);
    const saved = readRecord(s.mailboxDir, "I#395");
    assert.equal(saved.state, "READY");
    assert.equal(saved.seq, s.ready.seq);
  } finally {
    rmSync(s.repo.dir, { recursive: true, force: true });
    rmSync(s.mailboxDir, { recursive: true, force: true });
  }
});

test("Fix2: without the env key, an opts-supplied signing key does not rescue loading (fail-closed); nothing persists (fresh process: the key is pinned once per process)", () => {
  const mailboxDir = mkdtempSync(join(tmpdir(), "orch-mission-box-"));
  try {
    writeMission(mailboxDir);
    const out = spawnNoKeyBind({ dir: mailboxDir, run: "r1", task: "I#395", pew_run_id: RUN_A, mission_id: MISSION_ID, operation: "commit_local", mission_signing_key: TEST_MISSION_KEY });
    assert.match(out, /^REFUSED:.*ORCH_MISSION_HMAC_KEY|signing key/);
    assert.throws(() => readRecord(mailboxDir, "I#395"), /ENOENT/);
  } finally {
    rmSync(mailboxDir, { recursive: true, force: true });
  }
});
