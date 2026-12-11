import assert from "node:assert/strict";
import test from "node:test";
import registerRoleStamp from "./role-stamp.mjs";

function fakeRegistry({ frozen = false, hooks = [{ name: "roles", priority: 10 }] } = {}) {
  const state = { entry: undefined, hooks };
  state.registry = {
    loadingRegistry: () => ({ frozen, agentPreparationHooks: () => state.hooks }),
    registerWorkflowExtension: (entry) => {
      state.entry = entry;
      for (const [name, hook] of Object.entries(entry.agentPreparationHooks)) {
        state.hooks = [...state.hooks, { name, priority: hook.priority ?? 10 }];
      }
    },
  };
  return state;
}

async function registeredStamp(state) {
  await registerRoleStamp({
    resolveModule: () => "file:///installed/pi-extensible-workflows/dist/src/index.js",
    importModule: async () => state.registry,
  });
  return state.entry?.agentPreparationHooks?.herdrRoleStamp;
}

test("role stamp hook registers after the roles hook (priority > default 10) and stamps the resolved role into settings", async () => {
  const state = fakeRegistry();
  const hook = await registeredStamp(state);
  assert.ok(hook);
  assert.ok(hook.priority > 10);
  const configuration = { settings: { herdr: {} } };
  hook.prepare(configuration, { options: { role: "developer" } });
  assert.deepEqual(configuration.settings["pi-herdr-orchestrator"], { role: "developer" });
  assert.deepEqual(configuration.settings.herdr, {});
});

test("role stamp hook does not stamp when the roles hook is absent or no role is declared", async () => {
  const noRoles = fakeRegistry({ hooks: [] });
  const hookWithoutRoles = await registeredStamp(noRoles);
  const a = { settings: {} };
  hookWithoutRoles.prepare(a, { options: { role: "developer" } });
  assert.deepEqual(a.settings, {});

  const state = fakeRegistry();
  const hook = await registeredStamp(state);
  const b = { settings: {} };
  hook.prepare(b, { options: {} });
  assert.deepEqual(b.settings, {});
});

test("role stamp hook registers nothing when the registry is frozen or the hook is already registered", async () => {
  const frozen = fakeRegistry({ frozen: true });
  assert.equal(await registeredStamp(frozen), undefined);
  assert.equal(frozen.entry, undefined);

  const dupe = fakeRegistry({ hooks: [{ name: "roles" }, { name: "herdrRoleStamp" }] });
  assert.equal(await registeredStamp(dupe), undefined);
  assert.equal(dupe.entry, undefined);
});
