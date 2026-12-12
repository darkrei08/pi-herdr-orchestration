import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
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

// Realpath is applied only after a candidate has been identified and
// validated by name/version/bin.pi; it collapses pnpm symlinks for dedupe
// and for the returned entrypoint path.
function canonicalizePath(path, realpath) {
  if (realpath) { try { return realpath(path); } catch { return path; } }
  try { return realpathSync(path); } catch { return path; }
}

// Validate one candidate package directory. No exports-map or main-condition
// resolution is involved: Pi declares its CLI under bin.pi only.
// Returns { status: "valid", root, canonicalRoot, version, entrypoint } or
// { status: "rejected", kind, path, version, message } with kind one of
// missing-manifest | unreadable-manifest | wrong-name | wrong-version |
// missing-entrypoint. A candidate is never substituted for another version.
export function validatePiPackageCandidate(candidateDir, { expectedVersion = null, exists = existsSync, readFile = readFileSync, realpath = null } = {}) {
  const rejected = (kind, message, version = null) => ({ status: "rejected", kind, path: candidateDir, version, message });
  const manifestPath = join(candidateDir, "package.json");
  if (!exists(manifestPath)) return rejected("missing-manifest", `no package.json at ${candidateDir}`);
  let manifest;
  try {
    manifest = JSON.parse(String(readFile(manifestPath, "utf8")));
  } catch (error) {
    return rejected("unreadable-manifest", `package.json at ${manifestPath} is unreadable: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!manifest || typeof manifest !== "object" || manifest.name !== PI_PACKAGE_NAME) {
    return rejected("wrong-name", `${manifestPath} does not declare ${PI_PACKAGE_NAME} (found ${typeof manifest?.name === "string" ? manifest.name : "no name"})`);
  }
  const version = typeof manifest.version === "string" && manifest.version ? manifest.version : null;
  if (expectedVersion && version !== expectedVersion) {
    return rejected("wrong-version", `${candidateDir} declares wrong version ${version ?? "(missing)"}; expected current Pi version ${expectedVersion}. No stale or unrelated package is substituted. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.`, version);
  }
  const bin = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.pi;
  if (typeof bin !== "string" || !bin || bin.includes("..") || bin.startsWith("/") || bin.startsWith("\\")) {
    return rejected("missing-entrypoint", `${candidateDir} declares no usable bin.pi CLI entrypoint`, version);
  }
  const canonicalRoot = canonicalizePath(candidateDir, realpath);
  const entrypoint = join(canonicalRoot, bin);
  if (!exists(entrypoint)) {
    return rejected("missing-entrypoint", `${candidateDir} declares bin.pi entrypoint ${entrypoint} but that file is missing. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.`, version);
  }
  return { status: "valid", root: candidateDir, canonicalRoot, version, entrypoint };
}

// pnpm store layout: <base>/node_modules/.pnpm/@earendil-works+pi-coding-agent@<version>[_<peers>]/node_modules/@earendil-works/pi-coding-agent
function pnpmStoreCandidateDirs(baseDir, expectedVersion, { exists = existsSync, readDir = readdirSync } = {}) {
  const storeDir = join(baseDir, "node_modules", ".pnpm");
  if (!exists(storeDir)) return [];
  let entries;
  try { entries = readDir(storeDir); } catch { return []; }
  const prefix = "@earendil-works+pi-coding-agent@";
  const candidates = [];
  for (const entry of entries) {
    const name = typeof entry === "string" ? entry : entry.name;
    if (!name.startsWith(prefix)) continue;
    const rest = name.slice(prefix.length);
    const separator = rest.indexOf("_");
    const versionFromName = separator === -1 ? rest : rest.slice(0, separator);
    if (!/^\d+\.\d+\.\d+/.test(versionFromName)) continue;
    if (expectedVersion && versionFromName !== expectedVersion) continue;
    candidates.push({ path: join(storeDir, name, "node_modules", "@earendil-works", "pi-coding-agent"), expectedVersion: expectedVersion ?? versionFromName });
  }
  return candidates;
}

function collectValidatedCandidates(sources, { exists, readFile, realpath }) {
  const valid = new Map();
  const rejected = [];
  for (const { kind, path, expectedVersion } of sources) {
    const result = validatePiPackageCandidate(path, { expectedVersion: expectedVersion ?? null, exists, readFile, realpath });
    if (result.status === "valid") {
      const existing = valid.get(result.canonicalRoot);
      if (!existing) valid.set(result.canonicalRoot, { kind, root: result.root, canonicalRoot: result.canonicalRoot, version: result.version, entrypoint: result.entrypoint });
    } else {
      rejected.push({ kind: result.kind, sourceKind: kind, path: result.path, version: result.version, message: result.message });
    }
  }
  return { valid: [...valid.values()], rejected };
}

function nodeModulesSourcesFrom(startDir, expectedVersion, deps) {
  const sources = [];
  let current = startDir;
  for (;;) {
    sources.push({ kind: "node-modules", path: join(current, "node_modules", "@earendil-works", "pi-coding-agent"), expectedVersion });
    for (const candidate of pnpmStoreCandidateDirs(current, expectedVersion, deps)) sources.push({ kind: "pnpm-store", ...candidate });
    const parent = dirname(current);
    if (parent === current) return sources;
    current = parent;
  }
}

export function piEntrypointFromResolvedUrl(resolvedUrl, { exists = existsSync, readFile = readFileSync, expectedVersion = null, realpath = null } = {}) {
  if (typeof resolvedUrl !== "string" || resolvedUrl.length === 0) return null;
  let current;
  try {
    current = fileURLToPath(resolvedUrl);
  } catch {
    return null;
  }
  while (true) {
    if (exists(join(current, "package.json"))) {
      const result = validatePiPackageCandidate(current, { expectedVersion, exists, readFile, realpath });
      return result.status === "valid" ? result.entrypoint : null;
    }
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function missingReleaseMessage(path, release, currentVersion) {
  return `Pi release path is missing: ${path} (release ${release ?? "unknown"}). Current Pi version (install/current-version): ${currentVersion ?? "unknown"}. Remedy: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.`;
}

export function inspectManagedPiRuntime({ currentVersion = null, entrypoint = null, installRoot = null, exists = existsSync, problems: resolutionProblems = [], candidates: validatedCandidates = [] } = {}) {
  const candidates = [];
  if (entrypoint) candidates.push({ kind: "entrypoint", path: entrypoint });
  if (installRoot && currentVersion) candidates.push({ kind: "current-release", path: join(installRoot, "releases", currentVersion) });
  const problems = [];
  for (const candidate of candidates) {
    if (exists(candidate.path)) continue;
    const release = managedReleaseVersionFromPath(candidate.path) ?? (candidate.kind === "current-release" ? currentVersion : null);
    problems.push({ kind: candidate.kind, path: candidate.path, release, message: missingReleaseMessage(candidate.path, release, currentVersion) });
  }
  for (const problem of resolutionProblems) {
    if (!problems.some((existing) => existing.kind === problem.kind && existing.path === problem.path)) problems.push(problem);
  }
  return {
    status: problems.length > 0 ? "missing" : candidates.length > 0 || validatedCandidates.length > 0 ? "available" : "not-applicable",
    currentVersion: currentVersion ?? null,
    entrypoint: entrypoint ?? null,
    installRoot: installRoot ?? null,
    checked: candidates.map((candidate) => candidate.path),
    candidates: validatedCandidates,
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

// Resolve the Pi package entrypoint without assuming a flat npm layout and
// without a manual symlink bridge. Sources, in trust order:
// 1. Verified runtime identity: argv[1] inside a managed release.
// 2. Trusted managed-install metadata (install/current-version): the
//    release root itself as a package root, the release lockfile layout
//    (releases/<v>/node_modules/<pkg>), and the release .pnpm store.
// 3. Package-manager layout from startDir: flat node_modules and the
//    .pnpm store at every ancestor.
// 4. import.meta.resolve, validated the same way (bin.pi only; Pi exports
//    "." without a main condition, so resolution failure is expected).
// Every candidate is validated by name/version/bin.pi before realpath
// canonicalization. Exactly one distinct canonical package at the expected
// version resolves; ambiguous, wrong-version, or missing-entrypoint
// candidates fail closed with evidence in `problems`/`rejected`.
export function resolveManagedPiRuntime({ env = process.env, homeDir = homedir(), argv = process.argv, resolveModule = (specifier) => import.meta.resolve(specifier), exists = existsSync, readFile = readFileSync, readDir = readdirSync, startDir = process.cwd(), realpath = null } = {}) {
  const installRoot = managedInstallRoot({ env, homeDir });
  const currentVersion = readManagedCurrentVersion(installRoot, readFile);
  const argvEntrypoint = typeof argv[1] === "string" && managedReleaseVersionFromPath(argv[1]) ? argv[1] : null;
  if (argvEntrypoint) {
    return { installRoot, currentVersion, entrypoint: argvEntrypoint, exists, candidates: [], rejected: [], problems: [] };
  }
  const deps = { exists, readFile, readDir, realpath };
  const sources = [];
  if (currentVersion) {
    const releaseRoot = join(installRoot, "releases", currentVersion);
    sources.push({ kind: "release-root", path: releaseRoot, expectedVersion: currentVersion });
    sources.push({ kind: "release-node-modules", path: join(releaseRoot, "node_modules", "@earendil-works", "pi-coding-agent"), expectedVersion: currentVersion });
    for (const candidate of pnpmStoreCandidateDirs(releaseRoot, currentVersion, deps)) sources.push({ kind: "release-pnpm-store", ...candidate });
  }
  if (typeof startDir === "string" && startDir.length > 0) sources.push(...nodeModulesSourcesFrom(startDir, currentVersion, deps));
  const { valid, rejected } = collectValidatedCandidates(sources, deps);
  let entrypoint = null;
  const problems = [];
  if (valid.length === 1) {
    entrypoint = valid[0].entrypoint;
  } else if (valid.length > 1) {
    const paths = valid.map((candidate) => candidate.canonicalRoot).join(", ");
    problems.push({ kind: "ambiguous", path: valid[0].canonicalRoot, message: `ambiguous Pi package resolution: ${valid.length} distinct validated packages at version ${currentVersion ?? "(any)"}: ${paths}. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
  } else {
    const blocking = rejected.filter((entry) => entry.kind === "wrong-version" || entry.kind === "missing-entrypoint" || entry.kind === "unreadable-manifest");
    for (const entry of blocking) problems.push({ kind: entry.kind, path: entry.path, version: entry.version, message: entry.message });
    if (problems.length === 0 && currentVersion) {
      const checked = sources.map((source) => source.path).join("; ");
      problems.push({ kind: "not-found", path: sources[0]?.path ?? installRoot, message: `Pi package not found for managed current version ${currentVersion} (checked: ${checked}). BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
    }
  }
  if (!entrypoint && valid.length === 0 && problems.length === 0) {
    try {
      const fromResolve = piEntrypointFromResolvedUrl(resolveModule(PI_PACKAGE_NAME), { exists, readFile, expectedVersion: currentVersion, realpath });
      if (fromResolve) entrypoint = fromResolve;
    } catch {
      entrypoint = null;
    }
    if (entrypoint) return { installRoot, currentVersion, entrypoint, exists, candidates: valid, rejected, problems: [] };
  }
  return { installRoot, currentVersion, entrypoint, exists, candidates: valid, rejected, problems };
}

// Walk up from startDir over flat node_modules and .pnpm stores. Returns
// the validated bin.pi entrypoint only when exactly one distinct canonical
// package matches; ambiguous or invalid candidates return null (fail
// closed), never a package directory or a stale version.
export function piEntrypointFromNodeModules(startDir, { exists = existsSync, readFile = readFileSync, readDir = readdirSync, realpath = null, expectedVersion = null } = {}) {
  if (typeof startDir !== "string" || startDir.length === 0) return null;
  const deps = { exists, readFile, readDir, realpath };
  const { valid } = collectValidatedCandidates(nodeModulesSourcesFrom(startDir, expectedVersion, deps), deps);
  return valid.length === 1 ? valid[0].entrypoint : null;
}

// Parse `pi list` output: a source line ("npm:<name>", "git:<repo>@<ref>",
// local path) followed by an indented path line; "(filtered)" marks an
// allowlisted package. Headers ("User packages:") are skipped.
export function parsePiList(stdout) {
  if (typeof stdout !== "string") return [];
  const entries = [];
  let pending = null;
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^[A-Za-z][^:]*:$/.test(line) && !line.startsWith("/")) { pending = null; continue; }
    const isPath = line.startsWith("/") || /^[A-Za-z]:\\/.test(line) || line.startsWith("\\\\");
    if (isPath) {
      if (pending) entries.push({ ...pending, path: line });
      pending = null;
      continue;
    }
    const filtered = line.endsWith("(filtered)");
    const source = filtered ? line.slice(0, line.length - "(filtered)".length).trim() : line;
    const colon = source.indexOf(":");
    const prefix = colon > 0 ? source.slice(0, colon) : "";
    const name = (prefix === "npm" || prefix === "git") ? source.slice(colon + 1) : source;
    pending = { source, name, filtered };
  }
  return entries;
}

// Installed inventory (`pi list`) is not live capability evidence: a package
// listed after this session started but absent from the live registry means
// the loaded runtime is stale.
export function inspectInstalledVsLive({ listed, liveNames }) {
  const live = liveNames instanceof Set ? liveNames : new Set(liveNames ?? []);
  const missing = (listed ?? []).map((entry) => entry.name).filter((name) => !live.has(name));
  return { status: missing.length === 0 ? "available" : "unavailable", missing };
}

export function assertInstalledMatchesLive(input) {
  const report = inspectInstalledVsLive(input);
  if (report.missing.length > 0) {
    throw new Error(`Installed-vs-live capability diff before dispatch: ${report.missing.join(", ")}. BLOCKED: session restart required \u2014 these packages are installed (pi list) but not live in this session; restart the Pi session and redispatch.`);
  }
  return report;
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
