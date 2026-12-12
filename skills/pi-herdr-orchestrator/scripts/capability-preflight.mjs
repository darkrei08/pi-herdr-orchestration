import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
      message: `withWorktree from a ${layer ?? "unknown"} script is rejected by the runtime with INVALID_METADATA: only a direct call in the top-level workflow script is supported. Create the worktree with \`herdr worktree create --base origin/dev\` and pass it as the tab working directory.`,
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
    message: "a `worktree` agent option is ignored by the runtime and shares the caller checkout: use a direct top-level withWorktree(name, callback) scope, or create the worktree with `herdr worktree create --base origin/dev` and pass it as the tab working directory.",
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

const PI_PACKAGE_NAME = "@earendil-works/pi-coding-agent";
const RELEASE_SEGMENT = /(?:^|[/\\])releases[/\\]([^/\\]+)[/\\]/;

export function managedReleaseVersionFromPath(pathname) {
  if (typeof pathname !== "string") return null;
  const match = RELEASE_SEGMENT.exec(pathname);
  return match ? match[1] : null;
}

export function managedInstallRoot({ env = process.env, homeDir = homedir() } = {}) {
  if (env.PI_MANAGED_INSTALL_ROOT) return env.PI_MANAGED_INSTALL_ROOT;
  if (env.PI_CODING_AGENT_DIR) return join(env.PI_CODING_AGENT_DIR, "install");
  return join(homeDir, ".pi", "agent", "install");
}

export function readManagedCurrentVersion(installRoot, readFile = readFileSync) {
  if (!installRoot) return null;
  try {
    const version = String(readFile(join(installRoot, "current-version"), "utf8")).trim();
    return version && !version.includes("/") && !version.includes("\\") && version !== "." && version !== ".." ? version : null;
  } catch {
    return null;
  }
}

