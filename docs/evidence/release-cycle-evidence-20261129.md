# Release cycle evidence 2026-11-29

This document records the repository-defined development, evidence, GitHub Release and npm preparation cycle. It does not authorize publication. The operator mapped the garbled request to: `comkinoush` = deterministic factory/continuous cycle, `evidnese` = evidence contract, `relase github` = GitHub Release, `dnpm` = npm publish, `tiket` = ticket, `oroxmox` = Proxmox, `ecceetra` = etcetera.

## Term mapping

| Operator term | Repository definition | Evidence |
| --- | --- | --- |
| comkinoush | deterministic local factory cycle | `docs/evidence/local-factory-run.md:14-22`, `package.json:35` |
| evidnese | `ref:sha256:...` evidence contract | `README.md:207-209`, `skills/pi-herdr-orchestrator/scripts/mailbox.mjs:749-768` |
| relase github | GitHub Release via `Release & Publish` workflow | `.github/workflows/publish.yml:1,100-109`, `docs/releasing.md:49-67` |
| dnpm | npm publish with OIDC trusted publishing | `.github/workflows/publish.yml:120`, `docs/releasing.md:28` |
| tiket | one ticket, one branch, one worktree, one child session | `AGENTS.md:18,22`, `README.md:115` |
| oroxmox | Proxmox routing and read-only evidence | `odd/tasks/ticket-map-20261129.md:86-90` |
| ecceetra | remaining mapped tickets | `odd/tasks/ticket-map-20261129.md:46-72` |

## Factory cycle

Command: `npm run factory -- --json`, executed in `.worktrees/release-1.7.6`.

Result: exit `0`; schema `pi-herdr-orchestration/local-factory-report-v1`; summary `PASS=7`, `FAIL=0`, `BLOCKED=0`, `NOT RUN=2`, `ok=true`.

| Gate | Result |
| --- | --- |
| capability-preflight | PASS |
| roster | PASS |
| fanout | PASS |
| isolated-commit | PASS |
| diff-check | PASS |
| lint | PASS |
| repo-tests | PASS |
| live-fanout | NOT RUN |
| live-dispatch | NOT RUN |

Raw output: `/root/.cache/pi-tmp/gpbM7OVo/tmp.kfaAWcwO4E`.

## Release preparation

Version and gates:

- `package.json` version: `1.7.6`.
- Git tag `v1.7.6`: absent.
- GitHub Release `v1.7.6`: absent, `gh release view` exit `1` with `release not found`.
- npm `pi-herdr-orchestration@1.7.6`: absent, `npm view` exit `1` with `E404`.
- npm registry latest remains `1.7.5`.
- Local artifact: `/tmp/pi-herdr-v1.7.6.tgz`, SHA-256 `2d7f6419ab78395fc533c83b2c1056d64499f300c628606f8cab5e514eda8904`, package identity `pi-herdr-orchestration 1.7.6`, 115 files.

Repository checks in the release worktree:

| Command | Result |
| --- | --- |
| `npm test` | exit 0, 240 tests passed, 0 failed |
| `node scripts/check.mjs` | exit 0, required failures 0 |
| `npm pack --dry-run` | exit 1, npm 12.2.2 reported `Exit handler never called!` |
| `git diff --check` | exit 0 |

The scratch-copy artifact above remains the deterministic package verification for this candidate. No tag, GitHub Release, npm publish, push or merge was executed.

Raw release-check output: `/root/.cache/pi-tmp/gpbM7OVo/tmp.RPmbHyQESg`.

## Proxmox tickets

Repository evidence identifies:

- #59, #63, #64 and #137 routed to `darkrei08/proxmox-remote-operations-playbook` issues #2-#5.
- #113 and #136 cross-linked to `darkrei08/proxmox-vm-ssh-agent-guide`.
- Proxmox doc repo issue #1 remains open for private-identifier redaction.
- #137 findings are appended at issue comment `7259533993` and map comment `7259534249`.

No Proxmox host mutation, cleanup, resize, prune or script execution is authorized by this cycle. The ticket state is unchanged here; only this local evidence record is added.

## Blockers

- GitHub Release and npm publication are blocked by the absence of explicit publication authorization, a `v1.7.6` tag and a merged release branch.
- `npm pack --dry-run` is blocked by the installed npm 12.2.2 error; the verified scratch artifact is retained instead.
- Live dispatch remains `NOT RUN`; the factory run proves deterministic gates only.
