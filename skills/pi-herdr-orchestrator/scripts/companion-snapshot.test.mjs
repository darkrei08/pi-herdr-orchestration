import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  canonicalJson,
  classifyIssueRefs,
  computeFrontier,
  createSnapshot,
  extractDestinationGists,
  extractIssueRefs,
  extractUnclassifiedIssueRefs,
  redact,
  redactString,
  snapshotDigest,
} from "./companion-snapshot.mjs";

const NOW = new Date("2026-12-12T12:00:00.000Z");
const HEAD_A = "a".repeat(40);
const HEAD_B = "b".repeat(40);

function fakeExec({ head = HEAD_A, prs = [], mapBody = null, childTitles = {}, branch = "dev", statusOutput = "", diffOutput = "" } = {}) {
  return (file, args) => {
    //NOTE: snapshot git calls lead with -c core.optionalLocks=false (-c core.fsmonitor=false second); strip both pairs so the canned keys below stay readable.
    let gitArgs = file === "git" ? [...args] : args;
    if (file === "git") {
      while (gitArgs[0] === "-c" && (gitArgs[1] === "core.optionalLocks=false" || gitArgs[1] === "core.fsmonitor=false")) gitArgs = gitArgs.slice(2);
    }
    const key = `${file} ${gitArgs.join(" ")}`;
    if (key === "git rev-parse --show-toplevel") return { stdout: "/repo/example\n", status: 0 };
    if (key === "git remote get-url origin") return { stdout: "https://github.com/example/example.git\n", status: 0 };
    if (key === "git rev-parse HEAD") return { stdout: `${head}\n`, status: 0 };
    if (key === "git branch --show-current") return { stdout: `${branch}\n`, status: 0 };
    if (key === "git status --porcelain --untracked-files=all") return { stdout: statusOutput, status: 0 };
    if (key === "git diff --no-ext-diff --no-textconv HEAD") return { stdout: diffOutput, status: 0 };
    if (key.startsWith("git rev-parse --abbrev-ref")) return { stdout: "origin/dev\n", status: 0 };
    if (key.startsWith("git ls-files")) return { stdout: "100644 abcdef0123456789abcdef0123456789abcd 0\tsrc/widget.mjs\n", status: 0 };
    if (key.startsWith("git rev-list")) return { stdout: "2\t1\n", status: 0 };
    if (key.startsWith("gh pr list")) return { stdout: JSON.stringify(prs), status: 0 };
    if (key.startsWith("gh issue view")) {
      const num = Number(args[2]);
      if (childTitles[num] !== undefined && mapBody === null) {
        return { stdout: JSON.stringify(childTitles[num]), status: 0 };
      }
      if (num === 90) return { stdout: JSON.stringify({ number: 90, title: "Map", body: mapBody ?? "", state: "OPEN" }), status: 0 };
      const child = childTitles[num];
      if (child !== undefined) return { stdout: JSON.stringify(child), status: 0 };
      return { stdout: "", stderr: "not found", status: 1 };
    }
    return { stdout: "", stderr: "unexpected", status: 1 };
  };
}

test("digest is stable for identical inputs and changes when HEAD changes", () => {
  const first = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: {}, now: NOW });
  const second = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: {}, now: NOW });
  assert.equal(first.digest, second.digest);
  assert.equal(first.frontier.status, "UNKNOWN");
  assert.match(first.frontier.reason, /map issues/);
  assert.equal(first.head.sha.value, HEAD_A);
  assert.equal(first.dirty.value.clean, true);
  assert.deepEqual(first.unpublished.value, { upstream: "origin/dev", ahead: 2, behind: 1 });
  const changed = createSnapshot({ repoDir: "/repo/example", exec: fakeExec({ head: HEAD_B }), env: {}, now: NOW });
  assert.notEqual(changed.digest, first.digest);
});

test("exec result without stdout fails dirty closed UNKNOWN, never clean OK", () => {
  //NOTE: an injected {status:0} with no stdout string is unproven evidence; `git status` must not read as clean:true.
  const base = fakeExec();
  const exec = (file, args, opts) => {
    const joined = args.join(" ");
    if (file === "git" && joined.includes("status --porcelain")) return { status: 0 };
    return base(file, args, opts);
  };
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW });
  assert.equal(snap.dirty.status, "UNKNOWN");
});

