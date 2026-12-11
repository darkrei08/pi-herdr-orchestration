# EAHG-04: one idempotent universal repository bootstrap (procedure spec)

- Ticket: [#305](https://github.com/darkrei08/pi-herdr-orchestration/issues/305) | Parent map: [#300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
- Branch: `research/eahg-04-bootstrap` | Worktree HEAD at collection: `54067175004b70f329fdd5ca7b7b35939021ca5d`
- Collected: 2026-12-11T08:19Z-08:43Z (UTC) | Mode: read-only outside this worktree; no installs, no apply runs, no live-config changes
- Depends on: EAHG-01 ownership verdict (bootstrap split, no owner), EAHG-02 contract C-35/C-36 (first-time bootstrap)

## 0. Verdict (read this first)

**Evolve `init-repository.mjs` into the single coordinator; do not build a third installer.**
`pi-herdr-orchestration` owns the bootstrap *procedure* (check / dry-run / apply orchestration,
journal, approval gates). Each step keeps its existing owner tool and calls it; the coordinator
never reimplements a step's file formats.

**Why this repo owns the coordinator:** EAHG-01 found two partial implementations and no owner.
Of the two, `init-repository.mjs` is the only one that already has dry-run-by-default, blocked
states, conflict refusal (workflow owner, workspace identity), and a 726-line test suite. `aimem`
is the memory step's owner and stays that, but it cannot be the coordinator today: it has no
check/dry-run mode and its `--help` applies changes (E-03).

Confidence: high on the split of duties; the procedure below is a **spec** — implementation is
a separate, explicitly authorized ticket (section 8).

## 1. Capability inventory (existing tooling, measured)

Categories: `source` = read at pinned revision; `runtime` = live host probe 2026-12-11;
`doc` = repo documentation claim; `online-upstream-claim` = web_search result.
Every row is backed by an evidence id in section 7.

| # | Tool (owner repo @ revision) | What it creates / changes | Idempotency on rerun | Overwrite risk | Check / dry-run mode |
|---|---|---|---|---|---|
| 1 | `aimem init [--hooks]` (ai-memory-kit @ `e34913bc`, installed copy byte-size 12182 = upstream blob) | `.ai/*` from `templates/ai/`, `.engram/chunks/`, `.ai/bootstrap.d/`, root `AGENTS.md` + `.gga` from `templates/root/`, manifest project fill, `.gitignore` snippet merge; optional `.git/hooks/{post-merge,post-checkout}` | Mostly: `copy_if_absent` (E-01), `append_line_once` for `.gitignore` (E-02). Manifest placeholder replaced once. `.engram/.gitkeep` created if absent | **Hooks: unconditional `cp` over existing hook** (E-04). `.gitignore`: appends lines even into operator files (by design, additive). Templates never overwrite existing files | **None.** No `--check`, no `--dry-run`. `aimem init --help` is parsed as `init` with unknown arg ignored and **applies** (E-03, runtime-verified). `aimem init --hooks` in a worktree silently skips hooks (`[ -d .git ]` false) |
| 2 | `aimem bootstrap` | Local only: `engram sync --import` if engram present and chunks exist, runs `.ai/bootstrap.d/*.sh` regenerators, prints context summary | Regenerators are repo scripts; example in docs is exit-early-if-present. Import is a sync, rerunnable | Regenerator scripts are operator-owned arbitrary shell — coordinator must list, never edit | None needed: it is the apply-side local-state step. No repo files written except by regenerators |
| 3 | `aimem status` / `aimem doctor` | Nothing (read-only; doctor greps `.ai/` for secret-like patterns) | n/a | None observed | **This is the existing read-only check for the memory step.** But `status` reports the wrong project in worktrees (E-05) |
| 4 | `init-repository.mjs` (this repo @ `5406717`) | `.gitignore` appends (`.worktrees/`, `.codegraph/`, `.atl/`), `.worktrees/`, `.pi/workflow-owner.json`, `.pi/pi-extensible-workflows/settings.json` (`enableFullyInspectableMode`), `<gitdir>/engram-project-identity.json`, `.gga`, `AGENTS.md`, `.atl/skill-registry.md`; optional `--codegraph`, `--sqz`, `--bootstrap` (dev worktree + Herdr lead) | Dry-run default; per-step `configured/pending/skipped` detection; existing files reported `configured`, not rewritten; skill-registry normalized in place preserving operator rows (E-08..E-11) | `.gga`/`AGENTS.md` written only if absent. **Engram identity written to per-worktree gitdir in linked worktrees — diverges from canonical** (E-12). `writeFileSync` direct, no atomic rename, no lock, no journal (E-13) | **Yes: no `--apply` = dry-run plan.** But dry-run **blocks entirely on non-baseline branches** (main or detached origin/main only) and exits 0 while blocked (E-14) — unusable as a check from a normal task worktree |
| 5 | `init-repositories.mjs` (this repo) | Fan-out: discovers repos under `--parent`, dedups by `--git-common-dir` identity, prefers main/detached-origin-main checkout, calls `init-repository.mjs` per repo | Same as #4; dedup by common dir is correct (E-15) | Same as #4, multiplied by repo count | `--help` safe; without `--apply` prints `PLAN` and runs child in dry-run. Still inherits #4's baseline block |
| 6 | `first-session-bootstrap.mjs` (this repo) | `.worktrees/dev` from `origin/main`, Herdr workspace/tab/pane/agent, verified lead prompt; refuses dirty-on-arrival? No — verifies lead changed nothing (hashes before/after) | Reuses existing dev worktree/workspace/agent if identity matches; refuses prunable/stale (E-16) | Refuses foreign workflow owner, same-label foreign workspace, stale dev. Strongest guardrails in the set | Standalone without `--apply` prints `PLAN` but **calls Herdr `workspace list` (live read)** and exits 1 on identity conflict (E-17) |
| 7 | `bootstrap-dependencies.mjs` via `scripts/bootstrap.mjs` (this repo) | Machine-level deps: gentle-ai/pi, pi-workflows, wizard-ai, graphify, llmlingua, gga, herdr, rtk, sqz, skills CLI, 4 skill suites | Detects existing command/config before each action, skips with `INSTALLED`/`MANAGER-OWNED`; postcondition recheck after install (E-18) | **Skill suites are planned unconditionally** — no per-skill presence check, and it uses `skills add -g -a *` which conflicts with pi-dotenv's canonical-root linker model (E-19). Installer pipelines are `curl \| sh` (official URLs, pinned nowhere) | **Yes: dry-run default**, `--apply` to mutate. `--help` safe. This is machine bootstrap, NOT repo bootstrap — different scope, must not be merged into the repo procedure |
| 8 | `setup_env.sh` (pi-dotenv @ `origin/dev` `e48f5734`) | Machine provisioning: packages, `sync_pi()` rsync allowlist into `~/.pi/agent`, pi packages, Matt Pocock + Engineering Excellence + others via `npx skills add --agent cline`, `aimem` via pinned `AIMEM_REF=v0.1.0` installer, `gga` via clone installer, per-repo GGA via `agents/gga-pi/init-repo.sh`, `link-skills.mjs --apply` | `sync_pi` allowlist rsync `--delay-updates`, never deletes auth/sessions (E-20); `install_package` guards; skills/aimem/gga install only if command missing (E-21) | `sync_pi` replaces a leftover symlink target (backs up real file first). `npx skills add … --yes` is the placement mechanism pi-dotenv owns | No repo-level check mode. `check-config.sh` + `link-skills.mjs --verify` exist as machine checks (E-22). **Scope: machine, not repo.** The repo procedure consumes its outputs, never calls it |
| 9 | `agents/gga-pi/init-repo.sh` (pi-dotenv @ `origin/dev` `e48f5734`) | Per-repo: `.gga` symlink to profile, `agents/gga-pi` symlink bridge, pre-commit hook in **common-dir hooks** (`gga install` + bridge line rewrite via awk marker) | `link_path`: same target → no-op. Different existing target → **refuse (exit 2) unless `--replace`, which backs up to `<name>.local[.N]`, never deletes** (E-23). Broken symlink to wrong target also refuses | Lowest risk in the inventory: refusal + backup, no silent overwrite. Hook rewrite only touches the `gga run` line / appends bridge block | `--help`/`-h` safe, unknown `--*` exits 2. **No check/dry-run mode** — but refusal semantics make its apply safe to schedule after a check |
| 10 | `gga install` / `gga init` (GGA @ fork `c8493299`, installed v2.10.1) | `install`: marker-delimited block in `<git-path hooks>/pre-commit` (or commit-msg). `init`: sample `.gga` | `install`: marker present → `already installed`, exit 0; existing operator hook → block inserted before final `exit` or appended, operator content preserved (E-24). `init`: prompts `Overwrite? (y/N)`, default abort | `init` can overwrite `.gga` on `y` — coordinator must never call `gga init` unattended. `install` migrates legacy `ai-code-review` hooks in place (documented, bounded) | No dry-run. `gga install --help` **runs install logic** (treats `--help` as unknown arg, checks marker, exit 0) (E-25, runtime) |
| 11 | `graphify hook install` / `hook status` (graphifyy, installed at `/root/.local/share/uv/tools/graphifyy/…/graphify/hooks.py`) | post-commit/post-checkout/post-merge/post-rewrite marker blocks + git merge driver registration | `_install_hook`: marker block present → replace block in place or `already installed`; absent → append. Byte-identical rerun is a no-op (E-26) | **Model citizen for `core.hooksPath`:** resolves via `git rev-parse --git-path hooks`, allows in-repo (Husky) or builtin dir only, refuses outside paths and falls back to builtin with a warning (E-27). No overwrite of operator hook content outside markers | **`hook status` is a true read-only check** (runtime-verified: reports not-installed per hook + merge driver, exit 0) (E-28) |
| 12 | `codegraph init -i` (codegraph, `/root/.bun/bin/codegraph`) | `.codegraph/` worktree-local index | `init-repository` skips if `.codegraph` exists (E-10). CodeGraph itself: re-init behavior **BLOCKED_UNVERIFIED** (not run — would write outside read-only scope) | Index dir is gitignored in both init paths (`.codegraph/`) | `codegraph init --help` safe (runtime). `codegraph status` exists per `--help` (not probed against a missing index — downstream test T5) |
| 13 | `link-skills.mjs` (pi-dotenv @ `origin/dev`) | Skill symlinks/junctions from canonical `~/.agents/skills` into each harness root; moves duplicates in canonical-reading roots to backup dir | Dry-run default; `--verify` check-only; conflicts (differing copy) reported, exit non-zero, left in place; nothing ever deleted; `--apply` takes an `O_EXCL` lock file with PID, SIGINT/SIGTERM cleanup (E-29) | **Best-in-class:** backup-not-delete, lock, conflict-refusal. This is the template the coordinator's apply step should copy | **Yes:** default report-only, `--verify` pure check |
| 14 | Engram identity resolution (engram v3.7.2 + gentle-engram) | `<git-common-dir>/engram-project-identity.json` (canonical in this repo: `project: pi-herdr-orchestration`, mode 0600, runtime) | Three resolvers **disagree** in worktrees (E-05, E-12, E-30): gentle-engram resolves canonical via git remote/common dir; `aimem project_name()` = worktree basename lowercased (`eahg-04`); `init-repository` would write a per-worktree identity file | Wrong-resolution writes are the single highest-risk divergence: split-brain memory per worktree | `mem_current_project` (runtime) and `engram doctor`/`sync --status` are read-only probes |
| 15 | Matt Pocock suite / issue-ops / Engineering Excellence (skills, not installers) | Nothing per-repo. Presence is machine-level | n/a | n/a | Runtime inventory: Matt suite (`wayfinder`, `to-tickets`, `triage`, `tdd`, …) + `engineering-excellence` present under canonical `~/.agents/skills`; **`issue-ops` exists only as Pi-local `~/.pi/agent/skills/issue-ops`** (E-31) — by the skill-layout rule that is correct placement for a Pi-only skill, but a repo check must not expect it in the canonical root |

### 1.1 Conflicts and gaps (numbered, each blocks a naive merge of the tools above)

1. **Three Engram project resolvers disagree in a linked worktree** (`eahg-04` vs `pi-herdr-orchestration` vs per-worktree identity file). Any bootstrap that calls both `aimem init` and `init-repository --apply` from a worktree can create two identities. **This is the load-bearing bug the procedure must design around** (invariant I3, step S3).
2. **`aimem init` has no check/dry-run and `--help` applies.** A coordinator cannot wrap it blindly; it must pre-flight with its own read-only probes and call `aimem init` only in apply, only when the probe says the memory step is incomplete (E-03).
3. **`init-repository` dry-run blocks on any non-baseline branch** (E-14). A universal check must run from task worktrees; the baseline rule is correct for *apply* (first-session creation) and wrong for *check*.
4. **Two `.gga` templates with different providers:** ai-memory-kit root template sets `PROVIDER="codex"` (E-32); `init-repository` writes `PROVIDER="kilo:reviewer-model"` (E-33); this repo's committed `.gga` sets **no** PROVIDER (machine-local by design, E-34); `gga-pi/init-repo.sh` symlinks a profile instead of writing a file. Four shapes, one filename. The procedure must pick exactly one writer per repo shape (step S5) and treat any existing `.gga` (file or symlink, even broken) as operator-managed.
5. **`.engram/` ignore conflict:** this repo's `.gitignore:2` ignores `.engram/`; ai-memory-kit's snippet deliberately does **not** ignore the committed chunks dir (E-35). `aimem init` therefore creates a chunks dir that this repo's policy then ignores. Coordinator check must report this as a policy question, never silently flip either file.
6. **`bootstrap-dependencies.mjs` skill-suite step conflicts with the linker model** (`skills add -g -a *` unconditionally, E-19) vs pi-dotenv's `--agent cline` + `link-skills.mjs --apply`. Machine scope: the repo procedure excludes it; the conflict is handed to a separate backlog item (B4).
7. **Hook writers use three different resolutions:** `aimem --hooks` → `$root/.git/hooks` (breaks/skips in worktrees, unconditional `cp`); `gga install` → `git rev-parse --git-path hooks` (correct); graphify → `--git-path hooks` with allowlist (correct + safest); `gga-pi/init-repo.sh` → `--git-common-dir`/hooks (correct for shared hooks, ignores `core.hooksPath`). No repo on this host sets `core.hooksPath` today (runtime: unset, E-36), but Husky repos would diverge. Procedure: graphify's allowlist semantics are the spec (I2).
8. **No tool has a journal/lock/atomic-write discipline except `link-skills.mjs`** (lock file + backup, E-29) and graphify/`gga-pi` (temp-file + rename for hooks: `gga-pi` awk rewrite uses `mktemp` + `mv`, E-23). `init-repository` writes files directly (E-13): an interrupted apply can leave truncated JSON (`.pi/…/settings.json`, identity). Recovery semantics must come from the coordinator (section 4.4).
9. **Broken-symlink state exists in production:** `/root/.agents/skills/pi-model-fit/.gga` → `../dotenv/agents/gga-pi/profiles/reviewer.gga` (target absent) (E-37). Existence checks using `-f`/`existsSync` misreport broken links as absent and would overwrite-by-create. `gga-pi`'s `link_path` handles this by refusal (E-23); `init-repository`'s `existsSync(.gga)` does not distinguish (E-33). Check step must use `lstat` semantics.
10. **Template drift:** ai-memory-kit templates (`templates/ai/*`, `templates/root/*`) are the `.ai/` source (E-38), but this repo's `.ai/` predates/diverges (no `.ai/bootstrap.d/` here, runtime). Coordinator creates missing files only; it never diffs template-vs-curated content as a failure — drift is reported as `CUSTOMIZED`, a pass state, not a defect.

## 2. The procedure (spec)

### 2.1 Modes

| Mode | Flag | Writes | Exit codes | Use |
|---|---|---|---|---|
| **check** | `--check` (default when no flag) | Nothing. Read-only probes only, including `graphify hook status`, `aimem status` parsing, `lstat` walks | `0` = all steps PASS or CUSTOMIZED(operator file present); `1` = any FAIL (missing/invalid/conflict); `2` = BLOCKED_UNVERIFIED (probe tool missing/unreadable) | Day-to-day: "is this repo bootstrapped?" Safe from any branch, any worktree |
| **dry-run** | `--dry-run` | Nothing. Prints the exact per-step plan `init-repository` would execute, with target paths and owner tool per step | `0` = plan computed; `1` = plan has a refusing step (conflict); `2` = BLOCKED_UNVERIFIED | Before asking for apply approval (checkpoint A2) |
| **apply** | `--apply` | Only the steps listed in the approved plan, in order, journaled (4.4) | `0` = all applied/skipped-already-correct; `1` = a step failed (journal says where; rerun resumes); `2` = BLOCKED_UNVERIFIED preconditions | Only after checkpoints A1-A3 (2.3) |

Mode resolution: `--apply` requires an explicit plan file or the literal `--i-understand-this-writes` acknowledgement recorded in the journal; bare `--apply` re-runs check+dry-run first and refuses if the tree changed since the shown plan (TOCTOU guard: re-hash operator files' mtimes/hashes recorded at plan time).

### 2.2 Steps (each step: owner tool is called, never reimplemented)

| Step | What | Owner tool (exact call in apply) | Skipped when (check verdict) |
|---|---|---|---|
| S0 | Locate repo: `--git-common-dir`, `--git-path hooks`, worktree list, current branch. **No baseline requirement in check/dry-run**; baseline (main or detached origin/main) required only for S8 | git only | n/a — S0 failure = BLOCKED exit 2 |
| S1 | `.gitignore` entries: `.worktrees/`, `.codegraph/`, `.atl/`, `.engram/` policy report (gap 5: report, don't flip) | coordinator appends missing lines only (same as `init-repository` today) | all present → PASS; `.engram/` ignored while `.ai/manifest.yml` declares committed chunks → CUSTOMIZED+warning, never auto-fix |
| S2 | Memory scaffold: `.ai/*`, `.engram/chunks/`, `.ai/bootstrap.d/`, root `AGENTS.md` (`.gga` is **not** aimem's to create here — S5 already handled it, and aimem's template would inject a provider, gap 4). **Runs after S3-resolve and S5** (see Execution order) | `aimem init` (no `--hooks`; hooks are S6) — called only if check finds any of `.ai/manifest.yml`, `.ai/CONTEXT.md` absent | all present → PASS (CUSTOMIZED if content differs from template — pass, informational) |
| S3 | **Engram canonical identity:** resolve **before** S2 runs `aimem init` (aimem would fill a placeholder manifest with the worktree basename, gap 1), write **after** S2 only if still absent, always in `<common-dir>/engram-project-identity.json` (never per-worktree gitdir). Precedence: existing common-dir identity > git remote repo name > pre-existing manifest `engram_name` > common-dir parent basename. If S2 created `.ai/manifest.yml` this run and aimem filled a name ≠ canonical, coordinator rewrites that one line to canonical (journaled; only when the file was absent before apply). Verify via `mem_current_project`-equivalent resolution from a linked worktree | coordinator (fixes E-12); reads `.ai/manifest.yml` as aimem does | identity exists in common dir → PASS even if per-worktree file also exists → then CONFLICT warning listing both (operator decides; never auto-delete) |
| S4 | PiWorkflow/Herdr transport: `.pi/workflow-owner.json` + `.pi/pi-extensible-workflows/settings.json` | `init-repository.mjs` logic (existing, tested E-08) | owner marker = `pi-herdr-orchestrator` → PASS; other owner → FAIL-refuse (existing behavior preserved) |
| S5 | GGA: exactly one writer by repo shape — **if `agents/gga-pi` profile convention adopted: `gga-pi/init-repo.sh <repo>`; else if `.gga` absent: write minimal `.gga` with NO provider line** (this repo's shape, E-34); hook via `gga install` only if hook absent and no `core.hooksPath` surprise (I2). **Executes before S2**, so aimem's root template never creates `.gga` | `gga-pi/init-repo.sh` (pi-dotenv) or coordinator file write; `gga install` (upstream) for the hook block | `.gga` exists (file, symlink resolving, **or broken symlink** → CUSTOMIZED-refuse, gap 9) → PASS/skip |
| S6 | Hooks: graphify (opt-in flag `--graphify`), aimem hooks **only if operator opts in** | `graphify hook install`; `aimem init --hooks` is **not** called by the coordinator (E-04 overwrite risk) — instead report as manual step | `graphify hook status` all-installed → PASS; `core.hooksPath` set outside repo+builtin → FAIL-refuse with graphify's message semantics (E-27) |
| S7 | Skill registry `.atl/skill-registry.md` + `.worktrees/` dir | `init-repository.mjs` logic (existing normalization, operator rows preserved, E-11) | byte-identical → PASS |
| S8 | First-session (optional, `--bootstrap`): dev worktree + Herdr lead. **Baseline reconciliation:** never gates S0-S7/S9 (any branch, incl. `origin/dev` task worktrees). Runs only in the two cases of the Baseline rule below: new repo without `dev` (create from `origin/main`) or existing `dev` containing `origin/dev` (reuse, ancestry rechecked) | `first-session-bootstrap.mjs` (existing; `origin/dev` containment check is a B3 tightening over today's `origin/main`-only check) | Absent `--bootstrap` → step reported `SKIPPED-BY-FLAG`, never a failure |
| S9 | Local rehydration: `aimem bootstrap` (engram import + `.ai/bootstrap.d/*.sh`) | `aimem bootstrap` | Runs only in apply, only after S2/S3 pass. Regenerator failures surface as step warnings (aimem already continues; coordinator records them) |
| S10 | Machine deps (**out of repo scope**): presence report only | `bootstrap-dependencies.mjs` detection half (read-only reuse); install half is a separate machine procedure | Missing command → `MISSING-DEP` report line, exit unaffected in check; apply never installs machine deps from the repo procedure |

Explicitly **not** steps: `setup_env.sh` (machine provisioning), `link-skills.mjs --apply` (machine skill placement), `npx skills add` suites, `codegraph init` is optional-flag only (S11: `--codegraph` → `codegraph init -y`, skipped if `.codegraph` exists or binary missing — same as today, E-10).

**Execution order:** S0 → S1 → S3-resolve (no write) → S5 → S2 → S3-write/verify → S4 → S6 → S7 → S8 → S9. Step ids are labels, not sequence; the two orderings that matter are identity-resolution before `aimem init` and GGA before `aimem init`.

**Baseline rule (reconciled):** check/dry-run/apply for S0-S7 and S9 run from any checkout, including task worktrees branched from `origin/dev` — this is the branch model. The only main-baseline requirement in the whole procedure is inside S8's owner (`first-session-bootstrap`), and it applies in exactly two cases: (a) **new repo, no `dev` branch or worktree exists yet** — S8 creates `dev` from `origin/main`, and that commit becomes the first `origin/dev` on push; (b) **`dev` already exists** — S8 reuses it and requires `git merge-base --is-ancestor origin/dev dev` (containment of the integration baseline) in addition to today's `origin/main` ancestry check, refusing otherwise. In case (b) no checkout on `main` is needed at all. Task work itself always starts from `origin/dev` per repo policy; S8 never creates task branches.

### 2.3 Approval checkpoints

| Gate | When | Operator sees | Operator action |
|---|---|---|---|
| A1 | Before first apply on a repo | check report (section 3 format) | acknowledge repo identity + canonical Engram project name (S3) — this is the split-brain guard |
| A2 | Before every apply | dry-run plan: per-step owner tool, exact target paths, files-to-create vs files-to-modify separated | approve plan hash; apply refuses if plan inputs changed (2.1 TOCTOU) |
| A3 | Any refusing step (foreign workflow owner, foreign workspace, hooksPath outside allowlist, conflicting `.gga`, per-worktree identity conflict) | the refusal reason verbatim from the owner tool | manual decision recorded in journal; coordinator never overrides refusals |
| A4 | After apply | per-step result + journal path + rerun command | none required; rerun of apply is the documented recovery |

### 2.4 Safety invariants

- **I1 Never overwrite operator-managed files.** Existing file/symlink (including broken symlink, `lstat`-detected) at any target path ⇒ skip or refuse; content is never read as "wrong" merely for differing from a template (CUSTOMIZED = pass).
- **I2 Hooks:** resolve hooks dir only via `git rev-parse --git-path hooks`; accept in-repo or builtin-common-dir locations (graphify semantics, E-27); never write through a `core.hooksPath` pointing outside the repo. Hook edits are marker-block appends/replacements only.
- **I3 One canonical Engram identity:** exactly one identity file, in `--git-common-dir`; project name precedence: existing common-dir identity > git remote repo name > pre-existing manifest `engram_name` > common-dir parent basename. Resolution happens before `aimem init` runs (S3/S2 order), so aimem's worktree-basename fill can never become canonical. Per-worktree identity files are reported as CONFLICT, never created, never deleted automatically.
- **I4 No credential exposure:** coordinator never reads or copies `auth.json`, `*.local`, `.env*` contents (paths may be listed, contents never hashed into public artifacts... note: plan hashes in 2.1 cover only coordinator-written targets, not operator secrets). `.gga` written by coordinator contains no PROVIDER line (machine-local secret-adjacent config stays machine-local, E-34).
- **I5 No second installer:** every step calls its owner tool or the one tested implementation in `init-repository.mjs`; new file formats are forbidden (`.gga`, identity JSON, registry md formats are frozen as-is).
- **I6 Journal + atomicity:** apply writes `<common-dir>/bootstrap-journal.jsonl` (append-only: step, tool, target, before-state `absent|present|symlink->…`, result, timestamp); each file write is temp-file-in-same-dir + rename (link-skills/graphify pattern, E-26/E-29); a PID lock file in common dir refuses concurrent apply (link-skills pattern).
- **I7 Idempotent rerun:** apply on a fully-bootstrapped repo performs zero writes and exits 0 (proved by T2). Every step's check predicate is the same predicate apply uses to skip.
- **I8 Scope fence:** repo procedure never runs `setup_env.sh`, `pi install`, `npx skills add`, `gga init`, or any `curl | sh`. Machine provisioning stays with pi-dotenv/setup-ai.

### 2.5 Output contract (check mode)

One line per step, machine-grepable, matching the existing `init-repository` vocabulary:

```
PASS     S2-memory       .ai/manifest.yml present (engram_name: pi-herdr-orchestration)
CUSTOM   S5-gga          .gga present (operator-managed, skipped)
CONFLICT S3-engram-id    per-worktree identity at .git/worktrees/eahg-04/... differs from canonical; manual decision needed
MISSING  S2-memory       .ai/CONTEXT.md absent; apply would run: aimem init
BLOCKED  S6-hooks        probe unavailable: graphify not on PATH
Summary: 7 PASS, 1 CUSTOM, 1 CONFLICT, 1 MISSING, 0 BLOCKED
Result: check failed (1 CONFLICT, 1 MISSING)
```

Exit 0 iff no FAIL-class states (CONFLICT/MISSING/misconfigured). CUSTOM/PASS/SKIPPED-BY-FLAG never fail the check.

## 3. Test matrix (for the implementation ticket; pass criteria per case)

| Case | Setup | Run | Pass criteria |
|---|---|---|---|
| T1 normal repo | fresh bare dir with `git init`, no `.ai/`, no hooks | check → dry-run → apply → check | check1 exits 1 listing MISSING; apply exit 0; check2 exit 0 all PASS; `git status` shows only expected new files (`.ai/`, `.engram/.gitkeep`, `.gga` no-provider, `AGENTS.md` if absent, `.gitignore` additions, `.pi/` markers, `.atl/` registry, common-dir identity) |
| T2 already-initialized | T1 repo, apply again | apply | **zero writes**: journal records all-skip; file mtimes/hashes unchanged; exit 0 |
| T3 git worktree | linked worktree of T1 repo + new linked worktree | check in linked worktree; apply in linked worktree | identical verdicts from both checkouts; identity file count in common dir = 1, project name canonical; no file created under `.git/worktrees/<name>/` except git's own; `mem_current_project` from worktree = canonical project |
| T4 broken symlinks | `.gga` → nonexistent target; `.atl/skill-registry.md` symlink to `/nonexistent`; skill-root broken link (shape of E-37) | check; apply | check reports CUSTOM-refuse for `.gga` (not MISSING); apply leaves broken links untouched, exit 0 with skip lines; no `existsSync`-based create-over-link anywhere (assert via `lstat` in journal before-states) |
| T5 missing deps | PATH without `graphify`, without `codegraph`, without `engram` | check | affected steps `BLOCKED` (exit 2), other steps still reported; no crash, no partial apply possible since check failed |
| T6 interrupted init | kill -9 apply mid-S4 (simulate with a step delay hook in test) | rerun apply | rerun resumes from journal: completed steps skip, interrupted step's target is either fully-renamed or absent (atomicity, I6); final check exit 0; no truncated JSON parses |
| T7 operator conflicts | foreign `.pi/workflow-owner.json`; `core.hooksPath` → `/tmp/evil`; same-label foreign Herdr workspace | check; apply | all three refuse at A3 with owner-tool messages; apply exit 1, zero writes outside journal; operator files byte-identical before/after |
| T8 non-baseline branch | task branch checkout (shape of E-14) | check; dry-run | check/dry-run complete fully (no baseline block); only S8 reports baseline-refused when `--bootstrap` given |
| T9 hooksPath husky-style | `core.hooksPath=.husky/_` inside repo | check with `--graphify` | graphify step targets `.husky/_` (in-repo allowed, E-27); S5 `gga install` step reports hooksPath-present and defers to graphify resolution instead of writing common-dir hooks blindly |

## 4. Why not the alternatives

- **Coordinate inside `aimem`:** rejected — aimem is a shell script owned by ai-memory-kit whose contract is memory-only; coordinator needs Herdr/PiWorkflow/GGA knowledge that memory kit must not grow. aimem still needs two upstream fixes (backlog B1/B2) regardless of coordinator choice.
- **New standalone `repo-bootstrap` tool:** rejected — third installer, exactly what #305 forbids. The coordinator is a mode + journal layer over `init-repository.mjs`, reusing its tests.
- **Call `init-repositories.mjs` as-is:** insufficient — baseline block kills check mode (gap 3), Engram identity writes to wrong dir in worktrees (gap 1), no journal/lock (gap 8).

## 5. Implementation backlog (unexecuted, for separate tickets)

| Id | Item | Owner repo | Why |
|---|---|---|---|
| B1 | `aimem`: add `--check` (report-only) and make `init --help` print usage; canonical project from `--git-common-dir` identity/manifest in worktrees | ai-memory-kit | gaps 1, 2; without it S2/S3 need coordinator-side probes forever |
| B2 | `aimem init --hooks`: marker-append instead of `cp` overwrite; resolve hooks via `--git-path hooks` | ai-memory-kit | gap 7, E-04 |
| B3 | `init-repository.mjs`: `--check` mode exempt from baseline block; Engram identity to common dir; temp+rename writes; journal+lock; `lstat` symlink handling | pi-herdr-orchestration (this repo) | gaps 1, 3, 8, 9 — the core implementation ticket |
| B4 | `bootstrap-dependencies.mjs`: presence-check skill suites before planning; align placement with pi-dotenv linker (`--agent cline` + link) or drop the step | pi-herdr-orchestration | gap 6, E-19 |
| B5 | Decide `.engram/` ignore policy per repo class (committed-chunks vs ignored) and encode as S1 report rule | pi-herdr-orchestration + ai-memory-kit doc | gap 5 |
| B6 | Test matrix T1-T9 as automated fixtures | pi-herdr-orchestration | section 3 |

## 6. BLOCKED_UNVERIFIED

- **CodeGraph re-init overwrite semantics** (row 12): not run; read-only scope forbids creating `.codegraph/` outside test fixtures. Downstream: B6/T5.
- **Graphify `hook install` merge-driver registration** (`.git/config` keys): source shows driver setup exists (`hook install` provisions it per `--help`), exact config keys not extracted. Check mode only needs `hook status` (verified). Downstream: B3.
- **Engram identity precedence inside `engram sync`** when manifest name, identity file, and cwd basename all differ: gentle-engram resolution verified at runtime (E-30); raw CLI `engram sync --status` from a worktree not probed (would need daemon). Downstream: EAHG-05.
- **`sqz init` project-hook semantics**: only `init-repository`'s skip-if-Claude-settings-exists logic read (E-10); `sqz init -y --only claude` not run. Coordinator treats sqz as optional-flag step mirroring codegraph.
- **Online cross-check of ai-memory-kit upstream beyond `gh`:** exa unavailable in this session (`Missing EXA_API_KEY`, E-40); web_search used once for git hooks semantics (E-41). All repo claims rest on `gh`/local source, which outranks web summaries for owned repos.

## 7. Evidence register

| Id | Identity (repo @ branch/commit) | Source path + line / command | Category | Confidence | Limitations | Downstream |
|---|---|---|---|---|---|---|
| E-01 | ai-memory-kit @ main `e34913bc` (installed `/root/.local/bin/aimem`, 12182 bytes = upstream blob size) | `aimem:74-83` `copy_if_absent` | source+runtime | high | installed==upstream by size, not full hash diff | B3 |
| E-02 | same | `aimem:85-91` `append_line_once`; `aimem:94-148` `cmd_init` | source | high | — | B3 |
| E-03 | same | runtime: `aimem init --help` in scratch worktree applied scaffold (`.gitignore` +4 lines); restored via `git checkout -- .gitignore`. Dispatch `aimem:288-300` has no `--help` branch inside `cmd_init` | runtime | high | side effect confined to one worktree, reverted; incident recorded, not hidden | B1 |
| E-04 | same | `aimem:150-162` `install_hooks`: `[ -d .git ]` guard, unconditional `cp` | source | high | — | B2 |
| E-05 | same | `aimem:59-63` `project_name()` basename-lowercase; runtime `aimem status` in worktree-skill repo reported `worktree-skill-repository-governance` | source+runtime | high | — | B1, B3 |
| E-06 | same | `aimem:230-255` `cmd_status`, `257+` `cmd_doctor` (secret grep) | source | high | — | B3 |
| E-07 | ai-memory-kit @ `e34913bc` | `gh api …/git/trees/…?recursive=1`: `templates/ai/*`, `templates/root/{AGENTS.md,gga,gitignore-snippet}`, `hooks/{post-merge,post-checkout}`, `docs/bootstrap.md` | source (via gh) | high | tree at pinned SHA | B1 |
| E-08 | pi-herdr-orchestration @ `5406717` | `init-repository.mjs:1-42` flags/help; dry-run default | source | high | — | B3 |
| E-09 | same | `init-repository.mjs:99-117` workflow-owner conflict refusal | source | high | — | B3 |
| E-10 | same | `init-repository.mjs:373-392` codegraph/sqz skip predicates | source | high | sqz binary semantics not probed | B3 |
| E-11 | same | `init-repository.mjs:440-460,500,511` skill-registry normalize/create; tests `init-repository.test.mjs:572-645` | source | high | — | B3 |
| E-12 | same | `init-repository.mjs:276-295` `resolveGitDir` (gitdir, not common-dir), `:297-322` identity write at `:299,315` | source + runtime (`--git-dir` ≠ `--git-common-dir` in eahg-04; identity absent in per-worktree dir, present canonical in common dir) | high | — | B3 |
| E-13 | same | direct `writeFileSync` at `:315,342,363,500,511`; no lock/journal in file | source | high | absence-of-feature claim by full-file read | B3 |
| E-14 | same | `init-repository.mjs:128-135` baseline block; runtime: dry-run in eahg-04 printed `BLOCKED git-baseline … Result: blocked`, exit 0 | source+runtime | high | — | B3, T8 |
| E-15 | same | `init-repositories.mjs:14-24` identity via `--git-common-dir` dedup; `:26-48` baseline preference | source | high | — | B3 |
| E-16 | same | `first-session-bootstrap.mjs:13` baseline definition; `ensureDevWorktree` refuse prunable/stale; tests `first-session-bootstrap.test.mjs:291-652` | source | high | Herdr live paths not run | B3 |
| E-17 | same | `first-session-bootstrap.mjs` main block: no-apply prints PLAN after `assertWorkspaceIdentity` (live `herdr workspace list`) | source | high | — | B3 |
| E-18 | same | `bootstrap-dependencies.mjs:28-37` help/dry-run; `:370+` ensureGga skip-if-present; runtime dry-run output 2026-12-11 (all INSTALLED except 4 skill PLANs) | source+runtime | high | — | B4 |
| E-19 | same | `bootstrap-dependencies.mjs:474-498` `REQUIRED_SKILL_SUITES` + unconditional `action()` per suite, `skills add -g -a *` | source | high | — | B4 |
| E-20 | pi-dotenv @ origin/dev `e48f5734` | `setup_env.sh:334` `sync_pi()` (origin/dev numbering); local clone read at `ca5a3d8` dirty tree — line content verified identical via `git show origin/dev:` greps | source | high | two revisions consulted; origin/dev governs | — |
| E-21 | pi-dotenv @ origin/dev `e48f5734` | `setup_env.sh:839-852` Matt suite + Engineering Excellence via skills CLI; `:868,886` `AIMEM_REF=v0.1.0` pinned installer; `:923-936` gga clone-install then `agents/gga-pi/init-repo.sh`; `:959` link-skills `--apply` | source | high | — | B4 |
| E-22 | pi-dotenv @ origin/dev | `setup_env.sh:41` `check-config.sh && node agents/link-skills.mjs --verify` | source | high | — | — |
| E-23 | pi-dotenv @ origin/dev `e48f5734` | `agents/gga-pi/init-repo.sh:57` `backup_path`, `:74` `link_path` (refuse w/o `--replace` at `:85,89`), `:110-117` common-dir hook + conditional `gga install` | source (via `git show origin/dev:`) | high | not executed | B3 |
| E-24 | gentleman-guardian-angel @ fork `c8493299` (installed v2.10.1) | `bin/gga:389` `cmd_init` (prompt-overwrite `:394-401`); `bin/gga:494-600` install: `--git-path hooks` `:510`, marker check `:540-544`, append-before-exit `:558-596` | source | high | fork branch `feat/staged-diff-only` ≠ installed build provenance | B3 |
| E-25 | same | runtime: `gga install --help` printed banner + `hook already installed in pre-commit`, exit 0 | runtime | high | ran in a repo where hook existed | B3 |
| E-26 | graphifyy installed (`/root/.local/share/uv/tools/graphifyy/lib/python3.12/site-packages/graphify/hooks.py`) | `hooks.py:880-910` `_install_hook` marker replace/append | source | high | installed build, upstream repo not pinned by SHA | B3 |
| E-27 | same | `hooks.py:811-818` `_hooks_path_allowed`, `:820-878` `_hooks_dir` via `--git-path hooks` | source | high | — | B3, T9 |
| E-28 | same | runtime in eahg-04: `graphify hook status` → 4 hooks not installed, merge driver not registered, exit 0 | runtime | high | — | B3 |
| E-29 | pi-dotenv @ origin/dev (local `ca5a3d8` read) | `agents/link-skills.mjs:1-33` header contract (dry-run default, `--verify`, backup-not-delete), `:65-95` `O_EXCL` lock | source | high | local tree dirty; header/lock logic stable across revisions read | B3 |
| E-30 | gentle-engram runtime | `mem_current_project{cwd:eahg-04}` → `project: pi-herdr-orchestration, project_source: git_remote`; common-dir identity file `{"project":"pi-herdr-orchestration",…}` mode 0600 | runtime | high | resolution internals not read | B1/B3, T3 |
| E-31 | host runtime | `ls ~/.agents/skills`: wayfinder/to-tickets/triage/engineering-excellence present; `issue-ops` only at `~/.pi/agent/skills/issue-ops` | runtime | high | snapshot 2026-12-11 | — |
| E-32 | ai-memory-kit @ main | `templates/root/gga` via gh: `PROVIDER="codex"`, `FILE_PATTERNS="*"` | source (via gh) | high | — | B3 |
| E-33 | pi-herdr-orchestration @ `5406717` | `init-repository.mjs:326-345` `.gga` write-if-absent with `PROVIDER="kilo:reviewer-model"` | source | high | — | B3 |
| E-34 | pi-herdr-orchestration @ `5406717` | `.gga:1-20` committed config, PROVIDER intentionally unset (machine-local) | source | high | — | B3 |
| E-35 | this repo vs ai-memory-kit | `.gitignore:2` `.engram/` here; ai-memory-kit `templates/root/gitignore-snippet` ignores `.atl/,.codegraph/,*.local,.env.local`, explicitly not `.engram/` | source | high | — | B5 |
| E-36 | host runtime | `git config --get core.hooksPath` in eahg-04 → unset (exit 1); common hooks dir contains only GGA pre-commit (marker block, runtime `cat`) | runtime | high | this repo only | T9 |
| E-37 | host runtime | `find ~/.agents/skills ~/.pi/agent/skills -type l ! -exec test -e` → `/root/.agents/skills/pi-model-fit/.gga` broken | runtime | high | — | T4 |
| E-38 | ai-memory-kit @ `e34913bc` | `docs/bootstrap.md` via gh: init idempotency claims, bootstrap regenerators, secrets-never-committed | doc | medium | doc matches source read (E-01/E-02) | — |
| E-39 | pi-herdr-orchestration @ `5406717` | `package.json` scripts: `bootstrap`/`init-repo`/`init-repos` (+`:apply` variants) all delegate to skill scripts | source | high | — | — |
| E-40 | exa tooling | `exa` call → `Missing EXA_API_KEY or exaApiKey in ~/.pi/web-search.json` | runtime | high | — | §6 |
| E-41 | git documentation | `web_search` "git rev-parse --git-path hooks linked worktree core.hooksPath" → git-scm.com docs (rev-parse, worktree, config, githooks) | online-upstream-claim | high | used only for git semantics, corroborated by E-27 source + E-36 runtime | T9 |

## 8. Tools used / not used

- **Used:** `gh` (all GitHub state: issue #305, ai-memory-kit tree/templates/docs at pinned SHAs, pi-dotenv `origin/dev` via local clone `git show`), local source reads (this worktree @ `5406717`, pi-dotenv clone @ `origin/dev` `e48f5734`, GGA fork @ `c8493299`, installed graphifyy `hooks.py`, installed `aimem`), runtime probes (`aimem --help/init/status`, `init-repository.mjs` dry-run, `bootstrap-dependencies.mjs` dry-run, `graphify hook status`, `codegraph --help`, `gga --help/install --help`, `mem_current_project`, broken-symlink `find`), `web_search` once (E-41).
- **Not used:** `exa` (unavailable, E-40); `rich_fetch` (no URL-shaped evidence needed beyond gh); pi-data-search stack services (no external research question remained after local/gh inventory).
- **Verification commands run (read-only):** `gh issue view 305`; `node scripts/init-repo.mjs --help` / dry-run `--dir <eahg-04>` (blocked at baseline, zero writes, `git status` clean after); `node scripts/init-repositories.mjs --help`; `node scripts/bootstrap.mjs --help` + full dry-run; `aimem status`; `graphify hook status`; `git config --get core.hooksPath` (unset); broken-symlink find over both skill roots. No `--apply` was run anywhere in this ticket.
- **Incident (recorded):** `aimem init --help` applied changes in the session's starting worktree (evidence E-03); the single tracked-file change (`.gitignore` +4 lines) was reverted immediately. This incident is itself finding gap 2.

## 9. Downstream

| Ticket/item | Receives |
|---|---|
| B1, B2 (ai-memory-kit) | aimem `--check`/help-safety, canonical worktree project, hook marker-append |
| B3 (pi-herdr-orchestration) | the coordinator implementation: check mode off-baseline, common-dir identity, journal/lock/atomic writes, `lstat` handling |
| B4 | bootstrap-dependencies skill-suite/linker conflict |
| B5 | `.engram/` ignore policy decision |
| B6 / T1-T9 | automated fixture suite for the procedure |
| EAHG-05 (live inventory) | Engram CLI sync resolution under divergent names (§6) |
