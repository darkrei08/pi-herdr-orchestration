Owner: Lead
Status: IN PROGRESS
Scope: Slash-configured Telegram information bot with per-session context, follow-up and NPM delivery.

## Specs

S1 "Una nuova funzione di Perd Orchestration è che appunto si permet all'utente di configurare attraverso slash pEard è una funzione il bot di informazione per i report importanti da dover eseguire per sessione piegenda avviata."
S2 "Configura il bot di informazione per i report importanti da dover eseguire per sessione piegenda avviata."
S3 "Dai a ogni sessione contesto e sempre follow up."
S4 "Permetti a Peered Orchestration e tutte le altre sessioni di interloquire direttamente anche con il bot."
S5 "Supporta il bot che sommai servisse un follow up veloce."
S6 "Usa la formattazione descrittiva con adhd per le risposte del bot."
S7 "Aggiungi la configurazione attraverso slash pEard per il bot di informazione."
S8 "Aggiungi test per configurazione, contesto per sessione, follow up e interoperabilità tra sessioni."
S9 "Esegui il push di nuovi commit locali di Pierre Orchestration solo dopo lint, test e build locali riusciti."
S10 "Esegui tutto il ciclo di produzione del software fino ad arrivare all'autopubblicazione su NPM, secondo la configurazione esistente."
S11 "Bisogna anche migliorare l'impostazione di questo messaggio, non si capisce da quale sessione Pi agent sia stata eseguita, a cosa si riferisce, a quale ID di sessione di Pi agent migliora la formatazione e la descrizione."
S12 "Restituisci le modifiche, i comandi eseguiti e i risultati di lint, test, build e autopubblicazione su NPM."

## Tasks

T1 S1-S2 Map actual product names and slash/session/report/NPM implementation points. Route: explorer Agent. Pending.
T2 S3-S6 Add slash configuration, per-session context, follow-up state and direct bot interoperability. Route: inline. Pending.
T3 S11 Improve report format with source session, Pi session ID, workspace, pane, subject and source. Route: inline. Pending.
T4 S7-S8 Add tests for configuration, session context, follow-up and inter-session interoperability. Route: inline. Pending.
T5 S9 Run lint, tests and build before any push. Route: inline. Pending.
T6 S10-S12 Commit, push, PR, merge and publish to NPM using the existing pipeline. Route: inline. Pending.

## Log

L1 User request: "Una nuova funzione di Perd Orchestration è che appunto si permet all'utente di configurare attraverso slash pEard è una funzione il bot di informazione per i report importanti da dover eseguire per sessione piegenda avviata in modo tale da avere contesto e sempre follow up, quindi implementa correttamente questa modalità in modo tale che Peered Orchestration e tutte le altre sessioni possono interloquire direttamente anche con il bot che sommai servisse un follow up veloce utilizzando quindi la formattazione descrittiva con adhd ed e quindi a questo punto possiamo eseguire il push di nuovi commit locali di Pierre Orchestration, fare tutto il ciclo di produzione del software fino ad arrivare all'autopubblicazione su NPM."

L2 User correction: "Bisogna anche migliorare l'impostazione di questo messaggio, non si capisce da quale sessione Pi agent sia stata eseguita, a cosa si riferisce, a quale ID di sessione di Pi agent migliora la formatazione e la descrizione."

L3 Required report identity fields: source Pi session name, Pi session ID, workspace, pane, subject and source command/task. The previous message showed `Sessions none`; that is a defect to fix.
