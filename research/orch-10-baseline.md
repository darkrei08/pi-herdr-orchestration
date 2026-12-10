# ORCH-10 baseline: pre-enforcement performance and budget (#293)

Scope: **BASELINE half only** of ORCH-10. This file records pre-enforcement
measurements on one host so that ORCH-10b (#297, post-change re-measurement)
and the ORCH-04 caps can be judged against numbers, not impressions.
Post-change re-measurement is not done here. No enforcement is implemented
here; every threshold in the last section is labelled a proposal.

Measurement window: 2026-12-10, session timestamps 16:56-16:58 UTC
(host local clock 17:56-17:58). All values below are from this run only.
Nothing was invented; anything not measured is listed under NOT RUN.

## Host block

| Fact | Value |
|---|---|
| Host | `herdr`, Linux 7.0.14-30-pve x86_64 (`uname -a`) |
| CPU cores (`nproc`) | 16 |
| RAM (`free -m` / `/proc/meminfo` MemTotal) | 38,512 MiB total (`MemTotal: 39436288 kB`), 16,256 MiB swap |
| RAM available during smokes | 14,145 MiB before smokes, 14,424 MiB after the trivial smokes, 15,055 MiB after all smokes (`free -m`); used stayed 23.4-24.4 GiB throughout, dominated by other pre-existing sessions |
| Load | busy host: load average about 12 at end of run from other sessions; timings are single-host snapshots under uncontrolled concurrent load |
| Pi version / path | `1.8.0`, `/root/.pi/agent/bin/pi` |
| Model for `pi -p` smokes | `opencode-go/muse-ember-1.1-free` (the current session's `PI_PROVIDER`/`PI_MODEL`), thinking level high (inherited `PI_REASONING_LEVEL=high`; workflow child model given explicitly as `opencode-go/muse-ember-1.1-free:high`) |
| `/usr/bin/time` | **absent** (`ls: cannot access '/usr/bin/time'`) — fallback used, see protocol step 1 |

Note on the brief: the ticket brief says "16 GB Linux". The measured host
reports 38,512 MiB RAM. The measured value is recorded here; the standing
policy cap below is still stated as written for 16 GB hosts.

## Protocol (exact commands)

Isolated smoke profile: `/tmp/orch10-baseline/agent` was created and seeded
with read-only copies of the operator's `auth.json`, `models.json`, and
`models-store.json` (no `settings.json`, no packages). Without the copied
model catalog the isolated dir resolved no `muse-ember` model
(`pi --list-models muse-ember` -> "No models matching"). All smoke session
files were written under that temp dir. One isolation caveat was observed:
the workflow *run state* was not redirected by `PI_CODING_AGENT_DIR` and
landed under
`/root/.pi/workflows/projects/3103dbb66f1e1418-f87f850f8622/sessions/<inner-session-id>/runs/<runId>/`
in the operator tree (recorded here as an observation, not fixed: this
ticket writes only this file).

Model-call budget: at most 4 `pi -p` invocations were allowed; 4 were used
(2 trivial + 2 workflow attempts; the workflow child agent is spawned by
the workflow extension internally and is not a `pi -p` launched from the
shell, but it is reported below). No further `pi -p` calls were made after
the budget was exhausted.

1. **Pi startup (3 samples, no model call).** `/usr/bin/time -v` is absent,
   so the fallback was a fresh `python3` process per sample running
   `pi --version`, reporting `time.perf_counter()` wall time and
   `resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss` (KiB on Linux)
   for that sample's child only. Cross-check (not counted as a sample):
   bash `time pi --version` -> `real 0m0.346s`. Caveat: `--version`
   short-circuits before session/extension startup, so this is the
   binary-startup floor, not interactive startup with the full loadout.
2. **Trivial prompt (2 samples).** Python `perf_counter` wrapper around:
   `PI_CODING_AGENT_DIR=/tmp/orch10-baseline/agent pi -p --provider opencode-go --model muse-ember-1.1-free 'Reply with the single word OK.'`
   The explicit `--provider/--model` flags are required because the isolated
   dir has no `settings.json` default model. Stdout token usage is not
   printed in text mode; usage below is read from the assistant message
   `usage` field in the smoke session jsonl.
3. **Workflow admission (1 required sample, 2 attempts used).** Python
   `perf_counter` wrapper around:
   `PI_CODING_AGENT_DIR=/tmp/orch10-baseline/agent pi -p --provider opencode-go --model muse-ember-1.1-free --tools workflow --extension /root/.pi/agent/npm/node_modules/pi-extensible-workflows/dist/src/index.js --extension /root/.pi/agent/npm/node_modules/@piewf/pi-ext-roles/dist/extension.js '<prompt>'`
   where `<prompt>` instructs exactly one workflow call and no other tool,
   with this script: `const value = await agent("Reply with the single word SMOKE. Do not call tools.", { role: "scout", label: "orch10-smoke", model: "opencode-go/muse-ember-1.1-free:high", tools: ["!*"], skills: ["!*"], extensions: ["!*"], contextFiles: [] }); return value;`
   and asks for `SMOKE_CHILD=<value>` plus `PROBE_RUN_ID=<runId>`.
   Attempt 1 used model `opencode-go/muse-ember-1.1-free` (no `:thinking`
   suffix) and failed validation inside the workflow with
   `ERROR: agent model must be provider/model:thinking.` (run dir created
   but empty; no completed run). Attempt 2 (the remaining budget call)
   added `:high` and succeeded. A symlink
   `/tmp/orch10-baseline/agent/pi-ext-roles -> /root/.pi/agent/pi-ext-roles`
   was placed so role discovery (`agentDir/pi-ext-roles/roles`) resolves the
   `scout` role — read-only discovery, no writes to the operator profile.
4. **Node suite (1 sample).** `time npm test` in this worktree.
5. **Rust (1 sample).** `time cargo test --manifest-path rust/orchestrator-core/Cargo.toml --locked`.
   The build was warm (pre-existing `target/`, compile finished in 0.47s);
   a cold-build number was not taken.
6. **Installed overhead (1 sample each).** `du -sh` / `du -sb` and
   `find -type f | wc -l` on
   `/root/.pi/agent/npm/node_modules/pi-herdr-orchestration` and
   `/root/.pi/agent/npm/node_modules/pi-extensible-workflows`.
7. **Context duplication.** `wc -lc` per session jsonl under
   `/tmp/orch10-baseline/agent/sessions/`, plus per-line/per-section
   character counts and assistant `usage` parsed with `python3 json`.
8. **Idle memory.** Step-1 child max RSS (above) plus `free -m` before the
   smokes, after the trivial smokes, and after all smokes.
9. **Concurrency.** Not spawned (see NOT RUN). Recorded bound only:
   `nproc`, RAM, and the standing policy cap of 4-6 Pi sessions on a 16 GB
   host (operator resource discipline).

## Results

| # | Metric | Samples | Values | Median |
|---|---|---|---|---|
| 1a | `pi --version` wall (s) | 3 | 0.3439, 0.3250, 0.3640 | 0.3439 |
| 1b | `pi --version` child max RSS (KiB) | 3 | 98600, 99000, 98344 | 98600 |
| 2a | Trivial prompt wall (s) | 2 | 3.506, 3.547 | 3.527 |
| 2b | Trivial prompt stdout | 2 | `OK`, `OK` | `OK` |
| 2c | Trivial prompt input tokens (from session jsonl `usage`) | 2 | 39642, 39642 (output 14, totalTokens 39656, both) | 39642 |
| 3a | Workflow admission wall, successful sample (s) | 1 success (+1 failed validation attempt at 5.066s) | 6.805 | 6.805 |
| 3b | Workflow outcome | 1 success | `SMOKE_CHILD=SMOKE`, run `7a950423-5961-4163-aa6e-260b5ea156cb`, run state `completed`, 1 agent, `result.json` = `SMOKE` | — |
| 4a | Node suite wall, `time npm test` real (s) | 1 | 9.045 (user 18.141, sys 17.616) | 9.045 |
| 4b | Node suite result | 1 | 451 pass, 0 fail (`duration_ms 8721.055`, "executed 451 tests, baseline 398") | — |
| 5a | Rust `cargo test --locked` wall, warm cache (s) | 1 | 0.546 (user 0.711, sys 0.412; compile finished in 0.47s) | 0.546 |
| 5b | Rust result | 1 | 3 passed, 0 failed (lib) + 0 (bin) + 0 doc-tests | — |
| 6a | Installed `pi-herdr-orchestration` | 1 | `du -sh` 1.8M (`du -sb` 1378073 B), 143 files | — |
| 6b | Installed `pi-extensible-workflows` | 1 | `du -sh` 11M (`du -sb` 9560683 B), 438 files (170 `dist/**/*.js`) | — |
| 7a | Trivial session jsonl size | 2 | 169979 B / 6 lines, both files | 169979 B |
| 7b | Workflow outer session jsonl size | 1 success | 33080 B / 17 lines (failed attempt: 30821 B / 8 lines) | — |
| 7c | Workflow scout child session jsonl size | 1 | 7281 B / 10 lines | — |
| 7d | Trivial system-message line share of file | 2 | 166184 of 169979 chars (97.8%) | — |
| 8a | Pi process footprint (from 1b) | 3 | median 98600 KiB (96.3 MiB), max 99000 KiB | 98600 KiB |
| 8b | `free -m` used / available before -> after smokes (MiB) | 3 snapshots | 24366/14145 -> 24087/14424 -> 23456/15055 (Mem total 38512 throughout) | — |

### Context duplication breakdown (step 7 detail)

Trivial session (identical in both samples): the system message carries
161,587 chars of prompt sections before the 28-char user prompt is even
added, and bills 39,642 input tokens for the reply `OK`:

| System section | Chars | Share of sections |
|---|---|---|
| `skills` | 147940 | 91.6% |
| `project_context` | 11174 | 6.9% |
| `docs` | 1302 | 0.8% |
| `rules` | 589 | 0.4% |
| `tools` | 274 | 0.2% |
| `cwd` | 182 | 0.1% |
| `preamble` | 126 | 0.1% |

`toolsAdded` in the trivial session: 4 built-in tools (`read`, `bash`,
`edit`, `write`), 3092 JSON chars — tool *definitions* are not the driver;
the discovered `skills` section is. Both trivial sessions repeated this
byte-for-byte (169979 B each).

Workflow smoke (attempt 2): outer session sections total 17,492 chars
(`project_context` 11174, `addendum` 2506, `tools` 2105, `docs` 1302,
`cwd` 182, `preamble` 126, `rules` 97; **no `skills` section** under
`--tools workflow`), `toolsAdded` = [`workflow`] only (1483 JSON chars);
outer model usage 5046 input tokens on turn 1, then 338 input + 4980
cacheRead on turn 2. The scout child (tools/skills/extensions `["!*"]`,
`contextFiles: []`) carried a 657 B system-prompt body
(`preamble` 473 + `cwd` 182 chars), `toolsAdded` = [`workflow_result`]
(354 JSON chars), and 720 input tokens — i.e. the child avoided both the
`skills` section and `project_context` duplication by construction.

## NOT RUN / NOT MEASURED

- **Concurrent-load behavior: NOT MEASURED.** No fleets were spawned (per
  brief). The only bound recorded is the standing policy cap of 4-6 Pi
  sessions on a 16 GB host, plus this host's measured `nproc`=16 and
  38,512 MiB RAM. The host was already busy (load average ~12), but that
  load is uncontrolled and is not a concurrency measurement.
- **Cold Rust build: NOT RUN.** The single Rust sample was warm-cache
  (total wall 0.546s). No `cargo clean` was performed in the worktree.
- **`pi -p` process RSS: NOT RECORDED.** The smoke wrapper printed wall
  time and stdout only, so no max-RSS exists for the model-call processes;
  only the `pi --version` RSS (row 1b/8a) was measured. The model budget
  is exhausted, so this cannot be re-run inside this ticket.
- **Full interactive/TUI startup with the operator package loadout:
  NOT MEASURED.** Step 1 is `pi --version` only, which short-circuits
  before session and extension startup; `_VERSION` RSS/wall must not be
  generalized to a loaded interactive session.
- **Token usage from stdout: NOT OBSERVABLE.** Text-mode `pi -p` printed
  only `OK` / the SMOKE lines. Usage figures above come from the session
  jsonl `usage` fields instead.
- **Provider/network latency decomposition: NOT MEASURED.** Trivial and
  workflow walls include provider latency; no per-phase timing was split
  out.
- **Repeated Node/Rust samples: NOT RUN** beyond the single sample each
  required by the protocol. Node confirms the known ~9s baseline
  (9.045s real, 451/451 pass); it was not re-run 3x.
- **Other platforms (Windows, other distros): NOT RUN.** This baseline is
  this one Linux x86_64 host only; no container matrix was run.
- **Successful workflow admission beyond n=1: NOT MEASURED.** One attempt
  failed validation (`agent model must be provider/model:thinking`,
  5.066s, no completed run); one succeeded (6.805s). The success figure is
  a single sample.

## Proposed regression thresholds for ORCH-04 caps (PROPOSALS)

These are proposals derived from the numbers above, for ORCH-04 to adopt or
reject. Formula used throughout: **review trigger = 2x the measured median**
(same protocol, same host class), because sample counts are small (n=1-3)
and the host carries uncontrolled load; ORCH-10b re-measurement should
tighten toward 1.5x if variance across its samples is low. A slower/fatter
result past a trigger means "investigate and explain", not automatic
failure — except test failures, which are hard failures at any size.

| Cap (PROPOSAL) | Baseline (this file) | Proposed trigger |
|---|---|---|
| `pi --version` wall | median 0.3439s (n=3) | median > 0.69s (2x) |
| `pi --version` child max RSS | median 98600 KiB (n=3) | median > 197200 KiB (~193 MiB, 2x); absolute review line 200 MiB |
| Trivial prompt wall (advisory only — includes provider latency) | median 3.527s (n=2) | median > 7.1s (2x) triggers review, never a hard fail on its own |
| Trivial default-tools input tokens (context-duplication cap) | 39642 tokens, both samples identical | > 49553 tokens (1.25x) on the same trivial prompt triggers review of prompt/skill/context growth |
| Trivial system `skills` section size | 147940 chars (91.6% of 161587 section chars) | > 180000 chars triggers review before it can dominate further |
| Trivial session jsonl size | 169979 B (both samples) | median > 339958 B (2x) |
| Workflow admission wall (successful runs only; state must be `completed` and result must match) | 6.805s (n=1 success) | > 13.6s (2x) triggers review; a run that does not complete is a failure regardless of wall |
| Node suite | 9.045s real, 451 pass / 0 fail | wall > 18.1s (2x) triggers review; **any test failure is a hard fail** |
| Rust warm-cache `cargo test --locked` | 0.546s, 3 passed | warm wall > 2s triggers review; any test failure is a hard fail. **No cold-build threshold is proposed** — there is no cold baseline yet |
| Installed overhead (advisory) | herdr 1378073 B/143 files + workflows 9560683 B/438 files = 10937956 B/581 files | combined > 21875912 B (2x) or > 1000 files triggers review |
| Concurrent Pi sessions | policy bound only (4-6 on 16 GB); this host measures 38512 MiB / 16 cores | cap stays at the standing policy maximum of 6 sessions until ORCH-10b runs a controlled concurrent-load measurement; no numeric concurrency threshold is proposed from this baseline |

Explicitly not proposed: any threshold on provider latency, cold Rust
build time, interactive-startup RSS, or concurrent-load behavior — this
baseline contains no measurement for them (see NOT RUN), and inventing a
number for them would be exactly the unproven claim this file exists to
avoid.
