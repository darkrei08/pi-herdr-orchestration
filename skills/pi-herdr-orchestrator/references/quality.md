# Verification and review

For reproducible bugs, prefer a meaningful failing regression check followed by a minimal fix and passing check. Use TDD when it adds evidence; avoid tests that merely mirror implementation. A refactor needs explicit behavior-preservation tests before the change.

Auto-grill cause versus symptom, assumptions, simpler alternatives, duplication, edge cases, regression, security/performance where relevant and repository conventions. Return to diagnosis if a material doubt remains.

Run pertinent unit/integration/E2E tests, lint, types, build, security checks and CI where accessible. Report `PASS`, `FAIL`, `BLOCKED` or `NOT RUN`; unrun is never passing. When permitted and available, independent review checks the diff, requirements, tests, architecture and regressions. Resolve findings and repeat affected checks.

Order checks from narrow to wide: targeted tests, affected package, lint/types, build, integration, repository-wide, runtime, UI. Compiling is not success.

## Blocked claims

Owns: when a task may be reported as blocked or impossible.

- Attempt the task with the real command before calling it blocked or impossible. A capability is declared missing only after that attempt fails or from a capability report, and the report names the exact command and its error.
- A timeout or an unread error is never upgraded to `BLOCKED`: classify it with [supervision.md](supervision.md)'s cause table (`TIMEOUT` or `UNKNOWN`, not `BLOCKED`), never as a new cause.

## End-to-end changes

Owns: one pass over every declaration and reference of a changed thing.

- Find every place the thing is declared or referenced, edit all of them consistently, then read the changed files back and re-run the affected check.
- For a global install, config file or dotfile, prove the change from a newly started process or session, not from the current one.

## Runtime and UI validation

For Pi/Herdr boundary changes, prefer a relevant deterministic simulated smoke scenario first when it covers the behavior. Simulation may replace model decisions, but Pi, Herdr, worktrees, sessions, delegation, and cleanup must still run for real. Use live-model smoke when model decisions, provider behavior, instruction adherence, or uncovered integration paths matter; do not claim simulated evidence as live-model acceptance. Record the selected scenario and whether it was simulated.

For workflow dispatch, the minimum deterministic smoke checks are: validate the trusted project settings, confirm `enableFullyInspectableMode` is true, inspect the live capability report for every requested skill and extension, and validate that the workflow script uses direct `agent` calls inside `parallel`/`pipeline` with stable numbered labels and isolated worktrees. A structural pass proves the contract only; it does not prove a live model completed work. A live Herdr check must observe ordered numbered tabs in admission order, each tab's identity and Pi process, mailbox reports, and cleanup before it is reported as runtime `PASS`; sibling-pane or local-session fallbacks are recorded honestly, never claimed as ordered tabs.

When the project has Compose or equivalent runtime definitions and it is practical, validate integrated behavior: validate the config, check required env without exposing secrets, check port conflicts, never destroy persistent development data, start the smallest stack first, then verify startup, health, dependency resolution, logs, migrations, API connectivity and frontend/backend communication. Run it from a dedicated validation session and tear down disposable containers and volumes afterwards.

For pre-production validation of commits and tasks, use disposable LXC or VM guests created on the Proxmox host node and run the checks inside those guests. Do not substitute Docker Compose on the local machine that runs Pi when the host-node guest route is available. Record the guest image, host, checks, and cleanup result as evidence.

For frontend changes with a browser tool available, verify that the target route renders, console and network are clean, loading/empty/error states, responsive layouts, keyboard navigation and basic accessibility; capture screenshots as evidence when they help review. Report `NOT RUN` when tooling is absent.

### Non-destructive smoke test isolation

Smoke tests, capability probes, and automated audit workflows must observe strict non-destructive isolation:
- Never inspect, echo, print, or record private tokens, API keys, or provider authentication files (`auth.json`, `config.yaml`, `.secrets/`, or environment exports).
- Treat absent credentials or offline endpoints as explicit, non-fatal `NOT RUN` or `UNVERIFIED` outcomes rather than exceptions or false failures.
- Test against loopback mock fixtures or unauthenticated status endpoints (`GET /`) before testing authenticated endpoints.
- When validating gateway-dependent models or services (such as Docker Compose CLIProxyAPI stacks), decouple catalog exposure from inference execution: discovery of a model does not prove inference capability.
