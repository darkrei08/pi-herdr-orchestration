# ADR-002: Governance Companion (slice 1: ADR + snapshot + controller)

- Status: ACCEPTED for slice 1 (operator request, 2026-12-12); transport/runtime UNVERIFIED until a live Herdr probe runs
- Date: 2026-12-12
- Scope: a narrow decision record plus the deterministic snapshot generator and the thin controller logic under `skills/pi-herdr-orchestrator/scripts/companion-*.mjs`. No scheduler, worker, reviewer or gate behaviour is created by this slice.

## 1. Decision summary

The Governance Companion is an on-demand, read-only, advisory session. It answers "where are we, what is blocked, what is next" from a deterministic snapshot. It never schedules work, never implements, never reviews candidates, and never gates integration. PiWorkflow remains the sole execution scheduler (ADR-001 execution contract).

| Concern | Decision | Owner |
|---|---|---|
| Session shape | Independent read-only advisory session | Lead (master) opens it; PiWorkflow does not |
| Workflow-internal companion role | Retained for in-workflow summaries only | PiWorkflow / `pi-ext-roles` |
| Canonical skill text | This repository's `skills/pi-herdr-orchestrator/SKILL.md` | This repo; installed copies are managed links, never edited in place |
| Model resolution | Registered alias plus entitlement evidence | `pi-model-fit` contract; never a hardcoded model id in this repo |
| Facts shown to the companion | Deterministic controller-generated snapshot | `companion-snapshot.mjs` |
| Session lifecycle decisions | Pure, injectable controller functions | `companion-controller.mjs` |
| Pane transport | Optional Herdr adapter, explicit Lead pane, no-focus | Lead session; absent Herdr means `NOT APPLICABLE`, not a guessed pane |
| Scheduling, dispatch, merge, closure | Unchanged | PiWorkflow and the master; the companion has no authority here |

## 2. Advisory session versus workflow-internal role

DECIDED: the Governance Companion is an independent read-only advisory session, opened on demand by the Lead beside an explicitly named Lead pane. The PiWorkflow `companion` role stays workflow-internal: when a workflow run needs a summary inside that run, it uses the role through PiWorkflow like any other role, under PiWorkflow budgets and journaling.

The two must not be conflated:

- The advisory session exists outside any workflow run. It has no run id, no PEW budget, no mailbox binding, and produces no completion evidence. Its reply is advice with evidence pointers; the Lead verifies every claim against Git, issues and PRs before routing.
- The workflow-internal role exists inside a run, is launched by PiWorkflow, and its output is a run artifact subject to the execution contract. It is not a substitute for the advisory session and the advisory session is not a cheaper workflow child.
- Neither shape may dispatch agents, write routing state, or claim a state transition. Only PiWorkflow schedules; only the master integrates.

## 3. Canonical skill ownership

This repository is authoritative for the `pi-herdr-orchestrator` skill. The Companion section lives in this repo's `skills/pi-herdr-orchestrator/SKILL.md` and points to this ADR and the two scripts. An installed copy under a harness skill root (for example `~/.agents/skills/`) is a managed link produced by the skill linker; it is never edited in place and never copied by hand. Where an installed copy and this repo disagree, this repo wins and the install is refreshed through the linker, not through an edit to the copy.

Prose that previously existed only in an installed copy was harvested as contract input for this slice (on-demand opening, reuse-not-duplicate, bounded prompt, verify-before-answering) and reconciled here. It was not copied wholesale: its fixed global session name, its model-matrix row, and its unbounded issue listing are superseded by sections 4, 6 and 8.

## 4. Model resolution ownership

DECIDED: `pi-model-fit` owns model resolution for the companion role. This repository never hardcodes a model identifier for the companion, in prose, in scripts, or in tests (the test suite asserts the absence of known model-id strings in both new script sources).

Resolution contract, consumed through `resolveModelGate` in `companion-controller.mjs`:

