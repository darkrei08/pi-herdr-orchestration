import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

export const SNAPSHOT_SCHEMA = "pi-herdr-orchestration/skill-source-snapshot/v1";

export function optionValue(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? null : args[index + 1] ?? null;
}

export function writeAtomic(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, content, "utf8");
  renameSync(temporary, path);
}

export function printLine(value = "") {
  process.stdout.write(`${value}\n`);
}

function hash(text) {
  return createHash("sha256").update(text).digest("hex");
}

function parseDescription(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;
  const line = match[1].split(/\r?\n/).find((value) => value.startsWith("description:"));
  return line ? line.slice("description:".length).trim().replace(/^['"]|['"]$/g, "") : null;
}

function globRegex(pattern) {
  let result = "";
  for (let index = 0; index < pattern.length;) {
    if (pattern.startsWith("**/", index)) {
      result += "(?:.*/)?";
      index += 3;
    } else if (pattern.startsWith("**", index)) {
      result += ".*";
      index += 2;
    } else if (pattern[index] === "*") {
      result += "[^/]*";
      index += 1;
    } else {
      result += pattern[index].replace(/[.+?^${}()|[\]\\]/g, "\\$&");
      index += 1;
    }
  }
  return new RegExp(`^${result}$`);
}

function matchesPath(path, patterns) {
  return patterns.some((pattern) => globRegex(pattern.replace(/^\.\//, "")).test(path));
}

function listFiles(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const path = join(current, entry.name);
    if (entry.isDirectory()) return entry.name === ".git" ? [] : listFiles(root, path);
    return [path];
  });
}

function skillName(path) {
  return path.endsWith("/SKILL.md") ? basename(dirname(path)) : basename(path, extname(path));
}

function readEntries(root, source, base = root) {
  const patterns = Array.isArray(source.paths) ? source.paths : [];
  return listFiles(root)
    .map((file) => relative(base, file).split("\\").join("/"))
    .filter((path) => matchesPath(path, patterns))
    .sort()
    .map((path) => {
      const text = readFileSync(join(base, path), "utf8");
      return {
        name: skillName(path),
        kind: path === "SKILL.md" || path.endsWith("/SKILL.md") ? "skill" : "entry",
        path,
        sha256: hash(text),
        description: parseDescription(text),
        source: source.id,
      };
    });
}

function localPath(source) {
  if (source.url.startsWith("file://")) return fileURLToPath(source.url);
  return source.url;
}

function cloneGithub(source) {
  const directory = mkdtempSync(join(tmpdir(), "pi-herdr-source-"));
  const args = ["clone", "--depth", "1", "--single-branch"];
  if (source.ref) args.push("--branch", source.ref);
  args.push(source.url, directory);
  const result = spawnSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.status !== 0) {
    rmSync(directory, { recursive: true, force: true });
    throw new Error((result.stderr || result.stdout || "git clone failed").trim());
  }
  return directory;
}

export async function fetchSourceDefault(source) {
  if (source.kind === "local") {
    const path = localPath(source);
    if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error(`local source path does not exist: ${path}`);
    return readEntries(path, source);
  }
  if (source.kind === "github") {
    const directory = cloneGithub(source);
    try {
      return readEntries(directory, source);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
  throw new Error(`unsupported source kind: ${source.kind}`);
}

function normalizeEntries(source, value) {
  const entries = Array.isArray(value) ? value : value?.skills ?? value?.entries ?? [];
  return entries.map((entry) => ({
    name: entry.name,
    kind: entry.kind ?? "skill",
    path: entry.path,
    sha256: entry.sha256,
    description: entry.description ?? null,
    source: source.id,
  })).sort((a, b) => a.name.localeCompare(b.name) || a.path.localeCompare(b.path));
}

export async function syncSources({ pool, fetchSource = fetchSourceDefault, now = new Date() }) {
  const checkedAt = now.toISOString();
  const records = [];
  for (const source of pool.sources ?? []) {
    const base = {
      id: source.id,
      kind: source.kind,
      url: source.url,
      status: "ok",
      checked_at: checkedAt,
      skills: [],
    };
    if (!source.enabled) {
      records.push({ ...base, status: "disabled", reason: "source is disabled in the source pool" });
      continue;
    }
    if (source.kind === "registry") {
      records.push({ ...base, status: "skipped", reason: "access requires a token or OIDC; credentials are not used by this command" });
      continue;
    }
    if (source.kind === "site") {
      records.push({ ...base, status: "skipped", reason: "site sources do not expose an auditable SKILL.md index" });
      continue;
    }
    try {
      records.push({ ...base, skills: normalizeEntries(source, await fetchSource(source)) });
    } catch (error) {
      records.push({ ...base, status: "failed", reason: error.message });
    }
  }
  return {
    schema: SNAPSHOT_SCHEMA,
    generated_at: checkedAt,
    pool_schema: pool.schema ?? null,
    sources: records,
  };
}

export function parseSnapshot(input) {
  const snapshot = typeof input === "string" ? JSON.parse(input) : input;
  if (!snapshot || snapshot.schema !== SNAPSHOT_SCHEMA || !Array.isArray(snapshot.sources)) {
    throw new Error(`invalid source snapshot: expected ${SNAPSHOT_SCHEMA}`);
  }
  for (const source of snapshot.sources) {
    if (!source.id || !["ok", "skipped", "disabled", "failed"].includes(source.status) || !Array.isArray(source.skills)) {
      throw new Error(`invalid source snapshot record: ${source.id ?? "unknown"}`);
    }
    source.skills = source.skills.map((skill) => ({ ...skill, kind: skill.kind ?? "skill" }));
    for (const skill of source.skills) {
      if (!skill.name || !skill.path || !/^[a-f0-9]{64}$/.test(skill.sha256)) {
        throw new Error(`invalid source snapshot skill in ${source.id}`);
      }
    }
  }
  return snapshot;
}

export function compareSkills(input, { sourceId } = {}) {
  const snapshot = parseSnapshot(input);
  const localSources = snapshot.sources.filter((source) => source.kind === "local" && source.status === "ok");
  const upstreamSources = snapshot.sources.filter((source) => source.kind !== "local" && source.status === "ok" && (!sourceId || source.id === sourceId));
  const installed = new Map(localSources.flatMap((source) => source.skills.filter((skill) => skill.kind === "skill").map((skill) => [skill.name, skill])));
  const upstream = new Map();
  for (const source of upstreamSources) {
    for (const skill of source.skills.filter((entry) => entry.kind === "skill")) {
      if (!upstream.has(skill.name)) upstream.set(skill.name, []);
      upstream.get(skill.name).push({ ...skill, source: source.id });
    }
  }
  const newUpstream = [...upstream.keys()].filter((name) => !installed.has(name)).sort();
  const localOnly = [...installed.keys()].filter((name) => !upstream.has(name)).sort();
  const drifted = [];
  for (const [name, copies] of upstream) {
    const local = installed.get(name);
    if (local && copies.some((copy) => copy.sha256 !== local.sha256)) {
      for (const copy of copies.filter((entry) => entry.sha256 !== local.sha256)) {
        drifted.push({ name, source: copy.source, path: copy.path, installedSha256: local.sha256, upstreamSha256: copy.sha256 });
      }
    }
  }
  drifted.sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
  return {
    schema: "pi-herdr-orchestration/skill-comparison/v1",
    generated_at: snapshot.generated_at,
    newUpstream,
    localOnly,
    drifted,
    skippedSources: snapshot.sources.filter((source) => source.status === "skipped").map(({ id, kind, reason }) => ({ id, kind, reason })),
    failedSources: snapshot.sources.filter((source) => source.status === "failed").map(({ id, kind, reason }) => ({ id, kind, reason })),
  };
}

export function comparisonMarkdown(report) {
  const lines = [
    "# Flow skill comparison",
    "",
    `Generated from snapshot: ${report.generated_at}`,
    "",
    "## Summary",
    "",
    `- New upstream skills: ${report.newUpstream.length}`,
    `- Local-only skills: ${report.localOnly.length}`,
    `- Drifted installed skills: ${report.drifted.length}`,
    "",
    "## New upstream skills",
    "",
    ...(report.newUpstream.length ? report.newUpstream.map((name) => `- ${name}`) : ["- None"]),
    "",
    "## Local-only skills",
    "",
    ...(report.localOnly.length ? report.localOnly.map((name) => `- ${name}`) : ["- None"]),
    "",
    "## Drifted skills",
    "",
    ...(report.drifted.length ? report.drifted.map((entry) => `- ${entry.name} (${entry.source}, ${entry.path})`) : ["- None"]),
    "",
    "## Skipped sources",
    "",
    ...(report.skippedSources.length ? report.skippedSources.map((source) => `- ${source.id}: ${source.reason}`) : ["- None"]),
  ];
  return `${lines.join("\n")}\n`;
}
