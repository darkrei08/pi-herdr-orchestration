# Resume non-blocking tickets, research, Proxmox SSH evidence and Herdr App on Windows

Source: operator goal text in the current session. Control plane stays in `context-window-supervision-175`; no live host mutation, publication, push, PR or merge is authorized by this document.
Status: active; evidence compiled from repository files and read-only commands.

## Specs

1. **S1 - Operator objective**
   > Resime cointiket non vloccanti e dirnierca e dimepoxmxoe di sah ecceetra e di herd app test su windows

2. **S2 - Preserve full scope**
   > Preserve the full objective. Do not redefine success as narrower, safer, smaller, more compatible, or easier to test.

3. **S3 - Authoritative evidence**
   > Treat current worktree, command output, tests, runtime behavior, PR state, rendered artifacts, and external state as authoritative.

## Tasks

- T1 [S1-S3] Resolve the garbled objective from repository evidence; route: master read-only; commit: docs/resume-nonblocking-research pending.
- T2 [S1-S3] Compile non-blocking ticket and research status; route: master documentation; commit: docs/resume-nonblocking-research pending.
- T3 [S1-S3] Record Proxmox/SSH demonstration evidence without exposing secrets; route: master documentation; commit: docs/resume-nonblocking-research pending.
- T4 [S1-S3] Run Herdr App read-only validation on Windows and record PASS/BLOCKED/NOT RUN; route: master read-only; commit: docs/resume-nonblocking-research pending.
- T5 [S1-S3] Audit commands, gates and unverified items; route: master report; commit: docs/resume-nonblocking-research pending.

## Log

- L1: "Resime cointiket non vloccanti e dirnierca e dimepoxmxoe di sah ecceetra e di herd app test su windows".
- L2: Read-only explorer ranked interpretations: strongest is a ticket-map recap covering non-blocking tickets, research, Proxmox routing and continued development (`odd/tasks/ticket-map-20261129.md:37,47-51`); second is Windows validation/test (`odd/tasks/context-window-role-delegation.md:23-25`); Proxmox/PBS/SSH evidence is already recorded in `odd/tasks/pbs-install-verification-20261126.md:1-23` and the ticket map. Literal garbled terms have no tracked matches; `sah` is treated as SSH only because it co-occurs with Proxmox and Windows SSH guidance.
- L3: Live GitHub state at compilation: open issues #90, #111, #112, #114, #126, #130, #131, #133 and #134; no open PRs. Local runtime `pi --version` = `1.6.0`. Local TaskView ports 11725 and 11888 are listening.
- L4: Windows read-only validation over the dedicated key/temporary known-hosts file: `whoami` = `desktop-05fh7vp\ema-pc`, `hostname` = `DESKTOP-05FH7VP`, `herdr.exe --version` = `herdr 0.9.5`, `herdr-core.exe --version` = `hc 0.1.22`, `herdr session list --json` = one default session with `running=false`, `herdr-core server status` = live core id `180f192b1f7a4db909455ce87bd73758`, pid `26252`, version `0.1.22`, uptime `17342416` ms. Processes: `herdr-app` pid `8428`, two `herdr-core` pids `26252` and `30292`, all with empty `MainWindowTitle`. `herdr agent list --json` returned a usage error on Windows and is NOT VERIFIED there. No screenshot, click, restart, kill, config change or host mutation was performed.

- L5: Reconciled with live GitHub: `gh issue view 114 --repo darkrei08/pi-herdr-orchestration --json number,state` reports `114 CLOSED` after isolated Pi 1.7.0 compatibility evidence; `gh issue view 110` reports `110 CLOSED`. L3 is a historical snapshot at compilation. Current open issues are #90, #111, #112, #126, #130, #131, #133 and #134; no open PRs. #90 remains open until its children close.

## Interpretation

