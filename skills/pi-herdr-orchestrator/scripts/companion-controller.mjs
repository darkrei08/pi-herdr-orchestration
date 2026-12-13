import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { executeTransport, planTransport } from "./companion-transport.mjs";

export const CONTROLLER_SCHEMA = "companion-controller/1";
export const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;
export const DEFAULT_STALE_MS = 30 * 60 * 1000;
export const EXIT_OK = 0;
export const EXIT_BLOCKED = 2;
export const EXIT_UNKNOWN = 3;

export function slugify(value) {
  if (typeof value !== "string" || value.trim() === "") return "unknown-repo";
  const cleaned = value.trim().replace(/\.git$/, "");
  const tail = cleaned.split(/[:/]/).filter((part) => part.length > 0).pop() ?? "unknown-repo";
  const slug = tail.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug.slice(0, 40) : "unknown-repo";
}

export function deriveIdentity({ repoSlug: _repoSlug, remote, root, leadPaneId } = {}) {
  //NOTE: caller-supplied repoSlug never changes the identity; the slug derives from remote (or root) only, so the same repository+Lead cannot fork into two companions by varying the slug. The parameter is accepted for call-site compatibility and ignored.
  void _repoSlug;
  //NOTE: a symlinked root to the same repository must derive the same identity, or two companions can be launched for one Lead; canonicalize a resolvable root with realpathSync BEFORE deriving the slug, so the no-remote case also collapses symlink and real path to one name.
  let rootKey = typeof root === "string" && root !== "" ? root : "unknown-root";
  if (rootKey !== "unknown-root") {
    //NOTE: an unresolvable root (nonexistent/dangling) degrades to unknown-root, never the raw string: evaluatePlan treats unknown-root as UNKNOWN exit 3, so a plan can never authorize launch for a workspace that cannot be proven.
    //NOTE: a resolvable path that is not a directory (e.g. a regular file) is not a workspace root: degrade to unknown-root so evaluatePlan/status/inspect fail closed UNKNOWN instead of OK.
    try {
      const real = realpathSync(rootKey);
      rootKey = statSync(real).isDirectory() ? real : "unknown-root";
    } catch { rootKey = "unknown-root"; }
  }
  const slug = slugify(typeof remote === "string" && remote !== "" ? remote : rootKey);
  const remoteKey = typeof remote === "string" && remote !== "" ? remote : "unknown-remote";
  const paneKey = typeof leadPaneId === "string" && leadPaneId !== "" ? leadPaneId : "unknown-lead";
  const material = [remoteKey, rootKey, paneKey].join("\0");
  const hash = createHash("sha256").update(material, "utf8").digest("hex").slice(0, 12);
  const name = `companion-${slug}-${hash}`;
  return {
    name,
    slug,
    hash,
    remote: remoteKey,
    root: rootKey,
    leadPaneId: paneKey,
    leadKnown: paneKey !== "unknown-lead",
    key: `${slug}:${hash}`,
  };
}

export function decideReuse(existing, { now = Date.now(), staleMs = DEFAULT_STALE_MS, identity = null } = {}) {
  if (existing === null || existing === undefined) {
    return { state: "none", decision: "launch", reason: "no existing companion session" };
  }
  if (typeof existing !== "object" || Array.isArray(existing)) {
    return { state: "incompatible", decision: "blocked", reason: "existing session record is malformed" };
  }
  if (identity !== null && (typeof existing.identityName !== "string" || existing.identityName === "" || existing.identityName !== identity.name)) {
    return { state: "incompatible", decision: "blocked", reason: "existing session identity is missing or does not match derived identity" };
  }
  if (existing.operatorOwned === true || existing.state === "operator-owned") {
    return { state: "operator-owned", decision: "manual", reason: "existing session is operator-owned; never auto-closed or auto-prompted" };
  }
  //NOTE: incompatible wins over staleness: an incompatible record with an old lastSeenAt stays blocked, never relaunch.
  if (existing.state === "incompatible" || existing.incompatible === true) {
    return { state: "incompatible", decision: "blocked", reason: "existing session is incompatible with the derived identity or model resolution" };
  }
  const lastSeen = Number.isFinite(existing.lastSeenAt) ? existing.lastSeenAt : null;
  const staleByTime = lastSeen !== null && now - lastSeen > staleMs;
  if (existing.state === "stale" || staleByTime) {
    return { state: "stale", decision: "relaunch", reason: "existing session is stale; verify liveness before any relaunch and close only if owned" };
  }
  if (existing.state === "busy" || existing.state === "running") {
    return { state: "busy", decision: "busy", reason: "existing companion session is busy; suppress duplicate open" };
  }
  if (existing.state === "eligible" || existing.state === "idle" || existing.state === "available") {
    //NOTE: without a derived identity (identity === null) there is nothing to verify a record against, so reuse is refused even when owned === true; missing identityName hits the same branch.
    if (identity === null || typeof existing.identityName !== "string" || existing.identityName === "" || existing.identityName !== identity.name) {
      return { state: "incompatible", decision: "blocked", reason: "eligible session identity is unverified against the derived identity" };
    }
    //NOTE: reuse requires proven controller ownership: a name match alone could be a foreign or operator-created session, so unowned/unproven records fail closed BLOCKED.
    if (existing.owned !== true) {
      return { state: "incompatible", decision: "blocked", reason: "eligible session ownership is unproven (owned !== true); reuse refused" };
    }
    return { state: "eligible", decision: "reuse", reason: "existing owned companion session is eligible for reuse" };
  }
  if (existing.state === undefined || existing.state === null) {
    return { state: "incompatible", decision: "blocked", reason: "existing record carries no state; launch is not authorized" };
  }
  return { state: "incompatible", decision: "blocked", reason: `unrecognized existing session state: ${String(existing.state)}` };
}

