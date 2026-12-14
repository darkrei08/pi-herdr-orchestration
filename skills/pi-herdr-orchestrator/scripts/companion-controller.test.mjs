import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  canCloseSession,
  decideReuse,
  deriveIdentity,
  duplicateDecision,
  evaluatePlan,
  resolveModelGate,
  runCli,
  runReadOnlyCommand,
  validateCommand,
} from "./companion-controller.mjs";

const BASE = { repoSlug: "example", remote: "https://github.com/example/example.git", root: "/repo/example", leadPaneId: "pane-1" };

test("identity is collision-safe across repos with the same slug and lead pane", () => {
  const a = deriveIdentity(BASE);
  const b = deriveIdentity({ repoSlug: "example", remote: "https://github.com/other/example.git", root: "/repo/other", leadPaneId: "pane-1" });
  const c = deriveIdentity({ ...BASE, leadPaneId: "pane-2" });
  assert.notEqual(a.name, b.name);
  assert.notEqual(a.name, c.name);
  assert.match(a.name, /^companion-example-[0-9a-f]{12}$/);
  assert.notEqual(a.name, "companion");
  assert.notEqual(a.name, "companion-example");
  assert.deepEqual(deriveIdentity(BASE), a);
  //NOTE: a symlinked root that resolves to the same repository derives the same identity, so one Lead cannot spawn a second companion via a different path spelling.
  const linkBase = mkdtempSync(join(tmpdir(), "companion-root-"));
  const realRoot = join(linkBase, "real");
  mkdirSync(realRoot);
  const linkRoot = join(linkBase, "link");
  symlinkSync(realRoot, linkRoot);
  assert.equal(deriveIdentity({ ...BASE, root: linkRoot }).name, deriveIdentity({ ...BASE, root: realRoot }).name);
  //NOTE: without a remote the slug derives from the canonical root, so symlink and real path still collapse to one identity.
  assert.equal(deriveIdentity({ root: linkRoot, leadPaneId: "pane-1" }).name, deriveIdentity({ root: realRoot, leadPaneId: "pane-1" }).name);
  //NOTE: a caller-supplied repoSlug never forks the identity; two calls for the same repo+Lead with different slugs derive one companion.
  assert.equal(deriveIdentity({ ...BASE, repoSlug: "other-slug" }).name, a.name);
  //NOTE: an unresolvable root degrades to unknown-root (never the raw spelling), so evaluatePlan returns UNKNOWN exit 3 instead of OK for a workspace that cannot be proven.
  assert.equal(deriveIdentity({ ...BASE, root: "/nonexistent/companion-root-xyz" }).root, "unknown-root");
  //NOTE: a regular file is resolvable but is not a workspace root; it degrades to unknown-root like a nonexistent path.
  const fileRoot = join(linkBase, "afile");
  writeFileSync(fileRoot, "x");
  assert.equal(deriveIdentity({ ...BASE, root: fileRoot }).root, "unknown-root");
});

