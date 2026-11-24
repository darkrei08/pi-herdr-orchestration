import { readFileSync } from "node:fs";
import { resolveRegistryUrl } from "./workflow-autostart.mjs";
import { assertLiveAgentCapabilities } from "../skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs";

export default async function registerCapabilityPreflight(options = {}) {
  const registryUrl = options.registryUrl ?? await resolveRegistryUrl(options);
  if (!registryUrl) return;
  const importModule = options.importModule ?? ((url) => import(url));
  const registry = await importModule(registryUrl);
  if (registry.loadingRegistry().frozen) return;
  const readPackage = options.readPackage ?? (() => readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const manifest = JSON.parse(readPackage());
  registry.registerWorkflowExtension({
    version: manifest.version,
    headline: "Pi Herdr capability preflight",
    source: import.meta.url,
    agentPreparationHooks: {
      capabilityPreflight: {
        priority: Number.MAX_SAFE_INTEGER,
        prepare(configuration, context) {
          assertLiveAgentCapabilities({
            configuration,
            context,
            roleHookAvailable: registry.loadingRegistry().agentPreparationHooks().some((hook) => hook.name === "roles"),
          });
        },
      },
    },
  });
}
