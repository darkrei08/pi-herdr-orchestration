import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { join } from "node:path";
import { inspectRegistry } from "./check-mcp.mjs";

const root = join(import.meta.dirname, "../../..");
const read = (path) => readFileSync(join(root, path), "utf8");

test("trusted project settings enable fully inspectable ordered Herdr tabs", () => {
  const settings = JSON.parse(read(".pi/pi-extensible-workflows/settings.json"));
  assert.equal(settings.extensionSettings?.herdr?.enableFullyInspectableMode, true);
  assert.deepEqual(settings.retention, { olderThanDays: 14, maxTerminalRuns: 100 });
});

test("workflow dispatch labels are stable, numbered and ascending in dispatch order", () => {
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");
  const readme = read("README.md");

  for (const source of [skill, routing, readme]) {
    const labels = [...source.matchAll(/label:\s*"([^"]+)"/g)].map((match) => match[1]);
    assert.ok(labels.length > 0, "source documents no agent label");
    for (const label of labels) assert.match(label, /^#\d+ \[[A-Z]/);
  }

  const numbers = [...skill.matchAll(/label:\s*"#(\d+) /g)].map((match) => Number(match[1]));
  assert.deepEqual(numbers, numbers.map((_, index) => index + 1));
  assert.match(skill, /1-based dispatch position/);
  assert.match(skill, /parallel\("<operation>", \{ \.\.\. \}\)/);
  assert.match(skill, /pipeline\("<operation>", items, stages\)/);
  assert.match(execution, /numbered/);
});

test("dispatch contract documents fallback and failure states for missing runtime capabilities", () => {
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");

  assert.match(skill, /## Dispatch failure states/);
  assert.match(skill, /Herdr unavailable/);
  assert.match(skill, /PiWorkflow unavailable/);
  assert.match(skill, /requested skill unavailable/);
  assert.match(skill, /`NOT APPLICABLE`/);
  assert.match(skill, /`BLOCKED`/);
  assert.match(skill, /enableFullyInspectableMode` to `true`/);
  assert.match(routing, /Herdr unavailable/);
  assert.match(routing, /PiWorkflow unavailable/);
  assert.match(execution, /Herdr unavailable/);
});

test("work-completion rules are owned by reviewed reference sections", () => {
  const quality = read("skills/pi-herdr-orchestrator/references/quality.md");
  const reporting = read("skills/pi-herdr-orchestrator/references/reporting.md");

  assert.match(quality, /## Blocked claims/);
  assert.match(quality, /Owns: when a task may be reported as blocked or impossible/);
  assert.match(quality, /Attempt the task with the real command/);
  assert.match(quality, /exact command and its error/);
  assert.match(quality, /`UNKNOWN`, not `BLOCKED`/);

  assert.match(quality, /## End-to-end changes/);
  assert.match(quality, /every place the thing is declared or referenced/);
  assert.match(quality, /read the changed files back/);
  assert.match(quality, /newly started process or session/);

  assert.match(reporting, /## Reply hygiene/);
  assert.match(reporting, /tool-call syntax/);
  assert.match(reporting, /invoked only through the harness/);
});

test("workflow auto-start has one repo-owned extension", () => {
  const manifest = JSON.parse(read("package.json"));
  const owner = JSON.parse(read(".pi/workflow-owner.json"));
  const autostart = read("extensions/workflow-autostart.mjs");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const developmentFlow = read("docs/development-flow.md");
  const readme = read("README.md");
  assert.ok(manifest.pi.extensions.includes("./extensions/workflow-autostart.mjs"));
  assert.equal(owner.workflowOwner, "pi-herdr-orchestrator");
  assert.match(autostart, /before_agent_start/);
  assert.match(autostart, /registerWorkflowExtension/);
  assert.match(autostart, /agentPreparationHooks/);
  assert.match(autostart, /foreground: true/);
  assert.match(autostart, /omit timeoutMs/);
  assert.match(autostart, /typed PEW budget/);
  assert.match(autostart, /pi-ext-roles/);
  assert.match(autostart, /pi-herdr-orchestrator/);
  assert.match(autostart, /builtin:codemode/);
  assert.match(autostart, /builtin:tool-search/);
  assert.match(autostart, /builtin:mcp/);
  assert.match(autostart, /Read context before routing/);
  assert.match(autostart, /AGENTS\.md/);
  assert.match(autostart, /tdd/);
  assert.match(autostart, /code-review/);
  assert.match(autostart, /diagnosing-bugs/);
  assert.match(autostart, /wayfinder/);
  assert.match(autostart, /to-spec/);
  assert.match(autostart, /to-tickets/);
  assert.match(autostart, /gentle-ai/);
  assert.match(autostart, /issue-ops/);
  assert.match(autostart, /container-test-matrix/);
  assert.match(autostart, /only installed/);
  assert.match(autostart, /Root default: gentle-ai\+issue-ops\. Child agents:/);
  assert.match(autostart, /handoff and retro stay in the master session/);
  assert.match(autostart, /createRequire/);
  assert.match(autostart, /pathToFileURL/);
  assert.match(autostart, /homedir\(\)/);
  assert.match(autostart, /compaction owner/);
  assert.match(autostart, /typed PEW budget/);
  assert.match(autostart, /gentle-engram/);
  assert.match(autostart, /300000/);
  assert.match(autostart, /localForks/);
  assert.match(routing, /master-session only/);
  assert.match(routing, /gentle-ai-branch-pr/);
  assert.doesNotMatch(developmentFlow, /`branch-pr`/);
  assert.doesNotMatch(readme, /`rdd-defect-workflow`/);
  assert.doesNotMatch(developmentFlow, /`rdd-defect-workflow`/);
  assert.ok(autostart.trim().split("\n").length <= 110);
});

test("routing names only installed selectors and keeps issue routes viable", () => {
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  for (const uninstalled of ["branch-pr", "issue-creation", "sdd-explore", "sdd-propose", "sdd-spec", "sdd-tasks", "sdd-apply", "systemic-issue-triage", "issue-root-resolution"]) {
    assert.doesNotMatch(routing, new RegExp(`\`${uninstalled}\``), `routing offers uninstalled ${uninstalled}`);
  }
  assert.doesNotMatch(routing, /`sdd-/);
  assert.match(routing, /`gentle-ai-issue-creation`/);
  assert.match(routing, /`gentle-ai-rdd-defect-workflow`/);
  assert.match(routing, /`issue-ops` in the root session/);
  assert.match(routing, /`web_search` is a host tool/);
  assert.match(routing, /Never synthesize `mcp__web_search`/);
  assert.match(routing, /explicitly receive the resolved search tool/);
});

test("routing records that disable-model-invocation skills cannot be reached by selector", () => {
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  for (const source of [skill, routing]) {
    assert.match(source, /disable-model-invocation: true/);
    assert.match(source, /formatSkillsForPrompt/);
    assert.match(source, /skillsOverride/);
    assert.match(source, /absolute `SKILL\.md` path/);
    assert.match(source, /NOT RUN/);
  }
  for (const name of ["wayfinder", "to-spec", "to-tickets", "triage", "implement", "grill-me", "grill-with-docs", "handoff", "retro"]) {
    assert.match(routing, new RegExp(`\`${name}\``), `routing does not name flagged skill ${name}`);
  }
  assert.match(routing, /\(user-invoked\)/);
  assert.match(routing, /not this flag/);
  assert.doesNotMatch(routing, /child must be told to run `\/skill:/);
});

test("routing carries no stale model matrix and fails closed on unverified routes", () => {
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const readme = read("README.md");
  // Four strings verified absent from the `pi --list-models` live catalog on 2026-11-30
  // (both providers). `claude-haiku-5-5` is deliberately excluded: it resolves under
  // opencode-go, so it is available and must not be treated as stale.
  // Later catalog drift is caught pre-dispatch via `pi --list-models` per routing.md,
  // not by this offline unit test.
  for (const stale of ["claude-sonnet-5-5", "claude-opus-5-5", "cat-jam-free", "gemini-pro-agent"]) {
    assert.doesNotMatch(routing, new RegExp(stale), `routing keeps unavailable model ${stale}`);
    assert.doesNotMatch(readme, new RegExp(stale), `README keeps unavailable model ${stale}`);
  }
  assert.match(routing, /single source of truth/);
  assert.match(routing, /pi-role --identify/);
  assert.match(routing, /pi --list-models/);
  assert.match(routing, /BLOCKED/);
});

test("dispatch contract names deterministic workflow fan-out and explicit role loadout", () => {
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");
  const dispatch = read("skills/pi-herdr-orchestrator/references/dispatch.md");
  const readme = read("README.md");
  const smallBusiness = read("skills/anthropic-small-business-pi/SKILL.md");
  const environment = read("skills/pi-herdr-orchestrator/scripts/check-environment.mjs");

  assert.match(skill, /named workflow/);
  assert.match(skill, /parallel\(/);
  assert.match(skill, /numbered/);
  assert.match(skill, /tab/);
  assert.match(skill, /subagents_run/);
  assert.match(skill, /forbidden/);
  for (const source of [skill, routing, readme]) {
    assert.match(source, /role:\s*["'][a-z-]+["']/);
    assert.match(source, /builtin:codemode/);
    assert.match(source, /builtin:tool-search/);
    assert.match(source, /builtin:mcp/);
    assert.doesNotMatch(source, /timeoutMs:\s*\d/);
    assert.doesNotMatch(source, /bounded timeout/i);
  }
  assert.doesNotMatch(smallBusiness, /timeoutMs:\s*\d/);
  assert.doesNotMatch(smallBusiness, /bounded timeout/i);
  assert.match(execution, /pi-ext-roles.*role/);
  assert.match(execution, /builtin:codemode/);
  assert.match(execution, /builtin:tool-search/);
  assert.match(execution, /builtin:mcp/);
  assert.match(execution, /omit timeoutMs/);
  assert.match(skill, /PiWorkflow is the only execution scheduler/);
  assert.match(skill, /Herdr tabs and panes are inspectable transport/);
  assert.match(routing, /capability rejection is a pre-dispatch routing result/);
  assert.match(execution, /foreground: true/);
  assert.match(execution, /typed PEW budget/);
  for (const source of [skill, routing, readme]) {
    assert.match(source, /skills:\s*\[\"!\*\",/);
    assert.match(source, /extensions:\s*(?:\[\"!\*\",|mcpExtensions)/);
  }
  assert.match(routing, /extensions:\s*\[/);
  // Provider-registration authorization: the cliproxyapi provider pattern must
  // sit AFTER the !* reset in every dispatch loadout, or extension-registered
  // models are unresolvable in child sessions (PEW #22).
  for (const source of [skill, routing, execution]) {
    assert.match(source, /"!\*", "builtin:codemode", "builtin:tool-search", "builtin:mcp", "\*\*\/pi-cliproxyapi-provider\/extensions\/index\.ts"/);
  }
  assert.match(routing, /label/);
  assert.match(execution, /numbered/);
  assert.match(execution, /worktree/);
  assert.match(dispatch, /### Directive envelope/);
  assert.match(dispatch, /canonical source remains a validated JSON/);
  assert.match(dispatch, /no structured-directive consumer/);
  assert.match(environment, /@piewf\/pi-ext-roles/);
});

test("worktree isolation comes from the withWorktree scope, not an agent option", () => {
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const dispatch = read("skills/pi-herdr-orchestrator/references/dispatch.md");
  const stateProtocol = read("skills/pi-herdr-orchestrator/references/state-protocol.md");
  const readme = read("README.md");
  // A `worktree` key inside agent options is ignored by the runtime: the isolated worktree
  // only exists inside the withWorktree callback scope (verified 2026-12-08, issue #239).
  for (const [name, source] of Object.entries({ skill, routing, readme })) {
    assert.doesNotMatch(source, /worktree:\s*["']/, `${name} passes worktree as an agent option`);
  }
  for (const [name, source] of Object.entries({ skill, routing, dispatch, stateProtocol, readme })) {
    assert.match(source, /withWorktree/, `${name} documents the withWorktree isolation scope`);
  }
});

test("MCP checker reports reachability without leaking registry secrets", async () => {
  const report = await inspectRegistry({
    mcpServers: {
      local: { command: "node", args: ["--version", "SECRET_ARG"] },
      remote: { url: "https://example.test/mcp?token=SECRET_TOKEN#fragment" },
    },
  }, {
    resolveExecutable: () => "/usr/bin/node",
    fetchImpl: async (url, options) => {
        assert.equal(url, "https://example.test/mcp");
      assert.equal(options.method, "POST");
      assert.equal(options.headers.accept, "application/json, text/event-stream");
      assert.equal(options.headers["content-type"], "application/json");
      assert.match(options.body, /"method":"initialize"/);
      return { status: 200, text: async () => 'data: {"result":{"protocolVersion":"2025-06-18"}}' };
    },
    timeoutMs: 100,
  });

  assert.deepEqual(report.summary, { configured: 2, reachable: 2, healthy: 1, unhealthy: 0, unverified: 1, unreachable: 0 });
  assert.equal(report.configured_servers[0].command, "node");
  assert.equal(report.configured_servers[0].health, "unverified");
  assert.equal(report.configured_servers[1].url, "https://example.test/mcp");
  assert.equal(report.configured_servers[1].health, "ok");
  assert.doesNotMatch(JSON.stringify(report), /SECRET/);
});

test("MCP checker distinguishes transport reachability from HTTP health", async () => {
  const report = await inspectRegistry({
    mcpServers: { endpoint: { url: "https://example.test/mcp" } },
  }, {
    fetchImpl: async () => ({ status: 404 }),
    timeoutMs: 100,
  });

  assert.equal(report.configured_servers[0].reachable, true);
  assert.equal(report.configured_servers[0].health, "unhealthy");
  assert.equal(report.summary.unhealthy, 1);
});

test("repository initialization owns the project workflow settings contract", () => {
  const init = read("skills/pi-herdr-orchestrator/scripts/init-repository.mjs");
  assert.match(init, /pi-extensible-workflows/);
  assert.match(init, /enableFullyInspectableMode/);
  assert.ok(existsSync(join(root, ".pi/pi-extensible-workflows/settings.json")));
});

test("native extension exposes bounded graph status and step controls", () => {
  const extension = read("extensions/index.mjs");
  assert.match(extension, /name: "orch_graph_status"/);
  assert.match(extension, /name: "orch_graph_step"/);
  assert.match(extension, /loadGraphState/);
  assert.match(extension, /persistGraphState/);
  assert.match(extension, /projectHerdrState/);
});

test("terminal failure envelope classifies causes and preserves completed sibling results", () => {
  const supervision = read("skills/pi-herdr-orchestrator/references/supervision.md");
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");
  const routing = read("skills/pi-herdr-orchestrator/references/routing.md");
  const odd = read("skills/pi-herdr-orchestrator/references/odd-workflow.md");
  const readme = read("README.md");

  assert.match(supervision, /## Terminal failure envelope/);
  for (const cause of ["MODEL", "CAPABILITY", "HERDR", "TIMEOUT", "UNKNOWN"]) {
    assert.match(supervision, new RegExp(`\`${cause}\``), `envelope does not name cause ${cause}`);
  }
  assert.match(supervision, /side_effects/);
  assert.match(supervision, /`OBSERVED`\/`NONE`\/`UNKNOWN`/);
  assert.match(supervision, /## Partial aggregate result/);
  assert.match(supervision, /`PARTIAL`, never `COMPLETED`/);
  assert.match(supervision, /## Idempotent recovery/);
  assert.match(supervision, /never replay a completed branch/);
  assert.match(supervision, /Restart Pi, re-run the preflight/);

  assert.match(execution, /## Bounded research phases/);
  assert.match(execution, /allowed paths/);
  assert.match(execution, /compact report/);
  assert.match(execution, /explicit `project`/);
  assert.match(execution, /project_transition_conflict/);
  assert.match(execution, /restart Pi before treating a model-preflight failure as a transport fault/);

  assert.match(routing, /Research roles receive scope/);
  assert.match(routing, /resolved tool names/);
  assert.match(routing, /compact terminal result per phase/);

  assert.match(odd, /Bounded scout phases/);
  assert.match(odd, /\[supervision\.md\]\(supervision\.md\)/);

  assert.match(readme, /Terminal failure envelope/);
  assert.match(readme, /`PARTIAL`/);
  assert.match(readme, /references\/supervision\.md/);
});

test("delegation policy names PiWorkflow as the only scheduler", () => {
  const skill = read("skills/pi-herdr-orchestrator/SKILL.md");
  const guidelines = read("AGENTS.md");
  assert.match(skill, /PiWorkflow is the only execution scheduler/);
  assert.match(skill, /native subagents, `pi-herdsman` agent tools and `gentle-ai` delegation are forbidden/);
  assert.match(guidelines, /Only `pi-extensible-workflows` \(the `workflow` tool\), `pi-ext-roles` roles and this package's control plane delegate/);
  assert.match(guidelines, /`pi-herdsman` agent tools and `gentle-ai` delegation are outside the supported path/);
});

// The guard is executed exactly as published in references/execution.md, so the
// documented contract and the tested one cannot drift.
function documentedArgsGuard() {
  const block = /<!-- args-guard:start -->\s*```js\n([\s\S]*?)```\s*<!-- args-guard:end -->/.exec(read("skills/pi-herdr-orchestrator/references/execution.md"));
  assert.ok(block, "execution.md does not publish the args guard between the args-guard markers");
  return new Function(`${block[1]}\nreturn requireObjectArgs;`)();
}

test("a string args is rejected with an actionable message before any agent launch", () => {
  const execution = read("skills/pi-herdr-orchestrator/references/execution.md");
  const requireObjectArgs = documentedArgsGuard();
  const launches = [];
  const run = (args) => {
    const input = requireObjectArgs(args);
    launches.push(input.task);
    return input;
  };

  assert.match(execution, /must be a structured object/);
  assert.match(execution, /rejected with `RESULT_INVALID` before any agent starts/);
  assert.match(execution, /names the received type and the expected shape/);
  assert.match(execution, /Accept a plain string only when the function's declared `input` is a string/);

  // A JSON-encoded object reaches a registered function as a string, so the
  // guard names the received type and the expected shape instead of passing it on.
  for (const args of ['{"task":"I#42","prompt":"work"}', "I#42"]) {
    assert.throws(() => run(args), (error) => {
      assert.equal(error.name, "TypeError");
      assert.match(error.message, /args must be an object/);
      assert.match(error.message, /received string/);
      assert.match(error.message, /"task"/);
      return true;
    });
  }
  for (const args of [null, 7, ["I#42"], undefined]) {
    assert.throws(() => run(args), /received (?:null|number|array|undefined)/);
  }
  assert.deepEqual(launches, []);
});

test("a structured args object passes the guard and reaches the launch", () => {
  const requireObjectArgs = documentedArgsGuard();
  const launches = [];
  const run = (args) => {
    const input = requireObjectArgs(args);
    launches.push(input.task);
    return input;
  };

  const input = run({ task: "I#42", prompt: "work" });

  assert.deepEqual(input, { task: "I#42", prompt: "work" });
  assert.deepEqual(launches, ["I#42"]);
});
