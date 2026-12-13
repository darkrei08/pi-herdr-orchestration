import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseEngramIdentity, createMailboxSupervisor, storeEvidence, validateEvidenceBinding, verifyBindingChain } from "./mailbox.mjs";
import { buildReviewScope } from "./review-contract.mjs";

const PROFILE_PATH = "skills/pi-herdr-orchestrator/reviewer-profile.gga";

//NOTE: D2 (#353) stub journal: completed reviewer run whose sole agent
//carries the reviewer session, so terminal READY reports join
//claim+session (worktreePath is the live cwd: tests chdir to the
//candidate repo before reporting).
const PEW_RUN = "run-pew-reviewer";
const PEW_SESSION = "sess-reviewer";
const pewStubReader = ({ runId }) => runId === PEW_RUN ? {
  id: PEW_RUN,
  state: "completed",
  parentRunId: "run-pew-parent",
  budget: { tokens: { soft: 100000, hard: 200000 }, agentLaunches: { hard: 32 } },
  budgetVersion: 1,
  worktrees: [{ path: process.cwd(), branch: null }],
  agents: [{ id: `${PEW_RUN}:1`, name: "reviewer", label: "reviewer", state: "completed", parentId: null, structuralPath: [], model: { provider: "p", model: "m", thinking: "high" }, requestedModel: null, sessionId: PEW_SESSION, sessionIds: [PEW_SESSION] }],
  agentConfigurations: [{ label: "reviewer", settingsRole: "reviewer" }],
} : null;

const git = (cwd, args) => spawnSync("git", args, { cwd, encoding: "utf8" });
const cleanupScratch = (previousCwd, root, dir) => {
  process.chdir(previousCwd);
  rmSync(root, { recursive: true, force: true });
  rmSync(dir, { recursive: true, force: true });
};

function makeCandidateRepo() {
  const root = mkdtempSync(join(tmpdir(), "orch-review-profile-"));
  git(root, ["init", "-b", "main"]);
  git(root, ["config", "user.email", "test@example.invalid"]);
  git(root, ["config", "user.name", "Test"]);
  mkdirSync(join(root, "skills", "pi-herdr-orchestrator"), { recursive: true });
  writeFileSync(join(root, "AGENTS.md"), "# Review rules\n");
  writeFileSync(join(root, PROFILE_PATH), "PROVIDER=\"kilo:reviewer-model\"\nSTRICT_MODE=\"true\"\n");
  writeFileSync(join(root, "code.mjs"), "export const ok = true;\n");
  git(root, ["add", "."]);
  git(root, ["commit", "-m", "candidate"]);
  return { root, candidate: git(root, ["rev-parse", "HEAD"]).stdout.trim() };
}


// E8 fixture: store a reviewer-report artifact bound to this review.
const reviewerReportLink = (dir, review) => {
  const report = { task: review.task, run: review.run, candidate: review.candidate, provider: review.provider, status: review.status, output_digest: review.output_digest, scope_digest: review.scope_digest };
  const content = JSON.stringify(report);
  return { ...review, report_ref: storeEvidence(dir, content), report_digest: createHash("sha256").update(content).digest("hex") };
};

function makeReview(root, task, candidate, includeProfile) {
  const paths = ["AGENTS.md", PROFILE_PATH, "code.mjs"];
  const file_hashes = {};
  for (const path of paths) {
    const content = git(root, ["show", `${candidate}:${path}`]).stdout;
    file_hashes[path] = createHash("sha256").update(content).digest("hex");
  }
  const rules = git(root, ["show", `${candidate}:AGENTS.md`]).stdout;
  const digest = createHash("sha256").update("AGENTS.md\\0").update(rules);
  if (includeProfile) {
    const profile = git(root, ["show", `${candidate}:${PROFILE_PATH}`]).stdout;
    digest.update(`${PROFILE_PATH}\\0`).update(profile);
  }
  return {
    task,
    run: "run-test",
    candidate,
    provider: "gga",
    status: "PASS",
    version: "2.10.1",
    config_digest: digest.digest("hex"),
    output_digest: "0".repeat(64),
    file_hashes,
    deleted_files: [],
    scope_digest: buildReviewScope({ root, candidate }).scope_digest,
    findings: [],
  };
}

