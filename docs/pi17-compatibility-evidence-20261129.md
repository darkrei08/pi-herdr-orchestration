# Pi 1.7.0 compatibility evidence — issue #114 (2026-11-29)

Scope: local, read-only compilation of checks already executed in other work units. This document did not rerun any compatibility check, upgrade the managed runtime, commit, push, publish or perform a GitHub write.

Evidence logs: `/tmp/pi17-compat-checks.log`, `/tmp/pi17-context-window-276k.log`, `/tmp/pi17-list.log`, `/tmp/pi17-loadout-inventory.log`, and the completed read-only runtime probes under `/tmp/pi17-probes/` (`help.log`, `osc7577_session_raw.bin`, `osc7577_session_summary.log`, `codemode_modifier.jsonl`, `roles_scout_17.jsonl`, `roles_scout_version.log`, `role_child_invocation.log`, `codemode_image_arg3.jsonl`).

## Verdict

- **PASS**: isolated Pi 1.7.0 runtime availability, repository compatibility, CLI surface, OSC 7577 resume command preservation, callable codemode bridge, `scout` role selection and the `models.generateImages()` third argument.
- **PARTIAL**: overall compatibility remains partial only because effective compaction enforcement and an explicit MCP builtin callable-tool invocation remain **NOT RUN**. A declared-valid context-window check does not prove a real compaction trigger, and loading `--extension builtin:mcp` does not prove a tool call. This is **not** complete Pi 1.7 certification.

## Status matrix

