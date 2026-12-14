#!/usr/bin/env node
// ORCH-12 (#295) E2E lifecycle acceptance suite.
// One command: `npm run test:e2e` (or `node scripts/e2e-lifecycle.mjs`).
// Packs this package (npm pack), extracts it to a temp dir, and drives the
// PACKED mailbox/graph code in subprocesses through:
//   ticket claim (bind) -> delegated worker report -> self-review refusal
//   -> reviewer-evidence report from a DISTINCT reviewer PEW run/session/
//   agent (successor of the completed developer run; READY with
//   candidate-bound evidence) -> verifier closure from a DISTINCT verifier
//   PEW run/session/agent (CLOSED). The evidence artifacts are synthesized
//   in-process by this harness from git; distinct fixture identities do
//   NOT prove real agent independence (see docs/evidence/orch-12-e2e-lifecycle.md).
//   -> closure gate (CLOSED with fresh evidence)
// plus a duplicate-execution refusal and the required stripped-provenance
// negative case (role stamp removed from the journal snapshot): closure is
// BLOCKED and the record is unchanged.
// Hermetic: no network, no provider calls. The supervisor is constructed in
// each child with a providerVerifier that recomputes the candidate review
// from git (packed review-contract) and returns verified iff scope_digest,
// config_digest and EVERY file hash match the recomputation exactly.
// Shape, stored-attestation, git-hash, scope and contract layers also run
// in packed code. Live TUI / workflow-runtime smokes are out of scope here (owned by ORCH-10b re-measurement, ad-hoc).
// Per scenario it prints wall-clock ms and agent-launch count (child
// subprocesses launched by this harness for mailbox phases only
// (git subprocesses spawned by the harness and its children are NOT
// counted; the counter is a per-phase mailbox-child count, not a total
// process count).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// npm is a .cmd shim on Windows: spawnSync without a shell cannot exec it
// (ENOENT, status null). Same pattern as scripts/local-factory.mjs.
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const RUN = "e2e-295";
const TASK = "I#295";
// Distinct fixture identities per role (separate run/session/agent):
// developer, reviewer, verifier. These are deterministic journal fixtures
// only; they do not prove that real agents are independent.
const RUN_A = "11111111-1111-4111-8111-111111111111"; // developer run
const SESSION_A = "aaaaaaaa-1111-4111-8111-111111111111"; // developer session
const RUN_REVIEWER = "44444444-4444-4444-8444-444444444444";
const SESSION_REVIEWER = "cccccccc-3333-4333-8333-333333333333";
const RUN_VERIFIER = "55555555-5555-4555-8555-555555555555";
const SESSION_VERIFIER = "dddddddd-5555-4555-8555-555555555555";
const SESSION_B = "bbbbbbbb-2222-4222-8222-222222222222"; // duplicate-execution run
let launches = 0;

function git(cwd, args) {
  const encoding = args[0] === "show" ? null : "utf8";
  const r = spawnSync("git", args, { cwd, encoding });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return encoding === null ? r.stdout : r.stdout.trim();
}

function packAndExtract(work) {
  const t0 = performance.now();
  const pack = spawnSync(NPM, ["pack", "--pack-destination", work], { cwd: ROOT, encoding: "utf8", shell: process.platform === "win32" && NPM.endsWith(".cmd") });
  launches += 1;
  assert.equal(pack.status, 0, `npm pack failed: ${pack.stderr ?? pack.error?.message ?? ""}`);
  const tarballs = readdirSync(work).filter((f) => f.endsWith(".tgz"));
  assert.equal(tarballs.length, 1, `expected exactly one tarball in ${work}, got ${tarballs.join(",") || "none"} (got ${pack.stdout})`);
  const tgz = join(work, tarballs[0]);
  const ex = spawnSync("tar", ["-xzf", tgz, "-C", work], { encoding: "utf8" });
  launches += 1;
  assert.equal(ex.status, 0, `tar extract failed: ${ex.stderr}`);
  const packed = join(work, "package");
  assert.ok(existsSync(join(packed, "skills/pi-herdr-orchestrator/scripts/mailbox.mjs")), "packed mailbox missing");
  return { packed, ms: Math.round(performance.now() - t0) };
}

