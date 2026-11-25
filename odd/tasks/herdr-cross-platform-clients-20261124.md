# Wayfinder: map Herdr core and cross-platform clients

Read this document through `## Log` before acting.

## Specs

- S1: "Devi anche imome tare herdr core eccetra nella mappa con wayfinder e far fuiz are con app ios heeler e app herdr per ios windows e mac"
- S2: "implementare herdr core"
- S3: "far funzionare con app ios heeler e app herdr per ios windows e mac"
- S4: Work in the `pi-herdr-orchestration` repository and use Pi Herdr Orchestration to map dependencies before implementation.

## Tasks

- T1 | S1-S3 | Inventory Herdr core repositories, client applications, supported platforms, APIs, build systems, and current integration boundaries | route: configured read-only explorer | commit: n/a (run 19b21d38)
- T2 | S1-S4 | Define the smallest repository-owned integration contract and dependency graph; identify missing upstream repositories or operator decisions | route: Master Chief architecture task | commit: uncommitted working tree
- T3 | S1-S4 | Implement only the bounded integration work owned by pi-herdr-orchestration and verify it | route: isolated developer then parent integration | commit: uncommitted working tree; independently verified in workflow b35fd796-7744-417b-a8c1-d33747d7ab9c
- T4 | S1-S4 | Verify cross-platform claims against actual target repositories/runtimes and record blocked rows | route: independent verifier | commit: n/a; workflow b35fd796-7744-417b-a8c1-d33747d7ab9c recorded NOT RUN/BLOCKED platform rows

## Log

- L1: "Devi anche imome tare herdr core eccetra nella mappa con wayfinder e far fuiz are con app ios heeler e app herdr per ios windows e mac"
- L2: The request names core and client targets but does not identify their repositories, existing app artifacts, supported protocol/version, or acceptance commands. No implementation is claimed until T1 maps those boundaries.
- L3: Explorer run 19b21d38 verified local `herdr` 0.9.5/protocol 22, `herdr-core`/`hc` 0.1.21, Heeler plugin 0.10.1, and host helper 0.5.12. It found no official Herdr iOS app; Heeler is the third-party iOS client. `herdr-app` supports Linux/macOS/Windows upstream, while Heeler builds require macOS/Xcode. This repository owns orchestration/detection only; upstream owns Herdr core, desktop, Heeler, pairing and platform builds.
- L4: The bounded repository contract is read-only capability detection and explicit upstream ownership. It does not install, pair, start, or reconfigure clients, and it never claims a platform runtime from binary presence alone.
- L5: Developer run 0ec4dcc3 implemented read-only records for `herdr-core`, `herdr-protocol`, `heeler-plugin`, `herdr-app`, and `heeler-host-helper`, plus deterministic fixtures and `references/clients.md` ownership documentation. Parent integrated the changes without overwriting unrelated Gentle AI working-tree edits.
- L6: Parent focused verification: check-environment tests 13/13, full npm test 131/131, lint, strict environment (0 required failures), MCP, and diff check PASS. iOS, Windows, macOS client builds and live cross-platform runtime checks remain NOT RUN; Heeler build is blocked on macOS/Xcode.
- L7: Independent verifier workflow b35fd796-7744-417b-a8c1-d33747d7ab9c passed S1-S4 for the repository-owned scope. It confirmed read-only probes, fail-closed malformed metadata handling, and no unsupported platform runtime claims. It explicitly recorded live iOS/macOS/Windows builds and pairing as NOT RUN/BLOCKED, with the upstream project/device proof still outstanding.
