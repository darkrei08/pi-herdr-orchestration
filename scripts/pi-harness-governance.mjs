#!/usr/bin/env node
// pi-harness-governance: thin read-only CLI (Pi Harness Governance / EAHG) over existing modules (release-classify,
// companion-controller, companion-snapshot computeFrontier). No new state.
// Exit codes: 0 state report ok, 1 doctor/verify failure, 2 usage,
// 3 unavailable/UNKNOWN. Errors are JSON on stderr; reports are JSON on stdout.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { classifyRelease, fingerprintFile } from "./release-classify.mjs";
import { runCli } from "../skills/pi-herdr-orchestrator/scripts/companion-controller.mjs";
import { computeFrontier } from "../skills/pi-herdr-orchestrator/scripts/companion-snapshot.mjs";
import { GOVERNANCE_EVENT_SCHEMA, listGovernanceEvents, validateGovernanceEvent } from "../skills/pi-herdr-orchestrator/scripts/governance-events.mjs";

const COMMANDS = ["status", "doctor", "reconcile", "frontier", "gates", "release", "companion", "events", "help"];
const VALUE_FLAGS = new Set(["--repo", "--tag", "--tickets", "--edges", "--snapshot", "--input", "--tarball", "--timeout-ms"]);
// Companion flags accepted by companion-controller runCli; anything else after `companion <verb>` is a usage error.
const COMPANION_FLAGS = new Set(["--model-json", "--prior-requests-json", "--existing-status", "--last-seen-at", "--identity-name", "--owned", "--repo-slug", "--remote", "--root", "--lead-pane", "--request-id", "--command-json"]);
const TAG_RE = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

class UsageError extends Error {}
class UnavailableError extends Error {}

function emit(payload, code) {
  process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  process.exitCode = code;
}

function emitError(payload, code) {
  process.stderr.write(`${JSON.stringify(payload)}\n`);
  process.exitCode = code;
}

function parseArgs(argv) {
  const opts = { repo: process.cwd(), registry: false, allowUnknown: false, repoExplicit: false };
  const rest = [];
  let companionMode = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    // After `companion <verb>`, only --repo is intercepted here; every other
    // (global) flag falls through to rest so validateCompanionArgs rejects it.
    const afterCompanionVerb = companionMode && rest.length >= 2;
    if (!afterCompanionVerb && arg === "--registry") {
      opts.registry = true;
      continue;
    }
    if (!afterCompanionVerb && arg === "--allow-unknown") {
      opts.allowUnknown = true;
      continue;
    }
    if (VALUE_FLAGS.has(arg) && (!afterCompanionVerb || arg === "--repo")) {
      const value = argv[i + 1];
      if (typeof value !== "string" || value.startsWith("--")) throw new UsageError(`${arg} requires a value`);
      const key = arg.slice(2).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      opts[key] = value;
      if (arg === "--repo") opts.repoExplicit = true;
      i += 1;
      continue;
    }
    if (arg.startsWith("-") && arg !== "-") {
      if (companionMode) {
        rest.push(arg);
        continue;
      }
      if ((arg === "--help" || arg === "-h") && rest.length === 0) {
        rest.push(arg);
        continue;
      }
      throw new UsageError(`unknown flag: ${arg}`);
    }
    rest.push(arg);
    if (rest.length === 1 && arg === "companion") companionMode = true;
  }
  opts.repo = resolve(opts.repo);
  return { opts, rest };
}

function validateCompanionArgs(args) {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith("--")) throw new UsageError(`unexpected companion argument: ${arg}`);
    if (!COMPANION_FLAGS.has(arg)) throw new UsageError(`unknown flag: ${arg}`);
    const next = args[i + 1];
    if (typeof next !== "string" || next.startsWith("--")) throw new UsageError(`${arg} requires a value`);
    i += 1;
  }
}

