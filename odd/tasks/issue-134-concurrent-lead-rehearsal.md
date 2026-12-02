# Issue #134: Concurrent Lead rehearsal evidence

Date: 2026-12-02
Repository: `darkrei08/pi-herdr-orchestration`
Issue: #134
Branch: `ticket/134-two-session-rehearsal`
Worktree: `/root/.herdr/worktrees/pi-herdr-orchestration/t134`
Baseline at preflight: `1cf6eb01ef36fd380e0aeef08c7d128fa859a566`

## Result

The two-session rehearsal was **NOT RUN**. The issue has no recorded operator approval, and its body says no live action is allowed while the approval gate is open. The task instructions also forbid starting additional Herdr sessions. One existing named session was observed in the target worktree; no second named session was started or observed there.

This document records the read-only preflight and the exact boundary between observed evidence and unrun work. No branch, worktree, session, pane, provider, peer-message, Manager, or TaskView write operation was requested or performed as part of the rehearsal.

## Approval gate

Command:

```sh
gh issue view 134 --json number,title,body,labels,state,url
```

Exit code: `0`.

Observed relevant issue text:

> Require an operator approval that names exact sessions, users, Pi runtime, cwd/worktrees, roles and permitted operations before any live step.
>
> No live action while the approval gate is open.
>
> No session, branch, worktree, provider or TaskView mutation is authorized by this ticket.

Command:

```sh
gh issue view 134 --comments --json comments
```

Exit code: `0`.

Observed output:

```json
{"comments":[]}
```

No approval comment was present. The non-JSON command `gh issue view 134` was also attempted and exited `1` because GitHub returned the Projects classic deprecation notice; the JSON form above is the successful issue read.

## Preflight identity and repository state

Command:

```sh
printf "PWD=%s\\nPI_SESSION_ID=%s\\nPI_AGENT_NAME=%s\\nHERDR_ENV=%s\\nHERDR_WORKSPACE_ID=%s\\nHERDR_TAB_ID=%s\\nHERDR_PANE_ID=%s\\nORCH_RUN=%s\\nORCH_AGENT=%s\\n" "$PWD" "${PI_SESSION_ID:-}" "${PI_AGENT_NAME:-}" "${HERDR_ENV:-}" "${HERDR_WORKSPACE_ID:-}" "${HERDR_TAB_ID:-}" "${HERDR_PANE_ID:-}" "${ORCH_RUN:-}" "${ORCH_AGENT:-}"
```

Exit code: `0`.

Observed output:

```text
PWD=/root/.herdr/worktrees/pi-herdr-orchestration/t134
PI_SESSION_ID=
PI_AGENT_NAME=
HERDR_ENV=1
HERDR_WORKSPACE_ID=wV3
HERDR_TAB_ID=wV3:t5
HERDR_PANE_ID=wV3:p7
ORCH_RUN=
ORCH_AGENT=
```

The Pi-specific environment variables were empty. Herdr caller identity was available through `HERDR_*` variables and the read-only Herdr queries below.

Command:

```sh
git status --short --branch
git rev-parse HEAD
git branch --show-current
```

Exit codes: `0`, `0`, `0`.

Observed output:

```text
## ticket/134-two-session-rehearsal
1cf6eb01ef36fd380e0aeef08c7d128fa859a566
ticket/134-two-session-rehearsal
```

Command:

```sh
git worktree list --porcelain
```

Exit code: `0`.

Observed relevant output excerpt:

```text
worktree /root/.herdr/worktrees/pi-herdr-orchestration/dev
HEAD 1cf6eb01ef36fd380e0aeef08c7d128fa859a566
branch refs/heads/dev

worktree /root/.herdr/worktrees/pi-herdr-orchestration/t134
HEAD 1cf6eb01ef36fd380e0aeef08c7d128fa859a566
branch refs/heads/ticket/134-two-session-rehearsal
```

The target worktree and the separate `dev` worktree shared the baseline HEAD. They were separate Git worktrees and branches; this is not evidence of two sessions in one worktree.

## Runtime and Herdr read-only observations

Commands:

```sh
node --version
npm --version
pi --version
herdr --version
test "${HERDR_ENV:-}" = 1
herdr status --json
herdr session list --json
```

Exit codes: all `0`.

Observed output excerpts:

```text
v22.23.4
12.2.2
1.7.0
herdr 0.9.5
```

Herdr status reported server `running: true`, client/server version `0.9.5`, and `compatible: true`. `herdr session list --json` reported:

```json
{"sessions":[
  {"default":true,"name":"default","running":true},
  {"default":false,"name":"research-ui-135","running":false}
]}
```

Command:

```sh
herdr agent list
```

Exit code: `0`.

Observed target-session record:

```json
{
  "agent":"pi",
  "agent_session":{
    "source":"herdr:pi",
    "value":"/root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-t134--/2026-12-02T12-52-04-344Z_01a236cf-e678-728f-9bd3-d379270db7c7.jsonl"
  },
  "agent_status":"working",
  "cwd":"/root/.herdr/worktrees/pi-herdr-orchestration/t134",
  "name":"i134",
  "pane_id":"wV3:p7",
  "tab_id":"wV3:t5",
  "workspace_id":"wV3",
  "tokens":{"pi_herdsman_role":"lead"}
}
```

The same listing showed one existing Pi session in the separate `dev` worktree:

```text
session: /root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-dev--/2026-12-01T16-13-37-831Z_01a23262-12a6-71ef-9a81-5243adb670eb.jsonl
cwd: /root/.herdr/worktrees/pi-herdr-orchestration/dev
pane: wV3:p4
tab: wV3:t4
status: idle
pi_herdsman_role: lead
```

