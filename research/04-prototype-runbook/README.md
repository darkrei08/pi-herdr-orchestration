# Lifecycle runbook prototype

Throwaway prototype for [What lifecycle diagram and operator runbook shape should be reviewed?](https://github.com/darkrei08/pi-herdr-orchestration/issues/142).

Open `prototype.html` in a browser. No server, build, persistence or account is required. State lives only in memory and resets on reload.

Review scope: shape, ownership and stop points only. Exact cleanup evidence fields and branch-deletion policy remain with [What exact cleanup gate and evidence should be required?](https://github.com/darkrei08/pi-herdr-orchestration/issues/143).

The prototype encodes the accepted decision from [Who owns and controls ticket worktree creation and cleanup?](https://github.com/darkrei08/pi-herdr-orchestration/issues/141): Master session is the sole owner; worktrees are dedicated and not shared or nested; reassignments and abandonment are handled by the master; cleanup after rejected verification requires explicit Master session authorization and the evidence gate.
