Owner: Lead
Status: IN PROGRESS
Scope: Canonical JSON envelope linking tickets, sessions, worktrees, repos and Telegram follow-up.

## Specs

S1 "Fai tutto il necessario per poter proseguire con il lavoro descritto in [INSERT DESCRIZIONE DEL LAVORO O RIFERIMENTO AL TASK]."
S2 "Lavora nella directory `pi-herdr-orchestration`."
S3 "Prima di modificare qualcosa, leggi il repository e individua lo stato attuale del lavoro."
S4 "Usa file di contesto, issue, TODO, test e script presenti."
S5 "Non chiedere autorizzazione per azioni necessarie e coerenti con il lavoro."
S6 "Mantieni lo scope limitato al lavoro indicato."
S7 "Non introdurre funzionalità o modifiche non collegate."
S8 "Esegui test, build o controlli disponibili prima di concludere."
S9 "Se servono decisioni non deducibili, chiedi all'utente invece di inventare."
S10 "Usa un envelope JSON canonico con adapter locali. Non adottare TaskView come source of truth primaria."
S11 "Definire `task-map-envelope/v1` con campi: org, team, project, repo, ticket, session, pane, tab, worktree, branch, evidence, state, waiting, next."
S12 "Aggiungere un adapter locale da ODD, Wayfinder, mailbox e graph all’envelope."
S13 "Aggiungere un adapter TaskView opzionale via HTTP API, webhooks o MCP."
S14 "Mantenere Telegram come canale di follow-up, non come archivio task."
S15 "Eseguire migrazione sessioni solo con snapshot read-only da `herdr agent list`, `herdr session list` e mailbox; nessun restart forzato."
S16 "Se ti è anche utile posso avviare il mio pc di casa dove ho airdrap e poi collegarti da remoto perché sicuramente c'è anche la connessione SSA che puoi vedere come operare e comprendere come finalmente migrare da hard terminale UI a Herder core."

## Tasks

T1 S1-S3 Create ODD tracking before source changes. Route: inline. Pending.
T2 S4-S9 Add RED tests for envelope, adapter and Telegram input mapping. Route: inline. Pending.
T3 S10-S12 Implement stdlib-only envelope builder, mailbox/Herdr adapter and CLI. Route: inline. Pending.
T4 S13-S16 Add docs; do not connect TaskView, remote host or app migration without deducible configuration. Route: inline. Pending.
T5 S8 Run focused tests, full suite, lint, strict check and git diff review. Route: inline. Pending.

## Log

L1 User authorization: "Benissimo, ti autorizzo a fare tutto il necessario per poter proseguire con il lavoro."

L2 User addition: "Se ti è anche utile posso avviare il mio pc di casa dove ho airdrap e poi collegarti da remoto perché sicuramente c'è anche la connessione SSA che puoi vedere come operare e comprendere come finalmente migrare da hard terminale UI a Herder core."

L3 Scope decision: implement only the local canonical envelope and adapters already recommended. TaskView source, remote PC and app migration target remain decisions requiring user-provided configuration, so they are not invented.
