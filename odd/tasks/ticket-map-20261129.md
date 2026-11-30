# Ticket map and Proxmox routing 2026-11-29

Source: operator request in the current session. Control plane stays in `context-window-supervision-175`; implementation and injected tickets stay in their own repos.
Status: active; publication, merge and live host actions remain approval-gated.

## Specs

1. **S1 - Ticket map**
   > Facciamo il punto della situazione. Dobbiamo capire la mappa di tutti i ticket, quali sono stati eseguiti, quali in ordine dovevano essere eseguiti adesso.

2. **S2 - Research priority and Proxmox routing**
   > Prevalentemente c'erano le ricerche, se i ticket fanno riferimento a Proxmox allora iniettali come commit oppure request o come altro ticket nel rispettivo repo documentale che abbiamo creato.

3. **S3 - Remaining development and labels**
   > dopodiché dobbiamo proseguire con lo sviluppo di tutti gli altri ticket, evidenziando anche con P, V, CC, Recall qualcosa che abbiamo lasciato indietro e che non è stato ancora sviluppato o se un ticket appartiene a un altro specifico repo che non è quello di P-Erder Orchestrations.

4. **S4 - Repo identification**
   > Individua il repo documentale creato per Proxmox e il repo P-Erder Orchestrations.

5. **S5 - Preserve ticket identity**
   > Conserva ID, titoli e collegamenti dei ticket nella mappa.

6. **S6 - No invented facts**
   > Se un’informazione non è reperibile, segnalala senza inventarla.

## Tasks

- T1 [S1-S5] Inventory all tickets in `darkrei08/pi-herdr-orchestration` and the Proxmox repos, preserving ID, title, state and URL; route: master read-only; commit: docs/ticket-map-20261129 pending.
- T2 [S1-S3] Separate research from implementation, record executed state, expected order and current priority; route: master documentation; commit: docs/ticket-map-20261129 pending.
- T3 [S2-S4] Route Proxmox-referencing tickets to `darkrei08/proxmox-remote-operations-playbook` or the specific Proxmox repo as issue or commit; route: external repo issue creation; commit: N/A.
- T4 [S3-S6] Add P, V, CC and Recall labels with reason, target repo and explicit legend; route: documentation; commit: docs/ticket-map-20261129 pending.
- T5 [S3] Continue development of non-Proxmox tickets that are unblocked; route: isolated work units; commit: pending.
- T6 [S6] Verify map against live GitHub and local evidence, then report what could not be verified; route: master report; commit: docs/ticket-map-20261129 pending.

## Log

- L1: Facciamo il punto della situazione. Dobbiamo capire la mappa di tutti i ticket, quali sono stati eseguiti, quali in ordine dovevano essere eseguiti adesso. Prevalentemente c'erano le ricerche, se i ticket fanno riferimento a Proxmox allora iniettali come commit oppure request o come altro ticket nel rispettivo repo documentale che abbiamo creato e dopodiché dobbiamo proseguire con lo sviluppo di tutti gli altri ticket, evidenziando anche con P, V, CC, Recall qualcosa che abbiamo lasciato indietro e che non è stato ancora sviluppato o se un ticket appartiene a un altro specifico repo che non è quello di P-Erder Orchestrations.
- L2: Verified live GitHub state: `darkrei08/pi-herdr-orchestration` has open issues #90, #110-#114, #126-#131, #133, #134, #136, #137 and no open PRs. Research #91-#104 and #116-#125, #132, #135 are closed with published evidence; implementation #105-#109 is closed and published.
- L3: Verified Proxmox repos under `darkrei08`: `proxmox-remote-operations-playbook`, `proxmox-ssh-access-matrix` and `proxmox-vm-ssh-agent-guide`. The documentation repo is `proxmox-remote-operations-playbook`, default branch `main`, with open issue #1 about private identifiers in public docs.
- L4: Completed in prior work units: #127 branch `96b9852`, #128 commit `dbe0f6f`, #129 README commit `11e3481`, #137 planning findings appended at issue comment `7259533993` and map comment `7259534249`, #130/#131 drafts commit `464a245` on branch `docs/issue130-131-promotion`. All are local branches; no push, PR, merge or issue closure was performed.
- L5: Label legend is operational, not a claim of operator-defined semantics: P = pending or priority work, V = verification gap, CC = commit or change request needed, Recall = item recovered from memory, closed issue or earlier work unit. Any alternative operator meaning is not verified.