test("dirty fingerprint and digest change when tracked dirty content changes, not only the entry count", () => {
  const statusOutput = " M src/widget.mjs\n";
  const trackedRepo = mkdtempSync(join(tmpdir(), "companion-tracked-"));
  mkdirSync(join(trackedRepo, "src"), { recursive: true });
  writeFileSync(join(trackedRepo, "src", "widget.mjs"), "new line\n");
  const before = createSnapshot({ repoDir: trackedRepo, exec: fakeExec({ statusOutput, diffOutput: "-old line\n+new line\n" }), env: {}, now: NOW });
  writeFileSync(join(trackedRepo, "src", "widget.mjs"), "changed line\n");
  const after = createSnapshot({ repoDir: trackedRepo, exec: fakeExec({ statusOutput, diffOutput: "-old line\n+changed line\n" }), env: {}, now: NOW });
  assert.equal(before.dirty.value.entries, 1);
  assert.equal(after.dirty.value.entries, 1);
  assert.match(before.dirtyFingerprint, /^[0-9a-f]{64}$/);
  assert.equal(before.dirty.value.dirtyFingerprint, before.dirtyFingerprint);
  assert.notEqual(after.dirtyFingerprint, before.dirtyFingerprint);
  assert.notEqual(after.digest, before.digest);
  //NOTE: over the diff cap the dirty evidence is unproven, so it fails closed UNKNOWN instead of presenting a hashed marker as verified.
  const oversize = createSnapshot({ repoDir: trackedRepo, exec: fakeExec({ statusOutput, diffOutput: "x".repeat(1024 * 1024 + 1) }), env: {}, now: NOW });
  assert.equal(oversize.dirty.status, "UNKNOWN");
  assert.equal(oversize.dirty.value, null);
  assert.match(oversize.dirty.reason, /dirty content not proven/);
  assert.equal(oversize.dirtyFingerprint, "UNKNOWN");
  //NOTE: untracked files are listed individually (--untracked-files=all), so adding a file inside an untracked directory is a new entry and changes the fingerprint. Real files are required: a stat failure now fails closed (see the dedicated test below).
  const untrackedRepo = mkdtempSync(join(tmpdir(), "companion-untracked-"));
  mkdirSync(join(untrackedRepo, "newdir"));
  writeFileSync(join(untrackedRepo, "newdir", "a.txt"), "a");
  const oneUntracked = createSnapshot({ repoDir: untrackedRepo, exec: fakeExec({ statusOutput: "?? newdir/a.txt\n" }), env: {}, now: NOW });
  writeFileSync(join(untrackedRepo, "newdir", "b.txt"), "b");
  const twoUntracked = createSnapshot({ repoDir: untrackedRepo, exec: fakeExec({ statusOutput: "?? newdir/a.txt\n?? newdir/b.txt\n" }), env: {}, now: NOW });
  assert.equal(oneUntracked.dirty.status, "OK");
  assert.equal(oneUntracked.dirty.value.entries, 1);
  assert.equal(twoUntracked.dirty.value.entries, 2);
  assert.notEqual(twoUntracked.dirtyFingerprint, oneUntracked.dirtyFingerprint);
  //NOTE: same-size untracked content change ("a" -> "z", 1 byte) must change the bounded-content-hash fingerprint.
  writeFileSync(join(untrackedRepo, "newdir", "a.txt"), "z");
  const sameSizeChanged = createSnapshot({ repoDir: untrackedRepo, exec: fakeExec({ statusOutput: "?? newdir/a.txt\n" }), env: {}, now: NOW });
  assert.equal(sameSizeChanged.dirty.status, "OK");
  assert.notEqual(sameSizeChanged.dirtyFingerprint, oneUntracked.dirtyFingerprint);
  assert.notEqual(sameSizeChanged.digest, oneUntracked.digest);
  //NOTE: over the per-file 1 MiB cap fails closed UNKNOWN, never a partial hash.
  writeFileSync(join(untrackedRepo, "big.bin"), Buffer.alloc(1024 * 1024 + 1, 120));
  const overCap = createSnapshot({ repoDir: untrackedRepo, exec: fakeExec({ statusOutput: "?? big.bin\n" }), env: {}, now: NOW });
  assert.equal(overCap.dirty.status, "UNKNOWN");
  assert.equal(overCap.dirty.value, null);
  assert.match(overCap.dirty.reason, /bounded read failed.*dirty content not proven/);
  assert.equal(overCap.dirtyFingerprint, "UNKNOWN");
});

test("untracked entry whose bounded read/stat fails (quoted/unusual porcelain path or missing file) fails closed UNKNOWN, never OK", () => {
  //NOTE: git quotes unusual paths in porcelain output; the quoted form does not resolve to a real file, so the bounded read fails and dirty must be UNKNOWN rather than OK.
  const quoted = createSnapshot({ repoDir: "/repo/example", exec: fakeExec({ statusOutput: '?? "weird\\tname.txt"\n' }), env: {}, now: NOW });
  assert.equal(quoted.dirty.status, "UNKNOWN");
  assert.equal(quoted.dirty.value, null);
  assert.match(quoted.dirty.reason, /untracked entry bounded read failed/);
  assert.equal(quoted.dirtyFingerprint, "UNKNOWN");
  const missing = createSnapshot({ repoDir: "/repo/example", exec: fakeExec({ statusOutput: "?? missing.txt\n" }), env: {}, now: NOW });
  assert.equal(missing.dirty.status, "UNKNOWN");
  assert.equal(missing.dirty.value, null);
  assert.equal(missing.dirtyFingerprint, "UNKNOWN");
  //NOTE: an untracked symlink escaping repoDir is refused on its realpath, never followed outside.
  const linkRepo = mkdtempSync(join(tmpdir(), "companion-link-"));
  const outsideFile = join(mkdtempSync(join(tmpdir(), "companion-outside-")), "secret.txt");
  writeFileSync(outsideFile, "outside");
  symlinkSync(outsideFile, join(linkRepo, "link.txt"));
  const escaping = createSnapshot({ repoDir: linkRepo, exec: fakeExec({ statusOutput: "?? link.txt\n" }), env: {}, now: NOW });
  assert.equal(escaping.dirty.status, "UNKNOWN");
  assert.equal(escaping.dirtyFingerprint, "UNKNOWN");
  //NOTE: a tracked submodule path fails closed: git diff HEAD does not encode its inner content.
  mkdirSync(join(linkRepo, "sub"));
  writeFileSync(join(linkRepo, "sub", ".git"), "gitdir: ../.git/modules/sub\n");
  const submodule = createSnapshot({ repoDir: linkRepo, exec: fakeExec({ statusOutput: " M sub\n", diffOutput: "-Subproject commit abc\n+Subproject commit abc-dirty\n" }), env: {}, now: NOW });
  assert.equal(submodule.dirty.status, "UNKNOWN");
  assert.match(submodule.dirty.reason, /tracked submodule dirty content not proven: sub/);
  assert.equal(submodule.dirtyFingerprint, "UNKNOWN");
});

test("generatedAt is injectable and excluded from digest stability", () => {
  const a = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: {}, now: NOW });
  const b = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: {}, now: new Date("2026-12-12T13:00:00.000Z") });
  assert.equal(a.generatedAt, "2026-12-12T12:00:00.000Z");
  assert.equal(b.generatedAt, "2026-12-12T13:00:00.000Z");
  assert.equal(a.digest, b.digest);
  assert.equal(snapshotDigest(a), a.digest);
});