// Real candidate repo: base commit (with AGENTS.md + reviewer profile
// read from the PACKED tarball, never the source checkout — the suite
// must depend only on the packed artifact), then a bound branch HEAD
// whose changed-file set is exactly the review file_hashes. The local
// base branch is named `dev` to mirror the repo branch model, and the
// ticket branch is checked out in its OWN linked worktree from `dev`
// (never both branches in one checkout), mirroring the branch/worktree
// structure. This hermetic fixture has no origin remote, so the
// origin/dev remote policy itself is NOT exercised or claimed here.
function candidateRepo(work, packed) {
  const repo = join(work, "repo");
  mkdirSync(join(repo, "skills/pi-herdr-orchestrator"), { recursive: true });
  git(repo, ["init", "-q", "-b", "dev"]);
  git(repo, ["config", "user.email", "e2e@example.com"]);
  git(repo, ["config", "user.name", "E2E"]);
  // AGENTS.md is NOT shipped in the tarball (not in package.json files),
  // so the fixture writes a minimal synthetic rules file and declares it;
  // the reviewer profile DOES ship in the tarball and is read from packed.
  writeFileSync(join(repo, "AGENTS.md"), "# E2E fixture rules\n");
  const profile = readFileSync(join(packed, "skills/pi-herdr-orchestrator/reviewer-profile.gga"));
  writeFileSync(join(repo, "skills/pi-herdr-orchestrator/reviewer-profile.gga"), profile);
  writeFileSync(join(repo, "file.txt"), "base\n");
  git(repo, ["add", "."]);
  git(repo, ["commit", "-qm", "base"]);
  const base = git(repo, ["rev-parse", "HEAD"]);
  const wt = join(work, "repo-wt");
  git(repo, ["worktree", "add", "-q", "-b", "ticket/295-e2e", wt]);
  writeFileSync(join(wt, "file.txt"), "bound\n");
  git(wt, ["commit", "-qam", "bound work"]);
  const head = git(wt, ["rev-parse", "HEAD"]);
  return { repo: wt, base, head };
}

function writeJournal(pewRoot, runId, { repo, branch, base, session, role, label = "dev", state = "running", parentRunId = null }) {
  const dir = join(pewRoot, "projects", "proj", "sessions", "sess", "runs", runId);
  mkdirSync(dir, { recursive: true });
  const jstate = {
    id: runId, state, parentRunId, retry: null,
    cwd: repo, sessionId: null, budgetVersion: 1,
    budget: { tokens: { soft: 100000, hard: 200000 }, costUsd: { hard: 10 }, durationMs: { hard: 600000 }, agentLaunches: { hard: 32 } },
    agents: [{
      id: `${runId}:1`, name: label, label, state: "running", parentId: null,
      structuralPath: [], model: { provider: "p", model: "m", thinking: "high" },
      requestedModel: null, sessionId: session, sessionIds: [session],
    }],
  };
  writeFileSync(join(dir, "state.json"), JSON.stringify(jstate));
  writeFileSync(join(dir, "snapshot.json"), JSON.stringify({
    agentConfigurations: [{ label, model: { provider: "p", model: "m", thinking: "high" }, settings: { "pi-herdr-orchestrator": { role } } }],
  }));
  writeFileSync(join(dir, "worktrees.json"), JSON.stringify([{ owner: label, path: repo, branch, cwd: repo, base }]));
  return dir;
}

// Successor lineage (ORCH-03 distinct reviewer/verifier runs): a distinct
// run may only succeed a bound run that is journal-terminal and cited as
// parentRunId, so the harness completes the predecessor journal first.
function setJournalState(pewRoot, runId, state) {
  const file = join(pewRoot, "projects", "proj", "sessions", "sess", "runs", runId, "state.json");
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  parsed.state = state;
  writeFileSync(file, JSON.stringify(parsed));
}

function stripProvenance(runDir) {
  // Remove the supervisor role stamp from the journal snapshot only.
  const snap = join(runDir, "snapshot.json");
  const parsed = JSON.parse(readFileSync(snap, "utf8"));
  parsed.agentConfigurations = parsed.agentConfigurations.map((c) => ({ label: c.label, model: c.model, settings: {} }));
  writeFileSync(snap, JSON.stringify(parsed));
}