const MUTATION_VERBS = new Set([
  "commit", "push", "merge", "checkout", "switch", "add", "rm", "mv", "reset", "clean",
  "rebase", "cherry-pick", "revert", "apply", "restore", "stash", "branch", "tag", "clone", "init",
  "close", "delete", "edit", "create", "comment", "label", "assign", "lock", "unlock",
]);

function lexicalInside(parent, candidate) {
  const resolvedParent = resolve(parent);
  const resolvedCandidate = resolve(candidate);
  return resolvedCandidate === resolvedParent || resolvedCandidate.startsWith(`${resolvedParent}${sep}`);
}

//NOTE: a realpath failure on a symlink component (dangling or looping) is refused outright; lexical append is only safe for the non-existent tail below a resolvable ancestor with no symlink components.
function resolveStrict(input) {
  let current = resolve(input);
  const remainder = [];
  for (;;) {
    try {
      const real = realpathSync(current);
      return remainder.length > 0 ? resolve(real, ...remainder) : real;
    } catch {
      let stat = null;
      try {
        stat = lstatSync(current);
      } catch {
        stat = null;
      }
      if (stat !== null && stat.isSymbolicLink()) return null;
      const parent = dirname(current);
      if (parent === current) return null;
      remainder.unshift(basename(current));
      current = parent;
    }
  }
}

//NOTE: a `.git` entry strictly between repoDir and the -C target means Git would operate on that nested repository, not the validated Lead repository; the target is refused even though it is lexically inside repoDir.
function hasNestedGitBoundary(resolvedParent, resolvedTarget) {
  let current = resolvedTarget;
  while (current !== resolvedParent) {
    try {
      lstatSync(join(current, ".git"));
      return true;
    } catch {
      //NOTE: no .git entry at this level; keep walking toward repoDir.
    }
    const parent = dirname(current);
    if (parent === current) return false;
    current = parent;
  }
  return false;
}

function isInside(parent, candidate) {
  const resolvedParent = resolveStrict(parent);
  if (resolvedParent === null) return false;
  const resolvedCandidate = resolveStrict(candidate);
  if (resolvedCandidate === null) return false;
  return lexicalInside(resolvedParent, resolvedCandidate);
}

