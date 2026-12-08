Feature: Isolated worktrees for delegated workflow children
Issue: #239 (status:approved)
Branch: fix/239-worktree-scope

## Specs

S1. The dispatch contract must never present `worktree` as an agent option: the runtime ignores it, so isolation must be shown as the `withWorktree(name, callback)` scope.

S2. A regression test must fail when a documented example passes `worktree` inside agent options, or when the dispatch contract stops naming `withWorktree`.

## Tasks

- T1 | S1 | Rewrite every documented example and rule that passed `worktree` as an agent option | commit: 97ae15f
- T2 | S2 | Guard the contract with a test in `skills/pi-herdr-orchestrator/scripts/dispatch.test.mjs` | commit: 97ae15f

## Log

L1. Defect evidence, workflow run `876c4751-7b99-47df-83ba-b6d987f440e1` (2026-12-08): two children were dispatched with distinct `worktree` options (`i237-review-config`, `i238-pr-contract`) and `git worktree list` afterward contains no `pi-extensible-workflows/876c4751-*` entry. Both children reported the shared checkout `/root/git/personale/pi.dev/pi-herdr-orchestration` as their position: child 1's first commit landed on child 2's branch, child 2 saw two `reset: moving to 78615bb` reflog events it did not perform, and the operator checkout was switched to `feat/pr-contract`. Both branches were verified afterwards and the checkout was restored to `feat/production-lifecycle-transport`.

L2. Runtime cause: `pi-extensible-workflows` creates a worktree only for the `withWorktree` callback (`src/execution.ts:165-168`, `worktreeOwners`), and `src/host.ts:1144` spreads the worktree taken from `agentWorktree(identity)` (`src/execution.ts:460`). Agent options travel separately as opaque `agentOptions`, so a `worktree` key is never read.

L3. Proof run, workflow `worktree-isolation-proof` run `416c42c7-2c7a-45ba-949e-e5a4fb9420b2` (foreground, no budget), two agents each wrapped in a distinct scope:
- `withWorktree("proof-a", ...)` reported `CMD1: /root/.pi/workflows/projects/pi-herdr-orchestration-d23aa3594663/sessions/01a254c7-3a05-77bd-8b65-ec96225e41e0/runs/416c42c7-2c7a-45ba-949e-e5a4fb9420b2/worktrees/f5c7c283a2e82e9f`, `CMD2: pi-extensible-workflows/416c42c7-2c7a-45ba-949e-e5a4fb9420b2/f5c7c283a2e82e9f`, `CMD3: EMPTY`.
- `withWorktree("proof-b", ...)` reported `CMD1: .../worktrees/a9a1c509070ce68f`, `CMD2: pi-extensible-workflows/416c42c7-2c7a-45ba-949e-e5a4fb9420b2/a9a1c509070ce68f`, `CMD3: EMPTY`.
- `git worktree list --porcelain` contains both entries, and the caller checkout stayed on `feat/production-lifecycle-transport` with no change.
- To let `withWorktree` pass its clean-tree check, the three untracked runtime paths `.pi/git/`, `.pi/npm/` and `.pi/settings.json` were temporarily added to `.git/info/exclude`; the original file was restored byte for byte afterwards (`diff` against the backup is empty) and the paths are untracked again.
- The proof worktrees stay under the PiWorkflow project directory as run artifacts.

L4. Base caveat confirmed in the same run: PiWorkflow branches its worktrees from the caller's `HEAD` (`a364282`, `feat/production-lifecycle-transport`), not from `origin/dev`, so a child must still `git fetch` and start its branch from `origin/dev` explicitly.

L5. Verification in this worktree: `node --test skills/pi-herdr-orchestrator/scripts/dispatch.test.mjs` 15 pass; `npm test` exit 0, 370 executed against baseline 361; `npm run lint` exit 0, 72 files clean; `node scripts/check.mjs` exit 0; `git diff --check` exit 0. Red-before evidence: the same test file against the `origin/dev` documentation produced `not ok 9 - worktree isolation comes from the withWorktree scope, not an agent option`. GGA v2.10.1 reviewed the commit with `CODE REVIEW PASSED`.

L6. NOT RUN: no live run through `@piewf/herdr` tab transport in this proof (the run used local session transport), and no cross-platform check because only Markdown and one Node test changed.
