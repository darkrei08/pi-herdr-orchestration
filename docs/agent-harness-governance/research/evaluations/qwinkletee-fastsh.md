# EAHG-09 evaluation: `QwinkleTee/fastsh`

| Field | Value |
| --- | --- |
| Candidate identity | `QwinkleTee/fastsh` — https://github.com/QwinkleTee/fastsh `[source]` (`gh repo view`, 2026-12-11T11:15:35Z, exit 0) |
| Package name as published | `fastsh` (Cargo package, `Cargo.toml:2`) `[source]`; no npm package: `npm view fastsh version license repository.url` → exit 1, `npm error code E404` (S13 row 6) `[local-benchmark]` |
| Pinned revision | `768c27c4c48845333852ad8a34e519568f15d468` on default branch `main`, committer date 2026-12-10T22:21:19Z, subject `chore(release): bump version to 1.4.3` `[source]` (`gh api repos/QwinkleTee/fastsh/commits/main`, exit 0; re-verified in a read-only temp clone at `/tmp/fastsh-eval-323`, `git rev-parse HEAD` identical, clone deleted after sampling) |
| Observation window | 2026-12-11T11:15:35Z–11:19Z `[runtime]` |
| Report ticket | #323 "Evaluate fastsh under the EAHG-09 protocol" |
| Prior coverage | none found by `mem_search` ("fastsh QwinkleTee EAHG-09 shell" → no memories) and by the ticket's own filing-time search (`gh issue list --search "fastsh" --state all` returned only #308) `[independent-measurement]` |
| Online tools used | `gh` (all GitHub state, authenticated) — yes; npm registry view-only — yes (one 404, recorded in S13); `exa`, `web_search`, `rich_fetch` — not used, no claim depends on them `[runtime]` |
| Authorizations in force | Install / execute / configure: **no**. Read-only research only (ticket "Allowed scope"); no installs, no activation, no pushes/merges/tags, no issue edits `[doc]` (#323) |
| Path note | This report is written to the path named in the evaluator brief, `docs/agent-harness-governance/research/evaluations/qwinkletee-fastsh.md`. Ticket #323 names a different deliverable path (`.../repositories/qw2791-fastsh.md`); the discrepancy is recorded here and left for the master to reconcile — it does not affect any finding `[doc]` |

Template and benchmark protocol: EAHG-09, sections 2 and 4 (`docs/agent-harness-governance/research/eahg-09-benchmark.md` in the EAHG-09 worktree, read in full for §§2/4). Incumbent inventory: EAHG-05 (`eahg-05-inventory.md` §§1.6, 1.12, 7, 8).

## S1. Purpose

`fastsh` is a standalone Windows 10/11 command runner, web distiller, and MCP server shipped as a single Rust `.exe`: it keeps one long-lived process per agent session so commands run in-process (59 built-ins such as `rg`, `fd`, `awk`, `jq`, `sed`) or via one external process spawner, instead of launching a fresh PowerShell/Git-Bash per tool call `[doc]` (`README.md:3`, `README.md:9-18`, `Cargo.toml:6` at pin `768c27c`). In this ecosystem's terms: it is an alternative shell-execution surface for an agent harness whose stated problem — ~150 ms+ Windows shell spawn per command and 25–60 s orphaned-pipe stalls — is a Windows-host problem, while every incumbent it would sit beside here runs on this Linux host `[source]` (S5).

## S2. Architecture

- Runtime model: single-binary Rust CLI + stdio MCP server. Entry `src/main.rs` (1,985 lines) declares the Clap CLI and the `rmcp` tool router, and serves MCP over stdio (`mcp.serve(rmcp::transport::stdio())`, `src/main.rs:1077`) `[source]`.
- MCP surface: exactly three tools — `run` (`src/main.rs:386-387`), `run_batch` (`src/main.rs:467-468`), `session` (`src/main.rs:533-534`); a unit test pins the set (`src/main.rs:1166`) `[source]`.
- Shell engine: `src/shell/` (`mod.rs`, `exec.rs`, `batch.rs`, `fence.rs`, `preprocess.rs`, `search.rs`, `fs_ops.rs`, `text_ops.rs`) over `deno_task_shell` (`Cargo.toml:15`), with a subset POSIX parser — no `if`/`for`/`while`/`case` loops, shell functions, or PowerShell cmdlets (`src/main.rs:685`) `[source]`.
- External execution: `src/runner_win.rs` spawns via Win32 `CreateProcessW` with `CREATE_SUSPENDED` inside a Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`), closing orphaned child pipes after 150 ms (`src/runner_win.rs:33,40,43,1123,1191`; `SECURITY.md` "Process isolation & cleanup") `[source]`.
- Built-ins and cache: `src/builtins_text.rs`, `src/builtins_code.rs`, `src/digest.rs`, `src/encoding.rs`, plus a 64 MB RAM workspace cache with `ReadDirectoryChangesW` invalidation (`src/workspace_cache.rs`; `AGENTS.md` architecture table) `[source]`.
- Web: `src/web.rs` (fetch/websearch with SSRF guard and provider search) and `src/digest.rs` (structural-map distillation); UI/metrics in `src/ui.rs`/`src/ui.html`/`src/metrics.rs`, binding `127.0.0.1` `[source]`.
- Installer/updater: `src/install.rs` (22-agent MCP/rules/hook installer), `src/update.rs` (explicit, SHA-256-verified self-update from pinned GitHub hosts, `src/update.rs:25,69-70`), `src/agents.rs` (agent registry) `[source]`.
- External services contacted (from source, S8): GitHub release hosts (update only), search providers Brave/Tavily/Exa/Keenable/SearXNG (only when their env keys are set), and whatever URL the agent passes to `fetch` `[source]`.

## S3. Pinned source and commits

- Default-branch HEAD at observation: `768c27c4c48845333852ad8a34e519568f15d468` (2026-12-10T22:21:19Z) `[source]` (header block).
- Latest release: `v1.4.3`, published 2026-12-10T22:29:53Z `[source]` (`gh api .../releases/latest`, exit 0).
- Manifest version: `Cargo.toml:3` = `1.4.3`; release tag `v1.4.3` — **no discrepancy** `[source]`.
- Release cadence (last 5, `gh api .../releases`): `v1.3.0` 2026-12-08T16:30:19Z, `v1.4.0` 2026-12-08T20:39:34Z, `v1.4.1` 2026-12-09T17:09:04Z, `v1.4.2` 2026-12-09T17:38:46Z, `v1.4.3` 2026-12-10T22:29:53Z — five releases in ~54 hours `[source]`.
- Repository created 2026-12-06T10:15:16Z; last push 2026-12-10T22:21:22Z; not archived, not a fork `[source]` (`gh repo view`, exit 0).
- Languages by bytes: Rust 2,887,468; HTML 130,949; PowerShell 23,301 `[source]` (`gh api .../languages`, exit 0).
- Complexity at pin: 28 Rust files including `build.rs`, 78,658 lines counted locally in the temp clone; 22 direct Cargo dependencies (`Cargo.toml` `[dependencies]`); 275 `[[package]]` entries in `Cargo.lock` `[source]`.
- Release assets at `v1.4.3`: `fastsh-windows-x86_64.exe` (16,450,048 bytes), `fastsh-windows-arm64.exe` (14,491,552 bytes), `SHA256SUMS.txt`, `THIRD_PARTY_LICENSES.txt` — **Windows `.exe` assets only, no Linux or macOS asset** `[source]` (`gh api .../releases/latest --jq .assets`, exit 0).

## S4. Integration points

- MCP server registration (stdio): `fastsh install` writes an MCP server entry named `fastsh` for 22 detected agent hosts; for Pi it targets the Pi agent home (`PI_CODING_AGENT_DIR`, else `%USERPROFILE%\.pi\agent`) file `mcp.json`, JSON `mcpServers` shape (`src/agents.rs:676-693`; `src/install.rs:47`) `[source]`. Beside/replacing: this ecosystem's MCP surface is the Pi-native `bash` tool plus `builtin:mcp` servers, inventoried in EAHG-05 §1.5/§1.6 `[independent-measurement]`. Compatibility of upstream's `mcp.json` shape with the installed Pi MCP loader was **not** probed (no install authorized) — `BLOCKED_UNVERIFIED` for the registration path specifically, settle by an authorized `install --dry-run` on a Windows Pi host.
- Pi extension hook (generated): `fastsh install --with-rules` writes a Pi guard extension whose `tool_call` handler blocks the incumbent `bash`/`powershell`/`pwsh` tools whenever `mcp__fastsh__run` is active, unless the command contains an allow-token (`# allow-shell`, `fastsh.exe`, …) or `FASTSH_DISABLE_HOOK` is set (`src/install.rs:769-806`, guard body at `install.rs:794`) `[source]`.
- Rules/config files: usage rules and `PreToolUse` guards for other hosts (Claude Code, Antigravity, ZCode, DSH, Oh-My-Pi, Strata, …) are written into each host's config tree with `.fastsh.bak` backups (`README.md` "Works with 22 AI clients"; `src/install.rs:919-951`) `[doc]`/`[source]`.
- CLI on PATH: `fastsh run|batch|doctor|ui|install|uninstall|update|stats` subcommands (`src/main.rs:43-58` and following) `[source]`. No Pi package surface (`pi.extensions`/`pi.skills`) is declared anywhere in the repo; the only Pi-native artifact is the generated guard extension above `[source]`.

## S5. Same-problem incumbents

Installed shell-interaction surface on this host (EAHG-05 §1.6/§1.12, re-probed this session):

| Incumbent | Version | Load state | Evidence |
| --- | --- | --- | --- |
| Pi `bash` tool → host bash | pi 1.8.0; GNU bash 5.2.37 | LOADED, INVOKED (`bash` ×1490 calls in the EAHG-05 session sample) | `[independent-measurement]` (EAHG-05 §§1.6, 7); `[runtime]` (`bash --version`, this session) |
| `sqz compress` (output compression on the shell path) | 1.9.0 at `/usr/local/bin/sqz` | INSTALLED, doc-level only → INVOKED via documented pipe pattern in this repo's `AGENTS.md` | `[independent-measurement]` (EAHG-05 §1.6, §1.12); `[runtime]` (`sqz --version` → `sqz 1.9.0`, this session) |
| `rg` / `jq` CLIs (search/JSON on the shell path) | ripgrep 14.1.1; jq-1.7 | INSTALLED on PATH | `[runtime]` (`rg --version`, `jq --version`, this session) |
| `gh` (GitHub state) | 2.46.0 | LOADED, INVOKED | `[independent-measurement]` (EAHG-05 §1.12); `[runtime]` (`gh --version`, this session) |

No other shell-execution incumbent exists; the baseline for S13 is this surface, never an empty baseline `[source]` (EAHG-09 §4.3).

## S6. Unique advantage

Smallest falsifiable capability claim, as sourced: on Windows, one already-running `fastsh mcp` process executes `run`/`run_batch` commands in-process (built-ins) or through one Job-Object spawner that closes orphaned child pipes after 150 ms, so a command returns without a fresh shell spawn and without waiting out a 25–60 s pipe stall `[upstream-claim]` (`README.md:9-18`; mechanism confirmed `[source]` at `src/runner_win.rs:1123,1191`). The accompanying speedups (e.g. `echo ok` 0.03 ms vs PowerShell 5.1 106.5 ms, "~3,500×"; 22-check agent runs 1.7–2.9× wall) are `[upstream-claim]` measurements on Windows 11 against PowerShell/Python baselines (`README.md` benchmark tables; `BENCHMARKS.md` §3) — they are not paired against the Linux incumbent in S5 and are not reproduced here (S13). No part of this advantage is available on this host through any supported distribution path (S3/S4: Windows-only assets and CI), so against S5 the verified unique advantage **on this ecosystem today is none** `[source]`.

## S7. Cascade and conflict risks

1. **Blocks the incumbent shell tool.** The generated Pi guard registers a `tool_call` handler that denies `bash`/`powershell`/`pwsh` calls whenever `mcp__fastsh__run` is active (`src/install.rs:794-806`) `[source]`. Collides with: the Pi `bash` tool (1490 invocations in the EAHG-05 sample, §7) and the `tool_call`/`tool_execution_start`/`tool_execution_end` contention surface registered in EAHG-05 §8 (gentle-engram, pi-extensible-workflows, local extensions) `[independent-measurement]`. The guard fails open when fastsh MCP is not detected/active and is bypassed by allow-token substrings in the command text (`src/install.rs:768-775`) `[source]` — routing enforcement, not a security boundary.
2. **Second execution surface beside `bash`.** Three new MCP tools (`run`, `run_batch`, `session`) grant arbitrary command execution plus background-process/REPL management (`session`: start/read/write/kill with `wait_for`/`port:` readiness, `src/main.rs:533-534`) `[source]`, duplicating the incumbent `bash` tool's capability under a separate approval/tool-name surface (`mcp__fastsh__run` etc.).
3. **Config-surface writes.** `install --with-rules` rewrites agent config trees (MCP JSON/TOML/YAML, rules, hooks) for up to 22 hosts with `.fastsh.bak` backups and a Start Menu shortcut (`README.md` install section; `src/install.rs`) `[doc]`/`[source]` — competing writers on the same Pi `mcp.json`/extension paths inventoried in EAHG-05 §8 (shared mutable state) `[independent-measurement]`.
4. **Shared state on disk.** Web cache (`%LOCALAPPDATA%\fastsh\cache\web\`, 1-hour TTL), `metrics.jsonl`, UI profile, and `%TEMP%\fastsh-out-*.txt` spill files persist in plaintext (`SECURITY.md` boundary 3; `src/metrics.rs:631-636`) `[source]` — new mutable paths no incumbent owns.
5. No port conflict: MCP is stdio (`src/main.rs:1077`) and the dashboard binds loopback `127.0.0.1` only `[source]`; no Pi `session_start` handler is registered by the candidate itself (the one `pi.on("tool_call", …)` hit is the generated guard string in `install.rs:794`) `[source]`.

## S8. Security, privacy, and supply-chain

Central surface, by component `[source]` unless noted:

- **Arbitrary command execution is the product.** `run`/`run_batch` execute a subset-POSIX command string in-process or spawn external binaries under the user's Windows token via `CreateProcessW` + Job Object (`src/runner_win.rs:1123-1152`) `[source]`.
- **`--root`/`FASTSH_ROOT` fence is explicitly not a sandbox.** Built-in file reads/writes/unlinks/redirects/globs/`cwd` are fenced inside the root (symlink/junction canonicalization), but "external binaries (`git`, `cargo`, `node`, `python`, `powershell`, etc.) run under your normal Windows user token" — the fence covers built-ins only, so any external fallback leaves the root `[doc]` (`README.md` "Security Boundaries"; `SECURITY.md` boundary 1; `AGENTS.md` invariant 2) `[source]`.
- **Install-time guard hooks** block the incumbent shell tools as detailed in S7; bypass tokens are substrings, and `FASTSH_DISABLE_HOOK=1` disables enforcement `[source]`.
- **Network egress.** `fetch` enforces an SSRF guard (LoopbackOnly direct, Strict on cross-origin redirects/`websearch --fetch`; IMDS/RFC1918/CGNAT/link-local blocked; `FASTSH_SSRF_ALLOW_CIDRS` opt-in; no TCP-level IP pinning after DNS check) (`src/web.rs`; `SECURITY.md` boundary 2) `[source]`. Search providers are contacted only with their keys set — `BRAVE_API_KEY`, `TAVILY_API_KEY`, `EXA_API_KEY`, `SEARXNG_URL`, `KEENABLE_API_KEY` (names only) — endpoints `api.search.brave.com`, `api.tavily.com`, `api.exa.ai`, `api.keenable.ai` (`src/web.rs:3131-3146,3394-3458`) `[source]`.
- **Self-update.** Strictly user-invoked (`fastsh update [--check]`, never automatic), pinned to `api.github.com`/`github.com` hosts, refuses to update without a `SHA256SUMS.txt` entry, verifies SHA-256 via Windows CNG before atomic replace (`src/update.rs:1-7,25,69-70,345-380`) `[source]`. This is a supply-chain strength — and simultaneously a standing code-replacement channel into a shell-execution binary.
- **Binary trust.** Release `.exe` files are compiled on GitHub Actions but **not Authenticode-signed** (SmartScreen prompt; AV heuristics discussed upstream) (`SECURITY.md` "Verifying Releases"; `.github/workflows/release.yml`) `[doc]`/`[source]`. No `preinstall`/`postinstall` scripts exist — there is no npm package at all (S13 row 6) `[local-benchmark]`.
- **Privacy.** Metrics store counts, sanitized leaf names and verbs only (`FASTSH_NO_METRICS=1` disables; `src/metrics.rs`) `[source]`; web cache, metrics file, UI profile and spill files are plaintext on disk (S7.4) `[source]`; dashboard binds `127.0.0.1` with `Host` + `X-Fastsh-Token` CSRF guards (`SECURITY.md`) `[doc]`.
- **Dependencies.** 22 direct crates, 275 lockfile packages, all resolved from crates.io with `Cargo.lock` committed; release builds use `--locked` (`Cargo.toml`; `Cargo.lock`; `.github/workflows/release.yml`) `[source]`. Provenance of individual crates was not audited — `BLOCKED_UNVERIFIED` per-crate, settle by `cargo audit`/`cargo deny` on an authorized host.
- Net assessment for this ecosystem: adopting fastsh would widen the shell-execution surface (batch + background sessions + keyed web search + self-replacing binary) behind a fence that by design does not constrain external processes, plus an installer that actively blocks the incumbent `bash` tool. On the current Linux/Pi surface that is a security-architecture regression even before the platform problem in S3 `[source]`.

## S9. Maturity and license

- License: **MIT**, consistent in all three sources — repository metadata (`licenseInfo.key: "mit"`), `LICENSE` file ("MIT License … Copyright (c) 2026 fastsh contributors"), and `Cargo.toml:5` (`license = "MIT"`) `[source]`. No disagreement to record.
- Age/activity: created 2026-12-06, HEAD `768c27c` 2026-12-10, five releases in ~54 h (S3) `[source]` — actively developed but days old at observation.
- Contributors: 5 accounts listed (`QwinkleTee`, `walsoup`, `qryuu`, `MysteriousmanA`, `chow651`) `[source]` (`gh api .../contributors --jq length`, exit 0).
- Open issues: 15 (`issues.totalCount`) `[source]` (`gh repo view`, exit 0); not archived, not a fork `[source]`.
- Display metadata only (never evidence): stars 1941, forks 120 `[source]` (`gh repo view`, exit 0).

## S10. Install, runtime, and context costs

- Install path (upstream, Windows only): download `fastsh-windows-x86_64.exe` or `-arm64.exe` from GitHub Releases, verify SHA-256, run `.\fastsh-windows-x86_64.exe install --dry-run` then `install --with-rules`; or `cargo build --release --locked` from source `[upstream-claim]` (`README.md` "5-Second Install"; `.github/workflows/release.yml`). No Linux/macOS install path is documented or shipped `[source]` (S3 assets).
- Platform prerequisites: Windows 10/11 x86_64 or ARM64, Rust 1.88+ (`rust-version` in `Cargo.toml:4`; release pins toolchain 1.100.1) `[source]`.
- Disk: repo size 4,189 KB (`diskUsage`) `[source]`; x86_64 release asset 16,450,048 bytes (~15.7 MiB) `[source]`; installed tree size on a Windows host `BLOCKED_UNVERIFIED` (no install authorized).
- Runtime processes: one stdio MCP child per agent session plus optional loopback dashboard; resident memory `BLOCKED_UNVERIFIED` (candidate never executed here).
- Context/token cost: `BLOCKED_UNVERIFIED` — three MCP tool schemas exist (`src/main.rs:386,467,533`) but no schema was loaded into a session this evaluation, so no token-overhead number is claimed `[source]` (existence) / `BLOCKED_UNVERIFIED` (size).

## S11. Workflow stages

Would serve the **implement/verify** stage (the shell-execution step inside agent tool calls) and, via `fetch`/`smart_digest`, part of evidence gathering `[doc]` (`README.md`; `BENCHMARKS.md`). The invoking role would be any Pi role with shell access; on this host that stage is served by the Pi `bash` tool + `sqz`/`rg`/`jq` (S5) on Linux, where fastsh has no supported build `[source]`. A candidate serving no stage on the actual host OS defaults to `REFERENCE_ONLY` or `REJECT` per EAHG-09 §2/S11 unless justified — here the platform fact is disqualifying (S14).

## S12. Candidate owner

`BLOCKED_UNVERIFIED`. No owning repository/sub-owner inside this ecosystem can be named for a Windows-only shell-execution binary on a Linux host; per EAHG-09 §2/S12 this alone blocks `ADOPT` `[source]` (S3/S4 platform evidence). If a future Windows agent fleet were in scope, ownership would have to be settled before any re-evaluation.

## S13. Benchmark method and results

**Candidate runtime: NOT RUN — waived per EAHG-09 §4.5.** Reasons, with evidence: (1) installation/execution not authorized (ticket "Allowed scope"; header block) `[doc]`; (2) the only supported distribution is Windows `.exe` assets (`v1.4.3` asset list, S3) and Windows-only CI/release matrices (`.github/workflows/ci.yml`, `release.yml`: `windows-latest`/`windows-11-arm`, `x86_64-pc-windows-msvc`) `[source]`, while this host is Linux (`uname -a` below) `[runtime]`; (3) no candidate runtime number is fabricated anywhere in this report. Whether the source even compiles/runs on Linux is `BLOCKED_UNVERIFIED` — the crate graph is Windows-shaped (`windows-sys` unconditional in `Cargo.toml:26-37`; `mod runner_win;` unconditional at `src/main.rs:13`; `CreateProcessW` at `src/runner_win.rs:1123`) `[source]`, and a Linux build attempt was not authorized or made.

**Metadata + incumbent-side microbenchmarks (executed, this session).** Method: Python `subprocess` + `time.perf_counter()`, cwd `/tmp`, timeouts 20 s (metadata) / 60 s (local CLI) per §4.4, ≤5 runs per metric. Host: `Linux herdr 7.0.14-30-pve x86_64`; RAM 38,512 MB total / 11,589 MB available at 11:15Z (`free -m`); node v22.23.4, npm 12.2.3, gh 2.46.0, bash 5.2.37, rg 14.1.1, jq-1.7, sqz 1.9.0, python 3.13.5 `[runtime]`. Candidate pinned revision `768c27c…`; incumbent versions per S5. RSS: `ru_maxrss` cumulative-child maximum 88,592 KB — an upper bound only (see EAHG-09 §6 caveat), not per-invocation RSS `[local-benchmark]`.

| # | Exact command | Runs (ms) | Exits | Median (ok) | Category |
| --- | --- | --- | --- | --- | --- |
| 1 | `gh api repos/QwinkleTee/fastsh --jq .full_name` | 784.6, 744.6, 1074.8 | 0,0,0 | 784.6 (n=3) | `[local-benchmark]` — network/metadata path only, **not** candidate runtime |
| 2 | `bash -c "echo ok"` | 9.8, 9.7, 6.3, 6.8, 5.4 | 0×5 | 6.8 (n=5) | `[local-benchmark]` incumbent-side: fresh bash spawn (the exact cost fastsh exists to remove on Windows) |
| 3 | `rg --version` | 24.5, 8.3, 5.1, 8.8, 4.8 | 0×5 | 8.3 (n=5) | `[local-benchmark]` incumbent-side |
| 4 | `jq --version` | 14.4, 3.9, 4.2, 6.6, 10.9 | 0×5 | 6.6 (n=5) | `[local-benchmark]` incumbent-side |
| 5 | `sqz compress` (stdin `hello world\n` ×200) | 1638.8 (cold, first run), 35.8, 27.6, 32.1, 57.8 | 0×5 | 35.8 (n=5) | `[local-benchmark]` incumbent-side; runs 2–5 are warm dedup hits (`§ref:…§`), first-run cold cost kept, not discarded |
| 6 | `npm view fastsh version license repository.url` | 1562.5 (single) | 1 (`E404`) | n/a | `[local-benchmark]` — no npm package named `fastsh` exists; recorded result, not hidden |

Reading: on this Linux host the incumbent fresh-shell spawn that fastsh's Windows value proposition targets costs a median **6.8 ms** (`bash -c "echo ok"`, n=5), versus the upstream PowerShell 5.1 baseline of 106.5 ms in `BENCHMARKS.md` §3 `[upstream-claim]` — different OS, different baseline, not a head-to-head `[local-benchmark]` vs `[upstream-claim]`. No candidate number exists to compare; the deciding comparison is therefore platform + security (S3/S8), not latency.

**Exact UNEXECUTED commands for a future authorized Windows host** (paired against the named incumbent on that host):

```powershell
# candidate (pinned v1.4.3 asset, SHA-256 verified first)
.\fastsh-windows-x86_64.exe doctor
.\fastsh-windows-x86_64.exe run "echo ok"        # x5, fresh process each run
# incumbent on the same host
pwsh -NoProfile -Command "echo ok"               # x5, fresh process each run
cargo test --locked                              # source-level checks, Windows host only
```

## S14. Recommendation

**`REJECT`**

Deciding evidence, by section and tag:

1. **Platform (disqualifying, verified).** S3/S4 `[source]`: the only shipped artifacts are Windows x86_64/ARM64 `.exe` files; CI and release matrices are Windows-only; `windows-sys` and `runner_win` are unconditional. The incumbent surface (S5) runs on Linux, where fastsh has no supported install path. A verified platform disqualifier makes `REJECT` win over `WATCH` (EAHG-09 §3 precedence); the inaccessible runtime numbers (S13 waiver) are not the deciding evidence because no performance result on Windows changes host-OS compatibility here.
2. **Security surface (S8, `[source]`).** The `--root` fence does not constrain external processes; adoption would add batch/background shell execution, keyed web search, a self-replacing unsigned binary, plaintext caches, and an installer whose Pi guard blocks the incumbent `bash` tool (S7.1). That is a wider execution surface than the installed Pi `bash` tool + `sqz` path it would compete with, bought with no measurable benefit on this OS (S13 row 2: incumbent spawn median 6.8 ms `[local-benchmark]`).
3. **No verifiable advantage against the named incumbent (S6/S13).** Every speedup in `README.md`/`BENCHMARKS.md` is `[upstream-claim]` against Windows PowerShell/Python baselines; none is paired against Linux bash + sqz/rg/jq, and none can be reproduced here (S13 waiver with evidence).
4. **Owner unsettled (S12)** `BLOCKED_UNVERIFIED` — corroborating, not deciding.

License is clear (MIT, S9 `[source]`) and the SSRF/update design is thoughtful (S8) — neither rescues a candidate that cannot run on the host or widen its execution surface. Re-evaluation trigger: a supported Linux build (release asset + Linux CI) **and** an authorized head-to-head against S5 incumbents per the S13 commands, plus a named S12 owner. Idea-level residue (batching independent commands in one call, hard output budgets, fast orphan-pipe timeout) may be re-derived natively in the incumbent shell path via a separate ticket; no code is copied by this report, and MIT would permit reuse if ever needed.

Open questions a human must decide:

1. Does any Windows agent fleet exist in scope where this verdict should be revisited? (None is inventoried in EAHG-05.)
2. Reconcile the report-path discrepancy (header block): ticket #323 path vs. this file's brief-specified path.
3. Whether the idea-level residue above merits a separate `PORT_PATTERN` ticket against the incumbent bash/sqz path.

S14 authorizes nothing: no install, execution, or configuration was performed or is proposed for approval here.

## Findings (evidence contract)

| # | Identity | Revision observed | Source path / command | Category | Confidence | Limitations | Timestamp (UTC) | Downstream |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F1 | `QwinkleTee/fastsh` identity + pin | `main` @ `768c27c4c48845333852ad8a34e519568f15d468` | `gh repo view QwinkleTee/fastsh --json …` exit 0; `gh api repos/QwinkleTee/fastsh/commits/main --jq .sha` exit 0; temp-clone `git rev-parse HEAD` identical | `[source]` | high | Clone was shallow sampling only; deleted after | 2026-12-11T11:15Z | Header, S3 |
| F2 | Windows-only distribution | release `v1.4.3` assets; CI/release matrices | `gh api …/releases/latest --jq .assets`; `.github/workflows/ci.yml`, `release.yml` (windows-latest/windows-11-arm only) | `[source]` | high | Linux source-buildability not attempted (not authorized) → separate `BLOCKED_UNVERIFIED` in S13 | 2026-12-11T11:16Z | S3, S4, S13, S14 |
| F3 | License agreement | `768c27c` | `gh repo view` `licenseInfo.key=mit`; `LICENSE` file; `Cargo.toml:5` | `[source]` | high | None | 2026-12-11T11:16Z | S9 |
| F4 | `--root` fence scope | `768c27c` | `SECURITY.md` boundary 1; `README.md` Security Boundaries; `AGENTS.md` invariant 2 | `[doc]`/`[source]` | high | Fence code itself not audited line-by-line | 2026-12-11T11:16Z | S8, S14 |
| F5 | Pi guard blocks incumbent bash | `768c27c` | `src/install.rs:769-806` (`pi.on("tool_call", …)` at `:794`) | `[source]` | high | Guard only generated under `install --with-rules`; runtime behaviour not executed | 2026-12-11T11:18Z | S4, S7, S8 |
| F6 | Upstream performance claims | `README.md`, `BENCHMARKS.md` @ `768c27c` | benchmark tables (PowerShell 5.1 / Python baselines, Windows 11) | `[upstream-claim]` | high (that claims exist) / none (that they transfer to Linux) | Windows-only baselines; not reproduced | 2026-12-11T11:16Z | S6, S13 |
| F7 | Incumbent + metadata timings | host tools per S5; candidate repo metadata | S13 rows 1–6 (python3 subprocess timing, cwd `/tmp`, 20 s/60 s timeouts, ≤5 runs) | `[local-benchmark]` | medium | Network-path row 1 varies by run; RSS is cumulative-max only (88,592 KB ceiling); sqz runs 2–5 are warm dedup hits | 2026-12-11T11:17:44Z–11:17:49Z | S13 |
| F8 | No npm package `fastsh` | registry | `npm view fastsh version license repository.url` → exit 1, `E404` | `[local-benchmark]` | high | Registry name could be registered later by anyone; checked once, 2026-12-11 | 2026-12-11T11:17:49Z | S3, S10 |
| F9 | Complexity counts | `768c27c` | local count in temp clone: 28 `.rs` files / 78,658 lines; `Cargo.lock` 275 packages; 22 direct deps in `Cargo.toml` | `[source]` | high | Counts include tests inside `src/` files | 2026-12-11T11:17Z | S3, S10 |

## Gaps and BLOCKED_UNVERIFIED

| Item | Why | What would settle it |
| --- | --- | --- |
| Candidate runtime latency/RSS/token overhead | Windows-only distribution; install/execute not authorized (S13 waiver) | Authorized Windows host + S13 unexecuted commands, paired vs PowerShell incumbent there |
| Linux source buildability | Build not authorized/attempted; crate graph is Windows-shaped (`[source]` S13) | Vendor-supported Linux build or authorized `cargo build --locked` on Linux |
| Pi `mcp.json` registration compatibility | No install performed; compatibility with installed Pi MCP loader unprobed | Authorized `fastsh install --dry-run` on a Windows Pi host, then inspect written `mcp.json` |
| Per-crate supply-chain audit (275 lockfile packages) | Out of sampling scope | `cargo audit` / `cargo deny` on an authorized host |
| Candidate owner (S12) | No Windows stage/fleet in this ecosystem to own it | Human decision (S14 Q1) + EAHG-13 registry entry |

## Verification of this report

| Check | Command | Exit | Result |
| --- | --- | --- | --- |
| Ticket read | `gh issue view 323 --repo darkrei08/pi-herdr-orchestration --json …` | 0 | OPEN, `wayfinder:research`, acceptance criteria as in S14/header |
| Template + protocol read | `read eahg-09-benchmark.md` (§§2, 4 in full) | 0 | S1–S14 shape and §4.5 waiver rule applied above |
| Incumbent inventory read | `read eahg-05-inventory.md` §§1.6, 1.12, 7, 8 | 0 | S5 baseline and S7 collision surface taken from EAHG-05 |
| Candidate metadata | `gh repo view …`, `gh api …/commits/main`, `…/releases/latest`, `…/releases`, `…/languages`, `…/contributors` | 0 (one `openIssues` field-name error corrected and rerun, exit 0) | F1–F3, S9 |
| Source sampling | read-only temp clone `/tmp/fastsh-eval-323` @ `768c27c`, deleted after sampling | 0 | F2, F4, F5, F9 (file/line refs at pin) |
| Microbenchmarks | S13 rows 1–6 (`python3 /tmp/fastsh-bench-323.py`, raw JSON kept in session evidence; script and output in `/tmp`, removed with the temp clone before commit) | 0 | Medians in S13; candidate runtime waived with evidence, not fabricated |
| Repository lint | `node scripts/lint.mjs` (worktree root) | 0 | `lint: 82 files clean`; this report is one Markdown file, no script/installer/entrypoint touched, so container-test-matrix triggers do not apply |
| GGA pre-commit gate | implicit on `git commit` (no `--no-verify`) | recorded at commit time | commit exists only if the hook admitted it; SHA reported in worker return |

Work-unit record: repository `darkrei08/pi-herdr-orchestration`, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-323`, branch `research/eval-323-fastsh`, base `bd17d61` (`origin/dev` at claim time), one added file (`docs/agent-harness-governance/research/evaluations/qwinkletee-fastsh.md`), commit message `docs(research): evaluate qwinkletee-fastsh under EAHG-09 protocol`. Publication state: local only — no push, merge, tag, release, or issue edit.