test("reuse decision table covers eligible, busy, stale, incompatible, operator-owned and none", () => {
  const identity = deriveIdentity(BASE);
  assert.equal(decideReuse(null, { identity }).decision, "launch");
  assert.equal(decideReuse({ state: "eligible", identityName: identity.name, owned: true }, { identity }).decision, "reuse");
  //NOTE: name match without proven ownership is never reused.
  assert.equal(decideReuse({ state: "eligible", identityName: identity.name }, { identity }).decision, "blocked");
  //NOTE: with no derived identity there is nothing to verify against, so even an owned eligible record is refused, never reused.
  assert.equal(decideReuse({ state: "eligible", identityName: identity.name, owned: true }, {}).decision, "blocked");
  assert.equal(decideReuse({ state: "eligible", owned: true }, {}).decision, "blocked");
  //NOTE: identity must be verified before busy/stale classification; a record with no identityName is never assumed to be the derived companion.
  assert.equal(decideReuse({ state: "busy" }, { identity }).decision, "blocked");
  assert.equal(decideReuse({ state: "busy", identityName: identity.name }, { identity }).decision, "busy");
  assert.equal(decideReuse({ state: "stale" }, { identity }).decision, "blocked");
  assert.equal(decideReuse({ state: "stale", identityName: identity.name }, { identity }).decision, "relaunch");
  assert.equal(decideReuse({ state: "eligible", identityName: identity.name, lastSeenAt: 0 }, { now: 10 ** 12, staleMs: 1000, identity }).state, "stale");
  assert.equal(decideReuse({ state: "incompatible", identityName: identity.name }, { identity }).decision, "blocked");
  //NOTE: incompatible wins over staleness: an old lastSeenAt must not turn an incompatible record into a relaunch.
  assert.equal(decideReuse({ state: "incompatible", identityName: identity.name, lastSeenAt: 0 }, { now: 10 ** 12, staleMs: 1000, identity }).decision, "blocked");
  assert.equal(decideReuse({ state: "eligible", incompatible: true, identityName: identity.name, lastSeenAt: 0 }, { now: 10 ** 12, staleMs: 1000, identity }).decision, "blocked");
  assert.equal(decideReuse({ state: "eligible", identityName: "companion-other-ffffffffffff" }, { identity }).decision, "blocked");
  assert.equal(decideReuse({ state: "operator-owned", identityName: identity.name }, { identity }).decision, "manual");
  assert.equal(decideReuse({ operatorOwned: true, state: "eligible", identityName: identity.name }, { identity }).decision, "manual");
  assert.equal(decideReuse({}, { identity }).decision, "blocked");
  assert.equal(decideReuse({ state: "eligible" }, { identity }).decision, "blocked");
  assert.equal(decideReuse({ identityName: identity.name }, { identity }).decision, "blocked");
});

