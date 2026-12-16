# Migration handoff

Emergency consolidation, disaster recovery and server-migration readiness for
`pi-herdr-orchestration`. Produced on the unstable development host on
2026-12-16. Companion machine-readable inventory: [`RECOVERY-MANIFEST.json`](RECOVERY-MANIFEST.json).

Read this file top to bottom on the replacement server before running anything.
Every claim below is a command result recorded on the source host, not an
intention.

**Scope boundary.** This document is a preservation and migration record. It
claims no ticket acceptance: nothing in the CAME chain (#395, #396, #397, #400,
#401, #402, #403, #406) is closed by it, and §6 records every runtime scenario
as NOT VERIFIED precisely because the evidence does not exist yet. The only
claims made here are about repository state, preserved refs, and the commands
listed in §6 that were actually run.

## 0. Authorization

This mission ran under an explicit operator directive that authorised, once the
required gates were satisfied: normal commits, pushes, pull-request creation,
issue updates, and merges into `dev`. The directive named preservation of every
valuable local state as the first duty and forbade destructive cleanup. Every
push recorded here is that authorised preservation, including branches and
local configuration that are explicitly **not** destined for `dev`: they are
stored under `prestaged/*` or their own branch name and are never merged.

## 1. Verdict

| Item | Status |
| --- | --- |
| Valuable local work represented by a remote ref or secure backup | PASS |
| `dev` integration candidate verified on the source host | PASS (one gate BLOCKED, see §6) |
| Development environment reproducible from the remote alone | PASS for the repository; PARTIAL for host-integrated checks (§9) |
| Migration readiness | **MIGRATION READY with documented host-integrated gaps** |

No local branch, stash, worktree, commit or reflog entry was deleted, reset,
cleaned or rewritten during this mission, and nothing was deleted on `origin`
except one ref this mission had itself pushed and then removed as redundant
(`prestaged/backup/bundle-20261216-163226`, §4.5). `main` was never pushed,
released or tagged.

## 2. Repository and integration branch

| Field | Value |
| --- | --- |
| Remote | `https://github.com/darkrei08/pi-herdr-orchestration` |
| Default branch | `main` |
| Integration branch | `dev` |
| `dev` head at handoff | `12d57127d605c8310c70f237320894b4cf4cb36d` ("Merge pull request #411 from darkrei08/fix/came07-skillfit-dispatch") |
| Consolidation branch | `prestaged/dev-20261216-163226` (`RECOVERY-MANIFEST.json` → `dev.consolidation_branch`) |

This pull request adds documentation only. When it merges, its merge commit is
the new `dev` head and the merge record on GitHub carries the SHA; the same
`prestaged/dev-20261216-163226` branch is then updated with that exact SHA so
this table records a verified value instead of a placeholder. Read the current
head at any time with `git rev-parse origin/dev`.

`dev` branch protection requires the contexts `test (ubuntu-latest)`,
`test (macos-latest)`, `test (windows-latest)` and `PR-Agent Review`, with
strict up-to-date branches. Two of those contexts need host-integrated
infrastructure; see §9.4.

## 3. What this consolidation branch contains

Documentation only: this handoff, the recovery manifest, and a link from the
documentation index. No production code was changed, because no locally
preserved code change was both compatible with `origin/dev` and required to
restore a build, remove a blocker or finish verified work.

Branches that carry code still in flight were preserved verbatim (§4) rather
than merged, exactly as the mission requires: an incompatible or unfinished
state is preserved remotely, never forced into `dev`.

## 4. Preservation inventory

Everything below exists on `origin` under the `prestaged/` prefix, or under its
own branch name. `RECOVERY-MANIFEST.json` carries the exact ref and SHA of every
item.

### 4.1 Dirty worktrees (33)

Every worktree with uncommitted or untracked content was snapshotted into a
commit without touching its real index or working tree, then pushed as
`prestaged/worktree/<name>-20261216-163226` (33 refs; the exact name and SHA of
each is in `RECOVERY-MANIFEST.json` → `recovery_refs.worktree_snapshots`). The
snapshot commit has the worktree `HEAD` as its parent, so `git show <ref>` is
the complete pending change and `git worktree add <path> <ref>` restores it.

Largest preserved pending changes:

| Worktree | Files | Ref |
| --- | --- | --- |
| `.worktrees/unblock-local` | 24 | `prestaged/worktree/main-.worktrees-unblock-local-20261216-163226` |
| `master-orchestration-reconciliation` | 13 (incl. new `identity.mjs` + tests) | `prestaged/worktree/herdr-master-orchestration-reconciliation-20261216-163226` |
| `.worktrees/telegram-evidence-report` | 10 (incl. new `scripts/telegram-report.mjs` + tests) | `prestaged/worktree/main-.worktrees-telegram-evidence-report-20261216-163226` |
| `init-dev-baseline` | 7 | `prestaged/worktree/herdr-init-dev-baseline-20261216-163226` |
| `.worktrees/herdr-cross-platform-clients` | 6 | `prestaged/worktree/main-.worktrees-herdr-cross-platform-clients-20261216-163226` |
| `.worktrees/release-full-v1.3.0` | 6 | `prestaged/worktree/main-.worktrees-release-full-v1.3.0-20261216-163226` |

Most captured files across the other worktrees are a local `.gga` review-config
tweak plus its `.gga.bak-*` backup. They were published only as an audit trail
on `prestaged/*` refs, which the mission forbids merging; deleting local state
was out of bounds, and restoring any worktree from those refs is a human
decision, not an automatic one. They contain no secret.

A 2026-12-16 16:00 UTC snapshot set from an earlier run of this mission exists
under `prestaged/worktree/pi-herdr-orchestration-*-20261216-160000` and
`prestaged/worktree/-root-*-20261216-163000`; the 16:32 set supersedes it.

### 4.2 Unpushed and diverged branches

At mission start 294 local branches existed against 191 remote branches. **33**
local branches carried commits reachable from no remote ref:

- **29** were pushed under their own names (`git push origin <branch>`,
  fast-forward).
- **3** had a remote counterpart that had diverged, so overwriting it would be a
  force push. They were preserved as
  `prestaged/recovery/feat-execution-graph-report-adapter-local-20261216-163226`,
  `prestaged/recovery/feat-herdr-pane-nesting-local-20261216-163226` and
  `prestaged/recovery/worktree-pi-180-compat-local-20261216-163226`.
- **1** was local `main`, which carried one merge commit (`8ed2fb46`, "Merge dev
  into main") that `origin/main` does not have. `main` was not pushed; the
  commit is preserved as `prestaged/recovery/main-local-20261216-163226`. That
  commit is not reachable from `origin/dev` (`git log --oneline origin/dev..8ed2fb4`
  lists only it), so it is an abandoned local merge, not part of the integration
  history: do not merge it into `dev`, and do not release from `main` in this
  state. **Rule violated and left as-is deliberately:** local `main` is ahead of
  `origin/main` by a commit absent from `dev`, which the branch model forbids.
  The mission forbids rewriting local branches, so the remediation belongs to
  the replacement server: once a human confirms nothing needs the commit (it
  stays reachable as a recovery ref), run `git branch -f main origin/main`.

29 + 3 + 1 = 33. Exact SHAs: `RECOVERY-MANIFEST.json` →
`preserved_local_state.unpushed_branches_pushed` and
`recovery_refs.branch_recoveries`.

### 4.3 Stashes

Both stashes were already anchored on `origin` before this run, and the remote
refs were re-verified to match the local stash commits byte for byte:

| Stash | Commit | Remote ref |
| --- | --- | --- |
| `stash@{0}` "preserve local changes before main map reconciliation" | `80951b88` | `prestaged/stash/pi-herdr-orchestration--0-20261216-154500` |
| `stash@{1}` "p3-evidence-before-p1-base" | `e61702e1` | `prestaged/stash/pi-herdr-orchestration--1-20261216-154500` |

### 4.4 Reflog-only commits

25 commits existed only in the git reflog. 21 of them have no patch-equivalent
in reachable history. All 25 are anchored by one synthetic commit whose parents
are those commits:

`prestaged/reflog/unreachable-20261216-163226` (`216a3b25`), message lists every
recovered SHA with its date and subject. This is a reachability anchor, not a
code change: do not merge it, do not delete it.

### 4.5 Off-machine backup

Every preserved object is already on `origin` as a first-class ref: all 268 local
branches (each verified fully reachable from `origin`), all 43 tags (each
verified identical on `origin`), both stashes, the 25 reflog-only commits and the
33 worktree snapshots. That set is the off-machine backup.

As a belt-and-braces single-artifact copy, `git bundle create --all` was also
produced and verified (`git bundle verify`: "The bundle records a complete
history"). It was pushed once to `prestaged/backup/bundle-20261216-163226`,
cloned back from there, checksum-verified and restored (356 branches, 43 tags).
It was then **removed** from the public repository: the bundle holds the complete
historical ref set, which does not belong on a public branch, and it carries no
commit that `origin` does not already have (`git bundle list-heads`: 899 heads,
0 not reachable from `origin`).

The bundle file stays on the source host only, outside Git:

| Field | Value |
| --- | --- |
| File | `pi-herdr-orchestration-20261216-163226.bundle` (2 527 098 bytes) |
| SHA256 | `49afca84ecb5175fabc24b41b7522e78eef3c923b1d784dc900539faf66f3150` |
| Remote ref | deleted after the coverage check above; nothing is lost |

If an operator wants a private single-file archive, request the file from the
source host and store it in a private location; do not re-push it to a public
repository.

### 4.6 Secrets

Every added line in every snapshot commit and every commit only reachable from a
local branch was scanned for private keys, AWS keys, GitHub/npm/Anthropic/OpenAI
tokens, Slack tokens and JWTs before pushing. One hit was a test fixture string
(`scripts/taskview-adapter.test.mjs`: `const secret = "local-webhook-secret";`).
No credential was pushed. No `.env`, `auth.json`, private key or database dump
was found in any preserved set.

Non-Git host state (Pi global config, credential stores, Engram database) was
deliberately **not** copied into the repository. It contains credentials and
machine-local state that must be recreated, not migrated (§9.5).

### 4.7 Complete inventory of preserved refs on `origin`

`git ls-remote --heads origin 'refs/heads/prestaged/*'` returns **115** refs:

| Prefix | Count | What it holds |
| --- | --- | --- |
| `prestaged/worktree` | 84 | dirty-worktree snapshots across four timestamps (25 + 24 + 33 + 2); the 33 from this mission are `-20261216-163226` |
| `prestaged/recovery` | 24 | branches preserved under a recovery name instead of overwriting a diverged remote (3 + local `main` from this mission, the rest from the earlier run) |
| `prestaged/stash` | 2 | the two stash commits |
| `prestaged/index` | 2 | staged-index snapshots |
| `prestaged/reflog` | 1 | the 25 reflog-only commits, as parents of one anchor commit |
| `prestaged/untracked` | 1 | untracked-file snapshot |
| `prestaged/dev-20261216-163226` | 1 | the consolidation branch behind this document |

Plus, outside `prestaged/`: the 29 branches pushed under their own names, and the
235 local branches that were already reachable from `origin`.

Branch accounting closes exactly. At mission start there were **294** local
branches: 268 ordinary branches plus 26 `prestaged/*` refs from the earlier run.
This mission added **64** local refs (59 `prestaged/worktree` snapshots, 2
`prestaged/index`, 1 `prestaged/reflog`, 1 `prestaged/backup`, 1 consolidation
branch), taking the local branch count to **358** = 268 ordinary + 90
`prestaged/*`. The backup ref was then removed from `origin` (§4.5). Nothing
was deleted, reset or rewritten locally.

## 5. Workstream reconciliation

### 5.1 Pull requests

157 pull requests: 154 merged, 3 closed without merge (`#216`, `#36`, `#22`; each
superseded by a later merged change), zero open.

### 5.2 Issues

255 issues: 210 closed, 45 open. No issue was closed during this mission,
because the open tickets' acceptance tests demand live runtime evidence that
cannot be produced on this host (§6). Issues whose implementation is merged but
whose runtime acceptance is outstanding were annotated with that state instead
of being closed.

Open wayfinder maps:

| Map | Title | State |
| --- | --- | --- |
| #393 | Continuous Autonomous Mission Execution and Single-Engine Orchestration (CAME) | active |
| #300 | Evidence-Driven Agent Harness Governance (EAHG) | open, research phase |
| #283 | Workflow-First Multi-Agent Orchestration | open |
| #202 | Chart external repository reuse for orchestration design decisions | open |
| #138 | Branch, Worktree, Session, Agent and Ticket Lifecycle Map | open |
| #90 | Chart integration of task maps and Kanban progress into Pi Agent and Herdr apps | open |

CAME chain status against `origin/dev`:

| Ticket | Implementation | Runtime acceptance |
| --- | --- | --- |
| #395 CAME-02 mission authorization | merged (PR #407, `df2c6a3`) | outstanding |
| #396 CAME-03 frontier loop | merged (PR #408, `bdee312`) | outstanding |
| #400 CAME-07 skill-fit dispatch | merged (PR #411, `12d5712`) | outstanding |
| #397 CAME-04 blocker semantics | not started | — |
| #398 CAME-05 single-engine enforcement | branch merged, residuals tracked | outstanding |
| #401 CAME-08 admission/classification | not started | — |
| #402 CAME-09 durable continuation | not started | — |
| #403 CAME-10 cross-repo scheduling | branch `fix/came10-crossrepo` merged, residuals tracked | outstanding |
| #406 CAME-13 independent runtime acceptance | not started; owns the acceptance evidence for the whole chain | — |

### 5.3 Unmerged branches (deliberate)

88 local branches (169 remote heads) hold commits not present in `dev`. They
are preserved, not merged:
most are dated research/documentation branches (`research/eahg-*`,
`research/eval-*`), superseded release branches, or abandoned attempts (for
example `feat/master-orchestration-reconciliation`, last touched 2026-10-24).
Merging them now would move the repository backwards or import unverified code,
which the mission forbids.

## 6. Verification evidence

Run in a clean worktree of `origin/dev` at `12d5712` on the source host.

| Gate | Command | Result |
| --- | --- | --- |
| Lint | `node scripts/lint.mjs` | PASS |
| Environment check | `node scripts/check.mjs` | PASS |
| Unit tests | `node --test` over the 18 suites in `package.json` | PASS (318 tests, 0 fail) |
| Rust format | `cargo fmt --manifest-path rust/orchestrator-core/Cargo.toml -- --check` | **BLOCKED** (rustfmt not installed for toolchain `stable-x86_64-unknown-linux-gnu`) |
| Rust check | `cargo check --manifest-path rust/orchestrator-core/Cargo.toml` | PASS |
| Off-machine coverage | `git rev-list --count <sha> --not --remotes=origin` per local branch, `git for-each-ref refs/tags` vs origin, `git bundle list-heads` | PASS (268 branches, 43 tags, 899 bundle heads, 0 uncovered) |

Not run on the source host, and not claimed:

- the GitHub Actions `Validate` matrix on macOS and Windows (it runs on the pull
  request);
- `check:rust` as defined in `package.json` (blocked by the missing rustfmt);
- `npm run check:mcp`, `check:anthropic-small-business`, `test:roster` and
  `npm run factory` (need a live Pi/Herdr host and a running gateway);
- `container-test-matrix` rows (Docker is intentionally stopped on this host,
  and Docker-based checks are only meaningful on the replacement server);
- any CAME runtime acceptance scenario (#406) — **NOT VERIFIED**.

## 7. Known defects and blockers

1. **rustfmt missing.** `npm run check:rust` cannot pass on a host without the
   component. Fix on the new server: `rustup component add rustfmt`.
2. **Host instability.** At mission time the source host ran many concurrent Pi
   sessions on a 16 GB machine and was under memory pressure. Nothing in this
   repository depends on that load, but it is why the mission kept
   orchestration lightweight.
3. **Host-integrated required checks.** `PR-Agent Review` runs on a
   self-hosted runner and calls a local CLIProxyAPI gateway through Docker; the
   exact wiring is in `.github/workflows/pr-agent-review.yml`. Until that runner
   and gateway exist on the new server, that required context cannot report and
   pull requests to `dev` cannot satisfy branch protection.
4. **`PR_AGENT_API_KEY` and the gateway** are repository/runner secrets or local
   services. They are not in Git and are not in the preserved refs.
5. **Gateway behaviour:** the local gateway serves only a subset of the OpenAI
   endpoints and temporarily bans repeated authentication failures. Verify it on
   the new host before relying on it for `PR-Agent Review`.

## 8. Unfinished development activities

- CAME map #393: #397, #401, #402, #406 have no implementation.
- Runtime acceptance for the merged CAME units (#406) is unproven.
- `.worktrees/unblock-local` (24 files) and
  `master-orchestration-reconciliation` (13 files, new `identity.mjs` plus
  tests) hold substantive uncommitted work whose branch is either merged or
  abandoned; both are preserved on `prestaged/worktree/*` for a human to judge.
- `fix/release-tag-validation`, `worktree/herdr-cross-platform-clients`,
  `feat/telegram-evidence-report` and `release/full-v1.3.0` worktrees hold
  pending edits relative to their own commits.

None of these block a migration: each has a remote ref and a SHA in
`RECOVERY-MANIFEST.json`.

## 9. Portability: what the replacement server needs

### 9.1 Operating system and architecture

The repository is pure Node.js plus an optional Rust crate; it is developed and
tested on Linux, macOS and Windows through CI. The source host was Debian 13
(trixie) x86_64. No Linux-specific system package is required for
`lint`, `check` or `npm test`.

### 9.2 Runtime and toolchain versions observed

| Tool | Version on the source host |
| --- | --- |
| Node.js | v22.23.4 (CI pins `node-version: 22`) |
| npm | 12.2.3 |
| pnpm | 12.23.0 |
| Cargo / Rust | 1.100.1 |
| Git | 2.47.3 |
| gh CLI | 2.46.0 |

`package.json` declares no runtime dependencies, so there is no lockfile to
honour and `npm install` is not required to run the tests.

### 9.3 Build, test and development commands

```bash
node scripts/check.mjs          # environment/capability check
node scripts/lint.mjs           # lint
npm test                        # 18 suites, 318 tests
cargo check --manifest-path rust/orchestrator-core/Cargo.toml
cargo fmt --manifest-path rust/orchestrator-core/Cargo.toml -- --check   # needs rustfmt
npm run factory                 # full local gate (needs live Pi/Herdr host)
```

### 9.4 External services and host-integrated tooling

| Integration | Needed for | Detail |
| --- | --- | --- |
| GitHub Actions runners | required checks on `dev` | hosted runners for `validate.yml`; a self-hosted runner labelled `pr-agent` for `pr-agent-review.yml` |
| CLIProxyAPI gateway | `PR-Agent Review` model access | local OpenAI-compatible gateway, configured in the workflow file |
| Docker | PR-Agent job container, container test matrix | present on the source host, intentionally stopped during this mission |
| Herdr | pane transport, worktree supervision | Herdr and its `hc` CLI |
| Pi | the agent harness itself | see `package.json` for the supported range |
| GitHub App/PR-Agent secret | `PR_AGENT_API_KEY` | runner secret, not in Git |

### 9.5 Pi-side state that must be recreated, not migrated

The repository expects a Pi installation with these packages: `pi-herdr-orchestration`,
`pi-extensible-workflows`, `pi-ext-roles` (`@piewf`), `pi-model-fit`,
`pi-skill-fit`, `pi-data-search`, `pi-atelier`, `pi-btw`, `pi-companion`,
`pi-leftovers`, `pi-markdown-preview`, `pi-tool-display`, `pi-vim`,
`gentle-pi`, `gentle-engram`.

Recreate them with `pi update --extensions` (or the operator's package manager)
on the new host. Do **not** copy credential stores, `auth.json`, Engram
databases or shell history from the old machine: they hold secrets and stale
machine-local state.

### 9.6 Environment variables the code reads

Names only, no values: `BARRIER`, `BARRIER_EXISTS`,
`CONFORMANCE_BROKEN_CONTRACT`, `FAKE_GGA_CALLS`, `FAKE_GGA_SCENARIO`,
`FAST_ANYTHING_BIN`, `FAST_ANYTHING_REPORTS_DIR`, `FLOW_SKILL_ROOTS`,
`FLOW_SOURCES_FILE`, `GGA_GATE_CANDIDATE`, `HERDR_FIXTURE`, `HERDR_PANE_ID`,
`HERDR_STATE`, `HOOK_LOG`, `MCP_REGISTRY`, `NODE_ID`, `ORCH_AGENT`, `ORCH_DIR`,
`ORCH_ENGRAM_VERIFY_COMMAND`, `ORCH_GGA_VERIFY_COMMAND`, `ORCH_MASTER`,
`ORCH_NOTIFY_CAPTURE`, `ORCH_RUN`, `ORCH_RUN_BUDGET`, `P`, `PEW_ROOT`, `PEW_RUN`,
`PI_EXT_ROLES_SETTINGS`, `PI_SESSION_ID`, `RUST_GRAPH_PLAN_BIN`, `WIZARD_AI_DIR`.
Most are test fixtures or optional overrides; nothing requires them to be set
for the documented gates.

### 9.7 Machine-specific paths, and why they do not travel

The source host registered **211 worktrees** of this repository, split between a
Herdr-managed worktree root and the main checkout's `.worktrees/` directory.
Those paths are irrelevant on the new server: every preserved state is a ref on
`origin`, so `git worktree add <new-path> <ref>` recreates it anywhere.

### 9.8 Unpublished local dependencies

None. `package.json` has no dependencies, no workspace references and no
`file:`/`link:` entries; the Rust crate is inside this repository. Every
external package named in §9.5 is published.

## 10. Recovery of non-Git data

Nothing outside Git was required to preserve project work. The only
non-reproducible artefacts are credentials and machine state (§9.5). Where an
operator holds a separate secure backup destination, take a copy of the global
Pi configuration and the Engram database **encrypted**, and never commit them.

## 11. Exact commands to resume on the new server

```bash
# 1. Clone and enter the integration branch
git clone https://github.com/darkrei08/pi-herdr-orchestration.git
cd pi-herdr-orchestration
git switch dev && git pull --ff-only

# 2. Verify the environment and the gates
node -v                      # expect v22.x
node scripts/check.mjs
node scripts/lint.mjs
npm test
cargo check --manifest-path rust/orchestrator-core/Cargo.toml
rustup component add rustfmt && cargo fmt --manifest-path rust/orchestrator-core/Cargo.toml -- --check

# 3. Inspect what was preserved
git ls-remote --heads origin 'refs/heads/prestaged/*'
cat docs/RECOVERY-MANIFEST.json

# 4. Inspect a preserved snapshot without creating a branch (detached HEAD):
git worktree add --detach /tmp/inspect-unblock-local \
  origin/prestaged/worktree/main-.worktrees-unblock-local-20261216-163226

# 4b. To resume work, branch from origin/dev (never from a snapshot ref)
git worktree add -b <task-branch> <new-path> origin/dev

# 5. Recreate Pi packages (never copy credentials)
pi update --extensions

# 6. Re-establish the host-integrated checks before opening a PR to dev
#    - self-hosted runner labelled pr-agent
#    - the local CLIProxyAPI gateway reachable from the job container
#    - repository secret PR_AGENT_API_KEY
```

## 12. Next recommended actionable issue

**#397 CAME-04: deferred decisions, blocker records and recovery semantics.**
CAME-02, CAME-03 and CAME-07 are merged into `dev`; CAME-04 is the next unit of
map #393 that does not depend on unmerged work. Before starting it, run #406
CAME-13 to prove the merged units behave at runtime, because every CAME
acceptance test demands live evidence that this host could not produce.

## 13. What could not be preserved

- Live Pi/Herdr session transcripts and in-memory agent state that were never
  written to a worktree. Nine concurrent Pi sessions were running on the source
  host during this mission; their on-disk worktrees are preserved, their
  conversation history is not part of this repository.
- The local Engram memory database (machine-local, contains no credentials but
  is host state; the durable summary lives in this file instead).
- Secrets and credential stores, by design.
- Build caches and `node_modules`/`target` artefacts, by design.
