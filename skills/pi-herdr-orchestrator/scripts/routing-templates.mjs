// Deterministic routing templates (ORCH-04, issue #287), consuming ADR-001.
// ADR-001 is the contract: nesting cap 2 (invariant 6, section 10.1) and the
// invariant-8 distinction (section 10.3) -- every template gets at least the
// mailbox provider/GGA rerun, and a distinct agent reviewer is required only
// where judgment review is called for. Enforcement is ORCH-05, not this module.
//
// Role names are the installed pi-ext-roles names. Two guidance names are
// mapped to the installed role that carries them: investigator -> debugger,
// tester -> tests-expert, synthesizer -> summarizer. No other deviation.
// Chains are minimal by construction: a narrow docs correction is a single
// developer with provider-only review, never an agent fan-out.
//
// Model policy never names a physical model: resolution goes through the
// pi-ext-roles alias/capability layer (ADR-001 section 9, E5), and an
// unentitled route degrades to BLOCKED upstream rather than overflowing to a
// paid model, hence paidOverflow "never".
//
// Budgets: agentLaunchBudget.hard is the unconditional chain length plus the
// conditional roles plus one retry allowance; soft is the unconditional
// chain length. The module-wide hard ceiling is MAX_AGENT_LAUNCH_BUDGET_HARD.
// A routing.md pointer section is a follow-up, not part of this change.

export const MAX_DEPTH_CAP = 2;
export const MAX_AGENT_LAUNCH_BUDGET_HARD = 6;

export class RoutingResolutionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "RoutingResolutionError";
    this.code = code;
  }
}

function deepFreeze(value) {
  if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
    return value;
  }
  for (const nested of Object.values(value)) {
    deepFreeze(nested);
  }
  return Object.freeze(value);
}

function template(fields) {
  return {
    modelPolicy: { mode: "alias-or-capability", paidOverflow: "never" },
    ...fields,
  };
}

const REQUIRED = (role) => ({ role });
const CONDITIONAL = (role, trigger) => ({ role, conditional: true, trigger });

export const ROUTING_TEMPLATES = deepFreeze({
  bug: template({
    id: "bug",
    ticketTypes: ["bug", "type:bug", "defect"],
    roleChain: [
      REQUIRED("debugger"),
      REQUIRED("developer"),
      REQUIRED("reviewer"),
      CONDITIONAL("verifier", "acceptance requires runtime proof beyond the reported checks"),
    ],
    reviewMode: "agent",
    maxDepth: 2,
    maxConcurrentAgents: 2,
    expectedAgentLaunches: 3,
    agentLaunchBudget: { soft: 3, hard: 5 },
  }),
  feature: template({
    id: "feature",
    ticketTypes: ["feature", "type:feature", "enhancement"],
    roleChain: [
      CONDITIONAL("architect", "design ambiguity must be resolved before implementation"),
      REQUIRED("developer"),
      REQUIRED("tests-expert"),
      REQUIRED("reviewer"),
    ],
    reviewMode: "agent",
    maxDepth: 2,
    maxConcurrentAgents: 2,
    expectedAgentLaunches: 3,
    agentLaunchBudget: { soft: 3, hard: 5 },
  }),
  research: template({
    id: "research",
    ticketTypes: ["research", "wayfinder:research", "wayfinder:prototype", "investigation"],
    roleChain: [
      REQUIRED("researcher"),
      REQUIRED("reviewer"),
      REQUIRED("summarizer"),
    ],
    reviewMode: "agent",
    maxDepth: 1,
    maxConcurrentAgents: 1,
    expectedAgentLaunches: 3,
    agentLaunchBudget: { soft: 3, hard: 4 },
  }),
  architecture: template({
    id: "architecture",
    ticketTypes: ["architecture", "type:architecture", "adr"],
    roleChain: [
      REQUIRED("architect"),
      REQUIRED("oracle"),
      REQUIRED("reviewer"),
    ],
    reviewMode: "agent",
    maxDepth: 1,
    maxConcurrentAgents: 1,
    expectedAgentLaunches: 3,
    agentLaunchBudget: { soft: 3, hard: 4 },
  }),
  security: template({
    id: "security",
    ticketTypes: ["security", "type:security", "possible security concern"],
    roleChain: [
      REQUIRED("security"),
      REQUIRED("developer"),
      REQUIRED("reviewer"),
    ],
    reviewMode: "agent",
    maxDepth: 1,
    maxConcurrentAgents: 1,
    expectedAgentLaunches: 3,
    agentLaunchBudget: { soft: 3, hard: 4 },
  }),
  refactor: template({
    id: "refactor",
    ticketTypes: ["refactor", "type:refactor", "refactoring"],
    roleChain: [
      REQUIRED("developer"),
      REQUIRED("reviewer"),
    ],
    reviewMode: "agent",
    maxDepth: 1,
    maxConcurrentAgents: 1,
    expectedAgentLaunches: 2,
    agentLaunchBudget: { soft: 2, hard: 3 },
  }),
  docs: template({
    id: "docs",
    ticketTypes: ["docs", "type:docs", "documentation"],
    roleChain: [REQUIRED("developer")],
    reviewMode: "provider",
    maxDepth: 1,
    maxConcurrentAgents: 1,
    expectedAgentLaunches: 1,
    agentLaunchBudget: { soft: 1, hard: 2 },
  }),
  upstream: template({
    id: "upstream",
    ticketTypes: ["upstream", "type:upstream"],
    roleChain: [
      REQUIRED("debugger"),
      REQUIRED("developer"),
      REQUIRED("reviewer"),
    ],
    reviewMode: "agent",
    maxDepth: 2,
    maxConcurrentAgents: 2,
    expectedAgentLaunches: 3,
    agentLaunchBudget: { soft: 3, hard: 4 },
  }),
  release: template({
    id: "release",
    ticketTypes: ["release", "type:release"],
    roleChain: [
      REQUIRED("release"),
      REQUIRED("verifier"),
    ],
    reviewMode: "agent",
    maxDepth: 1,
    maxConcurrentAgents: 1,
    expectedAgentLaunches: 2,
    agentLaunchBudget: { soft: 2, hard: 3 },
  }),
});

