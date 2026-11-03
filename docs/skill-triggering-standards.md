# Skill-triggering standards for the development flow

Status: research note, 2026-11-03

This document answers two questions:

1. What externally documented rules exist for discovering, loading, and invoking agent skills?
2. How should those rules map onto this repository's Chart, Spec, Implement, Verify, Review, Deliver, and Close phases?

## Executive summary

- There is now a published Agent Skills format with `SKILL.md`, YAML `name`, and `description` fields. The specification is at [agentskills.io/specification](https://agentskills.io/specification).
- Anthropic and OpenAI document the same broad pattern: keep lightweight metadata available for discovery, load full instructions only after relevance is established, and put detailed resources behind further reads. See [Anthropic Agent Skills](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview) and [OpenAI Build skills](https://developers.openai.com/codex/skills/).
- The term “graph engineering” is not a recognized development-phase or skill-triggering standard in the sources checked here. This is a bounded search finding, not proof that no other community uses the term.
- The closest real graph technologies solve different problems: GraphRAG indexes and retrieves knowledge graphs, LangGraph executes explicit state graphs, MCP exposes tools/resources/prompts, and repository flow files define this project's phase graph.
- A phase trigger is a repository policy layered on top of these formats. It is not supplied by the Agent Skills or MCP specifications.

## What counts as a trigger

Use four trigger types in this repository:

| Type | Meaning | Default action |
| --- | --- | --- |
| `route-mandatory` | The selected route requires the skill. | Load before the phase handoff; do not silently substitute a competing route owner. |
| `phase-default` | The phase normally needs the skill whenever the phase runs. | Load at phase entry unless the phase is explicitly skipped. |
| `conditional` | A named fact about the task makes the skill relevant. | Evaluate the condition, then load only if true. |
| `manual-only` | The skill is useful but must not be inferred from a broad phase name. | Load only when the operator or a precise task instruction requests it. |

These labels are local policy. They are derived from [scripts/flow-phases.json](../scripts/flow-phases.json) and [docs/development-flow.md](development-flow.md), not from a claim that an external standard defines the same four names.

## External rules that are verifiable

### Agent Skills format and progressive disclosure

The Agent Skills specification requires a directory containing `SKILL.md`, with YAML `name` and `description`; the description must say what the skill does and when to use it, and should contain task-identifying keywords. See [Agent Skills specification](https://agentskills.io/specification#frontmatter).

The specification describes three loading levels: metadata at startup, the full `SKILL.md` after activation, and additional files such as scripts or references as needed. It recommends keeping `SKILL.md` under 500 lines and references one level deep. See [progressive disclosure](https://agentskills.io/specification#progressive-disclosure) and [file references](https://agentskills.io/specification#file-references).

Anthropic documents the same operational sequence: name and description are preloaded, the model decides relevance from that metadata, then reads `SKILL.md`, then follows references or runs scripts when needed. See [How Skills work](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview#how-skills-work).

Anthropic's authoring guidance says descriptions are the selection surface, should state both capability and trigger context, and should avoid vague descriptions. It also recommends concise instructions, appropriate degrees of freedom, explicit dependencies, and real evaluations. See [Skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices).

Anthropic also warns that skills can introduce unsafe instructions or code and recommends auditing skills from less-trusted sources before installation. See [Equipping agents with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills#security-considerations-when-using-skills).

### OpenAI and Codex

OpenAI documents two activation modes: explicit invocation by mentioning the skill, and implicit invocation when the task matches the skill description. It recommends concise descriptions with scope and boundaries, with key trigger words early in the description. See [Build skills](https://developers.openai.com/codex/skills/).

OpenAI also documents an optional `allow_implicit_invocation: false` policy. When set, implicit activation is disabled while explicit invocation remains available. This is the closest documented control for a manual-only skill. See [Build skills, optional metadata](https://developers.openai.com/codex/skills/#optional-metadata).

Codex scans repository, user, admin, and system skill locations. Repository skills can be nested from the current directory toward the repository root. Same-name skills are not merged. See [Where Codex loads local skills](https://developers.openai.com/codex/skills/#where-codex-loads-local-skills).

Codex loads project instructions from `AGENTS.override.md` or `AGENTS.md` by directory, with closer files later in the concatenated instruction chain. See [Custom instructions with AGENTS.md](https://developers.openai.com/codex/guides/agents-md).

The practical consequence is that instruction discovery and skill activation are related but distinct: `AGENTS.md` supplies persistent project guidance, while a skill supplies a scoped capability that may be implicitly or explicitly activated.

### Model Context Protocol

MCP does not define Agent Skills. It standardizes a host/client/server protocol and exposes three different server-side primitives:

- **Tools** are model-controlled functions. Clients list them, and the model may discover and invoke them from context. See [MCP tools](https://modelcontextprotocol.io/specification/2025-06-18/server/tools#user-interaction-model).
- **Resources** are application-driven context. A host may expose them for explicit selection, search, or automatic inclusion based on heuristics or model selection. See [MCP resources](https://modelcontextprotocol.io/specification/2025-06-18/server/resources#user-interaction-model).
- **Prompts** are user-controlled templates intended for explicit selection, often through a command or menu. See [MCP prompts](https://modelcontextprotocol.io/specification/2025-06-18/server/prompts#user-interaction-model).

MCP also recommends human confirmation for tool calls and treats tool annotations as untrusted unless the server is trusted. See [MCP security and trust](https://modelcontextprotocol.io/specification/2025-06-18#security-and-trust-&-safety).

Therefore, map MCP tools to conditional or phase-default capabilities, MCP resources to lazy context, and MCP prompts to manual-only workflows unless the host adds a stronger policy.

### LangGraph and Google

LangGraph is an orchestration runtime in which the developer defines a graph of shared state, nodes, and edges. It combines deterministic and agentic steps but does not prescribe prompts or a fixed agent architecture. See [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview).

No Google or Gemini source retrieved in this research established a `SKILL.md`-style trigger contract. **Unverified:** Google-specific skill discovery, implicit invocation, and progressive-disclosure rules.

## “Graph engineering” finding

No recognized standard named “graph engineering” was found in the checked official sources. Do not present it as an ISO, IEEE, ACM, Anthropic, OpenAI, Google, MCP, or LangChain standard without a new primary citation.

Closest real things:

| Term | What the primary source actually defines | Fit for this repository |
| --- | --- | --- |
| GraphRAG | A knowledge graph and community summaries used for retrieval and question answering over private corpora. See [Microsoft GraphRAG](https://microsoft.github.io/graphrag/) and [the paper](https://arxiv.org/abs/2404.16130). | Useful for knowledge retrieval, not a skill-trigger standard. |
| LangGraph | An executable state graph with nodes and edges for long-running agent workflows. See [LangGraph](https://docs.langchain.com/oss/python/langgraph/overview). | A model for explicit phase transitions, not metadata-based skill selection. |
| MCP | A protocol graph of hosts, clients, servers, and discoverable tools, resources, and prompts. See [MCP overview](https://modelcontextprotocol.io/specification/2025-06-18). | A transport and capability-discovery layer, not a development lifecycle. |
| Repository dependency graph | Code, test, fixture, and documentation edges inferred from the repository. | Evidence for blast radius and phase handoffs; no external standard claim made here. |

The safe wording is “graph-based workflow” or “graph-aware retrieval” when that is what is implemented. Use “graph engineering standard” only if a specific standard is named and cited.

## Repository mapping

The machine contract names three mutually exclusive routes and seven chronological phases. See [flow-phases.json](../scripts/flow-phases.json) and [development-flow.md](development-flow.md).

| Phase | Recommended trigger policy | Rationale and examples |
| --- | --- | --- |
| Chart | `route-mandatory` for `triage`, `engineering-excellence`, or `gentle-ai`, according to the selected route. `conditional` for `wayfinder`, `grill-me`, and similar decision skills. | The phase must choose exactly one route before implementation. Do not load all route owners. |
| Spec | `route-mandatory` for the selected route owner. `conditional` for `research`, `domain-modeling`, `project-memory`, and `writing-for-agents`. | Research and domain skills depend on the evidence gap and deliverable, not merely on entering Spec. |
| Implement | `route-mandatory` for the route owner and `tdd`; `conditional` for UI, language, or toolchain skills. | TDD is a route obligation in the machine contract. UI skills are explicitly conditional. |
| Verify | `phase-default` for recording commands and outputs; `conditional` for `container-test-matrix`, browser, security, platform, and model-fit checks. | Verification obligations depend on the target and claims made. A green local suite is not a platform claim. |
| Review | `route-mandatory` for `code-review`; `conditional` for `judgment-day`, bug diagnosis, architecture, or comment writing. | Review is required, but extra review modes require a risk or communication condition. |
| Deliver | `route-mandatory` for `work-unit-commits`; `conditional` for PR, handoff, or chained-PR skills. | The work-unit rule applies to every route. The delivery channel is task-specific. |
| Close | `route-mandatory` for `retro`; `conditional` for `project-memory`, `show-me`, `wait-what`, and `writing-for-agents`. | Durable memory and communication aids are warranted by the result, not by every close. |

### Trigger decision procedure

1. Read repository instructions and the phase contract.
2. Select exactly one route in Chart.
3. Load every `route-mandatory` skill for the selected phase and route.
4. Evaluate named conditions against the actual task, files, target, and risk.
5. Load `conditional` skills whose conditions are true.
6. Keep all other skills manual-only. Explicit invocation may override the default, subject to safety and route conflicts.
7. Load only metadata first where the host supports progressive disclosure; read full instructions after selection.
8. Record the selected skills, trigger reason, and skipped or unverified checks in the phase handoff.

### Anti-patterns

- Loading every installed skill because it exists.
- Writing a description that says only “helps with code” or “does stuff with files.”
- Treating a phase name as sufficient evidence for every skill in that phase.
- Running two competing route owners as if they were additive checklists.
- Treating MCP prompts as automatically invoked skills.
- Calling a graph-based workflow an external standard without a named primary specification.
- Putting all references into `SKILL.md` instead of using progressive disclosure.
- Trusting skill code, tool descriptions, or annotations without auditing provenance and authorization.

## Evidence boundary

Verified in this research: Agent Skills format and progressive disclosure, Anthropic selection guidance, OpenAI explicit and implicit invocation, Codex instruction discovery, MCP primitive interaction models, LangGraph's state-graph model, Microsoft GraphRAG's knowledge-graph retrieval model, and this repository's phase contract.

Not verified: a Google/Gemini skill-trigger standard, an ISO/IEEE/ACM standard called “graph engineering,” or a universal cross-vendor algorithm for matching descriptions to tasks. Those claims require explicit new evidence before being stated as facts.
