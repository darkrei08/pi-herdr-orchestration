# Pi compatibility audit for issue #338 (host 1.8.0 vs latest 1.9.1)

Date: 2026-12-11
Scope: read-only investigation. No Pi upgrade or install on this host, no code
changes. The 1.9.1 tarball was inspected read-only in `/tmp`
(`npm pack @earendil-works/pi-coding-agent@1.9.1`,
sha512-IAzHs+gTRro5W[...]qmk5DpQHZkmLw==, 8.1 MB, 1355 files) and compared
file-by-file with the installed 1.8.0 tree at
`/root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/`.
`@earendil-works/pi-tui@1.9.1` was packed the same way for export checks.

Host facts verified at audit time:

```text
$ cat /root/.pi/agent/install/current-version
1.8.0
$ ls -1 /root/.pi/agent/install/releases/
1.7.0
1.8.0
$ pi --version
1.8.0
$ herdr --version
herdr 0.9.5
```

## Part A - where an absolute `releases/<version>` path can be captured

Dispositions: REAL = can pin a stale release for execution; HISTORICAL =
text/content only, never executed; NONE = searched, no hit.

| # | Location | Evidence | Disposition |
|---|----------|----------|-------------|
| A1 | Managed launcher `/root/.pi/agent/bin/pi` (reached via `/root/.local/bin/pi -> ../../.pi/agent/bin/pi`) | Reads `install/current-version` dynamically, validates it, execs `releases/$version/node_modules/.bin/pi` with `PI_MANAGED_INSTALL_ROOT` exported. No version string in the script. | NONE. Dynamic by construction. |
| A2 | Herdr saved state: `~/.config/herdr/session.json`, `session-snapshots/*.json`, `sessions/*/session.json` | Pane records hold only `cwd` and `agent_session {source:"herdr:pi", agent:"pi", kind:"path", value:"/root/.pi/agent/sessions/...jsonl"}` (parsed `session.json` workspaces[0].tabs[0].panes). No executable, argv, or command field exists in the schema. `grep -rhoE 'releases/[0-9.]+'` over session.json + snapshots + sessions: zero hits. | NONE. A restored pane respawns a shell in `cwd`; it does not replay a Pi binary path. |
| A3 | Herdr pane creation command (transient) | PEW herdr transport builds the pane command as a shell string: `@piewf/herdr` `dist/index.js:291` `sessionCommand()` returns `` `${environment} ${quote(runtime.executable)} ${quote(entrypoint)} --session ...` ``, sent with `herdr pane run` (PEW `src/herdr.ts:67,98`, `commandFor()` at `:51-56`). `entrypoint` is an absolute path such as `/root/.pi/agent/install/releases/1.6.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js`. The command text lives in the pane scrollback/shell only: `grep -c 'releases/1.6.0' ~/.config/herdr/herdr-server.log` = 0, Herdr does not persist it. | REAL at spawn (the child process module root is pinned for its whole life), not persisted on disk by Herdr. |
| A4 | PEW parent-process runtime resolution (frozen) | `pi-extensible-workflows` `src/agent-execution.ts:891-917` (`dist/src/index.js:6139-6167`): `piRuntimeResolution` is computed once at module load. `loadPiPackageDirectory()` calls the parent process's `getPackageDir()`, reads that package's `bin.pi`, resolves an absolute entrypoint, and only `existsSync`-checks it at that moment. Fallback: `import.meta.resolve("@earendil-works/pi-coding-agent")` + package-root walk. The frozen result is stamped into every `PreparedAgentSession.piRuntime` (`src/types.ts:312-330`) and consumed unchanged by A3. No re-resolution or re-check at spawn. | REAL. This is the capture point: a parent started under 1.6.0 hands every later child the 1.6.0 entrypoint, even after `current-version` moved and 1.6.0 was pruned. If pruned before resolution it fails at parent load; if pruned after, children spawn into a deleted tree and lazy chunk imports fail raw (the #338 symptom). |
| A5 | Live Pi processes | `ps aux \| grep '[r]eleases/1.6.0'` = empty. 18-21 `pi` processes exist; `/proc/<pid>/cmdline` is just `pi`, no `releases/<version>` in maps or fds, so the release each PID runs is not recoverable from OS state. PIDs 10793, 10935, 11030 started `Wed Nov 25 16:44` (pre-1.7.0), PID 879647 Dec 5, the rest Dec 10-11. | REAL risk class, unproven per PID. Any pre-prune process (provably the Nov 25 ones cannot be 1.8.0) still resolves lazy imports (e.g. the `openai-responses` chunk) relative to its deleted release root. This is the only remaining on-host exposure; restart of those panes is an operator action, not a code fix. |
| A6 | Pi session resume files `~/.pi/agent/sessions/**/*.jsonl` (3.7 GB) | `rg -l 'releases/1\.6\.0'` = 550 files. Sampled hit (2026-11-24 session, line 4) is tool-description text naming `.../releases/1.6.0/.../docs/codemode.md`. Line 0 header holds only `id`, `timestamp`, `cwd`. Resume argv is built by `getResumeArgs()` (`dist/modes/interactive/interactive-mode.js:185-203`, identical in 1.8.0 and 1.9.1): `[APP_NAME, "--session", <id-or-path>]`, i.e. bare `pi`, never a release path. | HISTORICAL. Transcript content only; resume re-executes whatever `pi` resolves to at restart time. |
| A7 | Terminal program-resume (OSC 7577) and exit resume hint | `program-resume-reporter.js` + `getProgramResumeCommand()` (1.9.1 `interactive-mode.js:216-225`) carry argv whose [0] is `APP_NAME` = `pi` (bare), plus the flags as typed. | NONE, provided `pi` on the terminal PATH is the managed launcher. The captured flags could contain an absolute release path only if the operator originally typed one; no evidence of that on this host. |
| A8 | PEW workflow journals `~/.pi/workflows/projects/*/sessions/*/runs/*/state.json` | 2251 files scanned; 68 contain `releases/1.6.0`, exclusively under `$.agents[N].systemPrompt` (and 5 `$.agents[N].prompt`) - the harness docs path line injected into prompts. No `entrypoint`/`piRuntime` field is persisted in `state.json` agents; a resumed run re-derives runtime from its (new) parent via A4. | HISTORICAL. Stale doc-path text inside old prompts only. |
| A9 | Shell history `~/.bash_history` (no zsh history on host) | `grep -E 'releases/[0-9]' ~/.bash_history` = no hits. | NONE. |
| A10 | This repo's own launch paths (`skills/pi-herdr-orchestrator/scripts/`, `scripts/`, `extensions/`, `workflows/`, `package.json`) | `grep -rn 'releases/'` over code dirs = ZERO hits. Launch uses bare `pi`: `commandVersion("pi")` (check-environment.mjs:308), `commandAvailable("pi")` + `pi install npm:...` (bootstrap-dependencies.mjs:154,284,313), `herdr agent start --kind pi --pane` (scripts/first-session-bootstrap.mjs:236,477 - Herdr-side kind, no binary path), documented `pi --session/--continue/--resume` (references/supervision.md:172-174). No repo `bin/` directory exists. Test files: no `chunk-`/`1.6.0`/`1.8.0`/`releases/` pins. Historical doc citations only (see B7/B8/B9). | NONE in code. |
| A11 | Managed-installer prune (upstream Pi) - root cause owner | `pruneManagedReleases()` in `dist/package-manager-cli.js:121-139`, BYTE-IDENTICAL in 1.7.0, 1.8.0 and 1.9.1: after `activateManagedRelease()` flips `current-version`, it `rmSync(..., {recursive:true})`s every `releases/<entry>` except `activeVersion` and the updater process's own `VERSION`. No live-process check, no saved-pane check. Comment at :119-120: "Keep the active release and the one running this update, which other open sessions likely still use" - the intent is acknowledged, the protection window is one update. Sequence on this host: 1.6->1.7 kept 1.6.0 (updater VERSION), 1.7->1.8 pruned 1.6.0 while 1.6-era panes (A5) were still alive. | REAL, upstream. The guard belongs here (see fix list item 3). |
| A12 | Existing upstream mitigation (interactive only, post-error) | `detectInstallChange()` (`dist/config.js:460-474`, same in 1.8.0/1.9.1) re-reads the startup package.json on error: ENOENT => `removed`, version mismatch => `updated`. `maybeShowInstallChangeWarning()` (`interactive-mode.js:1843-1865`) then warns "was updated to X while this session was running... Restart with `pi --session ...`" (#10439). It fires only after a failed turn in interactive mode, and the raw `Cannot find module .../releases/1.6.0/...chunk...` error still surfaces first (exactly the #338 symptom, where the high-availability extension reports it as a non-HA turn error). | Partial mitigation exists upstream; acceptance 2's "fail with an actionable message instead of a raw stack" is not met for the failing turn itself. |

Acceptance-1 conclusion: the only persistent captures of an absolute
`releases/<version>` path are (a) the PEW parent's frozen `piRuntime.entrypoint`
(A4, in-memory for the parent's lifetime, re-emitted into every pane command
A3) and (b) the module graph root of every already-running Pi process (A5).
Herdr saved layouts, session files, journals, shell history, and this repo's
code capture none. `grep -r "releases/1.6.0"` is empty in every audited
location except transcript/journal content (A6/A8, dispositioned HISTORICAL).

## Part B - compatibility vs Pi 1.9.1

Upstream 1.9.0 (2026-12-09) + 1.9.1 (2026-12-10) changelog: **no Breaking
Changes section in either release**. `dist/index.d.ts` diff 1.8.0->1.9.1 is 4
lines (adds `SystemPromptModel` type export). `docs/extensions.md` diff is 14
lines, documentation-only (codemode `api()` wording, `getAllTools()` field
list). `dist/core/skills.js` diff is 0 lines. Package `bin` unchanged
(`dist/bundle/cli.js`), `engines.node >=22.19.0` unchanged, all six
`@earendil-works/*` family deps bumped in lockstep 1.8.0->1.9.1.

Inventoried repo assumptions, verdict per assumption:

| # | Assumption (exact location) | 1.9.1 evidence | Verdict |
|---|------------------------------|----------------|---------|
| B1 | `pi.registerTool({name,label,description,parameters:plainJSON,execute})` - extensions/index.mjs:102-575 (9 tools); `pi.registerCommand` guarded at :549; `ctx.ui.notify()` at :559-570 | `types.d.ts` diff touches none of these signatures; `ToolDefinition.outputSchema` is optional (:502) and only ADDED to the `ToolInfo` Pick (:1590) - repo tools declare no outputSchema and keep working. `registerTool` (:1280), `registerCommand` (:1282), `notify(message,type)` (:97) unchanged. | FINE |
| B2 | `pi.on("before_agent_start")` reading `event.messageType`/`event.systemPrompt`, returning `{systemPrompt}` - extensions/workflow-autostart.mjs:26 | `BeforeAgentStartEvent` base/user/custom + `BeforeAgentStartEventResult.systemPrompt` byte-identical 1.8.0->1.9.1 (`types.d.ts:749-771,1154`). The 1.9.1 change "system prompt now names the model in a `model` section" is preserved because the handler echoes the current `event.systemPrompt` and appends the directive. | FINE |
| B3 | Capability preflight + role stamp ride PEW's registry (`registerWorkflowExtension`, `loadingRegistry().agentPreparationHooks()`, `.frozen`) - extensions/capability-preflight.mjs, role-stamp.mjs, workflow-autostart.mjs:17-45, workflows/pr-follow.mjs:438-460 | This is a PEW 6.4.0 API, not a Pi API; Pi 1.9.1 does not change PEW's registry surface. BUT `AgentPreparationContext` (PEW `src/types.ts:357-371`) exposes no `piRuntime`, and hooks run at `prepare()` (agent-execution.ts:1089) before per-attempt `piRuntime` is attached (:923) - so the preflight hook cannot see the frozen entrypoint (A4) through its context. A local stale-runtime guard must resolve it independently (fix list item 1). | FINE wrt Pi 1.9.1; BRITTLE as a guard seam today (blind to the A4 capture). |
| B4 | PEW + @piewf/herdr consume Pi SDK exports (`createAgentSession`, `createCodemodeExtension`, `createMcpExtension`, `createToolSearchExtension`, `DefaultPackageManager`, `DefaultResourceLoader`, `defineTool`, `getAgentDir`, `getPackageDir`, `ModelRuntime`, `SessionManager`, `SettingsManager`, `loadSkills`, `copyToClipboard`, `DEFAULT_MAX_BYTES`, `ModelSelectorComponent`, `getSelectListTheme`, `initTheme`, `AgentSession`, type-only `ExtensionAPI/ExtensionContext/ToolDefinition/Theme`, ...) | All 43 imported names (PEW dist + @piewf/herdr dist, mechanically extracted) are present in 1.9.1 `dist/index.d.ts`; missing list = []. `getPackageDir` still exported (`dist/index.js:4` re-export from `config.js`). PEW peer `>=0.99.0` satisfied. The only type move, `ProviderModelConfig` -> re-export from `../provider-composer.ts` (`types.d.ts:1526`), preserves the exported names. | FINE |
| B5 | PEW host-view/TUI surfaces (`getKeybindings`, `TuiAltScreen`, `truncateToWidth`, `visibleWidth`, `wrapTextWithAnsi` from pi-tui; `keyHint`/`rawKeyHint` from pi-coding-agent) | All present in `@earendil-works/pi-tui@1.9.1` `dist/index.d.ts` (mechanical count >=1 each) and in pi-coding-agent 1.9.1 index exports. | FINE |
| B6 | Repo peerDependencies `"*"` for all four `@earendil-works/pi-*` + typebox (package.json:81-85) | Works on 1.9.1 (B1/B4). But `"*"` means a future breaking Pi release installs without any signal; the 1.8.0 audit (docs/compatibility/pi-1.8.0-compatibility.md) already relied on manual matrix checks. | BRITTLE (policy, not a 1.9.1 break). Optional floor after the operator's own 1.9.1 verification (fix list item 6). |
| B7 | Doc citations of bundle chunk files: `references/live-visibility.md:7,51,66` cite `dist/bundle/chunks/chunk-F5RK6SS3.js` (`OutputAccumulator`, `BASH_UPDATE_THROTTLE_MS=100`) and `chunk-WWC2H74G.js` (`createOutputFileStream/Path`, `OUTPUT_FILE_MODE=384`), labeled Pi 1.8.0 | On 1.9.1 both files are ABSENT - every bundle chunk hash was reshuffled in the rebuild (file-list diff: ~all `chunk-*`/`cli-*`/provider chunks renamed). The cited symbols/constants still exist with identical values, now in `chunk-6RC3ZVZ7.js` (`OutputAccumulator`, `BASH_UPDATE_THROTTLE_MS=100`) and `chunk-Y4XVD64J.js` (`OUTPUT_FILE_MODE=384`, `createOutputFilePath/Stream` with `mode:384, flags:"wx"`). Behavioral claims in the doc remain true; the pointers are dead. This is also the same class as #338: chunk names are build artifacts, never stable identifiers. | BROKEN as citations on 1.9.1 (behavior FINE). Doc-only fix. |
| B8 | `SKILL.md:72` + `references/routing.md:40`: Pi 1.6.0 `dist/core/skills.js` `formatSkillsForPrompt` filters `disableModelInvocation` skills | Behavior identical on 1.9.1: `dist/core/skills.js:262` parses the flag, `:283-284` `skills.filter((s) => !s.disableModelInvocation)`; whole-file diff 1.8.0->1.9.1 = 0 lines. But the cited 1.6.0 tree no longer exists on this host (pruned), so the citation is unverifiable locally. | BRITTLE doc citation; behavior FINE. Re-cite 1.9.1 lines after upgrade. |
| B9 | `references/dependencies.md:13` install hint `npm install --global @mariozechner/pi-coding-agent` | Pre-rename scope; current package is `@earendil-works/pi-coding-agent` and this host installs via the managed launcher. Pre-existing staleness, not a 1.9 regression (the same line hedges with "or the package manager documented by the installed Pi release"). | BRITTLE doc. |
| B10 | Codemode surface: repo dispatches children with PEW selectors `builtin:codemode`, `builtin:tool-search`, `builtin:mcp` (SKILL.md, references/execution.md, extensions/workflow-autostart.mjs:10) | 1.9.0 changed codemode prompt composition (new `codemode` system-prompt section, `api()` lookup, `codemode.inlineBudget` default 3000->0) and 1.9.1 renamed nothing in the extension API; PEW creates the codemode extension via `createCodemodeExtension` (still exported, B4). Effect is cosmetic prompt-content change in children, not a break. Not exercised by this audit (no 1.9.1 runtime on host). | FINE (expected); verify in the post-upgrade child smoke (fix list item 6). |
| B11 | Repo code imports of Pi internals (`dist/core/*`, `dist/bundle/*`, chunk names, `SessionManager.open`, `getShellConfig`, removed settings) | Grep over skills/scripts/extensions/workflows/config: ZERO code imports from `@earendil-works/pi-coding-agent` at all (extensions receive `pi` as a parameter; tools use plain-JSON schemas). No token of the 1.8.0 breaking set (`getShellConfig`, `SHELL_COMMAND_ENV_VAR`, `openrouter-images`, `showCacheMissNotices`, `enableInstallTelemetry`, `@mariozechner/*` in code) - the only hits are doc lines B7-B9. | FINE |
| B12 | Environment checks use bare commands + package paths under `.pi/agent/{packages,npm,node_modules}` (check-environment.mjs:47-53,308; compaction-owner.mjs reads no `notices.*` settings) | None of these paths or settings changed in 1.9.0/1.9.1 (changelog: no settings removals; the `notices.*` split was 1.6.1, already absorbed). | FINE |

Part B verdict summary: BROKEN on 1.9.1 = B7 documentation pointers only.
BRITTLE = B3 (guard seam blind to piRuntime), B6 (peer `"*"`), B8/B9 (stale doc
citations). Everything executable is FINE on 1.9.1 by direct diff of
`types.d.ts`, `index.d.ts`, `docs/extensions.md`, `dist/core/skills.js`,
package.json `bin`/`engines`, and the 43-name PEW/herdr SDK import set. No
repo code change is required for Pi 1.9.1 compatibility; the required changes
are the #338 stale-runtime guard (Part A) and doc pointer hygiene.

## Part C - host smoke on 1.8.0 (current host, unchanged)

Launcher resolution:

```text
$ ls -l /root/.local/bin/pi /root/.pi/agent/bin/pi
lrwxrwxrwx 1 root root   22 Sep 21 13:17 /root/.local/bin/pi -> ../../.pi/agent/bin/pi
-rwxr-xr-x 1 root root 1125 Sep 21 13:17 /root/.pi/agent/bin/pi
$ cat /root/.pi/agent/install/current-version
1.8.0
$ pi --version
1.8.0
(exit 0)
$ herdr pane process-info --current        (pane w1BE:p2, this investigator session)
{"id":"cli:pane:process-info","result":{"process_info":{...,"foreground_processes":[
 {"argv":["sh","/root/.cache/pi-tmp/gp8zOQuX/pi-herdr-command-2427849-074245c73413.txt"],...,"name":"sh","pid":1610327},
 {"argv":["pi"],"cmdline":"pi",...,"name":"pi","pid":1610328}],"pane_id":"w1BE:p2",...}}}
```

Bounded headless turn (verbatim, escape sequences from the notify integration
stripped by the terminal display only):

```text
$ timeout 90 pi --print --no-session 'Reply with exactly: ok'
]777;notify;Pi;worktree-dev — ready for input]777;notify;Pi;worktree-dev — ready for input]777;notify;Pi;worktree-dev — ready for inputok
EXIT=0
```

Result: PASS. Fresh `pi` resolves through the managed launcher to 1.8.0 and a
print-mode turn completes. This investigator session itself is a live Herdr
pane Pi turn on this host producing this audit. NOT RUN: creation of a new
Herdr pane by the investigator, any 1.9.1 runtime execution (tarball
inspection only, per instructions), PEW child dispatch.

## Recommended fix list for the developer (ranked)

Exact files, exact seams. Items 1-2 close #338 acceptance 2/3 locally;
item 3 is the upstream-owned root cause; items 4-6 are hygiene/verification.

1. **Local stale-runtime guard in the capability preflight (the repo's real
   pane-launch seam).** PEW spawns Herdr children from the frozen
   `piRuntime.entrypoint` (A4) and the repo cannot change PEW from here, but
   every PEW dispatch already passes through this repo's preparation hook
   FIRST: `extensions/capability-preflight.mjs` registers
   `capabilityPreflight` at `priority: Number.MAX_SAFE_INTEGER` (runs last)
   and its `prepare(configuration, context)` already throws before launch via
   `assertWorktreeOption` / `assertLiveAgentCapabilities`. Add there, backed by
   a pure function in `skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs`
   next to `inspectWorktreeOption`/`inspectLiveAgentCapabilities`:
   `inspectManagedPiRuntime({ currentVersion, entrypoint, exists })` +
   `assertManagedPiRuntime(...)`. The extension resolves inputs independently
   (the PEW context exposes no piRuntime, B3): current version from
   `PI_MANAGED_INSTALL_ROOT/current-version` (set by the launcher) falling
   back to `~/.pi/agent/install/current-version`; parent entrypoint via
   `import.meta.resolve("@earendil-works/pi-coding-agent")` -> package root ->
   `bin.pi` (mirroring PEW `agent-execution.ts:891-893`), or `getPackageDir()`
   when importable. Fail BEFORE launch only when the captured release
   directory/entrypoint is missing (pruned), with an actionable message naming
   the missing release, `current-version`, and the remedy (restart the parent
   pane so it relaunches via bare `pi`). A retained previous release
   (rollback window, A11) must PASS - missing, not merely old, is the failure.
   This prevents NEW spawns from a stale parent; it cannot retro-fix the
   parent's own lazy-import failure (A12 covers that at turn end upstream).
   Add the same check as a reporting record in
   `skills/pi-herdr-orchestrator/scripts/check-environment.mjs` (next to the
   bare-`pi` version check at :308) so `node scripts/check.mjs` surfaces a
   stale/pruned parent release manually. Tests in
   `extensions/capability-preflight.test.mjs` +
   `skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs` using
   the existing dependency-injection pattern (missing entrypoint throws with
   version names; retained old release passes; current passes).
2. **Immediate unblock (acceptance 3), operator action recorded on the
   ticket:** restart the pre-1.8.0 panes (at minimum the Nov 25 PIDs in A5)
   so no session continues on a pruned release tree; evidence for closure is
   the Part A grep table above (empty in all executable locations; 550 session
   files + 68 journal files dispositioned HISTORICAL) plus the Part C smoke.
   No reinstall of 1.6.0 (out of scope per ticket).
3. **Upstream prune guard - belongs to the managed installer
   (`earendil-works/pi`), with a PEW-side spawn recheck as a second upstream
   item.** `pruneManagedReleases()` (`dist/package-manager-cli.js:121-139`)
   must not delete a release directory still referenced by a live Pi process:
   scan process entrypoints/module paths (`/proc/*/cmdline` + `maps` on Linux,
   equivalent process-module enumeration on Windows/macOS) and skip (defer to
   the next update) any referenced release, or rename it aside instead of
   `rmSync`. Draft upstream issue text:

   > Title: Managed self-update prunes release directories still in use by running sessions, breaking their lazy module loads
   >
   > `pruneManagedReleases()` in `dist/package-manager-cli.js` deletes every
   > `install/releases/<version>` except the newly activated one and the
   > updater's own `VERSION`, without checking whether other running Pi
   > processes still execute from those trees. A long-lived Pi session started
   > under the previous release then fails mid-turn with a raw module error,
   > e.g. `Cannot find module
   > '.../install/releases/1.6.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/chunks/openai-responses-<hash>.js'`,
   > because provider chunks load lazily by absolute path relative to the
   > session's entrypoint. The post-error restart hint from
   > `detectInstallChange()` (#10439) helps after the failed turn but does not
   > prevent it. Please make pruning skip (and retry on the next update) any
   > release directory referenced by a live Pi process - detectable via
   > process argv/module paths under `install/releases/<version>` - or defer
   > deletion by renaming to a `.prune-pending` sibling. Repro: start Pi on
   > release N, run `pi update --self` twice (N -> N+1 -> N+2 prunes N while
   > the first session is alive), exercise a lazily loaded provider in the old
   > session.

   Companion PEW/@piewf/herdr item (vekexasia/pi-extensible-workflows):
   re-resolve or at least re-`existsSync` the frozen `piRuntime.entrypoint`
   at spawn time in `sessionCommand()` (`@piewf/herdr` `dist/index.js:291`)
   and on failure fall back to the managed launcher (`pi`) or throw an error
   naming the missing release and `current-version`, instead of emitting a
   pane command that dies inside the pane shell. Locally, item 1 covers this
   repo's dispatches in the meantime.
4. **Doc pointer hygiene (B7/B8/B9), no behavior change:**
   `skills/pi-herdr-orchestrator/references/live-visibility.md:7,51,66` -
   replace chunk-hash citations with symbol-search instructions (`grep -rl
   OutputAccumulator dist/bundle/chunks`) and note the 1.9.1 locations
   (`chunk-6RC3ZVZ7.js`, `chunk-Y4XVD64J.js`, constants verified unchanged);
   `references/routing.md:40` and `SKILL.md:72` - re-cite `dist/core/skills.js`
   `formatSkillsForPrompt` as verified on 1.9.1 (`:283-284`) instead of the
   pruned 1.6.0 tree; `references/dependencies.md:13` - replace the
   `@mariozechner` scope with the managed-launcher install path.
5. **Optional:** raise the `peerDependencies` floor in `package.json:81-85`
   from `"*"` to a tested range (e.g. `>=1.9.0 <2`) only AFTER item 6 passes on
   a host actually running 1.9.1; do not floor on tarball evidence alone.
6. **Post-upgrade verification (operator-run, after the host moves to
   1.9.1):** `pi --version`, `pi list` + `pi --help` load-warning check (the
   1.8.0 matrix probe in `docs/compatibility/pi-1.8.0-compatibility.md`), `npm run lint`,
   `node scripts/check.mjs`, `node --test extensions/capability-preflight.test.mjs
   extensions/role-stamp.test.mjs extensions/workflow-autostart.test.mjs
   skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs`, and
   one real PEW foreground dispatch to confirm the 1.9.0 codemode
   prompt-section change (B10) has no adverse effect. Then record a
   `docs/pi-1.9.1-compatibility.md` matrix in the style of the 1.8.0 doc.

## Developer resolution (2026-12-11, bug #338)

Implemented in one local commit on branch `ticket/338-stale-pi-pane` (no push,
no PR). Supported Pi per this change: tested on host Pi 1.8.0; audited against
upstream latest Pi 1.9.1 (2026-12-11) by tarball/diff inspection only. Pi 1.9.1
was NOT installed or run on this host; nothing here claims tested-on-1.9.1.

### Fix list disposition

1. DONE. Stale-runtime guard at the repo's real pane-launch/preflight seam:
   `extensions/capability-preflight.mjs` `capabilityPreflight.prepare()` now
   calls `assertManagedPiRuntime` after the live-capability assert, before any
   launch. The one shared helper lives in
   `skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs`
   (`inspectManagedPiRuntime` / `assertManagedPiRuntime`, plus
   `resolveManagedPiRuntime`, `managedInstallRoot`,
   `readManagedCurrentVersion`, `managedReleaseVersionFromPath`,
   `piEntrypointFromResolvedUrl`), in the existing inspect/assert DI style.
   Dynamic resolution mirrors the managed launcher: install root from
   `PI_MANAGED_INSTALL_ROOT`, else `PI_CODING_AGENT_DIR/install`, else
   `~/.pi/agent/install`; current version read from `install/current-version`;
   captured entrypoint from the parent process `argv[1]` when it names a
   `releases/<version>/` tree, else from `import.meta.resolve` of
   `@earendil-works/pi-coding-agent` walked to its `bin.pi`. Fail-before-launch
   ONLY when a positively resolved path is missing (captured entrypoint or
   `releases/<currentVersion>` directory): the error names the missing path,
   the missing release, the current version, and the remedy (restart the
   parent Pi pane/session so it relaunches via the managed bare `pi` launcher).
   A retained previous release passes; with no managed inputs the guard is
   `not-applicable` and never blocks a non-managed install. The same helper
   backs a `pi-managed-runtime` record in `check-environment.mjs` (`blocked`
   when missing, `installed` when the current release exists,
   `not_applicable` otherwise; deliberately not a required check, so
   non-managed hosts stay green). Fixture tests: missing-entrypoint and
   missing-current-release cases assert the actionable message (missing path +
   current version + restart remedy, no `Cannot find module`), and a spawned
   fixture process asserts a nonzero exit carrying path and remedy words.
2. DONE as evidence, operator action unchanged: no pane/session on this host
   restarts into `releases/1.6.0` (Appendix greps G5/G6 empty; Part A counts
   for transcripts/journals dispositioned HISTORICAL). Restarting the
   pre-1.8.0 live panes (A5) remains an operator action; it is not a code fix
   and was not performed by this change.
3. DONE upstream: <https://github.com/earendil-works/pi/issues/13014>
   (the GitHub repository is `earendil-works/pi`; `pi-coding-agent` is the npm
   package name). Title: "Managed self-update prunes release directories still
   in use by running sessions, breaking their lazy module loads". The
   companion PEW/@piewf/herdr spawn-recheck item is NOT filed here: it belongs
   to `vekexasia/pi-extensible-workflows`, and the local guard in item 1 covers
   this repo's dispatches meanwhile. Recorded as a follow-up, not filed.
4. DONE. Doc hygiene B7/B8/B9: `live-visibility.md` chunk-hash citations
   replaced with symbol-search instructions (1.9.1 chunk names kept only as a
   dated audit observation); `SKILL.md` and `references/routing.md` re-cite
   `dist/core/skills.js` `formatSkillsForPrompt` as verified on host 1.8.0 and
   re-verified against the 1.9.1 tarball; `references/dependencies.md` now
   names the managed-launcher install path and the supported-Pi statement
   (tested 1.8.0 / audited 1.9.1, 2026-12-11). Historical Pi-version mentions
   in older docs/changelogs are unchanged.
5. SKIPPED (B6 peer floor): raising `peerDependencies` from `"*"` is optional
   and gated on an operator-run 1.9.1 runtime verification that has not
   happened; flooring on tarball evidence alone would be wrong.
6. SKIPPED (operator-run): post-upgrade 1.9.1 verification, including the B10
   codemode child smoke and a `docs/pi-1.9.1-compatibility.md` matrix, stays
   operator-run after the host moves to 1.9.1. This change ran the 1.8.0-side
   equivalents (lint, relevant tests, check-environment, `pi --version`,
   bounded print turn).

Part B verdicts otherwise unchanged: B1/B2/B4/B5/B11/B12 FINE (no change),
B3 mitigated locally by item 1 without needing PEW `piRuntime` exposure.

### Verification on host Pi 1.8.0 (2026-12-11)

- `node --test skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs extensions/capability-preflight.test.mjs skills/pi-herdr-orchestrator/scripts/check-environment.test.mjs` - 49 pass, 0 fail (includes the missing-release fixture and its nonzero-exit spawn assertion).
- `node --test extensions/capability-preflight.test.mjs extensions/role-stamp.test.mjs extensions/workflow-autostart.test.mjs skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs skills/pi-herdr-orchestrator/scripts/check-environment.test.mjs` - 57 pass, 0 fail.
- `node --test skills/pi-herdr-orchestrator/scripts/dispatch.test.mjs skills/pi-herdr-orchestrator/scripts/routing-templates.test.mjs` - 28 pass, 0 fail.
- `npm run lint` - `lint: 88 files clean`. No shell files were touched, so `bash -n` is NOT APPLICABLE to this diff.
- `node scripts/check.mjs` reports `INSTALLED pi-managed-runtime`; `--json` record: `current_version: 1.8.0`, `checked_paths: [/root/.pi/agent/install/releases/1.8.0]`, `missing_path: null`. (Standalone check-environment resolves no captured parent entrypoint from the repo checkout, so its `entrypoint` is null; the current-release directory is the checked path there. The in-parent preflight seam is where the captured entrypoint is checked.)
- Smoke: `pi --version` -> `1.8.0` (exit 0); `timeout 90 pi --print --no-session 'Reply with exactly: ok'` -> `ok` (exit 0).
- NOT RUN: Pi 1.9.1 anything (not installed, per instructions), a real PEW child dispatch on 1.9.1, Windows/macOS paths.

## Appendix - acceptance-3 grep evidence (developer, 2026-12-11)

Commands run from the worktree root on this host after the fix. Each hit is
dispositioned; "empty" means zero output lines.

```text
$ grep -rn "releases/1\.6\.0" skills extensions scripts workflows package.json README.md config
skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs:173:const STALE_ENTRYPOINT = "/root/.pi/agent/install/releases/1.6.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js";
skills/pi-herdr-orchestrator/scripts/capability-preflight.test.mjs:215:  assert.equal(report.missingPath, "/root/.pi/agent/install/releases/1.6.0");
extensions/capability-preflight.test.mjs:99:  const missing = "/root/.pi/agent/install/releases/1.6.0/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js";
# Disposition: 3 hits, all in new test fixtures (never executed as a launch path). No executable or live doc hit.

$ grep -rn "releases/" extensions/*.mjs skills/pi-herdr-orchestrator/scripts/*.mjs scripts/*.mjs workflows/*.mjs | grep -v test
(empty)  # code joins "releases" + currentVersion dynamically; no hardcoded version path

$ grep -rn "chunk-" skills/pi-herdr-orchestrator/references/live-visibility.md skills/pi-herdr-orchestrator/SKILL.md
skills/pi-herdr-orchestrator/references/live-visibility.md:66: ... (observed in the 1.9.1 tarball audit of 2026-12-11, constants unchanged: `chunk-6RC3ZVZ7.js`, `chunk-Y4XVD64J.js` in that build only) ...
# Disposition: single dated audit observation next to the symbol-search instruction; not a citation to follow.

$ grep -rn "@mariozechner\|Pi 1\.6\.0" skills/pi-herdr-orchestrator/references/dependencies.md skills/pi-herdr-orchestrator/references/routing.md skills/pi-herdr-orchestrator/references/live-visibility.md skills/pi-herdr-orchestrator/SKILL.md
(empty, exit 1)

$ grep -rhoE "releases/[0-9.]+" ~/.config/herdr/session.json ~/.config/herdr/session-snapshots/ ~/.config/herdr/sessions/
(empty)  # Herdr saved state captures no binary path (Part A2)

$ ps aux | grep "[r]eleases/1.6.0"
(empty, exit 1)  # no live process references the pruned release

$ grep -E "releases/[0-9]" ~/.bash_history
(empty, exit 1)
```

Part A counts not re-run by the developer (3.7 GB transcript tree): 550 session
files and 68 workflow journal files contain `releases/1.6.0` as transcript /
prompt text only (HISTORICAL, A6/A8); resume re-derives the runtime from bare
`pi` at restart time, so those files cannot restart a pane into 1.6.0.
