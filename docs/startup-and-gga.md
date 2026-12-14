# Agent startup and GGA source patterns

## Startup ownership

A Pi session must load exactly one Herdr workflow extension. The repository-owned source is
`npm:@piewf/herdr`; a second local fork extension registering the same
`fullyInspectable` agent setup hook prevents the TUI from reaching `READY`.

The repository marker `.pi/workflow-owner.json` selects
`pi-herdr-orchestrator` as the workflow owner, so `workflow-intent` does not inject a
second directive.

## Live extension resolution

The npm-backed workflow registry needs `typebox` and
`@earendil-works/pi-coding-agent` resolvable from `/root/.pi/agent/npm`. Missing peers
make `capability-preflight.mjs` fail extension loading before the first turn.

`model-preflight` is advisory: stale or unavailable evidence produces one warning and
the session continues without failover. A blocked group with `selected: null` is valid
producer output.

## GGA source patterns

The file filters live in the tracked `.gga` at the repository root, so a clone inherits
`FILE_PATTERNS`, `EXCLUDE_PATTERNS`, `RULES_FILE`, `STRICT_MODE` and `TIMEOUT` without local
setup. `PROVIDER` is deliberately absent: the review provider is machine-local and belongs in
`~/.config/gga/config` or in the ignored `.gga.local`.

`/usr/local/bin/gga` resolves the configuration in `load_config` in this order:

1. Global config first: `get_global_config_path` (`/usr/local/bin/gga:118-126`) picks
   `$APPDATA/gga/config`, else `$XDG_CONFIG_HOME/gga/config`, else `~/.config/gga/config`, and
   sources it when that file exists (`:288-293`).
2. Project config second: `PROJECT_CONFIG=".gga"` (`:296`), sourced only when `-f` accepts it
   (`:297-300`), which a dangling symlink does not.
3. Both files are plain bash sources in one shell and the project file is sourced last, so every
   variable it assigns wins over the global value. A variable it omits keeps the global value.
4. Environment overrides come after both files and beat them (`:302-314`): `GGA_PROVIDER`,
   `GGA_TIMEOUT`, `GGA_OPENCODE_VARIANT`, `GGA_OPENCODE_AGENT`.

The per-machine `.gga` symlink used to point at `../dotenv`, outside this repository and
dangling, so it never loaded and only the global file was effective. The committed `.gga` is a
regular file for that reason, and `git check-ignore` no longer matches the path unless a local
`info/exclude` still lists it.

## Verification

```bash
npm run check:strict
npm run lint
npm test
git ls-tree HEAD .gga
gga config
python3 /tmp/pi-startup-smoke.py
```

`gga config` must print `Project: .gga` and the committed `FILE_PATTERNS` value. The global
`grep -n '^FILE_PATTERNS' /root/.config/gga/config` no longer describes the effective filter
set.
