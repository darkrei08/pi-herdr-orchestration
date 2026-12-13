import { readFileSync } from "node:fs";
import { assertLiveAgentCapabilities, assertManagedPiRuntime, assertWorktreeOption, resolveManagedPiRuntime } from "../skills/pi-herdr-orchestrator/scripts/capability-preflight.mjs";

const REGISTRY_SPECIFIER = "pi-extensible-workflows/registry";

function isModuleNotFound(error) {
  return Boolean(error) && typeof error === "object" && "code" in error && error.code === "ERR_MODULE_NOT_FOUND";
}

// The workflow registry is an optional host package. It is absent when the operator
// filters pi-extensible-workflows, and it can be present yet unloadable when its own
// host imports do not resolve from this extension root. Both cases skip the hook.
export async function loadWorkflowRegistry({
  resolveModule = (specifier) => import.meta.resolve(specifier),
  importModule = (url) => import(url),
} = {}) {
  let registryUrl;
  try {
    registryUrl = resolveModule(REGISTRY_SPECIFIER);
  } catch (error) {
    if (isModuleNotFound(error)) return null;
    throw error;
  }
  try {
    return await importModule(registryUrl);
  } catch (error) {
    if (isModuleNotFound(error)) return null;
    throw error;
  }
}

export default async function registerCapabilityPreflight(dependencies = {}) {
  const registry = await loadWorkflowRegistry(dependencies);
  if (!registry) return;
  if (registry.loadingRegistry().frozen) return;
  // A global and a project install both load this file; the second copy must not
  // register the same hook name, which the registry rejects.
  if (registry.loadingRegistry().agentPreparationHooks().some((hook) => hook.name === "capabilityPreflight")) return;
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  registry.registerWorkflowExtension({
    version: manifest.version,
    headline: "Pi Herdr capability preflight",
    source: import.meta.url,
    agentPreparationHooks: {
      capabilityPreflight: {
        priority: Number.MAX_SAFE_INTEGER,
        prepare(configuration, context) {
          // A `worktree` agent option is ignored by the runtime, so two "isolated"
          // children would silently share the caller checkout. Reject before launch.
          assertWorktreeOption(context.options);
          assertLiveAgentCapabilities({
            configuration,
            context,
            roleHookAvailable: registry.loadingRegistry().agentPreparationHooks().some((hook) => hook.name === "roles"),
          });
          // The PEW context exposes no piRuntime, so resolve the managed runtime
          // independently: a pruned entrypoint captured by a stale parent must fail
          // here, before launch, instead of dying inside the child pane (#338).
          const managedRuntime = dependencies.managedPiRuntime ?? resolveManagedPiRuntime({ resolveModule: dependencies.resolvePiModule });
          assertManagedPiRuntime(managedRuntime);
        },
      },
    },
  });
}