test("read-only allowlist allows git/gh reads and permits bounded execution", () => {
  const allowed = [
    ["git", "status", "--porcelain"],
    ["git", "status", "--porcelain=v1"],
    ["git", "status", "--porcelain", "--untracked-files=all"],
    ["git", "-c", "core.optionalLocks=false", "status", "--porcelain"],
    ["git", "-c", "core.optionalLocks=false", "rev-parse", "HEAD"],
    ["git", "log", "--oneline", "-5"],
    ["git", "rev-parse", "HEAD"],
    ["git", "diff", "--no-ext-diff", "--no-textconv", "HEAD"],
    ["git", "diff", "--stat", "--no-ext-diff", "--no-textconv"],
    ["git", "diff", "--stat=80", "--no-ext-diff", "--no-textconv"],
    ["git", "remote", "get-url", "origin"],
    ["git", "branch", "--show-current"],
    ["git", "rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
    ["gh", "pr", "list", "--state", "open", "--limit", "5"],
    ["gh", "pr", "view", "12"],
    ["gh", "issue", "view", "3"],
    ["gh", "issue", "list", "--state", "open"],
  ];
  for (const argv of allowed) assert.equal(validateCommand(argv).allowed, true, argv.join(" "));
  const seen = [];
  const exec = (file, args) => {
    seen.push([file, ...args]);
    return { stdout: "ok", status: 0 };
  };
  const result = runReadOnlyCommand(["git", "status", "--porcelain"], { repoDir: "/repo/example", exec });
  assert.equal(result.status, "OK");
  assert.deepEqual(seen, [["git", "-c", "core.optionalLocks=false", "-c", "core.fsmonitor=false", "status", "--porcelain"]]);
  const locked = runReadOnlyCommand(["git", "-c", "core.optionalLocks=false", "status", "--porcelain"], { repoDir: "/repo/example", exec });
  assert.equal(locked.status, "OK");
  assert.deepEqual(seen.at(-1), ["git", "-c", "core.fsmonitor=false", "-c", "core.optionalLocks=false", "status", "--porcelain"]); //NOTE: caller supplied optionalLocks only; the missing fsmonitor suppression is still injected, no duplicates.
});

test("mutation refusal table rejects writes, pane closes and agent starts", () => {
  const refused = [
    ["git", "branch", "dev"],
    ["git", "branch"],
    ["git", "remote", "set-url", "origin", "x"],
    ["git", "remote", "get-url"],
    ["git", "rev-list", "HEAD"],
    ["git", "rev-list", "--left-right", "--count", "HEAD"],
    ["git", "commit", "-m", "x"],
    ["git", "push"],
    ["git", "merge", "dev"],
    ["git", "checkout", "dev"],
    ["git", "add", "."],
    ["git", "rm", "file"],
    ["git", "mv", "a", "b"],
    ["git", "reset", "--hard"],
    ["git", "clean", "-fd"],
    ["git", "diff"],
    ["git", "diff", "--stat", "--patch"],
    ["git", "diff", "--patch", "--stat"],
    ["git", "diff", "--stat", "-p"],
    ["git", "diff", "--stat", "-up"],
    ["git", "diff", "--stat", "--patch-with-stat"],
    ["git", "diff", "--stat", "--no-stat"],
    ["git", "diff", "--no-index", "--stat", "a", "b"],
    ["git", "diff", "--stat", "--output=/tmp/written"],
    ["git", "diff", "--stat", "--name-only"],
    ["git", "diff", "--name-only", "--stat"],
    ["git", "diff", "--stat=80", "--name-only"],
    ["git", "diff", "--stat", "--raw"],
    ["git", "diff", "--stat", "--numstat"],
    ["git", "diff", "--stat", "--shortstat"],
    ["git", "diff", "--stat=wide"],
    ["git", "diff", "--stat", "--cached"],
    ["git", "log", "--output=/tmp/written"],
    ["git", "-c", "x=y", "status"],
    ["git", "-c", "core.optionalLocks=true", "status"],
    ["git", "-c", "core.optionalLocks=false", "-c", "x=y", "status"],
    ["git", "-ccore.optionalLocks=false", "status"],
    ["git", "-ccore.pager=cat", "status"],
    ["git", "--config-env=CI=x", "status"],
    ["git", "--git-dir=/elsewhere", "status"],
    ["git", "--exec-path=/tmp/x", "status"],
    ["git", "-C", "/repo/example", "status"],
    ["gh", "pr", "merge", "1"],
    ["gh", "issue", "close", "1"],
    ["gh", "issue", "create", "--title", "x"],
    ["gh", "issue", "view", "1", "--web"],
    ["gh", "pr", "list", "--watch"],
    ["gh", "issue", "view", "1", "-w"],
    ["gh", "pr", "view", "1", "-w"],
    ["gh", "pr", "list", "-w"],
    ["gh", "pr", "list", "--limit", "1junk"],
    ["gh", "issue", "view", "1", "--web=true"],
    ["gh", "issue", "view", "1", "-w=true"],
    ["herdr", "pane", "close", "--pane", "p1"],
    ["herdr", "agent", "start", "companion"],
    ["rm", "-rf", "/"],
    ["git", "status"],
    ["git", "log", "--oneline"],
    ["git", "log"],
    ["git", "status", "--porcelain=v2"],
    ["git", "status", "--porcelain", "extra"],
    ["git", "status", "--", "src/a.mjs"],
    "git status --short",
    [],
    ["git", "status\n--porcelain"],
  ];
  for (const argv of refused) assert.equal(validateCommand(argv).allowed, false, JSON.stringify(argv));
  const blocked = runReadOnlyCommand(["git", "push"], { exec: () => { throw new Error("must not run"); } });
  assert.equal(blocked.status, "BLOCKED");
});

test("paths after -- must stay inside repoDir", () => {
  assert.equal(validateCommand(["git", "-C", "/repo/example", "status", "--porcelain"], { repoDir: "/repo/example" }).allowed, true);
  //NOTE: snapshot git invocations must carry the exact read-only flag; placement before the verb, with or without -C, is the only -c form admitted.
  assert.equal(validateCommand(["git", "-c", "core.optionalLocks=false", "-C", "/repo/example", "status", "--porcelain"], { repoDir: "/repo/example" }).allowed, true);
  assert.equal(validateCommand(["git", "-c", "core.optionalLocks=false", "status", "--porcelain"], { repoDir: "/repo/example" }).allowed, true);
  //NOTE: snapshot-read forms must not bypass -C containment via their early allow.
  assert.equal(validateCommand(["git", "-C", "/outside", "branch", "--show-current"], { repoDir: "/repo/example" }).allowed, false);
  assert.equal(validateCommand(["git", "-c", "core.optionalLocks=false", "-C", "/outside", "remote", "get-url", "origin"], { repoDir: "/repo/example" }).allowed, false);
  assert.equal(validateCommand(["git", "-C", "/repo/example", "branch", "--show-current"], { repoDir: "/repo/example" }).allowed, true);
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "src/a.mjs"], { repoDir: "/repo/example" }).allowed, true);
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "../outside"], { repoDir: "/repo/example" }).allowed, false);
  assert.equal(validateCommand(["git", "-C", "/repo/example", "-C", "/etc", "status", "--porcelain"], { repoDir: "/repo/example" }).allowed, false);
  const base = mkdtempSync(join(tmpdir(), "companion-path-"));
  const outside = mkdtempSync(join(tmpdir(), "companion-outside-"));
  writeFileSync(join(outside, "file"), "x");
  symlinkSync(outside, join(base, "link"));
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "link/file"], { repoDir: base }).allowed, false);
  //NOTE: a relative -C target resolves against repoDir (the exec cwd), not the process cwd.
  assert.equal(validateCommand(["git", "-C", "sub", "status", "--porcelain"], { repoDir: base }).allowed, true);
  assert.equal(validateCommand(["git", "-C", ".", "status", "--porcelain"], { repoDir: base }).allowed, true);
  assert.equal(validateCommand(["git", "-C", "../outside", "status", "--porcelain"], { repoDir: base }).allowed, false);
  assert.equal(validateCommand(["git", "-C", "link", "status", "--porcelain"], { repoDir: base }).allowed, false);
  //NOTE: a -C target inside a nested repository (a .git boundary below repoDir) reads that other repository, so it is refused even though lexically inside.
  const nested = join(base, "nested");
  mkdirSync(join(nested, ".git"), { recursive: true });
  assert.equal(validateCommand(["git", "-C", "nested", "status", "--porcelain"], { repoDir: base }).allowed, false);
  assert.equal(validateCommand(["git", "-C", "nested/sub", "status", "--porcelain"], { repoDir: base }).allowed, false);
  //NOTE: Git pathspec magic after -- is interpreted by Git (:(top) climbs to the worktree top), so `:`-prefixed pathspecs are refused even when they resolve lexically inside repoDir.
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", ":(top)secret.txt"], { repoDir: base }).allowed, false);
  assert.equal(validateCommand(["git", "status", "--porcelain", "--", ":/secret.txt"], { repoDir: base }).allowed, false);
  //NOTE: :(literal) is the one safe magic: it disables pathspec interpretation, so glob-char filenames match literally; containment still applies to the remainder.
  assert.equal(validateCommand(["git", "ls-files", "-s", "--", ":(literal)src/[odd].mjs"], { repoDir: base }).allowed, true);
  assert.equal(validateCommand(["git", "ls-files", "-s", "--", ":(literal)../outside"], { repoDir: base }).allowed, false);
  //NOTE: without repoDir, containment cannot be proven, so path args after -- are refused rather than admitted.
  for (const missing of [null, ""]) {
    const refused = validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "src/a.mjs"], { repoDir: missing });
    assert.equal(refused.allowed, false);
    assert.equal(refused.status, "BLOCKED");
    assert.equal(refused.code, "REPO_DIR_REQUIRED");
    assert.match(refused.reason, /repoDir required/);
    assert.equal(validateCommand(["git", "status", "--porcelain", "--", "src/a.mjs"], { repoDir: missing }).allowed, false);
    const refusedC = validateCommand(["git", "-C", "sub", "status", "--porcelain"], { repoDir: missing });
    assert.equal(refusedC.allowed, false);
    assert.equal(refusedC.code, "REPO_DIR_REQUIRED");
  }
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "src/a.mjs"], {}).allowed, false);
  //NOTE: a dangling symlink makes realpathSync throw; that must refuse, never fall back to the lexical inside check.
  symlinkSync(join(outside, "nowhere"), join(base, "dangle"));
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "dangle/file"], { repoDir: base }).allowed, false);
  assert.equal(validateCommand(["git", "diff", "--stat", "--no-ext-diff", "--no-textconv", "--", "dangle"], { repoDir: base }).allowed, false);
  assert.equal(validateCommand(["git", "-C", "dangle", "status", "--porcelain"], { repoDir: base }).allowed, false);
});

