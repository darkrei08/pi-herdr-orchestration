import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { classifyRelease } from "./release-classify.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, "pi-harness-governance.mjs");

function git(cwd, args) {
  const result = spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=T", ...args], { cwd, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function makeRepo(t) {
  const dir = mkdtempSync(join(tmpdir(), "pi-harness-governance-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  git(dir, ["init", "-b", "main", "-q"]);
  writeFileSync(join(dir, "package.json"), `${JSON.stringify({
    name: "fixture-pkg",
    version: "1.2.3",
    scripts: { lint: "node scripts/lint.mjs", test: "node scripts/test-all.mjs", "review:gate": "node scripts/gga-gate.mjs" },
  }, null, 2)}\n`);
  writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## [1.2.3] - 2026-01-01\n\n- init\n");
  git(dir, ["add", "-A"]);
  git(dir, ["commit", "-qm", "init"]);
  return dir;
}

function run(dir, args) {
  return spawnSync(process.execPath, [CLI, ...args, "--repo", dir], { encoding: "utf8" });
}

function jsonStdout(result) {
  return JSON.parse(result.stdout);
}

test("status reports deterministic repo summary", (t) => {
  const dir = makeRepo(t);
  const result = run(dir, ["status"]);
  assert.equal(result.status, 0, result.stderr);
  const payload = jsonStdout(result);
  assert.equal(payload.command, "status");
  assert.equal(payload.repo.branch, "main");
  assert.match(payload.repo.head, /^[0-9a-f]{40}$/);
  assert.equal(payload.repo.dirty, false);
  assert.equal(payload.repo.version, "1.2.3");
  assert.equal(payload.repo.name, "fixture-pkg");
});

test("doctor passes on a complete fixture and fails without baseline", (t) => {
  const okDir = makeRepo(t);
  mkdirSync(join(okDir, "scripts"), { recursive: true });
  writeFileSync(join(okDir, "scripts", "test-count-baseline.json"), "{\"tests\":1}\n");
  const ok = run(okDir, ["doctor"]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(jsonStdout(ok).checks.every((c) => c.status === "pass"));

  const badDir = makeRepo(t);
  const bad = run(badDir, ["doctor"]);
  assert.equal(bad.status, 1);
  assert.ok(jsonStdout(bad).checks.some((c) => c.check === "baseline-file" && c.status === "fail"));
});

test("release verify passes on matching tag and fails on mismatch", (t) => {
  const dir = makeRepo(t);
  git(dir, ["tag", "v1.2.3"]);
  git(dir, ["tag", "v9.9.9"]);
  const ok = run(dir, ["release", "verify", "v1.2.3"]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(jsonStdout(ok).checks.every((c) => c.status === "pass"));

  const bad = run(dir, ["release", "verify", "v9.9.9"]);
  assert.equal(bad.status, 1);
  assert.ok(jsonStdout(bad).checks.some((c) => c.check === "version-tag-match" && c.status === "fail"));
});

test("release verify defaults tag to package version and fails when that tag is missing", (t) => {
  const dir = makeRepo(t);
  const result = run(dir, ["release", "verify"]);
  assert.equal(result.status, 1, result.stderr);
  const payload = jsonStdout(result);
  assert.equal(payload.tag, "v1.2.3");
  assert.equal(payload.ok, false);
  assert.ok(payload.checks.some((c) => c.check === "tag-peeled-equals-head" && c.status === "fail"));
});

test("release verify resolves only refs/tags: branch named like tag fails, bare version is usage", (t) => {
  const dir = makeRepo(t);
  git(dir, ["checkout", "-qb", "v1.2.3"]);
  const branched = run(dir, ["release", "verify", "v1.2.3"]);
  assert.equal(branched.status, 1, branched.stderr);
  assert.ok(jsonStdout(branched).checks.some((c) => c.check === "tag-peeled-equals-head" && c.status === "fail"));

  const bare = run(dir, ["release", "verify", "1.2.3"]);
  assert.equal(bare.status, 2, bare.stdout);
  assert.equal(JSON.parse(bare.stderr).error, "usage");
  const bareFlag = run(dir, ["release", "verify", "--tag", "1.2.3"]);
  assert.equal(bareFlag.status, 2, bareFlag.stdout);
  assert.equal(JSON.parse(bareFlag.stderr).error, "usage");
});

test("release verify unknown checks fail unless --allow-unknown", (t) => {
  const dir = makeRepo(t);
  writeFileSync(join(dir, "package.json"), `${JSON.stringify({ name: "fixture-pkg" }, null, 2)}\n`);
  const blocked = run(dir, ["release", "verify"]);
  assert.equal(blocked.status, 1);
  assert.equal(jsonStdout(blocked).ok, false);
  assert.ok(jsonStdout(blocked).checks.some((c) => c.status === "unknown"));
  const allowed = run(dir, ["release", "verify", "--allow-unknown"]);
  assert.equal(allowed.status, 0, allowed.stderr);
  assert.equal(jsonStdout(allowed).ok, true);
});

test("unknown command is structured unavailable with exit 3", (t) => {
  const dir = makeRepo(t);
  const result = run(dir, ["nope"]);
  assert.equal(result.status, 3);
  const payload = JSON.parse(result.stderr);
  assert.equal(payload.error, "unavailable");
  assert.equal(payload.command, "nope");
});

test("companion plan without inputs surfaces structured blocked payload", (t) => {
  const dir = makeRepo(t);
  const result = run(dir, ["companion", "plan"]);
  assert.equal(result.status, 2);
  const payload = jsonStdout(result);
  assert.equal(payload.status, "BLOCKED");
  assert.match(payload.reason, /prior-requests/);
});

test("frontier without source is UNKNOWN exit 3, with injected tickets lists frontier", (t) => {
  const dir = makeRepo(t);
  const missing = run(dir, ["frontier"]);
  assert.equal(missing.status, 3);
  assert.equal(jsonStdout(missing).status, "UNKNOWN");

  writeFileSync(join(dir, "tickets.json"), JSON.stringify([{ number: 7, title: "x", state: "OPEN", assignees: [] }]));
  const ok = run(dir, ["frontier", "--tickets", "tickets.json"]);
  assert.equal(ok.status, 0, ok.stderr);
  assert.deepEqual(jsonStdout(ok).frontier.map((e) => e.number), [7]);
});

test("gates and reconcile are read-only state reports", (t) => {
  const dir = makeRepo(t);
  const gates = run(dir, ["gates"]);
  assert.equal(gates.status, 0, gates.stderr);
  assert.equal(jsonStdout(gates).command, "gates");
  const rec = run(dir, ["reconcile"]);
  assert.equal(rec.status, 0, rec.stderr);
  const payload = jsonStdout(rec);
  assert.equal(payload.fetched, false);
  assert.ok(payload.refs);
});

test("companion --repo maps to --root unless caller passed --root", (t) => {
  const dir = makeRepo(t);
  const mapped = run(dir, ["companion", "status", "--existing-status", "none"]);
  assert.equal(jsonStdout(mapped).identity.root, realpathSync(dir));
  const other = mkdtempSync(join(tmpdir(), "pi-harness-governance-root-"));
  t.after(() => rmSync(other, { recursive: true, force: true }));
  const explicit = run(dir, ["companion", "status", "--existing-status", "none", "--root", other]);
  assert.equal(jsonStdout(explicit).identity.root, realpathSync(other));
});

test("release status and pending offline report classifier state verbatim", (t) => {
  const dir = makeRepo(t);
  const expected = classifyRelease({ mode: "direct", viewExit: null });
  const status = run(dir, ["release", "status"]);
  assert.equal(status.status, 0, status.stderr);
  assert.deepEqual(jsonStdout(status).classification, expected);
  git(dir, ["tag", "v1.2.3"]);
  const pending = run(dir, ["release", "pending"]);
  assert.equal(pending.status, 0, pending.stderr);
  assert.equal(jsonStdout(pending).pending.length, 1);
  assert.equal(jsonStdout(pending).pending[0].state, expected.state);
  assert.equal(jsonStdout(pending).pending[0].reason, expected.reason);
});

test("companion strict usage: global flags after verb and dangling flags are usage exit 2", (t) => {
  const dir = makeRepo(t);
  for (const args of [
    ["companion", "status", "--tag", "x"],
    ["companion", "status", "--allow-unknown"],
    ["companion", "status", "--registry"],
    ["companion", "status", "--existing-status"],
    ["companion", "status", "--existing-status", "none", "--root"],
  ]) {
    const result = run(dir, args);
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stdout} ${result.stderr}`);
    assert.equal(JSON.parse(result.stderr).error, "usage");
  }
});

test("unknown flags and extra positionals are usage errors exit 2", (t) => {
  const dir = makeRepo(t);
  for (const args of [["status", "--bogus"], ["status", "extra"], ["release", "status", "extra"], ["companion", "status", "--existing-status", "none", "--bogus", "x"], ["companion", "status", "stray"]]) {
    const result = run(dir, args);
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stdout} ${result.stderr}`);
    assert.equal(JSON.parse(result.stderr).error, "usage");
  }
});

test("missing --tarball is structured unavailable exit 3", (t) => {
  const dir = makeRepo(t);
  const result = run(dir, ["release", "status", "--tarball", "nope.tgz"]);
  assert.equal(result.status, 3);
  const payload = JSON.parse(result.stderr);
  assert.equal(payload.error, "unavailable");
  assert.match(payload.message, /nope\.tgz/);
});

test("events lists the governance catalog as JSON exit 0", (t) => {
  const dir = makeRepo(t);
  const result = run(dir, ["events"]);
  assert.equal(result.status, 0, result.stderr);
  const payload = jsonStdout(result);
  assert.equal(payload.command, "events");
  assert.equal(payload.schema, "governance-events/1");
  assert.equal(payload.events.length, 12);
  assert.equal(new Set(payload.events.map((event) => event.name)).size, 12);
  assert.equal(payload.events[0].name, "governance.ticket.opened");
  assert.ok(payload.events.every((event) => event.eligibleActors.includes(event.owner)));
});

test("events validate exits 0 for a valid event and 1 for an invalid event", (t) => {
  const dir = makeRepo(t);
  writeFileSync(join(dir, "valid-event.json"), `${JSON.stringify({ name: "governance.ticket.opened", actor: "master", evidence: { ticketRef: "#42" } })}\n`);
  const valid = run(dir, ["events", "validate", "valid-event.json"]);
  assert.equal(valid.status, 0, valid.stderr);
  assert.deepEqual(jsonStdout(valid), { command: "events validate", valid: true, errors: [] });

  writeFileSync(join(dir, "invalid-event.json"), `${JSON.stringify({ name: "governance.nope", actor: "master", evidence: {} })}\n`);
  const invalid = run(dir, ["events", "validate", "invalid-event.json"]);
  assert.equal(invalid.status, 1, invalid.stderr);
  const payload = jsonStdout(invalid);
  assert.equal(payload.valid, false);
  assert.ok(payload.errors.includes("UNKNOWN_EVENT"));
});

test("events validate usage and parse errors exit 2", (t) => {
  const dir = makeRepo(t);
  for (const args of [["events", "validate"], ["events", "validate", "missing.json"], ["events", "bogus"]]) {
    const result = run(dir, args);
    assert.equal(result.status, 2, `${args.join(" ")}: ${result.stdout} ${result.stderr}`);
    assert.equal(JSON.parse(result.stderr).error, "usage");
  }
  writeFileSync(join(dir, "broken.json"), "not json\n");
  const broken = run(dir, ["events", "validate", "broken.json"]);
  assert.equal(broken.status, 2);
  assert.equal(JSON.parse(broken.stderr).error, "usage");
});

test("usage error exits 2 with JSON on stderr", (t) => {
  const dir = makeRepo(t);
  const result = spawnSync(process.execPath, [CLI, "release", "verify", "a", "b", "--repo", dir], { encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stderr).error, "usage");
});
