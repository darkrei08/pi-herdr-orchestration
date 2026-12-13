// SSG initial governance events: a pure, schema-first catalog and validator.
// No engine, emitter, cascade, recursion, or auto-authorization in this slice:
// validateGovernanceEvent only checks a plain event object against the catalog.

export const GOVERNANCE_EVENT_SCHEMA = "governance-events/1";

function deepFreeze(value) {
  if (value !== null && typeof value === "object") {
    for (const nested of Object.values(value)) deepFreeze(nested);
    Object.freeze(value);
  }
  return value;
}

function definition(name, owner, evidence, description) {
  return {
    name,
    owner,
    eligibleActors: [owner],
    requiredEvidence: evidence.map((field) => ({ field, kind: field })),
    description,
  };
}

export const GOVERNANCE_EVENTS = deepFreeze([
  definition("governance.ticket.opened", "master", ["ticketRef"], "A ticket is opened and enters governance tracking."),
  definition("governance.ticket.claimed", "developer", ["ticketRef", "runId"], "A developer claims a ticket for a run."),
  definition("governance.candidate.ready", "developer", ["ticketRef", "commitSha", "evidenceRef"], "A developer candidate commit is ready for review."),
  definition("governance.ticket.unblocked", "master", ["ticketRef", "evidenceRef"], "A blocked ticket is unblocked with supporting evidence."),
  definition("governance.review.passed", "reviewer", ["ticketRef", "commitSha", "evidenceRef"], "Review passes for the candidate commit."),
  definition("governance.review.failed", "reviewer", ["ticketRef", "commitSha", "evidenceRef"], "Review fails for the candidate commit."),
  definition("governance.verification.completed", "verifier", ["ticketRef", "commitSha", "evidenceRef"], "Verification completes for the candidate commit."),
  definition("governance.gate.blocked", "controller", ["ticketRef", "freeText"], "A gate blocks progress on a ticket."),
  definition("governance.integration.merged", "master", ["ticketRef", "commitSha"], "A ticket candidate is merged into the integration branch."),
  definition("governance.release.published", "master", ["versionTag", "commitSha"], "A release version tag is published from a commit."),
  definition("governance.companion.opened", "lead", ["paneId", "evidenceRef"], "A companion pane is opened."),
  definition("governance.companion.closed", "lead", ["paneId"], "A companion pane is closed."),
]);

const KIND_PATTERNS = {
  commitSha: /^[0-9a-f]{40}$/,
  evidenceRef: /^ref:sha256:[0-9a-f]{64}$/,
  versionTag: /^v\d+\.\d+\.\d+$/,
  ticketRef: /^(?:#\d+|I#\d+|PR#\d+)$/,
};

function matchesKind(value, kind) {
  if (kind === "paneId") return typeof value === "string" && value.length > 0 && !/\s/.test(value);
  if (kind === "runId" || kind === "freeText") return typeof value === "string" && value.length > 0;
  return typeof value === "string" && KIND_PATTERNS[kind].test(value);
}

function toTime(value) {
  if (value instanceof Date) return value.getTime();
  return new Date(value).getTime();
}

function evidenceValue(event, field) {
  const evidence = event.evidence;
  if (evidence !== null && typeof evidence === "object" && !Array.isArray(evidence) && Object.hasOwn(evidence, field)) {
    return evidence[field];
  }
  return event[field];
}

export function listGovernanceEvents() {
  return structuredClone(GOVERNANCE_EVENTS);
}

export function validateGovernanceEvent(event, { now } = {}) {
  const errors = [];
  if (event === null || typeof event !== "object" || Array.isArray(event)) {
    return { valid: false, errors: ["UNKNOWN_EVENT", "INELIGIBLE_ACTOR"] };
  }
  const name = event.name ?? event.type ?? event.event;
  const definitionFound = GOVERNANCE_EVENTS.find((candidate) => candidate.name === name);
  if (!definitionFound) errors.push("UNKNOWN_EVENT");
  const actor = event.actor;
  if (!definitionFound || typeof actor !== "string" || !definitionFound.eligibleActors.includes(actor)) {
    errors.push("INELIGIBLE_ACTOR");
  }
  if (event.occurredAt !== undefined) {
    const occurredAt = typeof event.occurredAt === "string" || typeof event.occurredAt === "number" || event.occurredAt instanceof Date ? toTime(event.occurredAt) : Number.NaN;
    const nowTime = now === undefined ? Date.now() : toTime(now);
    const reference = Number.isNaN(nowTime) ? Date.now() : nowTime;
    if (Number.isNaN(occurredAt) || occurredAt > reference + 5 * 60 * 1000) errors.push("BAD_TIMESTAMP");
  }
  if (definitionFound) {
    for (const { field, kind } of definitionFound.requiredEvidence) {
      const value = evidenceValue(event, field);
      if (value === undefined || value === null) {
        errors.push(`MISSING_EVIDENCE:${field}`);
      } else if (!matchesKind(value, kind)) {
        errors.push(`BAD_FORMAT:${field}:${kind}`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}
