# EAHG-01: repository ownership and architectural boundaries

Ticket: [#301](https://github.com/darkrei08/pi-herdr-orchestration/issues/301) | Parent map: [#300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
Branch: `research/eahg-01-ownership` (base `origin/dev` = `9c30b5f42c42b00caae5a83c26e6c422525044f8`)
Collected at: 2026-12-10T18:18Z (UTC) | Mode: read-only inspection, no installs, no live-config writes

## 1. Scope and method

Question answered: which owned repository answers for each harness capability, and is
`pi-config-supreme` still authoritative or superseded by `pi-dotenv`.

Method, in order:

1. Prior maps read, not redone: #283 (Workflow-First, ORCH-01/02), #300 (EAHG map),
   #202 (external reuse), #138 (lifecycle map), plus dependency tickets #302, #305, #307.
2. Repository facts via `gh`: `gh repo list darkrei08 --limit 200` (99 owned repos),
   `gh api repos/darkrei08/<repo>` and `/branches/dev` for each candidate.
3. File-level evidence at a pinned SHA: local clones read through
   `git -C <clone> show <ref>:<path>` / `git grep <pattern> origin/dev`, remote-only
   repos read through `gh api repos/<owner>/<repo>/contents/<path>?ref=<sha>`.
4. Runtime evidence on this host: `/root/.pi/agent/*`, `/root/.agents/skills/*`.

Evidence categories used below: `source` (read at a pinned commit), `runtime` (live host
state), `doc` (prose claim inside a repo), `upstream-claim` (fork/upstream relationship as
reported by GitHub). Every row carries its own verification command.

## 2. Pinned component inventory

All SHAs are `dev` heads unless the row says otherwise (`gh api repos/darkrei08/<repo>/branches/dev`,
`gh api repos/darkrei08/<repo>/commits/<default>`), collected 2026-12-10.

| Repository | Branch | Commit | Type | Role in the ecosystem |
| --- | --- | --- | --- | --- |
| `pi-herdr-orchestration` | dev | `9c30b5f4` | owned, MIT, npm `pi-herdr-orchestration` 1.11.0 | repository orchestration policy, supervision, mailbox, lifecycle, integration decision |
| `pi-dotenv` | dev | `3580d607` | owned, no GitHub license file | live harness config + dotfiles + managed `~/.pi/agent` writer |
| `setup-ai` | dev | `0efdb8a1` | owned, npm `@darkrei08/setup-ai` | cross-agent machine installer / module runner |
| `pi-model-fit` | dev | `a4c5f0bf` | owned, MIT, npm `pi-model-fit` 0.4.17 | model / effort / budget evidence |
| `pi-skill-fit` | dev (= main) | `a82257cd` | owned, MIT in `package.json` | skill selection ranking |
| `pi-data-search` | dev | `2001f89a` | owned, Apache-2.0 in `package.json` | external evidence acquisition (skill + helper) |
| `data-research-stack` | dev | `b6c97449` | owned, legacy | provider/service infrastructure for research |
| `github-starred-portfolio` | dev | `f536a948` | owned, MIT | canonical starred-candidate inventory |
| `pi-ext-roles` | dev | `74c98036` | fork of `vekexasia/pi-ext-roles`, MIT, npm `@piewf/pi-ext-roles` 0.2.1 | role resolution, role files, launcher |
| `pi-extensible-workflows` | dev | `6aff2637` | fork of `vekexasia/pi-extensible-workflows` | workflow engine: graph, retries, native agents |
| `engram` | dev | `7cf4ed29` | fork of `Gentleman-Programming/engram`, MIT | persistent memory backend |
| `gentle-ai` | dev | `c60a4b6d` | fork of `Gentleman-Programming/gentle-ai`, MIT | harness configurator / `gentle-pi` provider |
| `gentleman-guardian-angel` | dev | `3380f8d5` | fork of `Gentleman-Programming/gentleman-guardian-angel`, MIT | commit-time review gate (GGA) |
| `ai-memory-kit` | main | `e34913bc` | owned, MIT, npm `@darkrei08/ai-memory-kit` 0.1.0 | repository-centric memory contract (`aimem`) |
| `multi-repo-product-workflow` | main | `1107aed8` | owned, docs-only skill | multi-repo product workflow skill (currently installed) |
| `pi-product-engineering` | dev | `85a20b4b` | owned, scaffold only, no license file | nominated domain-workflow owner; currently scaffold + publication flow, no workflow skill |
| `pi-config-supreme` | main only | `cd66a4bc` | owned, snapshot, package license MIT / GitHub NOASSERTION | former merged Pi config, superseded (section 4) |
| `darkrei-atlas` | dev | `e6703d24` | owned, docs-only | `/root/git` layout index (`ref/`, `fork/`, `local/`) |
| `Engineering-Excellence` | n/a | n/a | fork of `micio86dev/Engineering-Excellence` | engineering standard skill (upstream authority) |

Verification: `gh api repos/darkrei08/<repo>/branches/dev --jq .commit.sha` and
`gh api repos/darkrei08/<repo> --jq '{default_branch,license,fork,parent}'`.
`pi-product-engineering` verification: `gh api repos/darkrei08/pi-product-engineering --jq '{default_branch,commits_url}'`
returns `dev`; `/branches/dev --jq .commit.sha` returns `85a20b4b`. **This repository changed during
this investigation**: the first probe (2026-12-10T18:05Z) saw an empty repository with default
branch `main`; by 2026-12-10T18:20Z a parallel session had pushed the scaffold as `dev`
(`chore: scaffold repo, memory suite, GGA/graphify hooks and publication flow`, 32 files,
1030 insertions). Both observations are recorded; only the later one is current.

Fork deltas against upstream (category: upstream-claim,
`gh api repos/<upstream>/compare/<upstream-default>...darkrei08:dev`):

| Fork | ahead | behind | Reading |
| --- | ---: | ---: | --- |
| `darkrei08/gentle-ai` | 0 | 473 | mirror only; upstream owns it |
| `darkrei08/engram` | 0 | 188 | mirror only; upstream owns it |
| `darkrei08/gentleman-guardian-angel` | 1 | 2 | one local commit (`feat(codex): pin model_reasoning_effort=xhigh`) |
| `darkrei08/pi-ext-roles` | 15 | 0 | fork is the working authority for this host's roles |
| `darkrei08/pi-extensible-workflows` | 10 | 24 | contributions pending upstream; upstream still owns the engine contract |

## 3. Capability ownership matrix

One owner per capability. "Consumer" names who installs or calls it, not who owns it.

| Capability | Single owner | Consumers / adapters | Evidence (path:line at pinned SHA) | Category | Confidence |
| --- | --- | --- | --- | --- | --- |
| Workflow engine: graph execution, retries, native agent invocation, worktree per workflow | `pi-extensible-workflows` (upstream `vekexasia`, local fork `6aff2637`) | `pi-herdr-orchestration`, `setup-ai` `pi-workflows` module | `pi-extensible-workflows@6aff2637:package.json` (`name: pi-extensible-workflows-workspace`, 6.3.0); `pi-dotenv@3580d607:AGENTS.md:28` ("PiWorkflow owns execution ... never a second scheduler") | source | high |
| Repository orchestration, supervision, mailbox, lifecycle, integration decision | `pi-herdr-orchestration` | Pi sessions, Herdr panes, child agents | `pi-herdr-orchestration@9c30b5f4:package.json` (1.11.0 orchestration description); `skills/pi-herdr-orchestrator/**`; `scripts/worktree-factory.mjs`, `scripts/mailbox.mjs`, `scripts/graph-plan-rust.mjs`; `extensions/workflow-autostart.mjs`; `.ai/CONTEXT.md:6-9` | source | high |
| Machine installation and cross-agent provisioning | `setup-ai` | every host bootstrapped from `npx @darkrei08/setup-ai` | `setup-ai@0efdb8a1:docs/modules.md:11` (module list), `:67-95` (dotenv module), `:141-145` (skills), `:180-185` (pi-workflows), `:226-250` (gentle-ai) | source | high |
| Managed Pi configuration written into `~/.pi/agent` | `pi-dotenv` | `setup-ai` dotenv module calls it | `pi-dotenv@3580d607:README.md:5` ("This checkout is the source of truth"); `setup_env.sh:334 sync_pi()` with rsync allowlist; `setup_env.sh:328` ("deliberately do NOT symlink `~/.pi/agent`") | source + runtime (`/root/.pi/agent` is a real dir, no `.git`) | high |
| Skill placement and linking (canonical root, manifest, collision policy) | `pi-dotenv` (`agents/link-skills.mjs`, `agents/skills.manifest.json`) | all harness roots read `~/.agents/skills` | `pi-dotenv@3580d607:docs/pi-ecosystem-ownership.md:25` ("Shared skill files -> `~/.agents/skills`"); `agents/skills.manifest.json:49` (`"pi-data-search": {"default": true}`); `agents/skill-collision.test.mjs:49-57` | source | high |
| Skill selection / ranking for a task | `pi-skill-fit` | prompt-level index in every session (live skill at `~/.agents/skills/pi-skill-fit`) | `pi-skill-fit@a82257cd:package.json` (`bin`, `pi.extensions`); `README.md:3-9`; `docs/design.md:50` (documented role-allowlist limitation) | source + runtime | high |
| Skill compatibility / workflow applicability matrix | **unowned** (no repo claims it) | EAHG-07 will decide | `pi-skill-fit@a82257cd:docs/design.md:50` states the limitation instead of owning compatibility; no other repo carries the concern | source | high |
| Product-engineering domain workflows | `pi-product-engineering` (target owner; scaffold pushed 2026-12-10T18:17Z `85a20b4b`, no workflow skill yet) | `multi-repo-product-workflow@1107aed8` is what is installed and usable today | `pi-product-engineering@85a20b4b:package.json` (name/description, `files` list contains no skill); `gh api repos/darkrei08/pi-product-engineering/contents/skills?ref=dev` -> 404; `multi-repo-product-workflow@1107aed8:README.md:1-5` + live `~/.agents/skills/multi-repo-product-workflow` | source + runtime | high |
| Model, effort and budget evidence | `pi-model-fit` | `pi-dotenv` model preflight, ticket routing aliases, GGA reviewer choice | `pi-model-fit@a4c5f0bf:package.json` (`bin: model-fit`, `action.yml`, `scripts/`); `README.md:3-5` (live evidence site); `pi-dotenv@3580d607:docs/pi-ecosystem-ownership.md:19` | source + doc | high |
| Model access infrastructure (gateway, provider accounts) | `CLIProxyAPI` stack (`cliproxy-stack`, `cliproxy-store`, fork of `router-for-me/CLIProxyAPI`) | `pi-model-fit` reads the catalog | `gh api repos/darkrei08/cliproxy-stack` (Compose stack), `cliproxy-store` (private settings store) | upstream-claim | medium (not deeply inspected, out of ticket scope) |
| External evidence acquisition (research interface) | `pi-data-search` | every session that needs cited external evidence | `pi-data-search@2001f89a:README.md:3-5` (repository owns skill/helper/tests); `skills/pi-data-search/SKILL.md`; live copy `~/.agents/skills/pi-data-search/SKILL.md` byte-identical (4143 bytes) | source + runtime | high |
| Provider/service infrastructure for research | `data-research-stack` | `pi-data-search` endpoints, live MCP servers | `data-research-stack@b6c97449:README.md:1-16`; `pi-data-search@2001f89a:skills/pi-data-search/references/providers.md:12-18,36-37` | source | high |
| Canonical starred-candidate inventory | `github-starred-portfolio` | ORCH-01 (#284) reuse, external-reuse evaluations (#202) | `github-starred-portfolio@f536a948:data/starred-repositories.json` (526 entries), `:data/list-membership.json`, `.github/workflows/refresh-starred.yml` (hourly) | source | high |
| Role identity, instructions, allowlists, launcher | `pi-ext-roles` (fork `74c98036` is the consumed authority; upstream `vekexasia` owns the engine contract) | `pi-extensible-workflows` passes roles; Pi startup selector | `pi-ext-roles@74c98036:package.json` (`@piewf/pi-ext-roles` 0.2.1); `pi-dotenv@3580d607:pi/agent/pi-packages.txt:76` (pins exactly `74c98036...`) | source | high |
| Persistent memory backend | `engram` (upstream `Gentleman-Programming`; local fork carries 0 commits) | `gentle-engram` npm package, `mem_*` tools | fork delta 0 ahead / 188 behind; `pi-dotenv@3580d607:docs/pi-ecosystem-ownership.md:24` ("Project-memory is the repository-memory contract, not a second backend") | upstream-claim + doc | high |
| Repository-centric memory contract (`.ai/`, `.engram/`, `aimem`) | `ai-memory-kit` | `/root/AGENTS.md`, `project-memory` skill, `aimem sync/bootstrap` | `ai-memory-kit@e34913bc:package.json` (`bin: aimem`); `docs/bootstrap.md:7,43` | source | high |
| Commit-time review gate | `gentleman-guardian-angel` (upstream `Gentleman-Programming`; fork 1 commit ahead) | `.gga` hooks, `agents/gga-pi` | fork delta 1/2; `pi-dotenv@3580d607:docs/pi-ecosystem-ownership.md:22` | upstream-claim + doc | medium |
| Harness configuration across non-Pi agents | `gentle-ai` (upstream `Gentleman-Programming`; local fork 0 commits) | `setup-ai` `gentle-ai` module, `npm:gentle-pi` | fork delta 0/473; `setup-ai@0efdb8a1:docs/modules.md:226-250` | upstream-claim + source | high |
| Repository bootstrap (new repo initialization) | **split, unowned** (see section 6) | EAHG-04 | `ai-memory-kit@e34913bc:docs/bootstrap.md:7-24`; `pi-herdr-orchestration@9c30b5f4:scripts/init-repo.mjs` -> `skills/pi-herdr-orchestrator/scripts/init-repository.mjs:34-42` (`--apply`, `--codegraph`, `--sqz`, `--bootstrap`) | source | high |
| Release and governance contract | **unowned as a contract**; each repo implements its own; extraction is EAHG-02 | all publishing repos | `pi-herdr-orchestration@9c30b5f4:CONTRIBUTING.md:48` ("Release ownership"); `.github/workflows/publish.yml` step order (see section 6) | source | high |
| Repository layout inventory (`ref/`, `fork/`, `local/`) | `darkrei-atlas` | operator navigation | `darkrei-atlas@e6703d24:README.md:1-20` | source | medium |

## 4. Explicit verdict: `pi-config-supreme` vs `pi-dotenv`

**Verdict: `pi-config-supreme` is SUPERSEDED. `pi-dotenv` is the configuration authority
today.** Confidence: high.

Documented, runtime and proposed states disagree, so each is stated separately:

| Layer | Claim | Evidence |
| --- | --- | --- |
| Documented (old) | `pi-config-supreme` README: "The repository is checked out directly at `~/.pi/agent`" | `pi-config-supreme@cd66a4bc:README.md:11` |
| Documented (current) | `pi-dotenv` README: "This checkout is the source of truth: `./setup_env.sh` ... writes managed configuration from here" | `pi-dotenv@3580d607:README.md:5` |
| Runtime | `~/.pi/agent` is a real directory (`ls -d /root/.pi/agent/.git` -> No such file); `sync_pi()` rsyncs a versioned allowlist over it and deliberately does not symlink | `setup_env.sh:328-334,430-450`; live `settings.json` present as a regular file |
| Runtime | Live config is dotenv-shaped: it registers `packages/pi-omplike-advisor`, a relative package that only exists in `pi-dotenv/pi/agent/packages/` | `/root/.pi/agent/settings.json` `packages[]` |
| Proposed | Governance docs land in this repository under `docs/agent-harness-governance/` (EAHG-13). That directory did not exist before this report | `ls docs/agent-harness-governance` -> absent at `9c30b5f4` |

Supporting negatives (each is one command, all returned zero hits):

- `git -C pi-dotenv grep -i config-supreme origin/dev` -> 0 matches.
- `grep -c config-supreme setup-ai.sh` (`setup-ai@0efdb8a1`) -> 0.
- `grep -rl config-supreme /root/.agents/skills` -> 0 files.
- `grep -c config-supreme /root/.pi/agent/settings.json /root/.pi/agent/AGENTS.md /root/.pi/agent/pi-packages.txt` -> 0 each.

Structural facts that make it unusable as an authority: last push 2026-07-26 (all other
harness repos: 2026-12-02..2026-12-10), no `dev` branch (violates the branch model in
`/root/.pi/agent/AGENTS.md`), no `.github/workflows` (no publication path), license
`NOASSERTION` on GitHub while `package.json` says MIT.

**Correction to the hypothesis:** the authority split is not "supreme vs dotenv". It is
two layers with one owner each: `pi-dotenv` owns *managed Pi configuration content*;
`setup-ai` owns *machine installation and module ordering*. `pi-dotenv` itself declares
this in `pi/agent/pi-packages.txt:19-24` ("pi-extensible-workflows, gentle-pi: setup-ai
owns these") and `setup_env.sh:443` ("setup-ai's `pi-workflows` module owns those").
`pi-config-supreme` owns nothing and can stay archived-in-place; no migration work is
required because no consumer references it.

Known limitation: `pi-dotenv:docs/pi-ecosystem-ownership.md` is the only self-described
ownership matrix in the ecosystem and is the closest prior art, but it is stale (names
Pi 1.4.0 while 1.8.0 is installed; names GGA v2.10.1; omits `setup-ai` as installer
owner). Treat it as evidence, not as the authority for this matrix.

## 5. Explicit verdict: remaining `data-research-stack` dependency on the `pi-data-search` path

**Verdict: the stack is no longer the research interface, but three real dependencies
remain. Two are legitimate (service endpoints, provider infrastructure), one is a
diverging duplicate that should not exist.** Confidence: high on presence, medium on
whether the duplicate is intentional.

Named dependencies:

1. **Service endpoints (legitimate, by contract).** `pi-data-search` calls stack-owned
   services: Crawl4AI `127.0.0.1:11235/crawl`, Playwright `:3000/scrape`, Lightpanda CDP
   `:9222`, Scrape_01 `:8787`, BrowserOS neo `:9010`/`:6080`, Firecrawl MCP `:3010`.
   Evidence: `pi-data-search@2001f89a:skills/pi-data-search/references/providers.md:12-18,36-37`.
   Category: source.
2. **Live runtime wiring (legitimate).** `/root/.pi/agent/mcp.json` configures
   `browseros-neo -> http://127.0.0.1:9010/mcp` and
   `firecrawl-local -> http://127.0.0.1:3010/mcp`, both stack services. Category: runtime.
3. **Divergent duplicate skill copy (residual shadow, not legitimate).**
   `data-research-stack@b6c97449` still ships `skills/pi-data-search/{SKILL.md,bin/search.mjs,references/providers.md}`.
   Blob hashes differ from the standalone owner:
   `git rev-parse origin/dev:skills/pi-data-search/SKILL.md` -> `820a81a1` (stack, 7971 bytes)
   vs `4964f9a8` (standalone, 4143 bytes). The installed copy matches the standalone
   repository, so the stack contains an orphaned older v2.0 variant with component-role
   and selection-weight tables that the owner no longer publishes.
   Category: source.

Ruled absent:

- **No provisioning dependency.** `grep -n -i data-research-stack` over
  `pi-dotenv@3580d607:setup_env.sh` returns 0 matches: installing the harness does not
  install, start or configure the stack.
- **No ownership overlap.** `pi-data-search@2001f89a:README.md:3-5` and
  `docs/evidence-and-blockers.md:8-9` state the split (skill/helper here, deployment and
  providers there), and `data-research-stack@b6c97449:docs/reusable-data-search.md:15`
  records the extraction was completed deliberately.

BLOCKED_UNVERIFIED: whether the stack endpoints are currently reachable. This ticket is
read-only and the host keeps Docker stopped by policy, so no `curl` against `:11235`,
`:3010`, `:9010` was attempted. Reachability is EAHG-05 territory (live inventory).

## 6. Hypothesis validation against source

| Hypothesis element | Verdict | Correction, tied to source |
| --- | --- | --- |
| Herdr = orchestration / graph / lifecycle | **partly correct** | Correct for repository orchestration, supervision, mailbox, lifecycle policy and the integration decision (`scripts/`, `skills/pi-herdr-orchestrator/`, `.ai/CONTEXT.md:6-9`). Wrong for the workflow graph engine and retries: `vekexasia/pi-extensible-workflows` owns execution ("PiWorkflow owns execution ... never a second scheduler", `pi-dotenv@3580d607:AGENTS.md:28`; `setup-ai@0efdb8a1:docs/modules.md:180`). |
| Dotenv = install / provisioning / config | **correct for config, incomplete for install** | `pi-dotenv` writes `~/.pi/agent` (`setup_env.sh:334`). Installation of Pi packages that `pi-dotenv` deliberately refuses to own is `setup-ai`'s (`pi-packages.txt:19-24`, `setup_env.sh:443`). |
| Skill Fit = skill discovery / compatibility | **partly correct** | Discovery/selection: yes (`pi-skill-fit@a82257cd:README.md:3`, `package.json`). Compatibility: not owned; `docs/design.md:50` documents the role-allowlist limitation and EAHG-07 inherits the decision. Placement/linking is `pi-dotenv`'s linker, not `pi-skill-fit`'s. |
| Model Fit = model / effort / budget evidence | **correct, with a boundary** | `pi-model-fit` owns the evidence and recommendation (`package.json`, `action.yml`, `README.md:3`). Model *access* (gateway, provider accounts) is `CLIProxyAPI` stack territory; `pi-model-fit` must not be read as owning a router (EAHG-11 is the router ticket). |
| Product Engineering = domain product workflows | **correct as owner, not yet as content** | `pi-product-engineering@85a20b4b` (pushed 2026-12-10T18:17Z, default branch `dev`) holds a scaffold only: `package.json`, `AGENTS.md`, `.ai/`, `.github/workflows/{check,publish}.yml`, no skill and no `skills/` path (`contents/skills?ref=dev` -> 404). The usable capability is still `multi-repo-product-workflow@1107aed8` (installed at `~/.agents/skills/multi-repo-product-workflow`). EAHG-03 must land the workflow content or point consumers at the existing skill. |
| Data Search = external evidence | **correct** | `pi-data-search@2001f89a:README.md:3-5`; live skill byte-identical to the owner's copy. The stack keeps provider infrastructure only (section 5). |
| Starred Portfolio = canonical external-candidate inventory | **correct, with a time-bound caveat** | `github-starred-portfolio@f536a948:data/starred-repositories.json` holds 526 entries; ORCH-01 (#284) recorded 578 starred / 82 relevant earlier, so counts move. The catalog mechanism is canonical; the numbers are snapshots. |

Additional findings that correct the ecosystem map (each source-backed):

1. **`setup-ai` was missing from the ticket's repo list and is a first-class owner**
   (machine installation). Without it, "installation" is attributed to the wrong repo.
2. **`ai-memory-kit` was missing and owns the repository-memory contract**, while `engram`
   owns only the backend. The local `engram` fork has 0 commits of its own.
3. **`pi-config-supreme` is dead weight**: no `dev` branch, no CI, no consumer.
4. **Repository bootstrap has two partial implementations and no owner**:
   `ai-memory-kit` (`aimem init` writes `.ai/`, `.engram/chunks/`, `AGENTS.md`, `.gga`,
   hooks: `docs/bootstrap.md:7-24`) and `pi-herdr-orchestration`
   (`skills/pi-herdr-orchestrator/scripts/init-repository.mjs` with `--apply`,
   `--codegraph`, `--sqz`, `--bootstrap`). Neither is universal; EAHG-04 must evolve one
   rather than add a third.
5. **Release contract is unowned and the known defect reproduces**:
   `pi-herdr-orchestration@9c30b5f4:.github/workflows/publish.yml` runs
   "Ensure GitHub Release with Detailed Changelog" (line 97) before
   "Publish to npm with trusted publishing (OIDC)" (line 112), exactly the ordering
   EAHG-02 names in its pain header.
6. **Name drift inside the installer**: `setup-ai@0efdb8a1:docs/modules.md:69,80` says
   `darkrei08/dotenv`, which returns HTTP 404; the code path is correct
   (`setup-ai.sh:93` `DOTENV_REPO=...darkrei08/pi-dotenv.git`, `:143`
   `DOTENV_DIR=.../pi-dotenv`). Documentation is the stale half here.

## 7. Repositories discovered beyond the ticket list

| Repository | Why it belongs to the map | Verification |
| --- | --- | --- |
| `setup-ai` | machine installer/module runner; owns `pi-workflows` and `gentle-ai` module installation | `gh api repos/darkrei08/setup-ai`; `docs/modules.md` |
| `ai-memory-kit` | repository memory contract, `aimem` CLI, hooks | `gh api repos/darkrei08/ai-memory-kit`; `docs/bootstrap.md` |
| `multi-repo-product-workflow` | the only non-empty product-workflow skill today | `gh api repos/darkrei08/multi-repo-product-workflow`; live install |
| `darkrei-atlas` | `/root/git` layout index with `ref/`/`fork/`/`local/` convention | `README.md:1-20` |
| `cliproxy-stack`, `cliproxy-store`, `CLIProxyAPI` (fork) | model access infrastructure that `pi-model-fit` reports on | repo descriptions; `pi-model-fit` catalog consumer |
| `Engineering-Excellence` (fork of `micio86dev`) | engineering standard skill installed by `setup-ai` `skills` module | `gh api` parent; `setup-ai@0efdb8a1:setup-ai.sh` skills block |

Out of scope by this ticket and left unclassified on purpose: business/product repos
(`apt-*`, `cron-alloggiati-*`, `polform`, `cv-kit`, `waforge`), infrastructure playbooks
(`proxmox-*`, `remote-access-playbook`, `tether*`), and the second-brain stack. They are
not agent-harness capabilities.

## 8. Open decisions this report hands downstream

| Downstream | What it inherits from here |
| --- | --- |
| EAHG-02 (#302) release/governance contract | No contract owner exists; `pi-herdr-orchestration:CONTRIBUTING.md:48` + `docs/releasing.md` are the current documented reference; `publish.yml:97` vs `:112` ordering defect reproduces |
| EAHG-03 (#304) scaffold `pi-product-engineering` | Owner repo now has a scaffold at `85a20b4b` (dev) but no workflow skill; the live capability sits in `multi-repo-product-workflow` and must be migrated or referenced, not duplicated. Two agents touched this repo in the same hour: the scaffold landed during this investigation |
| EAHG-04 (#305) universal bootstrap | Two partial implementations (`aimem init/bootstrap`, `init-repository.mjs`); no single owner. Do not add a third |
| EAHG-05 (#303) live inventory | Runtime wiring proven here: `mcp.json` endpoints, `~/.agents/skills` copies, `settings.json` package set |
| EAHG-07 (#307) skill compatibility | Unowned. `pi-skill-fit` selection is separate from compatibility; `pi-dotenv` linker owns placement only |
| EAHG-11 (#311) relay virtual-model | `pi-model-fit` owns evidence, not routing; gateway stack is separate infrastructure |
| EAHG-12 (#312) unified lifecycle | `pi-herdr-orchestration` owns repository lifecycle policy; `pi-extensible-workflows` owns per-workflow state; #138 findings still apply |

## 9. BLOCKED_UNVERIFIED and limitations

1. **Stack endpoint reachability** - not probed (read-only ticket, Docker kept stopped).
   EAHG-05.
2. **`cliproxy-stack` / `cliproxy-store` internals** - inspected by description only, not
   by content. Not a harness capability owner, so left shallow deliberately.
3. **`gentle-ai`, `engram`, GGA behaviour** - forks are behind upstream; this ticket did
   not read their `main` implementations, only fork deltas and the installed consumers.
   Ownership claim is upstream-claim level, not source level.
4. **Whether the stack's duplicate skill copy is intentional** - presence and divergence
   proven, intent not. Recorded as a residual, not as a defect to fix here.
5. **`pi-skill-fit` runtime behaviour in Pi 1.8.0** - only file-level evidence read; the
   documented `before_agent_start` role limitation was not re-run. EAHG-07.
6. **Counts are snapshots**: 526 starred entries, 99 owned repos, 18 repos inspected in
   depth. Everything else in the 99 is unchanged by this ticket's conclusions.

## 10. Reproduction commands

```bash
# inventory (bounded)
gh repo list darkrei08 --limit 200 --json name,isFork,primaryLanguage,pushedAt
gh api repos/darkrei08/<repo>/branches/dev --jq .commit.sha
gh api repos/<upstream>/compare/<default>...darkrei08:dev --jq '{ahead_by,behind_by}'

# config authority
git -C /root/.herdr/worktrees/pi-dotenv/dev grep -i -c config-supreme origin/dev
grep -c config-supreme /root/.pi/agent/settings.json
ls -d /root/.pi/agent/.git            # expected: absent
git -C /root/.herdr/worktrees/pi-dotenv/dev show origin/dev:setup_env.sh | sed -n '328,334p'

# data-search residual
git -C /root/.herdr/worktrees/pi-data-search/worktree-dev rev-parse origin/dev:skills/pi-data-search/SKILL.md
git -C /root/git/personale/data-research-stack rev-parse origin/dev:skills/pi-data-search/SKILL.md
git -C /root/.herdr/worktrees/pi-dotenv/dev show origin/dev:setup_env.sh | grep -c data-research-stack   # expected: 0

# empty owner repo
gh api repos/darkrei08/pi-product-engineering --jq '{default_branch,size,pushed_at}'
gh api repos/darkrei08/pi-product-engineering/contents/skills?ref=dev   # 404: no workflow skill yet
```

No build, install or apply command was run. Nothing outside this worktree was written.
