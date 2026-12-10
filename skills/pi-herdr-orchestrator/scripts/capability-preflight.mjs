const MAGIC_SELECTOR = /[*?[\]]/;

function modelCapability(model) {
  return model.split(":", 1)[0];
}

function concreteSelectors(selectors) {
  const baseline = selectors.lastIndexOf("!*");
  return [...new Set(selectors.slice(baseline + 1).filter((selector) =>
    typeof selector === "string" && selector.length > 0 && !selector.startsWith("!") && !MAGIC_SELECTOR.test(selector)
  ))];
}

function inspectResources(selectors, capabilities) {
  const requested = concreteSelectors(selectors);
  const missing = requested.filter((name) => !capabilities.includes(name));
  return {
    requested,
    status: missing.length === 0 ? "available" : "unavailable",
    missing,
  };
}

export function inspectLiveAgentCapabilities({ configuration, context, roleHookAvailable }) {
  const missing = [];
  const role = context.options.role === undefined
    ? { status: "not-requested" }
    : roleHookAvailable
      ? { status: "delegated-to-pi-ext-roles", name: context.options.role }
      : { status: "unavailable", name: context.options.role };
  if (role.status === "unavailable") missing.push({ kind: "role", name: role.name });

  const configuredModel = typeof configuration.model === "string"
    ? configuration.model
    : `${context.defaults.model.provider}/${context.defaults.model.model}`;
  const model = modelCapability(configuredModel);
  const modelStatus = context.availableModels.has(model) ? "available" : "unavailable";
  if (modelStatus === "unavailable") missing.push({ kind: "model", name: model });

  const skills = inspectResources(configuration.skills, context.capabilities.skills);
  const extensions = inspectResources(configuration.extensions, context.capabilities.extensions);
  for (const name of skills.missing) missing.push({ kind: "skill", name });
  for (const name of extensions.missing) missing.push({ kind: "extension", name });

  return {
    source: "AgentPreparationContext",
    live: {
      role,
      model: { name: model, status: modelStatus },
      skills,
      extensions,
    },
    missing,
  };
}

const WORKTREE_LAYERS = new Set(["top-level"]);
const WORKTREE_CALL_FORMS = new Set(["direct"]);

export function inspectWorktreeCapability({ requested = false, layer, callForm, usesScriptTools = false } = {}) {
  if (!requested) return { status: "not-requested", layer: layer ?? null, problems: [] };
  const problems = [];
  if (!WORKTREE_LAYERS.has(layer)) {
    problems.push({
      kind: "layer",
      message: `withWorktree from a ${layer ?? "unknown"} script is rejected by the runtime with INVALID_METADATA: only a direct call in the top-level workflow script is supported. Create the worktree with \`herdr worktree create --base dev\` and pass it as the tab working directory.`,
    });
  }
  if (!WORKTREE_CALL_FORMS.has(callForm)) {
    problems.push({
      kind: "call-form",
      message: `withWorktree called as ${callForm ?? "unknown"} is rejected by the runtime with INVALID_METADATA: aliases and indirect calls are unsupported, so call withWorktree(...) directly in the workflow script.`,
    });
  }
  if (usesScriptTools) {
    problems.push({
      kind: "script-tools",
      message: "tools.* calls are unavailable inside withWorktree: run repository tools in an agent step or outside the worktree scope.",
    });
  }
  return { status: problems.length === 0 ? "supported" : "unsupported", layer, problems };
}

export function inspectWorktreeOption(options = {}) {
  if (options.worktree === undefined) return null;
  return {
    kind: "worktree-option",
    message: "a `worktree` agent option is ignored by the runtime and shares the caller checkout: use a direct top-level withWorktree(name, callback) scope, or create the worktree with `herdr worktree create --base dev` and pass it as the tab working directory.",
  };
}

export function assertWorktreeOption(options) {
  const problem = inspectWorktreeOption(options);
  if (problem) throw new Error(`Worktree dispatch unsupported before launch: ${problem.message}`);
  return null;
}

export function assertWorktreeCapability(input) {
  const report = inspectWorktreeCapability(input);
  if (report.problems.length > 0) {
    throw new Error(`Worktree dispatch unsupported before launch: ${report.problems.map((problem) => problem.message).join(" ")}`);
  }
  return report;
}

export function assertLiveAgentCapabilities(input) {
  const report = inspectLiveAgentCapabilities(input);
  if (report.missing.length > 0) {
    const missing = report.missing.map(({ kind, name }) => `${kind}=${name}`).join(", ");
    throw new Error(`Live agent capabilities unavailable before dispatch: ${missing}. Installed package presence is not live capability evidence.`);
  }
  return report;
}