export function validateCommand(argv, { repoDir = null, maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES } = {}) {
  //NOTE: a non-finite/non-positive cap (Infinity, NaN, 0, negative) would silently unbound output; normalize any invalid cap to the default bounded value.
  if (!Number.isInteger(maxOutputBytes) || maxOutputBytes <= 0) maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES;
  const refuse = (reason, code) => ({ allowed: false, status: "BLOCKED", reason, ...(code !== undefined ? { code } : {}), maxOutputBytes });
  const hasRepoDir = typeof repoDir === "string" && repoDir !== "";
  const refuseNoRepoDir = () => refuse("repoDir required for contained commands: path args after -- and git -C require repoDir", "REPO_DIR_REQUIRED");
  const allow = (category) => ({ allowed: true, status: "OK", category, reason: null, maxOutputBytes });
  if (!Array.isArray(argv) || argv.length === 0) return refuse("command must be a non-empty argv array");
  if (argv.some((arg) => typeof arg !== "string" || arg.length === 0)) return refuse("every argv entry must be a non-empty string");
  if (argv.some((arg) => /[\r\n]/.test(arg))) return refuse("argv entries must not contain newlines");
  const [file, ...rest] = argv;
  const mutationHit = rest.find((arg) => MUTATION_VERBS.has(arg));
  //NOTE: --help/-h launches Git's external help viewer (man/info pager); it is never a bounded read, in any position.
  if (rest.some((arg) => arg === "--help" || arg === "-h")) return refuse("--help/-h refused: it launches an external help viewer");
  if (file === "git") {
    let verbIndex = -1;
    for (let i = 0; i < rest.length; i += 1) {
      const arg = rest[i];
      if (arg === "-C") {
        i += 1;
        continue;
      }
      //NOTE: only the two read-only suppressions (optional locks, fsmonitor hook) are allowed as -c before the verb; any other config is refused.
      if (arg === "-c") {
        if (rest[i + 1] !== "core.optionalLocks=false" && rest[i + 1] !== "core.fsmonitor=false") return refuse("git -c before the verb is refused unless it is exactly core.optionalLocks=false or core.fsmonitor=false");
        i += 1;
        continue;
      }
      if (arg.startsWith("-")) return refuse(`git global option before the verb is refused: ${arg.split("=")[0]}`);
      verbIndex = i;
      break;
    }
    const verb = verbIndex === -1 ? undefined : rest[verbIndex];
    const dangerous = rest.find((arg) => ["--output", "--ext-diff", "--textconv", "--open-files-in-pager", "--config-env", "--git-dir", "--exec-path"].includes(arg.split("=")[0]));
    if (dangerous !== undefined) return refuse(`git option refused because it can write or execute: ${dangerous.split("=")[0]}`);
    //NOTE: the snapshot's exact read forms are allowlisted narrowly; broader branch/remote/rev-list forms stay refused.
    const tail = verbIndex === -1 ? [] : rest.slice(verbIndex + 1);
    const isSnapshotRead =
      (verb === "remote" && tail.length === 2 && tail[0] === "get-url" && tail[1] === "origin") ||
      (verb === "branch" && tail.length === 1 && tail[0] === "--show-current") ||
      (verb === "rev-list" && tail.join(" ") === "--left-right --count HEAD...@{upstream}") ||
      //NOTE: the exact `git diff HEAD` form only feeds the bounded dirty-content fingerprint; every other diff form stays refused unless it is the --stat form below.
      (verb === "diff" && tail.join(" ") === "--no-ext-diff --no-textconv HEAD") ||
      //NOTE: `ls-files -s -- <path>` reads the staged blob id for one contained path; it feeds the staged-content fingerprint and stays a bounded exact form.
      (verb === "ls-files" && tail.length === 3 && tail[0] === "-s" && tail[1] === "--");
    //NOTE: -C and `--` containment applies to snapshot reads too; the early allow below must not bypass it.
    const dashDash = rest.indexOf("--");
    if (dashDash !== -1 && rest.length > dashDash + 1) {
      if (!hasRepoDir) return refuseNoRepoDir();
      for (const candidate of rest.slice(dashDash + 1)) {
        //NOTE: Git pathspec magic (:(top), :/, :(exclude), ...) is interpreted by Git, not as a filesystem path: `:(top)secret` resolves lexically inside repoDir yet reads from the worktree top. Refuse every `:`-prefixed pathspec after --, with one exception: `:(literal)` disables magic interpretation, so the remainder is a plain path and is containment-checked as such.
        if (candidate.startsWith(":(literal)")) {
          const literal = candidate.slice(":(literal)".length);
          if (literal === "") return refuse("empty :(literal) pathspec refused after --");
          if (!isInside(repoDir, resolve(repoDir, literal))) return refuse(`path escapes repoDir: ${candidate}`);
          continue;
        }
        if (candidate.startsWith(":")) return refuse(`pathspec magic refused after --: ${candidate}`);
        if (!isInside(repoDir, resolve(repoDir, candidate))) return refuse(`path escapes repoDir: ${candidate}`);
      }
    }
    const cIndexes = rest.map((arg, idx) => (arg === "-C" ? idx : -1)).filter((idx) => idx !== -1);
    if (cIndexes.length > 1) return refuse("multiple git -C options are refused");
    if (cIndexes.length === 1) {
      const target = rest[cIndexes[0] + 1];
      if (target === undefined) return refuse("git -C target must be inside repoDir");
      if (!hasRepoDir) return refuseNoRepoDir();
      //NOTE: a relative -C target resolves against repoDir (the exec cwd), not the process cwd.
      if (!isInside(repoDir, resolve(repoDir, target))) {
        return refuse("git -C target must be inside repoDir");
      }
      const resolvedParent = resolveStrict(repoDir);
      const resolvedTarget = resolveStrict(resolve(repoDir, target));
      if (resolvedParent !== null && resolvedTarget !== null && hasNestedGitBoundary(resolvedParent, resolvedTarget)) {
        return refuse("git -C target is inside a nested repository, not the validated repoDir");
      }
    }
    if (isSnapshotRead) return allow(`git-${verb}`);
    if (verb !== undefined && MUTATION_VERBS.has(verb)) return refuse(`git mutation verb refused: ${verb}`);
    if (mutationHit !== undefined && verb !== "diff") return refuse(`mutation verb refused in git command: ${mutationHit}`);
    const allowed = new Set(["status", "log", "rev-parse", "diff"]);
    if (verb === undefined || !allowed.has(verb)) return refuse(`git verb not allowlisted: ${String(verb)}`);
    if (verb === "status") {
      const statusArgs = rest.slice(verbIndex + 1);
      //NOTE: status is allowed only with an exact --porcelain or --porcelain=v1 flag (plus optional --untracked-files=all and contained paths after --); --porcelain=v2, a bare `status --`, and free positionals are refused.
      const dd = statusArgs.indexOf("--");
      const beforeDD = dd === -1 ? statusArgs : statusArgs.slice(0, dd);
      const hasPorcelain = beforeDD.includes("--porcelain") || beforeDD.includes("--porcelain=v1");
      const badStatus = beforeDD.find((arg) => arg !== "--porcelain" && arg !== "--porcelain=v1" && arg !== "--untracked-files=all");
      if (badStatus !== undefined) return refuse(`git status is allowed only as --porcelain or --porcelain=v1 read; other flags/positionals are refused: ${badStatus.split("=")[0]}`);
      if (!hasPorcelain) return refuse("git status requires --porcelain or --porcelain=v1");
    }
    if (verb === "rev-parse") {
      const rpArgs = rest.slice(verbIndex + 1);
      const rpAllowed = (rpArgs.length === 1 && (rpArgs[0] === "HEAD" || rpArgs[0] === "--show-toplevel" || rpArgs[0] === "--verify")) || rpArgs.join(" ") === "--abbrev-ref --symbolic-full-name @{upstream}";
      if (!rpAllowed) return refuse("git rev-parse is allowed only as HEAD, --show-toplevel, --verify, or --abbrev-ref --symbolic-full-name @{upstream}");
    }
    if (verb === "log") {
      const logArgs = rest.slice(verbIndex + 1);
      //NOTE: a count limit is mandatory: --oneline alone still traverses unbounded history and the output cap does not stop traversal, so -N/--max-count=N is required alongside any allowed flags.
      const badLogFlag = logArgs.find((arg) => arg.startsWith("-") && arg !== "--oneline" && !/^-\d+$/.test(arg) && !/^--max-count(=\d+)?$/.test(arg) && arg !== "--no-ext-diff" && arg !== "--no-textconv");
      if (badLogFlag !== undefined) return refuse(`git log is allowed only as a bounded oneline/count read (--oneline, -N, --max-count=N); other flags are refused: ${badLogFlag.split("=")[0]}`);
      if (!logArgs.some((arg) => /^-\d+$/.test(arg) || /^--max-count(=\d+)?$/.test(arg))) return refuse("git log requires a bounded count (-N or --max-count=N); --oneline alone traverses unbounded history");
    }
    if (verb === "diff") {
      const dashDashAt = rest.indexOf("--");
      const beforeDashDash = dashDashAt === -1 ? rest : rest.slice(0, dashDashAt);
      const diffArgs = beforeDashDash.slice(verbIndex + 1);
      //NOTE: --stat[=<width>] is the only diff flag allowed, plus mandatory --no-ext-diff/--no-textconv so repo-configured external diff helpers can never execute during a read; --name-only/--raw/--numstat/--shortstat and patch forms make output unbounded or non-stat.
      const badFlag = diffArgs.find((arg) => arg.startsWith("-") && !/^--stat(=\d+)?$/.test(arg) && arg !== "--no-ext-diff" && arg !== "--no-textconv");
      if (badFlag !== undefined) return refuse(`git diff is allowed only with --stat[=<width>] --no-ext-diff --no-textconv; other diff flags are refused: ${badFlag.split("=")[0]}`);
      if (!diffArgs.some((arg) => /^--stat(=\d+)?$/.test(arg))) return refuse("git diff is allowed only with --stat");
      if (!diffArgs.includes("--no-ext-diff") || !diffArgs.includes("--no-textconv")) return refuse("git diff requires --no-ext-diff --no-textconv so repository-configured diff helpers never execute");
    }
    return allow(`git-${verb}`);
  }
  if (file === "gh") {
    //NOTE: gh aliases --web/-w (browser) and --watch are unbounded/interactive, never bounded reads; refuse every short/long form, incl. -w=.. and clustered shorts containing w.
    const dangerousGh = rest.find((arg) => {
      const head = arg.split("=")[0];
      return ["--web", "--watch"].includes(head) || /^-[A-Za-z]*w[A-Za-z]*$/.test(head);
    });
    if (dangerousGh !== undefined) return refuse(`gh option refused because it is not a bounded read: ${dangerousGh.split("=")[0]}`);
    if (mutationHit !== undefined) return refuse(`gh mutation verb refused: ${mutationHit}`);
    const [resource, verb] = rest;
    if (!["pr", "issue"].includes(resource)) return refuse(`gh resource not allowlisted: ${String(resource)}`);
    if (!["view", "list"].includes(verb)) return refuse(`gh verb not allowlisted: ${String(verb)}`);
    //NOTE: for view the positional target must be a bare positive integer; a URL (org/repo/issues/N) would retarget facts to another repository exactly like --repo.
    const ghTail = rest.slice(2);
    if (verb === "view" && (ghTail.length === 0 || !/^\d+$/.test(ghTail[0]) || Number.parseInt(ghTail[0], 10) <= 0)) return refuse("gh view target must be a bare positive-integer issue/PR number, not a URL");
    const GH_VALUE_FLAGS = new Set(["--state", "--json", "--limit"]);
    const GH_STATE_VALUES = new Set(["open", "closed", "all", "merged"]);
    const GH_JSON_FIELDS = new Set(["number", "title", "body", "state", "assignees", "headRefName", "isDraft"]);
    let badGhArg = null;
    for (let i = 0; i < ghTail.length; i += 1) {
      const arg = ghTail[i];
      if (!arg.startsWith("-")) {
        //NOTE: list takes no positional target; view's one integer target was already checked above. Any other positional is an unscoped form (e.g. a URL) and is refused.
        if (verb === "list" || i > 0) { badGhArg = arg; break; }
        continue;
      }
        const head = arg.split("=")[0];
        if (!GH_VALUE_FLAGS.has(head)) { badGhArg = arg; break; }
        const value = arg.includes("=") ? arg.split("=").slice(1).join("=") : ghTail[i + 1];
        //NOTE: a separate value token belongs to THIS flag; skip it so it is not mistaken for a positional (values are validated here, not by position).
        if (!arg.includes("=")) i += 1;
        if (head === "--state" && !GH_STATE_VALUES.has(String(value).toLowerCase())) { badGhArg = arg; break; }
        if (head === "--json" && (typeof value !== "string" || value.split(",").some((f) => !GH_JSON_FIELDS.has(f.trim())))) { badGhArg = arg; break; }
        if (head === "--limit") {
          if (typeof value !== "string" || !/^[0-9]+$/.test(value)) { badGhArg = arg; break; }
          const n = Number(value);
          if (!(n > 0 && n <= 100)) { badGhArg = arg; break; }
        }
    }
    if (badGhArg !== null) return refuse(`gh option refused (not a bounded, repo-scoped read form): ${badGhArg.split("=")[0]}`);
    return allow(`gh-${resource}-${verb}`);
  }
  return refuse(`command not allowlisted: ${file}`);
}

