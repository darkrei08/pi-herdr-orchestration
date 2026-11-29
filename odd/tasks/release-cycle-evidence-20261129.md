# Release cycle evidence 2026-11-29

Source: operator request in the current session and the selected mapping of the garbled terms to repository concepts. Work happens in the clean `release/v1.7.6` worktree; the coordinator keeps its pre-existing dirty files unchanged.
Status: active; publication, tag push, GitHub Release creation and npm publish remain outside this work unit.

## Specs

1. **S1 - Operator request**
   > Esegui ciclo di sviluppo comkinoush evidnese relase github e dnpm e poi coi tiket oroxmox ecceetra

2. **S2 - Selected interpretation**
   > Mappa i termini alle definizioni repo

3. **S3 - No publication without gating**
   > Non pubblicare se mancano credenziali, versioni o definizioni necessarie.

4. **S4 - Evidence scope**
   > Raccogli `evidnese` per ogni passaggio: comandi, output, file cambiati, esito.

## Tasks

- T1 [S1-S2] Map the operator terms to repository concepts; route: documentation; commit: release/v1.7.6 pending.
- T2 [S1-S4] Run the deterministic factory and record gate evidence; route: verification; commit: release/v1.7.6 pending.
- T3 [S1-S3] Prepare GitHub Release and npm evidence without publishing; route: release preparation; commit: release/v1.7.6 pending.
- T4 [S1-S2] Identify Proxmox tickets from repository evidence and state their status; route: documentation; commit: release/v1.7.6 pending.
- T5 [S4] Audit commands, outputs, changed files and unresolved gates; route: master report; commit: N/A.

## Log

- L1: "Esegui ciclo di sviluppo comkinoush evidnese relase github e dnpm e poi coi tiket oroxmox ecceetra".
- L2: The exact terms are not defined in the repository. The operator selected the option mapping them to: `comkinoush` = deterministic factory/continuous cycle, `evidnese` = evidence contract, `relase github` = GitHub Release, `dnpm` = npm publish, `tiket` = ticket, `oroxmox` = Proxmox, `ecceetra` = etcetera.
- L3: `docs/local-factory-run.md:14-22` defines the seven factory gates. `README.md:207-209` defines evidence as `ref:sha256:...`. `.github/workflows/publish.yml` and `docs/releasing.md` define release/publish gates. No local publish, tag push, GitHub Release creation or remote mutation is authorized by this request.