export function piEntrypointFromResolvedUrl(resolvedUrl, { exists = existsSync, readFile = readFileSync } = {}) {
  if (typeof resolvedUrl !== "string" || resolvedUrl.length === 0) return null;
  let current;
  try {
    current = fileURLToPath(resolvedUrl);
  } catch {
    return null;
  }
  while (true) {
    const manifestPath = join(current, "package.json");
    if (exists(manifestPath)) {
      try {
        const manifest = JSON.parse(String(readFile(manifestPath, "utf8")));
        if (manifest.name === PI_PACKAGE_NAME) {
          const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.pi;
          return typeof bin === "string" && bin ? join(current, bin) : current;
        }
      } catch {
        return null;
      }
    }
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function missingReleaseMessage(path, release, currentVersion) {
  return `Pi release path is missing: ${path} (release ${release ?? "unknown"}). Current Pi version (install/current-version): ${currentVersion ?? "unknown"}. Remedy: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.`;
}

export function inspectManagedPiRuntime({ currentVersion = null, entrypoint = null, installRoot = null, exists = existsSync } = {}) {
  const candidates = [];
  if (entrypoint) candidates.push({ kind: "entrypoint", path: entrypoint });
  if (installRoot && currentVersion) candidates.push({ kind: "current-release", path: join(installRoot, "releases", currentVersion) });
  const problems = [];
  for (const candidate of candidates) {
    if (exists(candidate.path)) continue;
    const release = managedReleaseVersionFromPath(candidate.path) ?? (candidate.kind === "current-release" ? currentVersion : null);
    problems.push({ kind: candidate.kind, path: candidate.path, release, message: missingReleaseMessage(candidate.path, release, currentVersion) });
  }
  return {
    status: problems.length > 0 ? "missing" : candidates.length > 0 ? "available" : "not-applicable",
    currentVersion: currentVersion ?? null,
    entrypoint: entrypoint ?? null,
    installRoot: installRoot ?? null,
    checked: candidates.map((candidate) => candidate.path),
    problems,
    missingPath: problems[0]?.path ?? null,
    missingRelease: problems[0]?.release ?? null,
  };
}

export function assertManagedPiRuntime(input) {
  const report = inspectManagedPiRuntime(input);
  if (report.problems.length > 0) {
    throw new Error(`Stale Pi runtime before launch: ${report.problems.map((problem) => problem.message).join(" ")}`);
  }
  return report;
}

export function resolveManagedPiRuntime({ env = process.env, homeDir = homedir(), argv = process.argv, resolveModule = (specifier) => import.meta.resolve(specifier), exists = existsSync, readFile = readFileSync, startDir = process.cwd(), realpath = null } = {}) {
  const installRoot = managedInstallRoot({ env, homeDir });
  const currentVersion = readManagedCurrentVersion(installRoot, readFile);
  const argvEntrypoint = typeof argv[1] === "string" && managedReleaseVersionFromPath(argv[1]) ? argv[1] : null;
  let resolvedEntrypoint = null;
  if (!argvEntrypoint) {
    // Pi 1.9.1 declares bin.pi only and exports "." without a main
    // condition, so import.meta.resolve fails (ERR_PACKAGE_PATH_NOT_EXPORTED
    // / "No exports main defined") whenever the flat npm symlink bridge
    // at npm/node_modules/@earendil-works/pi-coding-agent is absent
    // (pnpm layout). Walk node_modules directly — realpath collapses
    // pnpm symlinks — and accept a bin-only CLI declaration.
    resolvedEntrypoint = piEntrypointFromNodeModules(startDir, { exists, readFile, realpath });
    if (!resolvedEntrypoint && currentVersion) {
      resolvedEntrypoint = piEntrypointFromNodeModules(join(installRoot, "releases", currentVersion), { exists, readFile, realpath });
    }
    if (!resolvedEntrypoint) {
      try {
        resolvedEntrypoint = piEntrypointFromResolvedUrl(resolveModule(PI_PACKAGE_NAME), { exists, readFile });
      } catch {
        resolvedEntrypoint = null;
      }
    }
  }
  return { installRoot, currentVersion, entrypoint: argvEntrypoint ?? resolvedEntrypoint, exists };
}

// Walk up from startDir looking for node_modules/@earendil-works/
// pi-coding-agent/package.json (flat npm, pnpm symlink, or managed
// release layout all collapse here). Returns the bin.pi entrypoint
// path, the package root when no bin is declared, or null.
export function piEntrypointFromNodeModules(startDir, { exists = existsSync, readFile = readFileSync, realpath = null } = {}) {
  if (typeof startDir !== "string" || startDir.length === 0) return null;
  let current = startDir;
  for (;;) {
    const candidate = join(current, "node_modules", "@earendil-works", "pi-coding-agent");
    const manifestPath = join(candidate, "package.json");
    if (exists(manifestPath)) {
      try {
        const manifest = JSON.parse(String(readFile(manifestPath, "utf8")));
        if (manifest.name === PI_PACKAGE_NAME) {
          const root = realpath ? realpath(candidate) : candidate;
          const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.pi;
          return typeof bin === "string" && bin ? join(root, bin) : root;
        }
      } catch {
        return null;
      }
    }
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

export function assertLiveAgentCapabilities(input) {
  const report = inspectLiveAgentCapabilities(input);
  if (report.missing.length > 0) {
    const missing = report.missing.map(({ kind, name }) => `${kind}=${name}`).join(", ");
    const roleStale = report.missing.some(({ kind }) => kind === "role");
    const remedy = roleStale
      ? " BLOCKED: session restart required — the pi-ext-roles hook is not live in this session (installed package presence is not live capability evidence); restart the Pi session and redispatch."
      : " Installed package presence is not live capability evidence; check the live session is current (restart the Pi session if packages were installed/updated after this session started).";
    throw new Error(`Live agent capabilities unavailable before dispatch: ${missing}.${remedy}`);
  }
  return report;
}