1. The caller supplies an already-resolved record `{role, model, effort, source, evidenceFresh}` plus `recorded` for operator overrides. The controller does not resolve, rank or substitute models itself; it validates the record.
2. `source` must be one of `pi-model-fit`, `registered-alias`, `operator-override`. An unrecognized source is `BLOCKED` (conflicting/unknown provenance).
3. `evidenceFresh` must be exactly `true`. `false` means stale evidence; absent means missing evidence. Both are `BLOCKED` for launch purposes (exit 2), never silently treated as current entitlement.
4. A non-empty `conflicts` list is `BLOCKED`: when entitlement evidence and the registered alias disagree, the controller stops instead of picking a winner.
5. An operator override is valid only session-scoped and recorded (`recorded: true`); an unrecorded override is `BLOCKED`. An override never persists into the skill, the ADR, or a later session.
6. Missing role, model or source is `BLOCKED`. There is no default model and no fallback to a matrix row in this repo.

Stale or conflicting resolution therefore surfaces as `BLOCKED` (or `UNKNOWN` when no resolution was supplied at all), and the Lead reports it instead of launching with a guessed model.

## 5. Snapshot ownership

DECIDED: facts are generated deterministically by the controller-side snapshot (`companion-snapshot.mjs`), never authored by the companion. The companion consumes the snapshot; if a fact is absent it reads `UNKNOWN` with a reason and must not guess.

Snapshot contract:

- Inputs are injectable (`repoDir`, an `exec` function, `env`, `now`, map issue numbers, dependency edges, tickets), so tests run with a fake `exec` and a fixed clock and never touch the network.
- It reports repo identity (remote and root), Lead/session identity from environment (`HERDR_PANE_ID`, agent session env) or explicit `UNKNOWN`, worktree path and branch, the full 40-hex HEAD SHA, dirty state, and ahead/behind against upstream.
- Open PRs come from one bounded `gh pr list --state open --limit <n>` call. Reaching the limit sets `truncated: true` with an explicit reason; a bounded list is never presented as a completeness proof. A bare `gh issue list` is never a completeness proof for anything either.
- For each map issue number, one bounded `gh issue view` per map extracts Destination gists (the Destination section plus gist URLs) and lists open child tickets by name (title), fetched per referenced issue number with a per-map cap; hitting the cap is labeled. Issue references under headings that are not child sections are unclassified evidence: the map fails closed `UNKNOWN` instead of reporting OK with those tickets silently dropped.
- The frontier is a pure function (`computeFrontier`) over the supplied tickets and edges: open, unclaimed tickets whose blockers are all closed. Blocked tickets are excluded and listed separately, claimed tickets are listed separately, and an edge that references a ticket absent from the supplied set marks the frontier `UNKNOWN`. Output order is by ticket number, so the same inputs always yield the same frontier.
- Every field fails closed per-field: `{status: "UNKNOWN", value: null, reason}`. An unavailable `gh`, a missing remote, a detached HEAD or a missing upstream degrades only its own field.
- Credential-looking strings (tokens, bearer headers, `key=value` secrets, credentialed URLs) are redacted before the snapshot leaves the generator.
- `dirtyFingerprint` is the SHA-256 over sorted dirty entries: each tracked path plus one bounded `git diff HEAD` content hash, and each untracked path plus its bounded-content-hash (path+bounded-content-hash). Untracked files are listed individually (`git status --porcelain --untracked-files=all`), so an untracked directory is not collapsed to a single entry whose size would not change when a file is added inside it; the bounded content hash is over file bytes read up to the existing 1 MiB cap per file (bounded read, never unbounded), so a same-size content change changes the fingerprint. Over the diff output cap (or on any diff failure), a file over the per-file cap, or any untracked read/stat failure, the dirty evidence is unproven and fails closed: `dirty` is `UNKNOWN` with a reason and `dirtyFingerprint` is the `UNKNOWN` marker, never a partial hash presented as verified. Changing tracked or untracked dirty content therefore changes the fingerprint and the digest even when the entry count (and, for untracked files, the size) is unchanged.
- `digest` is the SHA-256 of the canonical (key-sorted, redacted) JSON excluding `digest` and `generatedAt`, so identical repository state yields an identical digest at any clock time, and any HEAD, tracked dirty-content, or untracked-content (path+bounded-content-hash) change invalidates it.

