# Problems & solutions

> A running log of non-obvious problems encountered and how they were solved.
> Future-you (and the agent) will search this before re-debugging.

<!-- ## <short problem title>
     - **Symptom:** what was observed
     - **Cause:** the real root cause
     - **Fix:** what resolved it (link commit/PR)
     - **Learned:** the gotcha to remember -->

## Role alias resolves to "Unknown model" while the same model works by full id
- **Symptom:** a PEW `agent()` call with `role: "developer"` fails with `The workflow requested the unavailable model Unknown model developer-model resolved to opencode-go/deepseek-v4.1-flash`, and passing a bare model id fails with `agent model must be provider/model:thinking`.
- **Cause:** the role alias (`developer-model`, from pi-ext-roles `modelAliases`) is not a runtime-resolvable model on this host, and every `agent()` model must carry an explicit `:effort` suffix.
- **Fix:** pass an explicit `provider/model:effort` (`cliproxyapi/subq-savant-1.4-free:low` probed OK) as a temporary bootstrap route; do not change the role matrix without a decision.
- **Learned:** HTTP 401 from `/v1/models` without a header is not quota exhaustion: with the configured key the endpoint answers 200 and 205 models. Probe with `Authorization: Bearer <key from ~/.pi/agent/cliproxyapi.json>`, never print the key.