It had no matching `t134` cwd and no named agent identity in the listing. It was not used as a second rehearsal session.

Commands:

```sh
herdr agent get i134
herdr agent explain i134 --json
herdr pane current --current
herdr pane process-info --current
herdr pane list --workspace "$HERDR_WORKSPACE_ID"
herdr tab list --workspace "$HERDR_WORKSPACE_ID"
herdr workspace list
```

Exit codes: all `0`.

Observed identity excerpts:

```text
agent name: i134
agent status: working
cwd: /root/.herdr/worktrees/pi-herdr-orchestration/t134
pane: wV3:p7
tab: wV3:t5
workspace: wV3
terminal: term_661a61aff5b52300
pi_herdsman_role: lead
foreground process: pi (pid 3146479)
```

`herdr agent explain i134 --json` reported `state: "working"` and `visible_blocker: false`. The pane process query reported only the current Pi process and Gentle AI telemetry process in the target cwd. The target workspace contained the current `I#134` tab and a separate `pi-hedr-orchestration-dev` tab; it did not contain a second Pi session in the target `t134` worktree.

The first attempts to add `--json` to commands that do not support it were read-only syntax failures:

```text
herdr agent list --json          EXIT_CODE=2
herdr workspace list --json      EXIT_CODE=2
herdr tab list ... --json        EXIT_CODE=2
herdr pane current ... --json    EXIT_CODE=2
```

The same operations without `--json` (or with the supported command form) passed as recorded above. The unsupported-option failures do not indicate a runtime or session failure.

## Peer discovery

Read-only operation:

```text
list_peers()
```

Observed result:

```json
{"self":{"role":"lead"},"peers":[10 eligible Lead peer records]}
```

The result listed Lead peers on other cwd/workspace locations, including a peer at `/root/.herdr/worktrees/pi-herdr-orchestration/dev`, but it did not create or message a peer. `message_peer` was not called. This is one current-session result only; no second rehearsal session produced a peer result.

## PASS / FAIL / NOT RUN matrix

| Requirement or operation | Status | Evidence or reason |
| --- | --- | --- |
| Issue approval naming sessions, users, runtime, cwd/worktrees, roles and operations | **FAIL** | No approval was present in the issue; comments were empty. |
| Read-only `git worktree list` preflight | **PASS** | Exit `0`; target and `dev` worktrees and HEADs recorded above. |
| Read-only Git status, branch and HEAD preflight | **PASS** | Clean target worktree at the ticket branch and baseline HEAD. |
| Herdr server/runtime availability | **PASS** | `HERDR_ENV=1`; `herdr status --json` exit `0`; compatible server `0.9.5`. |
| Current Pi session identity, cwd, pane and tab | **PASS** | Named `i134`, exact session path, cwd, `wV3:p7`, `wV3:t5` recorded above. |
| Current displayed Lead role | **PASS** | Herdr token and `list_peers` self record reported `lead`. This does not independently prove authority or ordinary/unassigned status. |
| Second named Pi session in the same target worktree | **NOT RUN** | Approval gate was open and task instructions forbid starting an additional Herdr session. No second matching record was observed. |
| Both sessions independently report ordinary Lead status | **NOT RUN** | Only the current session reached the role observation; the required second session was not started. |
| `list_peers` from both sessions without messaging | **NOT RUN** | Current-session discovery ran; there was no second session from which to run it. |
| No peer message | **PASS** | No `message_peer` call was made. |
| No branch or worktree creation | **PASS** | No creation command was run; preflight showed the existing target state. |
| No session restart or kill | **PASS** | No restart, stop, attach, close, or kill command was run. |
| No Manager activation | **NOT RUN** | Explicitly stopped before Manager phase. |
| No provider call during the rehearsal | **PASS** | No provider operation was attempted after the preflight boundary. The required issue read was a separate GitHub read before rehearsal. |
| No TaskView writeback | **PASS** | No TaskView or mailbox write operation was run. |
| Actual concurrent behavior | **NOT RUN** | Two-session execution was not authorized or started. |
| Evidence file | **PASS** | This file is the only requested repository change. |

## Documented model versus observation

The available repository coordination reference says:

- team use depends on the host actually supporting multiple Pi sessions and roles;
- Herdr pane and agent labels are presentation-only and do not prove authority or ownership;
- the capability fallback must not simulate concurrent execution;
- a current session may report a Lead presentation role, but a second session must be observed rather than inferred.

Observed runtime evidence supports the first part: Herdr and Pi are available, and multiple Pi sessions exist on the host. It does not validate the requested concurrent model because the only matching target-worktree session was `i134`. The existing `dev` session is a different worktree, so workspace membership is not same-worktree ownership.

The issue body cites these paths as additional model references, but they are absent from this checkout at the baseline:

```text
docs/concepts/coordination.md
docs/guides/project-orchestration.md
docs/reference/peer.md
docs/sessions.md
```

`CONTRIBUTING.md` is also absent from the checkout. The available `skills/pi-herdr-orchestrator/references/coordination.md` was used for the model comparison above. Missing cited files are a documentation gap, not evidence that the documented model is false.

## Gaps and next gate

1. Obtain and record explicit operator approval with two exact session identities, users, Pi runtime, target cwd/worktree, roles and permitted read-only operations.
2. Only after that approval, use a separate approval-gated ticket to start or attach the second named session in the same target worktree.
3. Keep Manager activation, branch/worktree creation, provider writes, restart/kill, peer messages and TaskView writeback outside this rehearsal.

No claim is made here about concurrent Lead behavior, ordinary/unassigned authorization, Manager behavior, or writeback safety. Those items remain **NOT RUN**.
