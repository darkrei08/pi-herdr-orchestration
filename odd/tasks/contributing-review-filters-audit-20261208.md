Feature: Audit the contribution, review and rule files an outside agent reads before opening a pull request
Issue: none (operator directive, 2026-12-08)
Branch: docs/issue-templates, stacked on docs/contributing-policy-gaps and docs/contribution-review-audit, all forked from local `dev` at `f3b428f`

## Specs

S1. Answer whether the repository ships example files for contribution, review and rules, in an agentic-development style, with filters that tell another agent how to develop a pull request.
S2. Name every such file with its exact path and what it constrains.
S3. Name every gap where an outside agent would have to guess, as a task that stays open until its fix lands.

## Tasks

- T1 | S1 | Inventory the contribution, review and rule files | done
- T2 | S2 | Record path and constraint for each file | done
- T3 | S3 | Record the gaps as open tasks | done
- T4 | S3 | Fix the `CONTRIBUTING.md` branch base and validation gate | done
- T5 | S3 | Add issue examples under `.github/ISSUE_TEMPLATE/` | done

## Log

L1. Operator directive: insert this audit as a task in this repository and answer it from the tree, not from memory.

L2. Files present, path and constraint:

- `CONTRIBUTING.md`: policy. Branch naming `type/short-description`, validation gate, pull-request rules, smallest-diff rule, `shortcut:` comment rule, release ownership.
- `.github/pull_request_template.md`: pull-request skeleton. `## Summary`, `## Validation` with the command block, `Commands/results`, `Impact`.
- `AGENTS.md`: repository rules for agents, including the `dev` integration-branch model and the "no commit, push, merge or publish without explicit authorization" rule.
- `docs/development-flow.md`: the seven phases Chart, Spec, Implement, Verify, Review, Deliver, Close, plus a copy-paste start prompt that is the agent entry point.
- `docs/pr-follow-workflow.md`: pull-request-following contract: registration, function contract, phases and reason codes, findings loop and cap, pause and resume.
- `.github/workflows/pr-agent-review.yml`: review filters for a second agent. `PR_REVIEWER__EXTRA_INSTRUCTIONS` restricts findings to defects introduced or touched by the diff, requires a file and line per finding, forbids new dependencies and forbids commits, pushes and merges. `NUM_MAX_FINDINGS=8`, `REQUIRE_MERGE_RECOMMENDATION`, `REQUIRE_RISK_ASSESSMENT`, `RESPONSE_LANGUAGE=en`, pinned image digest.
- `.github/workflows/validate.yml`: the gate itself. `npm test`, `npm run lint`, `node scripts/check.mjs` on `ubuntu-latest`, `macos-latest` and `windows-latest`.
- `.gitattributes`: line-ending filters, LF for text, CRLF for `*.ps1`, `*.cmd`, `*.bat`, binary list.
- `odd/tasks/*.md`: 40 records in the Feature, Specs, Tasks, Log format, which is the evidence shape every change cites.
- `docs/startup-and-gga.md`: the pre-commit review hook, its provider, file patterns and exclusions.

L3. Gaps found. Each one makes an outside agent guess or follow a rule that contradicts the repository.

- G1 branch base contradiction. `CONTRIBUTING.md` says to branch from `main` and to rebase on `origin/main`; `AGENTS.md` makes `dev` the integration branch and every work branch forks from `dev`. An agent that follows `CONTRIBUTING.md` starts on the wrong history.
- G2 incomplete validation gate. `CONTRIBUTING.md` names `npm run check` and `git diff --check`. `npm run check` is `node scripts/check.mjs`, the environment check, so tests and lint never run. The gate that actually decides the three required checks is `npm test`, `npm run lint` and `node scripts/check.mjs`.
- G3 no issue examples. `.github/ISSUE_TEMPLATE/` does not exist, although the flow starts from an issue and the issue text is what the ODD record quotes.
- G4 review filters are outside the repository. The Guardian Angel configuration lives in `/root/.gga` and `~/.config/gga/config`, so a foreign checkout carries no readable statement of its patterns, exclusions or review rules. Only the prose in `docs/startup-and-gga.md` survives a clone.
- G5 no machine-readable pull-request contract. Branch base, gate commands, evidence shape and review filters exist only as prose across four files, with no single file an agent can load to learn how to develop a pull request. No `CODEOWNERS` either.

L4. L3 states the answer the operator asked for: example files do exist and they are agentic in style, but the pull-request contract is split across prose, two of its statements contradict the branch model, and the review filters do not travel with the clone.

L5. Evidence for this audit: read of `CONTRIBUTING.md`, `.github/pull_request_template.md`, `AGENTS.md`, `docs/development-flow.md`, `docs/pr-follow-workflow.md`, `.github/workflows/pr-agent-review.yml`, `.github/workflows/validate.yml`, `.gitattributes`, `package.json` scripts, `docs/startup-and-gga.md`, plus `ls .github`, `ls docs`, `ls odd/tasks`, `ls /root/.gga`, `ls /root/.config/gga`.

L6. Branch note: this record lives on its own task branch because the worktree and branch policy refuses a commit made straight on `dev`. The six commits this branch is stacked on, `918cc00`, `27f3734` and `ab9bea2` through `74127d2`, landed on `dev` under explicit operator authorization to cherry-pick the additive commits of `feat/production-lifecycle-transport`; `dev` and `main` were then published at `8f21ff4`.

L7. Closure. T4: `CONTRIBUTING.md:8` rebases on `dev`, `:9` branches from `dev`, `:12` shows `git switch -c <type>/<short-description> origin/dev`, and `:20` runs `npm test && npm run lint && npm run check` next to `git diff --check`. G2 is also closed in the file an agent copies, `.github/pull_request_template.md:8`. G1 and G2 landed as `16030ef` and `8f21ff4`. T5: `.github/ISSUE_TEMPLATE/bug.md` and `.github/ISSUE_TEMPLATE/scope.md` follow the issue-ops headings and require the gate commands as acceptance criteria, landed as `aecddd3`. G4 and G5 stay open: the Guardian Angel configuration still lives outside the repository, and no single machine-readable pull-request contract exists yet.
