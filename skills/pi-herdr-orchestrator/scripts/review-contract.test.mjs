import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolveTicketSupervision, thinkingLevel } from "./resolve-ticket-supervision.mjs";
import { buildReviewScope, changedPathsBetween, estimateTokens, fullCandidateCoverage, verifyFinding, verifyFindings } from "./review-contract.mjs";

const protocol = readFileSync(new URL("../references/state-protocol.md", import.meta.url), "utf8");

test("state protocol documents the portable reviewer-profile digest", () => {
  assert.match(protocol, /recomputes the configuration digest from candidate `AGENTS\.md` and the tracked `skills\/pi-herdr-orchestrator\/reviewer-profile\.gga`/);
  assert.match(protocol, /machine-local `\.gga` bytes are intentionally excluded/);
  assert.doesNotMatch(protocol, /candidate `AGENTS\.md` plus the current project `\.gga` bytes/);
});

function readJson(relativePath) {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8"));
}

test("ticket supervision config references pi-ext-roles aliases without duplicating models", () => {
  const config = readJson("../config/ticket-supervision.json");
  assert.equal(config.schema, "pi-herdr-orchestration/ticket-supervision/v1");
  assert.equal(config.aliasSource, "pi-ext-roles.modelAliases");
  assert.notEqual(config.producer.role, config.supervisor.role);
  assert.notEqual(config.producer.alias, config.supervisor.alias);
  assert.doesNotMatch(JSON.stringify(config), /opencode-go|cliproxyapi|deepseek|gemini|claude/);
  assert.equal(thinkingLevel("provider/model:high"), "high");
  assert.equal(thinkingLevel("provider/model"), null);
});

