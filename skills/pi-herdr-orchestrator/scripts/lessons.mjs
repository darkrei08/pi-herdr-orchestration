// Lessons: advisory, project-scoped rules read back from Engram.
// Pure by design: the export, the clock, the Git history and the file hashes
// are injected, so the same inputs always produce the same selection. A lesson
// never satisfies a check, a review or a terminal state; it only informs the
// fix stage.
import { createHash } from "node:crypto";

export const LESSON_VERSION = "repo-orchestrator/lesson/v1";
export const MAX_LESSONS = 5;
const MAX_STATEMENT = 280;
const MAX_PATHS = 20;
const MAX_CHECKS = 20;
const MAX_SUPERSEDES = 20;
const DEFAULT_STALE_AFTER_DAYS = 30;
const DAY_MS = 86_400_000;
const CONFIDENCE = Object.freeze(["candidate", "verified", "superseded"]);
const CONFIDENCE_RANK = Object.freeze({ verified: 2, candidate: 1, superseded: 0 });
const SCOPES = Object.freeze(["project", "personal", "global"]);
const SCOPE_SET = new Set(SCOPES);
const TOPIC_KEY = /^lesson:[a-z0-9][a-z0-9._-]*:[a-z0-9][a-z0-9._-]*$/;
const SHA256 = /^[a-f0-9]{64}$/;

export const LESSON_SCHEMA = Object.freeze({
  version: LESSON_VERSION,
  confidence: CONFIDENCE,
  scopes: SCOPES,
  statuses: Object.freeze(["PERSISTED", "NOT RUN", "BLOCKED"]),
  fields: Object.freeze([
    "v", "kind", "id", "topic_key", "project", "scope",
    "statement", "trigger", "source", "validity", "confidence",
  ]),
});

function bounded(value, max) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function count(value, max) {
  return Number.isSafeInteger(value) && value >= 0 ? Math.min(value, max) : null;
}

function isoTimestamp(value, fallback) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : fallback;
}

function strings(value, max) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(value) ? value : []) {
    const text = bounded(item, 256);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
    if (out.length >= max) break;
  }
  return out;
}

function slug(value, max) {
  return bounded(value, 256)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, max);
}

// The upsert key: one identity per topic, so a re-confirmed rule updates the
// same observation instead of adding a near-duplicate.
export function lessonTopicKey(project, slugSource) {
  const projectSlug = slug(project, 64);
  const topicSlug = slug(slugSource, 64);
  if (!projectSlug || !topicSlug) return null;
  return `lesson:${projectSlug}:${topicSlug}`;
}

function canonical(lesson) {
  return {
    v: LESSON_VERSION,
    kind: "lesson",
    topic_key: lesson.topic_key,
    project: lesson.project,
    statement: lesson.statement,
    trigger: lesson.trigger,
  };
}

function lessonId(lesson) {
  return `sha256:${createHash("sha256").update(JSON.stringify(canonical(lesson))).digest("hex")}`;
}

function normalizeTrigger(input) {
  const trigger = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  return {
    paths: strings(trigger.paths, MAX_PATHS),
    checks: strings(trigger.checks, MAX_CHECKS),
    phase: bounded(trigger.phase, 64) || null,
    finding_class: bounded(trigger.finding_class, 64) || null,
  };
}

function normalizeSource(input, now) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  return {
    run: bounded(source.run, 128) || null,
    task: bounded(source.task, 64) || null,
    candidate: bounded(source.candidate, 64) || null,
    round: count(source.round, 1000),
    finding_ref: bounded(source.finding_ref, 128) || null,
    provider: bounded(source.provider, 32) || null,
    review_ref: bounded(source.review_ref, 128) || null,
    evidence_ref: bounded(source.evidence_ref, 128) || null,
    created_at: isoTimestamp(source.created_at, now),
  };
}

function normalizeValidity(input, now) {
  const validity = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const created = isoTimestamp(validity.created_at, now);
  const fileHashes = {};
  for (const [path, hash] of Object.entries(validity.file_hashes && typeof validity.file_hashes === "object" ? validity.file_hashes : {}).slice(0, MAX_PATHS)) {
    if (SHA256.test(String(hash))) fileHashes[bounded(path, 256)] = String(hash);
  }
  return {
    created_at: created,
    last_validated_at: isoTimestamp(validity.last_validated_at, created),
    stale_after_days: count(validity.stale_after_days, 3650) ?? DEFAULT_STALE_AFTER_DAYS,
    file_hashes: fileHashes,
    supersedes: strings(validity.supersedes, MAX_SUPERSEDES),
  };
}

// Malformed content is skipped, never partially applied: every field is
// bounded or defaulted, and the id is always recomputed.
export function normalizeLesson(input, { now = new Date().toISOString() } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (input.v !== undefined && input.v !== LESSON_VERSION) return null;
  if (input.kind !== undefined && input.kind !== "lesson") return null;
  const statement = bounded(input.statement, MAX_STATEMENT);
  if (!statement) return null;
  const project = slug(input.project, 64);
  if (!project) return null;
  const topicKey = typeof input.topic_key === "string" && TOPIC_KEY.test(input.topic_key)
    ? input.topic_key
    : lessonTopicKey(project, statement);
  if (!topicKey) return null;
  const lesson = {
    v: LESSON_VERSION,
    kind: "lesson",
    id: null,
    topic_key: topicKey,
    project,
    scope: SCOPE_SET.has(input.scope) ? input.scope : "project",
    statement,
    trigger: normalizeTrigger(input.trigger),
    source: normalizeSource(input.source, now),
    validity: normalizeValidity(input.validity, now),
    confidence: CONFIDENCE.includes(input.confidence) ? input.confidence : "candidate",
  };
  lesson.id = lessonId(lesson);
  return lesson;
}