function defaultExec(file, args, { cwd, maxOutputBytes }) {
  //NOTE: GH_REPO and every GIT_* variable (GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE retargeting, GIT_CONFIG_COUNT/GIT_CONFIG_KEY_*/GIT_CONFIG_VALUE_* config override, GIT_TRACE* file-writing tracing) must never redirect, spoof or write during a scoped read; strip them all from the child environment.
  const env = { ...process.env };
  delete env.GH_REPO;
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  const stdout = execFileSync(file, args, { cwd, encoding: "utf8", maxBuffer: maxOutputBytes, shell: false, env });
  return { stdout, stderr: "", status: 0 };
}

export function runReadOnlyCommand(argv, { repoDir = null, exec = defaultExec, maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES } = {}) {
  if (!Number.isInteger(maxOutputBytes) || maxOutputBytes <= 0) maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES;
  //NOTE: repoDir scopes every read to the validated Lead repository; without it the process cwd would silently define scope, so execution is BLOCKED.
  if (typeof repoDir !== "string" || repoDir === "") return { status: "BLOCKED", reason: "repoDir is required; reads never run in the process cwd", stdout: null, truncated: false };
  const check = validateCommand(argv, { repoDir, maxOutputBytes });
  if (!check.allowed) return { status: "BLOCKED", reason: check.reason, stdout: null, truncated: false };
  //NOTE: `git status --porcelain` may refresh/write the index and can invoke a configured fsmonitor hook; each protective -c is injected independently when missing, so a caller supplying only one setting still gets the other and no duplicate pair. Presence is checked only among pre-verb `-c` values, so a pathspec literally named like a config cannot suppress injection.
  const inject = [];
  if (argv[0] === "git") {
    const preVerb = [];
    for (let i = 1; i < argv.length; i += 1) {
      if (argv[i] === "-c") { preVerb.push(argv[i + 1]); i += 1; continue; }
      if (argv[i] === "-C") { i += 1; continue; }
      break;
    }
    if (!preVerb.includes("core.optionalLocks=false")) inject.push("-c", "core.optionalLocks=false");
    if (!preVerb.includes("core.fsmonitor=false")) inject.push("-c", "core.fsmonitor=false");
  }
  const execArgs = [...inject, ...argv.slice(1)];
  try {
    const result = exec(argv[0], execArgs, { cwd: repoDir, maxOutputBytes, shell: false });
    //NOTE: an injected exec result without an integer status is unproven evidence, never success.
    if (result === null || typeof result !== "object" || !Number.isInteger(result.status)) {
      return { status: "UNKNOWN", reason: `${argv[0]} returned a malformed result without an integer status`, stdout: null, truncated: false };
    }
    if (result.status !== 0) {
      return { status: "UNKNOWN", reason: `${argv[0]} exited ${result.status}`, stdout: null, truncated: false };
    }
    //NOTE: status 0 with missing/non-string stdout is unproven evidence, never an empty OK read.
    if (typeof result.stdout !== "string") {
      return { status: "UNKNOWN", reason: `${argv[0]} returned a malformed result without string stdout`, stdout: null, truncated: false };
    }
    const raw = result.stdout;
    if (Buffer.byteLength(raw, "utf8") > maxOutputBytes) {
      return { status: "UNKNOWN", reason: `${argv[0]} output truncated: exceeds ${maxOutputBytes} byte cap`, stdout: null, truncated: true };
    }
    return { status: "OK", reason: null, stdout: raw, truncated: false };
  } catch (error) {
    return { status: "UNKNOWN", reason: `${argv[0]} failed: ${error.message}`, stdout: null, truncated: false };
  }
}

