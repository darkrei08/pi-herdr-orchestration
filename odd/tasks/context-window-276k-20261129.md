# Context window 276K for orchestrator and child

Source: operator request in the current session. Work happens in the isolated worktree `fix/context-window-276k` derived from `origin/main`.
Status: active; live runtime enforcement on Pi 1.7 remains NOT VERIFIED.

## Specs

1. **S1 - Exact operator request**
   > "impostazione della limitazione della context window su tutti i modelli direttamente 276.000 token sia dell'agente principale che dei sottoagenti"

2. **S2 - Policy boundary**
   > Mantieni ogni trigger entro la finestra del provider.

3. **S3 - Exact override keys**
   > La chiave di override è esatta: `provider/modelId`.

4. **S4 - Small provider windows**
   > Per `providerWindow < 276000`, cerca una decisione esplicita nei file del progetto. Se esiste una decisione, applicala. Se manca una decisione, adotta l'eccezione documentata. Documenta ogni eccezione con motivo e valore massimo valido.

5. **S5 - Verification**
   > Rileggi il diff e conferma che i test coprano orchestrator e child.

## Tasks

- T1 [S1-S4] Add explicit per-model exception metadata for provider windows below 276000; route: config; commit: fix/context-window-276k pending.
- T2 [S1-S4] Enforce target trigger for eligible models, exception trigger for excluded models, and trigger within provider window; route: validator; commit: fix/context-window-276k pending.
- T3 [S1-S5] Align documentation and autostart directive with target and exceptions; route: docs and extension; commit: fix/context-window-276k pending.
- T4 [S1-S5] Add regression tests for orchestrator, child, exact keys and exceptions; route: tests; commit: fix/context-window-276k pending.
- T5 [S5] Verify live settings and run all required checks; route: master verification; commit: N/A.

## Log

- L1: "impostazione della limitazione della context window su tutti i modelli direttamente 276.000 token sia dell'agente principale che dei sottoagenti"
- L2: Current authoritative evidence: `config/context-window.json` has `maxContextTokens: 300000`, `targetTriggerTokens: 276000`, `minimumTriggerTokens: 256000`, and `scope: ["orchestrator","child"]`. `docs/context-window-policy.md:15-19` already documents the explicit small-window exception: 272000 window uses reserve 16384 and trigger 255616; 262144 window uses reserve 16384 and trigger 245760.
- L3: Live settings inspected at `/root/.pi/agent/settings.json` and `/root/git/personale/dotenv/pi/agent/settings.json`. Both contain 21 exact `compaction.modelOverrides` entries matching the current policy: reserve 772576 for 1048576 windows, 724000 for 1000000, 224000 for 500000 and 16384 for the documented smaller windows.
- L4: Catalog windows are read from `cliproxyapi-models.json` and `models.json`; no provider, model or catalog window is changed by this ticket. Glob matching is not used to write overrides.
