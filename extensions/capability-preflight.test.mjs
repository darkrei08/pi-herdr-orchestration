import assert from "node:assert/strict";
import test from "node:test";
import registerCapabilityPreflight from "./capability-preflight.mjs";

test("capability preflight uses the local registry fallback and registers a hook", async () => {
  const registrations = [];
  const attempted = [];
  const warnings = [];
  await registerCapabilityPreflight({
    candidateUrls: ["file:///missing-registry.js", "file:///local-registry.js"],
    importModule: async (url) => {
      attempted.push(url);
      if (url.includes("missing")) throw new Error("Cannot find package");
      return {
        loadingRegistry: () => ({ frozen: false, agentPreparationHooks: () => [{ name: "roles" }] }),
        registerWorkflowExtension: (value) => registrations.push(value),
      };
    },
    readPackage: () => '{"version":"1.5.0"}',
    warn: (message) => warnings.push(message),
  });
  assert.deepEqual(attempted, ["file:///missing-registry.js", "file:///local-registry.js"]);
  assert.equal(registrations.length, 1);
  assert.equal(warnings.length, 0);
  assert.equal(registrations[0].agentPreparationHooks.capabilityPreflight.priority, Number.MAX_SAFE_INTEGER);
});

test("capability preflight warns only when no registry candidate loads", async () => {
  const warnings = [];
  await registerCapabilityPreflight({
    candidateUrls: ["file:///missing-registry.js"],
    importModule: async () => { throw new Error("missing"); },
    warn: (message) => warnings.push(message),
  });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /registry unavailable/);
});