test("exec result without string stdout is UNKNOWN, never empty OK", () => {
  //NOTE: status 0 with missing stdout is unproven evidence; `git status --porcelain` must never read as an empty verified OK.
  const result = runReadOnlyCommand(["git", "status", "--porcelain"], { repoDir: "/repo/example", exec: () => ({ status: 0 }) });
  assert.equal(result.status, "UNKNOWN");
  assert.equal(result.stdout, null);
});

test("bounded output over the byte cap is UNKNOWN truncated, never partial OK", () => {
  const result = runReadOnlyCommand(["git", "log", "--oneline", "-5"], { repoDir: "/repo/example", maxOutputBytes: 4, exec: () => ({ stdout: "abcdefgh", status: 0 }) });
  assert.equal(result.status, "UNKNOWN");
  assert.equal(result.stdout, null);
  assert.equal(result.truncated, true);
  assert.match(result.reason, /truncated/);
});

test("multibyte output is measured in bytes for the truncation path", () => {
  // "ééé" is 3 JS chars but 6 UTF-8 bytes, over a 4-byte cap.
  const result = runReadOnlyCommand(["git", "log", "--oneline", "-5"], { repoDir: "/repo/example", maxOutputBytes: 4, exec: () => ({ stdout: "ééé", status: 0 }) });
  assert.equal(result.status, "UNKNOWN");
  assert.equal(result.stdout, null);
  assert.equal(result.truncated, true);
  assert.match(result.reason, /truncated/);
  const within = runReadOnlyCommand(["git", "log", "--oneline", "-5"], { repoDir: "/repo/example", maxOutputBytes: 4, exec: () => ({ stdout: "éé", status: 0 }) });
  assert.equal(within.status, "OK");
  assert.equal(within.stdout, "éé");
  assert.equal(within.truncated, false);
});

