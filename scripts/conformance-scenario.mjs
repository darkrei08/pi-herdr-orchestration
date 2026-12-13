#!/usr/bin/env node
// IMP-11 (#337): disposable-repo end-to-end conformance scenario.
// Stages run against a throwaway fixture git repo under os.tmpdir (no
// network, no publication, no production config). REAL stages execute
// real commands in the fixture. SIMULATED stages (labeled in code and
// in the report) run deterministic local fixture logic only; they never
// claim live agent, provider, CI-service or memory coverage.
// Exit 0 iff every stage PASS; otherwise nonzero naming the first
// failed stage. --broken-contract seeds a conflicting workflow-owner
// in the fixture so the bootstrap stage FAILS (negative path).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveRouting } from "../skills/pi-herdr-orchestrator/scripts/routing-templates.mjs";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const NPM = process.platform === "win32" ? "npm.cmd" : "npm";
const SKILL_NAME = "pi-herdr-orchestrator";

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8" });
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function git(cwd, args) {
  const result = run("git", args, cwd);
  if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed (exit ${result.status}): ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// Merge eligibility: eligible iff every prior stage PASS and the
// independent-review receipt is bound to the current candidate SHA.
export function isMergeEligible(priorResults, receiptSha, candidateSha) {
  if (!Array.isArray(priorResults) || priorResults.length === 0) return false;
  if (!priorResults.every((entry) => entry.status === "PASS")) return false;
  return Boolean(receiptSha) && receiptSha === candidateSha;
}

function detailOf(error) {
  return String(error?.message ?? error).split("\n")[0].slice(0, 300);
}

function seedFixture(fixture, brokenContract) {
  mkdirSync(fixture, { recursive: true });
  git(fixture, ["init", "-q", "-b", "main"]);
  git(fixture, ["config", "user.email", "conformance@example.com"]);
  git(fixture, ["config", "user.name", "Conformance"]);
  writeFileSync(join(fixture, "package.json"), `${JSON.stringify({ name: "conformance-fixture", version: "0.1.0", type: "module" }, null, 2)}\n`);
  writeFileSync(join(fixture, "file.txt"), "base\n");
  writeFileSync(join(fixture, "fixture.test.mjs"), [
    'import assert from "node:assert/strict";',
    'import { readFileSync } from "node:fs";',
    'import test from "node:test";',
    "",
    'test("fixture package", () => {',
    '  const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));',
    '  assert.equal(pkg.name, "conformance-fixture");',
    "  assert.equal(1 + 1, 2);",
    "});",
    "",
  ].join("\n"));
  // Minimal documented fixture seed for the bootstrap check: the repo
  // is on branch `main` (the script's baseline branch) with no
  // workflow-owner conflict, so a correct dry-run check completes.
  if (brokenContract) {
    mkdirSync(join(fixture, ".pi"), { recursive: true });
    writeFileSync(join(fixture, ".pi", "workflow-owner.json"), `${JSON.stringify({ workflowOwner: "other-owner" }, null, 2)}\n`);
  }
  git(fixture, ["add", "."]);
  git(fixture, ["commit", "-qm", "fixture base"]);
}

export const STAGES = [
  {
    name: "discovery",
    kind: "real",
    run(ctx) {
      const top = git(ctx.fixture, ["rev-parse", "--show-toplevel"]);
      // Windows: git prints long-name forward-slash paths (C:/Users/runneradmin/…)
      // while tmpdir() may carry the 8.3 short form (RUNNER~1) with backslashes,
      // and realpathSync does not always expand 8.3 on runners. Normalize both
      // (slashes, case on win32) and compare the fixture tail segments
      // (<conformance-fixture-XXXXXX>/repo): the random suffix makes it unique.
      const norm = (p) => {
        const s = String(p).replaceAll("\\", "/");
        return process.platform === "win32" ? s.toLowerCase() : s;
      };
      const tail = norm(ctx.fixture).split("/").filter(Boolean).slice(-2).join("/");
      check(norm(top).endsWith(`/${tail}`), `toplevel ${top} is not fixture ${ctx.fixture}`);
      return `toplevel=${top}`;
    },
  },
  {
    name: "bootstrap-check",
    kind: "real",
    run(ctx) {
      const script = join(REPO_ROOT, "skills/pi-herdr-orchestrator/scripts/init-repository.mjs");
      const result = run(process.execPath, [script, "--dir", ctx.fixture, "--name", "conformance-fixture-337"], ctx.fixture);
      const output = `${result.stdout}\n${result.stderr}`;
      // The real script exits 0 in dry-run even when blocked, so the
      // verdict is its printed result, not only the exit code.
      const blocked = /BLOCKED|Result: blocked|misconfigured|conflict/i.test(output);
      check(result.status === 0, `init-repository exit ${result.status}`);
      check(!blocked && output.includes("dry run complete"), "init-repository verdict is not 'dry run complete' for the seeded fixture state");
      return `exit=${result.status} verdict=dry-run-complete seeded=${ctx.brokenContract ? "conflicting-owner" : "main-clean"}`;
    },
  },
  {
    // simulated: local fixture evidence file + hash, no live research.
    name: "research",
    kind: "simulated",
    run(ctx) {
      const path = join(ctx.fixture, "research-evidence.md");
      writeFileSync(path, "# Fixture research evidence\nsecret=fixture\n");
      const hash = createHash("sha256").update(readFileSync(path)).digest("hex");
      check(existsSync(path) && readFileSync(path, "utf8").includes("secret=fixture"), "research evidence missing");
      return `evidence-sha256=${hash.slice(0, 16)}`;
    },
  },
  {
    // simulated: read-only lookup in the repo skill tree, no install.
    name: "skill-selection",
    kind: "simulated",
    run() {
      const path = join(REPO_ROOT, "skills", SKILL_NAME, "SKILL.md");
      check(existsSync(path), `skill ${SKILL_NAME} not found at skills/${SKILL_NAME}/SKILL.md`);
      return `skill=${SKILL_NAME} path=skills/${SKILL_NAME}/SKILL.md`;
    },
  },
  {
    // simulated: read-only routing-template resolution, no model call.
    name: "model-selection",
    kind: "simulated",
    run() {
      const template = resolveRouting("feature");
      check(template.id === "feature", `resolver returned ${template.id}, expected feature`);
      check(template.modelPolicy?.mode === "alias-or-capability", "model policy mode is not alias-or-capability");
      check(template.modelPolicy?.paidOverflow === "never", "model policy paidOverflow is not never");
      return `alias-route=${template.id} mode=${template.modelPolicy.mode}`;
    },
  },
  {
    // simulated: fixture ticket markdown only, no tracker write.
    name: "wayfinder-ticket",
    kind: "simulated",
    run(ctx) {
      const path = join(ctx.fixture, "ticket.md");
      writeFileSync(path, "# Fixture ticket\n\n## Acceptance criteria\n\n- fixture change committed\n- fixture tests pass\n");
      check(readFileSync(path, "utf8").includes("Acceptance criteria"), "ticket lacks acceptance criteria");
      return "ticket=ticket.md criteria=present";
    },
  },
  {
    // simulated: planned delegation recorded as fixture JSON only.
    name: "workflow-delegation",
    kind: "simulated",
    run(ctx) {
      const plan = { roles: ["developer", "tests-expert", "reviewer"] };
      const path = join(ctx.fixture, "delegation.json");
      writeFileSync(path, `${JSON.stringify(plan, null, 2)}\n`);
      const recorded = JSON.parse(readFileSync(path, "utf8"));
      check(recorded.roles[0] === "developer", "delegation must start with developer");
      check(recorded.roles.indexOf("reviewer") > recorded.roles.indexOf("developer"), "delegation reviewer must follow developer");
      return `roles=${recorded.roles.join("->")}`;
    },
  },
  {
    name: "worktree-isolation",
    kind: "real",
    run(ctx) {
      ctx.worktree = join(ctx.base, "worktree");
      git(ctx.fixture, ["worktree", "add", "-q", "-b", "conformance-337", ctx.worktree]);
      const wtBranch = git(ctx.worktree, ["branch", "--show-current"]);
      const mainBranch = git(ctx.fixture, ["branch", "--show-current"]);
      check(wtBranch === "conformance-337", `worktree branch ${wtBranch}`);
      check(mainBranch === "main", `main checkout branch ${mainBranch}`);
      check(git(ctx.worktree, ["rev-parse", "HEAD"]) === git(ctx.fixture, ["rev-parse", "HEAD"]), "worktree HEAD differs at creation");
      return `worktreeBranch=${wtBranch} mainBranch=${mainBranch}`;
    },
  },
  {
    name: "implementation",
    kind: "real",
    run(ctx) {
      const mainHead = git(ctx.fixture, ["rev-parse", "HEAD"]);
      writeFileSync(join(ctx.worktree, "file.txt"), "changed\n");
      git(ctx.worktree, ["add", "file.txt"]);
      git(ctx.worktree, ["commit", "-qm", "fixture change"]);
      ctx.candidateSha = git(ctx.worktree, ["rev-parse", "HEAD"]);
      check(ctx.candidateSha !== mainHead, "candidate SHA equals main HEAD");
      check(git(ctx.fixture, ["rev-parse", "HEAD"]) === mainHead, "main checkout moved during implementation");
      check(readFileSync(join(ctx.worktree, "file.txt"), "utf8") === "changed\n", "fixture change content mismatch");
      return `candidate=${ctx.candidateSha.slice(0, 12)}`;
    },
  },
  {
    name: "tests",
    kind: "real",
    run(ctx) {
      const result = run(process.execPath, ["--test", "fixture.test.mjs"], ctx.worktree);
      check(result.status === 0, `fixture tests exit ${result.status}: ${detailOf(new Error(result.stderr))}`);
      return "fixture.test.mjs pass";
    },
  },
  {
    // simulated: fixture receipt JSON keyed by candidate SHA; this does
    // not prove a live independent reviewer ran.
    name: "independent-review",
    kind: "simulated",
    run(ctx) {
      ctx.receipt = { candidate: ctx.candidateSha, verdict: "PASS" };
      const path = join(ctx.fixture, "review-receipt.json");
      writeFileSync(path, `${JSON.stringify(ctx.receipt, null, 2)}\n`);
      const recorded = JSON.parse(readFileSync(path, "utf8"));
      check(recorded.candidate === ctx.candidateSha, "receipt candidate mismatch");
      check(recorded.verdict === "PASS", "receipt verdict is not PASS");
      return `receipt-candidate=${recorded.candidate.slice(0, 12)}`;
    },
  },
  {
    // simulated: deterministic local gate predicate over the receipt.
    name: "gga",
    kind: "simulated",
    run(ctx) {
      check(ctx.receipt?.verdict === "PASS" && ctx.receipt?.candidate === ctx.candidateSha, "GGA gate predicate over receipt failed");
      return "gate=receipt-pass";
    },
  },
  {
    // simulated: deterministic local predicate over the receipt.
    name: "pr-agent",
    kind: "simulated",
    run(ctx) {
      check(ctx.receipt?.verdict === "PASS" && ctx.receipt?.candidate === ctx.candidateSha, "PR-Agent predicate over receipt failed");
      return "gate=receipt-pass";
    },
  },
  {
    // CI gate: same real fixture test run, labeled as the CI stage.
    name: "ci",
    kind: "real",
    run(ctx) {
      const result = run(process.execPath, ["--test", "fixture.test.mjs"], ctx.worktree);
      check(result.status === 0, `CI fixture tests exit ${result.status}`);
      return "ci-gate=fixture.test.mjs pass";
    },
  },
  {
    name: "merge-eligibility",
    kind: "real",
    run(ctx) {
      const eligible = isMergeEligible(ctx.results, ctx.receipt?.candidate, ctx.candidateSha);
      check(eligible, "not eligible: a prior stage failed or receipt SHA does not match candidate");
      return `eligible=true candidate=${ctx.candidateSha.slice(0, 12)}`;
    },
  },
  {
    // Release simulation only: pack --dry-run, never publish.
    name: "release-simulation",
    kind: "real",
    run(ctx) {
      const options = process.platform === "win32" ? { shell: true } : {};
      const result = spawnSync(NPM, ["pack", "--dry-run", "--json"], { cwd: ctx.worktree, encoding: "utf8", ...options });
      check(result.status === 0, `npm pack --dry-run exit ${result.status}: ${String(result.stderr ?? "").trim()}`);
      const start = Math.min(result.stdout.indexOf("["), result.stdout.indexOf("{"));
      const parsed = JSON.parse(result.stdout.slice(start));
      const entry = Array.isArray(parsed) ? parsed[0] : (parsed?.filename ? parsed : Object.values(parsed)[0]);
      const filename = entry?.filename;
      check(typeof filename === "string" && filename.endsWith(".tgz"), "pack dry-run JSON lacks tarball filename");
      return `tarball=${filename} publish=never`;
    },
  },
  {
    // simulated: fixture .ai/CONTEXT.md stub only. The aimem binary is
    // deliberately not invoked, so no real memory sync is claimed.
    name: "memory-sync",
    kind: "simulated",
    run(ctx) {
      const dir = join(ctx.fixture, ".ai");
      mkdirSync(dir, { recursive: true });
      const path = join(dir, "CONTEXT.md");
      writeFileSync(path, "# Fixture context\ncandidate=conformance-337\n");
      check(readFileSync(path, "utf8").includes("candidate=conformance-337"), "fixture context content mismatch");
      return "context=.ai/CONTEXT.md simulated=true";
    },
  },
];

export function runScenario({ root, keepFixture = false, brokenContract = false } = {}) {
  let parent = root ? resolve(root) : tmpdir();
  try { parent = realpathSync(parent); } catch {}
  mkdirSync(parent, { recursive: true });
  const base = mkdtempSync(join(parent, "conformance-fixture-"));
  const ctx = {
    base,
    fixture: join(base, "repo"),
    worktree: null,
    brokenContract,
    candidateSha: null,
    receipt: null,
    results: [],
  };
  try {
    seedFixture(ctx.fixture, brokenContract);
    for (const stage of STAGES) {
      let entry;
      try {
        entry = { name: stage.name, kind: stage.kind, status: "PASS", detail: stage.run(ctx) };
      } catch (error) {
        entry = { name: stage.name, kind: stage.kind, status: "FAIL", detail: detailOf(error) };
      }
      ctx.results.push(entry);
    }
    const firstFailed = ctx.results.find((entry) => entry.status !== "PASS") ?? null;
    return { results: ctx.results, fixture: ctx.fixture, base, firstFailed };
  } finally {
    if (!keepFixture) rmSync(base, { recursive: true, force: true });
  }
}

function parseArgs(argv) {
  const options = { json: false, keepFixture: false, brokenContract: process.env.CONFORMANCE_BROKEN_CONTRACT === "1", root: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") options.json = true;
    else if (arg === "--keep-fixture") options.keepFixture = true;
    else if (arg === "--broken-contract") options.brokenContract = true;
    else if (arg === "--root") {
      index += 1;
      options.root = argv[index];
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write("Usage: node scripts/conformance-scenario.mjs [--json] [--keep-fixture] [--broken-contract] [--root <dir>]\n");
      process.exit(0);
    } else {
      process.stderr.write(`conformance: unknown argument ${arg}\n`);
      process.exit(2);
    }
  }
  return options;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseArgs(process.argv.slice(2));
  const { results, fixture, firstFailed } = runScenario(options);
  if (options.keepFixture) process.stderr.write(`fixture: ${fixture}\n`);
  if (options.json) {
    process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
  } else {
    for (const entry of results) process.stdout.write(`${entry.status} ${entry.kind} ${entry.name} - ${entry.detail}\n`);
  }
  if (firstFailed) {
    process.stderr.write(`conformance: FAILED stage ${firstFailed.name}: ${firstFailed.detail}\n`);
    process.exit(1);
  }
  process.exit(0);
}