export function duplicateDecision({ requestId, identity, priorRequests = [] } = {}) {
  if (typeof requestId !== "string" || requestId === "") {
    return { suppress: false, reason: "no request id supplied; duplicate suppression cannot be proven" };
  }
  const identityName = typeof identity === "string" ? identity : identity?.name;
  if (typeof identityName !== "string" || identityName === "") {
    return { suppress: false, reason: "no identity supplied; duplicate suppression cannot be proven" };
  }
  const priors = Array.isArray(priorRequests) ? priorRequests : [];
  const hit = priors.find((prior) => prior !== null && typeof prior === "object" && prior.requestId === requestId && prior.identityName === identityName);
  if (hit !== undefined) return { suppress: true, reason: "same request id and identity already delivered" };
  return { suppress: false, reason: "no prior delivery for this request id and identity" };
}

const MODEL_SOURCES = new Set(["pi-model-fit", "registered-alias", "operator-override"]);

export function resolveModelGate(resolved, { currentSessionId = null } = {}) {
  const blocked = (reason) => ({ status: "BLOCKED", exitCode: EXIT_BLOCKED, reason });
  if (resolved === null || resolved === undefined || typeof resolved !== "object" || Array.isArray(resolved)) {
    return blocked("model resolution missing: no resolved model supplied");
  }
  //NOTE: whitespace-only strings are missing evidence, never a resolved value: a model of "   " must block, not pass as OK.
  if (typeof resolved.role !== "string" || resolved.role.trim() === "") return blocked("model resolution missing role");
  if (resolved.role !== "companion") return blocked(`model resolution is not for the companion role: ${resolved.role}`);
  if (typeof resolved.model !== "string" || resolved.model.trim() === "") return blocked("model resolution missing model");
  if (resolved.effort !== undefined && resolved.effort !== null && (typeof resolved.effort !== "string" || resolved.effort.trim() === "")) {
    return blocked("model resolution carries an invalid effort value");
  }
  if (typeof resolved.source !== "string" || resolved.source.trim() === "") return blocked("model resolution missing source");
  if (!MODEL_SOURCES.has(resolved.source)) return blocked(`model resolution source not recognized: ${resolved.source}`);
  if (resolved.conflicts !== undefined) {
    if (!Array.isArray(resolved.conflicts) || resolved.conflicts.some((entry) => typeof entry !== "string")) {
      return blocked("model resolution conflicts value is malformed; only an absent or empty string array can pass");
    }
    if (resolved.conflicts.length > 0) return blocked("model resolution conflicting evidence");
  }
  if (resolved.evidenceFresh === false) return blocked("model evidence stale");
  if (resolved.evidenceFresh !== true) return blocked("model evidence missing");
  if (resolved.source === "operator-override") {
    //NOTE: session-scoped means recorded for THIS (caller-supplied, trusted) session: both ids must equal currentSessionId, so an override recorded for another session cannot be replayed. Without a current session id an override never passes.
    if (resolved.recorded !== true || typeof currentSessionId !== "string" || currentSessionId === "" || resolved.sessionId !== currentSessionId || resolved.recordedForSessionId !== currentSessionId) return blocked("operator override must be session-scoped to the current session and recorded");
  }
  return {
    status: "OK",
    exitCode: EXIT_OK,
    role: resolved.role,
    model: resolved.model,
    effort: resolved.effort ?? null,
    source: resolved.source,
    reason: `model resolved via ${resolved.source} with fresh evidence`,
  };
}

