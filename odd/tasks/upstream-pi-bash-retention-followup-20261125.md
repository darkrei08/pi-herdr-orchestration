# Wayfinder: recover the upstream Pi ENOSPC report after auto-close

Read this document through `## Log` before acting.

## Specs

- S1: "Aggiungi alla lista dei task da fare e della mappa wayfinder torvando soluzione: https://github.com/earendil-works/pi/issues/12516#issuecomment-7155616398"
- S2: "This issue was auto-closed. All issues from new contributors are auto-closed by default. Maintainers review auto-closed issues daily and reopen worthwhile ones. Issues that do not meet the quality bar in CONTRIBUTING.md will not be reopened or receive a reply."

## Tasks

- T1 | S1-S2 | Read the upstream CONTRIBUTING.md and issue templates, then identify the missing quality-bar requirements | route: read-only research | commit: verified 2026-11-25
- T2 | S1-S2 | Reproduce or independently validate the self-matching `pi-bash` output-retention failure without exposing private data | route: isolated verification | evidence: upstream issue #10874 plus current source inspection
- T3 | S1-S2 | Prepare a maintainer-ready follow-up containing minimal reproduction, exact environment, bounded evidence, and a proposed fix/test | route: upstream issue/PR preparation | commit: pending
- T4 | S1-S2 | Separate repository-side mitigation from upstream ownership and record whether maintainer reopening or explicit approval is required | route: Wayfinder decision | decision: do not open a duplicate; maintainer review/reopen or lgtmi/lgtm is required

## Log

- L1: "Aggiungi alla lista dei task da fare e della mappa wayfinder torvando soluzione: https://github.com/earendil-works/pi/issues/12516#issuecomment-7155616398"
- L2: Issue `https://github.com/earendil-works/pi/issues/12516` was created with ENOSPC evidence and then auto-closed by `github-actions[bot]` under the new-contributor policy. The comment points to `CONTRIBUTING.md` and says maintainers review auto-closed issues daily; it does not identify a technical rejection or a confirmed code fix.
- L3: Existing repository mitigation remains separate: the local tmpfs headroom guard and TMPDIR relocation are verified, while upstream bash-output retention remains unresolved. No upstream code, issue state, or maintainer workflow was changed by this task addition.
- L4: Read upstream `CONTRIBUTING.md` and the live issue templates. A quality-bar follow-up must be short enough for one screen, written in the contributor's own voice, use the Bug Report template, state what happened, minimal reproduction, expected behavior, and Pi version, and validate core behavior with `pi -ne` before reporting. New issue/PR submission remains subject to maintainer `lgtmi`/`lgtm`; no new issue or PR was opened.
- L5: Inspected upstream `packages/coding-agent/src/core/bash-executor.ts`, `src/core/tools/bash.ts`, and `src/utils/output-files.ts`. Pi deliberately writes oversized bash output to a random `/tmp/pi-bash-<hex>.log` and keeps only a bounded in-memory tail; the file stream reports ENOSPC without crashing. The remaining failure hypothesis is command-level self-capture: a command that searches or cats the active `pi-bash-*.log` glob can feed its own captured output back into that file. A bounded reproduction and a minimal upstream test/fix proposal are still pending.
- L6: Pi 1.6 now exposes `--no-extensions, -ne`; `TMPDIR=/root/.cache/pi-tmp pi -ne --help` exited 0 with the flag present and no repository/runtime mutation. The maintainer follow-up remains unsent because issue #10874 is closed and requires maintainer review/reopening or `lgtmi`/`lgtm`.
- L7: Existing upstream issue `#10874` is the same defect with a concise reproduction, measured spool growth, source locations, expected behavior, and a bounded workaround. Current source still confirms the gap: `OutputAccumulator.append()` writes every post-threshold chunk to the temp stream, and `closeTempFile()` closes but does not reap it. The correct path is to request maintainer review/reopening of `#10874` rather than submit another duplicate issue.

## Prepared follow-up (not submitted)

Rewrite this in the contributor's own voice before any upstream contact; do not paste it verbatim as an agent-generated issue.

**Title:** Bash full-output spool has no size limit or cleanup

**What happened?** Pi writes truncated bash output to `/tmp/pi-bash-<id>.log`, but the spool keeps growing for the complete command output and remains after the session ends. Existing issue #10874 measured a 13 GB file and disk exhaustion.

**Steps to reproduce**
1. Run Pi on a volume with limited free space.
2. Run a command that emits sustained output, for example `node -e 'for(let i=0;i<200000;i++)console.log("OLD "+i+" "+"x".repeat(80))'`.
3. Inspect `/tmp/pi-bash-*.log` while it runs and after the session ends.

**Expected behavior** The spool should have a hard byte ceiling, report that the full output is partial after the ceiling, and reap stale files safely.

**Version:** Pi 0.87.0 was measured in #10874; current source still contains the same unbounded write path. Validate with the upstream-required no-extension mode before contacting maintainers.