test("duplicate-open suppression keys on request id plus identity", () => {
  const identity = deriveIdentity(BASE);
  const prior = [{ requestId: "req-1", identityName: identity.name }];
  assert.equal(duplicateDecision({ requestId: "req-1", identity, priorRequests: prior }).suppress, true);
  assert.equal(duplicateDecision({ requestId: "req-2", identity, priorRequests: prior }).suppress, false);
  assert.equal(duplicateDecision({ requestId: "req-1", identity: deriveIdentity({ ...BASE, leadPaneId: "other" }), priorRequests: prior }).suppress, false);
  assert.equal(duplicateDecision({ identity, priorRequests: prior }).suppress, false);
});

test("model gate blocks missing, stale and conflicting evidence without any hardcoded model", () => {
  assert.equal(resolveModelGate(null).status, "BLOCKED");
  assert.equal(resolveModelGate({ role: "companion" }).status, "BLOCKED");
  //NOTE: a whitespace-only model is missing evidence, never an OK resolution.
  assert.equal(resolveModelGate({ role: "companion", model: "   ", source: "pi-model-fit", evidenceFresh: true }).status, "BLOCKED");
  assert.equal(resolveModelGate({ role: "companion", model: "x/y", source: "pi-model-fit" }).status, "BLOCKED");
  assert.equal(resolveModelGate({ role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: false }).status, "BLOCKED");
  assert.equal(resolveModelGate({ role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: true, conflicts: ["a", "b"] }).status, "BLOCKED");
  assert.equal(resolveModelGate({ role: "companion", model: "x/y", source: "made-up", evidenceFresh: true }).status, "BLOCKED");
  assert.equal(resolveModelGate({ role: "companion", model: "x/y", source: "operator-override", evidenceFresh: true }).status, "BLOCKED");
  const ok = resolveModelGate({ role: "companion", model: "x/y", effort: "low", source: "registered-alias", evidenceFresh: true });
  assert.equal(ok.status, "OK");
  assert.equal(ok.model, "x/y");
  const override = resolveModelGate({ role: "companion", model: "x/y", source: "operator-override", evidenceFresh: true, sessionId: "sess-1", recordedForSessionId: "sess-1", recorded: true }, { currentSessionId: "sess-1" });
  assert.equal(override.status, "OK");
  assert.equal(resolveModelGate({ role: "worker", model: "x/y", source: "pi-model-fit", evidenceFresh: true }).status, "BLOCKED");
});

