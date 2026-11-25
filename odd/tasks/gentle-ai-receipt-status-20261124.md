# Wayfinder: restore Gentle AI receipt-status binary integration

Read this document through `## Log` before acting.

## Specs

- S1: "Warning: Gentle AI: receipt-driven-development status is unavailable:
 native `gentle-ai review mode status` failed
 (package-local-binary-missing): package-local-binary-missing: Gentle AI
 v4.6.0 is not installed at
 /root/.pi/agent/npm/node_modules/gentle-pi/.gentle-ai/v4.6.0/gentle-ai. If
 GENTLE_PI_SKIP_GENTLE_AI_INSTALL is set, remove or unset it before
 changing to the installed gentle-pi package directory and running `node
 scripts/install-ge…. The parent prompt keeps the last known status when
 it is on, or renders \"unknown\"; this notice will not repeat this session."
- S2: "Aggiungi questo task alla mappa con Wayfinder e risolvilo nel repository `pi-herdr-orchestration`."
- S3: "Ripristina il controllo dello stato di Gentle AI senza nascondere errori reali."
- S4: "Individua perché manca il binario locale di Gentle AI v4.6.0."
- S5: "Controlla `GENTLE_PI_SKIP_GENTLE_AI_INSTALL` e il package `gentle-pi`."
- S6: "Correggi installazione, rilevamento o integrazione secondo l’architettura esistente."
- S7: "Mantieni il comportamento del parent prompt per stato attivo e stato \"unknown\"."
- S8: "Evita workaround che nascondano il problema."
- S9: "Esegui i test o i controlli disponibili."

## Tasks

- T1 | S1-S5 | Reproduce the warning and inspect installer, skip flag, package layout, and status integration | route: read-only Wayfinder scout | commit: n/a (run 29ab019f)
- T2 | S3-S8 | Implement the smallest truthful installation/detection/integration correction | route: inline correction | commit: uncommitted working tree
- T3 | S7-S9 | Verify active, unknown, missing-binary, and healthy status behavior | route: independent verifier | commit: n/a (verification run 74549302)

## Log

- L1: "Warning: Gentle AI: receipt-driven-development status is unavailable: native `gentle-ai review mode status` failed (package-local-binary-missing)."
- L2: New operator task added after the warning. No source or user package files have been changed for this task yet.
- L3: Scout run 29ab019f reproduced the v4.6.0 warning safely from the 4.9.0 tarball code and found the root cause: a long-running Pi process retained gentle-pi 4.9.0 in memory after the installed package was replaced by 5.0.0. Current v5.0.0 package-local binary and native status are healthy; `GENTLE_PI_SKIP_GENTLE_AI_INSTALL` is unset. The truthful correction is to restart stale Pi sessions, not reinstall or suppress the error.
- L4: Added restart/stale-process guidance to `skills/pi-herdr-orchestrator/references/bootstrap.md` and `docs/startup-and-gga.md`.
- L5: Added `gentle-pi-package-binary` capability detection to `skills/pi-herdr-orchestrator/scripts/check-environment.mjs`. It scans `.gentle-ai/v*/gentle-ai` (and Windows `.exe`) independently of the package version and reports `incompatible` when the package exists without a local binary; it does not execute or suppress native errors. Added focused mismatch and missing-binary tests.
- L6: Independent verifier run 74549302: S1-S5 and S7-S9 PASS; S6 PASS with residual risk addressed by the new check. Native v5.0.0 binary and status pass; skip flag unset; `npm run lint`, `npm test` (123/123), `npm run check:strict` (0 required failures), `npm run flow:sources:check`, and `git diff --check` pass. Live effective `on` rendering and restarting stale sessions were not run because they mutate external state; existing stale sessions must be restarted by the operator.
- L7: A later warning names stale Gentle AI v4.3.1, but the current installed package is v5.0.0 with `.gentle-ai/v5.0.0/gentle-ai`; `GENTLE_PI_SKIP_GENTLE_AI_INSTALL` is unset and `gentle-ai review mode status` exits 0 (`off`, global on, clone-local off). This confirms stale in-memory session state again, not a missing current binary. Restart the affected Pi/Herdr session; do not reinstall or suppress the warning.