test("canonicalJson sorts keys recursively", () => {
  assert.equal(canonicalJson({ b: 1, a: { d: 2, c: 3 } }), '{"a":{"c":3,"d":2},"b":1}');
});

test("lead is explicit UNKNOWN without Herdr env and OK with it", () => {
  const noEnv = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: {}, now: NOW });
  assert.equal(noEnv.lead.paneId.status, "UNKNOWN");
  assert.match(noEnv.lead.paneId.reason, /HERDR_PANE_ID/);
  const withEnv = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: { HERDR_PANE_ID: "p1", PI_SESSION_ID: "s1" }, now: NOW });
  assert.equal(withEnv.lead.paneId.value, "p1");
  assert.equal(withEnv.lead.sessionId.value, "s1");
});

test("fail-closed per-field UNKNOWN when git commands fail", () => {
  const failing = () => ({ stdout: "", stderr: "boom", status: 1 });
  const snap = createSnapshot({ repoDir: "/repo/example", exec: failing, env: {}, now: NOW });
  for (const field of [snap.repo.root, snap.repo.remote, snap.head.sha, snap.worktree.branch, snap.dirty, snap.unpublished, snap.openPrs]) {
    assert.equal(field.status, "UNKNOWN");
    assert.equal(field.value, null);
    assert.equal(typeof field.reason, "string");
  }
});

test("open PR truncation is labeled when count reaches the limit", () => {
  const prs = [{ number: 1, title: "One", headRefName: "dev", isDraft: false, state: "OPEN" }, { number: 2, title: "Two", headRefName: "dev", isDraft: true, state: "OPEN" }];
  const snap = createSnapshot({ repoDir: "/repo/example", exec: fakeExec({ prs }), env: {}, now: NOW, prLimit: 2 });
  assert.equal(snap.openPrs.value.truncated, true);
  assert.match(snap.openPrs.reason, /--limit|completeness/);
  const full = createSnapshot({ repoDir: "/repo/example", exec: fakeExec({ prs }), env: {}, now: NOW, prLimit: 30 });
  assert.equal(full.openPrs.value.truncated, false);
});

test("redaction removes credential-looking strings", () => {
  assert.equal(redactString("token=ghp_abcdefghij1234567890 done"), "token=[REDACTED] done");
  assert.equal(redactString("GITHUB_TOKEN=supersecretvalue123"), "GITHUB_TOKEN=[REDACTED]");
  assert.equal(redactString("my_api_key=supersecretvalue123 x"), "my_api_key=[REDACTED] x");
  assert.match(redactString("https://user:secretpass@github.com/x/y"), /\[REDACTED\]@/);
  assert.equal(redactString("https://alice:sec:ret@example.com/r.git"), "https://[REDACTED]@example.com/r.git");
  assert.equal(redactString("https://token123@github.com/x/y"), "https://[REDACTED]@github.com/x/y");
  assert.equal(redactString("see https://user:pass@host/r and https://tok@host/r done"), "see https://[REDACTED]@host/r and https://[REDACTED]@host/r done");
  assert.equal(redactString("https://tok@host/r").includes("tok@"), false);
  assert.equal(redactString("Bearer abcdefgh12345678"), "Bearer [REDACTED]");
  assert.equal(redactString("Authorization: Basic dXNlcjpwYXNzd29yZA" + "=".repeat(2)), "Authorization: Basic [REDACTED]");
  assert.equal(redactString("password: abc=def done"), "password:[REDACTED] done");
  assert.equal(redactString("password: abc=def").includes("abc"), false);
  //NOTE: quoted multi-word values must redact whole, not stop at first space.
  assert.equal(redactString('password="one two" end').includes("two"), false);
  assert.equal(redactString("secret='a b c' end").includes("b c"), false);
  const nested = redact({ a: ["sk-abcdefghijklmnopqrstuv"] });
  assert.deepEqual(nested, { a: ["[REDACTED]"] });
  const snap = createSnapshot({ repoDir: "/repo/example", exec: fakeExec({ branch: "feat/token=supersecretvalue" }), env: { HERDR_PANE_ID: "pane-token=supersecretvalue" }, now: NOW });
  assert.equal(JSON.stringify(snap).includes("supersecretvalue"), false);
});

