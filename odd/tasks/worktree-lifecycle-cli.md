# Worktree lifecycle CLI

Status: planned; isolated worktree `feat/worktree-lifecycle-cli` from `origin/main`.

## Specs

S1. "Ma tutte le niiveabilotandi egaitone dlele sesisono e dei branch edeinworktree sia in creaizoen che sivluppo che rmrge ed eliminazine sonos tati inetgrati in oo herd irchetarrion ? Scilipaptao ol cosic eper gesitlei ?"
S2. "Verifica se tutte le azioni e abilitazioni delle sessioni, dei branch e dei worktree sono integrate in `oo herd irchetarrion`. Poi scrivi il codice per gestirle in modo coerente."
S3. "Copri sessioni, branch e worktree per creazione, sviluppo, merge ed eliminazione."
S4. "Conserva i comportamenti già presenti e aggiungi solo il codice mancante."
S5. "Mantieni interfacce, percorsi e comandi esistenti, salvo necessità evidente."
S6. "Aggiungi test per ogni azione gestita."
S7. "Documenta ogni assunzione fatta leggendo il codice."
S8. "Prima di eseguire `push`, `merge`, rimozioni di branch o worktree, documenta motivo, ambito e metodo di verifica."
S9. "Usa repository temporanei per verificare push e merge senza toccare remote reali."
S10. "Mantieni il comportamento esistente non correlato."

## Tasks

- T1 | S2-S5,S8-S10 | Extend `scripts/worktree-factory.mjs` with gated lifecycle status/cleanup commands without changing create/audit behavior | inline | commit: 5a2664e
- T2 | S3,S6,S9 | Add deterministic CLI tests in temporary repositories for status, cleanup refusal, cleanup apply, branch retention and projection metadata | inline | commit: 5a2664e
- T3 | S3-S5,S7 | Update `docs/worktree-factory.md`, `package.json` and help text with commands, assumptions and explicit external boundaries | inline | commit: 5a2664e
- T4 | S1-S10 | Run focused tests, full suite, lint, strict check, factory and diff check | inline | commit: 5a2664e, e189575

## Log

L1. Ma tutte le niiveabilotandi egaitone dlele sesisono e dei branch edeinworktree sia in creaizoen che sivluppo che rmrge ed eliminazine sonos tati inetgrati in oo herd irchetarrion ? Scilipaptao ol cosic eper gesitlei ?
L2. Interpreted `oo herd irchetarrion` as `pi-herdr-orchestration`: the literal phrase has no repository match, while `package.json:2` names the package `pi-herdr-orchestration` and the worktree is inside that repository.
L3. Fresh exploration found worktree creation/audit, mailbox session identity, graph supervision and merge-readiness gating integrated. Worktree deletion, complete audit verdicts, merge execution, session spawn/teardown and branch deletion were documented or pure predicates, not executable CLI actions.
L4. Implementation boundary: add a dry-run-by-default lifecycle CLI for Git worktree/branch status and cleanup. Real worktree removal and branch deletion require `--apply` plus an explicit reason. Merge and session start/stop stay external; the CLI records their gate state only. No remote push, real merge or live deletion is performed.
L5. Implemented and verified in commit `5a2664e4d3493c02e021491fbadd39c4472b6d73`: `status`, `merge-check` and `cleanup` with dry-run default, explicit `--reason`, `--apply` and optional `--delete-branch`; 7 new lifecycle tests; 247/247 full tests PASS; lint, strict, factory and diff check exit 0; GGA review PASSED.
L6. Independent verification initially FAILED on risk item 3: invalid-slug stack line drift, flag-valued `--reason`, and missing regression tests. Corrected in commit `e18957576a6077c24e1a07cbeaf8c9e7c29078b4`: stable CLI errors, `--reason` validation for empty and flag-valued values, and four additional tests for reason refusal, remote retention, conflicting merge-check, and create/audit output preservation. Re-check verdict: item 3 cleared; 251/251 full tests PASS; lint, strict, factory and diff check exit 0. Scratch `gga run --no-cache` remained BLOCKED only because that scratch environment had no provider, while repository commit hooks reported GGA PASSED.