// Every rule is an independent reason; Git and the current candidate win over
// a lesson, and an unreadable dimension is never treated as fresh.
export function lessonStaleness(lesson, {
  now = new Date().toISOString(),
  candidate = null,
  isAncestor = null,
  fileHash = null,
  latestTopicAt = null,
  available = null,
} = {}) {
  const reasons = [];
  const nowMs = Date.parse(now);
  const validatedMs = Date.parse(lesson.validity.last_validated_at);
  if (!Number.isFinite(nowMs) || !Number.isFinite(validatedMs)) {
    reasons.push("unknown-time");
  } else if (nowMs - validatedMs > lesson.validity.stale_after_days * DAY_MS) {
    reasons.push("ttl");
  }
  if (typeof isAncestor === "function" && candidate && lesson.source.candidate) {
    if (!isAncestor(lesson.source.candidate, candidate)) reasons.push("history-diverged");
  }
  if (typeof fileHash === "function") {
    for (const [path, hash] of Object.entries(lesson.validity.file_hashes)) {
      if (fileHash(path) !== hash) {
        reasons.push("file-changed");
        break;
      }
    }
  }
  const knownLatest = typeof latestTopicAt === "function" ? latestTopicAt(lesson.topic_key) : null;
  if (lesson.confidence === "superseded"
    || (knownLatest && Date.parse(knownLatest) > Date.parse(lesson.validity.created_at))) {
    reasons.push("superseded");
  }
  const known = available instanceof Set ? available : Array.isArray(available) ? new Set(available) : null;
  if (known && !known.has(lesson.id)) reasons.push("missing");
  return { stale: reasons.length > 0, reasons };
}

// Bounded injection: at most five lessons, ranked by path overlap with the
// task, then by confidence, then by id so ties are deterministic.
export function selectLessons(lessons, context = {}) {
  const paths = new Set(Array.isArray(context.paths) ? context.paths.map((path) => bounded(path, 256)) : []);
  const seen = new Set();
  const ranked = [];
  for (const raw of Array.isArray(lessons) ? lessons : []) {
    const lesson = normalizeLesson(raw, { now: context.now });
    if (!lesson || seen.has(lesson.id)) continue;
    seen.add(lesson.id);
    if (lessonStaleness(lesson, context).stale) continue;
    const overlap = lesson.trigger.paths.filter((path) => paths.has(path)).length;
    ranked.push({ overlap, rank: CONFIDENCE_RANK[lesson.confidence] ?? 0, lesson });
  }
  ranked.sort((left, right) => right.overlap - left.overlap
    || right.rank - left.rank
    || left.lesson.id.localeCompare(right.lesson.id));
  return ranked.slice(0, MAX_LESSONS).map(({ lesson }) => ({
    id: lesson.id,
    topic_key: lesson.topic_key,
    statement: bounded(lesson.statement, MAX_STATEMENT),
    confidence: lesson.confidence,
  }));
}

function lessonContent(observation) {
  const content = observation?.content;
  if (content && typeof content === "object" && !Array.isArray(content)) return content;
  if (typeof content !== "string") return null;
  try {
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

// The Engram seam: the provider is injected and returns the observation
// export. A missing or failing provider is NOT RUN with zero lessons, never a
// silent pass and never an invented lesson.
export function readLessons({ provider = null, project = null, context = {} } = {}) {
  if (typeof provider !== "function") {
    return { status: "NOT RUN", selected: [], stale: [], reason: "no Engram provider" };
  }
  let exported;
  try {
    exported = provider();
  } catch {
    return { status: "NOT RUN", selected: [], stale: [], reason: "the Engram provider failed" };
  }
  if (!exported || typeof exported !== "object") {
    return { status: "NOT RUN", selected: [], stale: [], reason: "the Engram provider returned no export" };
  }
  const parsed = [];
  const seen = new Set();
  for (const observation of Array.isArray(exported.observations) ? exported.observations : []) {
    const content = lessonContent(observation);
    if (!content || (content.kind !== undefined && content.kind !== "lesson")) continue;
    const lesson = normalizeLesson(content, { now: context.now });
    if (!lesson || seen.has(lesson.id)) continue;
    if (project && lesson.project !== slug(project, 64)) continue;
    seen.add(lesson.id);
    parsed.push(lesson);
  }
  const latestTopicAt = (topicKey) => parsed
    .filter((lesson) => lesson.topic_key === topicKey)
    .reduce((latest, lesson) => (latest && Date.parse(latest) >= Date.parse(lesson.validity.created_at) ? latest : lesson.validity.created_at), null);
  const scoped = { ...context, latestTopicAt };
  const selected = selectLessons(parsed, scoped);
  const stale = parsed
    .filter((lesson) => lessonStaleness(lesson, scoped).stale)
    .map((lesson) => lesson.id)
    .slice(0, MAX_LESSONS * 4);
  return { status: "PERSISTED", selected, stale };
}
