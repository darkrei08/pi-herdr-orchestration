# pi-harness-governance CLI — Pi Harness Governance (EAHG)

Thin read-only executable over existing modules (`scripts/release-classify.mjs`,
`companion-controller.mjs`, `companion-snapshot.mjs` `computeFrontier`). No new
state machine or database. Reports are stable JSON on stdout; structured
errors are JSON on stderr. All commands accept `--repo <dir>` (default: cwd)
and never fetch, push, or mutate refs.

## Commands

| Command | Mode | Notes |
| --- | --- | --- |
| `status` | implemented | branch, HEAD, dirty, version, local `dev`/`main`/`origin/*` refs |
| `doctor` | implemented | node >=22, git repo, package.json, required scripts, baseline file; exit 1 on any fail |
| `reconcile` | implemented | local-refs drift only; `fetched:false` plus a staleness warning |
| `frontier` | delegated/injected | `--snapshot <file>`, or `--tickets <file>` (+ optional `--edges`) via `computeFrontier`; no source => `UNKNOWN`, exit 3. Live snapshot creation (`createSnapshot`, which calls `gh`) is not run offline |
| `gates` | implemented | validate.yml jobs, workflow presence, `review:gate`/`lint`/`test` scripts |
| `release status` | implemented | local tag/version state; offline by default (classifies via `classifyRelease` null-view path and reports its state verbatim), `--registry` opts into bounded `npm view` + `classifyRelease` (add `--tarball <file>` for a shasum match; a missing tarball is unavailable, exit 3) |
| `release verify [tag]` | implemented | tag defaults to `v<package.json version>`; must be a v-prefixed semver resolved only via `refs/tags/<tag>` (bare version or a same-named branch is rejected); version==tag, peeled tag==HEAD, changelog section; usage exit 2 on a malformed tag, exit 1 on any fail or unknown check unless `--allow-unknown` is passed |
| `release pending` | implemented | offline: classifier state verbatim when a local tag exists; `--registry` classifies E404/staged states |
| `companion plan\|status\|inspect ...` | delegated | forwards flags verbatim to `companion-controller.mjs` `runCli`; payload and exit code pass through |

## Exit codes

- `0`: state report produced (doctor/verify with no failures).
- `1`: `doctor` or `release verify` found a failing check; internal error.
- `2`: usage error (`{error:"usage",...}` on stderr) for unknown flags or extra positional arguments after a valid command; also companion-controller BLOCKED passthrough.
- `3`: unavailable/UNKNOWN (`{error:"unavailable",command}` on stderr for unknown commands, `{error:"unavailable",message}` for a missing `--tarball`; frontier without a source reports `status:"UNKNOWN"` on stdout).

Unknown commands exit 3. `release` without a known subcommand is unavailable (3), except a missing subcommand, which is a usage error (2). `companion` forwards a caller-supplied `--repo` as `--root` unless the caller already passed `--root`; after `companion <verb>` only `--repo` is intercepted, global flags and dangling companion flags (including `--root` without a value) are usage errors (2) before delegation.
