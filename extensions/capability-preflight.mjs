import { readFileSync } from "node:fs";
import { registryCandidates } from "./workflow-autostart.mjs";
import { assertLiveAgentCapabilities } from "../skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs";

export default async function registerCapabilityPreflight(options = {}) {
  const warn = options.warn ?? ((message) => process.emitWarning(`[HERDR_PREFLIGHT] ${message}`));
  const candidateWarnings = [];
  const candidates = options.candidateUrls ?? registryCandidates({ ...options, warn: (message) => candidateWarnings.push(message) });
  const importModule = options.importModule ?? ((url) => import(url));
  let registry;
  for (const candidate of candidates) {
    try {
      registry = await importModule(candidate);
      break;
    } catch {
      // Try the next locally resolvable registry candidate.
    }
  }
  if (!registry) {
    for (const message of candidateWarnings) warn(message);
    warn("registry unavailable; capability preflight hook was not registered");
    return;
  }
  const loading = registry.loadingRegistry?.();
  if (!loading || loading.frozen) return;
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
            roleHookAvailable: loading.agentPreparationHooks().some((hook) => hook.name === "roles"),
          });
        },
      },
    },
  });
}
