# #350 Pi runtime resolution: local fix and upstream owner

Measured against `dev` (origin/dev `2aeac18`); PR #351 branch
`ticket/350-role-dispatch`. This note records what this repository fixed,
what it deliberately did not claim, and the remaining upstream defect with
its owner and evidence.

## Local fix (this repository)

`skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs`
`resolveManagedPiRuntime` no longer assumes a flat npm layout and needs no
manual symlink bridge. Candidate sources, in trust order:

1. Verified runtime identity: `argv[1]` inside a managed release.
2. Trusted managed-install metadata (`install/current-version`): the
   release root itself as a package root (`package.json` + `bin.pi`), the
   release lockfile layout (`releases/<v>/node_modules/<pkg>`), and the
   release `.pnpm` store.
3. Package-manager layout from the start directory: flat `node_modules`
   and `.pnpm` stores (`@earendil-works+pi-coding-agent@<v>[_<peers>]`)
   at every ancestor.
4. `import.meta.resolve`, validated the same way.

Every candidate is validated (`validatePiPackageCandidate`) by package
name, exact version against `current-version`, and an existing `bin.pi`
entrypoint file. Pi declares its CLI under `bin.pi` and `exports "."`
without a `main` condition, so no exports-main resolution is involved.
Realpath canonicalization happens only after a candidate is identified,
and only collapses pnpm symlinks for dedupe/entrypoint construction.
Exactly one distinct canonical package resolves; ambiguous,
wrong-version, and missing-entrypoint candidates fail closed with
evidence (`problems`/`rejected` on the result, surfaced by
`inspectManagedPiRuntime`/`assertManagedPiRuntime` and recorded by
`check-environment.mjs` as `pi-managed-runtime` candidates/problems). A
stale candidate is never substituted.

Master preflight wiring: `scripts/check.mjs` ->
`check-environment.mjs` now also records a `pi-list` check. That check
runs cross-process: it parses `pi list` output and verifies only that
the listed package paths exist on disk (failing closed when a listed
path is missing on disk); live names are unavailable cross-process, so
it cannot prove any package is loaded live in a session.
`parsePiList`/`inspectInstalledVsLive`/`assertInstalledMatchesLive` in
`capability-preflight.mjs` provide the installed-vs-live diff, but that
comparison requires the in-process capability report of the SAME session
whose live registry is being checked; a stale session therefore gets an
`BLOCKED: session restart required` restart receipt from that in-session
gate (as `assertLiveAgentCapabilities` already emitted for stale role
reports) rather than a cross-process verdict. A filtered package is distinct:
installed-but-filtered and absent live is `missing-filtered`, and a
restart will not load it live; its remedy is removing the package
filter, not a session restart.

Regression tests (capability-preflight.test.mjs, check-environment.test.mjs):
release-root-package, managed lockfile root, real pnpm symlink into the
store, missing flat bridge (store scan), bin-only, exports-without-main,
missing entrypoint, wrong version, ambiguous, stale loaded runtime
(argv release pruned), stale roles, `pi list` parse + installed-vs-live
diff, `pi list` disk check.

Verified on this host without involving the manual bridge at
`~/.pi/agent/npm/node_modules/@earendil-works/pi-coding-agent`
(a stale symlink-to-`1.9.1` created 2026-12-12):

```text
resolveManagedPiRuntime({ startDir: "/tmp", argv: ["node"] })
  currentVersion: 1.10.0
  entrypoint: ~/.pi/agent/install/releases/1.10.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js
  candidates: [ releases/1.10.0/node_modules/@earendil-works/pi-coding-agent ]
  rejected:   [ wrong-name: releases/1.10.0 (install lockfile root),
                missing-manifest: /tmp/node_modules/..., /node_modules/... ]
  problems: []
assertManagedPiRuntime(...).status == available
```

Dependency policy untouched: no `package.json` dependency or
peer-dependency changes; `minimumReleaseAgeExclude` entries (in the
operator's pnpm workspace, outside this repo) preserved by not touching
them.

## Upstream owner (remaining defect, BLOCKED here)

Owner: `pi-extensible-workflows` (installed `6.4.0`; fork
`vekexasia/pi-extensible-workflows`, `packages/core/src/agent-execution.ts`
`resolvePiRuntime`). The actual child-pane launch resolves the originating
Pi package there, not in this repository: `loadPiPackageDirectory()`
dynamically imports the bare specifier `@earendil-works/pi-coding-agent`
(a peer dependency) from PEW's own install location, and the fallback
uses `import.meta.resolve`. Both depend on Node resolution finding the
peer — the flat bridge or a pnpm peer link. This repository's preflight
can detect and report the stale/missing runtime, but it cannot make PEW
launch a child.

Evidence (this host, 2026-12-12, bridge moved aside and restored):

```text
# createRequire from pi-extensible-workflows/dist/src/agent-execution.js
WITH-BRIDGE (stale symlink -> releases/1.9.1):
  ERR_PACKAGE_PATH_NOT_EXPORTED  No "exports" main defined in
  ~/.pi/agent/npm/node_modules/@earendil-works/pi-coding-agent/package.json
NO-BRIDGE:
  MODULE_NOT_FOUND
```

A fork worktree `.worktrees/bug350` on branch `fix/350-pi-runtime-resolution`
exists with an uncommitted surgical patch to `agent-execution.ts`, but
upstream `npm run build` fails on pre-existing typebox type drift
(`host.ts`), unrelated to that patch (per PR #351 body). No upstream
commit/build/release was attempted from this worktree: different
repository, build blocked upstream.

## Fresh-session proof attempts (NOT PASS)

Disposable repo `/tmp/orch350-proof` (`dev` @ `c0ea6a4`), fresh
`pi -p --no-session` sessions with this worktree's capability-preflight
extension loaded, cleaned `PI_PROVIDER`/`PI_MODEL` env where noted:

| attempt | runId | result |
| --- | --- | --- |
| prose prompt, inherited env | `b75c8875-4387-4811-a2b4-d8967daf581e` | workflow launched (typed budget accepted, valid script, worktree+branch created), failed `UNKNOWN_MODEL Invalid model spec: cliproxyapi/meta/muse-ember-1.1:free:medium` (env-leaked model composition), 0 agent launches, `proof.txt` absent |
| clean env, dictated script | none created | inner driver produced `INVALID_METADATA` |
| clean env, dictated `budgetVersion=1` | none created (x2) | inner driver refused, claiming `budgetVersion` unsupported |
| clean env, opencode-go driver | none | driver hit provider usage limit |
| clean env, prose retry | parroted `b75c8875` | no new run created |

Conclusion: the end-to-end fresh-session proof (scout read-only +
developer file-write in an isolated worktree, no manual bridge) is
**BLOCKED** by (a) the upstream PEW originating-runtime defect above —
without the bridge PEW cannot resolve its peer at all — and (b) driver
model compliance/usage limits in headless `-p` mode. It must be re-run
after the upstream fix is built/released and the manual bridge is
removed. The local resolver and preflight above do not detect this
upstream defect: they validate the managed Pi package and the `pi list`
paths, and both can pass while PEW still cannot resolve its peer without
the bridge. They report `BLOCKED` only for a stale or missing managed
runtime or a listed path missing on disk, not for the PEW peer-resolution
defect, so a passing preflight is not proof that a child can launch.
