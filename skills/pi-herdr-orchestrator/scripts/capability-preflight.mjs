import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
export function validatePiPackageCandidate(candidateDir, { expectedVersion = null, exists = existsSync, isFile = null, readFile = readFileSync, realpath = null } = {}) {
  const isFilePath = isFile ?? ((path) => { try { return statSync(path).isFile(); } catch { return false; } });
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
  // Only an object bin.pi declaration counts: a string bin is npm shorthand
  // for a binary named after the (unscoped) package, not a bin.pi CLI.
  const bin = manifest.bin?.pi;
  if (typeof bin !== "string" || !bin || bin.includes("..") || bin.startsWith("/") || bin.startsWith("\\")) {
    return rejected("missing-entrypoint", `${candidateDir} declares no usable bin.pi CLI entrypoint`, version);
  }
  const canonicalRoot = canonicalizePath(candidateDir, realpath);
  const entrypoint = join(canonicalRoot, bin);
  if (!exists(entrypoint) || !isFilePath(entrypoint)) {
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
    // Wrong-version store entries stay candidates so validation reports
    // them as blocking rejected evidence instead of silently skipping.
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
  let current = resolve(startDir);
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

// Existence/staleness check over an already-resolved or captured Pi
// entrypoint (resolveManagedPiRuntime performs the name/version/bin.pi
// validation; a retained previous release entrypoint therefore passes
// here when it still exists). This inspector does not validate packages.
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
    // The loaded runtime is verified identity, but never exempt from
    // validation: walk up to its package root and validate it against the
    // managed current version. Problems are reported as evidence while the
    // loaded entrypoint is preserved verbatim for inspectManagedPiRuntime.
    const problems = [];
    const loadedRelease = managedReleaseVersionFromPath(argvEntrypoint);
    if (!currentVersion) problems.push({ kind: "unverified-version", path: argvEntrypoint, message: `loaded Pi entrypoint ${argvEntrypoint} cannot be verified: no managed current-version was read from ${installRoot} (release ${loadedRelease ?? "unknown"}, Current Pi version: unknown). BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
    else if (loadedRelease && loadedRelease !== currentVersion) problems.push({ kind: "release-mismatch", path: argvEntrypoint, release: loadedRelease, message: `loaded Pi entrypoint ${argvEntrypoint} is from release ${loadedRelease}, but Current Pi version: ${currentVersion}; the release segment of the loaded runtime does not match the managed current version. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
    let dir = dirname(argvEntrypoint);
    let manifestFound = false;
    for (;;) {
      if (exists(join(dir, "package.json"))) {
        const result = validatePiPackageCandidate(dir, { expectedVersion: currentVersion, exists, readFile, realpath });
        if (result.status === "rejected" && result.kind === "wrong-name") {
          // Enclosing non-Pi package manifest: keep walking up to Pi's root.
        } else {
          manifestFound = true;
          if (result.status === "rejected" && result.kind !== "missing-manifest") problems.push({ kind: result.kind, path: dir, version: result.version, message: result.message });
          else if (result.status === "valid" && canonicalizePath(argvEntrypoint, realpath) !== result.entrypoint) problems.push({ kind: "missing-entrypoint", path: argvEntrypoint, version: result.version, message: `loaded Pi entrypoint ${argvEntrypoint} does not equal the validated bin.pi entrypoint ${result.entrypoint} of its package (release ${loadedRelease ?? "unknown"}, Current Pi version: ${currentVersion ?? "unknown"}). BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
          break;
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    if (!manifestFound) problems.push({ kind: "missing-manifest", path: argvEntrypoint, message: `no Pi package.json found walking up from loaded Pi entrypoint ${argvEntrypoint} (release ${loadedRelease ?? "unknown"}, Current Pi version: ${currentVersion ?? "unknown"}); the loaded runtime cannot be validated. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
    const canonicalInstallRoot = canonicalizePath(installRoot, realpath);
    const canonicalArgv = canonicalizePath(argvEntrypoint, realpath);
    const outsideInstallRoot = Boolean(installRoot && canonicalArgv !== canonicalInstallRoot && !canonicalArgv.startsWith(`${canonicalInstallRoot}/`) && !canonicalArgv.startsWith(`${canonicalInstallRoot}\\`));
    if (outsideInstallRoot) problems.push({ kind: "outside-install-root", path: argvEntrypoint, message: `loaded Pi entrypoint ${argvEntrypoint} is outside the managed install root ${installRoot} (release ${loadedRelease ?? "unknown"}, Current Pi version: ${currentVersion ?? "unknown"}). BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
    return { installRoot, currentVersion, entrypoint: problems.length === 0 ? argvEntrypoint : null, exists, candidates: [], rejected: [], problems };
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
  const blocking = rejected.filter((entry) => entry.kind === "wrong-version" || entry.kind === "missing-entrypoint" || entry.kind === "unreadable-manifest");
  for (const entry of blocking) problems.push({ kind: entry.kind, path: entry.path, version: entry.version, message: entry.message });
  const unverifiedProblem = (path) => ({ kind: "unverified-version", path, message: `Pi package at ${path} cannot be verified against a managed release: no managed current-version was read from ${installRoot}. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
  if (valid.length === 1 && blocking.length === 0) {
    entrypoint = valid[0].entrypoint;
    if (!currentVersion) problems.push(unverifiedProblem(entrypoint));
  } else if (valid.length > 1) {
    const paths = valid.map((candidate) => candidate.canonicalRoot).join(", ");
    problems.push({ kind: "ambiguous", path: valid[0].canonicalRoot, message: `ambiguous Pi package resolution: ${valid.length} distinct validated packages at version ${currentVersion ?? "(any)"}: ${paths}. BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
  }
  if (!entrypoint && valid.length === 0 && problems.length === 0) {
    let resolvedPath = null;
    try { resolvedPath = fileURLToPath(resolveModule(PI_PACKAGE_NAME)); } catch { resolvedPath = null; }
    if (resolvedPath) {
      let dir = dirname(resolvedPath);
      for (;;) {
        if (exists(join(dir, "package.json"))) {
          const result = validatePiPackageCandidate(dir, { expectedVersion: currentVersion, exists, readFile, realpath });
          if (result.status === "valid") entrypoint = result.entrypoint;
          else { problems.push({ kind: result.kind, path: dir, version: result.version, message: result.message }); rejected.push({ kind: result.kind, sourceKind: "resolved", path: dir, version: result.version, message: result.message }); }
          break;
        }
        const parent = dirname(dir);
        if (parent === dir) break;
        dir = parent;
      }
    }
    if (entrypoint) return { installRoot, currentVersion, entrypoint, exists, candidates: valid, rejected, problems: currentVersion ? [] : [unverifiedProblem(entrypoint)] };
  }
  if (!entrypoint && valid.length === 0 && problems.length === 0) {
    const checked = sources.map((source) => source.path).join("; ");
    problems.push({ kind: "not-found", path: sources[0]?.path ?? installRoot, message: `Pi package not found for managed current version ${currentVersion ?? "unknown"} (checked: ${checked}). BLOCKED: restart the parent Pi pane/session so it relaunches via the managed \`pi\` launcher (bare \`pi\` resolves current-version dynamically); do not dispatch children from this stale parent.` });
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
  const { valid, rejected } = collectValidatedCandidates(nodeModulesSourcesFrom(startDir, expectedVersion, deps), deps);
  if (rejected.some((entry) => entry.kind === "wrong-version" || entry.kind === "missing-entrypoint" || entry.kind === "unreadable-manifest")) return null;
  return valid.length === 1 ? valid[0].entrypoint : null;
}

// Parse `pi list` output: a source line ("npm:<name>", "git:<repo>@<ref>",
// local path) followed by an indented path line; "(filtered)" marks an
// allowlisted package. Headers ("User packages:") are skipped.
export function parsePiList(stdout) {
  if (typeof stdout !== "string") return [];
  const entries = [];
  let pending = null;
  let pendingIndent = null;
  const flushIncomplete = () => { if (pending) entries.push({ ...pending, path: null }); pending = null; pendingIndent = null; };
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/^[A-Za-z][^:]*:$/.test(line) && !line.startsWith("/")) { flushIncomplete(); continue; }
    const indent = rawLine.length - rawLine.trimStart().length;
    const pathLike = line.startsWith("/") || /^[A-Za-z]:\\/.test(line) || line.startsWith("\\\\");
    const isPath = pending && indent > pendingIndent && pathLike;
    if (pathLike) {
      // A local-package source line can itself carry "(filtered)"; strip it
      // before treating the line as a path so filtered stays accurate.
      const filteredPath = line.endsWith("(filtered)");
      const pathLine = filteredPath ? line.slice(0, line.length - "(filtered)".length).trim() : line;
      if (isPath) { entries.push({ ...pending, path: pathLine, filtered: pending.filtered || filteredPath }); pending = null; pendingIndent = null; }
      else { flushIncomplete(); pending = { source: pathLine, name: pathLine, filtered: filteredPath }; pendingIndent = indent; }
      continue;
    }
    const filtered = line.endsWith("(filtered)");
    const source = filtered ? line.slice(0, line.length - "(filtered)".length).trim() : line;
    const colon = source.indexOf(":");
    const prefix = colon > 0 ? source.slice(0, colon) : "";
    const name = (prefix === "npm" || prefix === "git") ? source.slice(colon + 1) : source;
    flushIncomplete();
    pending = { source, name, filtered };
    pendingIndent = indent;
  }
  flushIncomplete();
  return entries;
}

// Installed inventory (`pi list`) is not live capability evidence: a package
// listed after this session started but absent from the live registry means
// the loaded runtime is stale. A filtered entry is intentionally not loaded
// live, so it is never plain missing: only when it is installed-but-filtered
// AND absent from the live report is it reported as missing-filtered (a
// distinct label, still counted as not live for dispatch). A restart cannot
// load a filtered package live; its remedy is removing the package filter.
export function inspectInstalledVsLive({ listed, liveNames }) {
  const live = liveNames instanceof Set ? liveNames : new Set(liveNames ?? []);
  const missing = [];
  const missingFiltered = [];
  for (const entry of listed ?? []) {
    if (live.has(entry.name)) continue;
    (entry.filtered ? missingFiltered : missing).push(entry.name);
  }
  const unavailable = missing.length > 0 || missingFiltered.length > 0;
  return { status: unavailable ? "unavailable" : "available", missing, missingFiltered };
}

export function assertInstalledMatchesLive(input) {
  const report = inspectInstalledVsLive(input);
  if (report.missing.length > 0 || report.missingFiltered.length > 0) {
    const parts = [];
    if (report.missing.length > 0) parts.push(`missing: ${report.missing.join(", ")}`);
    if (report.missingFiltered.length > 0) parts.push(`missing-filtered: ${report.missingFiltered.join(", ")}`);
    const remedies = [];
    if (report.missing.length > 0) remedies.push("BLOCKED: session restart required \u2014 these packages are installed (pi list) but not live in this session; restart the Pi session and redispatch.");
    if (report.missingFiltered.length > 0) remedies.push("filtered packages are intentionally excluded by package filters and will not load live on restart; remove the filter if a filtered package is required for dispatch.");
    throw new Error(`Installed-vs-live capability diff before dispatch: ${parts.join("; ")}. ${remedies.join(" ")}`);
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