export function canCloseSession({ sessionName, paneId, ownedSessions = [] } = {}) {
  const owned = Array.isArray(ownedSessions) ? ownedSessions : [];
  const hasName = typeof sessionName === "string" && sessionName !== "";
  const hasPane = typeof paneId === "string" && paneId !== "";
  if (!hasName || !hasPane) return { allowed: false, status: "BLOCKED", reason: "both session name and pane id are required; name-only or pane-only close refused" };
  const hit = owned.find((entry) => entry !== null && typeof entry === "object" && entry.name === sessionName && entry.paneId === paneId);
  if (hit === undefined) return { allowed: false, status: "BLOCKED", reason: "session is not owned by this controller; close refused" };
  if (hit.operatorOwned === true) return { allowed: false, status: "BLOCKED", reason: "session is operator-owned; close refused" };
  if (hit.owned !== true) return { allowed: false, status: "BLOCKED", reason: "owned flag is not true; close refused" };
  return { allowed: true, status: "OK", reason: "session is owned by this controller" };
}

export function evaluatePlan({
  repoSlug,
  remote,
  root,
  leadPaneId,
  existing = null,
  priorRequests = null,
  requestId = null,
  resolvedModel = null,
  currentSessionId = null,
  now = Date.now(),
  staleMs = DEFAULT_STALE_MS,
} = {}) {
  const identity = deriveIdentity({ repoSlug, remote, root, leadPaneId });
  const reuse = decideReuse(existing, { now, staleMs, identity });
  const duplicate = requestId === null || !Array.isArray(priorRequests) && priorRequests !== null ? null : duplicateDecision({ requestId, identity, priorRequests });
  const priorEvidenceMissing = !Array.isArray(priorRequests);
  const modelGate = resolveModelGate(resolvedModel, { currentSessionId });
  let status = "OK";
  let exitCode = EXIT_OK;
  if (modelGate.status === "BLOCKED" && resolvedModel !== null) {
    status = "BLOCKED";
    exitCode = EXIT_BLOCKED;
  } else if (resolvedModel === null) {
    status = "UNKNOWN";
    exitCode = EXIT_UNKNOWN;
  }
  if (reuse.decision === "blocked") {
    status = "BLOCKED";
    exitCode = EXIT_BLOCKED;
  }
  if (reuse.decision === "busy" || reuse.decision === "manual" || reuse.decision === "relaunch") {
    status = "BLOCKED";
    exitCode = EXIT_BLOCKED;
  }
  const hasRequestId = typeof requestId === "string" && requestId !== "";
  //NOTE: the planner itself (not only the CLI) requires delivery-history evidence: absent/non-array priorRequests can never yield OK, since a delivered request could be resent.
  if (priorEvidenceMissing) { status = "BLOCKED"; exitCode = EXIT_BLOCKED; }
  if ((duplicate !== null && duplicate.suppress === true) || !hasRequestId) {
    //NOTE: without a request id duplicate suppression cannot be proven, so a plan is never OK.
    status = "BLOCKED";
    exitCode = EXIT_BLOCKED;
  }
  //NOTE: root is required for OK; a remote alone cannot prove the workspace, so remote-only is UNKNOWN (exit 3), never OK.
  if (identity.root === "unknown-root" && exitCode === EXIT_OK) {
    status = "UNKNOWN";
    exitCode = EXIT_UNKNOWN;
  }
  if (!identity.leadKnown && exitCode === EXIT_OK) {
    status = "UNKNOWN";
    exitCode = EXIT_UNKNOWN;
  }
  return { schema: CONTROLLER_SCHEMA, identity, reuse, duplicate, modelGate, status, exitCode };
}