| Status | Area | Evidence |
| --- | --- | --- |
| PASS | Authoritative release asset and integrity | `pi-linux-x64.tar.gz` from `earendil-works/pi` v1.7.0 downloaded to `/tmp/pi17-runtime`. `/tmp/pi17-runtime/SHA256SUMS` line `42f7ed67e83f727fe51dd2746d50dc45c7d1784159a9518296a282402ac68f4a  pi-linux-x64.tar.gz`; `sha256sum -c SHA256SUMS --ignore-missing` in `/tmp/pi17-runtime` exit 0. |
| PASS | Isolated binary and managed runtime isolation | `/tmp/pi17-runtime/extract/pi/pi --version` => `1.7.0`. Global managed runtime remains `1.6.0` and was not changed. |
| PASS | CLI surface | `pi17 --help` and `pi17 --agent-dir /tmp/pi17-agent-dir --help` exit 0 (`/tmp/pi17-probes/help.log`). Flags include `--resume/-r`, `--session-dir`, `--agent-dir` overriding `PI_CODING_AGENT_DIR`, `--tools`, `--exclude-tools`, `--no-extensions`, `--extension`, `--skill`, `--no-skills`, `--prompt-template`, `--no-prompt-templates`, `--theme`, `--no-themes`, `--no-context-files`, `--approve/--no-approve`, `--models`, `--print`, `--mode`. OSC 7577 token removal from the child environment remains release-note evidence only; the resume command itself is verified in a separate row below. `pi17 --list` is not a valid form (`Error: Unknown option: --list`, exit 1); use `pi17 --agent-dir <dir> list`. |
| PASS | Installed package inventory | `pi17 --agent-dir /root/.pi/agent list` exit 0. Enumerated packages include `pi-extensible-workflows`, `@piewf/pi-ext-roles`, `gentle-pi`, `gentle-engram`, `@sting8k/pi-vcc`, `@piewf/herdr` and `git:github.com/ayghri/i-have-adhd@main`, alongside `chrome-cdp-skill`, `pi-high-availability`, `pi-codex-image`, `pi-vim`, `pi-markdown-preview`, `ponytail`, `pi-omplike-advisor`, `pi-tool-display`, `pi-notify`, `pi-anthropic-auth`, `pi-companion`, `pi-extension-pack`, `pi-cliproxyapi-provider`, `pi-emphasis`, `pi-promptimize`, `pi-btw`, `@narumitw/pi-goal`, `pi-herdsman`, the local orchestration worktree, `pi-atelier` and `pi-model-fit`. |
| PASS | Repository test suite under isolated 1.7 | In `/root/git/personale/pi.dev/pi-herdr-orchestration/.worktrees/telegram-evidence-report` with `PATH` prepended so `pi` resolves to the isolated 1.7 binary: `npm test` 312/312 PASS, exit 0; `npm run lint` exit 0, 81 files clean; `npm run check:strict` exit 0, `INSTALLED     pi (1.7.0)`, Required failures 0; `npm run check:mcp` exit 0 (7 configured, 7 reachable, 2 healthy, 5 unverified, 0 unhealthy); `npm run flow:sources:check` exit 0, 10 sources valid, none stale; `git diff --check` exit 0. |
| PASS | Strict environment checker under isolated 1.7 | `node scripts/check.mjs --strict` with the isolated 1.7 binary on `PATH` reported `INSTALLED     pi (1.7.0)` and Required failures 0, exit 0. |
| PASS | Context-window policy on the fixed branch | On `fix/context-window-276k`: `npm run check:context-window -- --settings /root/.pi/agent/settings.json` exit 0, `"ok": true`, scope `orchestrator` and `child`, `policyCeiling` 300000, `targetTrigger` 276000, `reserveFloor` 16384. Nine exception models have lower triggers because their provider windows are smaller: `cliproxyapi/go/iceman-contributor-free` and `cliproxyapi/iceman-contributor-free` (245760), and `cliproxyapi/gpt-5.6-luna`, `cliproxyapi/gpt-5.6-sol`, `cliproxyapi/gpt-5.6-terra`, `cliproxyapi/gpt-6-astra`, `cliproxyapi/gpt-6-luna`, `cliproxyapi/gpt-6-sol`, `cliproxyapi/gpt-6.2-astra` (255616). Declared-only: no real compaction trigger was executed, so `docs/context-window-policy.md:33` (`Pi 1.7 effective-trigger enforcement is NOT VERIFIED`) remains accurate; effective enforcement is NOT RUN. |
| FAIL | Context-window check on old `main` | The same `npm run check:context-window -- --settings /root/.pi/agent/settings.json` on old `main` failed (exit 1) with 12 `missing contextWindow in policy config` model entries. This is configuration drift already fixed on `fix/context-window-276k`, not a Pi 1.7 regression. |
| PASS | Removed telemetry APIs | Prior source audit of tracked repository code found no `/api/report-install`, `enableInstallTelemetry` or `PI_TELEMETRY` usage. Recorded as PASS from that source audit; not rerun here. |
| PASS | Interactive PTY loadout | PTY launch of the isolated 1.7 binary in the global agent dir rendered `v1.7.0`, the `lead` role and installed extensions. |
| PASS | Print smoke surfaces | The earlier `OSC7577_TOKEN=1` print smoke emitted an OSC 7577 `notify` but no resume command; the dedicated PTY probe below supplies the resume-command evidence. Print JSON smoke exited 0 and produced a model answer, but its tool names were model-reported, not authoritative bridge introspection; the codemode probe below supplies authoritative bridge evidence. |
| BLOCKED | Complete Pi 1.7 certification | A certification claim for issue #114 is blocked only by the two gates marked NOT RUN below: effective compaction enforcement and an explicit MCP builtin callable-tool invocation. The completed PASS probes do not close those gates. |
| PASS | `scout` role selection | A /tmp copy of `@piewf/pi-ext-roles` with peer symlinks was used on isolated 1.7; the system preamble contained `# Scout\n\nRead-only discovery agent...`, `scout --version` => `1.7.0`, and the invocation log records role flags, tool layers and skills/extensions. Logs `/tmp/pi17-probes/roles_scout_17.jsonl`, `roles_scout_version.log`, `role_child_invocation.log`; no global or installed package was modified. |
| PASS | OSC 7577 resume preservation with non-default agent dir | A PTY answered `ESC]7501;?` with `ESC]7501;?1ESC\`. Raw `ESC]7577;...` decoded to `argv=pi --agent-dir /tmp/pi17-probes/agent-dir --session-dir /tmp/pi17-probes/session-dir --session 01a2... --tools read,grep,find,ls --no-extensions`, `cwd=/tmp/pi17-probes/run`. Logs `/tmp/pi17-probes/osc7577_session_raw.bin`, `/tmp/pi17-probes/osc7577_session_summary.log`. |
| PASS | Callable codemode bridge | With `--extension builtin:codemode`, `--extension builtin:tool-search`, `--extension builtin:mcp`, `--no-tools --tools +codemode,+read`, `--print --mode json`, the run produced `tool_execution_end` with `toolName:"codemode"`, nested `read` status ok and `MODIFIER_BRIDGE=PI17_BRIDGE_PROOF_MODIFIER_9912`. Log `/tmp/pi17-probes/codemode_modifier.jsonl`. This proves the codemode bridge, not an MCP builtin tool call. |
| PASS | `models.generateImages()` third argument (API exposed, no image generated) | The third argument validated `{aspectRatio?, size?}`; numeric `aspectRatio` produced `THIRD_ARG_ERROR=models.generateImages() options.aspectRatio must be a non-empty string, got a number. Expected options: { aspectRatio?, size? }`. `AVAILABLE=[]` because no credentialed image model was present, so no generation call was made. Log `/tmp/pi17-probes/codemode_image_arg3.jsonl`. |
| NOT RUN | Effective compaction enforcement | The declared check on `fix/context-window-276k` is PASS (`ok:true`, `issues:[]`, `targetTrigger` 276000, `policyCeiling` 300000), but no real compaction trigger was executed. `docs/context-window-policy.md:33` remains accurate: `Pi 1.7 effective-trigger enforcement is NOT VERIFIED`. |
| NOT RUN | Explicit MCP builtin callable-tool invocation | A tool call through `builtin:mcp` was not demonstrated. `--extension builtin:mcp` was loaded in the codemode probe, but extension loading is not proof of a callable MCP tool. |
| NOT RUN | Live provider-default requests | Live provider-default requests were not exercised in either evidence set; no new probe evidence was supplied. |

## Exact commands

Commands are reproduced from the supplied evidence logs. The isolated-worktree commands were run with `PATH` prepended so `pi` resolves to `/tmp/pi17-runtime/extract/pi/pi`.

```sh
# in /tmp/pi17-runtime (release asset verification)
sha256sum -c SHA256SUMS --ignore-missing
/tmp/pi17-runtime/extract/pi/pi --version

