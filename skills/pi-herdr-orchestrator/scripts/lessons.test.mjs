import assert from "node:assert/strict";
import { test } from "node:test";
import {
  LESSON_SCHEMA,
  LESSON_VERSION,
  MAX_LESSONS,
  lessonStaleness,
  lessonTopicKey,
  normalizeLesson,
  readLessons,
  selectLessons,
} from "./lessons.mjs";

const NOW = "2026-12-09T00:00:00.000Z";
const MAILBOX = "skills/pi-herdr-orchestrator/scripts/mailbox.mjs";

function lesson(overrides = {}) {
  return {
    v: LESSON_VERSION,
    kind: "lesson",
    topic_key: "lesson:pi-herdr-orchestration:mailbox-candidate-invalidation",
    project: "pi-herdr-orchestration",
    scope: "project",
    statement: "Never carry a PASS check across candidates.",
    trigger: { paths: [MAILBOX], checks: ["unit"], phase: "IMPLEMENT", finding_class: "blocking-review" },
    source: { run: "run-1", task: "I#254", candidate: "a".repeat(40), round: 2, provider: "gga" },
    validity: { created_at: NOW, last_validated_at: NOW, stale_after_days: 30, file_hashes: { [MAILBOX]: "c".repeat(64) } },
    confidence: "candidate",
    ...overrides,
  };
}

test("normalizes a valid lesson and rejects malformed content", () => {
  const normalized = normalizeLesson(lesson(), { now: NOW });
  assert.equal(normalized.v, LESSON_VERSION);
  assert.equal(normalized.kind, "lesson");
  assert.match(normalized.id, /^sha256:[a-f0-9]{64}$/);
  assert.equal(normalized.project, "pi-herdr-orchestration");
  assert.equal(normalized.scope, "project");
  assert.equal(normalized.confidence, "candidate");
  assert.deepEqual(Object.keys(normalized), [...LESSON_SCHEMA.fields]);

  assert.equal(normalizeLesson(null), null);
  assert.equal(normalizeLesson([]), null);
  assert.equal(normalizeLesson("lesson"), null);
  assert.equal(normalizeLesson({ ...lesson(), statement: "  " }), null);
  assert.equal(normalizeLesson({ ...lesson(), project: "" }), null);
  assert.equal(normalizeLesson({ ...lesson(), v: "repo-orchestrator/lesson/v2" }), null);
  assert.equal(normalizeLesson({ ...lesson(), confidence: "certain" }).confidence, "candidate");
  assert.equal(normalizeLesson(lesson({ statement: "x".repeat(1000) })).statement.length, 280);
});

test("topic key is stable and an upsert keeps one identity", () => {
  const expected = "lesson:pi-herdr-orchestration:mailbox-candidate-invalidation";
  assert.equal(lessonTopicKey("Pi-Herdr-Orchestration", "Mailbox Candidate Invalidation"), expected);
  assert.equal(lessonTopicKey("pi-herdr-orchestration", "mailbox candidate invalidation"), expected);
  assert.equal(lessonTopicKey("", "x"), null);

  const first = normalizeLesson(lesson(), { now: NOW });
  const reconfirmed = normalizeLesson(lesson({
    confidence: "verified",
    source: { run: "run-2", task: "I#254", candidate: "b".repeat(40), round: 3, provider: "gentle" },
  }), { now: NOW });
  assert.equal(first.topic_key, reconfirmed.topic_key);
  assert.equal(first.id, reconfirmed.id);
  assert.notEqual(normalizeLesson(lesson({ statement: "Another rule." }), { now: NOW }).id, first.id);
});

