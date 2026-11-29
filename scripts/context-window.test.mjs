import assert from "node:assert/strict";
import test from "node:test";
import { evaluateContextWindow, MAX_CONTEXT_TOKENS, TARGET_TRIGGER_TOKENS } from "./check-context-window.mjs";

const config = {
  maxContextTokens: MAX_CONTEXT_TOKENS,
  targetTriggerTokens: TARGET_TRIGGER_TOKENS,
  minimumTriggerTokens: 256_000,
  scope: ["orchestrator", "child"],
  modelWindows: {
    "cliproxyapi/beam-free": 1_048_576,
    "cliproxyapi/gpt-6.1-sol": 500_000,
  },
};

test("accepts parent and child overrides that compact at 276000 tokens", () => {
  const settings = {
    compaction: {
      enabled: true,
      reserveTokens: 16_384,
      modelOverrides: {
        "cliproxyapi/beam-free": { reserveTokens: 772_576 },
        "cliproxyapi/gpt-6.1-sol": { reserveTokens: 224_000 },
      },
    },
  };
  const result = evaluateContextWindow(settings, config);
  assert.equal(result.ok, true);
  assert.deepEqual(result.triggers, {
    "cliproxyapi/beam-free": 276_000,
    "cliproxyapi/gpt-6.1-sol": 276_000,
  });
  assert.deepEqual(result.scope, ["orchestrator", "child"]);
});

test("fails when a default or enabled physical model has no exact override", () => {
  const extendedConfig = {
    ...config,
    modelWindows: {
      ...config.modelWindows,
      "cliproxyapi/gpt-5.6-luna": 272_000,
      "cliproxyapi/gemini-4-hydrogen-xhigh": 1_048_576,
    },
  };
  const settings = {
    defaultProvider: "cliproxyapi",
    defaultModel: "gpt-5.6-luna",
    enabledModels: ["cliproxyapi/gemini-4-hydrogen-xhigh"],
    compaction: { modelOverrides: {} },
  };
  const result = evaluateContextWindow(settings, extendedConfig);
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /cliproxyapi\/gpt-5\.6-luna: missing exact compaction override/);
  assert.match(result.issues.join(" "), /cliproxyapi\/gemini-4-hydrogen-xhigh: missing exact compaction override/);
});

test("fails when an active alias physical model has no exact override", () => {
  const aliasConfig = {
    ...config,
    modelWindows: {
      "opencode-go/deepseek-v4.1-flash": 1_000_000,
    },
  };
  const rolesSettings = {
    modelAliases: {
      "developer-model": "opencode-go/deepseek-v4.1-flash:high",
    },
  };
  const settings = { compaction: { modelOverrides: {} } };
  const missing = evaluateContextWindow(settings, aliasConfig, rolesSettings);
  assert.equal(missing.ok, false);
  assert.match(missing.issues.join(" "), /opencode-go\/deepseek-v4\.1-flash: missing exact compaction override/);

  const covered = evaluateContextWindow({
    compaction: {
      modelOverrides: {
        "opencode-go/deepseek-v4.1-flash": { reserveTokens: 724_000 },
      },
    },
  }, aliasConfig, rolesSettings);
  assert.equal(covered.ok, true, covered.issues.join(" "));
  assert.equal(covered.triggers["opencode-go/deepseek-v4.1-flash"], 276_000);
});

test("rejects an override that lets context grow beyond 300000 tokens", () => {
  const settings = {
    compaction: {
      modelOverrides: {
        "cliproxyapi/beam-free": { reserveTokens: 724_000 },
      },
    },
  };
  const result = evaluateContextWindow(settings, config);
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /324576 exceeds 300000/);
});

test("rejects a config that does not cover both orchestrator and child scope", () => {
  const settings = { compaction: { modelOverrides: {} } };
  const result = evaluateContextWindow(settings, { ...config, scope: ["orchestrator"] });
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /scope must cover orchestrator and child/);
});

test("applies 276000 to the orchestrator default and child alias with exact keys", () => {
  const rolesSettings = {
    modelAliases: {
      "developer-model": "cliproxyapi/gpt-6.1-sol:high",
    },
  };
  const settings = {
    defaultProvider: "cliproxyapi",
    defaultModel: "beam-free",
    enabledModels: ["cliproxyapi/beam-free", "cliproxyapi/gpt-6.1-sol"],
    compaction: {
      modelOverrides: {
        "cliproxyapi/beam-free": { reserveTokens: 772_576 },
        "cliproxyapi/gpt-6.1-sol": { reserveTokens: 224_000 },
      },
    },
  };
  const result = evaluateContextWindow(settings, config, rolesSettings);
  assert.equal(result.ok, true, result.issues.join(" "));
  assert.deepEqual(result.scope, ["orchestrator", "child"]);
  assert.equal(result.triggers["cliproxyapi/beam-free"], 276_000);
  assert.equal(result.triggers["cliproxyapi/gpt-6.1-sol"], 276_000);
});

test("accepts documented small-window exception maximums", () => {
  const exceptionConfig = {
    ...config,
    modelWindows: {
      "cliproxyapi/gpt-5.6-luna": 272_000,
      "cliproxyapi/go/iceman-contributor-free": 262_144,
    },
    exceptions: {
      "cliproxyapi/gpt-5.6-luna": { maxTriggerTokens: 255_616, reason: "below target" },
      "cliproxyapi/go/iceman-contributor-free": { maxTriggerTokens: 245_760, reason: "below target" },
    },
  };
  const settings = {
    compaction: {
      modelOverrides: {
        "cliproxyapi/gpt-5.6-luna": { reserveTokens: 16_384 },
        "cliproxyapi/go/iceman-contributor-free": { reserveTokens: 16_384 },
      },
    },
  };
  const result = evaluateContextWindow(settings, exceptionConfig);
  assert.equal(result.ok, true, result.issues.join(" "));
  assert.equal(result.triggers["cliproxyapi/gpt-5.6-luna"], 255_616);
  assert.equal(result.triggers["cliproxyapi/go/iceman-contributor-free"], 245_760);
  assert.deepEqual(result.exceptionModels, [
    "cliproxyapi/go/iceman-contributor-free",
    "cliproxyapi/gpt-5.6-luna",
  ]);
});

test("rejects a small window without a documented exception", () => {
  const smallConfig = {
    ...config,
    modelWindows: { "cliproxyapi/gpt-5.6-luna": 272_000 },
  };
  const settings = {
    compaction: {
      modelOverrides: {
        "cliproxyapi/gpt-5.6-luna": { reserveTokens: 16_384 },
      },
    },
  };
  const result = evaluateContextWindow(settings, smallConfig);
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /missing documented exception for provider window 272000/);
});

test("rejects an exception for a model whose provider window reaches the target", () => {
  const invalidConfig = {
    ...config,
    exceptions: {
      "cliproxyapi/beam-free": { maxTriggerTokens: 255_616, reason: "not applicable" },
    },
  };
  const settings = {
    compaction: {
      modelOverrides: {
        "cliproxyapi/beam-free": { reserveTokens: 772_576 },
      },
    },
  };
  const result = evaluateContextWindow(settings, invalidConfig);
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /exception is not valid for provider window 1048576/);
});

test("rejects reserve below the documented minimum", () => {
  const settings = {
    compaction: {
      modelOverrides: {
        "cliproxyapi/beam-free": { reserveTokens: 0 },
      },
    },
  };
  const result = evaluateContextWindow(settings, config);
  assert.equal(result.ok, false);
  assert.match(result.issues.join(" "), /reserveTokens must be finite and at least 16384/);
});
