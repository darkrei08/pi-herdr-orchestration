import assert from "node:assert/strict";
import { test } from "node:test";
import { RUNTIME_PROBE_SCHEMA, probeRuntime } from "./runtime-probe.mjs";

const NOW = "2026-12-13T00:00:00.000Z";

test("schema constant value and injected fixed now returns exact generatedAt", () => {
  assert.equal(RUNTIME_PROBE_SCHEMA, "runtime-probe/1");
  assert.equal(probeRuntime({ now: new Date(NOW) }).generatedAt, NOW);
  assert.equal(probeRuntime({ now: NOW }).generatedAt, NOW);
});

test("shape and types of every field, defaulting to current time", () => {
  const probe = probeRuntime({ now: NOW });
  assert.deepEqual(Object.keys(probe), ["schema", "generatedAt", "nodeVersionKnown", "platform"]);
  assert.equal(probe.schema, RUNTIME_PROBE_SCHEMA);
  assert.equal(typeof probe.generatedAt, "string");
  assert.equal(Number.isFinite(Date.parse(probe.generatedAt)), true);
  assert.equal(typeof probe.nodeVersionKnown, "boolean");
  assert.equal(probe.nodeVersionKnown, typeof process.version === "string" && process.version.startsWith("v"));
  assert.equal(typeof probe.platform, "string");
  assert.equal(probe.platform, process.platform);

  const before = Date.now();
  const parsed = Date.parse(probeRuntime().generatedAt);
  assert.ok(parsed >= before && parsed <= Date.now());
});
