import assert from "node:assert/strict";
import { test } from "node:test";
import { assertLiveAgentCapabilities, assertWorktreeCapability, assertWorktreeOption, inspectLiveAgentCapabilities, inspectWorktreeCapability, inspectWorktreeOption } from "./capability-preflight.mjs";

function context(overrides = {}) {
  return {
    options: {},
    defaults: {
      model: { provider: "provider", model: "root-model" },
    },
    capabilities: {
      tools: [],
      skills: ["available-skill"],
      extensions: ["builtin:codemode"],
    },
    availableModels: new Set(["provider/root-model"]),
    ...overrides,
  };
}

test("reports live capability gaps separately from installed package inventory", () => {
  const report = inspectLiveAgentCapabilities({
    context: context({ options: { role: "developer" } }),
    configuration: {
      model: "provider/missing-model:high",
      skills: ["!*", "missing-skill"],
      extensions: ["!*", "builtin:missing"],
    },
    roleHookAvailable: true,
  });

  assert.equal(report.source, "AgentPreparationContext");
  assert.equal(report.live.role.status, "delegated-to-pi-ext-roles");
  assert.deepEqual(report.missing, [
    { kind: "model", name: "provider/missing-model" },
    { kind: "skill", name: "missing-skill" },
    { kind: "extension", name: "builtin:missing" },
  ]);
});

test("does not treat wildcard or excluded selectors as unavailable capabilities", () => {
  const report = inspectLiveAgentCapabilities({
    context: context({ options: { role: "developer" } }),
    configuration: {
      skills: ["!*", "available-skill", "*", "!optional-skill"],
      extensions: ["!*", "builtin:codemode", "builtin:*", "!builtin:optional"],
    },
    roleHookAvailable: true,
  });

  assert.deepEqual(report.missing, []);
  assert.equal(report.live.skills.status, "available");
  assert.equal(report.live.extensions.status, "available");
});

test("blocks a requested role when the pi-ext-roles hook is not live", () => {
  const report = inspectLiveAgentCapabilities({
    context: context({ options: { role: "developer" } }),
    configuration: {
      skills: ["!*"],
      extensions: ["!*"],
    },
    roleHookAvailable: false,
  });

  assert.deepEqual(report.missing, [{ kind: "role", name: "developer" }]);
  assert.equal(report.live.role.status, "unavailable");
});

test("fails closed when the provider override drops the alias target", () => {
  // Reproduces the reported UNKNOWN_MODEL: reviewer-model resolves to
  // cliproxyapi/gpt-5.6-luna, but the live session runs under PI_PROVIDER=opencode-go
  // whose catalog lacks that route. Dispatch must report BLOCKED, never retry blindly.
  const input = {
    context: context({
      options: { role: "reviewer" },
      availableModels: new Set(["opencode-go/deepseek-v4.1-flash", "opencode-go/deepseek-v4-pro"]),
    }),
    configuration: {
      model: "cliproxyapi/gpt-5.6-luna:high",
      skills: ["!*", "available-skill"],
      extensions: ["!*", "builtin:codemode"],
    },
    roleHookAvailable: true,
  };

  const report = inspectLiveAgentCapabilities(input);
  assert.deepEqual(report.live.model, { name: "cliproxyapi/gpt-5.6-luna", status: "unavailable" });
  assert.deepEqual(report.missing, [{ kind: "model", name: "cliproxyapi/gpt-5.6-luna" }]);
  assert.throws(
    () => assertLiveAgentCapabilities(input),
    /Live agent capabilities unavailable before dispatch: model=cliproxyapi\/gpt-5\.6-luna\./,
  );
});

test("fails closed when design-taste is requested but unavailable live", () => {
  const input = {
    context: context({ options: { role: "developer" } }),
    configuration: {
      skills: ["!*", "design-taste"],
      extensions: ["!*", "builtin:codemode"],
    },
    roleHookAvailable: true,
  };

  const report = inspectLiveAgentCapabilities(input);
  assert.deepEqual(report.live.skills, {
    requested: ["design-taste"],
    status: "unavailable",
    missing: ["design-taste"],
  });
  assert.deepEqual(report.missing, [{ kind: "skill", name: "design-taste" }]);
  assert.throws(
    () => assertLiveAgentCapabilities(input),
    /Live agent capabilities unavailable before dispatch: skill=design-taste\./,
  );
});

test("accepts a direct top-level call without script tools", () => {
  const report = assertWorktreeCapability({ requested: true, layer: "top-level", callForm: "direct" });
  assert.equal(report.status, "supported");
  assert.deepEqual(report.problems, []);
});

test("rejects withWorktree from a subagent script before launch, naming the layer and the alternative", () => {
  const report = inspectWorktreeCapability({ requested: true, layer: "subagent", callForm: "direct" });
  assert.equal(report.status, "unsupported");
  assert.deepEqual(report.problems.map((problem) => problem.kind), ["layer"]);
  assert.throws(
    () => assertWorktreeCapability({ requested: true, layer: "subagent", callForm: "direct" }),
    /withWorktree from a subagent script is rejected by the runtime with INVALID_METADATA.*herdr worktree create --base dev/,
  );
});

test("fails closed when the layer or the call form is not stated", () => {
  const report = inspectWorktreeCapability({ requested: true });
  assert.equal(report.status, "unsupported");
  assert.deepEqual(report.problems.map((problem) => problem.kind), ["layer", "call-form"]);
  assert.match(report.problems[0].message, /from a unknown script/);
  assert.match(report.problems[1].message, /called as unknown/);
});

test("rejects an aliased or indirect withWorktree call", () => {
  for (const callForm of ["alias", "indirect"]) {
    assert.throws(
      () => assertWorktreeCapability({ requested: true, layer: "top-level", callForm }),
      new RegExp(`withWorktree called as ${callForm} is rejected by the runtime with INVALID_METADATA`),
    );
  }
});

test("rejects withWorktree when the scoped step needs script tools", () => {
  const report = inspectWorktreeCapability({ requested: true, layer: "top-level", callForm: "direct", usesScriptTools: true });
  assert.equal(report.status, "unsupported");
  assert.deepEqual(report.problems.map((problem) => problem.kind), ["script-tools"]);
  assert.throws(
    () => assertWorktreeCapability({ requested: true, layer: "top-level", callForm: "direct", usesScriptTools: true }),
    /tools\.\* calls are unavailable inside withWorktree/,
  );
});

test("reports every worktree problem at once and stays silent when not requested", () => {
  const both = inspectWorktreeCapability({ requested: true, layer: "subagent", callForm: "alias", usesScriptTools: true });
  assert.deepEqual(both.problems.map((problem) => problem.kind), ["layer", "call-form", "script-tools"]);
  assert.deepEqual(inspectWorktreeCapability(), { status: "not-requested", layer: null, problems: [] });
});

test("rejects a worktree passed as an agent option instead of a scope", () => {
  assert.equal(inspectWorktreeOption({}), null);
  assert.equal(inspectWorktreeOption({ label: "#1 [I#42]" }), null);
  const problem = inspectWorktreeOption({ worktree: "issue-42" });
  assert.equal(problem.kind, "worktree-option");
  assert.match(problem.message, /ignored by the runtime and shares the caller checkout/);
  assert.match(problem.message, /withWorktree\(name, callback\)/);
  assert.throws(() => assertWorktreeOption({ worktree: "issue-42" }), /Worktree dispatch unsupported before launch/);
});
