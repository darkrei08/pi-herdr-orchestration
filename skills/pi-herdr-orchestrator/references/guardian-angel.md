# Guardian Angel quality gate

`Gentleman-Programming/gentleman-guardian-angel` (GGA) is an optional review gate, not the master orchestrator. It is provider-agnostic, runs from Git hooks or CI and checks staged/PR changes against the repository's `AGENTS.md` and `.gga` configuration.

The `.gga` profile is machine-local: it is a link to the shared profile in the operator's dotenv checkout, ignored by Git and never committed, so the same rules apply in every repository without duplicating them or pointing a repository at a path outside itself.

## Responsibility boundary

```text
pi-herdr-orchestrator → scope, master/chief routing, branch and worktree decisions
PiWorkflow/Pi.dev       → scheduling, sessions and tool execution
Engineering Excellence  → specification, TDD, security, performance and accessibility gates
GGA                     → provider-agnostic commit/PR review gate
Gentle/Engram           → durable decisions and verified project memory
Herdr                   → panes, terminals and workspace layout
```

Use GGA after a task session has produced a candidate result and before the chief reports `READY`. In CI, use the repository's configured GGA mode and treat a failed review as `BLOCKED`, not as a successful result. GGA's cache is useful for token and latency control: invalidate it when the file content, `AGENTS.md` or `.gga` changes; never use a cached `PASSED` result for a different content hash.

Recommended sequence:

1. Run tests, build and security checks.
2. Run `gga run` on the staged or PR diff.
3. Record the review result, GGA version, configuration hash and reviewed file hashes in `checks`.
4. Let the chief normalize the evidence and let the master decide stable integration or development branch.
5. Persist the decision and review references before closing the Pi session and pane.

Do not put provider credentials, OAuth tokens or full review transcripts in the state envelope or durable memory. Store long output as a CI/file artifact and pass its path and digest.

For a bounded local loop, `npm run review:gate -- --candidate <sha> --receipt <path> --history <path> --findings <path>` runs the deterministic checks (lint, tests) before any review, then exactly ONE verifier run against the current candidate through the mailbox pinned-verifier contract (`resolvePinnedVerifierCommands`, `gga run --ci --no-cache`, 900s timeout). There is no in-process re-roll: PASS requires that single run to return zero blocking findings, verified against the candidate tree by `verifyFindings` (findings come from the `--findings` evidence file, never from verifier stdout). The gate requires HEAD == candidate and a clean tracked tree, else BLOCKED. Introduced findings block regardless of severity (policy may list explicit non-blocking rule ids via `--policy`; default none); a finding without a path is malformed and BLOCKED. Finding identity is exact (path + rule + start + end + snippet hash), mirroring mailbox `sameFindings` exactness. Convergence happens across invocations with new candidate SHAs: `--history` is a JSONL chain the caller passes; the same stable blocking finding on 3 distinct candidate SHAs prints `STALLED` and exits 2 (same candidate re-invoked never increments). A PASS receipt is reused only when candidate, base, tree, scope, config, policy and the findings-file digest all match. Receipts are integrity-bound to the candidate tree state only -- the caller protects the receipt path; they are not cryptographically signed.

Wiring: this repository has no in-repo hook system (no husky, lefthook, or `.husky/` files) and none is invented here. The pre-commit hook installed by `gga install` lives in the machine-local git common dir, not in this repo; that hook must call `scripts/gga-gate.mjs` (via `npm run review:gate`) against the committed candidate for the gate to be the commit gate -- a staged-but-uncommitted tree fails closed as a dirty candidate by design. Until any hook is wired that way, `package.json`'s `review:gate` script is the entrypoint and CI keeps running lint/test directly.