The objective is treated as a request to resume non-blocking tickets and research, include Proxmox/SSH demonstration evidence, and test Herdr App on Windows. This is not a claim that the garbled words have literal repository matches; it follows the only source-backed interpretation available.

## Non-blocking ticket and research status

Closed with evidence in this campaign: #110 local-only TaskView validation, #113 read-only Windows host validation, #127 npm route verification, #128 attribution, #129 README presentation, #136 isolated Herdr core/session validation, #137 PVE read-only planning.

Still open and externally gated:

- #111: provider URLs and one master token per enabled provider.
- #112: Herdr App migration target and explicit migration approval; local and Windows read-only inventory evidence added here, migration itself not authorized.
- #126: official store target and credentials.
- #130: per-channel and final-copy approval; no send is authorized.
- #131: official-site repository, path and deployment approval.
- #133: absolute `TASKVIEW_STACK_DIR`.
- #134: named sessions, users, runtime, cwd, roles and approval.
- #90: map remains open while its child gates remain open.

## Proxmox and SSH demonstration evidence

- Proxmox/PBS: `odd/tasks/pbs-install-verification-20261126.md` records read-only verification, NFS datastore `pbs-nfs` active and `vzdump 132 --storage pbs-nfs --mode snapshot --compress zstd` exit 0 with `TASK OK`. No credential or token value is reproduced.
- Proxmox routing: `odd/tasks/ticket-map-20261129.md:86-90` maps #59, #63, #64 and #137 to `darkrei08/proxmox-remote-operations-playbook`; injected issues #2-#5 exist there and issue #1 about private identifiers remains separate.
- Windows SSH: #113 comment `7256450230` and fresh verification establish authorized host/user/scope/backup and read-only SSH exit 0. Herdr App Windows evidence is in L4.
- No new Proxmox host command was executed while compiling this report; the listed evidence is prior authoritative repository evidence.

## Herdr App Windows matrix

| Check | Result | Evidence |
| --- | --- | --- |
| SSH identity | PASS | `desktop-05fh7vp\ema-pc`, host `DESKTOP-05FH7VP`, exit 0 |
| `herdr.exe` presence | PASS | WinGet path reported by `Get-Command` |
| `herdr.exe --version` | PASS | `herdr 0.9.5` |
| `herdr-core.exe --version` | PASS | `hc 0.1.22` |
| Herdr processes | OBSERVED | `herdr-app` 8428, `herdr-core` 26252 and 30292 |
| Session list | PASS | one default session, `running=false` |
| Core status | PASS | live, pid 26252, version 0.1.22, uptime 17342416 ms |
| Agent list on Windows | NOT RUN | `herdr agent list --json` returned usage error |
| Screenshots and clicks | BLOCKED | no explicit screenshot/click scope in this objective |
| Host mutation | NOT RUN | no restart, kill, config change, install or destructive action |

## Commands used

- `git status --short --branch`
- `gh issue list --repo darkrei08/pi-herdr-orchestration --state open --limit 100 --json number,title --jq ...`
- `gh pr list --repo darkrei08/pi-herdr-orchestration --state open --limit 100 --json number,title --jq ...`
- `pi --version`
- `grep -E '00000000:2E70|00000000:2DCD' /proc/net/tcp`
- `ssh -i /tmp/windows-desktop-ed25519 -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=10 -o UserKnownHostsFile=/tmp/ticket-113-known_hosts -o StrictHostKeyChecking=yes Ema-pc@desktop-05fh7vp.tail624b7.ts.net 'powershell -NoProfile -Command ...'`

## Unverified

- Literal meaning of the garbled words; interpretation is source-ranked, not confirmed by the operator in this document.
- Live provider activation, official store submission, official-site deployment, Pi 1.7 runtime, TaskView external stack and concurrent Lead rehearsal remain blocked by their external gates.
- Windows screenshots, click automation and normal-TUI interaction are NOT RUN.
- `herdr agent list --json` on Windows is NOT VERIFIED because the installed CLI rejected the command form.
