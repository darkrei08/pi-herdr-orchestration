Owner: Lead
Status: IN PROGRESS
Scope: Telegram evidence/status bot for pi-herdr-orchestration.

## Specs

S1 "Fammi report di questa evidenza"
S2 "Crea un bot Telegram per queste comunicazioni."
S3 "Invia verso Telegram un report aggiornato su evidenze, blocker, attese e attività successive."
S4 "Trova online le best practice applicabili al progetto."
S5 "Leggi il repository per identificare stack, sessioni, evidenze, "coulomb", report e task lista da fare."
S6 "Identifica il mio stack di ricerca dal codice e dalle configurazioni."
S7 "Cerca online best practice agentiche per comunicare stato ed evidenze bloccanti."
S8 "Comunica all'utente le fasi da attendere e le fasi da eseguire successivamente in chat Telegram."
S9 "Usa queste best practice per strutturare messaggi, aggiornamenti e task lista da fare."
S10 "Il report deve mostrare quali sessioni, la data, "coulomb", il testo e la lista aggiornata."
S11 "Se l’evidenza non è nel repository, segnalalo nel report finale."
S12 "Configura il bot con il token fornito e Id 9057461767."
S13 "Usa il token solo per configurazione locale. Non stamparlo nel report finale."
S14 "Usa la skills adhd per aiurare a sceivere o report semploce ben formattati"
S15 "Restituisci un breve report con file cambiati, fonti online consultate, test eseguiti e punti non verificati."

## Tasks

T1 S1-S4 Research online best practices and record sources before implementation. Route: researcher Agent. Pending.
T2 S5-S7, S11 Build a report model from repository evidence, Herdr sessions, blockers, waiting phases and next actions; mark missing evidence as NOT FOUND. Route: inline. Pending.
T3 S8-S9, S14 Implement Telegram delivery and ADHD-friendly message formatting. Route: inline. Pending.
T4 S10, S12-S13 Add local-only secret configuration with no token output and ignore it from Git. Route: inline. Pending.
T5 S15 Add tests, docs and final verification. Route: inline. Pending.

## Log

L1 User request, with the supplied token deliberately redacted because repository artifacts must not contain credentials: "Fammi report di questa evidenza, sarebbe utile creare un bot per queste comujicazini isano le best oracties agentiche per dirmi quale sessini chi data coulomb tetso lista report aggiornato verso telegram (trova online come melgio gestire e cokijcaee a dun utebte le wvidenze bloccabti e le fase sa attendere e da eseguire auvcesisvamente ecco il not [REDACTED] Id 9057461767 Tova nline best practoes con mio stack dinricerca e come gesite emelio task lista da fare comun icare su chat telefram"

L2 User follow-up: "Usa la skills adhd per aiurare a sceivere o report semploce ben formattati"

L3 Repository evidence: ESM package, Node 22 CI, mailbox envelope/report/status exports, reporting.md final sections, ODD feature-doc convention, no `coulomb` or Telegram references found in repository source/config/docs.

L4 Safety constraint: the Telegram token stays in a local ignored config file and must never be echoed by scripts, tests, logs or final report.