function git(repo, args) {
  const result = spawnSync("git", args, { cwd: repo, encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
  return { ok: result.status === 0, status: result.status ?? 1, stdout: (result.stdout ?? "").trim(), stderr: (result.stderr ?? "").trim() };
}

function readJson(path) {
  try {
    return { ok: true, value: JSON.parse(readFileSync(path, "utf8")) };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

function packageJson(repo) {
  const root = git(repo, ["rev-parse", "--show-toplevel"]);
  const dir = root.ok && root.stdout !== "" ? root.stdout : repo;
  const parsed = readJson(join(dir, "package.json"));
  return { dir, pkg: parsed.ok ? parsed.value : null, error: parsed.ok ? null : parsed.error };
}

function resolveRef(repo, ref) {
  const result = git(repo, ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`]);
  return result.ok && /^[0-9a-f]{40}$/i.test(result.stdout) ? result.stdout.toLowerCase() : null;
}

function headOf(repo) {
  return resolveRef(repo, "HEAD");
}

function statusPayload(repo) {
  const { pkg } = packageJson(repo);
  const branch = git(repo, ["branch", "--show-current"]);
  const statusRun = git(repo, ["status", "--porcelain", "--untracked-files=all"]);
  const refs = {};
  for (const ref of ["dev", "main", "origin/dev", "origin/main"]) {
    refs[ref] = resolveRef(repo, ref);
  }
  return {
    command: "status",
    repo: {
      path: repo,
      branch: branch.ok && branch.stdout !== "" ? branch.stdout : null,
      head: headOf(repo),
      dirty: statusRun.ok ? statusRun.stdout !== "" : null,
      name: typeof pkg?.name === "string" ? pkg.name : null,
      version: typeof pkg?.version === "string" ? pkg.version : null,
      refs,
    },
  };
}

function doctorPayload(repo) {
  const checks = [];
  const major = Number.parseInt(process.versions.node.split(".")[0], 10);
  checks.push({ check: "node-version", status: major >= 22 ? "pass" : "fail", detail: `node ${process.versions.node} (required >=22)` });
  const inside = git(repo, ["rev-parse", "--is-inside-work-tree"]);
  checks.push({ check: "git-repo", status: inside.ok && inside.stdout === "true" ? "pass" : "fail", detail: inside.ok ? inside.stdout : "not a git work tree" });
  const { dir, pkg, error } = packageJson(repo);
  checks.push({
    check: "package-json",
    status: pkg && typeof pkg.name === "string" && typeof pkg.version === "string" ? "pass" : "fail",
    detail: pkg ? `${pkg.name}@${pkg.version}` : `package.json unreadable: ${error}`,
  });
  const required = ["lint", "test", "review:gate"];
  const scripts = pkg?.scripts ?? {};
  const missing = required.filter((name) => typeof scripts[name] !== "string");
  checks.push({ check: "required-scripts", status: missing.length === 0 ? "pass" : "fail", detail: missing.length === 0 ? required.join(", ") : `missing: ${missing.join(", ")}` });
  const baseline = readJson(join(dir, "scripts", "test-count-baseline.json"));
  const baselineOk = baseline.ok && Number.isInteger(baseline.value?.tests) && baseline.value.tests > 0;
  checks.push({ check: "baseline-file", status: baselineOk ? "pass" : "fail", detail: baselineOk ? `tests=${baseline.value.tests}` : "scripts/test-count-baseline.json missing or invalid" });
  return { command: "doctor", repo, checks, ok: checks.every((c) => c.status === "pass") };
}

function reconcilePayload(repo) {
  const head = headOf(repo);
  const refs = {};
  for (const ref of ["origin/dev", "origin/main", "dev", "main"]) {
    const sha = resolveRef(repo, ref);
    let relation = null;
    if (head !== null && sha !== null) {
      const counts = git(repo, ["rev-list", "--left-right", "--count", `HEAD...${sha}`]);
      const parts = counts.ok ? counts.stdout.split(/\s+/).map((p) => Number.parseInt(p, 10)) : [];
      if (parts.length === 2 && parts.every((n) => Number.isInteger(n))) relation = { ahead: parts[0], behind: parts[1] };
    }
    refs[ref] = { sha, relation, status: sha === null ? "missing" : relation === null ? "unknown" : "ok" };
  }
  return {
    command: "reconcile",
    fetched: false,
    staleness: { fetched: false, warning: "local refs only; no fetch performed, refs may be stale" },
    head,
    refs,
  };
}

function localPath(repo, value) {
  return isAbsolute(value) ? value : join(repo, value);
}

function frontierPayload(repo, opts) {
  if (typeof opts.snapshot === "string") {
    const parsed = readJson(localPath(repo, opts.snapshot));
    if (!parsed.ok) return { payload: { command: "frontier", status: "UNKNOWN", error: "unavailable", reason: `snapshot unreadable: ${parsed.error}`, frontier: [] }, code: 3 };
    const detail = parsed.value?.frontier;
    if (!detail || typeof detail !== "object") return { payload: { command: "frontier", status: "UNKNOWN", error: "unavailable", reason: "snapshot file has no frontier object", frontier: [] }, code: 3 };
    return { payload: { command: "frontier", status: detail.status ?? "UNKNOWN", source: "snapshot", frontier: detail.frontier ?? [], detail }, code: detail.status === "OK" ? 0 : 3 };
  }
  const ticketsOpt = opts.tickets ?? opts.input;
  if (typeof ticketsOpt === "string") {
    const ticketsParsed = readJson(localPath(repo, ticketsOpt));
    if (!ticketsParsed.ok) return { payload: { command: "frontier", status: "UNKNOWN", error: "unavailable", reason: `tickets unreadable: ${ticketsParsed.error}`, frontier: [] }, code: 3 };
    let tickets = Array.isArray(ticketsParsed.value) ? ticketsParsed.value : ticketsParsed.value?.tickets;
    let edges = Array.isArray(ticketsParsed.value?.edges) ? ticketsParsed.value.edges : [];
    if (typeof opts.edges === "string") {
      const edgesParsed = readJson(localPath(repo, opts.edges));
      if (!edgesParsed.ok) return { payload: { command: "frontier", status: "UNKNOWN", error: "unavailable", reason: `edges unreadable: ${edgesParsed.error}`, frontier: [] }, code: 3 };
      edges = Array.isArray(edgesParsed.value) ? edgesParsed.value : edgesParsed.value?.edges ?? [];
    }
    if (!Array.isArray(tickets)) return { payload: { command: "frontier", status: "UNKNOWN", error: "unavailable", reason: "tickets input is not an array or {tickets}", frontier: [] }, code: 3 };
    const result = computeFrontier({ tickets, edges });
    return { payload: { command: "frontier", status: result.status, source: "injected", frontier: result.frontier, blocked: result.blocked, claimed: result.claimed, closed: result.closed, reason: result.reason }, code: result.status === "OK" ? 0 : 3 };
  }
  return { payload: { command: "frontier", status: "UNKNOWN", error: "unavailable", reason: "no offline frontier source supplied (--snapshot/--tickets/--input); refusing to fabricate", frontier: [] }, code: 3 };
}

function gatesPayload(repo) {
  const { dir, pkg } = packageJson(repo);
  const workflows = {};
  for (const name of ["validate", "publish", "reconcile"]) {
    workflows[name] = existsSync(join(dir, ".github", "workflows", `${name}.yml`));
  }
  const validateJobs = [];
  const validatePath = join(dir, ".github", "workflows", "validate.yml");
  if (existsSync(validatePath)) {
    let inJobs = false;
    for (const line of readFileSync(validatePath, "utf8").split(/\r?\n/)) {
      if (/^jobs:/.test(line)) inJobs = true;
      else if (inJobs && /^  [\w-]+:/.test(line)) validateJobs.push(line.trim().replace(/:$/, ""));
      else if (inJobs && /^\S/.test(line)) inJobs = false;
    }
  }
  const scripts = {};
  for (const name of ["lint", "test", "review:gate"]) {
    scripts[name] = typeof pkg?.scripts?.[name] === "string";
  }
  return { command: "gates", workflows, validateJobs, scripts };
}

async function registryView(repo, pkg, opts) {
  const rawTimeout = Number.parseInt(opts.timeoutMs ?? "15000", 10);
  const timeout = Number.isInteger(rawTimeout) ? Math.min(Math.max(rawTimeout, 1000), 60000) : 15000;
  const result = spawnSync("npm", ["view", `${pkg.name}@${pkg.version}`, "dist.shasum", "--json"], { cwd: repo, encoding: "utf8", timeout, maxBuffer: 1024 * 1024 });
  const stderr = result.stderr ?? "";
  let shasum = null;
  if (result.status === 0) {
    try {
      const parsed = JSON.parse(result.stdout);
      shasum = typeof parsed === "string" ? parsed.trim().toLowerCase() : null;
    } catch {
      shasum = null;
    }
  }
  const errorCode = /E404/.test(stderr) ? "E404" : /ECONN|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/.test(stderr) ? "NETWORK" : null;
  return { viewExit: result.status ?? 1, shasum, errorCode, timedOut: Boolean(result.error && result.error.code === "ETIMEDOUT") };
}

async function tarballSha1(repo, opts) {
  if (typeof opts.tarball !== "string") return null;
  const path = localPath(repo, opts.tarball);
  if (!existsSync(path)) throw new UnavailableError(`tarball not found: ${opts.tarball}`);
  try {
    return (await fingerprintFile(path)).sha1;
  } catch (error) {
    throw new UnavailableError(`tarball unreadable: ${error.message}`);
  }
}

async function releaseClassification(repo, pkg, opts) {
  const view = await registryView(repo, pkg, opts);
  const localSha1 = await tarballSha1(repo, opts);
  const classification = classifyRelease({ mode: "direct", viewExit: view.viewExit, viewShasum: view.shasum ?? undefined, viewErrorCode: view.errorCode ?? undefined, localSha1: localSha1 ?? undefined });
  return { view, localSha1, classification };
}

async function offlineClassification(repo, opts) {
  const localSha1 = await tarballSha1(repo, opts);
  return classifyRelease({ mode: "direct", viewExit: null, localSha1: localSha1 ?? undefined });
}

async function releasePayload(repo, opts, rest) {
  const sub = rest[1];
  if (typeof sub !== "string") throw new UsageError("release requires a subcommand: status | verify | pending");
  if (["status", "verify", "pending"].includes(sub) && typeof opts.tarball === "string" && !existsSync(localPath(repo, opts.tarball))) {
    throw new UnavailableError(`tarball not found: ${opts.tarball}`);
  }
  const { dir, pkg } = packageJson(repo);
  const version = typeof pkg?.version === "string" ? pkg.version : null;
  const tag = version !== null ? `v${version}` : null;
  const head = headOf(repo);
  if (sub === "status") {
    if (rest.length > 2) throw new UsageError("release status takes no positional arguments");
    let registry = { attempted: false, reason: "offline by default; pass --registry to query npm" };
    let classification = await offlineClassification(repo, opts);
    if (opts.registry && pkg) {
      const result = await releaseClassification(repo, pkg, opts);
      registry = { attempted: true, exists: result.view.viewExit === 0, viewExit: result.view.viewExit, shasum: result.view.shasum, errorCode: result.view.errorCode, timedOut: result.view.timedOut };
      classification = result.classification;
    }
    return { payload: { command: "release status", name: pkg?.name ?? null, version, local: { tag, tagExists: resolveRef(repo, `refs/tags/${tag}`) !== null, head }, registry, classification }, code: 0 };
  }
  if (sub === "verify") {
    if (rest.length > 3) throw new UsageError("release verify takes at most one tag argument");
    const wanted = rest[2] ?? opts.tag ?? tag;
    if (wanted !== null && !TAG_RE.test(wanted)) throw new UsageError(`invalid tag: ${wanted}; expected v-prefixed semver`);
    const checks = [];
    checks.push({
      check: "version-tag-match",
      status: wanted === null ? "unknown" : wanted === tag ? "pass" : "fail",
      detail: wanted === null ? "no tag supplied" : `tag ${wanted} vs version ${version}`,
    });
    if (wanted === null) {
      checks.push({ check: "tag-peeled-equals-head", status: "unknown", detail: "no tag supplied" });
    } else {
      const peeled = resolveRef(repo, `refs/tags/${wanted}`);
      checks.push({
        check: "tag-peeled-equals-head",
        status: peeled === null ? "fail" : peeled === head ? "pass" : "fail",
        detail: peeled === null ? `tag ${wanted} not resolvable locally` : `peeled ${peeled} vs HEAD ${head}`,
      });
    }
    const changelogPath = join(dir, "CHANGELOG.md");
    const changelog = existsSync(changelogPath) ? readFileSync(changelogPath, "utf8") : "";
    checks.push({
      check: "changelog-section",
      status: version === null ? "unknown" : changelog.includes(`## [${version}]`) ? "pass" : "fail",
      detail: version === null ? "no version in package.json" : `## [${version}] in CHANGELOG.md`,
    });
    const failed = checks.some((c) => c.status === "fail" || (c.status === "unknown" && !opts.allowUnknown));
    return { payload: { command: "release verify", version, tag: wanted, head, checks, ok: !failed }, code: failed ? 1 : 0 };
  }
  if (sub === "pending") {
    if (rest.length > 2) throw new UsageError("release pending takes no positional arguments");
    const pending = [];
    const tagExists = resolveRef(repo, `refs/tags/${tag}`) !== null;
    if (opts.registry && pkg) {
      const result = await releaseClassification(repo, pkg, opts);
      if (result.view.viewExit !== 0) pending.push({ tag, version, state: result.classification.state, reason: result.classification.reason });
    } else if (tagExists) {
      const classification = await offlineClassification(repo, opts);
      pending.push({ tag, version, state: classification.state, reason: classification.reason });
    }
    return { payload: { command: "release pending", version, offline: !opts.registry, pending }, code: 0 };
  }
  emitError({ error: "unavailable", command: `release ${sub}` }, 3);
  return null;
}

function eventsPayload(repo, rest) {
  if (rest.length === 1) {
    return { payload: { command: "events", schema: GOVERNANCE_EVENT_SCHEMA, events: listGovernanceEvents() }, code: 0 };
  }
  const sub = rest[1];
  if (sub !== "validate") throw new UsageError("events requires no arguments or the validate subcommand");
  if (rest.length !== 3) throw new UsageError("events validate requires exactly one file path");
  const parsed = readJson(localPath(repo, rest[2]));
  if (!parsed.ok) throw new UsageError(`events validate file unreadable or invalid JSON: ${parsed.error}`);
  const result = validateGovernanceEvent(parsed.value);
  return { payload: { command: "events validate", valid: result.valid, errors: result.errors }, code: result.valid ? 0 : 1 };
}

async function main(argv) {
  const { opts, rest } = parseArgs(argv);
  const [command] = rest;
  if (typeof command !== "string") throw new UsageError(`command required; expected one of: ${COMMANDS.join(", ")}`);
  if (command === "help" || command === "--help" || command === "-h") {
    if (rest.length > 1) throw new UsageError("help takes no positional arguments");
    emit({ command: "help", commands: COMMANDS }, 0);
    return;
  }
  if (["status", "doctor", "reconcile", "frontier", "gates"].includes(command) && rest.length > 1) {
    throw new UsageError(`${command} takes no positional arguments`);
  }
  if (command === "status") return emit(statusPayload(opts.repo), 0);
  if (command === "doctor") {
    const payload = doctorPayload(opts.repo);
    return emit(payload, payload.ok ? 0 : 1);
  }
  if (command === "reconcile") return emit(reconcilePayload(opts.repo), 0);
  if (command === "frontier") {
    const result = frontierPayload(opts.repo, opts);
    return emit(result.payload, result.code);
  }
  if (command === "gates") return emit(gatesPayload(opts.repo), 0);
  if (command === "release") {
    const result = await releasePayload(opts.repo, opts, rest);
    if (result !== null) emit(result.payload, result.code);
    return;
  }
  if (command === "events") {
    const result = eventsPayload(opts.repo, rest);
    return emit(result.payload, result.code);
  }
  if (command === "companion") {
    const verb = rest[1];
    if (typeof verb !== "string") {
      emitError({ error: "unavailable", command: "companion" }, 3);
      return;
    }
    if (verb.startsWith("-")) throw new UsageError(`unknown flag: ${verb}`);
    validateCompanionArgs(rest.slice(2));
    const companionArgs = rest.slice(1);
    if (opts.repoExplicit && !companionArgs.includes("--root")) companionArgs.push("--root", opts.repo);
    const { payload, exitCode } = runCli(companionArgs, { currentSessionId: process.env.PI_SESSION_ID ?? null });
    emit(payload, exitCode);
    return;
  }
  emitError({ error: "unavailable", command }, 3);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      emitError({ error: "usage", message: error.message, commands: COMMANDS }, 2);
    } else if (error instanceof UnavailableError) {
      emitError({ error: "unavailable", message: error.message }, 3);
    } else {
      emitError({ error: "internal", message: error.message }, 1);
    }
  }
}