// Child runner: every mailbox transition runs in a fresh subprocess that
// imports ONLY the packed artifact. The providerVerifier recomputes the
// candidate review from git via packed buildReviewScope (same computation
// validateStoredReviewEvidence performs) and returns verified iff the
// claimed scope_digest/file_hashes/config_digest match the recomputation.
export function runPhase({ packed, repo, pewRoot, action, payload }) {
  const t0 = performance.now();
  const child = join(repo, ".e2e-child.tmp.mjs");
  const mailboxUrl = pathToFileURL(join(packed, "skills/pi-herdr-orchestrator/scripts/mailbox.mjs")).href;
  const contractUrl = pathToFileURL(join(packed, "skills/pi-herdr-orchestrator/scripts/review-contract.mjs")).href;
  writeFileSync(child, `
import { createMailboxSupervisor } from ${JSON.stringify(mailboxUrl)};
import { buildReviewScope } from ${JSON.stringify(contractUrl)};
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
const opts = JSON.parse(process.argv[2]);
const sup = createMailboxSupervisor({
  pewScanRoots: [opts.pewRoot],
  providerVerifier: ({ binding }) => {
    try {
      const repo = spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: opts.repo, encoding: "utf8" });
      if (repo.status !== 0) return { status: "unverified", reason: "no candidate repo" };
      const root = repo.stdout.trim();
      const scope = buildReviewScope({ root, candidate: binding.candidate });
      if (binding.review.scope_digest !== scope.scope_digest) return { status: "unverified", reason: "scope mismatch" };
      const gitShow = (p) => spawnSync("git", ["show", binding.candidate + ":" + p], { cwd: root, encoding: null });
      const rules = gitShow("AGENTS.md");
      const prof = gitShow("skills/pi-herdr-orchestrator/reviewer-profile.gga");
      if (rules.status !== 0 || prof.status !== 0) return { status: "unverified", reason: "candidate files unreadable" };
      const cfg = createHash("sha256")
        .update("AGENTS.md\\\\0").update(rules.stdout)
        .update("skills/pi-herdr-orchestrator/reviewer-profile.gga\\\\0").update(prof.stdout)
        .digest("hex");
      if (binding.review.config_digest !== cfg) return { status: "unverified", reason: "config digest mismatch" };
      const scopeHashes = new Map();
      for (const g of scope.groups) for (const f of g.files) scopeHashes.set(f.path, f.sha256);
      // Full coverage: the claimed hash set must equal the recomputed
      // scope set exactly — an omitted changed file fails, an extra
      // invented path fails, any value mismatch fails.
      const claimed = Object.keys(binding.review.file_hashes).sort();
      const expected = [...scopeHashes.keys()].sort();
      if (JSON.stringify(claimed) !== JSON.stringify(expected)) return { status: "unverified", reason: "file coverage mismatch" };
      for (const [p, h] of Object.entries(binding.review.file_hashes)) {
        if (scopeHashes.get(p) !== h) return { status: "unverified", reason: "file hash mismatch: " + p };
      }
      return { status: "verified" };
    } catch (e) { return { status: "unverified", reason: String(e.message) }; }
  },
});
const fn = sup[opts.action];
const entry = fn(opts.payload);
process.stdout.write(JSON.stringify(entry));
`);
  try {
    const r = spawnSync(process.execPath, [child, JSON.stringify({ pewRoot, repo, action, payload })], { cwd: repo, encoding: "utf8" });
    launches += 1;
    const ms = Math.round(performance.now() - t0);
    if (r.status !== 0) return { ok: false, ms, error: `${r.stderr ?? ""}\n${r.stdout ?? ""}`.trim() };
    return { ok: true, ms, entry: JSON.parse(r.stdout.trim().split("\n").at(-1)) };
  } finally {
    rmSync(child, { force: true });
  }
}

// Single-execution proof is NOT this helper (a count over one task record
// can never exceed 1, which would be a tautology): it is the packed
// refusal of the duplicate scenario below plus byte-identical holder
// record before/after. This helper only reads current state.
function readRec(mailDir, taskFile) {
  return JSON.parse(readFileSync(join(mailDir, taskFile), "utf8"));
}

const results = [];
function record(name, ms, note) {
  results.push({ name, ms, note });
  console.info(`E2E ${name} wall=${ms}ms launches=${launches} ${note}`);
}

