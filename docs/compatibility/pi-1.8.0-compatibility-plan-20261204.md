# Pi Agent 1.8.0 compatibility plan

Date: 2026-12-04
Repository baseline: `origin/dev` at `91b84a3`

## Objective

Verify the installed Pi ecosystem against Pi Agent 1.8.0, update `pi-herdr-orchestration` to 1.8.10 where evidence requires it, reconcile the dotenv profile, and produce executable compatibility evidence for every installed extension.

## Baseline evidence

- Host Pi executable: `/root/.pi/agent/bin/pi`, version observed before this task: `1.7.0`.
- Global `pi-herdr-orchestration`: `1.8.7`.
- Project-local `pi-herdr-orchestration`: `1.8.7`.
- npm registry query for `pi-herdr-orchestration@1.8.10` returns `E404`; no 1.8.10 pin or installation is permitted until that release exists and is independently downloadable.
- Installed `pi-extensible-workflows`: `6.4.0`.
- Installed `@piewf/herdr`: `6.4.0`.
- Dotenv `dev` currently contains `npm:pi-herdr-orchestration@1.8.7` in `pi/agent/settings.json`, `pi/agent/pi-packages.txt`, and `check-config.sh`.
- The dev worktree used for inventory has unrelated untracked local-install files under `.pi/`; they must not be included.

## Pi 1.8.0 change surfaces to verify

From the official release notes at `https://pi.dev/changelog/releases/1.8.0`:

1. MCP protocol revision `2026-07-28` and the `mcp.json` schema.
2. New `pi.appendUsage()` extension API.
3. Windows Git Bash command transport changes through `getShellConfig()` and `SHELL_COMMAND_ENV_VAR`.
4. `SessionManager.open(path)` session-directory behavior and `getCustomSessionDir()`.
5. OpenRouter image API rename (`openrouter-chat-images` for chat-completions; `openrouter-images` for POST `/images`).
6. New decision models and changed OpenCode default model.
7. Security dependency updates (`cross-spawn`, `minimatch`).
8. Extension/runtime fixes relevant to reload, session replacement, tool activation, package update output, symlinked extension dependencies, and skill memory.

## Compatibility method

For each installed package and direct user/project extension:

- record source and installed version;
- identify whether it imports Pi APIs, registers hooks/tools, uses MCP, shells, sessions, package filters, or UI;
- run package-provided checks where available;
- run `pi --version`, `pi list`, and a no-prompt startup/load probe;
- record PASS, NEEDS UPDATE, or CODE CHANGE with the exact evidence and unverified surfaces.

## Planned modifications

1. Upgrade the local Pi Agent installation to 1.8.0 using the supported installer/package manager, after recording the current installation and preserving rollback evidence. **Completed:** `pi update --self --no-approve` upgraded 1.7.0 to 1.8.0.
2. Verify `pi-herdr-orchestration` 1.8.10 from its published package and inspect its changelog before changing the repository pin or release metadata. **Completed:** npm and Git tags show no 1.8.10; latest remains 1.8.7, so no fictitious pin was made.
3. Update only repository-owned compatibility pins or code paths that are directly required by the evidence. Do not edit third-party installed packages. **Decision:** no code change is required; `pi-tool-display` has a third-party peer-range gap and is recorded as NEEDS UPDATE without modifying it.
4. Update the dotenv repository only if its checks demonstrate a required pin or integration change; keep it in a separate branch and PR. **Completed before this pass:** dotenv PR #146 already pins 1.8.7 and its prescribed checks pass; no second dotenv change is justified.
5. Add a compatibility matrix and verification evidence to repository documentation. Keep issue #73 open unless its complete `pi-extension-pack` role-distribution acceptance criteria are satisfied. **In progress in this branch:** `docs/compatibility/pi-1.8.0-compatibility.md` and the changelog entry record the matrix and limits.

## Gates

- Every changed repository gets its documented checks and `git diff --check`.
- `pi --version`, global/local `pi list`, and effective extension loading are recorded after the upgrade.
- No commit, push, merge, issue closure, or release occurs without the corresponding verified checks and a separate reviewable work unit.
- Unverified Windows/macOS/TUI/subagent surfaces remain explicitly marked as unverified.