export const ROUTING_TEMPLATE_IDS = Object.freeze(Object.keys(ROUTING_TEMPLATES));

function validateCatalog(catalog) {
  for (const entry of Object.values(catalog)) {
    const { soft, hard } = entry.agentLaunchBudget;
    const valid = catalog[entry.id] === entry;
    if (!valid || !(soft <= hard) || hard > MAX_AGENT_LAUNCH_BUDGET_HARD || entry.maxDepth > MAX_DEPTH_CAP) {
      throw new RoutingResolutionError("ROUTING_CATALOG_INVALID", `invalid routing template: ${entry.id}`);
    }
    if (entry.expectedAgentLaunches !== entry.roleChain.filter((step) => !step.conditional).length) {
      throw new RoutingResolutionError("ROUTING_CATALOG_INVALID", `expected launches mismatch: ${entry.id}`);
    }
    if (entry.modelPolicy.mode !== "alias-or-capability" || entry.modelPolicy.paidOverflow !== "never") {
      throw new RoutingResolutionError("ROUTING_CATALOG_INVALID", `model policy violation: ${entry.id}`);
    }
  }
}

validateCatalog(ROUTING_TEMPLATES);

const SIGNAL_FIELDS = ["classification", "type", "ticketType", "wayfinderType"];

function collectSignals(input) {
  if (typeof input === "string") {
    return { explicit: [input], labels: [] };
  }
  if (Array.isArray(input)) {
    const labels = [];
    for (const signal of input) {
      if (typeof signal === "string") {
        labels.push(signal);
      } else if (signal !== null && typeof signal === "object" && typeof signal.name === "string") {
        labels.push(signal.name);
      }
    }
    return { explicit: [], labels };
  }
  if (input === null || typeof input !== "object") {
    return { explicit: [], labels: [] };
  }
  const explicit = [];
  for (const field of SIGNAL_FIELDS) {
    if (typeof input[field] === "string") {
      explicit.push(input[field]);
    }
  }
  const labels = [];
  if (Array.isArray(input.labels)) {
    for (const label of input.labels) {
      if (typeof label === "string") {
        labels.push(label);
      } else if (label !== null && typeof label === "object" && typeof label.name === "string") {
        labels.push(label.name);
      }
    }
  }
  return { explicit, labels };
}

function matchesFor(signal) {
  return Object.values(ROUTING_TEMPLATES).filter((entry) => entry.ticketTypes.includes(signal)).map((entry) => entry.id);
}

// Resolves ticket-type signals available at dispatch time (a classification
// enum and/or GitHub labels, optionally objects with a name) to exactly one
// frozen template. Unknown or ambiguous signals fail closed: routing never
// guesses a heavier chain than the ticket metadata proves.
// Explicit type fields (classification/type/ticketType/wayfinderType, or a bare
// string) are type claims: an unknown one fails closed even beside a known
// label. Labels are a mixed bag (status:, wayfinder:task, ...), so unknown
// labels are ignored and only label/template conflicts are ambiguous.
export function resolveRouting(input) {
  const normalize = (signal) => signal.trim().toLowerCase();
  const { explicit, labels } = collectSignals(input);
  const explicitSignals = explicit.map(normalize).filter(Boolean);
  const labelSignals = labels.map(normalize).filter(Boolean);
  const matched = new Set();
  for (const signal of explicitSignals) {
    const ids = matchesFor(signal);
    if (ids.length === 0) {
      throw new RoutingResolutionError(
        "ROUTING_UNKNOWN_TYPE",
        `unknown ticket type signal: ${signal}`,
      );
    }
    for (const id of ids) {
      matched.add(id);
    }
  }
  for (const signal of labelSignals) {
    for (const id of matchesFor(signal)) {
      matched.add(id);
    }
  }
  const signals = [...explicitSignals, ...labelSignals];
  if (matched.size === 1) {
    return ROUTING_TEMPLATES[[...matched][0]];
  }
  if (matched.size > 1) {
    throw new RoutingResolutionError(
      "ROUTING_AMBIGUOUS_TYPE",
      `ambiguous ticket type signals [${signals.join(", ")}] match templates: ${[...matched].sort().join(", ")}`,
    );
  }
  throw new RoutingResolutionError(
    "ROUTING_UNKNOWN_TYPE",
    `no routing template matches ticket type signals: [${signals.join(", ")}]`,
  );
}
