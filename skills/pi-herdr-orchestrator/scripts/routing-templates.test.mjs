import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  MAX_AGENT_LAUNCH_BUDGET_HARD,
  MAX_DEPTH_CAP,
  ROUTING_TEMPLATE_IDS,
  ROUTING_TEMPLATES,
  RoutingResolutionError,
  resolveRouting,
} from "./routing-templates.mjs";

test("every template id is resolvable from its classification or a ticket-type label", () => {
  assert.deepEqual(ROUTING_TEMPLATE_IDS, [
    "bug",
    "feature",
    "research",
    "architecture",
    "security",
    "refactor",
    "docs",
    "upstream",
    "release",
  ]);

  for (const id of ROUTING_TEMPLATE_IDS) {
    assert.equal(resolveRouting({ classification: id }).id, id, id);
    assert.equal(resolveRouting(id.toUpperCase()).id, id, id);
    for (const ticketType of ROUTING_TEMPLATES[id].ticketTypes) {
      assert.equal(resolveRouting({ labels: [ticketType] }).id, id, `${id} via ${ticketType}`);
    }
  }
});

test("a narrow docs fix routes to a single developer with provider review only", () => {
  const resolved = resolveRouting({ labels: ["documentation", "wayfinder:task"] });

  assert.equal(resolved.id, "docs");
  assert.equal(resolved.roleChain.length, 1);
  assert.deepEqual(resolved.roleChain, [{ role: "developer" }]);
  assert.equal(resolved.reviewMode, "provider");
  assert.equal(resolved.expectedAgentLaunches, 1);
});

test("conditional roles carry their trigger and expected launches count only required roles", () => {
  for (const entry of Object.values(ROUTING_TEMPLATES)) {
    const required = entry.roleChain.filter((step) => !step.conditional);
    assert.equal(entry.expectedAgentLaunches, required.length, entry.id);
    for (const step of entry.roleChain) {
      if (step.conditional) {
        assert.equal(typeof step.trigger, "string", entry.id);
        assert.notEqual(step.trigger.trim(), "", entry.id);
      }
    }
  }

  const bug = resolveRouting({ classification: "bug" });
  assert.deepEqual(bug.roleChain.map((step) => step.role), ["debugger", "developer", "reviewer", "verifier"]);
  assert.equal(bug.roleChain.at(-1).conditional, true);
});

test("all templates respect the ADR-001 depth cap and the stated launch-budget ceiling", () => {
  assert.equal(MAX_DEPTH_CAP, 2);
  assert.equal(MAX_AGENT_LAUNCH_BUDGET_HARD, 6);

  for (const entry of Object.values(ROUTING_TEMPLATES)) {
    assert.ok(entry.maxDepth >= 1 && entry.maxDepth <= MAX_DEPTH_CAP, entry.id);
    assert.ok(entry.maxConcurrentAgents >= 1, entry.id);
    const { soft, hard } = entry.agentLaunchBudget;
    assert.ok(soft >= entry.expectedAgentLaunches, entry.id);
    assert.ok(soft <= hard, entry.id);
    assert.ok(hard <= MAX_AGENT_LAUNCH_BUDGET_HARD, entry.id);
    assert.ok(hard >= entry.roleChain.length, `${entry.id} hard budget covers conditional roles`);
    const required = entry.roleChain.filter((step) => !step.conditional).length;
    const conditional = entry.roleChain.length - required;
    assert.equal(hard, required + conditional + 1, `${entry.id} hard budget follows the header formula`);
    assert.ok(hard <= Math.min(MAX_AGENT_LAUNCH_BUDGET_HARD, required + conditional + 1), entry.id);
  }
});

test("no template names a physical model or allows paid overflow", () => {
  for (const entry of Object.values(ROUTING_TEMPLATES)) {
    assert.deepEqual(entry.modelPolicy, { mode: "alias-or-capability", paidOverflow: "never" }, entry.id);
    assert.deepEqual(Object.keys(entry.modelPolicy).sort(), ["mode", "paidOverflow"], entry.id);
  }

  const source = readFileSync(new URL("./routing-templates.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(source, /(?:gpt|claude|gemini|llama)[-\w.]*\d/i);
  assert.doesNotMatch(source, /paidOverflow:\s*"(?!never")/);
});

test("resolution is deterministic and the catalog is frozen", () => {
  const input = { labels: ["type:feature", "status:approved"] };

  assert.deepEqual(resolveRouting(input), resolveRouting(input));
  assert.deepEqual(resolveRouting(input), ROUTING_TEMPLATES.feature);
  assert.ok(Object.isFrozen(ROUTING_TEMPLATES));
  assert.ok(Object.isFrozen(ROUTING_TEMPLATES.feature));
  assert.ok(Object.isFrozen(ROUTING_TEMPLATES.feature.roleChain));
  assert.ok(Object.isFrozen(ROUTING_TEMPLATES.feature.agentLaunchBudget));
  assert.throws(() => {
    ROUTING_TEMPLATES.feature.maxDepth = 3;
  }, TypeError);
  assert.throws(() => {
    ROUTING_TEMPLATES.feature.roleChain.push({ role: "oracle" });
  }, TypeError);
});

test("unknown or missing ticket type fails closed with a typed error", () => {
  const inputs = [
    undefined,
    null,
    {},
    { labels: [] },
    { labels: ["wayfinder:task", "status:approved"] },
    { classification: "chore" },
    "",
  ];

  for (const input of inputs) {
    assert.throws(
      () => resolveRouting(input),
      (error) => error instanceof RoutingResolutionError && error.code === "ROUTING_UNKNOWN_TYPE",
      JSON.stringify(input),
    );
  }
});

test("conflicting ticket-type signals fail closed instead of guessing a chain", () => {
  assert.throws(
    () => resolveRouting({ classification: "bug", labels: ["type:feature"] }),
    (error) => error instanceof RoutingResolutionError && error.code === "ROUTING_AMBIGUOUS_TYPE",
  );
  assert.throws(
    () => resolveRouting({ labels: [{ name: "bug" }, { name: "documentation" }] }),
    (error) => error instanceof RoutingResolutionError && error.code === "ROUTING_AMBIGUOUS_TYPE",
  );
});

test("an unknown explicit type signal fails closed even beside a known label", () => {
  for (const input of [
    { classification: "bug", ticketType: "chore" },
    { classification: "chore", labels: ["bug"] },
  ]) {
    assert.throws(
      () => resolveRouting(input),
      (error) => error instanceof RoutingResolutionError && error.code === "ROUTING_UNKNOWN_TYPE",
      JSON.stringify(input),
    );
  }
  assert.equal(resolveRouting({ classification: "bug", labels: ["status:approved"] }).id, "bug");
});

test("non-type labels alongside one type signal do not change the route", () => {
  assert.equal(resolveRouting({ labels: ["bug", "needs-triage"] }).id, "bug");
  assert.deepEqual(
    resolveRouting(["security", "ready-for-agent"]),
    resolveRouting({ type: "Possible security concern" }),
  );
  assert.equal(resolveRouting([{ name: "type:bug" }]).id, "bug");
});
