# Attribution and integration sources

Pi Herdr Orchestration integrates with third-party runtimes, extensions, tools, and skill suites. Technical integration is not endorsement, sponsorship, or a claim that an upstream project supports this repository.

**Status meanings:** **Required** is part of the documented base, strict, or bootstrap path. **Optional** is detected, selected, or used only when available. **Discovered** is research, comparison, or compatibility evidence; it is not adopted by this repository. A source marked **NOT VERIFIED** has no licence evidence in the committed repository research and must not be treated as a licence claim.

## Required integrations

| Integration | Kind | Canonical source | Licence evidence |
| --- | --- | --- | --- |
| Node.js | Runtime | [nodejs.org](https://nodejs.org/) | NOT VERIFIED |
| Git | Runtime/tool | [git-scm.com](https://git-scm.com/) | NOT VERIFIED |
| Pi Coding Agent | Host runtime | [badlogic/pi-mono](https://github.com/badlogic/pi-mono) | NOT VERIFIED |
| Pi Herdr Orchestration | Skill suite | [this repository](https://github.com/darkrei08/pi-herdr-orchestration) | [MIT](../LICENSE) — verified |
| Engineering Excellence | Skill suite | [darkrei08/Engineering-Excellence](https://github.com/darkrei08/Engineering-Excellence) | NOT VERIFIED |
| Matt Pocock skills | Skill suite | [mattpocock/skills](https://github.com/mattpocock/skills) | [MIT](https://github.com/mattpocock/skills/blob/main/LICENSE) — verified in `docs/skill-source-reliability.md` |
| Gentle AI | Skill suite | [Gentleman-Programming/gentle-ai](https://github.com/Gentleman-Programming/gentle-ai) | [MIT](https://github.com/Gentleman-Programming/gentle-ai/blob/main/LICENSE) — verified in `docs/development-flow.md` |
| `builtin:codemode`, `builtin:tool-search`, `builtin:mcp` | Host extensions | [Pi Coding Agent](https://github.com/badlogic/pi-mono) | NOT VERIFIED |

## Optional technical integrations

These integrations are supported or detected, but are not needed for the plain Git/single-agent fallback.

| Integration | Kind | Canonical source | Licence evidence |
| --- | --- | --- | --- |
| Claude Code | Host runtime | [Anthropic Claude Code](https://www.anthropic.com/claude-code) | NOT VERIFIED |
| OpenAI Codex | Host runtime | [openai/codex](https://github.com/openai/codex) | NOT VERIFIED |
| Google Antigravity | Host runtime | [Antigravity skills](https://antigravity.google/docs/skills) | NOT VERIFIED |
| PiWorkflow / `pi-extensible-workflows` | Extension/runtime | [vekexasia/pi-extensible-workflows](https://github.com/vekexasia/pi-extensible-workflows) | NOT VERIFIED |
| `@piewf/pi-ext-roles` | Extension | [vekexasia/pi-ext-roles](https://github.com/vekexasia/pi-ext-roles) | NOT VERIFIED |
| `@piewf/herdr` | Extension | [Pi Extensible Workflows](https://github.com/vekexasia/pi-extensible-workflows) | NOT VERIFIED |
| Herdr CLI and workspace | Runtime | [herdr.dev](https://herdr.dev/) | NOT VERIFIED |
| Herdr core and desktop app | Runtime | [herdr.dev](https://herdr.dev/) | NOT VERIFIED |
| Heeler plugin and host helper | Extension/runtime | [ZingerLittleBee/Heeler](https://github.com/ZingerLittleBee/Heeler) | NOT VERIFIED |
| Gentle Engram | Extension/runtime | [Gentleman-Programming/gentle-engram](https://github.com/Gentleman-Programming/gentle-engram) | NOT VERIFIED |
| Guardian Angel (GGA) | Extension/tool | [Gentleman-Programming/gentleman-guardian-angel](https://github.com/Gentleman-Programming/gentleman-guardian-angel) | NOT VERIFIED |
| Vercel Skills CLI / Agent Skills | Skill distribution | [vercel-labs/skills](https://github.com/vercel-labs/skills) | [MIT](https://github.com/vercel-labs/skills/blob/main/LICENSE) — verified in `docs/skill-source-reliability.md` |
| Anthropic Small Business skills | Skill suite/upstream | [anthropics/skills](https://github.com/anthropics/skills) | NOT VERIFIED; the committed research reports no root licence |
| `anthropic-small-business-pi` | Adapter | [this repository](https://github.com/darkrei08/pi-herdr-orchestration/tree/main/skills/anthropic-small-business-pi) | [MIT](../LICENSE) — repository licence; upstream skills remain separately owned |
| `pi-codex-context` | Extension | [npm package](https://www.npmjs.com/package/pi-codex-context) | NOT VERIFIED |
| Wizard-AI | Runtime/tool suite | [darkrei08/Wizard-AI](https://github.com/darkrei08/Wizard-AI) | NOT VERIFIED |
| TOON | Context tool | NOT VERIFIED — no canonical upstream URL in committed evidence | NOT VERIFIED |
| LEA | Context tool | NOT VERIFIED — no canonical upstream URL in committed evidence | NOT VERIFIED |
| Serena | Extension/tool | [oraios/serena](https://github.com/oraios/serena) | NOT VERIFIED |
| graphifyy | Context/navigation tool | [PyPI graphifyy](https://pypi.org/project/graphifyy/) | NOT VERIFIED |
| LLMLingua | Context reduction tool | [microsoft/LLMLingua](https://github.com/microsoft/LLMLingua) | NOT VERIFIED |
| RTK | Output reduction tool | [rtk-ai/rtk](https://github.com/rtk-ai/rtk) | NOT VERIFIED |
| sqz | Output compression tool | [ojuschugh1/sqz](https://github.com/ojuschugh1/sqz) | NOT VERIFIED |
| CodeGraph | Navigation/index tool | NOT VERIFIED — host-provided source is not identified in committed evidence | NOT VERIFIED |
| Docker | Runtime/tool | [docker.com](https://www.docker.com/) | NOT VERIFIED |
| Docker Compose | Runtime/tool | [Docker Compose documentation](https://docs.docker.com/compose/) | NOT VERIFIED |
| GitHub CLI (`gh`) | Tool/runtime | [cli.github.com](https://cli.github.com/) | NOT VERIFIED |
| Rust/Cargo | Runtime/tool | [rust-lang.org](https://www.rust-lang.org/) | NOT VERIFIED |
| `fast-anything` | Runtime/tool | [EL4CTEO/fast-anything](https://github.com/EL4CTEO/fast-anything) | NOT VERIFIED |
| `optimaizr` | Runtime/tool | NOT VERIFIED — no canonical upstream URL in committed evidence | NOT VERIFIED |
| Pi Agent roster (`list_agents`) | Host capability | [Pi Coding Agent](https://github.com/badlogic/pi-mono) | NOT VERIFIED |

## Discovered or reference-only integrations

These names occur in research, alignment, or compatibility evidence. They are not adopted integrations and are listed so attribution does not imply endorsement.

| Integration | Kind | Canonical source | Licence evidence |
| --- | --- | --- | --- |
| Herdsman | Upstream reference | [boadij/pi-herdsman](https://github.com/boadij/pi-herdsman) | NOT VERIFIED |
| `obra/superpowers` | Skill suite comparison | [obra/superpowers](https://github.com/obra/superpowers) | [MIT](https://github.com/obra/superpowers/blob/main/LICENSE) — verified in `docs/skill-source-reliability.md` |
| `addyosmani/agent-skills` | Skill suite comparison | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) | [MIT](https://github.com/addyosmani/agent-skills/blob/main/LICENSE) — verified in `docs/skill-source-reliability.md` |
| `github/spec-kit` | Skill/spec comparison | [github/spec-kit](https://github.com/github/spec-kit) | [MIT](https://github.com/github/spec-kit/blob/main/LICENSE) — verified in `docs/development-flow.md` |
| `vercel-labs/agent-skills` | Skill suite comparison | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | NOT VERIFIED; the committed research reports no licence file |
| `PatrickJS/awesome-cursorrules` | Rules collection comparison | [PatrickJS/awesome-cursorrules](https://github.com/PatrickJS/awesome-cursorrules) | [CC0-1.0](https://github.com/PatrickJS/awesome-cursorrules/blob/main/LICENSE) — verified in `docs/skill-source-reliability.md` |
| `skills.sh` | Skill registry discovery | [skills.sh](https://skills.sh/) | NOT VERIFIED |
| `cursor.directory` | Rules discovery | [cursor.directory](https://cursor.directory/) | NOT VERIFIED |
| `@sting8k/pi-vcc` | Excluded compaction extension | [npm package](https://www.npmjs.com/package/@sting8k/pi-vcc) | NOT VERIFIED |
| `@adamjen/pi-vcc` | Excluded legacy extension | [npm package](https://www.npmjs.com/package/@adamjen/pi-vcc) | NOT VERIFIED |
| `@earendil-works/pi-coding-agent` | Compatibility candidate | [npm package](https://www.npmjs.com/package/@earendil-works/pi-coding-agent) | NOT VERIFIED |
| `ponytail` | Compatibility candidate | [npm package](https://www.npmjs.com/package/ponytail) | NOT VERIFIED |
| `@narumitw/pi-goal` | Compatibility candidate | [npm package](https://www.npmjs.com/package/@narumitw/pi-goal) | NOT VERIFIED |
| Local installed skill root | Local skill source | `file:///root/.agents/skills` (machine-local; not redistributed) | NOT APPLICABLE |

## Evidence boundary

Licence labels above are limited to the committed research in [`docs/skill-source-reliability.md`](skill-source-reliability.md) and [`docs/development-flow.md`](development-flow.md). A URL identifies an upstream source; it does not prove that every version, copied skill, plugin, or dependency has the same licence. Where the repository evidence did not identify a canonical upstream URL, the row says **NOT VERIFIED** instead of guessing. The repository's own licence is [MIT](../LICENSE).
