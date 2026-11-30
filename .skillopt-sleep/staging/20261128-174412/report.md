# SkillOpt-Sleep — night 5 report

- project: `/root/git/personale/pi.dev/pi-herdr-orchestration`
- backend: `mock`  replay: `mock`
- sessions harvested: 71
- tasks mined: 40  (replayed: 40)
- held-out score: 0.400 -> 0.400
- gate: **reject** (accepted=False)
- no-regression gate: disabled
- tokens used: 0

## Held-out task changes
_These are observed score changes under the configured gate metric; they do not establish that a particular edit caused the change._

### `final` candidate — rejected (0.400 → 0.400)

| Task | Tags | Baseline | Candidate | Change |
|---|---|---:|---:|---|
| `task_8303d03735b1` | tools:read+codegraph+web_search+find | 0.000 | 0.000 | unchanged |
| `task_05b3f342cae4` | tools:read+codegraph+web_search+find | 0.000 | 0.000 | unchanged |
| `task_ff87aa868897` | tools:read+find+web_search | 0.000 | 0.000 | unchanged |
| `task_d2be6825a40f` | tools:read+codegraph+grep+find | 0.000 | 0.000 | unchanged |
| `task_42e92edd61b6` | tools:bash+write+edit+tool_search | 0.000 | 0.000 | unchanged |
| `task_a4cd3acafbc9` | tools:codegraph+read+find+web_search | 1.000 | 1.000 | unchanged |
| `task_4b4defba5185` | tools:read+web_search+ls+find | 1.000 | 1.000 | unchanged |
| `task_ef878db55dfe` | tools:codegraph+find+grep+read | 0.000 | 0.000 | unchanged |
| `task_9ea1ea97867d` | tools:codegraph+find+read+web_search | 1.000 | 1.000 | unchanged |
| `task_fea35f9b575e` | tools:codegraph+find+read+grep | 0.000 | 0.000 | unchanged |
| `task_dcf7e7246761` | tools:bash+write+edit+tool_search | 0.000 | 0.000 | unchanged |
| `task_796350194837` | tools:read+bash+find+grep | 1.000 | 1.000 | unchanged |
| `task_932b27c63625` | tools:codegraph+read+read_evidence+find | 1.000 | 1.000 | unchanged |
| `task_37f5ceaca993` | tools:bash+read+edit+workflow_result | 0.000 | 0.000 | unchanged |
| `task_751fb538aacc` | tools:bash+edit+read+workflow_result | 1.000 | 1.000 | unchanged |

_Review the staged artifacts, then use the adoption mode printed by the run command (`--skill` / `--all-skills` for fan-out proposals, `--legacy` for the managed skill or memory), or discard this folder._