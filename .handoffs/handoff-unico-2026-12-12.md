# Handoff unico — pi-herdr-orchestration (2026-12-12)

Sessione nuova e pulita in Herdr, workspace `pi-herdr-orchestration`, cwd repo root.
Questo file unisce 3 sessioni Pi pregresse. Leggilo per primo, poi opera.

## Sorgenti (export integrale, non solo riassunto)

- Sessione principale (ex pane corrente `w0N:p1`, worktree-dev):
  `/root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-worktree-dev--/2026-12-10T09-16-55-513Z_01a25f3d-cd58-76ca-9364-1587be34c5a6.jsonl`
- Sessione repo root (ex workspace `wZ7`, pane `wZ7:p1`, label `I#601 BLOCKED`, cwd `/root/git/personale/pi.dev/pi-herdr-orchestration`):
  `/root/.pi/agent/sessions/--root-git-personale-pi.dev-pi-herdr-orchestration--/2026-12-09T10-59-59-476Z_01a25a75-cd73-75a2-8fb8-50834fbc5f30.jsonl`
- Sessione Skill Governance (workspace `w13T`, pane `w13T:p1`, idle, NON chiudere senza istruzione operatore):
  `/root/.pi/agent/sessions/--root-.herdr-worktrees-pi-herdr-orchestration-worktree-skill-repository-governance--/2026-12-10T17-48-58-910Z_01a26112-9a9d-70ff-b1d8-6700902f83a7.jsonl`
- Memoria persistente: Engram progetto `pi-herdr-orchestration` (vedi anche `.ai/` nel worktree skill-governance, non committato).

Per riaprire una sorgente: `pi --session <path>` oppure `pi --export <path> out.html`.
Non copiare i JSONL nel repo: sono grossi e volatili. Questo handoff è la sintesi operativa.

## Stato verificato (2026-12-12)

### P0 #350 — PR `genuine-capability` #351

- Commit `772f2f2` su branch `ticket/350-role-dispatch`, PR #351 -> `dev`, GGA PASS dopo fix pre-esistente `--base dev` -> `--base origin/dev` (righe 71/93, whole-file review).
- Fix: `resolveManagedPiRuntime` cammina `node_modules` (cwd + release managed), realpath-collapsing symlink pnpm, accetta dichiarazione bin-only Pi; report role stale -> remedy BLOCKED + restart sessione.
- Test: capability-preflight 22/22; suite piena 580 (baseline 577->580).
- Commento #350: issuecomment-7652730673. CI 3 OS su PR #351: in corso al momento dell'handoff (run 48981896735). Merge SOLO con autorizzazione esplicita operatore.
- Scope upstream PEW: patch chirurgica in fork worktree `.worktrees/bug350` (`fix/350-pi-runtime-resolution`, `packages/core/src/agent-execution.ts`) NON committata; build upstream rotta da drift typebox pre-esistente (`host.ts`), non dal patch. PR upstream bloccata su quel drift.

### Compatibilità Pi latest

- npm latest: `@earendil-works/pi-coding-agent@1.10.0` (2026-12-11). Locale managed: 1.9.1 (`/root/.pi/agent/install/releases/{1.8.0,1.9.1}`, entrypoint `/root/.local/bin/pi`).
- Manifest 1.9.1 vs 1.10.0: `bin.pi = dist/bundle/cli.js`, `exports "." = {types, import}` identici. Il fix #350 legge `bin.pi` da disco, quindi compatibile per costruzione con 1.10.0.
- Smoke live 1.10.0 NON eseguito. Serve: `pi update --all` (self 1.9.1->1.10.0 + estensioni) in sessione nuova, poi verifica `pi --version`, `pi list`, avvio pane e dispatch ruolo con workflow piccolo (role scout/researcher) contro #350 reproduce.

### PR #349 / ORCH-12 #295 — rossa solo Windows

