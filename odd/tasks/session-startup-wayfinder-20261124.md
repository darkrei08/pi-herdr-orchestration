Feature: session-startup-wayfinder-20261124
Scope: pi-herdr-orchestration startup registration, capability preflight, and Wayfinder follow-up evidence.
Status: verification complete in the parent working tree; delivery remains uncommitted.

## Specs

- S1: "Cinsono delgi erorori di esecuzione ed avvio delle nuove sessioni oibagnet non si avviano riovlvi e compeleta e risolvink task della mappa wayfinder"
- S2: "Risolvi gli errori di esecuzione e di avvio delle nuove sessioni oibagnet."
- S3: "Completa e risolvi i task della mappa wayfinder."
- S4: "Prima delle modifiche, esamina il codice relativo all’esecuzione e all’avvio delle sessioni oibagnet."
- S5: "Individua i task aperti o incompleti della mappa wayfinder."
- S6: "Riproduci gli errori disponibili usando i comandi e gli strumenti del repository."
- S7: "Analizza log, test, configurazioni e flussi di avvio coinvolti."
- S8: "Correggi la causa principale, non soltanto i sintomi."
- S9: "Mantieni compatibili i comportamenti esistenti non coinvolti."
- S10: "Completa i task della mappa wayfinder collegati a questi problemi."
- S11: "Aggiungi o aggiorna test quando il progetto lo consente."
- S12: "Esegui i controlli e i test pertinenti dopo ogni modifica significativa."

## Tasks

- T1 | S1-S7 | Reproduce startup failures and reconcile the open Wayfinder tasks | route: read-only scout plus master evidence | commit: 0411d344 (workflow evidence)
- T2 | S8-S11 | Fix source-checkout capability preflight resolution and its documentation/test contract | route: isolated writer | commit: b2dda0b
- T3 | S9-S12 | Verify startup, concurrent new-session dispatch, full checks, and Wayfinder task closure | route: master verification | commit: uncommitted parent working tree; checks recorded in L5

## Log

- L1: "Cinsono delgi erorori di esecuzione ed avvio delle nuove sessioni oibagnet non si avviano riovlvi e compeleta e risolvink task della mappa wayfinder"
- L2: Read-only scout reproduced `pi --help` extension registration conflicts caused by duplicate npm/source package registration and found a source-checkout capability-preflight resolution gap. Environment cleanup also exposed `/tmp` ENOSPC and stale `TMPDIR` as workflow-launch blockers; those are runtime environment evidence, not yet repository fixes.
- L3: RED test added at `extensions/capability-preflight.test.mjs`; source checkout now reuses `resolveRegistryUrl` from `workflow-autostart.mjs`, and the orchestrator skill documents the repository-relative strict-check path. The new test is included in `npm test`; focused checks pass. Operator settings and installed npm files remain intentionally untouched.
- L4: Wayfinder run `5e5b85ea-b7df-4d65-ad58-8ec87f964e65` found a new #46 hypothesis: the installed PiWorkflow runtime can use local session transport without invoking `openHerdr*Pane`, so no pane identity can be carried in `state.json`. The local contract now records pane identity only when runtime evidence supplies it; otherwise it records verified session/worktree identity and marks pane-tree acceptance `BLOCKED` rather than inferring a caller pane. Upstream integration was selected as the desired long-term path, but no external checkout or publication was performed.
- L5: Parent verification passed `npm test` (131/131), `npm run check:strict` (0 required failures), `npm run check:context-window`, `npm run flow:sources:check`, and `npm run worktree:audit`. A concurrent smoke launched two `pi --help` processes with distinct `PI_SESSION_ID` values and `TMPDIR=$HOME/.cache/pi-tmp`; both exited 0 with empty stderr. The remaining #46 pane-tree acceptance stays blocked because this smoke verifies process/session startup, not Herdr child-pane registration.
- L6: Installed PiWorkflow 6.4.0 does expose pane identity when `extensionSettings.herdr.enableFullyInspectableMode` is explicitly enabled. Runs `5f1a2b07-fc64-44b2-af4a-60ec7a99bf06` and `82342f26-fd5f-4ce5-a730-a8b0359c6de8` produced distinct child pane IDs, distinct session IDs, and a live workspace with one root tab plus two single-pane worker tabs. The setting was restored to `false`; the default current-tab transport still has no pane metadata, so repository contract remains truthfully BLOCKED for default pane-tree claims.