test("model gate blocks malformed conflicts values and passes only absent or empty conflicts", () => {
  const base = { role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: true };
  for (const conflicts of ["a", 42, true, {}, null, [42], [null], ["a", 1], [{}]]) {
    const result = resolveModelGate({ ...base, conflicts });
    assert.equal(result.status, "BLOCKED", JSON.stringify(conflicts));
    assert.match(result.reason, /conflicts value is malformed/);
  }
  assert.equal(resolveModelGate({ ...base, conflicts: [] }).status, "OK");
  assert.equal(resolveModelGate(base).status, "OK");
});

test("close-scope permits owned sessions only when both name and pane match", () => {
  const owned = [{ name: "companion-example-aaaaaaaaaaaa", paneId: "p-owned", owned: true }];
  //NOTE: name-only and pane-only matches are not authorized; both must match the same owned entry.
  assert.equal(canCloseSession({ paneId: "p-owned", ownedSessions: owned }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "companion-example-aaaaaaaaaaaa", ownedSessions: owned }).allowed, false);
  assert.equal(canCloseSession({ paneId: "p-other", ownedSessions: owned }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "lead", paneId: "p-owned", ownedSessions: owned }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "companion-example-aaaaaaaaaaaa", paneId: "p-owned", ownedSessions: [{ name: "companion-example-aaaaaaaaaaaa", paneId: "p-owned", owned: true, operatorOwned: true }] }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "companion-example-aaaaaaaaaaaa", paneId: "p-owned", ownedSessions: [] }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "companion-example-aaaaaaaaaaaa", paneId: "p-other", ownedSessions: owned }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "wrong-name", paneId: "p-owned", ownedSessions: owned }).allowed, false);
  assert.equal(canCloseSession({ sessionName: "companion-example-aaaaaaaaaaaa", paneId: "p-owned", ownedSessions: owned }).allowed, true);
});

