# PR-Agent gate (#328)

Deterministic, SHA-bound eligibility evaluator for the `PR-Agent Review`
check. It exists so a PR-Agent failure is visible as a named check on the
exact pull-request head SHA, instead of only as a failed `workflow_run`
that nothing binds to the PR.

## How it works

1. `.github/workflows/pr-agent-review.yml` runs PR-Agent after `Validate`
   (unchanged `workflow_run` trigger; the trusted-boundary comment at the
   top of that file still applies: the definition that executes is the
   default-branch one, and no PR-head code is checked out by the review
   job).
2. After `Run PR-Agent`, a step with `if: always()` publishes a check-run
   named `PR-Agent Review` on the `workflow_run` head SHA via
   `POST repos/{repo}/check-runs`. Its conclusion is `success` only when
   the `Run PR-Agent` step outcome is `success`; `cancelled` when the job
   was cancelled (which also covers a timeout kill); `failure` otherwise.
   The `output.title` distinguishes those cases. All values reach the
   shell through env vars, never by direct secret interpolation in `run:`
   text.
3. A separate `gate` job (`needs: review`, `if: always()` for the same
   event shapes, `runs-on: ubuntu-latest`, not self-hosted,
   `permissions: checks: write`) checks out the repository default branch
   explicitly (so PR-head code is never executed), fetches the check-runs
   for the head SHA with `gh api`, and runs
   `node scripts/pr-agent-gate.mjs --head-sha <sha> <checks.json>`. It
   writes the verdict JSON to the step summary and exits non-zero when the
   verdict is not eligible (exit 1) or the evaluator invocation fails
   (exit 2).

`scripts/pr-agent-gate.mjs` exports the pure function
`evaluatePrAgentGate({ headSha, checks, requiredContext = "PR-Agent Review", now, maxAgeMs })`
(`maxAgeMs` defaults to 86400000, 24h). `checks` is a list of GitHub
check-run objects `{name, status, conclusion, head_sha, started_at,
completed_at, output}`. It returns
`{ eligible, reasons: [code], matched }`.

Selection rule: among checks with the required name for the exact head
SHA, the most recent **completed** one decides. A later success after a
failure is eligible; a later failure after a success is not. If none is
completed, the verdict is `PENDING`. A success is eligible only when
`completed_at` is within `maxAgeMs` of `now`; a missing/unparseable
`completed_at` on a success fails closed as `STALE`.

CLI: `node scripts/pr-agent-gate.mjs --head-sha <sha> [--context <name>]
[--max-age-ms <n>] <checks.json|->` reads a JSON array from a file or
stdin (`-`; an object with a `check_runs` array is also accepted), prints
the verdict JSON, and exits 0 (eligible), 1 (blocked), or 2
(usage-or-parse error).

## Reason-code matrix

| Code | Meaning | Demonstrating test in `scripts/pr-agent-gate.test.mjs` |
| --- | --- | --- |
| `OK` | Fresh `success` for the required context on the head SHA | `pass: fresh success on head SHA is eligible (OK)`; `latest-success-after-failure wins among completed checks for the SHA` |
| `MISSING` | No check with the required context name at all | `missing: no check with required context is MISSING` |
| `WRONG_SHA` | Required context exists, but only for a different `head_sha` | `wrong-SHA: context exists only for another head SHA is WRONG_SHA` |
| `PENDING` | Matching check exists for the SHA but `status` is not `completed` (`in_progress`, `queued`, `pending`) | `pending/in_progress: non-completed status is PENDING` |
| `FAILED` | Latest completed check concluded `failure` (non-quota) | `failure: completed failure is FAILED and not eligible` |
| `TIMED_OUT` | Conclusion `timed_out` | `timeout: timed_out conclusion is TIMED_OUT` |
| `CANCELLED` | Conclusion `cancelled`/`canceled`; never eligible | `cancelled: CANCELLED and never eligible` |
| `NEUTRAL_NOT_ELIGIBLE` | Conclusion `neutral`; never eligible | `neutral: NEUTRAL_NOT_ELIGIBLE and never eligible` |
| `SKIPPED_NOT_ELIGIBLE` | Conclusion `skipped`; never eligible | `skipped: SKIPPED_NOT_ELIGIBLE and never eligible` |
| `STALE` | Success whose `completed_at` is older than `maxAgeMs` (or missing/unparseable), or conclusion `stale` | `stale: success older than maxAgeMs is STALE and not eligible`; `stale: success with missing or unparseable completed_at fails closed as STALE`; `conclusion stale: STALE and never eligible` |
| `PROVIDER_QUOTA` | `failure` whose `output.title`/`summary` matches `/quota\|rate.?limit\|429/i` | `quota-title failure: quota output is PROVIDER_QUOTA, distinct from FAILED` |
| (CLI exits) | 0 eligible, 1 blocked, 2 usage-or-parse error | `CLI exit codes: 0 eligible, 1 blocked, 2 usage-or-parse error` |

## NOT done

- **The live workflow itself is UNVERIFIED**: the publish step and gate job have not run end-to-end on GitHub yet (no push/PR exercise in the implementing round). Evaluator logic and YAML/bash structure are tested locally; first real `workflow_run` and first `workflow_dispatch` runs remain the live proof — including the dispatch path, which resolves the reviewed PR head SHA via the API instead of the dispatch ref tip.
- **Branch protection / required-context change is explicitly NOT done.**
  Making `PR-Agent Review` a required status check (or adding it to a
  ruleset) needs a separate, explicit operator authorization in the
  repository settings. Until then this gate is a visible, deterministic
  signal only; it does not by itself block merges in GitHub.
- Merge-queue events are unverified: behaviour when a merge queue
  re-runs checks on a synthetic merge commit (whose SHA differs from the
  PR head SHA) is out of scope and untested.
- PR-Agent finding-severity to conclusion mapping is unverified: the
  published check reflects the review *execution* outcome (the
  `Run PR-Agent` step succeeded/failed/cancelled), not the severity of
  any findings PR-Agent reported. A review that completes and reports
  findings publishes `success`.
- Deterministic CI remains mandatory and is unreplaced: `Validate` and
  the repo checks are the real merge gate; this evaluator adds no
  coverage of its own findings beyond execution outcome.

## Emergency override

None silent. There is no code path, env var, label, or workflow input in
this slice that bypasses the evaluator. The only override is the operator
changing branch-protection/ruleset settings in GitHub settings, which is
visible in the repository audit log.