# isolated CLI surface
pi17 --help
pi17 --agent-dir /root/.pi/agent list

# in /root/git/personale/pi.dev/pi-herdr-orchestration/.worktrees/telegram-evidence-report
npm test
npm run lint
npm run check:strict
npm run check:mcp
npm run flow:sources:check
node scripts/check.mjs --strict
git diff --check

# on branch fix/context-window-276k
npm run check:context-window -- --settings /root/.pi/agent/settings.json

# completed runtime probes (isolated 1.7 binary; logs under /tmp/pi17-probes/)
/tmp/pi17-runtime/extract/pi/pi --help
/tmp/pi17-runtime/extract/pi/pi --agent-dir /tmp/pi17-agent-dir --help
OSC7577_TOKEN=1 PROBE_SESSION=01a2000000000000000000000000 PROBE_LOG=/tmp/pi17-probes/osc7577_session_raw.bin python3 /tmp/pi17-probes/osc7577_probe.py
cd /tmp/pi17-probes/run && timeout 240 /tmp/pi17-runtime/extract/pi/pi --model cliproxyapi/beam-free --extension builtin:codemode --extension builtin:tool-search --extension builtin:mcp --no-tools --tools +codemode,+read --print --mode json 'Execute codemode once with raw JS: const r = await tools.read({path:"/tmp/pi17-probes/run/bridge-proof-modifier.txt"}); text("MODIFIER_BRIDGE=" + String(r).trim());'
cd /tmp/pi17-probes/run && PATH=/tmp/pi17-probes/bin:$PATH timeout 240 node /tmp/pi17-probes/roles-pkg/dist/cli.js scout --model cliproxyapi/beam-free --print --mode json 'Reply with exactly ROLE_SCOUT_OK and nothing else.'
# image API third-argument probe: models.generateImages(a[0], {input:[{type:"text",text:"probe"}]}, {aspectRatio:123}); see /tmp/pi17-probes/codemode_image_arg3.jsonl
```

## Scope limits

- The global managed Pi runtime remains `1.6.0`; no local upgrade was applied.
- The completed probes were executed read-only against the isolated 1.7 binary; the repository, GitHub, global Pi and `current-version` were untouched. Global `pi --version` still returns `1.6.0`.
- No compatibility check was rerun to produce this document; all results, including the completed probes, are transcribed from the named logs.
- No commit, push, PR, issue comment, issue closure or publication was performed.