## 6. Harness transport (Herdr optional adapter)

Herdr is an optional transport adapter, never a requirement and never an authority:

- The Lead pane is explicit: the pane that hosts the master/Lead session. No pane is guessed from a label, a tab position or a pane number.
- A companion pane is split from the Lead pane with `--no-focus`; focus is never stolen. The new pane id is read from the split result, never predicted.
- When Herdr is unavailable (not inside Herdr, no server answer), transport is `NOT APPLICABLE`: the snapshot can still be generated and read in the Lead session, and no pane claim is made.
- Delivery evidence is request-id based: each prompt carries a request id bound to the derived companion identity, host-side duplicate suppression keys on `(requestId, identity)`, and a stalled prompt is not proof of non-delivery. The Lead inspects the companion's received state before any resend and never resends blindly, so a request is never delivered twice.
- Waiting is bounded: launch and prompt waits use explicit timeouts, and expiry is reported as a transport fact, not upgraded to a completion claim.

Slice 1 implements the decision logic for identity, reuse and duplicate suppression. Slice 2 adds `skills/pi-herdr-orchestrator/scripts/companion-transport.mjs`, a Herdr adapter with pure argv builders (`buildSplitArgv`, `buildAgentStartArgv`, `buildPromptArgv`, `buildCloseArgv` — structured argv only, never shell strings) and `executeTransport` behind an injectable runner:

- Dry-run is the default (`live: false`): it validates every builder up front, returns `{status: "DRY_RUN", planned, executed: [], paneEnv}` and never calls the runner. A missing/whitespace Lead pane or a BLOCKED model gate refuses as `BLOCKED` before any pane exists.
- Live mode probes with `herdr --version` first (failure is `NOT APPLICABLE` with zero mutation calls), then splits the explicit Lead pane with `--no-focus` (plus `--direction right`, see the probe record below), parses the new pane id from the split JSON, starts the agent in the new pane, and sends the prompt with `[companion:<identity> request:<requestId>]` markers unless `duplicateDecision` suppresses it (`duplicateSuppressed: true`, never resent). A step failure after pane creation attempts a cleanup close only when `canCloseSession` allows it (`cleanup: "done" | "refused" | "not-needed"`); unparseable split stdout is `UNKNOWN` and aborts with no further mutation calls.
- The new pane id is read from the real split envelope `result.pane.pane_id`; the envelope's top-level `id` is the request id (`cli:pane:split`), never a pane id, and the parser therefore prefers `result.*` over flat `pane_id`/`id` fields.
- Model/effort are never invented Herdr flags: `herdr agent start --help` (0.9.5) exposes no model, effort or env flag of its own, only the `[-- [AGENT_ARG]...]` passthrough. The adapter therefore passes the gated record to the pi agent after `--` as `--model <model>` and `--thinking <effort>` (both verified against `pi --help`), and only when `resolveModelGate` returns OK. The pane resource cap rides the verified `pane split --env` flag and is also carried in every plan/result as `paneEnv`.
- CLI: `companion-controller.mjs transport` prints the planned argv JSON dry-run by default (exit 0 when inputs are valid, 2 when BLOCKED); live mode requires both `--execute-live` and an explicit `--lead-pane <id>` (exit 2 otherwise, before any runner call). Existing `plan`/`status`/`inspect` verbs are unchanged.

