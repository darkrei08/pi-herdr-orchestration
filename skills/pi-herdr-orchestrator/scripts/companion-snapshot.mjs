import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, fstatSync, lstatSync, openSync, readSync, readlinkSync, realpathSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { validateCommand } from "./companion-controller.mjs";

export const SNAPSHOT_SCHEMA = "companion-snapshot/1";
export const DEFAULT_PR_LIMIT = 30;
export const DEFAULT_MAX_CHILDREN_PER_MAP = 50;
export const DEFAULT_MAX_OUTPUT_BYTES = 1024 * 1024;

const UNKNOWN = "UNKNOWN";
const OK = "OK";

export function field(status, value, reason = null) {
  return reason === null ? { status, value } : { status, value, reason };
}

export function unknownField(reason) {
  return field(UNKNOWN, null, reason);
}

const CREDENTIAL_PATTERNS = [
  /\bgithub_pat_[A-Za-z0-9_]+/g,
  /\bgh[pousr]_[A-Za-z0-9_]{10,}/g,
  /\bAKIA[A-Z0-9]{16}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}/g,
  /\bBasic\s+[A-Za-z0-9+/=_-]{1,}/gi,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{1,}/gi,
  /[A-Za-z0-9_-]*?(api[_-]?key|access[_-]?token|auth[_-]?token|password|passwd|secret|token|private[_-]?key)\s*[:=]\s*(?:"[^"]*"|'[^']*'|\S+)/gi,
  //NOTE: URL userinfo may be user:pass@ or a bare token@; both are credentials and neither reaches the snapshot.
  /\/\/[^/\s@]+@/g,
];

export function redactString(value) {
  if (typeof value !== "string") return value;
  let out = value;
  for (const pattern of CREDENTIAL_PATTERNS) {
    out = out.replace(pattern, (match) => {
      if (match.startsWith("//")) return "//[REDACTED]@";
      //NOTE: the earliest separator is the credential delimiter; a later '=' or ':' inside the secret must not shrink the redaction.
      const separators = [match.indexOf("="), match.indexOf(":")].filter((idx) => idx !== -1);
      const sep = separators.length > 0 ? Math.min(...separators) : -1;
      if (sep > 0 && /(api[_-]?key|access[_-]?token|auth[_-]?token|password|passwd|secret|token|private[_-]?key)\b/i.test(match.slice(0, sep + 1))) {
        return `${match.slice(0, sep + 1)}[REDACTED]`;
      }
      if (/^Bearer\b/i.test(match)) return "Bearer [REDACTED]";
      if (/^Basic\b/i.test(match)) return "Basic [REDACTED]";
      return "[REDACTED]";
    });
  }
  return out;
}

export function redact(value) {
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map((entry) => redact(entry));
  if (value !== null && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = redact(value[key]);
    return out;
  }
  return value;
}

export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const parts = Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${parts.join(",")}}`;
  }
  return JSON.stringify(value);
}

export function snapshotDigest(snapshot) {
  const copy = { ...snapshot };
  delete copy.digest;
  delete copy.generatedAt;
  return createHash("sha256").update(canonicalJson(redact(copy)), "utf8").digest("hex");
}

function defaultExec(file, args, { cwd, maxOutputBytes = DEFAULT_MAX_OUTPUT_BYTES } = {}) {
  //NOTE: GH_REPO and every GIT_* variable (GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE retargeting, GIT_CONFIG_COUNT/GIT_CONFIG_KEY_*/GIT_CONFIG_VALUE_* config override, GIT_TRACE* file-writing tracing) must never make the snapshot report another repository's state, spoof its remote, or write trace files during a read; strip them all from the child environment.
  const env = { ...process.env };
  delete env.GH_REPO;
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  const stdout = execFileSync(file, args, {
    cwd,
    encoding: "utf8",
    maxBuffer: maxOutputBytes,
    shell: false,
    env,
  });
  return { stdout, stderr: "", status: 0 };
}

function normalizeExecResult(result) {
  if (typeof result === "string") return { stdout: result, stderr: "", status: 0 };
  if (result !== null && typeof result === "object") {
    //NOTE: a result with status 0 but missing/non-string stdout is unproven evidence, never an empty success: `git status` would otherwise read as clean:true. Fail closed with a failure status unless stdout is a string.
    const stdout = typeof result.stdout === "string" ? result.stdout : null;
    const stderr = typeof result.stderr === "string" ? result.stderr : "";
    const status = Number.isInteger(result.status) ? result.status : 1;
    if (stdout === null) return { stdout: "", stderr: stderr || "exec result missing stdout", status: status === 0 ? 1 : status };
    return { stdout, stderr, status };
  }
  return { stdout: "", stderr: "exec returned no output", status: 1 };
}

const GIT_READ_ONLY_ARGS = ["-c", "core.optionalLocks=false", "-c", "core.fsmonitor=false"];

//NOTE: a repo-configured fsmonitor hook would execute during a snapshot read; disabling it (plus optional locks) keeps every git read side-effect free.

function run(exec, file, args, opts) {
  //NOTE: every snapshot git invocation is read-only, so it must never refresh/write the index lock.
  if (file === "git") args = [...GIT_READ_ONLY_ARGS, ...args];
  //NOTE: snapshot generation routes every fixed argv through the controller allowlist; a refusal fails closed as UNKNOWN.
  const check = validateCommand([file, ...args], { repoDir: opts?.cwd ?? null, maxOutputBytes: opts?.maxOutputBytes });
  if (!check.allowed) return { ok: false, reason: `snapshot command refused by allowlist: ${check.reason}` };
  try {
    const result = normalizeExecResult(exec(file, args, opts));
    if (result.status !== 0) {
      return { ok: false, reason: `${file} ${args.join(" ")} exited ${result.status}` };
    }
    const cap = Number.isInteger(opts?.maxOutputBytes) && opts.maxOutputBytes > 0 ? opts.maxOutputBytes : DEFAULT_MAX_OUTPUT_BYTES;
    if (Buffer.byteLength(result.stdout, "utf8") > cap) {
      return { ok: false, reason: `${file} ${args.join(" ")} output truncated: exceeds ${cap} byte cap` };
    }
    return { ok: true, stdout: result.stdout };
  } catch (error) {
    return { ok: false, reason: `${file} ${args.join(" ")} failed: ${error.message}` };
  }
}

export function repoSlugFromRemote(remote) {
  if (typeof remote !== "string" || remote.trim() === "") return null;
  const cleaned = remote.trim().replace(/\.git$/, "");
  const tail = cleaned.split(/[:/]/).filter((part) => part.length > 0);
  if (tail.length === 0) return null;
  return tail[tail.length - 1];
}

export function ownerRepoFromRemote(remote) {
  if (typeof remote !== "string" || remote.trim() === "") return null;
  const cleaned = remote.trim().replace(/\.git$/, "");
  const tail = cleaned.split(/[:/]/).filter((part) => part.length > 0);
  if (tail.length < 2) return null;
  return `${tail[tail.length - 2]}/${tail[tail.length - 1]}`;
}

export function extractDestinationGists(body) {
  if (typeof body !== "string") return [];
  const lines = body.split(/\r?\n/);
  const out = [];
  let inDestination = false;
  let destinationLevel = 0;
  for (const line of lines) {
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      if (/^destination\b/i.test(heading[2].trim())) {
        inDestination = true;
        destinationLevel = level;
        continue;
      }
      //NOTE: only a heading at or above the Destination level ends the section; deeper subsections (### Delivery under ## Destination) stay inside it.
      if (inDestination && level <= destinationLevel) inDestination = false;
      continue;
    }
    if (!inDestination) continue;
    const trimmed = line.trim();
    if (trimmed === "") continue;
    out.push(redactString(trimmed));
  }
  const gistRefs = [...body.matchAll(/https:\/\/gist\.github\.com\/[^\s)]+/g)].map((m) => m[0]);
  for (const ref of gistRefs) {
    if (!out.includes(ref)) out.push(redactString(ref));
  }
  return out;
}

const CHILD_SECTION = /child|frontier|sub-?issue|sub-?task|\btasks?\b|ticket/i;
const RESEARCH_SECTION = /research|evidence|links/i;
const EXTERNAL_SECTION = /external/i;
//NOTE: hard-dependency markers are the exact case-sensitive patterns `Depends on #N` / `Blocked by #N` (optional colon after the phrase, optional org/repo prefix) or the same phrase before a github.com /issues/N URL. Lowercase prose is never a marker.
const HARD_DEP_MARKER = /(Depends on|Blocked by)(?:\s|:)?\s*(?:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+))?#(\d+)\b/g;
const HARD_DEP_MARKER_URL = /(Depends on|Blocked by)(?:\s|:)?\s*https?:\/\/github\.com\/([^/\s)]+)\/([^/\s)]+)\/issues\/(\d+)\b/g;
const DECISION_CONTEXT = /\b(decision|adr|superseded)\b/i;
const MAP_CONTEXT = /\bmap\b/i;
const KIND_PRECEDENCE = { "hard-dependency": 6, unknown: 5, child: 4, "cross-map": 3, "decision-history": 2, "research-evidence": 2, advisory: 1, "external-repo": 4 };

