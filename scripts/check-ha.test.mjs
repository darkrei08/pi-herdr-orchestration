import assert from "node:assert/strict";
import { test } from "node:test";
import {
  REQUIRED_GROUPS,
  inspectHaStatus,
  parseArguments,
  simulateQuotaFailover,
} from "./check-ha.mjs";

const status = {
  activeGroup: "development",
  groups: Object.fromEntries(REQUIRED_GROUPS.map((name) => [name, [`provider/${name}-primary`, `provider/${name}-fallback`]])),
};

test("validates local HA groups and simulates the next route after quota failure", () => {
  const report = inspectHaStatus(status);
  assert.equal(report.status, "PASS");
  assert.equal(report.fallback.status, "PASS");
  assert.deepEqual(report.fallback.examples[0], {
    group: "development",
    failed: "provider/development-primary",
    next: "provider/development-fallback",
  });
});

test("fails closed when a required group has no fallback", () => {
  const broken = structuredClone(status);
  broken.groups.reviewer = ["provider/reviewer-primary"];
  const report = inspectHaStatus(broken);
  assert.equal(report.status, "BLOCKED");
  assert.match(report.findings[0], /reviewer/);
});

test("keeps provider inference explicitly not run", () => {
  const report = inspectHaStatus(status);
  assert.equal(report.providerProbe.status, "NOT RUN");
  assert.match(report.providerProbe.reason, /provider/i);
});

test("parses fixture and command arguments without accepting arbitrary commands", () => {
  assert.deepEqual(parseArguments(["--json", "--fixture", "fixture.json"]), {
    json: true,
    fixture: "fixture.json",
  });
  assert.throws(() => parseArguments(["--command", "curl"]), /unknown option/);
});

test("simulates quota failure without calling a provider", () => {
  assert.deepEqual(simulateQuotaFailover(["a", "b", "c"], 1), {
    failed: "a",
    next: "b",
    attempted: ["a", "b"],
    status: "PASS",
  });
});
