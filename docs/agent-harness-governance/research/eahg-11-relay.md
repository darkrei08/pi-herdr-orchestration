# EAHG-11: relay virtual-model investigation and ADR proposal

Ticket: [#311](https://github.com/darkrei08/pi-herdr-orchestration/issues/311) | Parent map: [#300](https://github.com/darkrei08/pi-herdr-orchestration/issues/300)
Branch: `research/eahg-11-relay` at `54067175004b70f329fdd5ca7b7b35939021ca5d` (base `origin/dev`)
Collected: 2026-12-11T07:31Z to 2026-12-11T07:45Z (UTC) | Mode: read-only outside this worktree; no installs, no config changes, no PoC execution, no inference probes

## Verdict in one line

Pi 1.8.0 really supports `pi.registerVirtualModel()` with per-request, conversation-preserving
routing (including the planning-to-implementation handoff in the bundled `jev-router.ts`), but
this ticket **rejects a new autonomous relay/router component**: the justified owner split is
already occupied, and only an explicit, deterministic phase transition inside existing owners is
proposable. The ADR in section 5 is `proposed`, not accepted. No router code is written here.

## 1. Scope and method

Question (#311): does installed Pi support `pi.registerVirtualModel()` with conversation-preserving
provider switching, and is any new component justified over explicit task-phase transitions against
`pi-model-fit`, `pi-ext-roles`, `pi-extensible-workflows`, existing HA routing, Herdr delegation,
and llmfit?

Method, in order:

1. Issue and prior verdicts read first: #311 (via `gh issue view --json`), EAHG-01 ownership
   report (capability rows for model evidence, roles, workflow engine, gateway), EAHG-05 inventory
   sections 3-4 (routing/aliases, compaction).
2. Installed Pi 1.8.0 source and docs under
   `/root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/`
   (`docs/virtual-models.md`, `examples/extensions/jev-router.ts`,
   `dist/core/virtual-models.d.ts`, `dist/core/model-runtime.js`,
   `dist/core/agent-session.js`, `dist/core/extensions/types.d.ts`, `CHANGELOG.md`), plus
   `@earendil-works/pi-ai/dist/api/transform-messages.js` for cross-model replay.
3. Existing routing owners at their installed revisions: `pi-ext-roles` (git checkout
   `58b4031932ba887c24eb26b31b8a82461f644f0a`), `pi-extensible-workflows` 6.4.0 (npm install),
   `pi-model-fit` 0.6.0 (npm install, `SKILL.md`/`README.md`), local HA preflight
   (`/root/.pi/agent/extensions/model-preflight.mjs`, `/root/.pi/agent/pi-ha-role-groups.json`),
   `@sting8k/pi-vcc` 0.13.1 (compaction owner per EAHG-05).
4. GitHub state only via `gh` (issue, llmfit repo/readme, upstream Pi and owner-repo dev SHAs).
   Online tools actually used: `web_search` (returned matched upstream Pi virtual-models docs);
   `exa` attempted once and failed (`Missing EXA_API_KEY or exaApiKey in ~/.pi/web-search.json`),
   so no exa evidence is cited. `rich_fetch` and the `pi-data-search` skill were not invoked.
   That is stated here once and not repeated as if coverage were broader than it was.

Evidence categories: `source` (installed code at a pinned revision), `doc` (installed prose),
`runtime` (live host files), `online-upstream-claim` (web/gh answer about upstream). No finding
in this report is based on a live inference probe; no paid call was made.

## 2. Claim-by-claim verification table

Verdicts: **supported** = proven in installed source/doc; **refuted** = contradicted; **unverified**
= not proven by available evidence (never silently upgraded). Confidence is per row.

| # | Claim | Verdict | Evidence (path:line, revision) | Category / confidence | Limitations |
|---|---|---|---|---|---|
| C1 | `pi.registerVirtualModel()` exists in installed Pi and ships a planning->implementation router example | **supported** | `docs/virtual-models.md:37,93`; `examples/extensions/jev-router.ts:91` (`pi.registerVirtualModel<JevState>({...})`); `dist/core/extensions/types.d.ts:1467-1469,1699`; Pi 1.8.0 | source+doc / high | Example requires TypeSafe credentials + Codex login (`jev-router.ts:19`); not run here |
| C2 | A virtual model picks a physical model+thinking per request; selection and dispatch are recorded separately | **supported** | `docs/virtual-models.md:9-23` (selection in `model_change`, dispatch on each assistant message `provider/api/model/thinkingLevel`); `dist/core/virtual-models.d.ts:1-11` | source+doc / high | `ctx.model` names the virtual model while messages name the physical one; consumers that read only `ctx.model` misattribute cost/model |
| C3 | Conversation is preserved across a provider/model switch mid-conversation (replay is defined) | **supported (mechanism), unverified (live quality)** | `docs/virtual-models.md:25` ("replaying a conversation across different physical models works the same as after a manual model switch"); `dist/core/agent-session.js:537-560` (per-request `resolveModel` in `prepareRequest`, selection stays in agent state) | source / high for mechanism, low for output quality | No live cross-provider probe ran; T4 below |
| C4 | Tool results survive a switch; orphaned tool calls are made safe on replay | **supported** | `@earendil-works/pi-ai/dist/api/transform-messages.js:86-95` (toolResult id normalization), `:148-210` (synthetic "No result provided" for orphaned calls); `docs/virtual-models.md:67-84` (`continuation` reason after tool results) | source / high | Synthetic results are lossy by design; a switch mid-tool-batch can change what the next model sees |
| C5 | Thinking blocks/signatures do not leak across models; they are dropped or unsigned for a different model | **supported** | `transform-messages.js:96-135` (`!isSameModel` drops thinking, strips `thoughtSignature`, downgrades text); `docs/virtual-models.md:84` (returning `previous` keeps signatures valid only within the same physical model) | source / high | Cross-model switch therefore discards signed reasoning context; quality effect unverified live |
| C6 | Switching costs one prompt-cache miss; sticky routing avoids repeated misses | **supported** | `docs/virtual-models.md:84` ("Switching models between turns is allowed but loses the prompt cache"); `jev-router.ts:9-12` ("switches once and accepts a single prompt-cache miss"); `docs/virtual-models.md:44-48` (sticky `previous`/`failed` pattern) | doc+source / high | No measured cache-hit or cost delta on this host; quota impact is T3 |
| C7 | Context window follows the routed physical model; Pi compacts before sending if the target is too small | **supported** | `docs/virtual-models.md:29` (limits of latest physical responder; compaction uses routed model's limits; compacts first, route stays); `agent-session.js:555-559` (`_exceedsCompactionThreshold(route.model, ...)` before dispatch) | source+doc / high | Virtual model's declared `contextWindow` is only pre-first-response (`virtual-models.d.ts:101-107`); a small-window implementation model can force compaction the planner did not need |
| C8 | `route(request, ctx)` receives reason/previous/failed/state/messages/signal; state persists on the session branch and survives compaction and forks | **supported** | `virtual-models.d.ts:41-85`; `docs/virtual-models.md:67-115`; `agent-session.js:546-554` (state read from branch, `appendCustomEntry(VIRTUAL_MODEL_STATE_ENTRY)` before send) | source / high | State is stored before the request is sent and stays stored if it fails (`docs/virtual-models.md:110-112`) - a failed transition is not rolled back automatically |
| C9 | Deterministic transitions are expressible (e.g. first successful edit) without any classifier | **supported** | `jev-router.ts:58-104` (`editedThisTurn()` over toolResult messages flips `planning`->`implementation` once); `docs/virtual-models.md:93-104` (phase-state example) | source / high | Deterministic only if the rule is; the same example also uses a probabilistic classifier for the initial plan (C11) |
| C10 | Retry and cancellation are routed, not opaque: `retry` carries the failed message; request `signal` is passed to the router | **supported** | `virtual-models.d.ts:53-62,76-85`; `docs/virtual-models.md:72-84` (retry may switch model on overload/overflow error); `model-runtime.js:749-770` (`resolveModel` builds `failed` from the failed assistant message); `jev-router.ts:74` (classifier honors `signal`) | source / high | If `route()` throws or returns a virtual/uncredentialed model the request ends with an error (`docs/virtual-models.md:86`, `model-runtime.js:767-770`); no automatic safe fallback is defined by Pi |
| C11 | A local classifier reliably picks planning complexity (Jev `>= 0.5` -> Sol) | **unverified** | `jev-router.ts:63-82` (TypeSafe `jev-latest`, fallback Terra when absent or non-`stop`); `docs/virtual-models.md:118` ("adds latency before the first token") | source for mechanism / **low for reliability** | No benchmark, accuracy, latency, or cost measurement on this host; threshold 0.5 is asserted in example code, not evidence |
| C12 | Quota/availability are enforced by the virtual-model mechanism itself | **refuted as stated** | `model-runtime.js:767-770` throws only when the target provider has no credentials; entitlement/inference/quota are separate gates owned by `pi-model-fit` (`SKILL.md:21,31-34`) and HA preflight (section 3) | source / high | A credentialed but quota-exhausted or plan-ineligible target passes `resolveModel` and fails at the provider, mid-turn |
| C13 | Compaction stays owned by pi-vcc and is unaffected by virtual selection | **partly refuted** | `@sting8k/pi-vcc/src/hooks/before-compact.ts:474-490` (`session_before_compact`, `overrideDefaultCompaction`, provider check reads `ctx.model.provider`); `agent-session.js:295-296,555-559` (Pi core routes summarization as `direct` and thresholds on the routed model); EAHG-05 section 4 (pi-vcc effective owner, Pi settings still supply budget) | source+runtime / medium | Under a virtual selection `ctx.model.provider` is the virtual provider (e.g. `jev`, `workflow`), so pi-vcc `skipForProviders` matching is unverified against virtual providers; `direct` routing in the example sends summaries to the cheap model (`jev-router.ts:97`) |
| C14 | Role/alias resolution already exists and does not need a relay | **supported** | `pi-ext-roles/src/utils.ts:92-113` (`resolveModelReference`: chain, cycle detection, `:effort` override); `pi-ext-roles/src/roles.ts:431-441`; `pi-extensible-workflows/src/host.ts:261-281` (static aliases already registered as virtual models under provider `workflow`, `src/utils.ts:190`) | source / high | The 5 contested `*-model` keys (EAHG-05 section 3) remain unresolved by either owner; a relay must not paper over that collision |
| C15 | PiWorkflow already uses `registerVirtualModel` for alias listing, so "no router exists" is false | **supported** | `pi-extensible-workflows/src/host.ts:261-281,333` (`registerAliasVirtualModels` at load, per-request settings re-read); guarded by feature check (`asFn(pi.registerVirtualModel)`, no-op on older Pi) | source / high | Alias-as-virtual-model is a static 1:1 listing, not a phase transition; it proves the mechanism is already consumed, not that phased routing is adopted |
| C16 | Registering a virtual model or routing cross-provider is privacy-neutral | **refuted** | `docs/virtual-models.md:69-78` (`messages` includes system messages for every request); `virtual-models.d.ts:1-11` (only physical models reach providers, but the full conversation is what is sent); `model-runtime.js:764-770` (any credentialed physical target is allowed) | source+doc / high | A plan->implement switch across providers sends the whole prior conversation (incl. system prompt and tool results) to a second billing/provider domain unless the router/policy forbids that pair; Pi core imposes no pair allowlist |
| C17 | Virtual models are stable, non-experimental Pi surface in 1.8.0 | **unverified / at risk** | `CHANGELOG.md:947` ("Added **experimental** virtual models"); `CHANGELOG.md:939` (feature entry, 0.99.0) | doc / medium | "Experimental" at introduction with no later stability note found in 1.8.0 docs read; PoC must pin Pi 1.8.0 and re-verify on upgrade |
| C18 | llmfit justifies or replaces a Pi relay | **refuted** | `gh repo view AlexsJones/llmfit`: "find what runs on your hardware" (CPU/RAM/VRAM fit for local models); README via `gh api .../readme` decoded at HEAD `1926a0cd` | online-upstream-claim (via gh) / high | llmfit scores local-hardware fit and serving; it has no Pi session, provider-switch, quota, or conversation semantics. Relevant only if a local model were a routing target, which is out of scope here |

## 3. Capability owner split (EAHG-01 verdicts applied)

One owner per capability. "Relay" earns no new row; it is a mechanism inside PiCore, consumed by
the existing owners.

| Capability | Single owner | What it already does | Evidence | Gap a relay would (not) close |
|---|---|---|---|---|
| Selection policy (which model/effort per role, quota/entitlement gates) | `pi-model-fit` | Evidence, gates (`Pi-listed`/`entitled`/`inference-verified`/`quota-verified` kept separate), plan/quota attribution, recommendations; never a runtime router | EAHG-01 section 3 (model-access row: "must not be read as owning a router"); `pi-model-fit@0.6.0 SKILL.md:21-44`, `README.md:3` | None. A relay that picks models without these gates re-introduces the opaque router #311 warns about (C12) |
| Runtime routing mechanism (per-request dispatch, state, replay transform) | Pi core 1.8.0 (`registerVirtualModel`) | `resolveModel`, branch state, `transform-messages` cross-model handling, compaction threshold on routed model | C1-C10 | None needed. This is upstream mechanism, not a new owned component |
| Alias listing as selectable virtual models | `pi-extensible-workflows` | Registers each static workflow alias as provider `workflow/<alias>`, re-reads settings per request | C15 | Phased (conditional) routing is not implemented there; see ADR |
| Role identity + alias resolution for named agents | `pi-ext-roles` | `<role>-model` aliases, chained/cycle-checked resolution, launcher | C14 | 5 contested keys vs workflows (EAHG-05) - an ownership defect, not a relay feature |
| Availability/quota failover for a role route | HA preflight + `pi-ha-role-groups.json` (local) | Role->group binding, fail-closed when a bound role has no group, `setModel` to fallback route | `/root/.pi/agent/extensions/model-preflight.mjs:70-90,394,460-468`; EAHG-05 section 3 | Session-level preflight, not per-request mid-conversation switching; complementary, not competing |
| Conversation/session (selection, messages, resume, forks) | Pi core session manager | `model_change` selection restore, physical dispatch on messages, branch state for routers, fallback to last physical model if virtual unregistered | `docs/virtual-models.md:25-27`; `virtual-models.d.ts:96-115` | Resume without the extension silently falls back to the last physical model - operators must know the extension is load-bearing |
| Phase transitions (plan vs build as workflow steps) | `pi-extensible-workflows` / `pi-ext-roles` (explicit) | Workflow phases and per-agent model selection at agent launch; Herdr mailbox lifecycle in this repo | EAHG-01 sections 3,6; C14-C15 | The only legitimate relay-shaped gap: a deterministic mid-session handoff without ending the session. Explicit phase transitions (new agent/session per phase) already cover the general case at higher context-transfer cost |
| Compaction | `@sting8k/pi-vcc` (effective), Pi core (threshold/routing) | `overrideDefaultCompaction=true`; Pi core thresholds on routed model and routes summaries as `direct` | C13; EAHG-05 section 4 | Virtual-provider interaction with pi-vcc provider checks is unverified (T2) |
| Model access infrastructure (gateway/accounts) | CLIProxyAPI stack | Catalog, credentials, `fastModelIds` | EAHG-01 section 3; EAHG-05 section 3 | A relay target must be a gateway-listed, credentialed, gate-passing route; the relay grants nothing |

## 4. Comparative analysis (short)

- **pi-model-fit**: policy/evidence owner. Its own contract forbids collapsing gates into
  `available` and forbids silent substitution of an unavailable route. Any relay must consume a
  pi-model-fit-approved pair (planning route, implementation route) rather than classify-and-pick.
- **pi-ext-roles**: resolves a named role to one route at launch. It has no mid-session phase
  concept; adding one there would duplicate PiWorkflow phases.
- **pi-extensible-workflows**: already consumes `registerVirtualModel` for static aliases and owns
  phases/retries/recovery. A phased virtual model belongs here (if anywhere), behind its existing
  alias validation, not in a new package.
- **HA routing / model-preflight**: availability failover at selection time, role-bound and
  fail-closed. It answers "is this route usable now", orthogonally to "which phase are we in".
  The GGA failover observed in EAHG-05 (primary quota exhausted -> fallback answered) is exactly
  the failure class a relay must not hide: `retry` routing may switch models, but quota verdicts
  stay HA/pi-model-fit territory (C12).
- **Herdr delegation (this repo)**: orchestration, mailbox, lifecycle. Delegation already moves
  work between sessions/models explicitly, with a visible handoff artifact. A silent in-session
  switch is strictly less auditable; it wins only on context continuity, which C3-C5 show is
  partial (thinking dropped cross-model, cache lost, possible compaction).
- **llmfit** (`AlexsJones/llmfit`, MIT, HEAD `1926a0cd595a672642bf65948411d8d07e23057d` via
  `gh`): local-hardware model fitting/serving. No overlap with Pi provider routing; rejected as
  evidence for a relay (C18). It would become relevant only for a future local-model target, owned
  by pi-model-fit evidence, not by a router.
- **Upstream Pi docs online**: `web_search` returned the same `virtual-models.md` contract
  (github.com/earendil-works/pi). Online-upstream-claim, consistent with installed 1.8.0; installed
  source governs where they differ.

Net: every sub-capability a relay needs already has an owner. The single uncovered shape is a
**deterministic, explicit, one-way phase handoff inside one session** (plan model -> implementation
model after a named, observable event), which the bundled example proves Pi can express. That is
narrower than "a router" and must not grow a classifier, a policy engine, or a second alias table.

## 5. ADR (proposed)

### ADR-001: No new relay/router component; allow one deterministic phased virtual model inside pi-extensible-workflows, subject to PoC

Status: **proposed** (this ticket proposes; it does not accept or implement).
Date: 2026-12-11. Ticket: #311. Supersedes: none. Reopens: only via the PoC gates in section 6.

Context: #311 pain header - an unverified relay could become a second opaque router duplicating
pi-model-fit, pi-ext-roles, PiWorkflow and Herdr supervision, or silently break thinking blocks,
caches and compaction. Verification (section 2) shows the Pi mechanism is real and already consumed
for static aliases, while classifier reliability, quota gating, pi-vcc interaction and cross-provider
privacy are unproven or refuted as safe-by-default.

Decision:

1. **REJECT** any new relay/router package, autonomous classifier-based switching, and any model
   selection outside pi-model-fit gates + HA availability. No new alias table, no new settings
   surface, no second scheduler (EAHG-01 boundary).
2. **Propose** (not adopt) a single deterministic phased virtual model owned by
   `pi-extensible-workflows`, reusing its existing alias virtual-model registration, where:
   - the planning and implementation routes are named pi-model-fit-approved aliases, resolved per
     request through the existing alias resolver (never raw provider strings in router code);
   - the transition condition is explicit and observable in the transcript (default: first
     successful `edit`/`write` tool result, as in `jev-router.ts:49-82`), one-way, at most once
     per session branch, recorded in router state;
   - `continuation`/`retry` stick to the current phase model; `direct` (compaction summaries)
     routes to a named summary model, not silently to the cheap implementation model;
   - cross-provider pairs require an explicit allowlist entry in the owning settings file;
     absent an entry, both phases must share a provider domain.
3. Explicit phase transitions (new agent/session per phase, Herdr/PiWorkflow-owned) remain the
   default. The phased virtual model is justified only if the section 6 PoC beats that baseline on
   its acceptance criteria within budget.

Consequences if accepted later: one more conditional path in the workflow alias mechanism (tested
there, not in this repo); operators must keep the extension loaded or resume falls back to the last
physical model (C2/C3); thinking signatures and prompt cache are lost at the single handoff (known,
priced into PoC). Consequences of rejecting outright: planning->implementation stays two sessions
with an explicit handoff artifact - auditable, slightly more context transfer cost.

Alternatives considered: (a) status quo explicit transitions only - retained as default;
(b) adopt `jev-router.ts` as-is - rejected: TypeSafe/Codex-specific, classifier-unverified (C11),
summary-to-cheap-model default (C13), no pi-model-fit/HA gating; (c) new relay package - rejected
per decision 1; (d) llmfit-based selection - rejected (C18).

## 6. Bounded PoC proposal (requires separate authorization and budget; not executed here)

Scope: a throwaway extension in a scratch worktree (never merged from the PoC), implemented as a
PiWorkflow-owned alias variant per ADR-001 decision 2, exercised against the cheapest approved
routes. No production settings change, no default-model change, no `jev-router.ts` copy.

Budget caps (hard stops, reached = stop and report, do not extend silently):

- Wall clock: max 1 working day of agent time; max 3 calendar days elapsed.
- Inference: max 30 model requests total across both compared arms; max 2 distinct paid routes;
  max USD 5 equivalent spend (or the plan-quota equivalent recorded before the first call);
  zero calls on any route pi-model-fit/HA marks quota-unknown for automatic use.
- Sessions: max 2 test sessions (one per arm), non-production worktree, no real credentials beyond
  those already configured on this host; no `/login`, no config writes outside the scratch dir.

Acceptance criteria (all must pass; measured, not asserted):

| # | Criterion | Pass condition |
|---|---|---|
| A1 | Conversation preservation | Same task run to completion in both arms; no API error from replayed history at the handoff; tool results after the switch are acted on correctly |
| A2 | Thinking/cache behaviour | Exactly one cache miss attributable to the handoff (provider usage counters); no cross-model thinking-signature errors; dropped-thinking effect noted, not hidden |
| A3 | Context/compaction | No compaction triggered solely by the smaller window, OR if triggered, pi-vcc summary quality is human-checked acceptable and the `direct` summary route is the named summary model |
| A4 | Determinism | Transition fires exactly once, only after a successful edit/write; replaying the same transcript prefix yields the same route sequence (offline route-simulation over recorded messages) |
| A5 | Failure behaviour | Forced router throw and forced quota-style provider error each end in a visible error state with state intact (no silent wrong-model continuation); cancel (`signal`) stops a classifier-free route immediately |
| A6 | Cost/benefit vs baseline | Total tokens+cache-miss cost of phased arm <= explicit-two-session arm on the same task, with equal task outcome (tests pass in scratch repo) |
| A7 | Privacy | Both routes same provider domain, or cross-provider pair explicitly allowlisted in PoC settings; report names every domain the conversation reached |

Kill criteria (any one stops the PoC and converts the ADR to rejected):

- K1: A1/A2 fails (replay errors, repeated cache misses, or signature failures at the provider).
- K2: Compaction fires at handoff and degrades the task, or summary routing cannot be pinned to the
  named summary model.
- K3: Phased arm costs more than baseline (A6) or needs the classifier to pass any criterion.
- K4: Any criterion needs a quota-unknown, unentitled, or unlisted route; or spend/request cap hit.
- K5: Pi 1.8.0 virtual-model behaviour differs from section 2 source at runtime (mechanism drift).

If the PoC passes, the follow-up is a normal implementation ticket in `pi-extensible-workflows`
(extension code + tests there), with this report as evidence. If it is not authorized, the ADR stays
`proposed` and explicit transitions remain the only sanctioned pattern; nothing is lost, because no
owner currently lacks a capability (section 3).

## 7. Evidence register (per finding)

Collected 2026-12-11T07:31-07:45Z. "Downstream" = the ticket that inherits the open item.
All commands are read-only; paths are absolute on this host unless `repo@sha` is stated.

| ID | Identity / branch+revision | Source path+line | Exact verification command | Category | Confidence | Limitations | Downstream |
|---|---|---|---|---|---|---|---|
| F1 | Pi 1.8.0, `install/releases/1.8.0` | `docs/virtual-models.md:37,61-118`; `examples/extensions/jev-router.ts:91` | `grep -rn registerVirtualModel /root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/{dist,docs,examples}` | source+doc | high | Example not executed; needs TypeSafe+Codex credentials | PoC (sec. 6) |
| F2 | Pi 1.8.0 | `dist/core/virtual-models.d.ts:34-107`; `dist/core/model-runtime.js:707-770` | `sed -n '700,820p' .../dist/core/model-runtime.js` | source | high | Types are the contract; runtime probe absent | PoC A5 |
| F3 | Pi 1.8.0 | `dist/core/agent-session.js:295-296,537-560` (route, state store, threshold compaction) | `sed -n '520,620p' .../dist/core/agent-session.js` | source | high | Line numbers from shipped `.js`; `.ts` upstream may differ | PoC A3/A5 |
| F4 | pi-ai (bundled with Pi 1.8.0) | `dist/api/transform-messages.js:79-210` | `grep -n thinking .../pi-ai/dist/api/transform-messages.js` | source | high | Provider-specific signature handling beyond this file not audited | PoC A2 |
| F5 | pi-ext-roles `58b4031932ba` (branch `chore/toolchain-npm12-normalisation`) | `src/utils.ts:92-113`; `src/roles.ts:431-441` | `grep -rn "resolveModelReference\|modelAliases" .../pi-ext-roles/src` | source | high | Older than EAHG-01-pinned dev `74c98036`; installed checkout governs runtime claims | EAHG-07 (contested keys) |
| F6 | pi-extensible-workflows 6.4.0 (npm; upstream fork dev `c2178e54` via gh) | `src/host.ts:261-281,333`; `src/utils.ts:190` | `grep -rn registerVirtualModel .../pi-extensible-workflows/src` | source | high | npm build vs fork dev may drift; local behaviour is the npm copy | ADR-001 owner |
| F7 | pi-model-fit 0.6.0 (npm; dev `542f87ae` via gh) | `SKILL.md:21,31-44,93-97`; `README.md:3` | `grep -n "quota-verified\|available" .../pi-model-fit/SKILL.md` | source+doc | high | Gate semantics are policy text; no live inventory/preflight run in this ticket (read-only, no inference) | PoC budget gate |
| F8 | Local HA preflight (runtime) | `/root/.pi/agent/extensions/model-preflight.mjs:70-90,394,460-468`; `/root/.pi/agent/pi-ha-role-groups.json` | `grep -n failover /root/.pi/agent/extensions/model-preflight.mjs` | runtime | medium | Preflight invocation behaviour taken from code+EAHG-05, not re-run | PoC A7/K4 |
| F9 | @sting8k/pi-vcc 0.13.1 | `src/hooks/before-compact.ts:474-490`; `src/core/settings.ts:22,64` | `grep -rn overrideDefaultCompaction .../pi-vcc/src` | source | medium | Virtual-provider interaction unverified (C13/T2) | PoC A3/K2 |
| F10 | EAHG-01 report, this repo `9c30b5f4` lineage | `eahg-01-ownership.md` sections 3,6,8 | read of issued report file | doc | high | ownership claims at pinned SHAs in that report, not re-derived here | sec. 3 |
| F11 | EAHG-05 report | `eahg-05-inventory.md` sections 3-4 | `grep -n -i "model routing\|compaction" .../eahg-05-inventory.md` | doc+runtime | high | Snapshot of 2026-12-10 host; counts drift | C13/C14 |
| F12 | Upstream Pi (online) | `github.com/earendil-works/pi` `virtual-models.md` (blob via gh `ccd9a645`) | `tools.web_search("earendil-works pi registerVirtualModel virtual models")`; `gh api repos/earendil-works/pi/contents/packages/coding-agent/docs/virtual-models.md` | online-upstream-claim | medium | web_search is a claim channel; installed 1.8.0 source (F1-F4) governs. `exa` unavailable (missing key), not used | none |
| F13 | AlexsJones/llmfit HEAD `1926a0cd` via gh | repo description + README (hardware fit, local serving) | `gh repo view AlexsJones/llmfit --json ...`; `gh api repos/AlexsJones/llmfit/readme` | online-upstream-claim (via gh) | high | README is base64 via API; decoded content summarized, not quoted at length | C18 |
| F14 | This worktree `54067175004b` | `docs/agent-harness-governance/research/eahg-11-relay.md` (this file) | `git -C .../eahg-11 log --oneline -1` | source | high | n/a | #311 closure |

## 8. Gaps and BLOCKED_UNVERIFIED

- T1 **Live cross-provider replay quality** - BLOCKED_UNVERIFIED: no inference probe ran in this
  read-only ticket. Mechanism is source-proven (C3-C5); output quality, provider signature
  acceptance for the specific target pairs, and cache-miss cost are PoC A1/A2.
- T2 **pi-vcc x virtual provider** - BLOCKED_UNVERIFIED: whether `skipForProviders` and pi-vcc
  calibration behave under a virtual `ctx.model` (C13). PoC A3/K2.
- T3 **Quota/cost of a handoff on this host's plans** - BLOCKED_UNVERIFIED: pi-model-fit gates were
  read, not executed against live plan endpoints; no route is certified quota-known here.
- T4 **Classifier reliability** - BLOCKED_UNVERIFIED (C11): no Jev accuracy/latency evidence; the
  ADR therefore forbids classifier-dependent transitions.
- T5 **Stability of the virtual-model API** - CHANGELOG calls it experimental at introduction
  (C17); no deprecation/stability statement was found in the 1.8.0 docs read. Re-verify per Pi
  upgrade; pin PoC to 1.8.0.
- T6 **Contested alias keys** (EAHG-05 section 3): 5 `*-model` keys defined differently by
  pi-ext-roles and pi-extensible-workflows. A phased alias must not be added until precedence is
  owned (EAHG-07). This report does not resolve it.
- Online coverage limit: `exa` unavailable (missing `EXA_API_KEY`); `web_search` + `gh` only.
  No anonymous GitHub fetches were used for repository state.

## 9. Reproduction commands

```bash
# issue + prior verdicts
gh issue view 311 --repo darkrei08/pi-herdr-orchestration --json number,title,body,state,labels,url
# (read) eahg-01-ownership.md sections 3/6/8; eahg-05-inventory.md sections 3-4

# Pi mechanism (installed 1.8.0)
grep -rn registerVirtualModel /root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/dist /root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/docs /root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/examples
sed -n '700,820p' /root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/dist/core/model-runtime.js
sed -n '520,620p' /root/.pi/agent/install/releases/1.8.0/node_modules/@earendil-works/pi-coding-agent/dist/core/agent-session.js

# existing owners
grep -rn "resolveModelReference" /root/.pi/agent/git/github.com/darkrei08/pi-ext-roles/src
grep -rn registerVirtualModel /root/.pi/agent/npm/node_modules/pi-extensible-workflows/src
grep -rn overrideDefaultCompaction /root/.pi/agent/npm/node_modules/@sting8k/pi-vcc/src

# llmfit via gh only
gh repo view AlexsJones/llmfit --json nameWithOwner,description,licenseInfo,pushedAt,url
gh api repos/AlexsJones/llmfit/commits/HEAD --jq .sha
```

No build, install, inference, config-write, push, merge, or tag command was run. Writes are this
file only, in `/root/.herdr/worktrees/pi-herdr-orchestration/eahg-11`, committed locally on
`research/eahg-11-relay`.