test("map issues expose destination gists and children by name", () => {
  const body = "# Map\n\n## Destination\nPublish the widget [gist](https://gist.github.com/example/abc123) soon\n\n## Children\n- #91 Widget alpha\n- #92 Widget beta\n- #93 Widget done\n- #94 Widget missing\n- #95 Widget stateless\n";
  const exec = fakeExec({ mapBody: body, childTitles: { 91: { number: 91, title: "Widget alpha", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Widget beta", state: "OPEN", assignees: [{ login: "dev1" }] }, 93: { number: 93, title: "Widget done", state: "CLOSED", assignees: [] }, 95: { number: 95, title: "Widget stateless", assignees: [] } } });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.maps[0].status, "UNKNOWN"); //NOTE: child #94 lookup fails, so map child evidence is incomplete and the map fails closed.
  //NOTE: `children` lists OPEN tickets only; the closed child still feeds the frontier ticket set (it appears under frontier.closed, not children).
  assert.deepEqual(snap.maps[0].children.map((c) => c.title).filter(Boolean), ["Widget alpha", "Widget beta"]);
  assert.equal(snap.frontier.status, "UNKNOWN");
  assert.ok(snap.maps[0].destinationGists.some((g) => g.includes("gist.github.com")));
  assert.deepEqual(extractDestinationGists(body).length >= 1, true);
  //NOTE: a deeper subsection inside Destination (### Delivery under ## Destination) is part of Destination; only a heading at or above the Destination level ends it.
  assert.ok(extractDestinationGists("## Destination\nmain line\n### Delivery\ndeliver line https://gist.github.com/example/zz9\n## Children\n- #91 x\n").some((g) => g.includes("deliver line")));
  assert.equal(extractDestinationGists("## Destination\nmain line\n## Other\nother line\n").some((g) => g.includes("other line")), false);
  //NOTE: child #94 lookup fails, so the frontier is UNKNOWN and no classification (claimed/blocked/closed) survives as verified.
  assert.deepEqual(snap.frontier.claimed.map((t) => t.number), []);
  assert.deepEqual(extractIssueRefs("Prose mentions #55 and #56\n- #91 orphan list\n## Children\n- #92 Child one\n## Notes\nAnother mention #57\n- #93 unrelated list\n"), [92]);
  const noBodyExec = (file, args, opts) => (file === "gh" && args[0] === "issue" && args[2] === "90" ? { stdout: JSON.stringify({ number: 90, title: "Map", state: "OPEN" }), status: 0 } : exec(file, args, opts));
  const noBody = createSnapshot({ repoDir: "/repo/example", exec: noBodyExec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(noBody.maps[0].status, "UNKNOWN");
  assert.match(noBody.maps[0].reason, /body/);
  assert.equal(noBody.frontier.status, "UNKNOWN");
});

test("map with unrecognized state fails closed UNKNOWN", () => {
  //NOTE: a map response whose state is outside the recognized open/closed sets is malformed evidence, never an OK map.
  const base = fakeExec({ mapBody: "## Children\n- #91 Child one\n", childTitles: { 91: { number: 91, title: "Child one", state: "OPEN", assignees: [] } } });
  const exec = (file, args, opts) => (file === "gh" && args[0] === "issue" && args[2] === "90" ? { stdout: JSON.stringify({ number: 90, title: "Map", body: "## Children\n- #91 Child one\n", state: "WEIRD" }), status: 0 } : base(file, args, opts));
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.maps[0].status, "UNKNOWN");
  assert.match(snap.maps[0].reason, /recognized state/);
});

test("child with unrecognized state fails the map closed UNKNOWN", () => {
  //NOTE: a state outside the recognized open/closed sets (MERGED here) is unproven: the child is UNKNOWN and siblings are not left actionable on an OK map.
  const exec = fakeExec({ mapBody: "## Children\n- #91 Child one\n- #92 Child two\n", childTitles: { 91: { number: 91, title: "Child one", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Child two", state: "MERGED", assignees: [] } } });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.maps[0].status, "UNKNOWN");
  assert.equal(snap.maps[0].children.some((c) => c.number === 92 && c.status === "UNKNOWN"), true);
  assert.equal(snap.frontier.status, "UNKNOWN");
});

test("prose-only refs classify as advisory and do not UNKNOWN the frontier", () => {
  //NOTE: unclassified prose refs are advisory (reason prose-mention), never unknown-child; only child/hard-dep resolution failures and cycles go UNKNOWN.
  const classified = classifyIssueRefs("## Backlog\n- #301 Later\n## Children\n- #91 Child one\n## Notes\nSee #55 for context.\n");
  assert.deepEqual(classified.references.filter((r) => r.kind === "child").map((r) => r.number), [91]);
  assert.deepEqual(classified.references.filter((r) => r.kind === "advisory"), [
    { number: 55, kind: "advisory", reason: "prose-mention" },
    { number: 301, kind: "advisory", reason: "prose-mention" },
  ]);
  assert.deepEqual(extractUnclassifiedIssueRefs("## Backlog\n- #301 Later\n## Children\n- #91 Child one\n"), []);
  const exec = fakeExec({ mapBody: "## Children\n- #91 Child one\n## Backlog\n- #301 Later\n## Notes\nAlso see #55.\n", childTitles: { 91: { number: 91, title: "Child one", state: "OPEN", assignees: [] } } });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.maps[0].status, "OK");
  assert.equal(snap.frontier.status, "OK");
  assert.deepEqual(snap.frontier.frontier.map((t) => t.number), [91]);
  assert.equal(snap.maps[0].referenceSummary.advisory, 2);
  assert.equal(snap.maps[0].referenceSummary.child, 1);
});

test("classifyIssueRefs types decision-history, research-evidence, cross-map and external-repo refs", () => {
  //NOTE: conservative typing: decision-history needs a same-line decision/adr/superseded word, research-evidence needs a links/research/evidence heading, cross-map needs the word map plus a known map id, external-repo is org/repo#N or a foreign /issues/ URL.
  const body = [
    "## Children",
    "- #91 Child one",
    "## Notes",
    "Superseded by decision in #77; see map #283 and other-org/other-repo#88.",
    "## Links",
    "- https://github.com/example/example/issues/66 background",
    "- #67 evidence note",
    "## External references",
    "- other-org/other-repo#88 duplicate",
    "- #301 bare ref with no org",
  ].join("\n");
  const { references } = classifyIssueRefs(body, { ownerRepo: "example/example", knownMapIds: [283] });
  const byKey = new Map(references.map((r) => [`${r.repo ?? ""}#${r.number}`, r]));
  assert.equal(byKey.get("#91").kind, "child");
  assert.equal(byKey.get("#77").kind, "decision-history");
  assert.equal(byKey.get("#283").kind, "cross-map");
  assert.deepEqual(byKey.get("other-org/other-repo#88"), { number: 88, kind: "external-repo", reason: "external-repo-ref", repo: "other-org/other-repo" });
  assert.equal(byKey.get("#66").kind, "research-evidence");
  assert.equal(byKey.get("#67").kind, "research-evidence");
  assert.equal(byKey.get("#301").kind, "unknown");
  assert.equal(byKey.get("#301").reason, "ambiguous-external-ref");
  assert.deepEqual(extractUnclassifiedIssueRefs(body, "example/example"), [301]);
  //NOTE: a same-repo URL under a research heading stays local (never external), and a same-repo org/repo#N in prose is a local advisory.
  const local = classifyIssueRefs("See example/example#42 and https://github.com/example/example/issues/43.\n", { ownerRepo: "example/example" });
  assert.deepEqual(local.references.map((r) => [r.number, r.kind]), [[42, "advisory"], [43, "advisory"]]);
});

test("hard-dependency markers are case-sensitive and produce blocker edges from the same-line child", () => {
  //NOTE: exact patterns `Depends on #N` / `Blocked by #N` (case-sensitive); lowercase prose is not a marker.
  const { references, edges } = classifyIssueRefs("## Children\n- #91 Alpha. Depends on #92\n- #93 Beta. Blocked by #91\n## Notes\ndepends on #55 is prose, not a marker\n");
  assert.equal(references.find((r) => r.number === 92).kind, "hard-dependency");
  assert.equal(references.find((r) => r.number === 55).kind, "advisory");
  //NOTE: edges are sorted deterministically by (blocker, dependent).
  assert.deepEqual(edges, [{ blocker: 91, dependent: 93 }, { blocker: 92, dependent: 91 }]);
  const exec = fakeExec({
    mapBody: "## Children\n- #91 Alpha. Depends on #92\n- #92 Beta\n",
    childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Beta", state: "OPEN", assignees: [] } },
  });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.frontier.status, "OK");
  assert.deepEqual(snap.frontier.frontier.map((t) => t.number), [92]);
  assert.deepEqual(snap.frontier.blocked, [{ number: 91, title: "Alpha", blockedBy: [92] }]);
  assert.equal(snap.maps[0].referenceSummary["hard-dependency"], 1);
});

test("a dependency cycle among children/hard-deps is UNKNOWN and names the cycle members", () => {
  const exec = fakeExec({
    mapBody: "## Children\n- #91 Alpha. Depends on #92\n- #92 Beta. Blocked by #91\n",
    childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Beta", state: "OPEN", assignees: [] } },
  });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.frontier.status, "UNKNOWN");
  assert.match(snap.frontier.reason, /cycle/);
  assert.match(snap.frontier.reason, /#91/);
  assert.match(snap.frontier.reason, /#92/);
  assert.deepEqual(snap.frontier.frontier, []);
  const direct = computeFrontier({ tickets: [{ number: 1, title: "A", state: "OPEN", assignees: [] }, { number: 2, title: "B", state: "OPEN", assignees: [] }], edges: [{ from: 2, to: 1 }, { from: 1, to: 2 }] });
  assert.equal(direct.status, "UNKNOWN");
  assert.match(direct.reason, /cycle detected among tickets: #1, #2/);
});

test("foreign hard-dependency markers (org/repo and URL forms) block the map and frontier", () => {
  const orgForm = classifyIssueRefs("## Children\n- #91 Alpha. Depends on other-org/other-repo#92\n", { ownerRepo: "example/example", selfNumber: 90 });
  const foreignRef = orgForm.references.find((r) => r.repo !== undefined);
  assert.equal(foreignRef.kind, "hard-dependency");
  assert.equal(foreignRef.repo, "other-org/other-repo");
  assert.deepEqual(orgForm.edges, []);
  const urlForm = classifyIssueRefs("## Children\n- #91 Alpha. Blocked by https://github.com/other-org/other-repo/issues/93\n", { ownerRepo: "example/example", selfNumber: 90 });
  const urlRef = urlForm.references.find((r) => r.repo !== undefined);
  assert.equal(urlRef.kind, "hard-dependency");
  assert.equal(urlRef.repo, "other-org/other-repo");
  assert.equal(urlRef.number, 93);
  assert.deepEqual(urlForm.edges, []);
  //NOTE: a same-repo URL marker stays a local edge, never a cross-repo unknown.
  const localUrl = classifyIssueRefs("## Children\n- #91 Alpha. Blocked by https://github.com/example/example/issues/92\n", { ownerRepo: "example/example", selfNumber: 90 });
  assert.deepEqual(localUrl.edges, [{ blocker: 92, dependent: 91 }]);
  for (const [marker, number] of [["Depends on other-org/other-repo#92", 92], ["Blocked by https://github.com/other-org/other-repo/issues/92", 92]]) {
    const exec = fakeExec({ mapBody: `## Children\n- #91 Alpha. ${marker}\n`, childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Foreign-lookalike local", state: "OPEN", assignees: [] } } });
    const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
    assert.equal(snap.maps[0].status, "UNKNOWN", marker);
    assert.deepEqual(snap.maps[0].unknownReferences, [{ number, kind: "hard-dependency", reason: "cross-repo-blocker-unresolved", repo: "other-org/other-repo" }], marker);
    assert.equal(snap.frontier.status, "UNKNOWN", marker);
    assert.deepEqual(snap.frontier.frontier, [], marker);
  }
});

test("body self-loop marker is preserved as a cycle and UNKNOWNs the frontier", () => {
  const { edges } = classifyIssueRefs("## Children\n- #91 Alpha. Depends on #91\n", { selfNumber: 90 });
  assert.deepEqual(edges, [{ blocker: 91, dependent: 91 }]);
  const exec = fakeExec({ mapBody: "## Children\n- #91 Alpha. Depends on #91\n", childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] } } });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.frontier.status, "UNKNOWN");
  assert.match(snap.frontier.reason, /cycle detected among tickets: #91/);
  assert.deepEqual(snap.frontier.frontier, []);
});

test("multi-subject marker line edges every same-line child ref except the blocker", () => {
  const { edges } = classifyIssueRefs("## Children\n- #91 Alpha #93 Gamma. Blocked by #92\n", { selfNumber: 90 });
  assert.deepEqual(edges, [{ blocker: 92, dependent: 91 }, { blocker: 92, dependent: 93 }]);
  const exec = fakeExec({
    mapBody: "## Children\n- #91 Alpha #93 Gamma. Blocked by #92\n- #92 Beta\n",
    childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Beta", state: "OPEN", assignees: [] }, 93: { number: 93, title: "Gamma", state: "OPEN", assignees: [] } },
  });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.frontier.status, "OK");
  assert.deepEqual(snap.frontier.frontier.map((t) => t.number), [92]);
  assert.deepEqual(snap.frontier.blocked.map((t) => [t.number, t.blockedBy]), [[91, [92]], [93, [92]]]);
});

test("standalone marker (dependent is the map) is unresolved and never pooled as a frontier ticket", () => {
  const base = fakeExec({ mapBody: "## Children\n- #91 Alpha\n## Notes\nDepends on #92\n", childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Standalone blocker", state: "OPEN", assignees: [] } } });
  const fetched = [];
  const exec = (file, args, opts) => {
    if (file === "gh" && args[0] === "issue" && args[1] === "view") fetched.push(String(args[2]));
    return base(file, args, opts);
  };
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.maps[0].status, "UNKNOWN");
  assert.deepEqual(snap.maps[0].unknownReferences, [{ number: 92, kind: "hard-dependency", reason: "standalone-blocker-unresolved" }]);
  assert.equal(fetched.includes("92"), false);
  assert.equal(snap.frontier.status, "UNKNOWN");
  assert.deepEqual(snap.frontier.frontier, []);
});

test("reference ordering tie-break is codepoint, not locale", () => {
  const { references } = classifyIssueRefs("Zebra/repo#5 and apple/repo#5\n", { ownerRepo: "example/example" });
  assert.deepEqual(references.map((r) => r.repo), ["Zebra/repo", "apple/repo"]);
});

test("unresolved hard-dependency marker and ambiguous external ref produce UNKNOWN entries", () => {
  const exec = fakeExec({
    mapBody: "## Children\n- #91 Alpha. Depends on #99\n## External references\n- #301 bare\n",
    childTitles: { 91: { number: 91, title: "Alpha", state: "OPEN", assignees: [] } },
  });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.equal(snap.maps[0].status, "UNKNOWN");
  assert.deepEqual(snap.maps[0].unknownReferences.map((r) => [r.number, r.kind]), [[99, "hard-dependency"], [301, "unknown"]]);
  assert.equal(snap.frontier.status, "UNKNOWN");
  assert.deepEqual(snap.frontier.frontier, []);
});

test("external org/repo#N is not counted as a local child", () => {
  const body = "## Children\n- #91 Local child\nProse: other-org/other-repo#91 and https://github.com/other-org/other-repo/issues/77\n";
  const exec = fakeExec({ mapBody: body, childTitles: { 91: { number: 91, title: "Local child", state: "OPEN", assignees: [] } } });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90] });
  assert.deepEqual(snap.maps[0].children.map((c) => c.number), [91]);
  assert.equal(snap.maps[0].referenceSummary["external-repo"], 2);
  assert.equal(snap.maps[0].referenceSummary.child, 1);
  assert.equal(snap.maps[0].status, "OK");
  assert.deepEqual(snap.frontier.frontier.map((t) => t.number), [91]);
});

test("native sub-issue/blocked-by payload data classifies as child/hard-dependency", () => {
  //NOTE: native relationship data present in the source payload (classifier opts / ticket.blockedBy) wins over prose; absent native data changes nothing.
  const { references, edges } = classifyIssueRefs("No refs in prose #55.\n", { nativeChildren: [91], nativeBlockedBy: [92], selfNumber: 90 });
  assert.equal(references.find((r) => r.number === 91).kind, "child");
  assert.equal(references.find((r) => r.number === 92).kind, "hard-dependency");
  assert.equal(references.find((r) => r.number === 55).kind, "advisory");
  assert.deepEqual(edges, [{ blocker: 92, dependent: 90 }]);
  const native = computeFrontier({ tickets: [{ number: 91, title: "A", state: "OPEN", assignees: [], blockedBy: [92] }, { number: 92, title: "B", state: "OPEN", assignees: [] }], edges: [] });
  assert.equal(native.status, "OK");
  assert.deepEqual(native.blocked.map((t) => t.number), [91]);
});

test("extractIssueRefs counts list items only under a child/frontier heading", () => {
  const body = "- #77 orphan list\n## References\n- #99 unrelated\n## Frontier\n- #101 counted\nProse #102 in frontier\n## Notes\n- #103 unrelated\n### Children\n- #104 counted\n### Urgent\n- #105 nearest heading is not child/frontier\n";
  assert.deepEqual(extractIssueRefs(body), [101, 102, 104]);
  //NOTE: a plain Tasks heading is a child section, like the sub-task forms.
  assert.deepEqual(extractIssueRefs("## Tasks\n- #201 counted\n## Notes\n- #202 unrelated\n"), [201]);
  assert.deepEqual(extractIssueRefs("## Task list\n- #203 counted\n"), [203]);
});

test("computeFrontier excludes blocked and claimed, keeps unclaimed open only", () => {
  const tickets = [
    { number: 3, title: "Third", state: "OPEN", assignees: [] },
    { number: 1, title: "First", state: "OPEN", assignees: [] },
    { number: 2, title: "Second", state: "OPEN", assignees: ["someone"] },
    { number: 4, title: "Closed one", state: "CLOSED" },
    { number: 5, title: "Blocked by first", state: "OPEN", assignees: [] },
    { number: 6, title: "In progress one", state: "IN PROGRESS" },
  ];
  const result = computeFrontier({ tickets, edges: [{ from: 1, to: 5 }, { ticket: 3, blockedBy: [4] }] });
  assert.deepEqual(result.frontier.map((t) => t.number), [1, 3]);
  assert.deepEqual(result.blocked, [{ number: 5, title: "Blocked by first", blockedBy: [1] }]);
  assert.deepEqual(result.claimed.map((t) => t.number), [2, 6]);
  assert.deepEqual(result.closed.map((t) => t.number), [4]);
});

test("computeFrontier marks status UNKNOWN when an edge references an absent ticket", () => {
  const result = computeFrontier({ tickets: [{ number: 1, title: "Only", state: "OPEN" }], edges: [{ from: 99, to: 1 }] });
  assert.equal(result.status, "UNKNOWN");
  assert.deepEqual(result.blocked.map((t) => t.number), [1]);
  assert.deepEqual(result.frontier, []);
  const absentDependent = computeFrontier({ tickets: [{ number: 1, title: "Only", state: "OPEN" }], edges: [{ from: 1, to: 99 }] });
  assert.equal(absentDependent.status, "UNKNOWN");
  const unknownState = computeFrontier({ tickets: [{ number: 1, title: "Only", state: "OPEN" }, { number: 7, title: "Mystery", state: "UNKNOWN" }, { number: 8, title: "Dependent", state: "OPEN" }, { number: 9, title: "Stateless" }], edges: [{ from: 7, to: 8 }] });
  assert.equal(unknownState.status, "UNKNOWN");
  //NOTE: ticket 9 has no state (malformed input), so the actionable frontier is emptied even though it stays listed as blocked.
  assert.deepEqual(unknownState.frontier, []);
  assert.equal(unknownState.unverified, true);
  assert.match(unknownState.reason, /malformed ticket #9: missing state/);
  assert.deepEqual(unknownState.closed, []);
  //NOTE: ticket 1 also lacks claim evidence, so it joins blocked (unknown claim) alongside 7/8/9; the frontier stays empty.
  assert.deepEqual(unknownState.blocked.map((t) => t.number), [1, 7, 8, 9]);
  for (const malformed of [[{ from: 1 }], [{ from: "1", to: 1 }], [{ ticket: 1, blockedBy: "x" }], [{ ticket: 1, blockedBy: ["99"] }], [{ blockedBy: [99] }], [null], ["edge"], [{}]]) {
    const result2 = computeFrontier({ tickets: [{ number: 1, title: "Only", state: "OPEN" }], edges: malformed });
    assert.equal(result2.status, "UNKNOWN", JSON.stringify(malformed));
    assert.match(result2.reason, /malformed/);
    assert.deepEqual(result2.frontier, [], JSON.stringify(malformed));
  }
  assert.equal(computeFrontier({ tickets: [{ number: 1, title: "Only", state: "OPEN" }], edges: "nope" }).status, "UNKNOWN");
  assert.equal(computeFrontier({ tickets: [{ number: 1, title: "Only", state: "OPEN", assignees: [] }, { number: 2, title: "Dep", state: "OPEN", assignees: [] }], edges: [{ ticket: 2, blockedBy: [] }] }).status, "OK");
});

test("computeFrontier fails closed on malformed or duplicate tickets, keeping the well-formed subset inspectable", () => {
  const good = { number: 1, title: "Good", state: "OPEN", assignees: [] };
  for (const [tickets, pattern] of [
    [[good, { title: "No number", state: "OPEN" }], /malformed ticket at index 1: missing\/invalid number/],
    [[good, { number: "2", title: "String number", state: "OPEN" }], /malformed ticket at index 1: missing\/invalid number/],
    [[good, { number: 2.5, title: "Fractional", state: "OPEN" }], /malformed ticket at index 1: missing\/invalid number/],
    [[good, null], /malformed ticket at index 1: not an object/],
    [[good, { number: 2, title: "Stateless" }], /malformed ticket #2: missing state/],
    [[good, { number: 1, title: "Duplicate", state: "OPEN" }], /duplicate ticket number #1/],
  ]) {
    const result = computeFrontier({ tickets, edges: [] });
    assert.equal(result.status, "UNKNOWN", JSON.stringify(tickets));
    assert.equal(result.unverified, true, JSON.stringify(tickets));
    assert.deepEqual(result.frontier, [], JSON.stringify(tickets));
    assert.match(result.reason, pattern);
  }
  const duplicate = computeFrontier({ tickets: [good, { number: 1, title: "Duplicate", state: "CLOSED" }, { number: 3, title: "Blocked", state: "OPEN", assignees: [] }], edges: [{ from: 1, to: 3 }] });
  assert.equal(duplicate.status, "UNKNOWN");
  assert.deepEqual(duplicate.frontier, []);
  assert.deepEqual(duplicate.closed, []);
  assert.deepEqual(duplicate.blocked.map((t) => t.number), [3]);
  const notArray = computeFrontier({ tickets: "nope", edges: [] });
  assert.equal(notArray.status, "UNKNOWN");
  assert.equal(notArray.unverified, true);
  assert.deepEqual(notArray.frontier, []);
  assert.match(notArray.reason, /tickets is not an array/);
  const clean = computeFrontier({ tickets: [good], edges: [] });
  assert.equal(clean.status, "OK");
  assert.equal(clean.unverified, false);
  assert.deepEqual(clean.frontier.map((t) => t.number), [1]);
});

test("snapshot frontier uses injected edges deterministically", () => {
  const tickets = [
    { number: 1, title: "Alpha", state: "OPEN", assignees: [] },
    { number: 2, title: "Beta", state: "OPEN", assignees: [] },
  ];
  const snap = createSnapshot({ repoDir: "/repo/example", exec: fakeExec(), env: {}, now: NOW, tickets, edges: [{ from: 1, to: 2 }] });
  assert.deepEqual(snap.frontier.frontier.map((t) => t.title), ["Alpha"]);
  assert.deepEqual(snap.frontier.blocked.map((t) => t.title), ["Beta"]);
});

test("oversize status output is UNKNOWN dirty, not a partial count", () => {
  const base = fakeExec();
  const exec = (file, args, opts) => (file === "git" && args.includes("status") ? { stdout: "M file\n".repeat(200000), status: 0 } : base(file, args, opts));
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW });
  assert.equal(snap.dirty.status, "UNKNOWN");
  assert.equal(snap.dirty.value, null);
  assert.match(snap.dirty.reason, /truncated/);
});

test("snapshot measures exec output in bytes: multibyte status over cap is UNKNOWN", () => {
  const base = fakeExec();
  // 600000 JS chars (< 1MiB) but 1200000 UTF-8 bytes (> 1MiB cap).
  const exec = (file, args, opts) => (file === "git" && args.includes("status") ? { stdout: "é".repeat(600000), status: 0 } : base(file, args, opts));
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW });
  assert.equal(snap.dirty.status, "UNKNOWN");
  assert.equal(snap.dirty.value, null);
  assert.match(snap.dirty.reason, /truncated/);
});

test("invalid maxChildrenPerMap falls back to the bounded default cap", () => {
  const refs = Array.from({ length: 60 }, (_, i) => 100 + i);
  const body = `## Children\n${refs.map((n) => `- #${n} Child ${n}`).join("\n")}\n`;
  const childTitles = Object.fromEntries(refs.map((n) => [n, { number: n, title: `Child ${n}`, state: "OPEN" }]));
  const exec = fakeExec({ mapBody: body, childTitles });
  //NOTE: an oversized positive cap is clamped to the default maximum (50), never honored as thousands of lookups.
  for (const cap of [Infinity, -1, 0, 2.5, "60", 100000]) {
    const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90], maxChildrenPerMap: cap });
    assert.equal(snap.maps[0].children.length, 50, String(cap));
    assert.equal(snap.maps[0].childRefsTruncated, true);
  }
});

test("map self-reference does not count toward the child truncation cap", () => {
  //NOTE: the map's own number is filtered from child lookups; an exactly-at-cap map that references itself is complete, not truncated, and its frontier survives.
  const body = "## Children\n- #90 Self reference\n- #91 Child 91\n- #92 Child 92\n";
  const exec = fakeExec({ mapBody: body, childTitles: { 91: { number: 91, title: "Child 91", state: "OPEN", assignees: [] }, 92: { number: 92, title: "Child 92", state: "OPEN", assignees: [] } } });
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW, mapIssues: [90], maxChildrenPerMap: 2 });
  assert.equal(snap.maps[0].childRefsTruncated, false);
  assert.equal(snap.maps[0].status, "OK");
  assert.deepEqual(snap.maps[0].children.map((c) => c.number), [91, 92]);
});

