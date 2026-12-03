import assert from "node:assert/strict";
import test from "node:test";
import registerCapabilityPreflight, { loadWorkflowRegistry } from "./capability-preflight.mjs";

function moduleNotFound() {
  return Object.assign(
    new Error("Cannot find package '@earendil-works/pi-coding-agent' imported from pi-extensible-workflows/dist/src/settings.js"),
    { code: "ERR_MODULE_NOT_FOUND" },
  );
}

function fakeRegistry({ frozen = false, hooks = [{ name: "roles" }] } = {}) {
  const state = { entry: undefined };
  state.registry = {
    loadingRegistry: () => ({ frozen, agentPreparationHooks: () => hooks }),
    registerWorkflowExtension: (entry) => {
      state.entry = entry;
    },
  };
  return state;
}

test("skips the preflight when the registry specifier cannot be resolved", async () => {
  const registry = await loadWorkflowRegistry({
    resolveModule: () => {
      throw moduleNotFound();
    },
  });
  assert.equal(registry, null);
});

test("skips the preflight when the registry resolves but cannot be imported", async () => {
  // The installed host case: pi-extensible-workflows is present, its own host imports are not.
  const registry = await loadWorkflowRegistry({
    resolveModule: () => "file:///installed/pi-extensible-workflows/dist/src/index.js",
    importModule: async () => {
      throw moduleNotFound();
    },
  });
  assert.equal(registry, null);
});

test("propagates a failure that is not a missing module", async () => {
  await assert.rejects(
    loadWorkflowRegistry({
      resolveModule: () => "file:///installed/pi-extensible-workflows/dist/src/index.js",
      importModule: async () => {
        throw new Error("registry exploded");
      },
    }),
    /registry exploded/,
  );
});

test("registers the capability hook when the registry is available", async () => {
  const state = fakeRegistry();
  await registerCapabilityPreflight({
    resolveModule: () => "file:///installed/pi-extensible-workflows/dist/src/index.js",
    importModule: async () => state.registry,
  });
  assert.equal(state.entry.headline, "Pi Herdr capability preflight");
  assert.equal(state.entry.agentPreparationHooks.capabilityPreflight.priority, Number.MAX_SAFE_INTEGER);
});

test("registers nothing when the registry is frozen", async () => {
  const state = fakeRegistry({ frozen: true });
  await registerCapabilityPreflight({
    resolveModule: () => "file:///installed/pi-extensible-workflows/dist/src/index.js",
    importModule: async () => state.registry,
  });
  assert.equal(state.entry, undefined);
});

test("registers nothing when another install already registered the preflight hook", async () => {
  const state = fakeRegistry({ hooks: [{ name: "roles" }, { name: "capabilityPreflight" }] });
  await registerCapabilityPreflight({
    resolveModule: () => "file:///installed/pi-extensible-workflows/dist/src/index.js",
    importModule: async () => state.registry,
  });
  assert.equal(state.entry, undefined);
});