function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
    const next = args[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return flags;
}

function parseJsonFlag(value) {
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export function runCli(args, { now = Date.now(), currentSessionId = null } = {}) {
  const [verb, ...rest] = args;
  const flags = parseFlags(rest);
  const emit = (payload, exitCode) => ({ payload, exitCode });
  if (verb === "plan") {
    const resolvedModel = typeof flags.modelJson === "string" ? parseJsonFlag(flags.modelJson) : null;
    const priorRequestsParsed = typeof flags.priorRequestsJson === "string" ? parseJsonFlag(flags.priorRequestsJson) : null;
    //NOTE: missing prior-request evidence is not an empty history: without it duplicate delivery cannot be disproven, so plan fails closed BLOCKED before evaluating anything.
    if (priorRequestsParsed === null || !Array.isArray(priorRequestsParsed)) return emit({ status: "BLOCKED", reason: "--prior-requests-json (JSON array) is required; duplicate evidence not proven" }, EXIT_BLOCKED);
    const existingStatus = typeof flags.existingStatus === "string" ? flags.existingStatus : null;
    const lastSeenAt = typeof flags.lastSeenAt === "string" ? Number(flags.lastSeenAt) : null;
    const existing = existingStatus === null || existingStatus === "none" ? null : { state: existingStatus, lastSeenAt, identityName: typeof flags.identityName === "string" ? flags.identityName : null, owned: flags.owned === "true" };
    const plan = evaluatePlan({
      repoSlug: flags.repoSlug, remote: flags.remote, root: flags.root, leadPaneId: flags.leadPane,
      existing, priorRequests: priorRequestsParsed,
      requestId: typeof flags.requestId === "string" ? flags.requestId : null,
      resolvedModel, now, currentSessionId,
    });
    return emit(plan, plan.exitCode);
  }
  if (verb === "status") {
    const existingStatus = typeof flags.existingStatus === "string" ? flags.existingStatus : null;
    if (existingStatus === null) return emit({ status: "UNKNOWN", reason: "--existing-status is required" }, EXIT_UNKNOWN);
    const identity = deriveIdentity({ repoSlug: flags.repoSlug, remote: flags.remote, root: flags.root, leadPaneId: flags.leadPane });
    const lastSeenAt = typeof flags.lastSeenAt === "string" ? Number(flags.lastSeenAt) : null;
    const existing = existingStatus === "none" ? null : { state: existingStatus, lastSeenAt, identityName: typeof flags.identityName === "string" ? flags.identityName : null, owned: flags.owned === "true" };
    //NOTE: identity verification is never skipped: without a lead pane the derived identity cannot be checked, so an existing session is BLOCKED (incompatible) rather than OK.
    const reuse = flags.leadPane === undefined && existing !== null
      ? { state: "incompatible", decision: "blocked", reason: "identity unverified: --lead-pane is required to derive the companion identity" }
      : decideReuse(existing, { now, identity });
    let exitCode = reuse.decision === "blocked" || reuse.decision === "busy" || reuse.decision === "manual" || reuse.decision === "relaunch" ? EXIT_BLOCKED : EXIT_OK;
    let status = exitCode === EXIT_OK ? "OK" : "BLOCKED";
    //NOTE: like evaluatePlan, status never reports OK on unverified identity evidence: an unresolvable root or unknown Lead pane downgrades even a `none` (launch) verdict to UNKNOWN exit 3.
    if (exitCode === EXIT_OK && (identity.root === "unknown-root" || !identity.leadKnown)) {
      status = "UNKNOWN";
      exitCode = EXIT_UNKNOWN;
    }
    return emit({ schema: CONTROLLER_SCHEMA, identity, reuse, status }, exitCode);
  }
  if (verb === "inspect") {
    const identity = deriveIdentity({ repoSlug: flags.repoSlug, remote: flags.remote, root: flags.root, leadPaneId: flags.leadPane });
    const command = typeof flags.commandJson === "string" ? parseJsonFlag(flags.commandJson) : null;
    if (!Array.isArray(command)) return emit({ status: "UNKNOWN", reason: "--command-json must be a JSON argv array" }, EXIT_UNKNOWN);
    const check = validateCommand(command, { repoDir: typeof flags.root === "string" ? flags.root : null });
    const resolvedModel = typeof flags.modelJson === "string" ? parseJsonFlag(flags.modelJson) : null;
    const modelGate = resolveModelGate(resolvedModel, { currentSessionId });
    let exitCode = EXIT_OK;
    let status = "OK";
    if (!check.allowed) {
      status = "BLOCKED";
      exitCode = EXIT_BLOCKED;
    } else if (resolvedModel === null) {
      status = "UNKNOWN";
      exitCode = EXIT_UNKNOWN;
    } else if (modelGate.status === "BLOCKED") {
      status = "BLOCKED";
      exitCode = EXIT_BLOCKED;
    }
    //NOTE: like plan/status, inspect never reports OK on unverified identity evidence: a missing/unresolvable root or unknown Lead pane downgrades an otherwise-allowed command to UNKNOWN exit 3.
    if (exitCode === EXIT_OK && (identity.root === "unknown-root" || !identity.leadKnown)) {
      status = "UNKNOWN";
      exitCode = EXIT_UNKNOWN;
    }
    return emit({ schema: CONTROLLER_SCHEMA, identity, commandCheck: check, modelGate, status }, exitCode);
  }
  if (verb === "transport") {
    const live = flags.executeLive === true || flags.executeLive === "true";
    const leadPaneId = typeof flags.leadPane === "string" ? flags.leadPane : null;
    //NOTE: live transport is refused before any runner call unless both --execute-live and an explicit --lead-pane are present; a guessed pane is never a transport target.
    if (live && (leadPaneId === null || leadPaneId.trim() === "")) {
      return emit({ status: "BLOCKED", reason: "live transport requires --execute-live and an explicit --lead-pane <id>" }, EXIT_BLOCKED);
    }
    const identity = typeof flags.identity === "string" && flags.identity !== ""
      ? flags.identity
      : deriveIdentity({ repoSlug: flags.repoSlug, remote: flags.remote, root: flags.root, leadPaneId }).name;
    const priorRequestsParsed = typeof flags.priorRequestsJson === "string" ? parseJsonFlag(flags.priorRequestsJson) : [];
    const ownedSessionsParsed = typeof flags.ownedSessionsJson === "string" ? parseJsonFlag(flags.ownedSessionsJson) : [];
    const transportArgs = {
      leadPaneId,
      identity,
      modelRecord: typeof flags.modelJson === "string" ? parseJsonFlag(flags.modelJson) : null,
      promptText: typeof flags.promptText === "string" ? flags.promptText : undefined,
      requestId: typeof flags.requestId === "string" ? flags.requestId : null,
      priorRequests: Array.isArray(priorRequestsParsed) ? priorRequestsParsed : [],
      ownedSessions: Array.isArray(ownedSessionsParsed) ? ownedSessionsParsed : [],
      timeoutMs: typeof flags.timeoutMs === "string" ? Number(flags.timeoutMs) : undefined,
      currentSessionId,
    };
    if (!live) {
      const plan = planTransport(transportArgs);
      return emit(plan, plan.status === "DRY_RUN" ? EXIT_OK : EXIT_BLOCKED);
    }
    //NOTE: only the live transport branch is async (the runner may be); every existing verb stays sync, and the CLI entry awaits uniformly.
    return executeTransport({ ...transportArgs, live: true }).then((result) => {
      const exitCode = result.status === "OK" ? EXIT_OK : result.status === "BLOCKED" ? EXIT_BLOCKED : EXIT_UNKNOWN;
      return emit(result, exitCode);
    });
  }
  return emit({ status: "UNKNOWN", reason: `unknown verb: ${String(verb)}` }, EXIT_UNKNOWN);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { payload, exitCode } = await runCli(process.argv.slice(2), { currentSessionId: process.env.PI_SESSION_ID ?? null });
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  process.exitCode = exitCode;
}