const work = mkdtempSync(join(tmpdir(), "orch12-e2e-"));
try {
  const tAll = performance.now();
  const { packed, ms: packMs } = packAndExtract(work);
  record("pack+extract", packMs, `packed=${packed}`);

  const { repo, base, head } = candidateRepo(work, packed);
  const pewRoot = join(work, "pew");
  writeJournal(pewRoot, RUN_A, { repo, branch: "ticket/295-e2e", base, session: SESSION_A, role: "developer" });
  const mailDir = join(work, "mailbox", RUN);
  mkdirSync(mailDir, { recursive: true });
  const fileName = `${TASK.replace(/[^A-Za-z0-9._-]/g, "-")}.json`;

  // --- Scenario: core lifecycle claim -> worker -> reviewer -> verifier -> closure
  const call = (act, payload) => runPhase({ packed, repo, pewRoot, action: act === "bindTask" ? "bindTask" : "report", payload: { run: RUN, silent: true, nonBlocking: true, ...(payload.task ? {} : { task: TASK }), ...payload } });
  // 1. claim (bind)
  let res = call("bindTask", { dir: mailDir, pew_run_id: RUN_A, expectedAgentId: `${RUN_A}:1` });
  assert.ok(res.ok, `claim (bind) failed: ${res.error}`);
  assert.equal(res.entry.pew_binding.runId, RUN_A);
  assert.equal(res.entry.pew_binding.expectedRole, "developer");
  assert.equal(res.entry.pew_binding.expectedAgentId, `${RUN_A}:1`, "developer bind must pin the developer agentId");
  let rec = readRec(mailDir, fileName);
  assert.equal(rec.state, "ASSIGNED");
  record("claim(bind)", res.ms, `state=${rec.state} run=${RUN_A} role=developer`);

  // 2. delegated worker report
  res = call("report", { dir: mailDir, state: "WORKING", pew_run_id: RUN_A, pane: "w1:p1", session: SESSION_A, summary: "worker implementing", branch: "ticket/295-e2e", usage: { agent_launches: 1, tokens: 10 } });
  assert.ok(res.ok, `worker report failed: ${res.error}`);
  rec = readRec(mailDir, fileName);
  assert.equal(rec.state, "WORKING");
  record("worker-report", res.ms, `state=${rec.state} seq=${rec.seq}`);
  const holderBefore = readFileSync(join(mailDir, fileName), "utf8");

  // 2b. single-scheduler: a second active execution is refused
  const dupT = performance.now();
  const dup = (() => {
    const runB = "22222222-2222-4222-8222-222222222222";
    writeJournal(pewRoot, runB, { repo, branch: "ticket/295-e2e", base, session: SESSION_B, role: "developer" });
    return runPhase({ packed, repo, pewRoot, action: "report", payload: { dir: mailDir, run: RUN, task: TASK, state: "WORKING", pew_run_id: runB, pane: "w1:p2", session: SESSION_B, summary: "second execution", silent: true, nonBlocking: true } });
  })();
  assert.equal(dup.ok, false, "duplicate execution must be refused");
  assert.match(dup.error, /second active execution/);
  rec = readRec(mailDir, fileName);
  assert.equal(rec.pew_binding.runId, RUN_A); assert.equal(rec.state, "WORKING");
  assert.equal(readFileSync(join(mailDir, fileName), "utf8"), holderBefore, "duplicate refusal must leave the holder record byte-identical");
  record("duplicate-execution-refused", dup.ms || Math.round(performance.now() - dupT), "refused, holder record byte-identical");

  // Build real candidate-bound evidence in-process from the packed contract
  // (reviewer artifact), then hand it to packed mailbox subprocesses below.
  const mailboxMod = await import(pathToFileURL(join(packed, "skills/pi-herdr-orchestrator/scripts/mailbox.mjs")).href);
  const contractMod = await import(pathToFileURL(join(packed, "skills/pi-herdr-orchestrator/scripts/review-contract.mjs")).href);
  const scope = contractMod.buildReviewScope({ root: repo, candidate: head });
  // Packed gitCandidateReview semantics: git show with encoding:null
  // (raw Buffer, no trim) and literal backslash-zero separators.
  const rules = spawnSync("git", ["show", `${head}:AGENTS.md`], { cwd: repo, encoding: null }).stdout;
  const profileText = spawnSync("git", ["show", `${head}:skills/pi-herdr-orchestrator/reviewer-profile.gga`], { cwd: repo, encoding: null }).stdout;
  const configDigest = createHash("sha256").update("AGENTS.md\\0").update(rules).update("skills/pi-herdr-orchestrator/reviewer-profile.gga\\0").update(profileText).digest("hex");
  const fileHashes = { "file.txt": createHash("sha256").update("bound\n").digest("hex") };
  const mkBinding = (obs, { task = TASK, hashes = fileHashes, extraReview = {} } = {}) => {
    const review = {
      task, run: RUN, candidate: head, provider: "gga", status: "PASS", version: "2.10.1",
      config_digest: configDigest, output_digest: "0".repeat(64),
      file_hashes: hashes, deleted_files: [], scope_digest: scope.scope_digest, findings: [], ...extraReview,
    };
    const reviewRef = mailboxMod.storeEvidence(mailDir, JSON.stringify(review));
    const reportObj = { task, run: RUN, candidate: head, provider: "gga", status: "PASS", output_digest: review.output_digest, scope_digest: review.scope_digest };
    const reportContent = JSON.stringify(reportObj);
    const linked = {
      ...review, ref: reviewRef,
      report_ref: mailboxMod.storeEvidence(mailDir, reportContent),
      report_digest: createHash("sha256").update(reportContent).digest("hex"),
    };
    const memory = { task, run: RUN, candidate: head, provider: "engram", status: "PERSISTED", ref: `engram:${obs}` };
    memory.receipt = mailboxMod.storeEvidence(mailDir, JSON.stringify(memory));
    return { task, run: RUN, candidate: head, review: linked, memory };
  };
  const readyBinding = mkBinding("obs-295-ready");

  // 3. Self-review negative: the bound developer run/session submitting
  // its own reviewer evidence for READY is refused fail-closed
  // (ORCH-03); the holder record stays byte-identical.
  const selfT = performance.now();
  const selfReview = call("report", { dir: mailDir, state: "READY", pew_run_id: RUN_A, pane: "w1:p1", session: SESSION_A, candidate: head, summary: "developer self-review", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: readyBinding, usage: { agent_launches: 1 } });
  assert.equal(selfReview.ok, false, "self-review READY must be refused");
  assert.match(selfReview.error, /self-review refused/);
  assert.equal(readFileSync(join(mailDir, fileName), "utf8"), holderBefore, "self-review refusal must leave the record byte-identical");
  record("negative-self-review", selfReview.ms || Math.round(performance.now() - selfT), "refused, holder record byte-identical");

  // 3b. Same-run reviewer negative: a reviewer agent inside the still-bound
  // developer run is refused too; terminal evidence needs a distinct
  // successor run, not only a distinct agent/session/role stamp.
  const devRunDir = join(pewRoot, "projects", "proj", "sessions", "sess", "runs", RUN_A);
  const devState = JSON.parse(readFileSync(join(devRunDir, "state.json"), "utf8"));
  devState.agents.push({
    id: `${RUN_A}:2`, name: "reviewer", label: "reviewer", state: "running", parentId: null,
    structuralPath: [], model: { provider: "p", model: "m", thinking: "high" },
    requestedModel: null, sessionId: SESSION_REVIEWER, sessionIds: [SESSION_REVIEWER],
  });
  writeFileSync(join(devRunDir, "state.json"), JSON.stringify(devState));
  const devSnap = JSON.parse(readFileSync(join(devRunDir, "snapshot.json"), "utf8"));
  devSnap.agentConfigurations.push({ label: "reviewer", model: { provider: "p", model: "m", thinking: "high" }, settings: { "pi-herdr-orchestrator": { role: "reviewer" } } });
  writeFileSync(join(devRunDir, "snapshot.json"), JSON.stringify(devSnap));
  const sameRunT = performance.now();
  const sameRunReview = call("report", { dir: mailDir, state: "READY", pew_run_id: RUN_A, pane: "w1:p2", session: SESSION_REVIEWER, candidate: head, summary: "same-run reviewer", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: readyBinding, usage: { agent_launches: 1 } });
  assert.equal(sameRunReview.ok, false, "same-run reviewer READY must be refused");
  assert.match(sameRunReview.error, /self-review refused/);
  assert.equal(readFileSync(join(mailDir, fileName), "utf8"), holderBefore, "same-run refusal must leave the record byte-identical");
  record("negative-same-run-reviewer", sameRunReview.ms || Math.round(performance.now() - sameRunT), "refused, holder record byte-identical");

  // 4. Reviewer-evidence report -> READY from a DISTINCT reviewer run/
  // session/agent (successor of the completed developer run). The
  // evidence artifact is still synthesized in-process from git by this
  // harness; fixture distinctness does NOT prove real independence.
  setJournalState(pewRoot, RUN_A, "completed");
  writeJournal(pewRoot, RUN_REVIEWER, { repo, branch: "ticket/295-e2e", base, session: SESSION_REVIEWER, role: "reviewer", label: "reviewer", parentRunId: RUN_A });
  // 4-pre. The reviewer successor's first report is a non-terminal
  // WORKING: it must not inherit the predecessor's pinned developer
  // expectedAgentId/expectedRole (successorBinding is fresh, role
  // re-pins deferred to this report), and its later READY must not be
  // turned into self-review by that WORKING (bound successor pinned to
  // the reviewer role; sameRun applies only to the bound worker identity).
  res = call("report", { dir: mailDir, state: "WORKING", pew_run_id: RUN_REVIEWER, pane: "w1:p2", session: SESSION_REVIEWER, summary: "reviewer successor working", usage: { agent_launches: 1 } });
  assert.ok(res.ok, `reviewer successor WORKING-first failed: ${res.error}`);
  assert.equal(res.entry.state, "WORKING");
  assert.equal(res.entry.pew_binding?.runId, RUN_REVIEWER);
  assert.equal(res.entry.pew_binding?.expectedRole, "reviewer");
  assert.notEqual(res.entry.pew_binding?.expectedAgentId, `${RUN_A}:1`, "successor WORKING must not inherit the developer expectedAgentId");
  record("reviewer-successor-working-first", res.ms, `state=${res.entry.state} run=${RUN_REVIEWER} expectedRole=reviewer inheritedAgentId=false`);
  res = call("report", { dir: mailDir, state: "READY", pew_run_id: RUN_REVIEWER, pane: "w1:p2", session: SESSION_REVIEWER, candidate: head, summary: "reviewer evidence PASS", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: readyBinding, usage: { agent_launches: 1 } });
  assert.ok(res.ok, `reviewer READY failed: ${res.error}`);
  assert.equal(res.entry.state, "READY", `expected READY, got ${JSON.stringify(res.entry)}`);
  assert.equal(res.entry.pew_binding?.runId, RUN_REVIEWER);
  // The terminal successor binding persists the successor's real journal
  // role, not the predecessor developer role copied by successorBinding.
  assert.equal(res.entry.pew_binding?.expectedRole, "reviewer", `reviewer successor must persist expectedRole=reviewer, got ${JSON.stringify(res.entry.pew_binding)}`);
  assert.equal(res.entry.pew_binding?.expectedAgentId, `${RUN_REVIEWER}:1`, `reviewer successor must re-pin expectedAgentId to its own agent, got ${JSON.stringify(res.entry.pew_binding)}`);
  rec = readRec(mailDir, fileName);
  assert.equal(rec.evidence_binding?.status, "verified", `READY evidence must be verified, got ${JSON.stringify(rec.evidence_binding)}`);
  assert.equal(rec.pew_binding?.expectedRole, "reviewer");
  assert.equal(rec.pew_binding?.expectedAgentId, `${RUN_REVIEWER}:1`);
  record("reviewer-report(READY)", res.ms, `state=${rec.state} run=${RUN_REVIEWER} evidence=${rec.evidence_binding?.status}`);

  // 4a. Identical READY replay from the now-bound reviewer successor:
  // the persisted reviewer role must not turn the replay into a
  // self-review refusal; the record is returned unchanged.
  const readyRecordBefore = readFileSync(join(mailDir, fileName), "utf8");
  res = call("report", { dir: mailDir, state: "READY", pew_run_id: RUN_REVIEWER, pane: "w1:p2", session: SESSION_REVIEWER, candidate: head, summary: "reviewer evidence PASS", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: readyBinding, usage: { agent_launches: 1 } });
  assert.ok(res.ok, `reviewer READY replay failed: ${res.error}`);
  assert.equal(res.entry.state, "READY");
  assert.equal(readFileSync(join(mailDir, fileName), "utf8"), readyRecordBefore, "READY replay must leave the record unchanged");
  record("reviewer-successor-replay", res.ms, `state=${res.entry.state} run=${RUN_REVIEWER} expectedRole=reviewer unchanged=true`);

  // 4b. The bound reviewer successor's later non-terminal report joins
  // under its pinned reviewer role and is admitted.
  res = call("report", { dir: mailDir, state: "WORKING", pew_run_id: RUN_REVIEWER, pane: "w1:p2", session: SESSION_REVIEWER, summary: "reviewer follow-up", usage: { agent_launches: 1 } });
  assert.ok(res.ok, `reviewer successor WORKING after terminal binding failed: ${res.error}`);
  assert.equal(res.entry.pew_binding?.expectedRole, "reviewer");
  rec = readRec(mailDir, fileName);
  assert.equal(rec.state, "WORKING");
  record("reviewer-successor-working", res.ms, `state=${rec.state} run=${RUN_REVIEWER} expectedRole=reviewer`);
  const reviewerBoundBefore = readFileSync(join(mailDir, fileName), "utf8");

  // 4c. A developer-role agent reporting under the reviewer successor run
  // is refused (pinned reviewer role mismatch); record byte-identical.
  const SESSION_DEV_UNDER_REVIEWER = "12121212-1212-4212-8212-121212121212";
  const revRunDir = join(pewRoot, "projects", "proj", "sessions", "sess", "runs", RUN_REVIEWER);
  const revState = JSON.parse(readFileSync(join(revRunDir, "state.json"), "utf8"));
  revState.agents.push({
    id: `${RUN_REVIEWER}:2`, name: "dev", label: "dev", state: "running", parentId: null,
    structuralPath: [], model: { provider: "p", model: "m", thinking: "high" },
    requestedModel: null, sessionId: SESSION_DEV_UNDER_REVIEWER, sessionIds: [SESSION_DEV_UNDER_REVIEWER],
  });
  writeFileSync(join(revRunDir, "state.json"), JSON.stringify(revState));
  const revSnap = JSON.parse(readFileSync(join(revRunDir, "snapshot.json"), "utf8"));
  revSnap.agentConfigurations.push({ label: "dev", model: { provider: "p", model: "m", thinking: "high" }, settings: { "pi-herdr-orchestrator": { role: "developer" } } });
  writeFileSync(join(revRunDir, "snapshot.json"), JSON.stringify(revSnap));
  const devUnderT = performance.now();
  const devUnderReviewer = call("report", { dir: mailDir, state: "WORKING", pew_run_id: RUN_REVIEWER, pane: "w1:p2", session: SESSION_DEV_UNDER_REVIEWER, summary: "developer under reviewer successor", usage: { agent_launches: 1 } });
  assert.equal(devUnderReviewer.ok, false, "developer-role report under reviewer successor must be refused");
  // The reviewer binding now also pins the reviewer agentId, so a
  // different agent under that run is refused on the expected-agent join
  // (which precedes the role-stamp check); either fail-closed cause proves
  // the pinned successor identity is enforced.
  assert.match(devUnderReviewer.error, /role stamp mismatch|does not match the expected agent/);
  assert.equal(readFileSync(join(mailDir, fileName), "utf8"), reviewerBoundBefore, "developer-role refusal must leave the record byte-identical");
  record("negative-developer-under-reviewer-successor", devUnderReviewer.ms || Math.round(performance.now() - devUnderT), "refused, holder record byte-identical");

  // 5. Verifier closure -> CLOSED from a DISTINCT verifier run/session/
  // agent (successor of the completed reviewer run, fresh evidence).
  const closeBinding = mkBinding("obs-295-closed");
  setJournalState(pewRoot, RUN_REVIEWER, "completed");
  writeJournal(pewRoot, RUN_VERIFIER, { repo, branch: "ticket/295-e2e", base, session: SESSION_VERIFIER, role: "verifier", label: "verifier", parentRunId: RUN_REVIEWER });
  res = call("report", { dir: mailDir, state: "CLOSED", pew_run_id: RUN_VERIFIER, pane: "w1:p3", session: SESSION_VERIFIER, candidate: head, summary: "verifier accepted", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: closeBinding, usage: { agent_launches: 1 } });
  assert.ok(res.ok, `closure failed: ${res.error}`);
  assert.equal(res.entry.state, "CLOSED", `expected CLOSED, got ${JSON.stringify(res.entry)}`);
  assert.equal(res.entry.pew_binding?.runId, RUN_VERIFIER);
  assert.equal(res.entry.pew_binding?.expectedRole, "verifier", `verifier successor must persist expectedRole=verifier, got ${JSON.stringify(res.entry.pew_binding)}`);
  assert.equal(res.entry.pew_binding?.expectedAgentId, `${RUN_VERIFIER}:1`, `verifier successor must re-pin expectedAgentId to its own agent, got ${JSON.stringify(res.entry.pew_binding)}`);
  rec = readRec(mailDir, fileName);
  assert.equal(rec.state, "CLOSED"); assert.equal(rec.lifecycle, "closed");
  record("verifier+closure(CLOSED)", res.ms, `state=${rec.state} run=${RUN_VERIFIER} candidate=${String(rec.candidate).slice(0, 8)}`);

  // --- Negatives on separate tasks: forged reviewer identity and
  // wrong-SHA evidence, each reported by a distinct reviewer successor.
  const negTerminal = (nTask, devRun, revRun, revSession, binding) => {
    const branch = `ticket/${nTask.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const nRepo = join(work, `repo-${nTask.replace(/[^A-Za-z0-9._-]/g, "-")}`);
    git(repo, ["worktree", "add", "-q", "-b", branch, nRepo, head]);
    writeJournal(pewRoot, devRun, { repo: nRepo, branch, base, session: SESSION_A, role: "developer" });
    let r = runPhase({ packed, repo: nRepo, pewRoot, action: "bindTask", payload: { dir: mailDir, run: RUN, task: nTask, pew_run_id: devRun, silent: true, nonBlocking: true } });
    assert.ok(r.ok, `${nTask} neg bind failed: ${r.error}`);
    r = runPhase({ packed, repo: nRepo, pewRoot, action: "report", payload: { dir: mailDir, run: RUN, task: nTask, state: "WORKING", pew_run_id: devRun, pane: "w1:p1", session: SESSION_A, summary: "neg worker", silent: true, nonBlocking: true } });
    assert.ok(r.ok, `${nTask} neg worker failed: ${r.error}`);
    setJournalState(pewRoot, devRun, "completed");
    writeJournal(pewRoot, revRun, { repo: nRepo, branch, base, session: revSession, role: "reviewer", label: "reviewer", parentRunId: devRun });
    return runPhase({ packed, repo: nRepo, pewRoot, action: "report", payload: { dir: mailDir, run: RUN, task: nTask, state: "READY", pew_run_id: revRun, pane: "w1:p2", session: revSession, candidate: head, summary: "neg terminal", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: binding, silent: true, nonBlocking: true } });
  };
  const F_TASK = "I#295-forged";
  const forged = negTerminal(F_TASK, "66666666-6666-4666-8666-666666666666", "77777777-7777-4777-8777-777777777777", "eeeeeeee-6666-4666-8666-666666666666", mkBinding("obs-295-forged", { task: F_TASK, extraReview: { reviewer: { session: SESSION_A } } }));
  assert.ok(forged.ok, `forged-identity attempt must return a gated entry: ${forged.error}`);
  assert.equal(forged.entry.state, "BLOCKED", `forged reviewer identity must not reach READY, got ${JSON.stringify(forged.entry)}`);
  assert.equal(forged.entry.evidence_binding?.status, "blocked");
  assert.match(String(forged.entry.evidence_binding?.reason ?? ""), /evidence allowlist/);
  record("negative-forged-reviewer-identity", forged.ms, `state=${forged.entry.state} evidence=${forged.entry.evidence_binding?.status}`);
  const W_TASK = "I#295-wrong-sha";
  const wrongSha = negTerminal(W_TASK, "88888888-8888-4888-8888-888888888888", "99999999-9999-4999-8999-999999999999", "ffffffff-7777-4777-8777-777777777777", mkBinding("obs-295-wrong-sha", { task: W_TASK, hashes: { "file.txt": createHash("sha256").update("wrong\n").digest("hex") } }));
  assert.ok(wrongSha.ok, `wrong-SHA attempt must return a gated entry: ${wrongSha.error}`);
  assert.equal(wrongSha.entry.state, "BLOCKED", `wrong-SHA evidence must not reach READY, got ${JSON.stringify(wrongSha.entry)}`);
  assert.notEqual(wrongSha.entry.evidence_binding?.status, "verified");
  record("negative-wrong-sha-evidence", wrongSha.ms, `state=${wrongSha.entry.state} evidence=${wrongSha.entry.evidence_binding?.status}`);

  // --- Negative case: stripped provenance (role stamp removed) => closure BLOCKED, record unchanged
  const N_TASK = "I#295-neg";
  const N_FILE = `${N_TASK.replace(/[^A-Za-z0-9._-]/g, "-")}.json`;
  const RUN_N = "33333333-3333-4333-8333-333333333333";
  git(repo, ["worktree", "add", "-q", "-b", "ticket/295-e2e-neg", join(work, "repo-neg"), head]);
  const negRepo = join(work, "repo-neg");
  writeJournal(pewRoot, RUN_N, { repo: negRepo, branch: "ticket/295-e2e-neg", base, session: SESSION_A, role: "developer" });
  const negRunDir = join(pewRoot, "projects", "proj", "sessions", "sess", "runs", RUN_N);
  // bind + worker under full provenance, then strip the stamp, then try closure
  let nres = runPhase({ packed, repo: negRepo, pewRoot, action: "bindTask", payload: { dir: mailDir, run: RUN, task: N_TASK, pew_run_id: RUN_N, silent: true, nonBlocking: true } });
  assert.ok(nres.ok, `neg bind failed: ${nres.error}`);
  nres = runPhase({ packed, repo: negRepo, pewRoot, action: "report", payload: { dir: mailDir, run: RUN, task: N_TASK, state: "WORKING", pew_run_id: RUN_N, pane: "w1:p1", session: SESSION_A, summary: "neg worker", silent: true, nonBlocking: true } });
  assert.ok(nres.ok, `neg worker failed: ${nres.error}`);
  stripProvenance(negRunDir);
  const before = readFileSync(join(mailDir, N_FILE), "utf8");
  const negBinding = (() => {
    const review = {
      task: N_TASK, run: RUN, candidate: head, provider: "gga", status: "PASS", version: "2.10.1",
      config_digest: configDigest, output_digest: "0".repeat(64),
      file_hashes: fileHashes, deleted_files: [], scope_digest: scope.scope_digest, findings: [],
    };
    const reviewRef = mailboxMod.storeEvidence(mailDir, JSON.stringify(review));
    const reportObj = { task: N_TASK, run: RUN, candidate: head, provider: "gga", status: "PASS", output_digest: review.output_digest, scope_digest: review.scope_digest };
    const reportContent = JSON.stringify(reportObj);
    const linked = { ...review, ref: reviewRef, report_ref: mailboxMod.storeEvidence(mailDir, reportContent), report_digest: createHash("sha256").update(reportContent).digest("hex") };
    const memory = { task: N_TASK, run: RUN, candidate: head, provider: "engram", status: "PERSISTED", ref: "engram:obs-295-neg" };
    memory.receipt = mailboxMod.storeEvidence(mailDir, JSON.stringify(memory));
    return { task: N_TASK, run: RUN, candidate: head, review: linked, memory };
  })();
  const negT = performance.now();
  const neg = runPhase({ packed, repo: negRepo, pewRoot, action: "report", payload: { dir: mailDir, run: RUN, task: N_TASK, state: "CLOSED", pew_run_id: RUN_N, pane: "w1:p1", session: SESSION_A, candidate: head, summary: "forged closure", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: negBinding, silent: true, nonBlocking: true } });
  const afterNeg = readFileSync(join(mailDir, N_FILE), "utf8");
  const negRec = JSON.parse(afterNeg);
  const blocked = !neg.ok || negRec.state === "BLOCKED";
  assert.ok(blocked, `stripped-provenance closure must be BLOCKED/refused, got ok=${neg.ok} state=${negRec.state}`);
  // Cause isolation: with the stamp stripped the reporter has no journal
  // role, so the terminal self-review distinctness block (which requires
  // a single reporter stamp) cannot fire; the sole refusal cause is the
  // assertE3Join role-stamp check against the bind-time developer pin
  // (or the fail-closed no-stamp successor refusal, which carries the
  // same self-review prefix by design). Assert the cause is the
  // missing/stripped stamp, not same-identity self-review.
  assert.match(String(neg.error ?? ""), /role stamp mismatch|no reviewer\/verifier role stamp/, `refusal must be caused by the stripped role stamp, got: ${neg.error}`);
  assert.doesNotMatch(String(neg.error ?? ""), /not distinct from the bound developer execution/, `stripped-provenance refusal must not be a same-identity self-review, got: ${neg.error}`);
  assert.notEqual(negRec.state, "CLOSED");
  assert.equal(afterNeg, before, "negative case must leave the record unchanged when refused");
  record("negative-stripped-provenance", neg.ms || Math.round(performance.now() - negT), `refused=${!neg.ok} state=${negRec.state} unchanged=${afterNeg === before} cause=role-stamp-mismatch err=${String(neg.error ?? "").split("\n")[0].slice(0, 120)}`);

  // ORCH-08 rendering surface: PURE-function check only over packed code
  // (execution-graph report); this is NOT a live TUI/E2E rendering smoke
  // and claims no live-rendering coverage (needs a live session).
  const renderT0 = performance.now();
  const graphMod = await import(pathToFileURL(join(packed, "skills/pi-herdr-orchestrator/scripts/execution-graph.mjs")).href);
  const report2 = graphMod.buildExecutionReport({ mailbox: [rec], now: new Date().toISOString() });
  assert.ok(report2.summary.nodes >= 1 && report2.schema.includes("execution-report"));
  record("orch08-render(pure,NOT-live)", Math.round(performance.now() - renderT0), `nodes=${report2.summary.nodes} (pure-function check only; live TUI smoke: NOT RUN, needs a live session; no live-rendering coverage claimed)`);

  console.info(`E2E TOTAL wall=${Math.round(performance.now() - tAll)}ms launches=${launches} scenarios=${results.length}`);
  console.info(`E2E PASS all scenarios green (packed artifact)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