- CI run 48978092896: ubuntu PASS, macos PASS, windows FAIL 17m2s. Singolo test rosso: `e2e lifecycle suite runs green against the packed artifact` — `npm pack failed` in `scripts/e2e-lifecycle.mjs:51` (spawn `npm` senza shell/cmd su win32). Fix: ramo `process.platform === 'win32'` con `npm.cmd`/shell. Opera nel worktree esistente `.worktrees/orch12-e2e`, branch `ticket/295-orch12-e2e`. PR Agent check FAIL separato, da valutare dopo fix test.

### Mappa #283 — ordine ticket

Decisioni già fatte: ORCH-01..04, ORCH-06 REJECT Taskbus, ORCH-07, ORCH-08 prototipo, ORCH-10 baseline, ORCH-11 preliminare ratificata.
Ordine operativo residuo:
1. #351/#350 (CI, poi merge solo se autorizzato)
2. #349/#295 fix Windows + CI verde
3. #288 ORCH-05 enforcement (residui) -> #292 ORCH-09 durability
4. #297 ORCH-10b ri-misura -> #298 ORCH-11b conferma finale
5. Backlog: IMP-04..11 (#330-#337), OPS-20 #315; bug ready-for-agent #263/#262; #282 provenance spoof; research #249-#253 solo se riattivate.

### Skill Governance — ticket integrato (ex pane w13T, NON assorbire a forza)

Pane `w13T:p1` idle, worktree `/root/.herdr/worktrees/pi-herdr-orchestration/worktree-skill-repository-governance`, branch `worktree/skill-repository-governance` @a364282, cartella `.ai/` non committata (7 file: CONTEXT, conventions, directives, changelog, decisions/0001, todo, manifest). NON chiudere né committare senza istruzione.

Stato riportato dalla pane (12h ago):
- IMP-03 chiuso: PE PR #16 mergiata in dev (3c6c2df #329 CLOSED).
- IMP-02 (#328) pilota live, NON chiuso: PR #343 mergiata (091f749); protection `dev` richiede `test (ubuntu/macos/windows-latest)` + `PR Agent - Review` (strict=true, enforce_admins=false). Prova bridge: run 48831138806 SUCCESS, container bridge -> HTTP 401 su host.docker.internal:8317. Commento evidenza #328: issuecomment-7628054313; Engram #3459 rev.7.
- Resta aperto in #328: tassonomia stati D05 (provider error/timeout/quota/code-defect), recovery D06 pending/stale, merge queue, least-privilege, matrice dimostrazione controlled-path.
- IMP-04..IMP-11 (#330-#337) intatti. La pane aspettava: `autorizza IMP-04`.

In questa sessione unica: trattare Skill Governance come ticket separato in coda dopo #349, NON come lavoro parallelo nella stessa pane. Prima azione possibile, solo con autorizzazione operatore: leggere `.ai/todo.md` nel worktree skill-governance e #328, poi decidere se IMP-04 parte da qui o resta nella pane w13T.

## Regole operative ereditate

- Branch model: lavoro da `dev`, feature branch da `dev`, merge in `dev` solo con autorizzazione esplicita; `dev`->`main` solo release merge verificato.
- Un ticket = un workflow singolo + un worktree singolo da `origin/dev` (`herdr worktree create --base origin/dev`).
- GGA pre-commit obbligatorio, mai `--no-verify`; GGA rivede l'intero file, non solo il diff.
- Non toccare `.gga` / `.gga.bak-pre-rs-20261210` nel worktree principale: fuori scope, non rimossi.
- Output utente in italiano, lavoro interno in inglese. ADHD mode attivo finché l'operatore non dice `stop adhd mode`.

## Prima azione per la nuova sessione

1. `pi --version` (deve essere 1.10.0 dopo update) e `pi list` (28 pacchetti user attesi).
2. `gh pr checks 351` — se verdi, segnala e attendi autorizzazione merge; non mergere da solo.
3. Se autorizzato: fix Windows spawn in PR #349.
4. Skill Governance: proponi all'operatore se IMP-04 va in questa sessione o resta in w13T; non chiudere w13T.
