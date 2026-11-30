# Release and worktree cycle 2026-11-29

Source: operator request in the current session. Control plane stays separate from implementation worktrees.
Status: active; publication and merge remain approval-gated.

## Specs

1. **S1 - Repository and release execution**
   > Esegui commit locali, fai dei test, poi soprattutto quando io dico Pagent, PainErder, Tab serder Io mi riferisco esattamente a quei elementi, quindi detto male, ma io mi riferisco ad alcune cose specifiche. Puoi fare dei controlli, file commit locali, audit, bug di sicurezza e dovedì che rilascia un nuovo ciclo del software fino ad arrivare a NPM, installalo localmente e globalmente su tutta questa macchina. E poi proseguiamo con la lista dei ticket eseguendo in maniera ordinata quella che hai individuato rispettivamente per il lavoro svolto.

2. **S2 - Exact operator terminology**
   > Quando dico `Pagent`, `PainErder` o `Tab serder`, intendo esattamente quegli elementi.

3. **S3 - Worktree and branch behavior**
   > Spiegami se un nuovo agent `P agent` avviato da header usa il worktree `main` o quello di sviluppo.

4. **S4 - Delivery lifecycle**
   > Definisci un flusso con sviluppo, merge, beta testing e pubblico rilascio stabile.

5. **S5 - External research**
   > Fai ricerche online su worktree e branch attraverso `harder Tui Hardcore Heard Hup`, quando la rete è disponibile.

6. **S6 - Safety and preservation**
   > Conserva eventuali modifiche locali già presenti.
   > Non usare comandi distruttivi o modificare pacchetti non pertinenti.

7. **S7 - Reporting**
   > Riporta modifiche, commit, test, audit, problemi di sicurezza, installazioni, ticket eseguiti e ticket bloccati.

## Tasks

- T1 [S1-S2] Inventory exact terminology, repository state and release surface; route: master read-only; commit: pending.
- T2 [S3-S4] Define and document isolated development worktree, branch, merge, beta and stable-release flow; route: docs; commit: pending.
- T3 [S1-S6] Preserve and commit the existing master/Pain Header directive changes in an isolated development worktree; route: isolated writer; commit: pending.
- T4 [S1-S7] Run repository, dependency and security audits with bounded local evidence; route: audit; commit: pending.
- T5 [S1-S7] Prepare the next npm artifact and verify its contents and installability; route: release; commit: pending.
- T6 [S1-S7] Install the verified package locally and globally on this machine; route: authorized host operation; commit: N/A.
- T7 [S7] Reconcile ticket order, blocked items, checks, commits and publication gates; route: master report; commit: pending.

## Log

- L1: Esegui commit locali, fai dei test, poi soprattutto quando io dico Pagent, PainErder, Tab serder Io mi riferisco esattamente a quei elementi, quindi detto male, ma io mi riferisco ad alcune cose specifiche. Puoi fare dei controlli, file commit locali, audit, bug di sicurezza e dovedì che rilascia un nuovo ciclo del software fino ad arrivare a NPM, installalo localmente e globalmente su tutta questa macchina. E poi proseguiamo con la lista dei ticket eseguendo in maniera ordinata quella che hai individuato rispettivamente per il lavoro svolto. Però mi devi far capire esattamente che quando avvia un nuovo agent P agent da header quello sia direttamente il work tree main o sia il work three di sviluppo. o che sia il branch di sviluppo o il branch main, cioè quali sono le best practice affinché una volta che si effettua lo sviluppo tutto quando si è emergiato e tutto quando poi si emmergia direttamente nel main in modo tale che ci sia una fase di beta testing e una fase di pubblico rilascio stabile puoi fare delle ricerche online su come gestire i work tree branch attraverso harder Tui Hardcore Heard Hup

- L2: The current worktree is `context-window-supervision-175`, branch `main`, at `origin/main`; it has four pre-existing uncommitted directive files. Preserve them and do not edit the master worktree for new implementation.
- L3: Existing repository guidance uses `origin/main` as the baseline, one ticket = one branch = one isolated worktree = one child session, and keeps incomplete work in `DEVELOPMENT` until explicit merge authorization.
- L4: Existing release documentation uses `npm pack --dry-run`, repository checks, reviewed merge, annotated version tag and GitHub OIDC publication. Local/global install is separate from publication; do not publish without explicit publication authorization.