test("config digest binds the repository-tracked reviewer profile", () => {
  const { root, candidate } = makeCandidateRepo();
  const dir = mkdtempSync(join(tmpdir(), "orch-review-profile-evidence-"));
  const previousCwd = process.cwd();
  try {
    const task = "I#profile-digest";
    const review = makeReview(root, task, candidate, true);
    const reviewRef = storeEvidence(dir, JSON.stringify(review));
    const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: "engram:obs-profile-digest" };
    memory.receipt = storeEvidence(dir, JSON.stringify(memory));
    const binding = { task, run: "run-test", candidate, review: reviewerReportLink(dir, { ...review, ref: reviewRef }), memory };
    const options = {
      dir,
      run: "run-test",
      task,
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "Profile digest verified",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true,
    };
    process.chdir(root);
    const supervisorReport = createMailboxSupervisor({ providerVerifier: () => ({ status: "verified" }), pewRunReader: pewStubReader }).report;
    assert.equal(supervisorReport(options).state, "READY");

    const agentsOnly = makeReview(root, task, candidate, false);
    agentsOnly.ref = storeEvidence(dir, JSON.stringify(agentsOnly));
    Object.assign(agentsOnly, reviewerReportLink(dir, agentsOnly));
    assert.equal(supervisorReport({ ...options, evidence_binding: { ...binding, review: agentsOnly } }).state, "BLOCKED");
  } finally {
    cleanupScratch(previousCwd, root, dir);
  }
});

test("Engram content can carry the evidence identity", () => {
  assert.deepEqual(parseEngramIdentity(JSON.stringify({ task: "T", run: "R", candidate: "C" })), { task: "T", run: "R", candidate: "C" });
  assert.equal(parseEngramIdentity("plain note"), null);
});

test("binding chain compares the real digest at call sites", () => {
  const { root, candidate } = makeCandidateRepo();
  const dir = mkdtempSync(join(tmpdir(), "orch-binding-chain-"));
  const previousCwd = process.cwd();
  const task = "I#binding-chain";
  const expected = { task, run: "run-test", candidate };
  try {
    const review = makeReview(root, task, candidate, true);
    review.ref = storeEvidence(dir, JSON.stringify(review));
    const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: "engram:obs-binding-chain" };
    memory.receipt = storeEvidence(dir, JSON.stringify(memory));
    const binding = { task, run: "run-test", candidate, review: reviewerReportLink(dir, review), memory };
    process.chdir(root);

    assert.equal(verifyBindingChain(dir, binding, expected).status, "verified");

    const forged = { ...review, config_digest: "0".repeat(64) };
    forged.ref = storeEvidence(dir, JSON.stringify(forged));
    const forgedBinding = { ...binding, review: forged };
    assert.equal(validateEvidenceBinding(forgedBinding, expected).status, "verified");
    assert.equal(verifyBindingChain(dir, forgedBinding, expected).status, "blocked");
  } finally {
    cleanupScratch(previousCwd, root, dir);
  }
});

test("a passing review without a scope digest is blocked", () => {
  const { root, candidate } = makeCandidateRepo();
  const dir = mkdtempSync(join(tmpdir(), "orch-review-no-scope-"));
  const previousCwd = process.cwd();
  const task = "I#no-scope";
  try {
    const review = makeReview(root, task, candidate, true);
    delete review.scope_digest;
    review.ref = storeEvidence(dir, JSON.stringify(review));
    const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: "engram:obs-no-scope" };
    memory.receipt = storeEvidence(dir, JSON.stringify(memory));
    const binding = { task, run: "run-test", candidate, review: reviewerReportLink(dir, review), memory };
    process.chdir(root);
    assert.equal(validateEvidenceBinding(binding, { task, run: "run-test", candidate }).status, "blocked");
  } finally {
    cleanupScratch(previousCwd, root, dir);
  }
});

