# Live terminal visibility for long-running and interactive commands

Operator procedure for watching a long local or SSH command and for driving a command that asks for input. Pi's `bash` tool is for bounded, non-interactive commands: it truncates the model-facing result and ignores stdin. Herdr panes provide the live view, searchable output, process state, prompt answering, and detach/reattach.

## When to use a Herdr pane instead of Pi bash

- Pi `bash` streams to the UI at a 100 ms throttle and keeps only the last 2000 lines or 50 KB in model context; the full output goes to a `0600` temp log, and the result reports `full_output_path`, `exit_code` and `wall_time_seconds`. Source: `OutputAccumulator` (defaults `maxLines: 2e3`, `maxBytes: 51200`), `BASH_UPDATE_THROTTLE_MS = 100`, and `bashOutputSchema` in the installed Pi bundle under `dist/bundle/chunks/` (locate by symbol: `grep -rl OutputAccumulator dist/bundle/chunks`; chunk hashes are build artifacts renamed every release, constants verified unchanged against upstream 1.9.1 on 2026-12-11 in `docs/compatibility/pi-compatibility-audit-338.md`).
- Pi `bash` ignores stdin (`stdio: ["ignore", "pipe", "pipe"]` for the default argv transport), so it cannot answer an SSH installer or any interactive prompt. Source: `createLocalShellOperations` in the same bundle chunk found by the symbol search above.

Use a Herdr pane when the command is long, produces more than 50 KB, or prompts for input.

## Run a long or interactive command in a pane

1. Split a sibling pane and keep your focus:
   `herdr pane split --current --direction right --cwd "$PWD" --no-focus`
   Success evidence: JSON containing `.result.pane.pane_id` (the new pane ID).
2. Queue the command (text plus Enter in one call):
   `herdr pane run <PANE_ID> "<command>"`
   Success evidence: the command is admitted, not executed; the shell must be at its prompt. Source: `herdr pane run --help` and the `herdr --skill` "Run an ordinary command in another pane" section.

## Watch live progress

- Interactive: attach to the pane in the TUI and watch. Open the pane scrollback with the `edit_scrollback` binding (`prefix+e` per `herdr --default-config`). Upstream Herdr documents copy mode (`prefix+[` then `/` to search forward); not exercised here because no TUI was attached.
- CLI: `herdr pane read <PANE_ID> --source recent-unwrapped --lines 120`
  Success evidence: the pane's recent text on stdout, exit code 0. Read sources are `visible`, `recent`, `recent-unwrapped`, `detection`; prefer `recent-unwrapped` for logs. Source: `herdr pane read --help` and the `herdr --skill` read-source list.

## Search and gate on output

`herdr pane wait-output <PANE_ID> --match <TEXT>` or `--regex <PATTERN>`, with `--timeout <MS>`.

Success evidence: JSON with `"type":"output_matched"` and `result.matched_line`, exit code 0. The selected snapshot is searched immediately (existing output can match), then polled; omitting `--timeout` waits indefinitely. Source: `herdr pane wait-output --help` and the `herdr --skill` pane section.

## Inspect process state

`herdr pane process-info --pane <PANE_ID>` (or `--current`)

Success evidence: JSON `result.process_info` with `foreground_process_group_id`, `foreground_processes[]` (`name`, `pid`, `cwd`, `argv`, `cmdline`), `pane_id`, and `shell_pid`. Source: `herdr pane process-info --help`; output shape verified live against a running 0.9.5 server.

## Answer prompts

- Literal text, no Enter: `herdr pane send-text <PANE_ID> "<text>"`
- Key presses: `herdr pane send-keys <PANE_ID> enter` and `herdr pane send-keys <PANE_ID> esc` (`esc` is canonical; `escape` is also accepted, and `ctrl+c` is valid).
- Text plus Enter in one call: `herdr pane run <PANE_ID> "<text>"`

Success evidence: the keys are written to the pane. `pane run`/`send-text` acknowledge admission, not that the program consumed the input. Source: `herdr pane send-keys --help`, `herdr pane send-text --help`, `herdr pane run --help`.

## Truncation and the full-output log

The 50 KB notice is display truncation, not data loss. When `bash` output is truncated, the complete output is written to a temp file and its path is reported in the result field `full_output_path` (shown in the TUI as the "Full output:" footer). Source: `bashOutputSchema` in the bundle chunk found by the `OutputAccumulator` symbol search above.

The file is `join(os.tmpdir(), "pi-bash-<16 hex>.log")` (prefix `pi-bash`), created with `mode: 384` (octal 0600) and `flags: "wx"` (fails instead of overwriting). `os.tmpdir()` honours `TMPDIR`. Source: `createOutputFileStream` and `createOutputFilePath` in the installed Pi bundle under `dist/bundle/chunks/` (locate by symbol: `grep -rl createOutputFileStream dist/bundle/chunks`).

## Reconnection and multi-session identification

- Detach from the TUI with the `detach` binding (`prefix+q` per `herdr --default-config`). Launch a named persistent session with `herdr --session <name>`; reattach with `herdr session attach <name>`; list with `herdr session list`.
- Identify the pane: `herdr pane list` returns a JSON array with `pane_id`, `tab_id`, `workspace_id`, `cwd`, `agent`, `agent_status`, `focused`, `label`, and `title`; `herdr pane current --current` reports the caller's pane. `herdr status` reports the server socket.
- IDs are server-scoped: two saved SSH machines can both hold `w1:p1`. The global `--machine <label>`, `--session <name>`, and `--remote <target>` prefixes must not be combined. Source: `herdr --skill` ID and machine sections.

## Warnings

- Killing an SSH client does not prove the remote command stopped. `herdr pane process-info` reports the local pane's foreground processes (the SSH client itself), so it can never establish the state of the process on the remote host: reconnect to the same session and read the remote shell's own output, or verify on the remote side (`ps`, `systemctl status`, a log line) or with an application-level completion signal, before assuming the command ended. Remote SSH reproduction was never run (no authorized target).
- Saved temp logs accumulate: the bash tool does not remove `pi-bash-*.log` after a run (no cleanup path in `createOutputFileStream`), so every truncated run leaves a file under `$TMPDIR`. Delete them when no longer needed.

## Sources

- Pi bash behaviour: `OutputAccumulator`, `BASH_UPDATE_THROTTLE_MS`, `createLocalShellOperations`, `bashOutputSchema`, `createOutputFileStream`, `createOutputFilePath`, `OUTPUT_FILE_MODE` in the installed bundle under `dist/bundle/chunks/`; find the current chunk by symbol search (`grep -rl <symbol> dist/bundle/chunks`) because chunk hashes change every release (observed in the 1.9.1 tarball audit of 2026-12-11, constants unchanged: `chunk-6RC3ZVZ7.js`, `chunk-Y4XVD64J.js` in that build only). Behaviour verified on host Pi 1.8.0.
- Herdr pane and session commands: `herdr pane --help`, `herdr pane read|wait-output|process-info|send-keys|send-text|run --help`, `herdr session --help`, `herdr --default-config`, and `herdr --skill`, Herdr 0.9.5.
- Copy-mode search keys come from the upstream Herdr keyboard docs and were not exercised (no attached TUI).