test("snapshot git invocations carry -c core.optionalLocks=false and -c core.fsmonitor=false", () => {
  const base = fakeExec();
  const calls = [];
  const exec = (file, args, opts) => {
    calls.push([file, ...args]);
    return base(file, args, opts);
  };
  const snap = createSnapshot({ repoDir: "/repo/example", exec, env: {}, now: NOW });
  assert.equal(snap.repo.root.status, "OK");
  const gitCalls = calls.filter(([file]) => file === "git");
  assert.ok(gitCalls.length > 0);
  for (const call of gitCalls) assert.deepEqual(call.slice(1, 5), ["-c", "core.optionalLocks=false", "-c", "core.fsmonitor=false"], call.join(" "));
});

function twoMapExec(secondChild) {
  const base = fakeExec();
  let childCalls = 0;
  return (file, args, opts) => {
    if (file === "gh" && args[0] === "issue" && args[1] === "view") {
      const num = Number(args[2]);
      if (num === 90 || num === 91) return { stdout: JSON.stringify({ number: num, title: `Map ${num}`, body: "## Children\n- #10 Shared ticket\n", state: "OPEN" }), status: 0 };
      if (num === 10) {
        childCalls += 1;
        return { stdout: JSON.stringify(childCalls === 1 ? { number: 10, title: "Shared ticket", state: "OPEN", assignees: [] } : secondChild), status: 0 };
      }
    }
    return base(file, args, opts);
  };
}