test("a review with a forged scope digest is blocked by the candidate tree", () => {
  const { root, candidate } = makeCandidateRepo();
  const dir = mkdtempSync(join(tmpdir(), "orch-review-forged-scope-"));
  const previousCwd = process.cwd();
  const task = "I#forged-scope";
  const expected = { task, run: "run-test", candidate };
  try {
    const review = makeReview(root, task, candidate, true);
    review.scope_digest = "0".repeat(64);
    review.ref = storeEvidence(dir, JSON.stringify(review));
    const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: "engram:obs-forged-scope" };
    memory.receipt = storeEvidence(dir, JSON.stringify(memory));
    const binding = { task, run: "run-test", candidate, review: reviewerReportLink(dir, review), memory };
    process.chdir(root);
    assert.equal(validateEvidenceBinding(binding, expected).status, "verified");
    assert.equal(verifyBindingChain(dir, binding, expected).status, "blocked");
  } finally {
    cleanupScratch(previousCwd, root, dir);
  }
});

test("review findings are position-verified against the candidate tree", () => {
  const { root, candidate } = makeCandidateRepo();
  const dir = mkdtempSync(join(tmpdir(), "orch-review-findings-"));
  const previousCwd = process.cwd();
  const task = "I#findings";
  const expected = { task, run: "run-test", candidate };
  const bindingFor = (findings) => {
    const review = makeReview(root, task, candidate, true);
    review.findings = findings;
    review.ref = storeEvidence(dir, JSON.stringify(review));
    const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: "engram:obs-findings" };
    memory.receipt = storeEvidence(dir, JSON.stringify(memory));
    return { task, run: "run-test", candidate, review: reviewerReportLink(dir, review), memory };
  };
  try {
    process.chdir(root);
    assert.equal(verifyBindingChain(dir, bindingFor([{ path: "code.mjs", start_line: 1, end_line: 1, snippet: "export const ok = true;" }]), expected).status, "verified");
    assert.equal(verifyBindingChain(dir, bindingFor([{ path: "code.mjs", start_line: 1, end_line: 1, snippet: "export const nope = false;" }]), expected).status, "blocked");
    assert.equal(verifyBindingChain(dir, bindingFor([{ path: "code.mjs", start_line: 1, end_line: 2, snippet: "export const ok = true;" }]), expected).status, "blocked");
  } finally {
    cleanupScratch(previousCwd, root, dir);
  }
});

test("the mailbox records the supplied scope digest in the persisted evidence binding", () => {
  const { root, candidate } = makeCandidateRepo();
  const dir = mkdtempSync(join(tmpdir(), "orch-review-scope-record-"));
  const previousCwd = process.cwd();
  const task = "I#scope-record";
  try {
    const review = makeReview(root, task, candidate, true);
    review.ref = storeEvidence(dir, JSON.stringify(review));
    const memory = { task, run: "run-test", candidate, provider: "engram", status: "PERSISTED", ref: "engram:obs-scope-record" };
    memory.receipt = storeEvidence(dir, JSON.stringify(memory));
    const binding = { task, run: "run-test", candidate, review: reviewerReportLink(dir, review), memory };
    process.chdir(root);
    const supervisorReport = createMailboxSupervisor({ providerVerifier: () => ({ status: "verified" }), pewRunReader: pewStubReader }).report;
    const entry = supervisorReport({
      dir,
      run: "run-test",
      task,
      pew_run_id: PEW_RUN,
      session: PEW_SESSION,
      candidate,
      state: "READY",
      summary: "scope digest recorded",
      checks: ["unit=PASS"],
      required_checks: ["unit"],
      evidence_binding: binding,
      silent: true,
      nonBlocking: true,
    });
    assert.equal(entry.state, "READY");
    const persisted = JSON.parse(readFileSync(join(dir, "I-scope-record.json"), "utf8"));
    assert.equal(persisted.evidence_binding.review.scope_digest, review.scope_digest);
  } finally {
    cleanupScratch(previousCwd, root, dir);
  }
});
