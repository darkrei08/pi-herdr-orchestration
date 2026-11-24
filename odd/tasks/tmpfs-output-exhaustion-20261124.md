# Wayfinder: prevent tmpfs output exhaustion

Read this document through `## Log` before acting.

## Specs

- S1: "Warning: pi crashed on 11/24/2026, 8:06:50 PM (ENOSPC: no space left on device, write). Run /bug to report it; the crash details are attached automatically. Package Updates Available: pi-markdown-preview and @sting8k/pi-vcc."

## Tasks

- T1 | S1 | Diagnose the crash and classify repository, operator, upstream, and package-update work | route: read-only Wayfinder scout | commit: f194d46b
- T2 | S1 | Reclaim the proven orphaned bash output and relocate TMPDIR | route: operator authorization required | commit: n/a
- T3 | S1 | Add a temporary-filesystem headroom gate and cleanup guidance | route: isolated writer | commit: cd69918
- T4 | S1 | Report uncapped bash-output retention and self-matching recursion upstream | route: external issue, no repository edit | commit: pending
- T5 | S1 | Recheck package updates after T2 with separate authorization | route: global installation, not repository code | commit: pending
- T6 | S1 | Evaluate Pi session and workflow retention separately | route: follow-up investigation | commit: pending

## Log

- L1: "Warning: pi crashed on 11/24/2026, 8:06:50 PM (ENOSPC: no space left on device, write). Run /bug to report it; the crash details are attached automatically."
- L2: "Package Updates Available\nPackage updates are available. Run pi update --extensions\nPackages:\n- pi-markdown-preview\n- @sting8k/pi-vcc"
- L3: Read-only Wayfinder scout run `f194d46b-89bf-45ab-b7f6-2bf143a3e54d` proved a 24.4 GiB orphan `/tmp/pi-bash-44ed963d6d49de22.log` caused by self-matching bash output recursion. `/tmp` is a 32 GiB tmpfs at 96%; root filesystem and inodes are healthy. `pi-markdown-preview` is already latest; `@sting8k/pi-vcc` has a patch update. No package update or environment cleanup was performed.
- L4: Commit `cd69918` adds a standard-library `statfs` headroom gate at 10% free, three regression tests, npm test registration, and cleanup guidance forbidding self-matching `pi-bash` log searches. The strict check intentionally remains blocked until operator task T2 reclaims or relocates the tmpfs output.
- L5: Read-only Wayfinder run `5e5b85ea-b7df-4d65-ad58-8ec87f964e65` measured session/workflow retention and found no new repository or filesystem failure. It proposed three retention classes (`disposable`, `evidence`, `registered`) and confirmed workflow cleanup must be configuration-driven. T4 upstream report remains a draft and was not opened; T2 cleanup and T5 package updates remain unauthorized.
- L6: Under explicit operator authorization, T2 removed only `/tmp/pi-bash-44ed963d6d49de22.log`, created `/root/.cache/pi-tmp` with mode 700, and persisted `TMPDIR=${PI_TMPDIR:-$HOME/.cache/pi-tmp}` in `/root/.bash_profile`, `/root/.profile`, and `/root/.bashrc`. New login-shell and Node checks resolved the new path; `/tmp` fell from 96% to 18%; `TMPDIR=/root/.cache/pi-tmp npm run check:strict` passed with zero required failures.
