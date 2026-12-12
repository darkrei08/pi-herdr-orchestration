# ORCH-10b re-measurement (#297)

Post-change re-measurement against the ORCH-10 baseline (#293,
`research/orch-10-baseline.md` on branch `research/orch-07-10-baseline`; host
copy `/tmp/orch10-baseline.md`). Same protocol, same host class, this host.
Measurement only: no product code was changed and no optimization was
attempted.

Worktree: `/root/git/personale/pi.dev/pi-herdr-orchestration/.worktrees/orch10b-remeasure`,
branch `ticket/297-orch10b-remeasure`, HEAD
`f87d40956ab791b9de08d2df50a2e7a317e2a657` (includes ORCH-05 #345 and
ORCH-09 #346). Changes left uncommitted for master.

Measurement window: 2026-12-12, session timestamps 08:54-08:55 UTC (host
local clock 09:54-09:55). All values below are from this run only; anything
not measured is listed under NOT MEASURED.

Software confound, stated up front: **Pi changed between baseline and this
run — 1.8.0 (baseline) -> 1.9.1 (now)**. Installed
`pi-herdr-orchestration` is 1.11.1 now. `pi-extensible-workflows` is 6.4.0
now with byte-identical installed size (see row 7). Deltas therefore mix
Pi-version change, package growth, suite growth, and host load; they are
not pure before/after product-code deltas.

## Host block

| Fact | Baseline (#293) | This run (#297) | Diff |
|---|---|---|---|
| Host | `herdr`, Linux 7.0.14-30-pve x86_64 | `herdr`, Linux 7.0.14-30-pve #1 SMP PREEMPT_DYNAMIC PMX 7.0.14-30 (2026-11-16T21:55Z) x86_64 GNU/Linux | same host, same kernel |
| CPU cores (`nproc`) | 16 | 16 | none |
| RAM (`free -m` / `MemTotal`) | 38,512 MiB (`MemTotal: 39436288 kB`), 16,256 MiB swap | 38,512 MiB (`MemTotal: 39436288 kB`), 12,512 MiB swap (`SwapTotal: 12812288 kB`) | RAM identical; swap smaller by 3,744 MiB |
| RAM available during smokes | 14,145 MiB before, 14,424 after trivial, 15,055 after all | 15,263 MiB before, 15,500 MiB after workflow (`free -m`); used 23,248 before, 23,011 after | comparable; slightly more free now |
| Load | busy host, load average about 12 at end, uncontrolled concurrent load | load average 21.53 / 17.41 / 17.62 (`uptime` at start), uncontrolled concurrent load | **busier now** — wall deltas are biased upward |
| Pi version / path | `1.8.0`, `/root/.pi/agent/bin/pi` | `1.9.1`, `/root/.pi/agent/bin/pi` | **version changed** |
| Node | not recorded | `v22.23.4` (`/root/.nvm/versions/node/v22.23.4/bin/node`) | baseline has no value to compare |
| Model for smokes | `opencode-go/muse-ember-1.1-free`, thinking high | `opencode-go/muse-ember-1.1-free`, thinking high (explicit `--provider/--model`; run current-session env was `cliproxyapi/meta/muse-ember-1.1:free`, not used for smokes) | same smoke model |
| `/usr/bin/time` | absent | not rechecked this run; baseline python fallback reused verbatim | n/a |

## Protocol (exact commands)

Isolated smoke profile reused unchanged: `PI_CODING_AGENT_DIR=/tmp/orch10-baseline/agent`
(read-only copies of `auth.json`, `models.json`, `models-store.json`; no
`settings.json`, no packages; symlink `agent/pi-ext-roles ->
/root/.pi/agent/pi-ext-roles` from baseline reused for role discovery). As
in baseline, workflow run state landed outside the isolated dir under
`/root/.pi/workflows/projects/orch10b-remeasure-b6a070efacf0/sessions/<session>/runs/<runId>/`.

Model-call budget for this ticket: 3 trivial `pi -p` calls + 1 workflow
admission call (the workflow child is spawned by the extension internally).
All 4 succeeded; no validation-failure attempt occurred this run.

1. **Host.** `uname -a; nproc; free -m; grep -E 'MemTotal|SwapTotal' /proc/meminfo; date -u +%FT%TZ; node --version; pi --version; uptime` (output in Host block).
2. **Pi startup (5 samples, no model call, baseline step 1 method).**
   Fresh `python3` per sample: `time.perf_counter()` around
   `subprocess.run(["pi","--version"])`, child max RSS from
   `resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss` (KiB on Linux)
   for that isolated child. Cross-check (not counted): one cumulative
   python process, 5 samples, median wall 0.3957s.
3. **Trivial prompt (3 samples).** Python `perf_counter` wrapper around
   `PI_CODING_AGENT_DIR=/tmp/orch10-baseline/agent pi -p --provider opencode-go --model muse-ember-1.1-free 'Reply with the single word OK.'`
   with `cwd` = this worktree. Usage read from the assistant `usage`
   field in each smoke session jsonl under
   `/tmp/orch10-baseline/agent/sessions/--root-git-personale-pi.dev-pi-herdr-orchestration-.worktrees-orch10b-remeasure--/`.
4. **Workflow admission (1 sample).** Same wrapper/flags as baseline
   step 3, model corrected to `opencode-go/muse-ember-1.1-free:high` from
   the start (baseline attempt 1 failed without `:high`):
   `PI_CODING_AGENT_DIR=/tmp/orch10-baseline/agent pi -p --provider opencode-go --model muse-ember-1.1-free --tools workflow --extension /root/.pi/agent/npm/node_modules/pi-extensible-workflows/dist/src/index.js --extension /root/.pi/agent/npm/node_modules/@piewf/pi-ext-roles/dist/extension.js '<prompt>'`
   where `<prompt>` instructs exactly one foreground `workflow` call, no
   other tool, script:
   `const value = await agent("Reply with the single word SMOKE. Do not call tools.", { role: "scout", label: "orch10b-smoke", model: "opencode-go/muse-ember-1.1-free:high", tools: ["!*"], skills: ["!*"], extensions: ["!*"], contextFiles: [] }); return value;`
   and asks for `SMOKE_CHILD=<value>` plus `PROBE_RUN_ID=<runId>`.
5. **Node suite (1 sample).** `time npm test` in this worktree.
6. **Rust (1 sample).** `time cargo test --manifest-path rust/orchestrator-core/Cargo.toml --locked`.
7. **Installed overhead (1 sample each).** `du -sh` / `du -sb` and
   `find -type f | wc -l` on
   `/root/.pi/agent/npm/node_modules/pi-herdr-orchestration` and
   `/root/.pi/agent/npm/node_modules/pi-extensible-workflows`; versions
   from each `package.json`.
8. **Context duplication (baseline step 7).** Per-line/per-section
   character counts and assistant `usage` parsed with `python3 json` over
   the trivial, workflow-outer, and workflow-child session jsonl files.
9. **ORCH-04 caps.** `git grep` over
   `skills/pi-herdr-orchestrator/scripts/routing-templates.mjs` (landed by
   PR #316, merge `b2cd711`) and
   `docs/architecture/adr-001-execution-contract.md` section 9.

## Results vs baseline

Delta % = (now / baseline - 1) x 100, on medians unless noted. Verdict is
against the #293 proposed 2x review triggers (proposals, not hard fails,
except test failures).

| # | Metric | Baseline (n) | Now (n) | Delta | #293 trigger | Verdict |
|---|---|---|---|---|---|---|
| 1 | Host | herdr, 7.0.14-30-pve, 16 cores, 38512 MiB | herdr, same kernel, 16 cores, 38512 MiB | RAM/cores identical; swap -23.0%; load higher | same host class | same host class; Pi 1.8.0->1.9.1 and busier load are confounds, stated in Host block |
| 2a | `pi --version` wall (s) | median 0.3439 (n=3: 0.3439, 0.3250, 0.3640) | median 0.3799 (n=5: 0.3137, 0.3319, 0.3799, 0.3841, 0.4317) | +10.47% | > 0.69s (2x) | **no breach** — 55.1% of trigger |
| 2b | `pi --version` child max RSS (KiB) | median 98600 (n=3: 98600, 99000, 98344) | median 97424 (n=5: 97276, 96864, 97424, 98360, 98792) | -1.19% | > 197200 KiB (2x) | **no breach, flat** — 49.4% of trigger |
| 3a | Trivial prompt wall (s, advisory; provider latency included) | median 3.527 (n=2: 3.506, 3.547) | median 3.375 (n=3: 3.770, 3.375, 2.855) | -4.32% | > 7.1s (2x, advisory) | **no breach** — 47.5% of trigger |
| 3b | Trivial stdout | `OK`, `OK` | `OK` x3 | — | — | pass |
| 3c | Trivial effective input tokens (assistant `usage`, input+cacheRead) | 39642 both samples (n=2) | 41381 all samples (n=3: input 41381/cacheRead 0 on sample 1; input 49/cacheRead 41332 on samples 2-3; totalTokens 41395 all) | +4.39% | > 49553 (1.25x) | **no breach** — 83.5% of trigger; accounting split differs (cache), effective total is the comparable figure |
| 4 | Workflow admission wall, successful sample (s) | 6.805 (n=1 success; +1 failed-validation attempt 5.066s) | 11.415 (n=1 success; no failed attempt this run) | +67.74% | > 13.6s (2x); non-completion is a failure regardless | **no breach, but close** — 83.9% of trigger, n=1 both runs, higher load now, Pi version changed; single sample cannot support tightening or relaxing |
| 4b | Workflow outcome | `SMOKE_CHILD=SMOKE`, run `7a950423-5961-4163-aa6e-260b5ea156cb`, state `completed`, result `SMOKE` | `SMOKE_CHILD=SMOKE`, `PROBE_RUN_ID=512d2e54-95c1-4818-995f-8b0ac5968180`, `state.json` state `completed`, `result.json` = `"SMOKE"`, 1 agent, run-internal `durationMs` 2644, child `durationMs` 2115, tokens 891 | — | completed + result match | pass |
| 5a | Node suite wall, `time npm test` real (s) | 9.045 (n=1; user 18.141, sys 17.616; `duration_ms 8721.055`) | 15.838 (n=1; user 27.828, sys 25.200; `duration_ms 15395.601`) | +75.10% (real), +76.53% (duration_ms) | > 18.1s (2x); any failure is a hard fail | **no breach, but close** — 87.5% of trigger; see count row |
| 5b | Node suite result | 451 pass / 0 fail (n=1) | 577 pass / 0 fail (n=1; "executed 577 tests, baseline 577") | count +27.94% (451->577, ORCH-05/09 growth) | any failure = hard fail | **pass** — 0 fail both runs |
| 5c | Node wall per test (real, ms/test) | 20.06 (9.045s/451) | 27.45 (15.838s/577) | +36.87% | none proposed in #293 | derived comparability metric: growth is not explained by added test count alone (+27.9%); residual is consistent with higher host load, new heavier tests (concurrency/failure-injection), or both — n=1 cannot separate them |
| 6a | Rust `cargo test --locked` wall, warm cache (s) | 0.546 (n=1; user 0.711, sys 0.412; compile finished 0.47s) | 0.597 (n=1; user 0.717, sys 0.462; compile finished 0.49s) | +9.34% | warm > 2s; any failure hard fail | **no breach** — 29.9% of trigger |
| 6b | Rust result | 3 passed (lib) + 0 + 0 doc | 3 passed (lib) + 0 + 0 doc | none | any failure = hard fail | pass |
| 7a | Installed `pi-herdr-orchestration` | 1.8M (`du -sb` 1378073 B), 143 files, n=1 | 3.2M (`du -sb` 2761160 B), 191 files, n=1 (version 1.11.1) | bytes +100.36%, files +33.57% | combined only: > 21875912 B or > 1000 files | per-package advisory watch: this package doubled in bytes (growth to 1.11.1, incl. ORCH-05/09); combined row 7c still passes |
| 7b | Installed `pi-extensible-workflows` | 11M (`du -sb` 9560683 B), 438 files, n=1 | 11M (`du -sb` 9560683 B), 438 files, n=1 (version 6.4.0) | 0.00% bytes, 0 files | combined only (above) | **identical** installed footprint |
| 7c | Installed combined | 10937956 B / 581 files | 12321843 B (2761160+9560683) / 629 files (191+438) | bytes +12.65%, files +8.26% | > 21875912 B (2x) or > 1000 files | **no breach** — 56.3% of byte trigger, 62.9% of file trigger |
| 8a | Trivial session jsonl size | 169979 B both (n=2, 6 lines) | 178466, 178467, 178467 B (n=3, 6 lines), median 178467 | +4.99% | median > 339958 B (2x) | **no breach** — 52.5% of trigger |
| 8b | Trivial system-message share | 166184 of 169979 chars = 97.8% | 174746 of 177780 chars = 98.3% (system line identical in all 3) | +0.5 pp | none (tracked via 8a/3c) | no breach; driver unchanged (`skills`) |
| 8c | Workflow outer session jsonl | 33080 B / 17 lines (success) | 32808 B / 17 lines | -0.82% | none proposed | flat |
| 8d | Workflow scout child session jsonl | 7281 B / 10 lines | 5895 B / 10 lines | -19.03% | none proposed | smaller now |

### Context duplication breakdown (step 8 detail)

Trivial session (identical system message in all 3 samples): sections
total 170,061 chars (baseline: 161,587).

| System section | Baseline chars | Now chars | Delta |
|---|---|---|---|
| `skills` | 147940 (91.6%) | 156481 (92.0%) | +5.77% |
| `project_context` | 11174 (6.9%) | 11083 (6.5%) | -0.81% |
| `docs` | 1302 (0.8%) | 1302 (0.8%) | 0 |
| `rules` | 589 (0.4%) | 589 (0.3%) | 0 |
| `tools` | 274 (0.2%) | 274 (0.2%) | 0 |
| `preamble` | 126 (0.1%) | 126 (0.1%) | 0 |
| `model` | absent | 115 (0.1%) | new section under Pi 1.9.1 |
| `cwd` | 182 (0.1%) | 91 (0.1%) | -50.00% (shorter cwd path this run) |

#293 trigger for the `skills` section was > 180,000 chars: now 156,481
(86.9% of trigger), **no breach**.

`toolsAdded` in the trivial sessions: the same 4 built-in tools (`read`,
`bash`, `edit`, `write`) — tool definitions are still not the driver; the
`skills` section is.

Workflow smoke (this run): outer session sections total 17,425 chars
(`project_context` 11083, `addendum` 2506, `tools` 2105, `docs` 1302,
`preamble` 126, `model` 115, `rules` 97, `cwd` 91; **no `skills` section**
under `--tools workflow`), `toolsAdded` = [`workflow`] only; outer usage
turn 1 input 4972, turn 2 input 405 + cacheRead 4852. The scout child
carried a 679-char section total (`preamble` 473 + `model` 115 + `cwd` 91
chars), `toolsAdded` = [`workflow_result`], 696 input tokens — i.e. the
child still avoids both the `skills` section and `project_context`
duplication by construction, as in baseline.

## Per-ORCH-04-template-cap verdicts

Source: `skills/pi-herdr-orchestrator/scripts/routing-templates.mjs`
(ORCH-04 #287, PR #316), consuming ADR-001
(`docs/architecture/adr-001-execution-contract.md` section 9). One line
per cap; "no measurable counterpart" means this performance run took no
measurement that could move the cap.

| Cap (ORCH-04 template) | Value | Verdict | Ground |
|---|---|---|---|
| Nesting depth cap, module-wide (`MAX_DEPTH_CAP`) | 2 | **keep** | No measurable counterpart: this run launched depth-1 only (1 scout child); depth-2 cost was not measured, and no wall/RSS delta justifies a structural depth change. |
| Agent-launch hard ceiling, module-wide (`MAX_AGENT_LAUNCH_BUDGET_HARD`) | 6 | **keep** | No measurable counterpart at scale: the smoke used 1 launch; launch-count caps are structural (ADR-001 invariant 6/7), not wall-derived, and no measured delta argues for raising or lowering the ceiling. |
| Per-template `agentLaunchBudget` (soft/hard) and `expectedAgentLaunches` | soft 1-3, hard 2-5 per template (bug/feature hard 5; research/architecture/security hard 4; docs-fix soft 1/hard 2) | **keep** | Smoke's single launch fits every template's budget arithmetically, but no template chain was executed end-to-end, so no per-template budget can be tightened or relaxed from this data. |
| Per-template `maxDepth` | 1 or 2 by template | **keep** | No measurable counterpart: no depth-2 template (bug/feature/ops) was run; the depth-1 smoke completing in 11.415s says nothing about depth-2 admission cost. |
| Per-template `maxConcurrentAgents` | 1 or 2 by template | **keep** | No measurable counterpart: concurrency was NOT MEASURED (single serial smoke, no concurrent load spawned); a concurrency cap cannot be moved on serial data. |
| Budget dimensions (`tokens`/`costUsd`/`durationMs`/`agentLaunches`, PEW sole authority; mailbox echo advisory) | dimension names fixed by ADR-001, no numeric template values | **keep** | Smoke accounting recorded tokens 891 / durationMs 2644 / agentLaunches 1 with no budget exception, but one sub-budget run cannot calibrate numeric token/cost/duration caps; none exist in the templates to tighten or relax. |

For completeness, the #293 *performance* triggers that are not ORCH-04
template caps: keep all of them unchanged — `pi --version` wall 0.69s
(now 0.3799s), RSS 197200 KiB (now 97424 KiB), trivial prompt 7.1s advisory
(now 3.375s), input tokens 49553 (now 41381), `skills` section 180000
chars (now 156481), session jsonl 339958 B (now 178467 B), workflow
admission 13.6s (now 11.415s, n=1), Node wall 18.1s (now 15.838s), Rust
warm 2s (now 0.597s), installed combined 21875912 B / 1000 files (now
12321843 B / 629 files). Baseline suggested tightening toward 1.5x if
variance were low; it is not low enough to justify that here — workflow
admission is n=1 in both runs and already moved +67.74%, Node wall is n=1
with suite growth, and Pi version + host load changed between runs. The
two near-trigger watch items for the next re-measurement are workflow
admission (83.9% of trigger) and Node wall (87.5% of trigger; +36.87%
per test).

## NOT MEASURED

- **Concurrent-load behavior: NOT MEASURED.** No fleets were spawned (per
  brief). Only bounds recorded: `nproc`=16, 38,512 MiB RAM, standing
  policy cap of 4-6 Pi sessions on a 16 GB host. Host load average
  (~21 at start) is uncontrolled pre-existing load, not a concurrency
  measurement.
- **Cold Rust build: NOT RUN.** Single sample was warm-cache (0.597s,
  compile finished in 0.49s). No `cargo clean` was performed.
- **`pi -p` process RSS: NOT RECORDED.** The trivial/workflow wrappers
  printed wall time and stdout only; no max-RSS exists for the model-call
  processes. Only `pi --version` RSS (row 2b) was measured.
- **Full interactive/TUI startup with the operator package loadout: NOT
  MEASURED.** Step 2 is `pi --version` only (short-circuits before
  session/extension startup, and Pi is now 1.9.1 vs baseline 1.8.0);
  `--version` wall/RSS must not be generalized to a loaded interactive
  session.
- **Token usage from stdout: NOT OBSERVABLE.** Text-mode `pi -p` printed
  only `OK` / the SMOKE lines. Usage figures come from session jsonl
  `usage` fields and run accounting instead.
- **Provider/network latency decomposition: NOT MEASURED.** Trivial and
  workflow walls include provider latency; no per-phase timing was split
  out (run-internal durations are reported in row 4b for context only).
- **Repeated Node/Rust samples: NOT RUN** beyond the single sample each.
  Node n=1 (577/577 pass) and Rust n=1 (3/3) cannot support variance or
  tightening claims.
- **Workflow admission beyond n=1, and depth-2 / concurrent templates:
  NOT MEASURED.** One successful depth-1 admission (11.415s, state
  `completed`); no failed-validation attempt occurred this run (model
  carried `:high` from the start, unlike baseline attempt 1), and no
  `maxDepth: 2` or `maxConcurrentAgents: 2` template was executed.
- **Other platforms (Windows, other distros): NOT RUN.** This
  re-measurement is this one Linux x86_64 host only; no container matrix
  was run.
- **Cold Pi startup / cache effects: NOT MEASURED.** No cache clearing
  was performed; the trivial samples show provider cacheRead on samples
  2-3, which is reported in row 3c rather than normalized away.

## Summary

No #293 2x trigger is breached. Flat or better: RSS (-1.19%), trivial
prompt wall (-4.32%, advisory), workflow session sizes, Rust warm
(+9.34%, small absolute). Growing but inside triggers: `pi --version`
wall (+10.47%), effective input tokens (+4.39%), session jsonl (+4.99%),
`skills` section (+5.77%), workflow admission (+67.74%, n=1, 83.9% of
trigger), Node wall (+75.10% at 87.5% of trigger; +36.87% per test after
count growth 451->577), installed `pi-herdr-orchestration` bytes
(+100.36%, combined still passes; `pi-extensible-workflows` identical).
All ORCH-04 template caps (depth 2, launch ceiling 6, per-template
budgets/concurrency) are **keep** — this run contains no measurement at
depth 2, under concurrency, or at template-chain scale that could move
them. Host is the same machine/kernel/cores/RAM as baseline; Pi
1.8.0->1.9.1, smaller swap, and higher load are the stated confounds.
