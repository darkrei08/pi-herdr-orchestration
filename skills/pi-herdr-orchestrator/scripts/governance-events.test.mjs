import assert from "node:assert/strict";
import test from "node:test";
import { GOVERNANCE_EVENTS, GOVERNANCE_EVENT_SCHEMA, listGovernanceEvents, validateGovernanceEvent } from "./governance-events.mjs";

const NOW = new Date("2026-01-01T12:00:00.000Z");

const SAMPLES = {
  commitSha: "0123456789abcdef0123456789abcdef01234567",
  evidenceRef: `ref:sha256:${"a".repeat(64)}`,
  runId: "run-123",
  paneId: "pane-1",
  ticketRef: "#42",
  versionTag: "v1.2.3",
  freeText: "blocked by missing credentials",
};

const MALFORMED = {
  commitSha: "not-a-sha",
  evidenceRef: "ref:sha256:xyz",
  runId: "",
  paneId: "has space",
  ticketRef: "42",
  versionTag: "1.2.3",
  freeText: "",
};

function sampleFor(definition) {
  const evidence = {};
  for (const { field, kind } of definition.requiredEvidence) {
    evidence[field] = SAMPLES[kind];
  }
  return {
    name: definition.name,
    actor: definition.owner,
    occurredAt: NOW.toISOString(),
    evidence,
  };
}

test("catalog has exactly 12 unique events with the specified owners and evidence", () => {
  assert.equal(GOVERNANCE_EVENT_SCHEMA, "governance-events/1");
  assert.equal(GOVERNANCE_EVENTS.length, 12);
  assert.equal(new Set(GOVERNANCE_EVENTS.map((event) => event.name)).size, 12);
  const expected = [
    ["governance.ticket.opened", "master", ["ticketRef"]],
    ["governance.ticket.claimed", "developer", ["ticketRef", "runId"]],
    ["governance.candidate.ready", "developer", ["ticketRef", "commitSha", "evidenceRef"]],
    ["governance.ticket.unblocked", "master", ["ticketRef", "evidenceRef"]],
    ["governance.review.passed", "reviewer", ["ticketRef", "commitSha", "evidenceRef"]],
    ["governance.review.failed", "reviewer", ["ticketRef", "commitSha", "evidenceRef"]],
    ["governance.verification.completed", "verifier", ["ticketRef", "commitSha", "evidenceRef"]],
    ["governance.gate.blocked", "controller", ["ticketRef", "freeText"]],
    ["governance.integration.merged", "master", ["ticketRef", "commitSha"]],
    ["governance.release.published", "master", ["versionTag", "commitSha"]],
    ["governance.companion.opened", "lead", ["paneId", "evidenceRef"]],
    ["governance.companion.closed", "lead", ["paneId"]],
  ];
  assert.deepEqual(
    GOVERNANCE_EVENTS.map((event) => [event.name, event.owner, event.requiredEvidence.map((entry) => entry.field)]),
    expected,
  );
  for (const event of GOVERNANCE_EVENTS) {
    assert.equal(typeof event.description, "string");
    assert.ok(event.description.length > 0);
    for (const entry of event.requiredEvidence) {
      assert.deepEqual(Object.keys(entry).sort(), ["field", "kind"]);
      assert.ok(entry.field.length > 0);
    }
  }
});

test("every owner is eligible and actors are drawn from the allowed set", () => {
  const allowed = new Set(["master", "lead", "developer", "reviewer", "verifier", "controller"]);
  for (const event of GOVERNANCE_EVENTS) {
    assert.ok(event.eligibleActors.includes(event.owner), `${event.name} owner eligible`);
    for (const actor of event.eligibleActors) assert.ok(allowed.has(actor), `${event.name} actor ${actor}`);
  }
});

test("a programmatically built valid sample passes for every event", () => {
  for (const definition of GOVERNANCE_EVENTS) {
    const result = validateGovernanceEvent(sampleFor(definition), { now: NOW });
    assert.deepEqual(result, { valid: true, errors: [] }, definition.name);
  }
});