test("evaluatePlan maps blocked model and reuse conflicts to exit 2 and missing model to exit 3", () => {
  //NOTE: OK-path cases need a resolvable root; BASE.root (/repo/example) does not exist and now correctly degrades to unknown-root UNKNOWN, so use a real temp directory as the plan root.
  const planRoot = mkdtempSync(join(tmpdir(), "companion-plan-"));
  const planBase = { ...BASE, root: planRoot };
  const okModel = { role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: true };
  const ok = evaluatePlan({ ...planBase, existing: null, resolvedModel: okModel, requestId: "req-ok", priorRequests: [] });
  assert.equal(ok.status, "OK");
  assert.equal(ok.exitCode, 0);
  const blocked = evaluatePlan({ ...planBase, existing: null, resolvedModel: { role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: false } });
  assert.equal(blocked.exitCode, 2);
  const unknown = evaluatePlan({ ...planBase, existing: null, resolvedModel: null, requestId: "req-unknown", priorRequests: [] });
  assert.equal(unknown.exitCode, 3);
  const busy = evaluatePlan({ ...planBase, existing: { state: "busy" }, resolvedModel: okModel });
  assert.equal(busy.exitCode, 2);
  const stale = evaluatePlan({ ...planBase, existing: { state: "stale" }, resolvedModel: okModel });
  assert.equal(stale.exitCode, 2);
  assert.equal(stale.status, "BLOCKED");
  const identity = deriveIdentity(planBase);
  const duplicate = evaluatePlan({ ...planBase, existing: null, resolvedModel: okModel, requestId: "req-1", priorRequests: [{ requestId: "req-1", identityName: identity.name }] });
  assert.equal(duplicate.duplicate.suppress, true);
  assert.equal(duplicate.status, "BLOCKED");
  assert.equal(duplicate.exitCode, 2);
  const notDuplicate = evaluatePlan({ ...planBase, existing: null, resolvedModel: okModel, requestId: "req-2", priorRequests: [{ requestId: "req-1", identityName: identity.name }] });
  assert.equal(notDuplicate.status, "OK");
  assert.equal(notDuplicate.exitCode, 0);
  const bothUnknown = evaluatePlan({ repoSlug: "example", leadPaneId: "pane-1", existing: null, resolvedModel: okModel, requestId: "req-id", priorRequests: [] });
  assert.equal(bothUnknown.status, "UNKNOWN");
  assert.equal(bothUnknown.exitCode, 3);
  //NOTE: root is required for OK; remote-only is UNKNOWN (exit 3), never OK.
  const remoteOnly = evaluatePlan({ remote: BASE.remote, leadPaneId: "pane-1", existing: null, resolvedModel: okModel, requestId: "req-id", priorRequests: [] });
  assert.equal(remoteOnly.status, "UNKNOWN");
  assert.equal(remoteOnly.exitCode, 3);
  assert.equal(evaluatePlan({ root: planRoot, leadPaneId: "pane-1", existing: null, resolvedModel: okModel, requestId: "req-id", priorRequests: [] }).status, "OK");
  const missingRequestId = evaluatePlan({ ...planBase, existing: null, resolvedModel: okModel });
  assert.equal(missingRequestId.status, "BLOCKED");
  assert.equal(missingRequestId.exitCode, 2);
});

