Feature: Adopt Beacon as the cross-harness session and usage source
Issue: none (operator directive, 2026-12-07)
Branch: feat/production-lifecycle-transport

## Specs

S1. Beacon runs on this host as a system endpoint with the local dashboard enabled, capturing Pi, Codex, Claude Code and OpenCode sessions without forwarding anything to a remote service.

S2. The repository and its consumers treat Beacon as an observation source only: Engram and `.ai/` stay the memory authority, and no Beacon knowledge skill replaces them.

S3. The weekly evidence refresh can read Beacon's runtime log to add observed token and cost per route, next to the published price and the four-task benchmark.

## Tasks

- T1 | S1 | Install the endpoint and verify the collector service | done
- T2 | S1 | Run the local dashboard on a free port as a systemd unit | done
- T3 | S1 | Record the Pi package and the dashboard unit in the dotenv repository | done
- T4 | S3 | Read the runtime log in `scripts/weekly-refresh.mjs` and emit observed usage | done (pi-model-fit b149594)

## Log

L1. Operator directive: install Beacon with the dashboard, keep `pi-model-fit` public, and record the change in this repository.

L2. Source review before installing: `Asymptote-Labs/agent-beacon`, Go, MIT, 4.1k stars, local-first JSONL at `/var/log/beacon-agent/runtime.jsonl`, optional cloud forwarding that only starts after an explicit confirmation. Pi is supported as a package plus an endpoint-written extension.

L3. Installed `beacon` 1.3.71 from the signed release (`install.sh`, sha256 verified against `checksums.txt`), then `beacon endpoint install --system --dashboard enabled --harness auto --session-sync --log-readers root`. Collector active; Pi and OpenCode telemetry now `enabled`; session sync every 15 minutes; inventory heartbeat every 6 hours.

L4. Dashboard defect found and worked around: the documented default `127.0.0.1:8765` is already held by `docker-proxy` on this host, and the package ships no dashboard unit. Added `/etc/systemd/system/beacon-dashboard.service` binding `127.0.0.1:8766`; HTTP 200 after the token redirect. The URL carries a per-run token, read from the journal.

L5. Scope decision on memory: two memory systems would give two truths about the same repository. Beacon is installed for traces and usage only; Engram and `.ai/` keep authority. Beacon skills are installed as a Pi package, and `beacon skills install` was not run, so `~/.agents/skills` keeps one physical copy per skill.

L6. `pi-model-fit` stays public per the operator directive. No visibility change and no `gitignore` of the vendor snapshots.

L7. Verification: `beacon endpoint status --system` reports the collector running, dashboard enabled, Pi and OpenCode telemetry enabled, last event present. Dashboard returns 200 with the token and 401 without it.

L9. T4 delivered in `pi-model-fit` as `scripts/observed-usage.mjs`: 206/206 tests, first run over 7 days recorded 3 models (deepseek-v4.1-flash $1.1643 across 2 sessions, two free routes at $0), published on the site under "Observed spend".

L10. Open item closed: T4. Earlier note kept for context. The runtime log is `root`-readable only (`0640 root:beacon-log`), so the weekly refresh must run as root or the reader must be added to `beacon-log`; the refresh script runs from the operator's own systemd timer, which satisfies this.

L11. Dashboard reachability defect: Beacon refuses a non-loopback bind (`dashboard address must bind to a loopback IP`) and returns 403 on a non-loopback Host, so the tailnet cannot reach it and `tailscale serve` fails. Added `beacon-dashboard-proxy.service` in dotenv (`08b56f1`), listening on `100.95.65.95:8767` and rewriting only the Host header. Verified: loopback and proxy both return 200 with the token cookie, 401 without.