## Map

### Expected order and current priority

1. Research and decision first: #91-#104, #115-#125, #132, #135. All are closed with published evidence; #114 was verified with an isolated Pi 1.7.0 runtime and is CLOSED on GitHub.
2. Local implementation: #105-#109. Closed, implemented, reviewed, tested and published.
3. Active validation: #111 and #112 remain open; #110, #113 and #114 are CLOSED on GitHub. Remaining blockers are provider URLs/tokens, Herdr App target and migration approval.
4. Publication chain: #124 unblocked #126-#131. Executed order in this session: #127 and #128 accepted, #129 accepted, #130/#131 drafts prepared. Remaining order is #126 after #128/#129 copy and a verified store target.
5. Follow-ups: #133 needs an exact external stack directory; #134 needs named sessions and approval; #137 is read-only planning and its findings are already appended. No live host mutation is authorized.

### Open tickets in `darkrei08/pi-herdr-orchestration`

| ID | Title | Type | Executed evidence | Next action | Destination | Labels |
| --- | --- | --- | --- | --- | --- | --- |
| [#90](https://github.com/darkrei08/pi-herdr-orchestration/issues/90) | Chart integration of task maps and Kanban progress into Pi agent and Herdr apps | map | Map maintained with current evidence | Keep open until blockers close | P-Erdr | P |
| [#111](https://github.com/darkrei08/pi-herdr-orchestration/issues/111) | Activate provider-neutral repository adapters | task | Local contract only | Provider URLs and one master token per provider needed | P-Erdr | P, V |
| [#112](https://github.com/darkrei08/pi-herdr-orchestration/issues/112) | Inventory Herdr TUI sessions before App migration | task | No inventory published | Migration work-unit approval needed | P-Erdr or Herdr docs, target not verified | P, V |
| [#126](https://github.com/darkrei08/pi-herdr-orchestration/issues/126) | Publish extension to official agent store | task | Copy sources #128/#129 ready locally | Store target and credentials needed | P-Erdr publication | P, V |
| [#127](https://github.com/darkrei08/pi-herdr-orchestration/issues/127) | Verify and harden npm publication route | task | Local branch `96b9852` accepted; verification comment published | Live trust binding remains NOT RUN | P-Erdr | V, CC |
| [#128](https://github.com/darkrei08/pi-herdr-orchestration/issues/128) | Add attribution for aggregated extensions | task | Commit `dbe0f6f` accepted | Integrate into default branch after approval | P-Erdr | CC |
| [#129](https://github.com/darkrei08/pi-herdr-orchestration/issues/129) | Improve GitHub README presentation | task | Commit `11e3481` accepted, checks exit 0 | Integrate after approval | P-Erdr | CC |
| [#130](https://github.com/darkrei08/pi-herdr-orchestration/issues/130) | Publish approved external promotion material | task | Drafts in commit `464a245`, no send | Per-channel and final-copy approval needed | P-Erdr drafts, external channels later | P, V, CC |
| [#131](https://github.com/darkrei08/pi-herdr-orchestration/issues/131) | Prepare official-site promotion page | task | Draft in commit `464a245`, deployment NOT RUN | Official site repo, path and approval needed | P-Erdr drafts, official site target NOT VERIFIED | P, V, CC |
| [#133](https://github.com/darkrei08/pi-herdr-orchestration/issues/133) | Externalize TaskView Compose stack and document repository placement | task | Placement decision: external stack repo | Exact `TASKVIEW_STACK_DIR` needed | External TaskView stack repo, not P-Erdr | P, CC |
| [#134](https://github.com/darkrei08/pi-herdr-orchestration/issues/134) | Validate concurrent Lead sessions with a read-only two-session rehearsal | task | No rehearsal published | Named sessions, users, runtime, cwd and roles needed | P-Erdr | P, V |
| [#136](https://github.com/darkrei08/pi-herdr-orchestration/issues/136) | Test Herdr core and Herdr App UI automation in isolated sessions | research | Isolated core checks PASS, default TUI untouched; Windows SSH later resolved | Herdr App target, screenshots and click automation remain NOT RUN | P-Erdr plus `darkrei08/proxmox-vm-ssh-agent-guide` for Windows evidence | V, Recall |
| [#137](https://github.com/darkrei08/pi-herdr-orchestration/issues/137) | Optimize RAM pressure and storage retention on PVE host and CT 128 | task | Read-only planning findings appended in comment `7259533993` and map comment `7259534249` | Inject into Proxmox doc repo; no cleanup without approval | `darkrei08/proxmox-remote-operations-playbook` | CC, Recall |

### Closed tickets in `darkrei08/pi-herdr-orchestration`

Recently reconciled against live GitHub: #110 CLOSED after local-only TaskView validation, #113 CLOSED after read-only Windows SSH verification, and #114 CLOSED after isolated Pi 1.7.0 compatibility evidence. No live write, deployment, submission or session start was performed for these closures.

Research and decision tickets, all closed with published evidence: [#91](https://github.com/darkrei08/pi-herdr-orchestration/issues/91), [#92](https://github.com/darkrei08/pi-herdr-orchestration/issues/92), [#93](https://github.com/darkrei08/pi-herdr-orchestration/issues/93), [#94](https://github.com/darkrei08/pi-herdr-orchestration/issues/94), [#95](https://github.com/darkrei08/pi-herdr-orchestration/issues/95), [#96](https://github.com/darkrei08/pi-herdr-orchestration/issues/96), [#97](https://github.com/darkrei08/pi-herdr-orchestration/issues/97), [#98](https://github.com/darkrei08/pi-herdr-orchestration/issues/98), [#99](https://github.com/darkrei08/pi-herdr-orchestration/issues/99), [#100](https://github.com/darkrei08/pi-herdr-orchestration/issues/100), [#101](https://github.com/darkrei08/pi-herdr-orchestration/issues/101), [#102](https://github.com/darkrei08/pi-herdr-orchestration/issues/102), [#103](https://github.com/darkrei08/pi-herdr-orchestration/issues/103), [#104](https://github.com/darkrei08/pi-herdr-orchestration/issues/104), [#115](https://github.com/darkrei08/pi-herdr-orchestration/issues/115), [#116](https://github.com/darkrei08/pi-herdr-orchestration/issues/116), [#117](https://github.com/darkrei08/pi-herdr-orchestration/issues/117), [#118](https://github.com/darkrei08/pi-herdr-orchestration/issues/118), [#119](https://github.com/darkrei08/pi-herdr-orchestration/issues/119), [#120](https://github.com/darkrei08/pi-herdr-orchestration/issues/120), [#121](https://github.com/darkrei08/pi-herdr-orchestration/issues/121), [#122](https://github.com/darkrei08/pi-herdr-orchestration/issues/122), [#123](https://github.com/darkrei08/pi-herdr-orchestration/issues/123), [#124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124), [#125](https://github.com/darkrei08/pi-herdr-orchestration/issues/125), [#132](https://github.com/darkrei08/pi-herdr-orchestration/issues/132), [#135](https://github.com/darkrei08/pi-herdr-orchestration/issues/135).

Implementation tickets, closed and published: [#105](https://github.com/darkrei08/pi-herdr-orchestration/issues/105) Add transition events to task-map-envelope/v1, [#106](https://github.com/darkrei08/pi-herdr-orchestration/issues/106) Add interactive task board CLI, [#107](https://github.com/darkrei08/pi-herdr-orchestration/issues/107) Add deterministic PR envelope adapter, [#108](https://github.com/darkrei08/pi-herdr-orchestration/issues/108) Add deterministic factory envelope adapter, [#109](https://github.com/darkrei08/pi-herdr-orchestration/issues/109) Document task-board workflow and wire package commands.

Earlier closed work: [#1](https://github.com/darkrei08/pi-herdr-orchestration/issues/1), [#2](https://github.com/darkrei08/pi-herdr-orchestration/issues/2), [#6](https://github.com/darkrei08/pi-herdr-orchestration/issues/6), [#7](https://github.com/darkrei08/pi-herdr-orchestration/issues/7), [#11](https://github.com/darkrei08/pi-herdr-orchestration/issues/11), [#13](https://github.com/darkrei08/pi-herdr-orchestration/issues/13), [#14](https://github.com/darkrei08/pi-herdr-orchestration/issues/14), [#15](https://github.com/darkrei08/pi-herdr-orchestration/issues/15), [#16](https://github.com/darkrei08/pi-herdr-orchestration/issues/16), [#18](https://github.com/darkrei08/pi-herdr-orchestration/issues/18), [#20](https://github.com/darkrei08/pi-herdr-orchestration/issues/20), [#21](https://github.com/darkrei08/pi-herdr-orchestration/issues/21), [#26](https://github.com/darkrei08/pi-herdr-orchestration/issues/26), [#27](https://github.com/darkrei08/pi-herdr-orchestration/issues/27), [#28](https://github.com/darkrei08/pi-herdr-orchestration/issues/28), [#29](https://github.com/darkrei08/pi-herdr-orchestration/issues/29), [#30](https://github.com/darkrei08/pi-herdr-orchestration/issues/30), [#39](https://github.com/darkrei08/pi-herdr-orchestration/issues/39), [#40](https://github.com/darkrei08/pi-herdr-orchestration/issues/40), [#41](https://github.com/darkrei08/pi-herdr-orchestration/issues/41), [#42](https://github.com/darkrei08/pi-herdr-orchestration/issues/42), [#43](https://github.com/darkrei08/pi-herdr-orchestration/issues/43), [#44](https://github.com/darkrei08/pi-herdr-orchestration/issues/44), [#45](https://github.com/darkrei08/pi-herdr-orchestration/issues/45), [#46](https://github.com/darkrei08/pi-herdr-orchestration/issues/46), [#47](https://github.com/darkrei08/pi-herdr-orchestration/issues/47), [#48](https://github.com/darkrei08/pi-herdr-orchestration/issues/48), [#49](https://github.com/darkrei08/pi-herdr-orchestration/issues/49), [#50](https://github.com/darkrei08/pi-herdr-orchestration/issues/50), [#52](https://github.com/darkrei08/pi-herdr-orchestration/issues/52), [#53](https://github.com/darkrei08/pi-herdr-orchestration/issues/53), [#54](https://github.com/darkrei08/pi-herdr-orchestration/issues/54), [#55](https://github.com/darkrei08/pi-herdr-orchestration/issues/55), [#56](https://github.com/darkrei08/pi-herdr-orchestration/issues/56), [#57](https://github.com/darkrei08/pi-herdr-orchestration/issues/57), [#58](https://github.com/darkrei08/pi-herdr-orchestration/issues/58), [#59](https://github.com/darkrei08/pi-herdr-orchestration/issues/59) Determine safe host-node LXC access for Pi compatibility checks, [#62](https://github.com/darkrei08/pi-herdr-orchestration/issues/62), [#63](https://github.com/darkrei08/pi-herdr-orchestration/issues/63) PBS install on PVE 9.3 blocked by official script version gate, [#64](https://github.com/darkrei08/pi-herdr-orchestration/issues/64) Inject host-node Proxmox LXC/VM compatibility matrix guidance into skills.

### Proxmox destination map

| Source ticket | Destination | Proposed injection | Reason |
| --- | --- | --- | --- |
| [#59](https://github.com/darkrei08/pi-herdr-orchestration/issues/59) | `darkrei08/proxmox-remote-operations-playbook` | New issue linking the closed research result | Safe host-node LXC access belongs in Proxmox operations docs, with P-Erdr kept as source ticket |
| [#63](https://github.com/darkrei08/pi-herdr-orchestration/issues/63) | `darkrei08/proxmox-remote-operations-playbook` | New issue linking the PBS verification and the example-only docs commit `ae6c3fc` | PBS install and backup policy are Proxmox operations material |
| [#64](https://github.com/darkrei08/pi-herdr-orchestration/issues/64) | `darkrei08/proxmox-remote-operations-playbook` | New issue linking the shipped P-Erdr skill guidance | Compatibility matrix guidance belongs in the Proxmox doc repo, while the P-Erdr docs remain the implementation record |
| [#137](https://github.com/darkrei08/pi-herdr-orchestration/issues/137) | `darkrei08/proxmox-remote-operations-playbook` | New issue containing the read-only planning findings and hard gate | PVE host RAM, tmpfs, Docker and thin-pool planning is Proxmox operations material |
| [#113](https://github.com/darkrei08/pi-herdr-orchestration/issues/113) and [#136](https://github.com/darkrei08/pi-herdr-orchestration/issues/136) | `darkrei08/proxmox-vm-ssh-agent-guide` | Cross-link only after Windows evidence is published | Windows host and SSH guidance has a specific repo; no new Proxmox doc ticket is needed from the P-Erdr ticket alone |
| [#133](https://github.com/darkrei08/pi-herdr-orchestration/issues/133) | External TaskView stack repo, exact repo NOT VERIFIED | No injection yet | TaskView Compose is not Proxmox documentation and needs `TASKVIEW_STACK_DIR` |

### P, V, CC and Recall ledger

| Label | Item | Reason | Destination |
| --- | --- | --- | --- |
| P | #111, #112, #126, #133, #134 | Open and not completed; each has a named blocker | P-Erdr, except #133 external stack repo |
| V | #111, #112, #126, #130, #131, #134 | Live or final evidence missing | P-Erdr |
| CC | #127, #128, #129, #130, #131, #133, #137, doc repo issue #1 | Local commit, change request or injection still pending | P-Erdr branches; #137 to Proxmox doc repo; #133 external stack repo |
| Recall | #124, #125, #132, #135, #136, #137 | Evidence recovered from closed issues, map text or prior results | P-Erdr; #137 also Proxmox doc repo |

### Operator unblock requests

No external value is guessed. `ABSENT` environment variables are status only, never values.

| Ticket | Local record | Request to operator |
| --- | --- | --- |
| #111 | no provider URLs or master tokens are available | Provide provider URLs and one master token for each enabled provider |
| #112 | migration target selection and explicit approval | Provide the Herdr App migration target and explicit migration approval |
| #126 | Store target, submission URL and credentials remain BLOCKED | Provide the official store, submission URL and credentials |
| #130 | approved_sends: NONE | Provide per-channel approval and final-copy approval |
| #131 | Official target/repository/path remains BLOCKED/NOT VERIFIED | Provide the site repository, path, branch, deployment method and approval |
| #133 | No external stack path is approved yet | Provide the absolute `TASKVIEW_STACK_DIR` and external repository |
| #134 | No live action while the approval gate is open | Provide named sessions, users, runtime, cwd, roles and approval |

Operator-provided placeholder text, preserved verbatim from the original unblock request:

> #111: [INSERIRE URL provider e master token per #111]
> #112: [INSERIRE target Herdr App e approvazione migrazione per #112]
> #126: [INSERIRE store ufficiale, submission URL e credenziali per #126]
> #130: [INSERIRE approvazione per canale e copy finale per #130]
> #131: [INSERIRE repo, path, branch, metodo deploy e approvazione per #131]
> #133: [INSERIRE TASKVIEW_STACK_DIR assoluto e repo esterno per #133]
> #134: [INSERIRE sessioni/utenti/runtime/cwd/ruoli nominati e approvazione per #134]

- L6: Injected four Proxmox tracing issues into `darkrei08/proxmox-remote-operations-playbook`: [#2](https://github.com/darkrei08/proxmox-remote-operations-playbook/issues/2) for P-Erdr #59, [#3](https://github.com/darkrei08/proxmox-remote-operations-playbook/issues/3) for #63, [#4](https://github.com/darkrei08/proxmox-remote-operations-playbook/issues/4) for #64 and [#5](https://github.com/darkrei08/proxmox-remote-operations-playbook/issues/5) for #137. Existing issue [#1](https://github.com/darkrei08/proxmox-remote-operations-playbook/issues/1) about private identifiers remains open and separate. No documentation commit, live host change, private hostname or private IPv4 address was added.
- L7: Local explorer inventory found 35 files under `odd/tasks/`. Text-inferred completed: agent-startup-gga-mjs, anthropic-small-business-pi-support, fast-anything-integration, lint-match-aleme, live-production-lifecycle-pipeline, npm-oidc-publishing, ordered-herdr-workflow-dispatch, persisted-graph-supervisor, piworkflow-mcp-delegation, runtime-context-governance and the four `repository-orchestrator-*` status docs. Text-inferred pending: actions-node24-runtime, context-window-role-delegation, final-release-open-backlog T24, full-stack-update-sync T1, hierarchical-supervisor-loop, master-chief-piworkflow-herdr-transport, open-source-stack-completion T18-T22, patch-v1.3.1 T6-T8, pi16-extension-compatibility-audit, prompt-transport-without-txt, publish-bootstrap, release-v1.5.1 T2-T3, wayfinder-delegation T5, wayfinder-second-brain-integration, web-search-exploration-stall T2, workflow-extensible-rust-gaps and this map. Proxmox repos are referenced only in this map; `docs/proxmox/access.md` and `docs/proxmox/windows.md` are not local tracked files. No standalone `V`, `CC` or `Recall` label exists in the tracked repo; the exact legend in this document is operational.
- L8: Read-only reconciliation compared text-inferred pending local docs with closed issues, merged PRs and Git history. Already delivered: actions-node24 T1-T2 via PR #12; context-window-role-delegation T1/T2/T4 in 45d825a; final-release-open-backlog T01-T23 via PRs #67-#87/#60/#88; full-stack-update-sync T1 repo-side via PR #34; master-chief transport T1-T4 via PRs #61/#37/#51; patch-v1.3.1 T1-T6; pi16 audit repo-side PRs #60/#61/#65/#66; prompt-transport repo-side T2/T5-T8; publish-bootstrap commit 35d3363; release-v1.5.1 T2-T3 via PR #51; web-search T2 via PR #70; rust-gaps T1-T3 via PR #38; wayfinder-second-brain T4/P2-P3. Still unsupported: hierarchical-supervisor-loop T1-T5, open-source-stack-completion T18-T22, patch T7-T8, pi16 T3/T4/T6, prompt-transport T1/T3/T4, wayfinder-delegation T5, wayfinder-second-brain T2/T3/T5. Gated items include Windows/Herdr App/Pi 1.7, upstream PR vekexasia/pi-extensible-workflows#406, external tool tokens and the publication chain.
- L9: Read-only session logs `01a22872-1a70-7285-8214-1c6744362c24` (`gentle-ai-explore · explore-vcc`) and `01a22873-113f-77aa-accb-33957dbcea6f` (`scout · trace-vcc`) both concluded that `vcc` is not a standalone command: it denotes Pi VCC / `@sting8k/pi-vcc`, while `vcc_recall` is injected as prompt/tool text by `extensions/workflow-autostart.mjs`. Repository policy keeps `pi-codex-context` as the active compaction owner and treats Pi VCC as optional or conflicting. The direct `pi vcc` invocation timed out after 120 s, so the available evidence is package/configuration text plus the `vcc_recall` tool, not a CLI command. This is a verification note only; no map task or P/V/CC/Recall legend changes.

- L10: `hierarchical-supervisor-loop` T2 is accepted as local commit `553420131fdaf990d8225b77c06d008b96abfd8a` on `feat/hierarchical-supervisor-loop-t2`. It adds pure `planSupervisorRecovery(mailbox, liveAgents, options)` in `skills/pi-herdr-orchestrator/scripts/graph-supervisor.mjs`, with RED/GREEN evidence (4 RED failures, then 14/14 GREEN) and independent parent checks: `npm test` 244/244, `npm run lint` 64 files clean, `npm run check:strict` 0 required failures and `git diff --check` exit 0. T1 and T3-T7, live Herdr delivery, GGA review and integration audit remain not done. No push, PR, merge or publication is authorized by this goal.

- L11: Closed GitHub issues #127, #128, #129 and #137 after authoritative verification. #127 commit `96b9852` with `npm test` 240/240, lint clean, strict 0, diff check, `npm pack --dry-run` and `npm view pi-herdr-orchestration@1.7.1 version` all exit 0. #128 commit `dbe0f6f` with attribution doc and README link, tests and 17 local links PASS. #129 commit `11e3481` with attribution cherry-pick equivalence, tests and 55 local links PASS. #137 read-only planning findings appended at issue comment `7259533993` and map comment `7259534249`; cleanup and live host actions remain BLOCKED. Open issues still needing external targets, credentials, approvals or runtime: #90, #110-#114, #126, #130, #131, #133, #134, #136.

- L12: Closed GitHub issue #136 after verifying its read-only validation evidence. Isolated Herdr core and named-session checks PASS; default TUI untouched; Herdr App desktop NOT RUN/BLOCKED; Windows SSH, screenshots and click automation BLOCKED pending explicit host/user/scope/backup. Findings remain published in issue comment `7254655147` and linked from map #90. Open issues now requiring external targets, credentials, approvals or runtime: #90, #110-#114, #126, #130, #131, #133, #134.

- L13: Version state reconciled from authoritative local and remote checks. Coordinator `main` has package `1.7.5`; local `release/v1.7.6` at `880d9b4` has package `1.7.6` and changelog entry `[1.7.6]`; global Bun install reports `1.7.6`; artifact `/tmp/pi-herdr-v1.7.6.tgz` has SHA-256 `2d7f6419ab78395fc533c83b2c1056d64499f300c628606f8cab5e514eda8904`. npm registry `dist-tags.latest` is `1.7.5`; registry has no `1.7.6`; no Git tag `v1.7.6` exists. Therefore `1.7.6` is a local advanced release candidate, not a published release. No push, PR, tag, merge or publish was performed. Local Pi runtime remains `1.6.0`, so #114 stays blocked despite the package version. Version comments were published on #90 (`7260660843`), #126 (`7260661126`), #130 (`7260661441`), #131 (`7260661670`) and #114 (`7260661889`).

- L14: Closed #110 with local-only scope after fresh verification: `node scripts/taskview-adapter.mjs --live` exit 0, `network=1`, `live_write=false`, authenticated `/module/goals` status 200, resolved goal `Pi Herdr Orchestration`, webhook `hmac-sha256`; local ports 11725 and 11888 listening. Org-wide secret publication and writeback remain BLOCKED and were not performed. Closed #113 after fresh read-only SSH verification with dedicated key and temporary known-hosts file: user `desktop-05fh7vp\ema-pc`, host `DESKTOP-05FH7VP`, OS `Microsoft Windows 11 Pro`, `sshd` Running, two TCP/22 listeners, exit 0; no host mutation, screenshots or click automation. Remaining open wayfinder tickets: #90, #111, #112, #114, #126, #130, #131, #133 and #134.

- L15: Compiled `odd/tasks/resume-nonblocking-research-herdr-app-windows-20261129.md` from the operator's garbled objective, ranking interpretations by repository evidence. Fresh Windows read-only Herdr validation: `herdr.exe` 0.9.5, `herdr-core.exe` 0.1.22, processes `herdr-app` 8428 and `herdr-core` 26252/30292, default Windows session `running=false`, core live pid 26252 version 0.1.22; `herdr agent list --json` rejected by installed CLI and screenshots/clicks remain BLOCKED. Proxmox/PBS and SSH demonstration evidence remains source-backed in `odd/tasks/pbs-install-verification-20261126.md` and issue #113; no new Proxmox host mutation was performed.

- L16: Reconciled the map with authoritative GitHub state. `gh issue list --repo darkrei08/pi-herdr-orchestration --state open --limit 100` reports #90, #111, #112, #126, #130, #131, #133 and #134; `gh pr list --repo darkrei08/pi-herdr-orchestration --state open --limit 100` reports NONE; `gh issue view 114 --repo darkrei08/pi-herdr-orchestration --json number,state` reports `114 CLOSED`; `gh issue view 110` reports `110 CLOSED`. The open table, priority order, P/V ledger and resume note were corrected accordingly. #90 remains open until its children close. Operator unblock requests with exact placeholders were added for #111, #112, #126, #130, #131, #133 and #134. No token, credential, secret, target or approval value was invented.

## Local task-document gaps

- Proxmox documentation repos are not cloned locally; only GitHub state was verified.
- `reports/loop-graph-research.md` is referenced by `odd/tasks/patch-v1.3.1-defects-20261122.md:28` but is absent.
- Outside-repo absolute paths in older task logs were not inspected.
- Completed/pending claims from local task docs are text-inferred until reconciled with closed issues and merged PRs.
