# Wayfinder: map Herdr core and cross-platform clients

Read this document through `## Log` before acting.

## Specs

- S1: "Devi anche imome tare herdr core eccetra nella mappa con wayfinder e far fuiz are con app ios heeler e app herdr per ios windows e mac"
- S2: "implementare herdr core"
- S3: "far funzionare con app ios heeler e app herdr per ios windows e mac"
- S4: Work in the `pi-herdr-orchestration` repository and use Pi Herdr Orchestration to map dependencies before implementation.

## Tasks

- T1 | S1-S3 | Inventory Herdr core repositories, client applications, supported platforms, APIs, build systems, and current integration boundaries | route: configured read-only explorer | commit: pending
- T2 | S1-S4 | Define the smallest repository-owned integration contract and dependency graph; identify missing upstream repositories or operator decisions | route: Master Chief architecture task | commit: pending
- T3 | S1-S4 | Implement only the bounded integration work owned by pi-herdr-orchestration and verify it | route: isolated developer | commit: pending
- T4 | S1-S4 | Verify cross-platform claims against actual target repositories/runtimes and record blocked rows | route: independent verifier | commit: pending

## Log

- L1: "Devi anche imome tare herdr core eccetra nella mappa con wayfinder e far fuiz are con app ios heeler e app herdr per ios windows e mac"
- L2: The request names core and client targets but does not identify their repositories, existing app artifacts, supported protocol/version, or acceptance commands. No implementation is claimed until T1 maps those boundaries.
- L3: T1 scout, read-only, Linux x86-64 host (2026-11-24): `herdr --version` -> `herdr 0.9.5`; `herdr-core --version` -> `hc 0.1.21`; `hc --version` -> `hc 0.1.21` (`/root/.local/bin/hc` is a symlink to `herdr-core`); `herdr api schema --json` -> top-level `"protocol": 22`, `"schema_version": 1` (bundled schema, no socket call); `herdr plugin list --json` -> `{"id":"cli:plugin","result":{"plugins":[...],"type":"plugin_list"}}` containing one `plugin_id: "heeler"` entry (version `0.10.1`, `min_herdr_version` `0.7.5`, `enabled` true, `platforms` `["linux","macos"]`), whose `source` is `kind: github`, owner `ZingerLittleBee`, repo `Heeler`, requested ref `plugin`; `ls /root/.local/bin/herdr-app` -> `No such file or directory`; `~/.local/share/heeler/host-helper/app/version.json` -> `{"version": "0.5.12"}` and `~/.config/systemd/user/heeler-host-helper.service` starts `node .../host-helper/app/main.js`. Existing Heeler Swift sources were read only from the operator's checkout under `/tmp/heeler`; nothing was built, installed, paired or modified.
- L4: T2 contract: `skills/pi-herdr-orchestrator/references/clients.md` records the ownership boundary (this repository owns orchestration and detection/gating; `herdr`, `herdr-core`/`hc`, `herdr-app`, the Heeler Swift app/plugin and every platform build stay upstream), the six read-only probes, the status semantics and the explicit non-actions (no install, update, enable, pair, configuration write, server start or client run).
- L5: T3 implementation: `check-environment.mjs` gains injectable detectors (`versionNumber`, `compareVersions`, `parsePluginList`, `findPlugin`, `herdrPluginStatus`, `schemaProtocol`, `herdrAppPath`, `heelerHostHelper`) and records `herdr-core`, `herdr-protocol`, `heeler-plugin`, `herdr-app` and `heeler-host-helper`, preserving `installed`/`missing`/`incompatible`/`disabled`/`blocked`. Capability probes now run only when the file is the process entry point, so importing it from tests invokes no client. `check-environment.test.mjs` covers envelope parsing, exact plugin selection, numeric version ordering, the compatibility gate, protocol parsing, host-helper metadata failures and per-platform app paths with injected fixtures.
- L6: T3 verification in `.worktrees/herdr-cross-platform-clients` (2026-11-24): `node --test skills/pi-herdr-orchestrator/scripts/check-environment.test.mjs` -> 11 pass, 0 fail; `npm test` -> 129 pass, 0 fail; `npm run lint` -> `lint: 46 files clean`; `npm run check:strict` -> `Required failures: 0`; `npm run check:mcp` -> configured 7, reachable 7, unhealthy 0, unreachable 0; `git diff --check` -> clean. Live report on this host: `herdr-core` installed (`hc 0.1.21`), `herdr-protocol` installed (`protocol 22`), `heeler-plugin` installed (`0.10.1`, `min_herdr_version 0.7.5` satisfied by `herdr 0.9.5`), `heeler-host-helper` installed (`0.5.12`), `herdr-app` missing.
- L7: Remaining blockers: no iOS, Windows or macOS client build or run was performed, so none of those platforms is claimed; `herdr-app` detection is install-path presence only, with no version, window or control-socket probe; the `herdr-core` JSON-RPC generation is not queried, only the bundled socket-API protocol integer; Heeler pairing state, device connectivity and notification delivery are neither read nor tested; installation, pairing and configuration mutation remain out of scope by design.