function nativeNumberList(list) {
  //NOTE: native relationship/sub-issue payloads, when present, carry plain numbers or {number} objects; anything else is ignored (never guessed).
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const entry of list) {
    if (Number.isInteger(entry) && entry > 0) out.push(entry);
    else if (entry !== null && typeof entry === "object" && Number.isInteger(entry.number) && entry.number > 0) out.push(entry.number);
  }
  return out;
}

// Classifies every issue reference in a body. Pure and deterministic: references sorted by (number, repo), edges by (blocker, dependent).
// Kinds (a ref mentioned in several ways keeps the strongest: hard-dependency > unknown > child/external-repo > cross-map > decision-history/research-evidence > advisory):
// - child: only under an explicit child/frontier/sub-issue/tasks/ticket heading (deeper subsections inherit it), or nativeChildren payload data.
// - hard-dependency: only a HARD_DEP_MARKER line occurrence, or nativeBlockedBy payload data.
// - external-repo: org/repo#N or a github.com /issues/N URL naming a DIFFERENT repository than ownerRepo (any org/repo#N when ownerRepo is unknown); same-repo forms stay local. Exception: a hard-dependency marker overrides this, keeping kind hard-dependency with the foreign repo as target.
// - cross-map: bare #N whose number is in knownMapIds AND the same line contains the word "map".
// - decision-history: same-line decision/adr/superseded word only (never a heading alone).
// - research-evidence: under a research/evidence/links heading.
// - advisory: everything else local, reason "prose-mention" (or "self-reference" for selfNumber). Advisory is evidence, never a child or blocker.
// - unknown: bare #N under an external heading with no org (ambiguous same-number cross-repo), reason "ambiguous-external-ref".
export function classifyIssueRefs(body, { ownerRepo = null, knownMapIds = [], nativeChildren = [], nativeBlockedBy = [], selfNumber = null } = {}) {
  //NOTE: one entry per (repo, number): `kind` is the strongest classification, `also` keeps secondary child/hard-dependency memberships (a child can also be a blocker target without losing child membership, which cycles need).
  const referencesByKey = new Map();
  const mergeEntry = (entry) => {
    const key = `${entry.repo ?? ""}#${entry.number}`;
    const prior = referencesByKey.get(key);
    if (prior === undefined) {
      referencesByKey.set(key, { entry, kinds: new Set([entry.kind]) });
      return;
    }
    prior.kinds.add(entry.kind);
    if ((KIND_PRECEDENCE[entry.kind] ?? 0) > (KIND_PRECEDENCE[prior.entry.kind] ?? 0)) prior.entry = entry;
  };
  const edgesByKey = new Map();
  if (typeof body !== "string") return { references: [], edges: [] };
  const ownerLower = ownerRepo === null ? null : String(ownerRepo).toLowerCase();
  const knownMaps = new Set(nativeNumberList(knownMapIds));
  const nativeChildSet = new Set(nativeNumberList(nativeChildren));
  const nativeBlockedSet = new Set(nativeNumberList(nativeBlockedBy));
  const addEdge = (blocker, dependent, allowSelf = false) => {
    if (!Number.isInteger(blocker) || !Number.isInteger(dependent) || blocker <= 0 || dependent <= 0 || (!allowSelf && blocker === dependent)) return;
    edgesByKey.set(`${blocker}->${dependent}`, { blocker, dependent });
  };
  for (const n of nativeBlockedSet) if (selfNumber !== null) addEdge(n, selfNumber);
  const sectionStack = [];
  for (const line of body.split(/\r?\n/)) {
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      //NOTE: a deeper heading inherits its parent section flags ("## Child tickets" then "### Open" stays a child section); a heading at the same/shallower level replaces that branch. Heading lines are still scanned for refs below.
      while (sectionStack.length > 0 && sectionStack[sectionStack.length - 1].level >= level) sectionStack.pop();
      const parent = sectionStack[sectionStack.length - 1] ?? { child: false, research: false, external: false };
      sectionStack.push({
        level,
        child: parent.child || CHILD_SECTION.test(heading[2]),
        research: parent.research || RESEARCH_SECTION.test(heading[2]),
        external: parent.external || EXTERNAL_SECTION.test(heading[2]),
      });
    }
    const section = sectionStack[sectionStack.length - 1] ?? { child: false, research: false, external: false };
    //NOTE: occurrences are merged by start index so a marker target (#N after "Depends on"), an org/repo#N form and its bare-# substring never double-count.
    const byIndex = new Map();
    const addOccurrence = (index, number, repo, markerWord) => {
      const prior = byIndex.get(index);
      if (prior === undefined) byIndex.set(index, { index, number, repo, markerWord: markerWord ?? null });
      else if (markerWord !== undefined && prior.markerWord === null) { prior.markerWord = markerWord; prior.repo = repo; }
    };
    for (const m of line.matchAll(/https?:\/\/github\.com\/([^/\s)]+)\/([^/\s)]+)\/issues\/(\d+)\b/g)) {
      const repo = `${m[1]}/${m[2]}`;
      const foreign = ownerLower === null || repo.toLowerCase() !== ownerLower;
      addOccurrence(m.index, Number.parseInt(m[3], 10), foreign ? repo : null, undefined);
    }
    for (const m of line.matchAll(/(?<![\w/.-])([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)\b/g)) {
      const repo = `${m[1]}/${m[2]}`;
      const foreign = ownerLower === null || repo.toLowerCase() !== ownerLower;
      addOccurrence(m.index, Number.parseInt(m[3], 10), foreign ? repo : null, undefined);
    }
    for (const m of line.matchAll(/(?<![\w/.-])#(\d+)\b/g)) addOccurrence(m.index, Number.parseInt(m[1], 10), null, undefined);
    for (const m of line.matchAll(HARD_DEP_MARKER)) {
      const hashIndex = m.index + m[0].indexOf("#", m[1].length);
      const repo = m[2] !== undefined ? `${m[2]}/${m[3]}` : null;
      const foreign = repo !== null && (ownerLower === null || repo.toLowerCase() !== ownerLower);
      addOccurrence(hashIndex, Number.parseInt(m[4], 10), foreign ? repo : null, m[1]);
    }
    for (const m of line.matchAll(HARD_DEP_MARKER_URL)) {
      const urlIndex = m.index + m[0].indexOf("http");
      const repo = `${m[2]}/${m[3]}`;
      const foreign = ownerLower === null || repo.toLowerCase() !== ownerLower;
      addOccurrence(urlIndex, Number.parseInt(m[4], 10), foreign ? repo : null, m[1]);
    }
    const occurrences = [...byIndex.values()].sort((a, b) => a.index - b.index).filter((o) => Number.isInteger(o.number) && o.number > 0);
    //NOTE: a marker occurrence pointing at a foreign repo stays a hard-dependency with an external target (never a local edge); a local marker edges every same-line child ref except the blocker (else selfNumber, or a self-loop when the only same-line child is the blocker).
    const lineChildNumbers = occurrences.filter((o) => o.repo === null && o.markerWord === null && (section.child || nativeChildSet.has(o.number))).map((o) => o.number);
    for (const occ of occurrences) {
      let kind;
      let reason;
      let repo;
      if (occ.markerWord !== null) {
        kind = "hard-dependency";
        reason = occ.markerWord === "Depends on" ? "depends-on-marker" : "blocked-by-marker";
        if (occ.repo !== null) repo = occ.repo;
      }
      else if (occ.repo !== null) { kind = "external-repo"; reason = "external-repo-ref"; repo = occ.repo; }
      else if (nativeBlockedSet.has(occ.number)) { kind = "hard-dependency"; reason = "native-blocked-by"; }
      else if (selfNumber !== null && occ.number === selfNumber) { kind = "advisory"; reason = "self-reference"; }
      else if (nativeChildSet.has(occ.number)) { kind = "child"; reason = "native-sub-issue"; }
      else if (section.child) { kind = "child"; reason = "child-section"; }
      else if (section.external) { kind = "unknown"; reason = "ambiguous-external-ref"; }
      else if (knownMaps.has(occ.number) && MAP_CONTEXT.test(line)) { kind = "cross-map"; reason = "map-context"; }
      else if (DECISION_CONTEXT.test(line)) { kind = "decision-history"; reason = "decision-history-context"; }
      else if (section.research) { kind = "research-evidence"; reason = "research-section"; }
      else { kind = "advisory"; reason = "prose-mention"; }
      if (kind === "hard-dependency" && occ.repo === null) {
        const dependents = lineChildNumbers.filter((n) => n !== occ.number);
        if (dependents.length > 0) for (const dependent of dependents) addEdge(occ.number, dependent);
        else if (lineChildNumbers.includes(occ.number)) addEdge(occ.number, occ.number, true);
        else if (selfNumber !== null) addEdge(occ.number, selfNumber, occ.number === selfNumber);
      }
      mergeEntry(repo === undefined ? { number: occ.number, kind, reason } : { number: occ.number, kind, reason, repo });
    }
  }
  //NOTE: native sub-issues/blockers absent from the body are still typed references (native payload data when present).
  for (const n of nativeChildSet) mergeEntry({ number: n, kind: "child", reason: "native-sub-issue" });
  for (const n of nativeBlockedSet) mergeEntry({ number: n, kind: "hard-dependency", reason: "native-blocked-by" });
  const references = [...referencesByKey.values()].map(({ entry, kinds }) => {
    const also = [...kinds].filter((k) => k !== entry.kind && (k === "child" || k === "hard-dependency")).sort((a, b) => (KIND_PRECEDENCE[b] ?? 0) - (KIND_PRECEDENCE[a] ?? 0));
    return also.length > 0 ? { ...entry, also } : entry;
  }).sort((a, b) => a.number - b.number || ((a.repo ?? "") < (b.repo ?? "") ? -1 : (a.repo ?? "") > (b.repo ?? "") ? 1 : 0));
  const edges = [...edgesByKey.values()].sort((a, b) => a.blocker - b.blocker || a.dependent - b.dependent);
  return { references, edges };
}

export function extractIssueRefs(body, ownerRepo = null, opts = {}) {
  return classifyIssueRefs(body, { ...opts, ownerRepo }).references.filter((r) => r.repo === undefined && (r.kind === "child" || r.also?.includes("child"))).map((r) => r.number);
}

//NOTE: only ambiguous references (bare #N under an external heading) are unclassified now; prose refs are advisory and never fail a map closed.
export function extractUnclassifiedIssueRefs(body, ownerRepo = null) {
  return classifyIssueRefs(body, { ownerRepo }).references.filter((r) => r.kind === "unknown" && r.repo === undefined).map((r) => r.number);
}

function referenceSummary(references) {
  const summary = { child: 0, "hard-dependency": 0, advisory: 0, "external-repo": 0, "decision-history": 0, "research-evidence": 0, "cross-map": 0, unknown: 0 };
  for (const ref of references) summary[ref.kind] = (summary[ref.kind] ?? 0) + 1;
  return summary;
}

function normalizeEdges(edges) {
  const pairs = [];
  let malformed = !Array.isArray(edges);
  if (!Array.isArray(edges)) return { pairs, malformed };
  for (const edge of edges) {
    if (edge === null || typeof edge !== "object" || Array.isArray(edge)) {
      malformed = true;
      continue;
    }
    let recognized = false;
    if ("from" in edge || "to" in edge) {
      recognized = true;
      if (Number.isInteger(edge.from) && Number.isInteger(edge.to)) pairs.push({ blocker: edge.from, dependent: edge.to });
      else malformed = true;
    }
    if ("blockedBy" in edge || "ticket" in edge) {
      recognized = true;
      const dependent = Number.isInteger(edge.ticket) ? edge.ticket : Number.isInteger(edge.number) ? edge.number : null;
      if (dependent !== null && Array.isArray(edge.blockedBy) && edge.blockedBy.every((blocker) => Number.isInteger(blocker))) {
        for (const blocker of edge.blockedBy) pairs.push({ blocker, dependent });
      } else {
        malformed = true;
      }
    }
    if ("blocker" in edge || "dependent" in edge) {
      //NOTE: the {blocker, dependent} shape emitted by classifyIssueRefs marker edges is a first-class edge input.
      recognized = true;
      if (Number.isInteger(edge.blocker) && Number.isInteger(edge.dependent)) pairs.push({ blocker: edge.blocker, dependent: edge.dependent });
      else malformed = true;
    }
    if (!recognized) malformed = true;
  }
  //NOTE: duplicate edges (injected edges plus body markers/native data) collapse to one pair so blockedBy lists stay deterministic without repeats.
  const seen = new Set();
  const deduped = [];
  for (const pair of pairs) {
    const key = `${pair.blocker}->${pair.dependent}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(pair);
  }
  return { pairs: deduped, malformed };
}

function cycleMembersOf(pairs) {
  //NOTE: iterative DFS over blocker->dependent edges; a back edge to a node on the current stack marks the whole stack slice as cycle members. Self-loops count.
  const adjacency = new Map();
  const nodes = new Set();
  for (const { blocker, dependent } of pairs) {
    nodes.add(blocker);
    nodes.add(dependent);
    if (!adjacency.has(blocker)) adjacency.set(blocker, []);
    adjacency.get(blocker).push(dependent);
  }
  for (const list of adjacency.values()) list.sort((a, b) => a - b);
  const state = new Map();
  const members = new Set();
  for (const start of [...nodes].sort((a, b) => a - b)) {
    if (state.get(start) === 2) continue;
    const stack = [start];
    const frames = [{ node: start, next: 0 }];
    state.set(start, 1);
    while (frames.length > 0) {
      const frame = frames[frames.length - 1];
      const neighbours = adjacency.get(frame.node) ?? [];
      if (frame.next >= neighbours.length) {
        state.set(frame.node, 2);
        frames.pop();
        stack.pop();
        continue;
      }
      const neighbour = neighbours[frame.next];
      frame.next += 1;
      const neighbourState = state.get(neighbour) ?? 0;
      if (neighbourState === 1) {
        for (const member of stack.slice(stack.indexOf(neighbour))) members.add(member);
      } else if (neighbourState === 0) {
        state.set(neighbour, 1);
        stack.push(neighbour);
        frames.push({ node: neighbour, next: 0 });
      }
    }
  }
  return [...members].sort((a, b) => a - b);
}

function ticketNumber(ticket) {
  if (Number.isInteger(ticket.number)) return ticket.number;
  if (Number.isInteger(ticket.id)) return ticket.id;
  return null;
}

function ticketTitle(ticket) {
  if (typeof ticket.title === "string" && ticket.title !== "") return ticket.title;
  if (typeof ticket.name === "string" && ticket.name !== "") return ticket.name;
  return null;
}

const OPEN_TICKET_STATES = new Set(["OPEN", "OPENED", "CLAIMED", "IN PROGRESS", "ASSIGNED"]);
const CLOSED_TICKET_STATES = new Set(["CLOSED"]);

function ticketState(ticket) {
  if (ticket.state === undefined && ticket.status === undefined) return null;
  return String(ticket.state ?? ticket.status).toUpperCase();
}

function isOpenTicket(ticket) {
  const state = ticketState(ticket);
  return state !== null && OPEN_TICKET_STATES.has(state);
}

//NOTE: a missing or unrecognized state is neither proven open nor proven closed; it must fail closed.
function isUnrecognizedTicketState(ticket) {
  const state = ticketState(ticket);
  return state === null || (!OPEN_TICKET_STATES.has(state) && !CLOSED_TICKET_STATES.has(state));
}

function isClaimedTicket(ticket) {
  if (ticket.claimed === true) return true;
  if (Array.isArray(ticket.assignees) && ticket.assignees.length > 0) return true;
  if (typeof ticket.assignee === "string" && ticket.assignee !== "") return true;
  const state = String(ticket.state ?? ticket.status ?? "").toUpperCase();
  return state === "CLAIMED" || state === "IN PROGRESS" || state === "ASSIGNED";
}

//NOTE: unclaimed is proven only by explicit evidence: claimed===false, an empty assignees array, or an empty assignee string. No claim field at all means claim status is UNKNOWN and the ticket is never actionable. (Map children always carry assignees from gh --json; a missing field there already fails closed at lookup.)
function hasProvenUnclaimed(ticket) {
  if (ticket.claimed === false) return true;
  if (Array.isArray(ticket.assignees)) return true;
  if (typeof ticket.assignee === "string") return true;
  return false;
}

export function computeFrontier({ tickets = [], edges = [] } = {}) {
  const byNumber = new Map();
  const malformedReasons = [];
  const duplicateNumbers = new Set();
  if (!Array.isArray(tickets)) {
    malformedReasons.push("malformed ticket input: tickets is not an array");
  } else {
    for (let index = 0; index < tickets.length; index += 1) {
      const ticket = tickets[index];
      if (ticket === null || typeof ticket !== "object" || Array.isArray(ticket)) {
        malformedReasons.push(`malformed ticket at index ${index}: not an object`);
        continue;
      }
      const number = ticketNumber(ticket);
      if (number === null || number <= 0) {
        malformedReasons.push(`malformed ticket at index ${index}: missing/invalid number`);
        continue;
      }
      if ((ticket.state === null || ticket.state === undefined) && (ticket.status === null || ticket.status === undefined)) {
        malformedReasons.push(`malformed ticket #${number}: missing state`);
      }
      if (byNumber.has(number)) {
        duplicateNumbers.add(number);
        continue;
      }
      byNumber.set(number, ticket);
    }
  }
  for (const number of duplicateNumbers) malformedReasons.push(`duplicate ticket number #${number}`);
  const { pairs, malformed: malformedInjectedEdges } = normalizeEdges(edges);
  //NOTE: native blocked-by data on a ticket payload, when present, is a hard-dependency edge source on par with `edges`; a malformed native value fails closed like a malformed edge.
  let malformedNativeEdges = false;
  const nativePairs = [];
  for (const [number, ticket] of byNumber) {
    if (!("blockedBy" in ticket)) continue;
    if (Array.isArray(ticket.blockedBy) && ticket.blockedBy.every((b) => Number.isInteger(b) && b > 0)) {
      for (const blocker of ticket.blockedBy) nativePairs.push({ blocker, dependent: number });
    } else malformedNativeEdges = true;
  }
  const pairKeys = new Set(pairs.map((p) => `${p.blocker}->${p.dependent}`));
  const allPairs = [...pairs, ...nativePairs.filter((p) => !pairKeys.has(`${p.blocker}->${p.dependent}`))];
  const hasMalformedEdge = malformedInjectedEdges || malformedNativeEdges;
  const cycleMembers = cycleMembersOf(allPairs);
  const blockersByDependent = new Map();
  for (const { blocker, dependent } of allPairs) {
    if (!blockersByDependent.has(dependent)) blockersByDependent.set(dependent, []);
    blockersByDependent.get(dependent).push(blocker);
  }
  const frontier = [];
  const blocked = [];
  const claimed = [];
  const closed = [];
  let hasUnknownState = false;
  let hasUnknownClaim = false;
  const numbers = [...byNumber.keys()].sort((a, b) => a - b);
  for (const number of numbers) {
    const ticket = byNumber.get(number);
    const title = ticketTitle(ticket);
    const entry = { number, title };
    if (isUnrecognizedTicketState(ticket)) hasUnknownState = true;
    if (!isUnrecognizedTicketState(ticket) && isOpenTicket(ticket) && !isClaimedTicket(ticket) && !hasProvenUnclaimed(ticket)) hasUnknownClaim = true;
    if (!isUnrecognizedTicketState(ticket) && !isOpenTicket(ticket)) {
      closed.push(entry);
      continue;
    }
    const blockers = (blockersByDependent.get(number) ?? []).slice().sort((a, b) => a - b);
    const openBlockers = blockers.filter((blocker) => {
      const blockerTicket = byNumber.get(blocker);
      if (blockerTicket === undefined) return true;
      return isOpenTicket(blockerTicket) || isUnrecognizedTicketState(blockerTicket);
    });
    if (isClaimedTicket(ticket)) {
      claimed.push(openBlockers.length > 0 ? { ...entry, blockedBy: openBlockers } : entry);
      continue;
    }
    if (openBlockers.length > 0) {
      blocked.push({ ...entry, blockedBy: openBlockers });
      continue;
    }
    if (isUnrecognizedTicketState(ticket)) {
      blocked.push({ ...entry, blockedBy: openBlockers });
      continue;
    }
    if (!hasProvenUnclaimed(ticket)) {
      blocked.push({ ...entry, blockedBy: openBlockers });
      continue;
    }
    frontier.push(entry);
  }
  const hasUnknownEdge = allPairs.some(({ blocker, dependent }) => !byNumber.has(blocker) || !byNumber.has(dependent));
  const unknownReasons = [...malformedReasons];
  if (cycleMembers.length > 0) unknownReasons.push(`dependency cycle detected among tickets: ${cycleMembers.map((n) => `#${n}`).join(", ")}`);
  if (hasUnknownEdge) unknownReasons.push("edge references a ticket absent from the supplied ticket set");
  if (hasUnknownState) unknownReasons.push("ticket carries an unrecognized state; treated as neither open nor closed and never actionable");
  if (hasUnknownClaim) unknownReasons.push("ticket carries no claim evidence (claimed/assignee/assignees absent); treated as unknown claim status and never actionable");
  if (hasMalformedEdge) unknownReasons.push("a dependency edge is malformed and was discarded; frontier completeness is not proven");
  //NOTE: malformed/duplicate tickets, a malformed edge, or an edge to an absent ticket empty the actionable frontier; well-formed tickets stay listed in blocked/claimed/closed for inspectability. An UNKNOWN frontier must never present actionable tickets.
  const actionableFrontier = malformedReasons.length > 0 || hasMalformedEdge || hasUnknownEdge || hasUnknownState || hasUnknownClaim || cycleMembers.length > 0 ? [] : frontier;
  return {
    status: unknownReasons.length > 0 ? UNKNOWN : OK,
    reason: unknownReasons.length > 0 ? unknownReasons.join("; ") : null,
    unverified: malformedReasons.length > 0 || hasMalformedEdge || hasUnknownEdge || hasUnknownState || hasUnknownClaim || cycleMembers.length > 0,
    frontier: actionableFrontier,
    blocked,
    claimed,
    closed,
  };
}