test("TTL, diverged history, changed file hash and supersession each mark a lesson stale", () => {
  const value = normalizeLesson(lesson(), { now: NOW });
  assert.deepEqual(lessonStaleness(value, { now: NOW }), { stale: false, reasons: [] });
  assert.deepEqual(lessonStaleness(value, { now: "2027-02-01T00:00:00.000Z" }).reasons, ["ttl"]);
  assert.deepEqual(lessonStaleness(value, { now: NOW, candidate: "d".repeat(40), isAncestor: () => false }).reasons, ["history-diverged"]);
  assert.deepEqual(lessonStaleness(value, { now: NOW, fileHash: () => "e".repeat(64) }).reasons, ["file-changed"]);
  assert.deepEqual(lessonStaleness(value, { now: NOW, fileHash: () => null }).reasons, ["file-changed"]);
  assert.deepEqual(lessonStaleness(value, { now: NOW, latestTopicAt: () => "2026-12-10T00:00:00.000Z" }).reasons, ["superseded"]);
  assert.deepEqual(lessonStaleness(value, { now: NOW, available: [] }).reasons, ["missing"]);
  assert.deepEqual(lessonStaleness(normalizeLesson(lesson({ confidence: "superseded" }), { now: NOW }), { now: NOW }).reasons, ["superseded"]);
});

test("stale lessons are never selected", () => {
  const fresh = normalizeLesson(lesson(), { now: NOW });
  const expired = normalizeLesson(lesson({
    statement: "Expired rule.",
    topic_key: "lesson:pi-herdr-orchestration:expired",
    validity: { created_at: "2026-01-01T00:00:00.000Z", last_validated_at: "2026-01-01T00:00:00.000Z", stale_after_days: 30 },
  }), { now: NOW });
  const selected = selectLessons([fresh, expired], { now: NOW, paths: [MAILBOX] });
  assert.deepEqual(selected.map((item) => item.id), [fresh.id]);
  assert.deepEqual(selectLessons([expired], { now: NOW }), []);
});

test("selection is bounded to five and ranked by path overlap then confidence", () => {
  const extra = (index, overrides = {}) => lesson({
    statement: `Rule number ${index}.`,
    topic_key: `lesson:pi-herdr-orchestration:rule-${index}`,
    ...overrides,
  });
  const lessons = [
    extra(1),
    extra(2, { confidence: "verified", trigger: { paths: [MAILBOX, "extensions/index.mjs"], checks: [] } }),
    extra(3, { trigger: { paths: [MAILBOX], checks: [] } }),
    extra(4),
    extra(5),
    extra(6),
    extra(7),
  ];
  const selected = selectLessons(lessons, { now: NOW, paths: [MAILBOX] });
  assert.equal(selected.length, MAX_LESSONS);
  assert.equal(selected[0].statement, "Rule number 2.");
  assert.equal(selected[1].statement, "Rule number 3.");
  for (const item of selected) {
    assert.deepEqual(Object.keys(item), ["id", "topic_key", "statement", "confidence"]);
    assert.ok(item.statement.length <= 280);
  }
});

test("a missing provider returns NOT RUN and applies nothing", () => {
  const missing = readLessons();
  assert.equal(missing.status, "NOT RUN");
  assert.deepEqual(missing.selected, []);
  const failing = readLessons({ provider: () => { throw new Error("engram unavailable"); } });
  assert.equal(failing.status, "NOT RUN");
  assert.deepEqual(failing.selected, []);

  const input = [lesson()];
  const snapshot = structuredClone(input);
  const result = readLessons({
    provider: () => ({ observations: [{ id: 1, content: JSON.stringify(lesson()) }] }),
    project: "pi-herdr-orchestration",
    context: { now: NOW, paths: [MAILBOX] },
  });
  assert.equal(result.status, "PERSISTED");
  assert.equal(result.selected.length, 1);
  assert.equal(result.selected[0].topic_key, "lesson:pi-herdr-orchestration:mailbox-candidate-invalidation");
  assert.deepEqual(input, snapshot);
});

test("a lesson never changes a check or a mailbox state", () => {
  const result = readLessons({
    provider: () => ({ observations: [{ id: 1, content: JSON.stringify(lesson({ statement: "Re-read the mailbox before retrying." })) }] }),
    project: "pi-herdr-orchestration",
    context: { now: NOW },
  });
  assert.deepEqual(Object.keys(result).sort(), ["selected", "stale", "status"]);
  const serialized = JSON.stringify(result);
  for (const forbidden of ["PASS", "FAIL", "BLOCKED", "READY", "CLOSED", "\"checks\":", "\"state\":"]) {
    assert.equal(serialized.includes(forbidden), false, `${forbidden} leaked into the lesson result`);
  }
});
