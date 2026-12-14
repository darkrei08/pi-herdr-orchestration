# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.13.0] - 2026-12-13

### Added

- **Pi Harness Governance CLI (`pi-harness-governance`, EAHG)**: `scripts/pi-harness-governance.mjs` with tests, SSG governance-events catalog, and `docs/governance-cli.md` / `docs/governance-events.md`. Governance companion slice stays in `pi-companion`; this package owns the harness-governance surface.
- **Review gates (landed on `dev` since 1.12.1, in earlier merges)**: GGA gate (`scripts/gga-gate.mjs`), PR-Agent gate evaluator (`scripts/pr-agent-gate.mjs`), PR-Agent review workflow on `workflow_run` with fail-closed check-run publishing, and a release reconcile workflow. This release PR adds no workflow or gate code; #328 controlled-path evidence remains tracked separately.
- **Release classification and staged publish**: `scripts/release-classify.mjs` plus a rewritten publish workflow (direct/staged modes, tag==version verification, provenance via npm trusted publishing).
- **Conformance and hook-order evidence**: deterministic conformance scenario (`scripts/conformance-scenario.mjs`, #337), runtime `before_agent_start` hook-order probe and measurement record (#333).
- **Mailbox residuals (#288)**: E8 reviewer-report link and E9 bounded provider-unverified override in the orchestrator mailbox.
- **Companion transport**: `companion-transport.mjs` alongside the snapshot/controller governance slice.
- **ICM documentation restructure**: catalogs at `docs/README.md`, `docs/architecture/INDEX.md`, and `docs/agent-harness-governance/CONTEXT.md`; dated evidence and compatibility records moved to `docs/evidence/` and `docs/compatibility/` shelves with history preserved.

- **Universal bootstrap B3 check/dry-run/apply (`init-repository.mjs`, #331)**: `--check` read-only verification (0 initialized-ok, 1 NOT_INITIALIZED/conflict/misconfigured, 2 BLOCKED_UNVERIFIED, coded `CODE:` reasons) exempt from the baseline block, which now gates only `--apply` while dry-run still prints the full plan from non-baseline branches. Engram identity is canonical in the git common dir (divergent per-worktree identities are reported, never created or overwritten); apply writes are temp-file + rename behind a PID lock with stale-lock stealing and an append-only journal in the common dir; targets are handled with `lstat` semantics so broken symlinks fail coded (`BROKEN_SYMLINK`) instead of being followed or overwritten.

### Fixed

- **Actions startup failures (#328, #375)**: `${{ cancelled() }}` in step `env:` made GitHub reject the whole workflow file at push validation, failing every push run. Publish/review steps now use `if: always()` plus `job.status`.
- **Governance binary renamed (#376)**: `pi-governance` -> `pi-harness-governance` (the unscoped `pi-governance` npm name belongs to an unrelated ACP permission extension; any future separable package ships unpinned as `npm:pi-harness-governance`).
- **Typed wayfinder reference classification in snapshots (`companion-snapshot.mjs`)**: map-body refs are classified snapshot-side as child, hard-dependency, advisory, external-repo, decision-history, research-evidence or cross-map (`classifyIssueRefs`, per-map `references`/`referenceSummary`/`unknownReferences`). Unclassified prose refs are advisory (`prose-mention`) and no longer UNKNOWN the frontier; UNKNOWN is reserved for unresolved child/hard-dep refs, ambiguous external refs and dependency cycles (members named). Historical map bodies are never rewritten.

## [1.12.1] - 2026-12-13

### Fixed

- **Mailbox terminal-journal gate (`mailbox.mjs`, #353)**: `READY` transitions now fail closed unless the report claims a PEW run joined to the reporter session or carries a pinned role/agent binding (`terminalJournal: "legacy"` is the explicit opt-out for pre-journal flows). CLOSED sibling inventory is no longer short-circuited by a bound stamp, and replies on CLOSED tasks are refused.
- **macOS test paths (#350)**: capability-preflight fixtures realpath their temp roots so expected entrypoint paths match resolver output under the macOS `/var` -> `/private/var` symlink. Test-only change; CI green on ubuntu, macos, and windows.

## [1.12.0] - 2026-12-13

### Added

- **Governance companion (`skills/pi-herdr-orchestrator/scripts/companion-snapshot.mjs`, `companion-controller.mjs`, `docs/architecture/adr-002-governance-companion.md`)**: deterministic, read-only governance snapshot over the five wayfinder maps (#283, #300, #138, #202, #90) with fail-closed UNKNOWN handling for unrecognized states, unproven claims, truncated child lists and unclassified references, plus a bounded read-only command controller (exact `--limit` integers, pathspec-magic refusal except containment-checked `:(literal)`, index-aware fingerprinting). Refs #283, #300, #138, #202, #90.

### Fixed

- **Pi runtime resolution after pnpm layout change (`capability-preflight.mjs`)**: the managed Pi runtime is now resolved by walking `node_modules` with realpath collapse (bin-only CLI declarations accepted) instead of `import.meta.resolve`, and stale role capability reports fail closed with the exact session-restart remedy. Fixes PiWorkflow role dispatch breaking after `pnpm update`. Refs #350.

## [1.11.1] - 2026-12-11

### Documentation

- **EAHG governance evidence (`docs/agent-harness-governance/`)**: sanitized Evidence-Driven Agent Harness Governance research promoted (IMP-01, #327): ownership matrix, Repository Engineering Contract, live-host inventory (sanitized derivative), dependency/event-cascade graph, skill matrix, campaign register, benchmark protocol, relay ADR, lifecycle architecture, decision table, and the seeded machine-readable registry (28 components, 61 edges). Refs #300.
- **Archify architecture diagram (`docs/archify/pi-herdr-orchestration.svg`)**: the README intro now shows an [Archify](https://github.com/tt-a1i/archify)-generated architecture diagram (Master control plane, Department Chiefs, PiWorkflow scheduler, Workers in isolated worktrees, mailbox evidence, integration gate) exported as a static SVG for the README.

## [1.11.0] - 2026-12-10

### Added

- **Mailbox run history (`mailbox.mjs`)**: `mailbox history --run R [--task T] [--json]` lists every mailbox entry of a run (task records plus `events.jsonl`) joined with the Git worktree inventory, the branch's ahead/behind and upstream state, checks and evidence ref. A removed worktree renders as missing instead of failing, and the join test compares worktree paths canonically on every platform (Windows drive-letter case, 8.3 short names, slash direction). Refs #247.
- **Experimental change-aware test selection (`scripts/test-changed.mjs`)**: maps changed files to test files through transitive static imports and takes one conservative union diff of committed, staged, unstaged and untracked changes against the base (deletions included, renames as deletion plus addition), falling back to the full suite on any unmapped file, dynamic import or `require`, subprocess dependency, package manifest, CI workflow, baseline, build config, fixture, unreadable inventory or empty inventory, and printing the file and reason for every fallback. It fails closed on unresolved imports, unreadable files, an empty inventory and runtime dependencies (a test reaching one is always selected); an empty selection is reported as unverified with exit code 2, and `--run` executes the selection (the full suite on fallback) and propagates its exit code. It stays an experimental opt-in tool (`npm run test:changed`): the measured static mapping covers 78% of source files, every sampled commit still fell back to the full suite, and the full suite takes 7.1 s, so #260 stays open. Refs #260.
- **Per-tool-call timing (`execution-graph.mjs`)**: worker nodes project `toolCallTimings` (`toolCallId`, `durationMs`, optional `isError`) from `pi-workflows:tool-timing` transcript entries exposed as `transcripts[agentId]`, joined fail-closed by run, agent transcript and tool-call id. Malformed, negative, timestamp-inconsistent, duplicated, name-mismatched and unmatched entries are dropped, and a call without a unique match exposes no timing field at all: an unknown duration is never rendered as `0` or `null`. `toolCalls` stays exactly the persisted `{id, name, state}` projection, so no field is fabricated onto the `AgentRecord`. Refs #267.
- **Herdsman boundary policy (`docs/pi-herdsman-boundary.md`)**: records the Herdsman control-plane boundary as repository policy (forbidden registrations and actions, run-id isolation, the task mailbox collision failure, a decision table), linked from `AGENTS.md`. Refs #264.
- **Lifecycle and cleanup research (`research/lifecycle-model/FINDINGS.md`, `research/worktree-cleanup/FINDINGS.md`, `research/04-prototype-runbook/lifecycle-runbook-prototype.md`, `research/04-prototype-runbook/cleanup-gate-decision.md`)**: the reviewed lifecycle and cleanup contracts for the #138 map (#142, #143), with their base refs aligned to `origin/dev`.

### Documentation

- **Work-completion rules (`references/quality.md`, `references/reporting.md`)**: the two references now own three work-completion rules (probe before declaring blocked, reply hygiene, end-to-end change completion), with a doc-contract test; a fourth rule was discarded as already owned. Refs #248.

### Fixed

- **Worktree capability preflight (`capability-preflight.mjs`)**: `inspectWorktreeCapability` and `assertWorktreeCapability` now fail closed before any agent launch instead of passing silently. A `withWorktree` dispatch from a layer that does not support it is rejected: a subagent script, where the runtime fails with `INVALID_METADATA`, or a scoped step that needs `tools.*`, which the scope does not provide. The layer and the call form have no default, so an unstated fact is unsupported rather than assumed top-level/direct, and the preparation hook rejects a `worktree` agent option that the runtime ignores, which would otherwise let two "isolated" children share the caller checkout. `references/execution.md` states the top-level-only, no-alias and script-tools rules with their failures. Refs #261.

## [1.10.0] - 2026-12-09

### Added

- **Execution graph observability (`execution-graph.mjs`)**: worker nodes now carry the model, token accounting (input/output/cacheRead/cacheWrite/cost), tool-call state, attempt errors and agent duration that PiWorkflow already records, plus a bounded per-model cost aggregate (`MAX_MODEL_TOTALS = 50` with explicit truncation reporting). An unknown value stays `null`, never `0`, and a field missing in any contributing attempt stays unknown instead of a partial sum; attempts without a model land in an explicit `unknown` bucket so the per-model totals reconcile with the run total. Cumulative snapshots are deduplicated per run id. No new store, price catalog, dependency or telemetry backend. Per-tool-call timing is not projectable because the persisted record keeps only id, name and state (#267). Refs #243.
- **Bounded review scope (`review-contract.mjs`)**: review scope is planned and hashed before Guardian Angel runs (deterministic grouping, 40 files per group, 4000-token budget, per-file rule text, `scope_digest` recorded in `evidence_binding`), and every finding position (`path`, `start_line`, `end_line`, quoted snippet) is verified against the candidate tree before a review can reach READY. An ambiguous match is rejected, not guessed. Refs #242.
- **Attach and continue (`references/supervision.md`)**: operator procedure for a stalled child, with the no-receipt caveat and the continuation-evidence rule (new session JSONL turn plus a higher-`seq` mailbox report), and the single-writer rule per worktree. Refs #245.
- **Live terminal visibility (`references/live-visibility.md`)**: when to use a Herdr pane instead of the Pi `bash` tool, how to watch, search and gate output, inspect process state, answer prompts, reconnect and identify panes, and why display truncation is not data loss. Refs #246.
- **In-tree project memory (`.ai/`)**: `CONTEXT.md`, `conventions.md`, `directives.md`, `todo.md`, `problems.md`, `changelog.md`, `manifest.yml` and ADRs, with `references/memory.md` stating that `.ai/` Markdown is authoritative and Engram is the local query cache rehydrated by `aimem bootstrap`. Refs #244.

### Documentation

- **Registered-function arguments (`references/execution.md`)**: `args` must be a structured object for object-input functions; a JSON-encoded string is rejected before any agent launch by a guard that the test extracts from the document itself. Refs #241.
- Remote command state: `herdr pane process-info` observes the local pane, so it cannot establish remote state; verify on the remote side or with an application-level signal. Refs #269.

## [1.9.0] - 2026-12-09

### Added

- **Bounded loop and advisory lessons (`loop-supervisor.mjs`, `lessons.mjs`, `extensions/index.mjs`)**: a blocking finding now becomes at most one bounded retry instead of an unbounded fix/review ping-pong. `orch_loop_step` decides from the persisted graph and the mailbox reports, applies at most one existing graph `retry`, writes one round report, and returns the `repo-orchestrator/loop/v1` record; there is no new state file, scheduler or review engine. The round counter is `retry_count` maximized with `agent_launches`, the cap is `min(policy, graph maxRetries, 3)`, a pending ask or a budget block stops the loop, a repeated call replays instead of retrying twice, and the same finding twice stops as `stalled`. Lessons are project-scoped Engram observations with a stable `topic_key`, five independent staleness reasons and a five-lesson injection bound; they inform the fix stage and can never change a check, a review or a mailbox state. Contract and design: `references/loop-and-lessons.md`, `docs/issue-254-loop-and-lessons-design.md`.

## [1.8.8] - 2026-12-08

### Documentation

- **Contribution policy (`CONTRIBUTING.md`, `.github/pull_request_template.md`, `.github/ISSUE_TEMPLATE/`)**: a contributor was told to branch from `main` while `AGENTS.md` makes `dev` the integration branch, and the validation gate named only `npm run check`, the environment check, so tests and lint never ran. The base, the rebase target and the `git switch` example now name `dev` and `origin/dev`; the gate runs `npm test && npm run lint && npm run check` in both the policy and the pull request template; `.github/ISSUE_TEMPLATE/` adds bug and scope examples, and the scope template requires those same commands as its acceptance criteria.
- **Delegation policy (`skills/pi-herdr-orchestrator/SKILL.md`)**: PiWorkflow is the only delegation path. Native subagents, `pi-herdsman` agent tools and `gentle-ai` delegation are forbidden for orchestrated delegation.
- **Remote access (`scripts/remote-access/enable-windows-ssh-admin.ps1`)**: added the Windows OpenSSH administrative setup script.
- **Pi Agent 1.8.0 Compatibility (`docs/pi-1.8.0-compatibility.md`)**: records the managed upgrade from Pi 1.7.0 to 1.8.0, the full installed-package and direct-extension matrix, the `pi-herdr-orchestration@1.8.10` registry blocker, the `pi-tool-display` peer-range gap, and the verified global/project startup probe.
- **Pi Runtime Compatibility (`docs/pi-runtime-1.7.0-compatibility.md`)**: the recorded compatibility baseline still described Pi 1.5.2 and `pi-vcc` 0.11.2. The audit now scopes the 1.8.7 install proof to parent sessions on the default profile, records the outstanding dotenv 1.8.1 pin and release back-merge as unauthorized next actions, inventories the package and direct-extension load sources, proves with recorded child runs on Pi 1.7.0 and 1.8.0 that the supported routed-child loadout excludes `pi-herdr-orchestration`, corrects the `pi-model-fit` dev-worktree command and the explicit #191 closure path, and adds an isolated Pi 1.8.0 startup probe. Recorded evidence and selected command-output excerpts are in `docs/release-cycle-evidence-20261203.md`.

## [1.8.7] - 2026-12-03

### Fixed
- **npm Tarball Availability (`package.json`)**: `1.8.6` was accepted by the registry (`npm publish` reported success and the packument lists the version) but its tarball answers `404`, so `npm pack pi-herdr-orchestration@1.8.6` and any install pinned to it fail while `1.8.5` downloads normally; the publish workflow's tarball verification is what caught it. This patch republishes the same content so the `latest` tag points at an installable artifact.

### Documentation
- **Automated Review (`docs/development-flow.md`)**: the Review phase now documents the PR-Agent workflow, its `pr-agent` runner, the single persistent review comment, and why it triggers on `workflow_run` instead of `pull_request_target`.

## [1.8.6] - 2026-12-03

### Fixed
- **Review Workflow Trigger (`.github/workflows/pr-agent-review.yml`)**: `pull_request_target` never started in this repository, so every review run ended in `startup_failure` with zero jobs, including after the concurrency group and the step environment stopped using the unavailable `inputs` context. The review now triggers when the `Validate` workflow completes: the executed definition is always the default-branch copy, no pull-request code is checked out, and the review starts only after the checks it reports on have finished.

## [1.8.5] - 2026-12-03

### Fixed
- **Review Workflow Event Inputs (`.github/workflows/pr-agent-review.yml`)**: the step environment still read `inputs.pr_number`, a context that exists only for `workflow_dispatch`, so every `pull_request_target` run was rejected at startup even after the concurrency group stopped using it. The dispatch value now comes from `github.event.inputs.pr_number`, which is part of the event payload for every run, and no expression reads `inputs` any more.
- **Extension Idempotence (`extensions/workflow-autostart.mjs`, `extensions/capability-preflight.mjs`)**: a package installed in both scopes loads each extension file twice, and the workflow registry rejects a duplicate preparation hook name, so `pi --help` printed `Failed to load extension: Agent preparation hook already registered: herdrWorkflowLoadout` on every invocation and the second copy never registered. Both extensions now skip registration when their hook name is already present.

## [1.8.4] - 2026-12-03

### Fixed
- **npm Publish Tarball (`package.json`)**: `files` listed the whole `rust` directory, so the cargo output produced by `check:rust` before the publish step entered the tarball. `target/debug/graph-plan` is a hard link and npm rejects those, so the registry answered `E415 Unsupported Media Type ... Hard link is not allowed` and 1.8.3 never reached npm. The manifest now names the four published Rust paths (`Cargo.lock`, `Cargo.toml`, `src`) instead of the directory; the same `npm pack --dry-run` that listed 154 `target/` entries lists none.
- **Review Workflow Concurrency (`.github/workflows/pr-agent-review.yml`)**: the concurrency group fell back to `inputs.pr_number`, a context that does not exist for `pull_request_target`, so every review aborted at startup with a workflow-file failure and posted nothing. The fallback is `github.run_id`.

## [1.8.3] - 2026-12-03

> Tagged, never published: the registry rejected this version's tarball with `E415 ... Hard link is not allowed`. `1.8.4` carries the packaging fix.

### Added
- **PR-Agent Review Workflow (`.github/workflows/pr-agent-review.yml`)**: pull requests had no automated reviewer in CI; the review gate ran only as a local pre-commit hook, so a PR opened from another machine merged with whatever the author ran. The workflow runs the pinned `pragent/pr-agent` image on a self-hosted runner labelled `pr-agent`, points it at the local CLIProxyAPI endpoint with `codex-auto-review`, reviews `opened`, `synchronize`, `reopened` and `ready_for_review` events, reads the PR number from the event through an environment variable instead of shell interpolation, runs only for pull requests whose head repository is this one because the runner has host networking, serialises reviews per PR, leaves auto-approval off so a bot review never counts as the approval that publishes, and skips bot-triggered runs so its own comment cannot re-trigger it. It triggers on `pull_request_target`, so the definition that executes is the base-branch one and a pull request that rewrites the workflow cannot run its own version with the runner and the secrets; no pull-request code is checked out, because the reviewer only reads the diff through the API. Secrets reach the container through a private `--env-file` rather than `-e NAME=value`, which would publish them in the docker command line to every local process for the lifetime of the run. The review settings travel as container environment (`CONFIG__RESPONSE_LANGUAGE`, `PR_REVIEWER__NUM_MAX_FINDINGS`, `PR_REVIEWER__EXTRA_INSTRUCTIONS`) instead of a `.pr_agent.toml` in the repository: the container has no checkout, and configuration that a pull request can edit must not decide how that same pull request is reviewed.
- **Test Count Guard (`scripts/test-all.mjs`, `scripts/test-count-baseline.json`)**: `npm test` spent its whole run in `node --test` without knowing how many tests it executed, so a change that deleted or skipped tests still exited 0. The wrapper now runs the suite with a TAP reporter into a per-run temporary directory next to the human-readable output, parses the executed total from the final TAP summary line, and compares it with the committed baseline: fewer tests exits non-zero and prints both numbers, an equal or higher total keeps the suite status and leaves the baseline alone, unreadable output is a hard failure, and `--update-baseline` rewrites `scripts/test-count-baseline.json` only after a passing suite. `scripts/test-all.test.mjs` covers every branch with injected spawn and file fakes.

### Fixed
- **Capability Preflight Loading (`extensions/capability-preflight.mjs`)**: the preflight guarded module *resolution* but not module *loading*, so an install where `pi-extensible-workflows` resolves while its own `@earendil-works/pi-coding-agent` import does not crashed the extension load with `ERR_MODULE_NOT_FOUND` instead of registering no hook. `loadWorkflowRegistry` now applies the same missing-module guard to `await import(registryUrl)`, skips the preflight for both an absent and an unloadable registry, still propagates every other failure, and accepts injected resolve/import functions so `extensions/capability-preflight.test.mjs` covers all four paths.
- **Test Discovery (`scripts/test-all.mjs`, `package.json`)**: `npm test` ran a hand-maintained list of 31 files while the repository tracks 33 test files, so `scripts/graph-plan-rust.test.mjs` and `skills/pi-herdr-orchestrator/scripts/execution-graph.test.mjs` never executed and any new test file was silently excluded. The test command now discovers every tracked or untracked `*.test.mjs` through `git ls-files` and passes the full list to `node --test`; `scripts/test-all.test.mjs` fails when a tracked test file is not discovered.

### Documentation
- **Dependency Pins (`README.md`)**: the README pinned `pi-extensible-workflows` v6.3.0 and `@piewf/pi-ext-roles` v0.2.0 while the installed runtime resolves 6.4.0 and 0.2.1, and the roles section named a preparation hook (`registerRolePreparationHook`) that the package does not export. The pins now match the installed versions and the adapter is described as the isolated `@piewf/pi-ext-roles/workflow` export that registers `agentPreparationHooks.roles`.

## [1.8.2] - 2026-12-02

### Fixed
- **Registry Host Package Resolution (`package.json`)**: declare Pi host-provided packages as wildcard peer dependencies so registry-installed extensions resolve the same host module roots as git-installed packages.

## [1.8.1] - 2026-12-02

### Fixed
- **Cross-Platform Path Comparison (`scripts/first-session-bootstrap.mjs`)**: the first-session verification compared the pane's echoed `pwd` with the native `resolve()` spelling, so a forward-slash worktree path (what Git itself reports on Windows) never matched, and the prompt poll consumed its whole 60s deadline before reporting a false negative. The echoed text and the expected path are now normalized (separators and case) before the containment check.

## [1.8.0] - 2026-12-02

### Added
- **Repository-Wide Bootstrap (`scripts/first-session-bootstrap.mjs`, `scripts/init-repositories.mjs`)**: initialization is generalized from one repository to any repository. Per-repository tab and lead identity are derived, linked worktrees are deduplicated by common Git directory, an external dev worktree is reused only when it is on the baseline, and `npm run init-repos -- --parent <dir>` scans and plans every repository under a bounded parent.

### Fixed
- **Bootstrap Baseline Gate**: one exported baseline definition and predicate now serve the guard, the single-repository initializer and the bulk wrapper: branch `main`, or a detached HEAD at `refs/remotes/origin/main`. Documentation states the same definition, so a detached baseline checkout is no longer described as refused while being accepted.
- **Settings Preservation**: an explicit `enableFullyInspectableMode` other than `true` and an `extensionSettings` value that is not a plain object are rejected before mutation instead of being silently rewritten.
- **Workspace Identity**: Herdr workspace reuse requires repository path identity, so a workspace with the same label in another repository is a conflict, not a match.
- **Post-Prompt Verification**: the bootstrap re-derives HEAD and working-tree state after the lead prompt, including ignored paths, and fails with the changed paths when HEAD moved, a tracked or untracked path changed, or the lead committed. Pre-existing dirty state is not attributed to the lead, and a pass is evidence rather than trust.
- **Skill Registry Completion**: an incomplete registry is completed instead of accepted. Catalog paths become portable, missing documented skills are appended in place, a malformed catalog row is replaced by its canonical row, and operator rows and notes stay verbatim.
- **Dry-Run Truthfulness**: a dry run reports an unavailable or conflicting Herdr as `BLOCKED` and exits non-zero instead of printing a plan as success.
- **Worktree Lifecycle (`scripts/worktree-factory.mjs`)**: lifecycle inspection and cleanup default to the dev baseline; `create` exits before planning when `--base` is neither `origin/main` nor `dev`; promotion re-reads the target worktree branch and HEAD immediately before the fast-forward merge; cleanup rechecks live settings against the registered branch and path.

### Tests
- **Bootstrap and Discovery (`scripts/first-session-bootstrap.test.mjs`, `scripts/init-repositories.test.mjs`, `skills/pi-herdr-orchestrator/scripts/init-repository.test.mjs`)**: 334/334 tests passing, lint clean, `check:strict` with zero required failures.

## [1.7.11] - 2026-12-01

### Fixed
- **Cross-Platform Worktree Lifecycle (`scripts/worktree-factory.mjs`)**: macOS symlink aliases (`/var` to `/private/var`), Windows main-module guard (`pathToFileURL`), 8.3 short-name versus long-name mismatches and UNC `\\?\UNC\` prefixes now resolve to git's own path spelling with branch-name matching; live settings paths normalize safely with a home-directory default; cleanup re-resolves `origin/main` before and after branch deletion and restores the branch with an atomic create-only write if containment was lost.

### Tests
- **Lifecycle Matrix (`scripts/worktree-factory.test.mjs`, `scripts/worktree-lifecycle.test.mjs`)**: UNC prefix regression test, branch/HEAD-keyed listing assertions, 269/269 tests passing with Validate green on ubuntu, macOS and Windows.

## [1.7.10] - 2026-12-01

### Fixed
- **npm Tarball Verification (`/.github/workflows/publish.yml`)**: The 1.7.8 and 1.7.9 publishes reported success but their tarballs never materialized on the registry. The publish workflow now polls the tarball URL after `npm publish` and fails loudly instead of silently shipping a metadata-only version. No code changes since 1.7.9.

## [1.7.9] - 2026-12-01

### Fixed
- **npm Tarball Republish**: Version 1.7.8 published metadata to the npm registry but the release tarball never materialized (persistent 404 with no registry incident). No code changes since 1.7.8; this patch release republishes the identical payload so `npm install pi-herdr-orchestration@1.7.9` resolves a real tarball.

## [1.7.8] - 2026-11-30

### Fixed
- **Model Route Examples (`skills/pi-herdr-orchestrator/references/routing.md`, `README.md`)**: Replaced the unavailable example route (`cliproxyapi/claude-opus-5-5:high`) with a verified-available route (`cliproxyapi/gpt-5.6-luna:high`) and documented pre-dispatch verification via `pi --list-models` in `routing.md`, failing closed (`BLOCKED`) on unverified routes instead of retrying with an undocumented fallback.

### Tests
- **Provider-Override Regression (`skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs`)**: Reproduces the reported `cliproxyapi/gpt-5.6-luna` request under an `opencode-go`-only catalog and asserts the dispatch reports the model missing and throws fail-closed.
- **Stale-Model Guard (`skills/pi-herdr-orchestrator/scripts/dispatch.test.mjs`)**: Asserts `routing.md` and `README.md` carry none of the four unavailable model strings (`claude-haiku-5-5` excluded: available under `opencode-go`) and asserts the fail-closed contract documented in `routing.md`.

## [1.7.7] - 2026-11-30

### Added
- **Lifecycle Evidence Inventory (`scripts/worktree-factory.mjs`, `scripts/worktree-lifecycle.test.mjs`)**: Record canonical baseline checks, session/pane identity, project-check results, publication decisions and post-cleanup branch state.

### Fixed
- **Canonical Worktree Safety (`scripts/worktree-factory.mjs`, `docs/worktree-factory.md`)**: Require `origin/main` for lifecycle checks, fail closed on invalid or malformed live settings, recheck HEAD/branch/settings before removal, and make authorized branch deletion atomic.
- **Supervisor Recovery (`skills/pi-herdr-orchestrator/scripts/graph-supervisor.mjs`)**: Register chiefs explicitly and bound recovery retries and pending-ask actions.

## [1.7.6] - 2026-11-29

### Added
- **Gated Worktree Lifecycle CLI (`scripts/worktree-factory.mjs`, `docs/worktree-factory.md`)**: Add `status`, `merge-check` and dry-run-by-default `cleanup`. Cleanup applies only with an explicit reason, a clean worktree, zero commits ahead, ancestry in the base, and no live-settings reference. Optional local branch deletion is a separate `--delete-branch` gate; remote branches, force removal and prune are never touched.

### Fixed
- **Goal P-Agent Worktree Contract (`AGENTS.md`, `skills/pi-herdr-orchestrator/SKILL.md`, `extensions/workflow-autostart.mjs`)**: Define exact `Pain Header` propagation, isolated `origin/main` development worktrees, explicit merge authorization and master-owned integration.
- **npm Package Boundary (`package.json`)**: Publish only runtime, public documentation and package configuration paths; exclude repository instructions, ODD task records, reports and local tooling state from the tarball.
- **CLI Safety (`scripts/worktree-factory.mjs`)**: Reject empty or flag-valued `--reason` inputs and emit a stable one-line error for invalid worktree slugs.

## [1.7.5] - 2026-11-29

### Fixed
- **Context Window Coverage (`config/context-window.json`, `scripts/check-context-window.mjs`, `scripts/context-window.test.mjs`)**: Require an exact override for every enabled, default and active-alias physical model. Report the provider window, reserve and effective trigger, and keep all configured triggers within the declared 300000-token ceiling.
- **Ticket Supervision Distinctness (`skills/pi-herdr-orchestrator/scripts/resolve-ticket-supervision.mjs`, `skills/pi-herdr-orchestrator/scripts/review-contract.test.mjs`)**: Block producer and supervisor roles when they share an alias, physical model or effort, matching the documented supervision contract.
- **Policy Documentation (`docs/context-window-policy.md`, `skills/pi-herdr-orchestrator/references/routing.md`)**: Record declared-versus-enforced status and keep role/model ownership with `pi-ext-roles`.

## [1.7.4] - 2026-11-28

### Fixed
- **Cross-Platform Regression (`skills/pi-herdr-orchestrator/scripts/review-contract.test.mjs`)**: Set `USERPROFILE` alongside `HOME` in the HOME-based settings probe so the test resolves the same temporary home on Windows.

## [1.7.3] - 2026-11-28

### Fixed
- **Dependency Bootstrap (`skills/pi-herdr-orchestrator/scripts/bootstrap-dependencies.mjs`)**: A dry run with conflicting compaction owners now exits nonzero instead of reporting `BLOCKED` with a success code.
- **Ticket Supervision Regression (`skills/pi-herdr-orchestrator/scripts/review-contract.test.mjs`)**: Assert that the resolver uses the active `HOME` for the default `pi-ext-roles` settings path.

## [1.7.2] - 2026-11-28

### Fixed
- **Single Role Source (`skills/pi-herdr-orchestrator/references/routing.md`, `README.md`, `skills/pi-herdr-orchestrator/references/state-protocol.md`)**: Removed the duplicate role-to-model matrix and noncanonical `implementer` examples. Installed `pi-ext-roles` is now the only role source.
- **Role Delegation Regression Test (`skills/pi-herdr-orchestrator/scripts/review-contract.test.mjs`)**: Assert that this repository contains no duplicated role matrix or hardcoded role-model assignments and that examples use canonical role names.

## [1.7.1] - 2026-11-28

### Fixed
- **Skill Packaging (`skills/pi-herdr-orchestrator/config/ticket-supervision.json`)**: Moved the supervision alias config inside the installable skill directory so global skill installation includes it. The resolver and regression test now use the skill-local path.
- **GGA Review Fixes (`package.json`, `skills/pi-herdr-orchestrator/scripts/resolve-ticket-supervision.mjs`)**: Removed the duplicate `test` script key and made the default `pi-ext-roles` settings path portable via `homedir()` instead of a hardcoded root path.

## [1.7.0] - 2026-11-28

### Added
- **Ticket Supervision Phase (`scripts/flow-phases.json`, `config/ticket-supervision.json`)**: Added a `supervise` phase between `spec` and `implement` for ticket drafts, map entries, grilling answers and documentation drafts. Producer and supervisor roles are resolved through `pi-ext-roles` aliases, with fail-closed `BLOCKED` when both roles resolve to the same alias, model or effort.
- **Supervision Alias Resolver (`skills/pi-herdr-orchestrator/scripts/resolve-ticket-supervision.mjs`)**: Resolves physical model and effort from active `pi-ext-roles` settings without duplicating model configuration in this repository, and adds `npm run check:ticket-supervision`.
- **Supervision Contract Regression (`skills/pi-herdr-orchestrator/scripts/review-contract.test.mjs`)**: Asserts distinct producer and supervisor aliases, the `supervise` phase placement, and fail-closed behavior for indistinguishable roles.

## [1.6.0] - 2026-11-26

### Added
- **Deterministic PR Workflow (`workflows/pr-follow.mjs`)**: Registered PR-following workflow with zero-agent bounded waits, verbatim bot findings, cycle caps, mailbox transitions, and pause/resume.
- **Run Budget Accounting (`skills/pi-herdr-orchestrator/scripts/mailbox.mjs`)**: Unknown-aware launch, wall-clock, token, and cost accounting with configurable per-run ceilings and `BLOCKED` transitions.
- **Graph Supervisor Actions (`skills/pi-herdr-orchestrator/scripts/graph-supervisor.mjs`, `extensions/index.mjs`)**: Persisted fail/retry transitions and native `orch_graph_step` support for bounded fan-out recovery.
- **Roster Diagnostic (`scripts/agent-roster-diagnostic.mjs`)**: Read-only validation of healthy, malformed, and unavailable Agent rosters with fail-closed delegation rules.
- **Local Factory Runner (`scripts/local-factory.mjs`)**: One repeatable procedure reporting PASS, FAIL, BLOCKED, and NOT RUN per gate with exact commands and cleanup accounting.
- **Model-Fit Evidence Boundary (`skills/pi-herdr-orchestrator/scripts/model-fit-evidence.mjs`)**: Versioned read-only envelope consumer that fails closed on stale, malformed, unavailable, or entitlement-unknown evidence.
- **Docker Compatibility Matrix (`scripts/docker-matrix.mjs`)**: Deterministic pull-free runner for pinned Linux-family rows.

### Changed
- **Ordered Herdr Dispatch (`skills/pi-herdr-orchestrator/SKILL.md`, `.pi/pi-extensible-workflows/settings.json`)**: Project settings enable fully inspectable Herdr mode and dispatch contracts require stable numbered labels, explicit selectors, and isolated worktrees.
- **Talking Pane Titles (`extensions/index.mjs`)**: `orch_report` updates pane labels from stored task id and derived lifecycle, with non-fatal skips.
- **Terminal Evidence Gates (`skills/pi-herdr-orchestrator/scripts/mailbox.mjs`)**: `READY` and `CLOSED` both require fresh candidate-bound evidence; no step authorizes push, merge, PR, or publication.
- **Supervision Guidance (`skills/pi-herdr-orchestrator/references/supervision.md`)**: Terminal failure envelopes, partial aggregate preservation, bounded research phases, and idempotent recovery rules.

### Fixed
- **Release Tag Validation (`.github/workflows/publish.yml`)**: Manual tags pass through `env` and strict `vMAJOR.MINOR.PATCH` validation before release outputs.
- **External Agent Definitions (`README.md`)**: Documented YAML tool-array repair path; nine host definitions were repaired and `list_agents` validates the roster.
- **Tool Naming (`skills/pi-herdr-orchestrator/references/routing.md`)**: Research dispatch never synthesizes `mcp__web_search` and records the exploration-budget advisory as non-blocking.
- **PBS/PVE 9.3 Route (`odd/tasks/pbs-install-verification-20261126.md`)**: Current official community core supports PVE 9.3; PBS installation, datastore, storage, schedule, exclusions, and a CT 132 test backup were verified without a version-check bypass.

### Tests
- Added deterministic regression coverage for release tag validation, roster states, fan-out retry, isolated commit candidates, terminal evidence, local factory gates, model-fit evidence, pane labels, run budgets, Docker matrix fault paths, and PR-following workflow dry runs.
- Repository checks: `npm test` 229/229, `npm run lint` 63 files clean, `npm run check:strict` required failures 0, `npm run flow:sources:check` PASS, `git diff --check` PASS, and CI matrix PASS on Ubuntu, macOS, and Windows.

## [1.5.2] - 2026-11-25

### Added
- **Proxmox Host-Node Validation Guidance (`skills/pi-herdr-orchestrator/references/quality.md`, `skills/pi-herdr-orchestrator/references/routing.md`)**: Prefer disposable LXC/VM guests on the Proxmox host node for pre-production commit and task validation, without replacing them with Docker Compose on the local Pi machine. Mirrors the Engineering Excellence `platform-testing.md` host matrix and Proxmox container/VM guidance applied to the installed global skills.

## [1.5.1] - 2026-11-23

### Fixed
- **Explicit Child Skill Loadouts (`README.md`, `skills/pi-herdr-orchestrator/SKILL.md`, `skills/pi-herdr-orchestrator/references/routing.md`)**: Reset inherited skill selectors before applying verified workflow-specific skills, preventing stale host skills from blocking dispatch.
- **Writer Worktree Routing (`skills/pi-herdr-orchestrator/SKILL.md`, `skills/pi-herdr-orchestrator/references/routing.md`)**: Require isolated worktrees for writing children while allowing read-only scouts to use the shared source worktree when their tools are read-only.

### Tests
- **Dispatch Contract Regression (`skills/pi-herdr-orchestrator/scripts/dispatch.test.mjs`)**: Assert that documented workflow loadouts clear inherited skills before selecting explicit capabilities.

## [1.5.0] - 2026-11-22

### Added
- **Zero-Dependency Linter (`scripts/lint.mjs`)**: Added `npm run lint` and `npm run lint:json` with syntax checks and source rules for whitespace, line endings, duplicate lines, multiple statements, work markers and loose equality. CI now runs the linter on every validation matrix row.
- **Linter Tests (`scripts/lint.test.mjs`)**: Added focused tests for clean sources, every rule, file-level suppression and finding locations.

### Fixed
- **Statement Layout (`scripts/flow-glossary.mjs`, `skills/pi-herdr-orchestrator/scripts/mailbox.mjs`)**: Split two multiple-statement lines without changing behavior.

## [1.4.0] - 2026-11-22

### Added
- **Context Window Policy (`config/context-window.json`, `scripts/check-context-window.mjs`)**: Enforced a 300000-token ceiling with a 276000-token compaction trigger for the orchestrator and workflow children, mirrored into dotenv and PiWorkflow role policy.
- **Worktree Factory (`scripts/worktree-factory.mjs`)**: Added deterministic creation and audit commands for isolated worktrees derived from `origin/main`, plus cleanup rules and evidence.
- **Workflow Context Directive (`extensions/workflow-autostart.mjs`)**: Appended pi-vcc compaction, vcc_recall, Engram, codemode, and context-ceiling guidance to parent and child prompts.
- **Extension Startup Integrity (`model-preflight.mjs`)**: Warns at `session_start` on missing local extensions and unresolved critical modules without blocking routing.

### Changed
- **Herdr Workflow Topology:** Documented the default current-tab sibling-pane tree, nested pane ownership, focused-pane zoom control, and explicit-only workspace, tab, or cwd changes; isolated writer worktrees remain unchanged.

### Fixed
- **TypeBox Peer Fallback (`extensions/workflow-autostart.mjs`)**: Registry resolution now falls back to the local PiWorkflow fork when the npm registry cannot import its `typebox` peer, so `agentPreparationHooks` still register.

## [1.3.1] - 2026-11-22

### Fixed
- **Review Evidence Contract (`references/state-protocol.md`)**: Documented the digest formula actually used by the mailbox and added a guard test so the published package cannot ship the stale `.gga` description.
- **Portable Provider Binding (`scripts/mailbox.mjs`)**: Config digests now bind committed `AGENTS.md` plus repository-tracked `skills/pi-herdr-orchestrator/reviewer-profile.gga`, restoring provider-configuration binding without a machine-local `.gga` dependency.
- **Evidence Verification Call Sites (`scripts/mailbox.mjs`)**: Terminal report and replay paths now share `verifyBindingChain`, which performs shape, stored-evidence, and real provider checks instead of trusting shape-only validation.
- **Stale Lock Reclaim (`scripts/lock.mjs`)**: Re-reads and compares owner identity before removing a stale lock, closing a TOCTOU that could delete a freshly published owner.

## [1.3.0] - 2026-11-22

### Added
- **Process-Identity Mailbox Locks (`skills/pi-herdr-orchestrator/scripts/lock.mjs`)**: Lock owners now publish a UUID and Linux boot-id/start-ticks identity atomically, so stale locks are not mistaken for a reused PID.

### Fixed
- **Portable Review Evidence (`skills/pi-herdr-orchestrator/scripts/mailbox.mjs`)**: The evidence config digest now binds only committed `AGENTS.md` rules, so validation works in clean checkouts where the machine-local `.gga` profile is absent.

## [1.2.6] - 2026-10-21

### Changed
- **npm Trusted Publishing (`.github/workflows/publish.yml`)**: Release tags now require exact parity with `package.json`, and npm publication uses GitHub Actions OIDC instead of an optional long-lived `NPM_TOKEN`.
- **Release Documentation (`docs/releasing.md`)**: Documented one-time npm bootstrap, trusted publisher setup, and the reusable release procedure for future npm projects.

## [1.2.2] - 2026-10-10

### Fixed
- **Cross-Platform Lock Resolution (`skills/pi-herdr-orchestrator/scripts/lock.mjs`)**: Replaced slash-split path parsing with `basename` from `node:path`, correctly handling Windows backslashes and eliminating `EINVAL` exceptions.

## [1.2.1] - 2026-10-10

### Added
- **Automated Release & Publish Pipeline (`.github/workflows/publish.yml`)**: Tag-triggered GitHub Action that automatically extracts version-specific changelog notes from `CHANGELOG.md`, attaches them to GitHub Releases, and publishes to the npm registry.
- **Cross-Platform CI Validation Matrix (`.github/workflows/validate.yml`)**: Automated CI verifying test suites and environment checks across Ubuntu, macOS, and Windows.

## [1.2.0] - 2026-10-10

### Added
- **Native Pi Extension (`extensions/index.mjs`)**: Direct model-facing coordination tools eliminating shell process overhead and context pollution:
  - `orch_report`: Atomic task status reporting with monotonic sequence tracking.
  - `orch_status`: Supervision dashboard joining mailbox state with live Herdr agent status.
  - `orch_ask`: Structured question submission allowing blocked workers to query the master.
  - `orch_reply`: Master response delivery returning workers to active working state.
  - `orch_evidence`: Dedicated evidence storage returning compact semantic references.
  - Interactive `/orch` command for live TUI dashboard notifications.
- **Lock-Based Mailbox (`skills/pi-herdr-orchestrator/scripts/lock.mjs`)**: Atomic directory locking (`withLock`) preventing race conditions and corrupted writes across concurrent Herdr panes.
- **Semantic Evidence Storage (`storeEvidence`)**: Offloads large test outputs, build logs, and multi-file diffs to disk (`.git/orchestrator/<run>/evidence/<sha256>.txt`), passing only `ref:sha256:...` references to protect context windows.
- **Bi-directional Ask/Reply Protocol**: Workers flag `BLOCKED` with specific questions; master resolves them asynchronously without blind loops or hanging.
- **Automated CI/CD Workflows (`.github/workflows/`)**:
  - `validate.yml`: Multi-OS test matrix (Ubuntu, macOS, Windows).
  - `publish.yml`: Automated tag-triggered release pipeline for GitHub Releases and npm registry.

### Fixed
- **Bridge Network & Extension Loading (R3-001)**: Removed `--offline` and `--no-extensions` from `agents/gga-pi/bin/kilo`, allowing CLIProxyAPI extensions to load and connect properly.
- **Uninitialized Run Directory Crash (R3-002)**: Added safe directory existence check in `mailbox.mjs status` preventing unhandled `ENOENT` exceptions.
- **Pre-commit Review Provider**: Configured Gentleman Guardian Angel (GGA) to review changes with `kilo:cliproxyapi/gemini-3.8-flash-high` with high reasoning effort.

## [1.1.0] - 2026-10-09

### Added
- **Active Supervision Loop (`references/supervision.md`)**: Continuous master supervision lifecycle joining Herdr agent liveness (`working`, `idle`, `done`, `blocked`) with task reports (`OK`, `DECIDE`, `SILENT`, `STALE`, `NEEDS_HUMAN`, `GONE`).
- **Mandatory Report-Back Clause**: Contractual requirement in every worker brief enforcing periodic and terminal reporting.
- **Root Mailbox Proxy (`scripts/mailbox.mjs`)**: Repository-root runner for convenient CLI status and report commands.
- **Pi Package Gallery Metadata**: Added `pi-package` keyword and `pi.skills` manifest in `package.json` for indexation.

### Fixed
- **Supervision & Transport Gap**: Replaced unilateral dispatch with bidirectional reporting contracts and live inspection.

## [1.0.0] - 2026-10-08

### Added
- **Initial Release**: Deterministic multi-agent repository orchestration for Pi and Herdr.
- Master, department chiefs, and isolated Git worktree worker execution.
- Quality gates: Guardian Angel (GGA), test-first verification, and two-tier integration queue.
- Environment verification and dependency bootstrap scripts.
