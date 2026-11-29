# Context window policy

Declared policy ceiling: **300,000 tokens**. Declared compaction trigger: **276,000 tokens** for every model whose provider window is at least 276,000. A provider window below 276,000 cannot use 276,000 as a valid trigger; those models use the exact per-model exceptions documented below.

## Why `modelOverrides`

Pi triggers compaction with `contextTokens > contextWindow - reserveTokens` (`pi-coding-agent/dist/core/compaction.js`). `modelOverrides` is the stable lever: gateway catalog refreshes rewrite `models.json`/`cliproxyapi-models.json`, but do not remove per-model compaction overrides.

The parent session and workflow children resolve the same agent settings directory (`pi-extensible-workflows/packages/core/src/agent-execution.ts:157-159`), so one override set applies to both.

## Configured reserves

| Provider window | Reserve | Effective trigger |
| --- | ---: | ---: |
| 1,048,576 | 772,576 | 276,000 |
| 1,000,000 | 724,000 | 276,000 |
| 500,000 | 224,000 | 276,000 |
| 272,000 | 16,384 | 255,616 |
| 262,144 | 16,384 | 245,760 |

### Documented exceptions

| Model | Provider window | Maximum valid trigger | Reason |
| --- | ---: | ---: | --- |
| `cliproxyapi/gpt-5.6-luna` | 272,000 | 255,616 | Provider window is below the 276,000 target; the maximum valid trigger preserves the 16,384 minimum reserve. |
| `cliproxyapi/gpt-5.6-sol` | 272,000 | 255,616 | Same reason as `gpt-5.6-luna`. |
| `cliproxyapi/gpt-5.6-terra` | 272,000 | 255,616 | Same reason as `gpt-5.6-luna`. |
| `cliproxyapi/gpt-6-astra` | 272,000 | 255,616 | Same reason as `gpt-5.6-luna`. |
| `cliproxyapi/gpt-6-luna` | 272,000 | 255,616 | Same reason as `gpt-5.6-luna`. |
| `cliproxyapi/gpt-6-sol` | 272,000 | 255,616 | Same reason as `gpt-5.6-luna`. |
| `cliproxyapi/gpt-6.2-astra` | 272,000 | 255,616 | Same reason as `gpt-5.6-luna`. |
| `cliproxyapi/go/iceman-contributor-free` | 262,144 | 245,760 | Provider window is below the 276,000 target; the maximum valid trigger preserves the 16,384 minimum reserve. |
| `cliproxyapi/iceman-contributor-free` | 262,144 | 245,760 | Same reason as `go/iceman-contributor-free`. |

The comparison metric is explicit: `config/context-window.json:modelWindows[provider/model]` records the provider-imposed window, `compaction.modelOverrides[provider/model].reserveTokens` is the limit we impose, and `maxContextTokens` is the declared policy ceiling. The validator prints `windows[model] = { providerWindow, reserveTokens, trigger }` alongside `policyCeiling` so a provider window can always be compared with the imposed trigger. Every enabled, default and active-alias physical model must have an exact key in both files. For a window at or above 276,000 the validator requires a 276,000 trigger; for a smaller window it requires a documented exception and the exact exception maximum.

Applied to:

- `/root/git/personale/pi.dev/dotenv/pi/agent/settings.json` (source of truth)
- `/root/.pi/agent/settings.json` (live runtime)
- `config/context-window.json` in this repository

`pi-extensible-workflows` and `gentle-ai` consume the same runtime settings through `pi-ext-roles` aliases; no duplicate role-model or context-window matrix is added there.

## Declared-versus-enforced status

Issues [#121](https://github.com/darkrei08/pi-herdr-orchestration/issues/121) and [#123](https://github.com/darkrei08/pi-herdr-orchestration/issues/123) are closed **declared-not-enforced** findings, not proof of runtime compaction. #121 established that a passing validator checks declared JSON only and that unoverridden `opencode-go` aliases inherit the provider window. #123 established that PvCC has no global ceiling setting and exact `compaction.modelOverrides["provider/model"]` keys remain unavoidable. Pi 1.7 effective-trigger enforcement is **NOT VERIFIED**.

## Verification

```bash
npm run check:context-window -- --settings /root/.pi/agent/settings.json
npm run check:context-window -- --settings /root/git/personale/pi.dev/dotenv/pi/agent/settings.json
```

Both commands print the provider window, reserve and effective trigger for every required model plus `policyCeiling`; they exit non-zero when an enabled, default or active-alias physical model lacks an exact override, when a trigger exceeds 300,000 or the provider window, when a smaller window lacks a documented exception, when an exception is invalid for a larger window, or when the policy scope does not cover `orchestrator` and `child`. A PASS is a declared-configuration check only; it does not prove live Pi runtime enforcement.
