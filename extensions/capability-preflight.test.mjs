import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";
import registerCapabilityPreflight from "./capability-preflight.mjs";

test("capability preflight resolves the shared registry fallback from a source checkout", async () => {
  const registrations = [];
  let importedUrl;
  const registryPath = "/home/pi/.pi/agent/npm/node_modules/pi-extensible-workflows/registry.js";

  await registerCapabilityPreflight({
    resolve: () => {
      throw Object.assign(new Error("missing local dependency"), { code: "ERR_MODULE_NOT_FOUND" });
    },
    require: {
      resolve: (specifier) => {
        assert.equal(specifier, "pi-extensible-workflows/registry");
        return registryPath;
      },
    },
    exists: () => false,
    localForks: [],
    home: "/home/pi",
    importModule: async (url) => {
      importedUrl = url;
      return {
        loadingRegistry: () => ({ frozen: false }),
        registerWorkflowExtension: (registration) => registrations.push(registration),
      };
    },
  });

  assert.equal(importedUrl, pathToFileURL(registryPath).href);
  assert.equal(registrations.length, 1);
  assert.equal(registrations[0].headline, "Pi Herdr capability preflight");
});