test("createSnapshot dedupes a child referenced by two maps to one frontier ticket", () => {
  const snap = createSnapshot({ repoDir: "/repo/example", exec: twoMapExec({ number: 10, title: "Shared ticket", state: "OPEN", assignees: [] }), env: {}, now: NOW, mapIssues: [90, 91] });
  assert.deepEqual(snap.maps.flatMap((m) => m.children.map((c) => c.number)), [10, 10]);
  assert.equal(snap.frontier.status, "OK");
  assert.deepEqual(snap.frontier.frontier.map((t) => t.number), [10]);
});

test("createSnapshot marks UNKNOWN frontier on conflicting state for a child across two maps", () => {
  const snap = createSnapshot({ repoDir: "/repo/example", exec: twoMapExec({ number: 10, title: "Shared ticket", state: "OPEN", assignees: [{ login: "dev1" }] }), env: {}, now: NOW, mapIssues: [90, 91] });
  assert.equal(snap.frontier.status, "UNKNOWN");
  assert.match(snap.frontier.reason, /conflicting state for ticket.*#10.*across maps/);
  assert.deepEqual(snap.frontier.frontier, []);
});

test("no hardcoded model identifiers in the snapshot source", () => {
  const source = readFileSync(new URL("./companion-snapshot.mjs", import.meta.url), "utf8");
  const forbidden = ["deepseek", "gpt-", "claude", "opus", "sonnet", "haiku", "gemini", "llama", "mistral", "qwen", "cliproxyapi/"];
  for (const token of forbidden) assert.equal(source.toLowerCase().includes(token), false, token);
});
