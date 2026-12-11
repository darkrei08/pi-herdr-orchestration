import { readFileSync } from "node:fs";
import { loadWorkflowRegistry } from "./capability-preflight.mjs";

// ORCH-05 E3 / F17: stamp the resolved role into the persisted
// PreparedAgentConfiguration settings namespace so the supervisor can later
// read role equality back from snapshot.json agentConfigurations (the
// reader extracts only this namespace's role). Priority 20 runs after the
// pi-ext-roles preparation hook (default priority 10), which throws on an
// unknown role, so a stamp lands only for a role that actually resolved.
// The stamp is written only when the roles hook is registered in the same
// registry; declared extension `source` is never trusted as provenance.
export async function registerRoleStamp(dependencies = {}) {
  const registry = await loadWorkflowRegistry(dependencies);
  if (!registry) return;
  if (registry.loadingRegistry().frozen) return;
  if (registry.loadingRegistry().agentPreparationHooks().some((hook) => hook.name === "herdrRoleStamp")) return;
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  registry.registerWorkflowExtension({
    version: manifest.version,
    headline: "Pi Herdr role stamp",
    source: import.meta.url,
    agentPreparationHooks: {
      herdrRoleStamp: {
        priority: 20,
        prepare(configuration, context) {
          const role = context?.options?.role;
          if (typeof role !== "string" || !role) return;
          const rolesHookActive = registry.loadingRegistry().agentPreparationHooks()
            .some((hook) => hook.name === "roles");
          if (!rolesHookActive) return;
          configuration.settings ??= {};
          configuration.settings["pi-herdr-orchestrator"] = { role };
        },
      },
    },
  });
}

export default registerRoleStamp;
