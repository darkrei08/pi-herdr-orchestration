#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { option } from "./cli-options.mjs";

export const MAX_CONTEXT_TOKENS = 300_000;
export const TARGET_TRIGGER_TOKENS = 276_000;
export const MIN_TRIGGER_TOKENS = 256_000;

function physicalModel(reference) {
  if (typeof reference !== "string") return null;
  const lastColon = reference.lastIndexOf(":");
  return lastColon === -1 || reference.slice(lastColon + 1).includes("/") ? reference : reference.slice(0, lastColon);
}

export function evaluateContextWindow(settings, config, rolesSettings = {}) {
  const issues = [];
  const scope = Array.isArray(config?.scope) ? config.scope : [];
  if (!scope.includes("orchestrator") || !scope.includes("child")) {
    issues.push("scope must cover orchestrator and child");
  }

  const max = Number(config?.maxContextTokens ?? MAX_CONTEXT_TOKENS);
  const min = Number(config?.minimumTriggerTokens ?? MIN_TRIGGER_TOKENS);
  const target = Number(config?.targetTriggerTokens ?? TARGET_TRIGGER_TOKENS);
  const overrides = settings?.compaction?.modelOverrides ?? {};
  const provider = settings?.defaultProvider;
  const defaultModel = provider && settings?.defaultModel
    ? (settings.defaultModel.includes("/") ? settings.defaultModel : `${provider}/${settings.defaultModel}`)
    : null;
  const aliasModels = Object.values(rolesSettings?.modelAliases ?? {})
    .map(physicalModel)
    .filter(Boolean);
  const requiredModels = new Set([
    ...(Array.isArray(settings?.enabledModels) ? settings.enabledModels : []),
    ...(defaultModel ? [defaultModel] : []),
    ...aliasModels,
    ...Object.keys(config?.modelWindows ?? {}),
    ...Object.keys(overrides),
  ]);
  const triggers = {};
  const windows = {};
  for (const model of requiredModels) {
    const window = Number(config?.modelWindows?.[model]);
    if (!Number.isFinite(window)) {
      issues.push(`${model}: missing contextWindow in policy config`);
      continue;
    }
    if (!Object.hasOwn(overrides, model)) {
      issues.push(`${model}: missing exact compaction override`);
      continue;
    }
    const reserve = Number(overrides[model]?.reserveTokens);
    if (!Number.isFinite(reserve)) {
      issues.push(`${model}: invalid reserveTokens`);
      continue;
    }
    const trigger = window - reserve;
    triggers[model] = trigger;
    windows[model] = { providerWindow: window, reserveTokens: reserve, trigger };
    if (trigger > max) issues.push(`${model}: trigger ${trigger} exceeds ${max}`);
    if (window > max && trigger < min) issues.push(`${model}: trigger ${trigger} is below ${min}`);
    if (window > max && trigger !== target) issues.push(`${model}: trigger ${trigger} differs from target ${target}`);
  }
  return {
    ok: issues.length === 0,
    issues,
    scope,
    policyCeiling: max,
    requiredModels: [...requiredModels].sort(),
    triggers,
    windows,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const configPath = resolve(option("config", join(process.cwd(), "config", "context-window.json")));
  const settingsPath = resolve(option("settings", join(homedir(), ".pi", "agent", "settings.json")));
  const rolesSettingsPath = resolve(option("roles-settings", join(homedir(), ".pi", "agent", "pi-ext-roles", "settings.json")));
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  const rolesSettings = existsSync(rolesSettingsPath) ? JSON.parse(readFileSync(rolesSettingsPath, "utf8")) : {};
  const result = evaluateContextWindow(settings, config, rolesSettings);
  process.stdout.write(`${JSON.stringify({ configPath, settingsPath, rolesSettingsPath, ...result }, null, 2)}\n`);
  process.exitCode = result.ok ? 0 : 1;
}