Live probe record (slice 2): with Herdr present, `HERDR_ENV` set and an explicit `HERDR_PANE_ID`, one split probe ran. A first split without `--direction` was rejected by Herdr 0.9.5 with a usage error (no pane created); the same split with `--direction right --no-focus --env NODE_OPTIONS=--max-old-space-size=1024` created a new pane whose envelope reported `focused: false`, and that probe pane was then closed and verified gone (`pane_not_found`). No agent start and no prompt were sent to any real session during the probe, so live agent-start/prompt delivery remains UNVERIFIED (section 10).

## 7. Read-only enforcement

Enforcement is layered and honest about its limits:

- Commands run as structured argv arrays through `execFile` with `shell: false`. No shell string is constructed anywhere in the new scripts. Snapshot generation routes every fixed argv through the same `validateCommand` allowlist; a refusal fails that field closed as UNKNOWN. Both default executors strip `GH_REPO` and every `GIT_*` variable (repository retargeting such as `GIT_DIR`/`GIT_WORK_TREE`/`GIT_INDEX_FILE`, config override such as `GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_*`/`GIT_CONFIG_VALUE_*`, and file-writing tracing such as `GIT_TRACE*`) from the child environment, so a scoped read can never be redirected away from the validated `repoDir`, spoof its remote, or write trace files. A `git -C` target with a `.git` boundary strictly between it and `repoDir` is likewise refused: Git would operate on that nested repository, not the Lead's.
- `validateCommand` is an allowlist, not a blocklist: `git status --porcelain` (or `--porcelain=v1`, plus optional `--untracked-files=all` and contained paths after `--`), `git log` (only with a mandatory `-N`/`--max-count=N` count; `--oneline` alone is refused because it traverses unbounded history), `git rev-parse`, `git diff --stat` (only with `--stat`), the snapshot's exact bounded `git diff HEAD` fingerprint read, the snapshot's exact read forms `git remote get-url origin`, `git branch --show-current` and `git rev-list --left-right --count HEAD...@{upstream}`, and `gh pr|issue view|list` read verbs. Everything else is refused, including every mutation verb (`commit`, `push`, `merge`, `checkout`, `add`, `rm`, `mv`, `reset`, `clean`, and their peers), `git -c` config injection, Herdr pane/agent mutation commands, and duplicate agent starts.
- Paths after `--` and any `git -C` target must resolve inside the validated `repoDir`; escaping paths are refused. `:`-prefixed Git pathspec magic after `--` (`:(top)`, `:/`, ...) is refused, since Git interprets it rather than treating it as a filesystem path; the sole exception is `:(literal)`, which disables magic interpretation, so the remainder is containment-checked as a plain path.
- Output is bounded (`maxOutputBytes`, default 1 MiB, enforced via the child buffer and by truncation on the injected-exec path).
- Where the harness launches the companion with a general tool set, read-only is advisory/cooperative, not a sandbox: the pane session is instructed read-only and the controller's allowlist governs controller-issued commands, but a harness that cannot sandbox the session must be labeled as such. No sandbox claim is made anywhere in this slice.

## 8. Lifecycle and resource limits

