# Branch, Worktree, Session, Agent and Ticket Lifecycle Contract

Status: planning draft. No branch, worktree, merge, deletion, deployment, submission or Lead session was created or performed for this document.

Source request, preserved verbatim:

> «Come gesitre branch worktree featire merge cancelaltione devonoe ssere delle capacita
> che pi herdr orchetarrtion deve avere
> analizza inissue e peoseguamo con lo sviluppo»

Planning map: [Branch, Worktree, Session, Agent and Ticket Lifecycle Map](https://github.com/darkrei08/pi-herdr-orchestration/issues/138).

Research inputs:
- [Which lifecycle states and ownership boundaries already exist for ticket branches and worktrees?](https://github.com/darkrei08/pi-herdr-orchestration/issues/139) is CLOSED. Findings: `research/lifecycle-model/FINDINGS.md` on `research/lifecycle-model`, commit `14347636813b55a9903889353087a583a3f90ee3`.
- [Which safe branch and worktree cleanup commands and preconditions exist?](https://github.com/darkrei08/pi-herdr-orchestration/issues/140) is CLOSED. Findings: `research/worktree-cleanup/FINDINGS.md` on `research/worktree-cleanup`, commit `8d9ed6f1e29db8aa3b70d69e0847a7b86c8a28c3`.
- Both branches were pushed without a pull request. No merge or push to `main` was performed.

## Accepted HITL decision from [Who owns and controls ticket worktree creation and cleanup?](https://github.com/darkrei08/pi-herdr-orchestration/issues/141)

- Master session è unico owner.
- worktree dedicati non condivisi/annidati.
- riassegnazioni/abbandoni gestiti dal master.
- cleanup dopo verifica rifiutata solo con autorizzazione master esplicita e gate di evidenza.

Resolution recorded in [issuecomment-7264885982](https://github.com/darkrei08/pi-herdr-orchestration/issues/141#issuecomment-7264885982).

## Source of truth and scope

The repository Git worktree is the only source of truth for branch and worktree state. TaskView, Herdr App and any other external app are projections. GitHub issues hold decisions and ownership records; the mailbox and graph hold operational state; Git evidence decides whether a candidate exists and whether cleanup is safe.

This contract covers five objects: ticket branch, Git worktree, Pi session, agent and ticket. It does not authorize execution. The fixed operator gate is: cleanup is allowed only after verification or an authorized merge. Every cleanup after rejected verification requires explicit Master session authorization and the evidence gate; exact evidence fields remain with [What exact cleanup gate and evidence should be required?](https://github.com/darkrei08/pi-herdr-orchestration/issues/143). Ticket state, Git state and external projection state are always separate; TaskView and Herdr App never own a Git resource.

## Decision table

| Decision | Owner | Precondition | Action | Gate / evidence |
| --- | --- | --- | --- | --- |
| D1, ticket branch creation | Master session | Issue assigned; base `origin/main` resolves; slug matches `^[a-z0-9][a-z0-9-]{0,47}$`; branch and path are unused | Master session reserves the unit and creates a dedicated ticket branch and Git worktree with `npm run worktree:create -- <slug>`, which plans `worktree/<slug>` and `.worktrees/<slug>` from `origin/main` | `git rev-parse --verify origin/main`; `scripts/worktree-factory.mjs:6-13,29`; `docs/worktree-factory.md:18-21`; dedicated Git worktree, not shared or nested |
| D2, worktree ownership | Master session | D1 done | Master session records task, repo, issue, session, pane, agent, worktree, branch, owner, dependencies and next action in the registry before the writer starts; riassegnazioni/abbandoni gestiti dal master | `skills/pi-herdr-orchestrator/references/dispatch.md:27,91`; a child cannot promote, close or discard another unit (`coordination.md:29`); no agent owns cleanup authority |
| D3, Pi session and agent | Master session; task agent executes assigned work only | Task, dependency, dedicated Git worktree and ticket branch are selected; roster and capabilities pass | Master session opens one Pi session for the actionable unit; PiWorkflow owns workflow lifetime; the agent works only inside its assigned contract and dedicated Git worktree | Capability preflight, distinct producer/supervisor aliases, stable label, `pane` plus `session` identity; `SKILL.md:45,68-70,86`; `coordination.md:19`; no nested worktree |
| D4, feature work and local checkpoints | Task agent | D1-D3 done | Implement only in the assigned worktree; keep intermediate commits local; report checks and candidate identity | `execution.md:9`; `README.md:238`; verified `READY` or `CLOSED` never authorizes push, merge or removal (`mailbox.test.mjs:991-1034`) |
| D5, merge and integration | Master session | Verification PASS, CI green where applicable, review threads resolved, no conflicts, exact candidate recorded | Master decides stable integration or `DEVELOPMENT`; merge only with separate explicit authorization | `integration.md:18`; `README.md:154-155`; terminal state alone is not delivery authority |
| D6, cleanup eligibility | Master session | Verification or authorized merge; worktree clean; zero commits ahead or commits pushed/contained; tip contained in `origin/main`; worktree not referenced by live configuration; after rejected verification, explicit Master session authorization and evidence gate | Master session authorizes `git worktree remove <path>` without `--force`; branch deletion or remote deletion requires separate explicit authorization; no agent starts cleanup | `docs/worktree-factory.md:25-30`; `scripts/worktree-factory.mjs:16-17`; `README.md:238,241`; exact evidence fields remain with [What exact cleanup gate and evidence should be required?](https://github.com/darkrei08/pi-herdr-orchestration/issues/143) |
| D7, external projections | Master session | Git state is recorded | TaskView and Herdr App may display projected state; they never own branch or cleanup decisions | [Branch, Worktree, Session, Agent and Ticket Lifecycle Map](https://github.com/darkrei08/pi-herdr-orchestration/issues/138) |

## Lifecycle diagram for review

Throwaway prototype: [research/04-prototype-runbook/prototype.html](research/04-prototype-runbook/prototype.html). Shape and ownership only; no Git action is executed. Exact cleanup evidence fields and deletion policy remain with [What exact cleanup gate and evidence should be required?](https://github.com/darkrei08/pi-herdr-orchestration/issues/143).

```mermaid
flowchart LR
  subgraph M[Master session]
    A[ticket assigned: record owner and dependencies]
    B[reserve ticket branch, Git worktree and Pi session]
    E[classify verification]
    I[integration decision: STABLE or DEVELOPMENT]
    C[authorize cleanup gate]
  end
  subgraph T[Task agent]
    W[work in assigned Git worktree]
    V[produce candidate evidence]
  end
  subgraph G[Git repository]
    R[worktree/slug: dedicated, not shared or nested]
    M[merge only with separate authorization]
    X[retain or remove worktree and branch with evidence]
  end
  subgraph P[Projection]
    TV[TaskView]
    HA[Herdr App]
  end
  A --> B --> R --> W --> V --> E
  E -->|PASS| I
  E -->|REJECTED, master authorization required| C
  I --> M
  I --> C
  C --> X
  X -.-> TV
  X -.-> HA
```

Ticket vocabulary, Git state and external projection state remain separate. Canonical ticket states observed in research are `ASSIGNED`, `WORKING`, `READY`, `DEVELOPMENT`, `BLOCKED`, `FAILED`, `CLOSED`; lowercase values are local projections, not a wire contract.

## Runbook checklist for review

| Step | Owner | Precondition | Command / evidence | Stop / next |
| --- | --- | --- | --- | --- |
| 1 | Master session | ticket assigned | Record owner and dependencies | Next: reserve |
| 2 | Master session | base `origin/main` resolves; slug valid | `npm run worktree:create -- <slug>`; dedicated Git worktree, not shared or nested | Stop if reserved resources conflict |
| 3 | Task agent | ticket branch, Git worktree and Pi session reserved | Work only in assigned Git worktree | Next: report |
| 4 | Task agent | local checks available | `npm run factory -- --json`, `git diff --check`, candidate identity | `NOT RUN` is not PASS |
| 5 | Master session | verification evidence exists | Classify PASS or REJECTED; control riassegnazioni/abbandoni | REJECTED goes to explicit master authorization path |
| 6 | Master session | verification PASS or authorized merge | Integration decision `STABLE` / `DEVELOPMENT` | Merge needs separate authorization |
| 7 | Master session | PASS, authorized merge, or rejected verification plus explicit authorization | Enter cleanup gate; exact evidence fields remain with [What exact cleanup gate and evidence should be required?](https://github.com/darkrei08/pi-herdr-orchestration/issues/143) | Stop before any real removal |
| 8 | Master session | cleanup decision recorded | Final report: ticket branch, Git worktree, Pi session, agent, ticket, retained resources and reasons | TaskView and Herdr App receive projection only |

Read-only preflight commands documented by research include `git worktree list --porcelain`, `git status --porcelain=v1 -uall`, `git rev-list --count origin/main..HEAD`, `git merge-base --is-ancestor`, `git ls-remote --exit-code`, and `git worktree prune -n -v`. Destructive forms are deliberately not executed here.

## Tooling fact

The repository exposes only `npm run worktree:create` and `npm run worktree:audit`. There is no dedicated cleanup script, hook or CI cleanup job. `isRemovableWorktree` is exported and tested but has no production caller. Removal is raw Git plus documented containment checks.

## Frontier and HITL questions

Registered decision: [Who owns and controls ticket worktree creation and cleanup?](https://github.com/darkrei08/pi-herdr-orchestration/issues/141) is CLOSED with the accepted HITL decision quoted above and the resolution comment linked above. It is not frontier, unclaimed or blocked.

- [What lifecycle diagram and operator runbook shape should be reviewed?](https://github.com/darkrei08/pi-herdr-orchestration/issues/142): claimed and prototype prepared at [research/04-prototype-runbook/prototype.html](research/04-prototype-runbook/prototype.html). Awaiting human review; not closed.
- [What exact cleanup gate and evidence should be required?](https://github.com/darkrei08/pi-herdr-orchestration/issues/143): open HITL, no longer blocked by [Who owns and controls ticket worktree creation and cleanup?](https://github.com/darkrei08/pi-herdr-orchestration/issues/141). Exact evidence fields, automatic versus master-approved deletion, abort conditions and retained-branch policy remain unresolved.

Unresolved fog: exact cleanup evidence fields, superseded branches across repositories, Herdr App or other external projection of cleanup state, and a possible shared cleanup ledger for cross-repository work.
