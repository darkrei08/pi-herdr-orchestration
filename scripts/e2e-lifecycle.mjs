#!/usr/bin/env node
// ORCH-12 (#295) E2E lifecycle acceptance suite.
// One command: `npm run test:e2e` (or `node scripts/e2e-lifecycle.mjs`).
// Packs this package (npm pack), extracts it to a temp dir, and drives the
// PACKED mailbox/graph code in subprocesses through:
//   ticket claim (bind) -> delegated worker report -> reviewer-evidence
//   report (READY with candidate-bound evidence; the artifact is synthesized
//   in-process by this harness, NOT by an independent reviewer agent)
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
const RUN = "e2e-295";
const TASK = "I#295";
const RUN_A = "11111111-1111-4111-8111-111111111111";
const SESSION_A = "aaaaaaaa-1111-4111-8111-111111111111";
const SESSION_B = "bbbbbbbb-2222-4222-8222-222222222222";
let launches = 0;

function git(cwd, args) {
  const encoding = args[0] === "show" ? null : "utf8";
  const r = spawnSync("git", args, { cwd, encoding });
  assert.equal(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
  return encoding === null ? r.stdout : r.stdout.trim();
}

function packAndExtract(work) {
  const t0 = performance.now();
  const pack = spawnSync("npm", ["pack", "--pack-destination", work], { cwd: ROOT, encoding: "utf8" });
  launches += 1;
  assert.equal(pack.status, 0, `npm pack failed: ${pack.stderr}`);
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
// base branch is named `dev` to mirror the repo branch model, but this
// is a hermetic fixture repo: it does NOT exercise origin/dev policy.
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
  git(repo, ["checkout", "-qb", "ticket/295-e2e"]);
  writeFileSync(join(repo, "file.txt"), "bound\n");
  git(repo, ["commit", "-qam", "bound work"]);
  const head = git(repo, ["rev-parse", "HEAD"]);
  return { repo, base, head };
}

function writeJournal(pewRoot, runId, { repo, branch, base, session, role }) {
  const dir = join(pewRoot, "projects", "proj", "sessions", "sess", "runs", runId);
  mkdirSync(dir, { recursive: true });
  const state = {
    id: runId, state: "running", parentRunId: null, retry: null,
    cwd: repo, sessionId: null, budgetVersion: 1,
    budget: { tokens: { soft: 100000, hard: 200000 }, costUsd: { hard: 10 }, durationMs: { hard: 600000 }, agentLaunches: { hard: 32 } },
    agents: [{
      id: `${runId}:1`, name: "dev", label: "dev", state: "running", parentId: null,
      structuralPath: [], model: { provider: "p", model: "m", thinking: "high" },
      requestedModel: null, sessionId: session, sessionIds: [session],
    }],
  };
  writeFileSync(join(dir, "state.json"), JSON.stringify(state));
  writeFileSync(join(dir, "snapshot.json"), JSON.stringify({
    agentConfigurations: [{ label: "dev", model: { provider: "p", model: "m", thinking: "high" }, settings: { "pi-herdr-orchestrator": { role } } }],
  }));
  writeFileSync(join(dir, "worktrees.json"), JSON.stringify([{ owner: "dev", path: repo, branch, cwd: repo, base }]));
  return dir;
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
  let res = call("bindTask", { dir: mailDir, pew_run_id: RUN_A });
  assert.ok(res.ok, `claim (bind) failed: ${res.error}`);
  assert.equal(res.entry.pew_binding.runId, RUN_A);
  assert.equal(res.entry.pew_binding.expectedRole, "developer");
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
  const mkBinding = (obs) => {
    const review = {
      task: TASK, run: RUN, candidate: head, provider: "gga", status: "PASS", version: "2.10.1",
      config_digest: configDigest, output_digest: "0".repeat(64),
      file_hashes: fileHashes, deleted_files: [], scope_digest: scope.scope_digest, findings: [],
    };
    const reviewRef = mailboxMod.storeEvidence(mailDir, JSON.stringify(review));
    const reportObj = { task: TASK, run: RUN, candidate: head, provider: "gga", status: "PASS", output_digest: review.output_digest, scope_digest: review.scope_digest };
    const reportContent = JSON.stringify(reportObj);
    const linked = {
      ...review, ref: reviewRef,
      report_ref: mailboxMod.storeEvidence(mailDir, reportContent),
      report_digest: createHash("sha256").update(reportContent).digest("hex"),
    };
    const memory = { task: TASK, run: RUN, candidate: head, provider: "engram", status: "PERSISTED", ref: `engram:${obs}` };
    memory.receipt = mailboxMod.storeEvidence(mailDir, JSON.stringify(memory));
    return { task: TASK, run: RUN, candidate: head, review: linked, memory };
  };
  const readyBinding = mkBinding("obs-295-ready");

  // 3. reviewer-evidence report -> READY (artifact synthesized in-process;
  // session is the harness session, independence is NOT claimed here)
  res = call("report", { dir: mailDir, state: "READY", pew_run_id: RUN_A, pane: "w1:p1", session: SESSION_A, candidate: head, summary: "reviewer evidence PASS", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: readyBinding, usage: { agent_launches: 1 } });
  assert.ok(res.ok, `reviewer READY failed: ${res.error}`);
  assert.equal(res.entry.state, "READY", `expected READY, got ${JSON.stringify(res.entry)}`);
  rec = readRec(mailDir, fileName);
  assert.equal(rec.evidence_binding?.status, "verified", `READY evidence must be verified, got ${JSON.stringify(rec.evidence_binding)}`);
  record("reviewer-report(READY)", res.ms, `state=${rec.state} evidence=${rec.evidence_binding?.status}`);

  // 4. verifier evidence -> closure gate (CLOSED with fresh proof)
  const closeBinding = mkBinding("obs-295-closed");
  res = call("report", { dir: mailDir, state: "CLOSED", pew_run_id: RUN_A, pane: "w1:p1", session: SESSION_A, candidate: head, summary: "master accepted", checks: ["unit=PASS"], required_checks: ["unit"], evidence_binding: closeBinding, usage: { agent_launches: 1 } });
  assert.ok(res.ok, `closure failed: ${res.error}`);
  assert.equal(res.entry.state, "CLOSED", `expected CLOSED, got ${JSON.stringify(res.entry)}`);
  rec = readRec(mailDir, fileName);
  assert.equal(rec.state, "CLOSED"); assert.equal(rec.lifecycle, "closed");
  record("verifier+closure(CLOSED)", res.ms, `state=${rec.state} candidate=${String(rec.candidate).slice(0, 8)}`);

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
  assert.match(String(neg.error ?? ""), /role stamp mismatch|assertE3Join/, `refusal must be caused by the stripped role stamp, got: ${neg.error}`);
  assert.notEqual(negRec.state, "CLOSED");
  assert.equal(afterNeg, before, "negative case must leave the record unchanged when refused");
  record("negative-stripped-provenance", neg.ms || Math.round(performance.now() - negT), `refused=${!neg.ok} state=${negRec.state} unchanged=${afterNeg === before} cause=role-stamp-mismatch err=${String(neg.error ?? "").split("\n")[0].slice(0, 120)}`);

  // ORCH-08 rendering surface: pure function exists (execution-graph report).
  const renderT0 = performance.now();
  const graphMod = await import(pathToFileURL(join(packed, "skills/pi-herdr-orchestrator/scripts/execution-graph.mjs")).href);
  const report2 = graphMod.buildExecutionReport({ mailbox: [rec], now: new Date().toISOString() });
  assert.ok(report2.summary.nodes >= 1 && report2.schema.includes("execution-report"));
  record("orch08-render(pure)", Math.round(performance.now() - renderT0), `nodes=${report2.summary.nodes} (live TUI smoke: NOT RUN, needs a live session)`);

  console.info(`E2E TOTAL wall=${Math.round(performance.now() - tAll)}ms launches=${launches} scenarios=${results.length}`);
  console.info(`E2E PASS all scenarios green (packed artifact)`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