test("CLI plan/status/inspect print JSON with deterministic exit codes", () => {
  //NOTE: plan requires a resolvable root for OK; a nonexistent --root degrades to unknown-root UNKNOWN exit 3, so the OK-path cases use a real temp directory.
  const cliRoot = mkdtempSync(join(tmpdir(), "companion-cli-"));
  const cliBase = { ...BASE, root: cliRoot };
  const expectedNameFor = (o) => deriveIdentity(o).name;
  const modelJson = JSON.stringify({ role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: true });
  const plan = runCli(["plan", "--repo-slug", "example", "--remote", BASE.remote, "--root", cliRoot, "--lead-pane", "pane-1", "--prior-requests-json", "[]", "--request-id", "req-cli-plan", "--model-json", modelJson]);
  assert.equal(plan.exitCode, 0, JSON.stringify(plan.payload));
  assert.match(plan.payload.identity.name, /^companion-example-/);
  const blocked = runCli(["plan", "--repo-slug", "example", "--lead-pane", "pane-1", "--model-json", JSON.stringify({ role: "companion", model: "x/y", source: "pi-model-fit", evidenceFresh: false })]);
  assert.equal(blocked.exitCode, 2);
  //NOTE: status none without a resolvable root or Lead pane is unverified identity evidence, never OK.
  const noneUnverified = runCli(["status", "--existing-status", "none"]);
  assert.equal(noneUnverified.payload.status, "UNKNOWN");
  assert.equal(noneUnverified.exitCode, 3);
  const unknown = runCli(["status"]);
  assert.equal(unknown.exitCode, 3);
  const inspect = runCli(["inspect", "--repo-slug", "example", "--lead-pane", "pane-1", "--root", cliRoot, "--command-json", JSON.stringify(["git", "status", "--porcelain"]), "--model-json", modelJson]);
  assert.equal(inspect.exitCode, 0);
  const inspectBlocked = runCli(["inspect", "--repo-slug", "example", "--lead-pane", "pane-1", "--command-json", JSON.stringify(["git", "push"])]);
  assert.equal(inspectBlocked.exitCode, 2);
  //NOTE: inspect of an allowed command without a resolvable root is UNKNOWN exit 3, never OK, like plan/status.
  const inspectNoRoot = runCli(["inspect", "--repo-slug", "example", "--lead-pane", "pane-1", "--command-json", JSON.stringify(["git", "status", "--porcelain"]), "--model-json", modelJson]);
  assert.equal(inspectNoRoot.payload.status, "UNKNOWN");
  assert.equal(inspectNoRoot.exitCode, 3);
  const expectedName = expectedNameFor(cliBase);
  const reusePlan = runCli(["plan", "--repo-slug", "example", "--remote", BASE.remote, "--root", cliRoot, "--lead-pane", "pane-1", "--existing-status", "eligible", "--identity-name", expectedName, "--owned", "true", "--prior-requests-json", "[]", "--request-id", "req-reuse", "--model-json", modelJson]);
  assert.equal(reusePlan.exitCode, 0, JSON.stringify(reusePlan.payload));
  assert.equal(reusePlan.payload.reuse.decision, "reuse");
  const unverifiedPlan = runCli(["plan", "--repo-slug", "example", "--lead-pane", "pane-1", "--existing-status", "eligible", "--model-json", modelJson]);
  assert.equal(unverifiedPlan.exitCode, 2);
  //NOTE: plan must honour liveness exactly like status: an eligible session whose lastSeenAt is stale is never reused.
  const stalePlan = runCli(["plan", "--repo-slug", "example", "--remote", BASE.remote, "--root", cliRoot, "--lead-pane", "pane-1", "--existing-status", "eligible", "--identity-name", expectedName, "--last-seen-at", "0", "--prior-requests-json", "[]", "--request-id", "req-stale", "--model-json", modelJson], { now: 10 ** 12 });
  assert.equal(stalePlan.payload.reuse.state, "stale");
  assert.notEqual(stalePlan.payload.reuse.decision, "reuse");
  assert.equal(stalePlan.exitCode, 2);
  const freshPlan = runCli(["plan", "--repo-slug", "example", "--remote", BASE.remote, "--root", cliRoot, "--lead-pane", "pane-1", "--existing-status", "eligible", "--identity-name", expectedName, "--owned", "true", "--last-seen-at", String(10 ** 12 - 1000), "--prior-requests-json", "[]", "--prior-requests-json", "[]", "--request-id", "req-fresh", "--model-json", modelJson], { now: 10 ** 12 });
  assert.equal(freshPlan.payload.reuse.decision, "reuse");
  assert.equal(freshPlan.exitCode, 0, JSON.stringify(freshPlan.payload));
});

test("CLI process exits 2 on a blocked plan and 3 on an unknown status", () => {
  //NOTE: URL.pathname keeps a leading slash on Windows (/D:/...), which Node cannot open; fileURLToPath yields the native path on every platform.
  const script = fileURLToPath(new URL("./companion-controller.mjs", import.meta.url));
  let blockedCode = 0;
  try {
    execFileSync(process.execPath, [script, "plan", "--repo-slug", "example", "--lead-pane", "pane-1", "--existing-status", "busy"], { encoding: "utf8" });
  } catch (error) {
    blockedCode = error.status;
    const payload = JSON.parse(error.stdout);
    assert.equal(payload.status, "BLOCKED");
  }
  assert.equal(blockedCode, 2);
  let unknownCode = 0;
  try {
    execFileSync(process.execPath, [script, "status"], { encoding: "utf8" });
  } catch (error) {
    unknownCode = error.status;
  }
  assert.equal(unknownCode, 3);
});

test("no hardcoded model identifiers in the controller source", () => {
  const source = readFileSync(new URL("./companion-controller.mjs", import.meta.url), "utf8");
  const forbidden = ["deepseek", "gpt-", "claude", "opus", "sonnet", "haiku", "gemini", "llama", "mistral", "qwen", "cliproxyapi/"];
  for (const token of forbidden) assert.equal(source.toLowerCase().includes(token), false, token);
});