- Reuse-or-launch-one: `decideReuse` maps an existing session to exactly one of `eligible` (reuse), `busy` (suppress duplicate open), `stale` (verify liveness before any relaunch), `incompatible` (blocked), `operator-owned` (manual only), or `none` (launch). There is never a second companion for the same repo and Lead while one is eligible or busy.
- Collision-safe identity: `deriveIdentity` derives `companion-<slug>-<hash>` from repo slug plus a SHA-256 hash over remote, root and Lead pane id. The slug derives from remote (or root) only; a caller-supplied `repoSlug` is ignored and never forks the identity. Root is canonicalized with `realpathSync` when resolvable, so a symlinked spelling of the same repository derives the same identity; an unresolvable (nonexistent/dangling) root degrades to `unknown-root`, never the raw string. Root is required for an `OK` plan: a remote alone cannot prove the workspace, so remote-only (root missing) is `UNKNOWN` with exit 3, never `OK`; this supersedes any earlier root-or-remote reading. The legacy global fixed name is retired: two repositories with the same slug, or the same repository under two Lead panes, derive different names, and an existing session under a different identity is `incompatible`, never silently adopted.
- No worktree: the companion gets no worktree, no branch and no checkout. It reads the Lead's repository in place.
- No editing the Lead workspace: the companion session is launched read-only and the controller refuses every workspace-mutating command on its behalf.
- Close only owned sessions: `canCloseSession` permits closing only a session the controller itself created and owns. Operator-owned and foreign sessions are refused, and a refused close is `BLOCKED`, not a suggestion.
- Resource cap: the companion pane shell must export `NODE_OPTIONS=--max-old-space-size=1024` before launch (existing host convention), so the advisory session cannot grow without bound on a shared machine. Slice 2 carries the cap as `paneEnv` in every transport plan/result and applies it through the verified `pane split --env` flag; whether the variable reached the probe pane's shell was not inspected (the probe pane was closed immediately), so live enforcement of the cap remains UNVERIFIED.
- Exit codes for the controller CLI are deterministic: `0` ok, `2` blocked, `3` unknown.

## 9. Interface (slice 1 deliverables)

- `skills/pi-herdr-orchestrator/scripts/companion-snapshot.mjs` — `createSnapshot`, `computeFrontier`, `canonicalJson`, `snapshotDigest`, `redact`/`redactString`, `extractDestinationGists`, `extractIssueRefs`, `classifyIssueRefs`, `repoSlugFromRemote`. Pure helpers are exported for tests; the generator takes injectable `exec`/`env`/`now`.
- `skills/pi-herdr-orchestrator/scripts/companion-controller.mjs` — `deriveIdentity`, `decideReuse`, `validateCommand`, `runReadOnlyCommand`, `duplicateDecision`, `resolveModelGate`, `canCloseSession`, `evaluatePlan`, and a tiny CLI (`plan` / `status` / `inspect`) printing JSON with exit codes 0/2/3.
- Tests: `companion-snapshot.test.mjs` and `companion-controller.test.mjs` cover digest stability and invalidation, frontier computation, truncation labeling, redaction, identity collision, the reuse table, the mutation refusal table, missing/stale/conflicting model evidence, unauthorized close, and the absence of hardcoded model identifiers.

## 10. Non-goals and UNVERIFIED

- Non-goals: scheduling, dispatch, implementation, review, gating, merging, ticket creation, and any second scheduler beside PiWorkflow.
- Slice 2 (Herdr transport adapter) is verified by code plus fake-runner tests only: dry-run zero runner calls, split argv carrying the explicit Lead pane with `--no-focus`, missing-Lead-pane and stale-model-gate refusals, live happy-path order (probe, split, agent start, prompt) with the pane id parsed from split JSON (flat and real-envelope shapes), unparseable split stdout aborting as UNKNOWN before agent start, duplicate prompt suppression, owned-only cleanup close after agent-start failure, unowned close refusal, and ENOENT probe mapping to NOT APPLICABLE with zero mutations.
- PARTIALLY VERIFIED live: one Herdr 0.9.5 split `--no-focus` probe (section 6) created a pane with `focused: false` and closed it again; a split without `--direction right` is rejected by that Herdr version. UNVERIFIED: live agent start (pi `--model`/`--thinking` passthrough acceptance in a real pane), live prompt delivery with request-id evidence and no-duplicate-resend against a real companion session, bounded-wait expiry behaviour, and the paneEnv variable reaching the companion pane shell — none of these were exercised against a real session in slice 2.
- UNVERIFIED: whether a given harness kind exposes a sandboxed read-only tool set for the companion pane; until probed, enforcement is labeled advisory/cooperative (section 7).
- Model entitlement evidence itself is owned and produced outside this repo (`pi-model-fit`); this slice only defines the consumption contract and its fail-closed behaviour.