function parseCountPair(text) {
  const parts = text.trim().split(/\s+/);
  if (parts.length !== 2 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const [ahead, behind] = parts.map((p) => Number.parseInt(p, 10));
  if (!Number.isInteger(ahead) || !Number.isInteger(behind) || ahead < 0 || behind < 0) return null;
  return { ahead, behind };
}

export function createSnapshot({
  repoDir,
  exec = defaultExec,
  env = process.env,
  now = new Date(),
  mapIssues = [],
  edges = [],
  tickets = null,
  prLimit = DEFAULT_PR_LIMIT,
  maxChildrenPerMap = DEFAULT_MAX_CHILDREN_PER_MAP,
} = {}) {
  //NOTE: repoDir scopes every read to the explicit Lead repository. Without it, git/gh would run in the process cwd and snapshot an unintended repo, so it is required (TypeError, never a guessed workspace).
  if (typeof repoDir !== "string" || repoDir === "") throw new TypeError("createSnapshot requires a non-empty repoDir string");
  //NOTE: an invalid cap (Infinity, negative, non-integer) falls back to the default, and any valid cap is clamped to the default maximum so one map can never trigger unbounded child lookups.
  const childCap = Number.isInteger(maxChildrenPerMap) && maxChildrenPerMap > 0 ? Math.min(maxChildrenPerMap, DEFAULT_MAX_CHILDREN_PER_MAP) : DEFAULT_MAX_CHILDREN_PER_MAP;
  const prCap = Number.isInteger(prLimit) && prLimit > 0 ? prLimit : DEFAULT_PR_LIMIT;
  const opts = { cwd: repoDir, maxOutputBytes: DEFAULT_MAX_OUTPUT_BYTES };
  const generatedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString();

  const rootRun = run(exec, "git", ["rev-parse", "--show-toplevel"], opts);
  //NOTE: an empty stdout with exit 0 is missing evidence, not an OK fact: root/remote empty after trim fail closed UNKNOWN.
  const root = rootRun.ok && rootRun.stdout.trim() !== "" ? field(OK, redactString(rootRun.stdout.trim())) : unknownField(rootRun.ok ? "git rev-parse --show-toplevel returned empty output" : rootRun.reason);

  const remoteRun = run(exec, "git", ["remote", "get-url", "origin"], opts);
  const remote = remoteRun.ok && remoteRun.stdout.trim() !== "" ? field(OK, redactString(remoteRun.stdout.trim())) : unknownField(remoteRun.ok ? "git remote get-url origin returned empty output" : remoteRun.reason);
  const slug = remote.status === OK ? repoSlugFromRemote(remote.value) : null;
  const ownerRepo = remote.status === OK ? ownerRepoFromRemote(remote.value) : null;
  const repoSlug = slug === null ? unknownField("cannot derive repo slug without a remote") : field(OK, slug);

  const headRun = run(exec, "git", ["rev-parse", "HEAD"], opts);
  const headShaText = headRun.ok ? headRun.stdout.trim() : "";
  const head = /^[0-9a-f]{40}$/i.test(headShaText)
    ? field(OK, headShaText.toLowerCase())
    : unknownField(headRun.ok ? "HEAD is not a full 40-hex SHA" : headRun.reason);

  const branchRun = run(exec, "git", ["branch", "--show-current"], opts);
  const branchText = branchRun.ok ? branchRun.stdout.trim() : "";
  const branch = branchRun.ok && branchText !== ""
    ? field(OK, branchText)
    : unknownField(branchRun.ok ? "detached HEAD: no current branch" : branchRun.reason);

  //NOTE: --untracked-files=all lists untracked files individually; the default collapses an untracked directory to one entry whose size does not change when a file is added inside it.
  //NOTE: untracked fingerprint is path + bounded content hash: at most DEFAULT_MAX_OUTPUT_BYTES per file are read (cap+1 probe), never an unbounded read; over cap or read/stat failure fails closed below.
  const statusRun = run(exec, "git", ["status", "--porcelain", "--untracked-files=all"], opts);
  let dirty = unknownField("git status unavailable");
  //NOTE: the fingerprint must change when dirty CONTENT changes, not only when the entry count does.
  let dirtyFingerprint = UNKNOWN;
  if (statusRun.ok) {
    const lines = statusRun.stdout.split(/\r?\n/).filter((line) => line.length > 0);
    const tracked = [];
    const untracked = [];
    const deleted = new Set();
    //NOTE: porcelain quotes paths with special chars (C-style) and writes renames as "old -> new"; decode both so the bounded read hits the real file instead of failing UNKNOWN. The fingerprint must track the new path content.
    //NOTE: porcelain C-quoting: \303\251-style octal is raw UTF-8 bytes; decode escapes to bytes then UTF-8, so non-ASCII names resolve to real files. Renames split on " -> " BEFORE unquoting either side, since a quoted side may itself contain " -> ".
    const unquote = (p) => {
      const raw = p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1) : p;
      if (!raw.includes("\\")) return raw;
      const bytes = [];
      for (let i = 0; i < raw.length; i += 1) {
        if (raw[i] !== "\\") { bytes.push(...Buffer.from(raw[i], "utf8")); continue; }
        const c = raw[i + 1];
        if (c === undefined) { bytes.push(92); break; }
        if (/[0-7]{3}/.test(raw.slice(i + 1, i + 4))) { bytes.push(Number.parseInt(raw.slice(i + 1, i + 4), 8)); i += 3; continue; }
        const simple = { n: 10, t: 9, r: 13, "\\": 92, '"': 34, a: 7, b: 8, f: 12, v: 11 };
        bytes.push(simple[c] ?? c.charCodeAt(0));
        i += 1;
      }
      return Buffer.from(bytes).toString("utf8");
    };
    const splitRename = (raw) => {
      if (!raw.startsWith('"')) {
        const parts = raw.split(" -> ");
        return parts.length === 2 ? unquote(parts[1].trim()) : unquote(raw);
      }
      //NOTE: the closing quote is the first UNESCAPED one; an old filename containing \" must not terminate the quoted side early.
      let closing = -1;
      for (let i = 1; i < raw.length; i += 1) { if (raw[i] === "\\") { i += 1; continue; } if (raw[i] === '"') { closing = i; break; } }
      if (closing === -1) return unquote(raw);
      const rest = raw.slice(closing + 1).trim();
      if (!rest.startsWith("->")) return unquote(raw);
      return unquote(rest.slice(2).trim());
    };
    for (const line of [...lines].sort()) {
      const xy = line.slice(0, 2);
      let path = line.slice(3);
      if (xy.includes("R") || xy.includes("C")) path = splitRename(path.trim());
      else path = unquote(path);
      if (xy === "??") untracked.push(path);
      else {
        tracked.push(path);
        if (xy.includes("D")) deleted.add(path);
      }
    }
    //NOTE: git diff HEAD does not encode content inside a dirty submodule, so a tracked submodule path (a directory carrying its own .git) fails closed below instead of hashing a marker that two different contents share.
    const submodulePath = tracked.find((path) => existsSync(join(resolve(repoDir, path), ".git"))) ?? null;
    let diffMarker = null;
    let diffFailedReason = null;
    const trackedHashes = new Map();
    if (tracked.length > 0) {
      const diffRun = run(exec, "git", ["diff", "--no-ext-diff", "--no-textconv", "HEAD"], opts);
      if (diffRun.ok) diffMarker = createHash("sha256").update(diffRun.stdout, "utf8").digest("hex");
      else diffFailedReason = diffRun.reason;
      //NOTE: git diff says only "Binary files differ" for binary content, so the fingerprint also hashes real tracked file bytes (bounded read); any read failure/overflow fails closed below.
      for (const path of tracked) {
        //NOTE: a deleted tracked file has no worktree bytes, but its STAGED content still varies independently; fingerprint DELETED plus every index blob so restaging a deleted path also invalidates the fingerprint.
        if (deleted.has(path)) {
          //NOTE: :(literal) makes the path a literal filename: without it, glob characters ([ ]) in a tracked name match nothing and exit 0, silently unfingerprinting staged content.
          const idxRun = run(exec, "git", ["ls-files", "-s", "--", `:(literal)${path}`], opts);
          if (!idxRun.ok) { if (diffFailedReason === null) diffFailedReason = `ls-files failed for deleted path ${path}: ${idxRun.reason}`; }
          const blobs = idxRun.ok ? idxRun.stdout.split(/\r?\n/).filter((l) => l.trim() !== "").map((l) => l.trim().split(/\s+/)[1] ?? "?").join(",") : "?";
          trackedHashes.set(path, `${createHash("sha256").update("DELETED", "utf8").digest("hex")}\0${blobs}`);
          continue;
        }
        try {
          const realRepo = realpathSync(resolve(repoDir));
          const realPath = realpathSync(resolve(repoDir, path));
          if (realPath !== realRepo && !realPath.startsWith(`${realRepo}${sep}`)) throw new Error("escapes repoDir");
          const fd = openSync(realPath, "r");
          try {
            const stat = fstatSync(fd);
            if (!stat.isFile() || stat.size > DEFAULT_MAX_OUTPUT_BYTES) throw new Error("over cap or not a file");
            const buf = Buffer.alloc(DEFAULT_MAX_OUTPUT_BYTES + 1);
            let total = 0;
            for (;;) {
              const n = readSync(fd, buf, total, buf.length - total, null);
              if (n === 0) break;
              total += n;
              if (total > DEFAULT_MAX_OUTPUT_BYTES) break;
            }
            if (total > DEFAULT_MAX_OUTPUT_BYTES) throw new Error("over cap");
            trackedHashes.set(path, createHash("sha256").update(buf.subarray(0, total)).digest("hex"));
          } finally { try { closeSync(fd); } catch { /*NOTE: close failure does not change the fail-closed verdict. */ } }
          //NOTE: staged content lives in the index, not the working tree: every `git ls-files -s` blob id (all conflict stages, sorted as git emits them) joins the fingerprint so restaging different bytes (same worktree) still invalidates it. A failed ls-files makes staged content unproven: fail closed below, never a NOINDEX marker under OK.
          const idxRun = run(exec, "git", ["ls-files", "-s", "--", `:(literal)${path}`], opts);
          if (!idxRun.ok) throw new Error(`ls-files failed: ${idxRun.reason}`);
          const blobs = idxRun.stdout.split(/\r?\n/).filter((l) => l.trim() !== "").map((l) => l.trim().split(/\s+/)[1] ?? "?").join(",");
          trackedHashes.set(path, `${trackedHashes.get(path) ?? UNKNOWN}\0${blobs}`);
        } catch { if (diffFailedReason === null) diffFailedReason = `tracked bounded read failed: ${path}`; }
      }
    }
    if (submodulePath !== null) {
      dirty = unknownField(`tracked submodule dirty content not proven: ${submodulePath}`);
    } else if (diffFailedReason !== null) {
      //NOTE: over the output cap (or any diff failure) dirty content is unproven: fail closed as UNKNOWN instead of hashing a marker and still reporting OK.
      dirty = unknownField(`git diff HEAD unavailable; dirty content not proven: ${diffFailedReason}`);
    } else {
      const material = [];
      for (const path of tracked) material.push(`T\0${path}\0${trackedHashes.get(path) ?? UNKNOWN}`);
      if (diffMarker !== null) material.push(`D\0${diffMarker}`);
      let untrackedReadFailed = null;
      for (const path of untracked) {
        let contentHash = UNKNOWN;
        let fd = null;
        try {
          //NOTE: containment is proven on the realpath before opening, so an untracked symlink (or symlinked parent) escaping repoDir is refused, never followed outside.
          const realRepo = realpathSync(resolve(repoDir));
          const realPath = realpathSync(resolve(repoDir, path));
          if (realPath !== realRepo && !realPath.startsWith(`${realRepo}${sep}`)) throw new Error("escapes repoDir");
          //NOTE: an untracked symlink fingerprints by its target path, not target bytes: retargeting link a->b with equal-content targets must change the fingerprint.
          if (lstatSync(resolve(repoDir, path)).isSymbolicLink()) {
            contentHash = createHash("sha256").update(`LINK\0${readlinkSync(resolve(repoDir, path))}`, "utf8").digest("hex");
          } else {
          fd = openSync(realPath, "r");
          const stat = fstatSync(fd);
          if (!stat.isFile() || stat.size > DEFAULT_MAX_OUTPUT_BYTES) throw new Error("over cap or not a file");
          const buf = Buffer.alloc(DEFAULT_MAX_OUTPUT_BYTES + 1);
          let total = 0;
          for (;;) {
            const n = readSync(fd, buf, total, buf.length - total, null);
            if (n === 0) break;
            total += n;
            if (total > DEFAULT_MAX_OUTPUT_BYTES) break;
          }
          if (total > DEFAULT_MAX_OUTPUT_BYTES) throw new Error("over cap");
          contentHash = createHash("sha256").update(buf.subarray(0, total)).digest("hex");
          }
        } catch {
          //NOTE: quoted/unusual paths, missing/unreadable entries, and files over the per-file cap fail here; dirty content is unproven, so fail closed below.
          if (untrackedReadFailed === null) untrackedReadFailed = path;
        } finally {
          if (fd !== null) { try { closeSync(fd); } catch { /*NOTE: close failure does not change the fail-closed verdict already recorded. */ } }
        }
        material.push(`U\0${path}\0${contentHash}`);
      }
      if (untrackedReadFailed !== null) {
        dirty = unknownField(`untracked entry bounded read failed; dirty content not proven: ${untrackedReadFailed}`);
        dirtyFingerprint = UNKNOWN;
      } else {
        dirtyFingerprint = createHash("sha256").update(material.join("\n"), "utf8").digest("hex");
        dirty = field(OK, { clean: lines.length === 0, entries: lines.length, dirtyFingerprint });
      }
    }
  } else {
    dirty = unknownField(statusRun.reason);
  }

  const upstreamRun = run(exec, "git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], opts);
  let unpublished = unknownField("no upstream available");
  if (upstreamRun.ok) {
    const countRun = run(exec, "git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], opts);
    const counts = countRun.ok ? parseCountPair(countRun.stdout) : null;
    if (counts === null) {
      unpublished = unknownField(countRun.ok ? "unparseable ahead/behind counts" : countRun.reason);
    } else {
      unpublished = field(OK, { upstream: redactString(upstreamRun.stdout.trim()), ...counts });
    }
  } else {
    unpublished = unknownField(`no upstream: ${upstreamRun.reason}`);
  }

  const paneValue = typeof env.HERDR_PANE_ID === "string" && env.HERDR_PANE_ID !== "" ? env.HERDR_PANE_ID : null;
  const sessionValue = [env.PI_SESSION_ID, env.HERDR_SESSION_ID].find((v) => typeof v === "string" && v !== "") ?? null;
  const lead = {
    paneId: paneValue === null ? unknownField("HERDR_PANE_ID not present in env") : field(OK, paneValue),
    sessionId: sessionValue === null ? unknownField("no agent session env present") : field(OK, sessionValue),
  };

  let openPrs = unknownField("gh pr list unavailable");
  const prRun = run(exec, "gh", ["pr", "list", "--state", "open", "--limit", String(prCap), "--json", "number,title,headRefName,isDraft,state"], opts);
  if (prRun.ok) {
    try {
      const parsed = JSON.parse(prRun.stdout);
      if (!Array.isArray(parsed)) throw new Error("gh pr list did not return an array");
      //NOTE: a PR entry missing number/title (or with a non-integer number) is unverified evidence; the whole openPrs field fails closed instead of presenting it as OK.
      if (parsed.some((pr) => !Number.isInteger(pr.number) || typeof pr.title !== "string" || pr.title === "" || typeof pr.state !== "string" || pr.state.toUpperCase() !== "OPEN")) throw new Error("gh pr list entry missing integer number, non-empty title, or OPEN state");
      const value = parsed.map((pr) => ({
        number: pr.number ?? null,
        title: redactString(String(pr.title ?? "")),
        headRefName: pr.headRefName ?? null,
        isDraft: pr.isDraft ?? null,
        state: pr.state ?? null,
      }));
      const truncated = value.length >= prCap;
      openPrs = field(OK, { prs: value, limit: prCap, truncated });
      if (truncated) openPrs.reason = "result count reached --limit; completeness is not proven";
    } catch (error) {
      openPrs = unknownField(`gh pr list output unparseable: ${error.message}`);
    }
  } else {
    openPrs = unknownField(prRun.reason);
  }

  const maps = [];
  const markerEdges = [];
  const extraFrontierTickets = [];
  for (const mapNumber of mapIssues) {
    //NOTE: only positive integer issue numbers may address gh; a URL/string entry would let facts from another repository sit beside this repo's identity.
    if (!Number.isInteger(mapNumber) || mapNumber <= 0) {
      maps.push({ number: mapNumber ?? null, status: UNKNOWN, reason: "map issue entry is not a positive integer issue number", title: null, destinationGists: [], children: [] });
      continue;
    }
    const mapRun = run(exec, "gh", ["issue", "view", String(mapNumber), "--json", "number,title,body,state"], opts);
    if (!mapRun.ok) {
      maps.push({ number: mapNumber, status: UNKNOWN, reason: mapRun.reason, title: null, destinationGists: [], children: [] });
      continue;
    }
    let parsed = null;
    try {
      parsed = JSON.parse(mapRun.stdout);
    } catch {
      parsed = null;
    }
    if (parsed === null || typeof parsed !== "object") {
      maps.push({ number: mapNumber, status: UNKNOWN, reason: "gh issue view output unparseable", title: null, destinationGists: [], children: [] });
      continue;
    }
    //NOTE: the map response must be the issue actually requested; a mismatched number is unverified evidence, symmetric with child lookups.
    if (parsed.number !== mapNumber) {
      maps.push({ number: mapNumber, status: UNKNOWN, reason: "map issue response number does not match requested issue", title: null, destinationGists: [], children: [] });
      continue;
    }
    if (typeof parsed.body !== "string") {
      maps.push({ number: mapNumber, status: UNKNOWN, reason: "gh issue view output lacks a string body; child evidence is not proven", title: null, destinationGists: [], children: [] });
      continue;
    }
    //NOTE: a map without a non-empty title or a recognized string state carries unproven facts; it fails closed UNKNOWN instead of OK with empty/null fields or a malformed state presented as verified.
    if (typeof parsed.title !== "string" || parsed.title === "" || typeof parsed.state !== "string" || (!OPEN_TICKET_STATES.has(parsed.state.toUpperCase()) && !CLOSED_TICKET_STATES.has(parsed.state.toUpperCase()))) {
      maps.push({ number: mapNumber, status: UNKNOWN, reason: "map issue response lacks a non-empty title or a recognized state; map facts not proven", title: null, destinationGists: [], children: [] });
      continue;
    }
    //NOTE: typed classification of the map body (snapshot-side only; the body is never rewritten). Native sub-issue/blocked-by arrays are read only when present in the gh payload. The map's own number is dropped from references/summary, as before.
    const classified = classifyIssueRefs(parsed.body ?? "", {
      ownerRepo,
      knownMapIds: mapIssues.filter((n) => Number.isInteger(n) && n > 0),
      selfNumber: mapNumber,
      nativeChildren: [...nativeNumberList(parsed.subIssues), ...nativeNumberList(parsed.children)],
      nativeBlockedBy: nativeNumberList(parsed.blockedBy),
    });
    const references = classified.references.filter((r) => r.repo !== undefined || r.number !== mapNumber);
    const childNumbers = references.filter((r) => r.kind === "child" || r.also?.includes("child")).map((r) => r.number);
    const refs = childNumbers.slice(0, childCap);
    //NOTE: only edges whose dependent is a resolved child enter the frontier; a standalone marker blocks the map itself, so its blocker is resolved as evidence but creates no frontier edge.
    for (const edge of classified.edges) if (childNumbers.includes(edge.dependent)) markerEdges.push(edge);
    const children = [];
    const allChildren = [];
    for (const ref of refs) {
      const childRun = run(exec, "gh", ["issue", "view", String(ref), "--json", "number,title,state,assignees"], opts);
      if (!childRun.ok) {
        children.push({ number: ref, title: null, state: null, status: UNKNOWN, reason: childRun.reason });
        continue;
      }
      try {
        const child = JSON.parse(childRun.stdout);
        //NOTE: the response must be the issue actually requested; a mismatched number is unverified evidence and fails closed as this child UNKNOWN.
        if (child.number !== ref) {
          children.push({ number: ref, title: null, state: null, status: UNKNOWN, reason: "child issue response number does not match requested reference" });
          continue;
        }
        const childState = child.state ?? null;
        if (typeof childState !== "string") {
          children.push({ number: child.number ?? ref, title: null, state: null, status: UNKNOWN, reason: "child issue response lacks state" });
          continue;
        }
        //NOTE: a state outside the recognized open/closed sets (e.g. MERGED on a PR-shaped child) is unproven evidence: the child fails closed UNKNOWN so the map and frontier go UNKNOWN instead of leaving sibling children actionable.
        if (!OPEN_TICKET_STATES.has(childState.toUpperCase()) && !CLOSED_TICKET_STATES.has(childState.toUpperCase())) {
          children.push({ number: child.number ?? ref, title: null, state: childState, status: UNKNOWN, reason: `child issue response carries unrecognized state: ${childState}` });
          continue;
        }
        //NOTE: a child without a non-empty title has unproven identity evidence; it fails closed UNKNOWN instead of an empty title on an OK map.
        if (typeof child.title !== "string" || child.title === "") {
          children.push({ number: ref, title: null, state: childState, status: UNKNOWN, reason: "child issue response lacks a non-empty title" });
          continue;
        }
        //NOTE: assignees is part of the requested --json fields; a missing/non-array value means claim status is unproven, so the child fails closed UNKNOWN instead of entering the frontier unclaimed.
        if (!Array.isArray(child.assignees)) {
          children.push({ number: ref, title: null, state: childState, status: UNKNOWN, reason: "child issue response lacks assignees array; claim status not proven" });
          continue;
        }
        //NOTE: every assignee entry must be a login string or {login}; a malformed entry means claim status is unproven, so the child fails closed UNKNOWN instead of a filtered-empty claim.
        const rawAssignees = child.assignees.map((a) => (typeof a === "string" ? a : (a !== null && typeof a === "object" && typeof a.login === "string" ? a.login : null)));
        if (rawAssignees.some((a) => a === null || a === "")) {
          children.push({ number: ref, title: null, state: childState, status: UNKNOWN, reason: "child issue response carries a malformed assignee entry; claim status not proven" });
          continue;
        }
        const assignees = rawAssignees;
        const entry = { number: child.number ?? ref, title: redactString(child.title), state: childState, assignees };
        //NOTE: `children` lists open tickets only (its documented meaning, every recognized open state); closed/named children also feed frontierTickets below via allChildren so edges naming a closed blocker resolve satisfied.
        allChildren.push(entry);
        if (OPEN_TICKET_STATES.has(childState.toUpperCase())) children.push(entry);
      } catch {
        children.push({ number: ref, title: null, state: null, status: UNKNOWN, reason: "child issue output unparseable" });
      }
    }
    //NOTE: local hard-dependency blockers that are not children are fetched to resolve the marker (bounded by the same child cap; excess is an UNKNOWN entry, never a silent drop). Cross-repo and standalone (dependent is the map) blockers are never fetched or pooled: they surface as unknownReferences and fail the map UNKNOWN. Resolved local blockers join the frontier ticket pool but never the map's children list; an unresolvable blocker fails the map UNKNOWN.
    const unknownReferences = references.filter((r) => r.kind === "unknown").map((r) => ({ number: r.number, kind: r.kind, reason: r.reason }));
    for (const r of references.filter((r) => r.repo !== undefined && (r.kind === "hard-dependency" || r.also?.includes("hard-dependency")))) unknownReferences.push({ number: r.number, kind: "hard-dependency", reason: "cross-repo-blocker-unresolved", repo: r.repo });
    const standaloneBlockers = [...new Set(classified.edges.filter((e) => e.dependent === mapNumber).map((e) => e.blocker))];
    for (const ref of standaloneBlockers) unknownReferences.push({ number: ref, kind: "hard-dependency", reason: "standalone-blocker-unresolved" });
    const standaloneSet = new Set(standaloneBlockers);
    const blockerNumbers = references.filter((r) => r.repo === undefined && (r.kind === "hard-dependency" || r.also?.includes("hard-dependency"))).map((r) => r.number).filter((n) => !childNumbers.includes(n) && !standaloneSet.has(n));
    for (const ref of blockerNumbers.slice(childCap)) unknownReferences.push({ number: ref, kind: "hard-dependency", reason: "hard-dependency refs truncated by child cap; blocker evidence incomplete" });
    for (const ref of blockerNumbers.slice(0, childCap)) {
      const blockerRun = run(exec, "gh", ["issue", "view", String(ref), "--json", "number,title,state,assignees"], opts);
      let blockerEntry = null;
      let blockerReason = null;
      if (!blockerRun.ok) blockerReason = blockerRun.reason;
      else {
        try {
          const blocker = JSON.parse(blockerRun.stdout);
          const rawAssignees = Array.isArray(blocker.assignees) ? blocker.assignees.map((a) => (typeof a === "string" ? a : (a !== null && typeof a === "object" && typeof a.login === "string" ? a.login : null))) : null;
          if (blocker.number !== ref) blockerReason = "blocker issue response number does not match requested reference";
          else if (typeof blocker.state !== "string" || (!OPEN_TICKET_STATES.has(blocker.state.toUpperCase()) && !CLOSED_TICKET_STATES.has(blocker.state.toUpperCase()))) blockerReason = "blocker issue response lacks a recognized state";
          else if (typeof blocker.title !== "string" || blocker.title === "") blockerReason = "blocker issue response lacks a non-empty title";
          else if (rawAssignees === null || rawAssignees.some((a) => a === null || a === "")) blockerReason = "blocker issue response lacks a proven assignees array; claim status not proven";
          else blockerEntry = { number: blocker.number ?? ref, title: redactString(blocker.title), state: blocker.state, assignees: rawAssignees };
        } catch { blockerReason = "blocker issue output unparseable"; }
      }
      if (blockerEntry !== null) extraFrontierTickets.push(blockerEntry);
      else unknownReferences.push({ number: ref, kind: "hard-dependency", reason: blockerReason ?? "blocker lookup failed" });
    }
    unknownReferences.sort((a, b) => a.number - b.number || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
    //NOTE: truncation is measured on the same self-reference-filtered child refs the lookups use; counting the map's own number would mark an exactly-at-cap map truncated and discard a verified frontier.
    const childRefsTruncated = childNumbers.length > childCap;
    //NOTE: advisory/decision/research/cross-map/external refs are typed evidence and never fail the map; UNKNOWN is reserved for unresolved child/hard-dep refs, ambiguous external refs, truncation and lookup failures.
    const mapStatus = children.some((c) => c.status === UNKNOWN) || childRefsTruncated || unknownReferences.length > 0 ? UNKNOWN : OK;
    maps.push({
      number: parsed.number ?? mapNumber,
      status: mapStatus,
      ...(mapStatus === UNKNOWN ? { reason: unknownReferences.length > 0 ? `unresolved or ambiguous references: ${unknownReferences.map((r) => `#${r.number} (${r.kind}: ${r.reason})`).join(", ")}; map child evidence is incomplete` : "a child lookup failed or child refs truncated; map child evidence is incomplete" } : {}),
      title: redactString(String(parsed.title ?? "")),
      state: parsed.state ?? null,
      destinationGists: extractDestinationGists(parsed.body ?? ""),
      references,
      referenceSummary: referenceSummary(references),
      unknownReferences,
      children,
      allChildren,
      childRefsTruncated,
    });
  }

  //NOTE: early-exit UNKNOWN maps carry the same reference-evidence shape (empty) as classified maps.
  for (const map of maps) {
    map.references ??= [];
    map.referenceSummary ??= referenceSummary(map.references);
    map.unknownReferences ??= [];
  }
  let frontierTickets = tickets;
  const crossMapConflicts = [];
  if (!Array.isArray(frontierTickets)) {
    //NOTE: the same ticket referenced by two maps is ONE ticket, so dedupe by number before computeFrontier sees a duplicate.
    const byNumber = new Map();
    const unnumbered = [];
    const fingerprint = (entry) => JSON.stringify([
      String(entry.state ?? entry.status ?? "").toUpperCase(),
      redactString(String(entry.title ?? "")),
      (Array.isArray(entry.assignees) ? entry.assignees : []).map(String).sort(),
    ]);
    const allMapEntries = [...maps.flatMap((m) => m.allChildren ?? m.children), ...extraFrontierTickets];
    for (const child of allMapEntries) {
        const number = ticketNumber(child);
        if (number === null) {
          unnumbered.push(child);
          continue;
        }
        const prior = byNumber.get(number);
        if (prior === undefined) {
          byNumber.set(number, child);
          continue;
        }
        if (fingerprint(prior) !== fingerprint(child) && !crossMapConflicts.includes(number)) crossMapConflicts.push(number);
    }
    frontierTickets = [...byNumber.values(), ...unnumbered];
  }
  //NOTE: body-marker edges merge with injected `edges` (dedup inside computeFrontier) so a map-local cycle or blocker resolves against the same ticket pool.
  let frontier = computeFrontier({ tickets: frontierTickets, edges: [...edges, ...markerEdges] });
  if (crossMapConflicts.length > 0) {
    const reason = `conflicting state for ticket(s) ${crossMapConflicts.map((n) => `#${n}`).join(", ")} across maps; frontier completeness is not proven`;
    frontier = { ...frontier, status: UNKNOWN, reason: frontier.reason ? `${reason}; ${frontier.reason}` : reason, unverified: true, frontier: [], blocked: [], claimed: [], closed: [] };
  }
  const hasUnknownLookup = maps.some((map) => map.status === UNKNOWN || map.childRefsTruncated === true || map.children.some((child) => child.status === UNKNOWN));
  //NOTE: a lookup failure downgrades the whole frontier: no classification (blocked/claimed/closed) may survive as if verified on incomplete evidence.
  if (hasUnknownLookup) {
    const frontReason = "a map or child lookup failed; frontier completeness is not proven";
    //NOTE: lookup failure always empties every classification, even when the frontier was already UNKNOWN for another cause: no blocked/claimed/closed entry may survive on incomplete evidence.
    frontier = { ...frontier, status: UNKNOWN, reason: frontier.reason && frontier.reason !== frontReason ? `${frontier.reason}; ${frontReason}` : frontReason, unverified: true, frontier: [], blocked: [], claimed: [], closed: [] };
  }
  const noWorkMapChecked = (!Array.isArray(mapIssues) || mapIssues.length === 0) && !Array.isArray(tickets);
  if (noWorkMapChecked && frontier.status === OK) {
    frontier = { ...frontier, status: UNKNOWN, reason: "no map issues supplied; the work-map frontier was not checked", unverified: true, frontier: [], blocked: [], claimed: [], closed: [] };
  }

  const snapshot = {
    schema: SNAPSHOT_SCHEMA,
    generatedAt,
    repo: { root, remote, slug: repoSlug },
    lead,
    worktree: { path: root, branch },
    head: { sha: head },
    dirty,
    dirtyFingerprint,
    unpublished,
    openPrs,
    maps,
    frontier,
  };
  const redacted = redact(snapshot);
  redacted.digest = snapshotDigest(redacted);
  return redacted;
}