test("ticket supervision resolves roles from pi-ext-roles settings and blocks identical models", () => {
  const dir = mkdtempSync(join(tmpdir(), "ticket-supervision-"));
  const configPath = join(dir, "config.json");
  const settingsPath = join(dir, "settings.json");
  const config = {
    schema: "pi-herdr-orchestration/ticket-supervision/v1",
    aliasSource: "pi-ext-roles.modelAliases",
    producer: { role: "developer", alias: "developer-model" },
    supervisor: { role: "reviewer", alias: "reviewer-model" },
  };

  try {
    writeFileSync(configPath, JSON.stringify(config));
    writeFileSync(settingsPath, JSON.stringify({
      modelAliases: {
        "developer-model": "opencode-go/deepseek-v4.1-flash:high",
        "reviewer-model": "cliproxyapi/gemini-4-hydrogen-xhigh",
      },
    }));

    const resolved = resolveTicketSupervision(configPath, settingsPath);
    assert.equal(resolved.producer.model, "opencode-go/deepseek-v4.1-flash:high");
    assert.equal(resolved.producer.effort, "high");
    assert.equal(resolved.supervisor.model, "cliproxyapi/gemini-4-hydrogen-xhigh");
    assert.equal(resolved.supervisor.effort, null);
    assert.notEqual(resolved.producer.model, resolved.supervisor.model);

    writeFileSync(settingsPath, JSON.stringify({
      modelAliases: {
        "developer-model": "shared/model:high",
        "reviewer-model": "shared/model:high",
      },
    }));
    assert.throws(() => resolveTicketSupervision(configPath, settingsPath), /TICKET_SUPERVISION_NOT_DISTINCT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ticket supervision blocks partial alias targets that share a model or effort", () => {
  const dir = mkdtempSync(join(tmpdir(), "ticket-supervision-distinct-"));
  const configPath = join(dir, "config.json");
  const settingsPath = join(dir, "settings.json");
  const config = {
    schema: "pi-herdr-orchestration/ticket-supervision/v1",
    aliasSource: "pi-ext-roles.modelAliases",
    producer: { role: "developer", alias: "developer-model" },
    supervisor: { role: "reviewer", alias: "reviewer-model" },
  };
  writeFileSync(configPath, JSON.stringify(config));

  const cases = [
    {
      name: "same physical model with different effort",
      aliases: {
        "developer-model": "shared/model:high",
        "reviewer-model": "shared/model:low",
      },
    },
    {
      name: "different physical models with the same effort",
      aliases: {
        "developer-model": "provider/a:high",
        "reviewer-model": "provider/b:high",
      },
    },
  ];

  try {
    for (const { aliases } of cases) {
      writeFileSync(settingsPath, JSON.stringify({ modelAliases: aliases }));
      assert.throws(
        () => resolveTicketSupervision(configPath, settingsPath),
        /TICKET_SUPERVISION_NOT_DISTINCT/,
      );
    }

    writeFileSync(configPath, JSON.stringify({
      ...config,
      supervisor: { role: "reviewer", alias: "developer-model" },
    }));
    writeFileSync(settingsPath, JSON.stringify({
      "modelAliases": { "developer-model": "provider/a:high" },
    }));
    assert.throws(() => resolveTicketSupervision(configPath, settingsPath), /TICKET_SUPERVISION_NOT_DISTINCT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("flow phases place supervise between spec and implement", () => {
  const phases = readJson("../../../scripts/flow-phases.json");
  const ids = phases.phases.map((phase) => phase.id);
  assert.equal(ids[ids.indexOf("spec") + 1], "supervise");
  assert.equal(ids[ids.indexOf("supervise") + 1], "implement");
});

test("reviewer profile points at the supervisor alias", () => {
  const profile = readFileSync(new URL("../reviewer-profile.gga", import.meta.url), "utf8");
  assert.match(profile, /^PROVIDER="kilo:reviewer-model"$/m);
});

test("ticket supervision resolves the default settings from HOME", () => {
  const dir = mkdtempSync(join(tmpdir(), "ticket-supervision-home-"));
  const home = join(dir, "home");
  const settingsPath = join(home, ".pi", "agent", "pi-ext-roles", "settings.json");
  const configPath = join(dir, "config.json");
  mkdirSync(dirname(settingsPath), { recursive: true });
  writeFileSync(configPath, JSON.stringify({
    schema: "pi-herdr-orchestration/ticket-supervision/v1",
    aliasSource: "pi-ext-roles.modelAliases",
    producer: { role: "developer", alias: "producer-model" },
    supervisor: { role: "reviewer", alias: "supervisor-model" },
  }));
  writeFileSync(settingsPath, JSON.stringify({
    modelAliases: { "producer-model": "provider/a:high", "supervisor-model": "provider/b" },
  }));
  const resolverPath = fileURLToPath(new URL("./resolve-ticket-supervision.mjs", import.meta.url));

  try {
    const result = spawnSync(process.execPath, [resolverPath, configPath], {
      cwd: dir,
      env: { ...process.env, HOME: home, USERPROFILE: home },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    const resolved = JSON.parse(result.stdout);
    assert.equal(resolved.producer.alias, "producer-model");
    assert.equal(resolved.supervisor.alias, "supervisor-model");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("role configuration delegates to pi-ext-roles without duplicate definitions", () => {
  const routing = readFileSync(new URL("../references/routing.md", import.meta.url), "utf8");
  const readme = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");
  const stateProtocol = readFileSync(new URL("../references/state-protocol.md", import.meta.url), "utf8");
  assert.doesNotMatch(routing, /Canonical PiWorkflow role-to-model matrix/);
  assert.doesNotMatch(routing, /\| `developer` \| `cliproxyapi\//);
  assert.doesNotMatch(routing, /\| `reviewer` \| `cliproxyapi\//);
  assert.match(routing, /pi-ext-roles/);
  assert.match(routing, /pi-role --identify/);
  assert.doesNotMatch(readme, /"role": "implementer"/);
  assert.doesNotMatch(stateProtocol, /"role": "implementer"/);
});

function makeScopeRepo({ files = {}, profile = "" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "orch-review-scope-"));
  const git = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
  git(["init", "-b", "main"]);
  git(["config", "user.email", "test@example.invalid"]);
  git(["config", "user.name", "Test"]);
  mkdirSync(join(root, "skills", "pi-herdr-orchestrator"), { recursive: true });
  writeFileSync(join(root, "AGENTS.md"), "# Review rules\n\n- Be deterministic\n");
  writeFileSync(join(root, "skills/pi-herdr-orchestrator/reviewer-profile.gga"), profile);
  git(["add", "."]);
  git(["commit", "-m", "config"]);
  for (const [path, content] of Object.entries(files)) {
    const dir = dirname(path);
    if (dir !== ".") mkdirSync(join(root, dir), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  git(["add", "."]);
  git(["commit", "-m", "candidate"]);
  return { root, candidate: git(["rev-parse", "HEAD"]).stdout.trim() };
}

test("review scope groups changed files deterministically within a maximum files-per-group", () => {
  const { root, candidate } = makeScopeRepo({
    files: {
      "a.mjs": "export const a = 1;\n",
      "b.mjs": "export const b = 2;\n",
      "c.mjs": "export const c = 3;\n",
    },
    profile: 'RULES_FILE="AGENTS.md"\nMAX_FILES_PER_GROUP="2"\nTOKEN_BUDGET="100000"\n',
  });
  try {
    const scope = buildReviewScope({ root, candidate });
    assert.equal(scope.schema, "pi-herdr-orchestration/review-scope/v1");
    assert.equal(scope.groups.length, 2);
    assert.deepEqual(scope.groups.map((group) => group.files.map((file) => file.path)), [
      ["a.mjs", "b.mjs"],
      ["c.mjs"],
    ]);
    assert.ok(scope.groups.every((group) => group.files.length <= 2));
    assert.ok(scope.groups.every((group) => group.files_count === group.files.length));
    assert.ok(scope.groups.every((group) => group.files.every((file) => file.rules_sha256 === scope.rules.sha256)));
    assert.match(scope.scope_digest, /^[0-9a-f]{64}$/);
    assert.equal(buildReviewScope({ root, candidate }).scope_digest, scope.scope_digest);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("review scope splits groups on the token budget even when the file count allows one group", () => {
  const files = {
    "a.mjs": "export const a = 1;\n",
    "b.mjs": "export const b = 2;\n",
    "c.mjs": "export const c = 3;\n",
  };
  const perFileTokens = estimateTokens(files["a.mjs"]);
  const { root, candidate } = makeScopeRepo({
    files,
    profile: `RULES_FILE="AGENTS.md"\nMAX_FILES_PER_GROUP="100"\nTOKEN_BUDGET="${perFileTokens}"\n`,
  });
  try {
    const scope = buildReviewScope({ root, candidate });
    assert.equal(scope.groups.length, 3);
    assert.ok(scope.groups.every((group) => group.files.length === 1));
    assert.ok(scope.groups.every((group) => group.tokens <= perFileTokens));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("review scope digest binds the candidate tree and its rules", () => {
  const { root } = makeScopeRepo({ files: { "a.mjs": "export const a = 1;\n" } });
  const git = (args) => spawnSync("git", args, { cwd: root, encoding: "utf8" });
  try {
    const first = buildReviewScope({ root, candidate: git(["rev-parse", "HEAD"]).stdout.trim() });
    writeFileSync(join(root, "a.mjs"), "export const a = 2;\n");
    git(["add", "a.mjs"]);
    git(["commit", "-m", "change code"]);
    const second = buildReviewScope({ root, candidate: git(["rev-parse", "HEAD"]).stdout.trim() });
    assert.notEqual(second.scope_digest, first.scope_digest);

    writeFileSync(join(root, "AGENTS.md"), "# Review rules\n\n- New rule\n");
    git(["add", "AGENTS.md"]);
    git(["commit", "-m", "change rules"]);
    const third = buildReviewScope({ root, candidate: git(["rev-parse", "HEAD"]).stdout.trim() });
    assert.notEqual(third.scope_digest, second.scope_digest);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("findings are verified byte-for-byte against the candidate tree, rejecting mismatches and ambiguity", () => {
  const { root, candidate } = makeScopeRepo({ files: { "code.mjs": "one\ntwo\nthree\n" } });
  try {
    assert.equal(verifyFinding(root, candidate, { path: "code.mjs", start_line: 2, end_line: 2, snippet: "two" }).status, "verified");
    assert.equal(verifyFindings(root, candidate, [{ path: "code.mjs", start_line: 1, end_line: 3, snippet: "one\ntwo\nthree" }]).status, "verified");

    const mismatch = verifyFinding(root, candidate, { path: "code.mjs", start_line: 2, end_line: 2, snippet: "TWO" });
    assert.equal(mismatch.status, "blocked");
    assert.match(mismatch.reason, /does not match/);

    const ambiguous = verifyFinding(root, candidate, { path: "code.mjs", start_line: 1, end_line: 2, snippet: "one" });
    assert.equal(ambiguous.status, "blocked");
    assert.match(ambiguous.reason, /ambiguous/);

    assert.equal(verifyFinding(root, candidate, { path: "code.mjs", start_line: 1, end_line: 1, snippet: "" }).status, "blocked");
    assert.equal(verifyFinding(root, candidate, { path: "missing.mjs", start_line: 1, end_line: 1, snippet: "x" }).status, "blocked");
    assert.equal(verifyFinding(root, candidate, { path: "code.mjs", start_line: 4, end_line: 4, snippet: "x" }).status, "blocked");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// #360 residual (b): wrong/non-ancestor baseCommit fails closed even
// when the supplied reviewed set would cover the candidate diff.
test("#360 residual (b): fullCandidateCoverage rejects non-ancestor and unknown baseCommit fail-closed", () => {
  const root = mkdtempSync(join(tmpdir(), "orch-360-nonancestor-"));
  const git = (args) => {
    const r = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  try {
    git(["init", "-q", "-b", "main"]);
    git(["config", "user.email", "test@example.com"]);
    git(["config", "user.name", "Test"]);
    writeFileSync(join(root, "seed.txt"), "seed\n");
    git(["add", "."]);
    git(["commit", "-qm", "base"]);
    const base = git(["rev-parse", "HEAD"]);
    writeFileSync(join(root, "commit1.txt"), "one\n");
    git(["add", "."]);
    git(["commit", "-qm", "commit1"]);
    writeFileSync(join(root, "commit2.txt"), "two\n");
    git(["add", "."]);
    git(["commit", "-qm", "commit2"]);
    const candidate = git(["rev-parse", "HEAD"]);
    // Divergent commit: shares the base, but is not an ancestor of candidate.
    git(["checkout", "-q", "-b", "divergent", base]);
    writeFileSync(join(root, "other.txt"), "other\n");
    git(["add", "."]);
    git(["commit", "-qm", "divergent"]);
    const divergent = git(["rev-parse", "HEAD"]);
    // Descendant of candidate: also not an ancestor of candidate.
    git(["checkout", "-q", "main"]);
    writeFileSync(join(root, "later.txt"), "later\n");
    git(["add", "."]);
    git(["commit", "-qm", "later"]);
    const descendant = git(["rev-parse", "HEAD"]);
    const reviewedPaths = ["commit1.txt", "commit2.txt", "other.txt", "later.txt", "seed.txt"];
    for (const badBase of [divergent, descendant, "0".repeat(40)]) {
      assert.equal(changedPathsBetween(root, badBase, candidate), null);
      const blocked = fullCandidateCoverage({ baseCommit: badBase, candidate, dir: root, reviewedPaths });
      assert.equal(blocked.status, "blocked", badBase);
      assert.match(blocked.reason, /ancestor/);
    }
    // Control: the true ancestor base with full coverage verifies.
    const ok = fullCandidateCoverage({ baseCommit: base, candidate, dir: root, reviewedPaths: ["commit1.txt", "commit2.txt"] });
    assert.equal(ok.status, "verified", ok.reason);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("review-contract CLI emits a bounded, hashed scope artifact", () => {
  const { root, candidate } = makeScopeRepo({ files: { "a.mjs": "export const a = 1;\n" } });
  try {
    const script = fileURLToPath(new URL("./review-contract.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [script, "--candidate", candidate], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const scope = JSON.parse(result.stdout);
    assert.equal(scope.candidate, candidate);
    assert.match(scope.scope_digest, /^[0-9a-f]{64}$/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