test("each evidence kind rejects a malformed value with BAD_FORMAT", () => {
  const kinds = [...new Set(GOVERNANCE_EVENTS.flatMap((event) => event.requiredEvidence.map((entry) => entry.kind)))];
  assert.deepEqual(kinds.sort(), ["commitSha", "evidenceRef", "freeText", "paneId", "runId", "ticketRef", "versionTag"]);
  for (const kind of kinds) {
    const definition = GOVERNANCE_EVENTS.find((event) => event.requiredEvidence.some((entry) => entry.kind === kind));
    const entry = definition.requiredEvidence.find((candidate) => candidate.kind === kind);
    const event = sampleFor(definition);
    event.evidence[entry.field] = MALFORMED[kind];
    const result = validateGovernanceEvent(event, { now: NOW });
    assert.equal(result.valid, false, kind);
    assert.ok(result.errors.includes(`BAD_FORMAT:${entry.field}:${kind}`), `${kind}: ${result.errors.join(",")}`);
  }
});

test("unknown event, ineligible actor, and missing evidence are rejected", () => {
  const definition = GOVERNANCE_EVENTS[0];
  const unknown = validateGovernanceEvent({ ...sampleFor(definition), name: "governance.nope" }, { now: NOW });
  assert.equal(unknown.valid, false);
  assert.ok(unknown.errors.includes("UNKNOWN_EVENT"));

  const ineligible = [...new Set(["master", "lead", "developer", "reviewer", "verifier", "controller"])]
    .filter((actor) => !definition.eligibleActors.includes(actor))[0];
  const actorResult = validateGovernanceEvent({ ...sampleFor(definition), actor: ineligible }, { now: NOW });
  assert.equal(actorResult.valid, false);
  assert.ok(actorResult.errors.includes("INELIGIBLE_ACTOR"));

  const missingActor = sampleFor(definition);
  delete missingActor.actor;
  assert.ok(validateGovernanceEvent(missingActor, { now: NOW }).errors.includes("INELIGIBLE_ACTOR"));

  const missing = sampleFor(definition);
  delete missing.evidence[definition.requiredEvidence[0].field];
  const missingResult = validateGovernanceEvent(missing, { now: NOW });
  assert.equal(missingResult.valid, false);
  assert.ok(missingResult.errors.includes(`MISSING_EVIDENCE:${definition.requiredEvidence[0].field}`));
});

test("occurredAt must parse and must not be more than five minutes in the future", () => {
  const definition = GOVERNANCE_EVENTS[0];
  const bad = validateGovernanceEvent({ ...sampleFor(definition), occurredAt: "not-a-date" }, { now: NOW });
  assert.ok(bad.errors.includes("BAD_TIMESTAMP"));
  const future = new Date(NOW.getTime() + 6 * 60 * 1000).toISOString();
  const tooFuture = validateGovernanceEvent({ ...sampleFor(definition), occurredAt: future }, { now: NOW });
  assert.ok(tooFuture.errors.includes("BAD_TIMESTAMP"));
  const soon = new Date(NOW.getTime() + 4 * 60 * 1000).toISOString();
  assert.deepEqual(validateGovernanceEvent({ ...sampleFor(definition), occurredAt: soon }, { now: NOW }), { valid: true, errors: [] });
  const absent = sampleFor(definition);
  delete absent.occurredAt;
  assert.deepEqual(validateGovernanceEvent(absent, { now: NOW }), { valid: true, errors: [] });
});

test("ticketRef accepts #n, I#n, and PR#n forms", () => {
  const definition = GOVERNANCE_EVENTS[0];
  for (const ticketRef of ["#7", "I#7", "PR#7"]) {
    const event = sampleFor(definition);
    event.evidence.ticketRef = ticketRef;
    assert.equal(validateGovernanceEvent(event, { now: NOW }).valid, true, ticketRef);
  }
});

test("non-object events are rejected", () => {
  for (const event of [null, undefined, "governance.ticket.opened", [], 42]) {
    const result = validateGovernanceEvent(event, { now: NOW });
    assert.equal(result.valid, false);
    assert.ok(result.errors.includes("UNKNOWN_EVENT"));
  }
});

test("listGovernanceEvents returns a deep copy isolated from the catalog", () => {
  const copy = listGovernanceEvents();
  copy[0].name = "mutated";
  copy[0].eligibleActors.push("controller");
  copy[0].requiredEvidence[0].kind = "freeText";
  copy.push({ name: "extra" });
  const fresh = listGovernanceEvents();
  assert.equal(fresh.length, 12);
  assert.equal(fresh[0].name, "governance.ticket.opened");
  assert.deepEqual(fresh[0].eligibleActors, ["master"]);
  assert.equal(fresh[0].requiredEvidence[0].kind, "ticketRef");
  assert.equal(GOVERNANCE_EVENTS[0].name, "governance.ticket.opened");
  assert.equal(GOVERNANCE_EVENTS.length, 12);
});
