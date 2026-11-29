#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { option } from "./cli-options.mjs";

export const MAX_CONTEXT_TOKENS = 300_000;
export const TARGET_TRIGGER_TOKENS = 276_000;
export const MIN_TRIGGER_TOKENS = 256_000;
export const MINIMUM_RESERVE_TOKENS = 16_384;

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
  const reserveFloor = Number(config?.minimumReserveTokens ?? MINIMUM_RESERVE_TOKENS);
  const exceptions = config?.exceptions ?? {};
  const overrides = settings?.compaction?.modelOverrides ?? {};
  const provider = settings?.defaultProvider;
  const defaultModel = provider && settings?.defaultModel
    ? (settings.defaultModel.includes("/") ? settings.defaultModel : `${provider}/${settings.defaultModel}`)
    : null;
  const aliasModels = Object.values(rolesSettings?.modelAliases ?? {})
    .map(physicalModel)
    .filter(Boolean);
  if (!Number.isFinite(max) || max <= 0) issues.push("invalid maxContextTokens");
  if (!Number.isFinite(target) || target > max) issues.push("target trigger exceeds policy ceiling");
  if (!Number.isFinite(min) || min > target) issues.push("minimum trigger exceeds target trigger");
  if (!Number.isFinite(reserveFloor) || reserveFloor < 0) issues.push("invalid minimumReserveTokens");

  const requiredModels = new Set([
    ...(Array.isArray(settings?.enabledModels) ? settings.enabledModels : []),
    ...(defaultModel ? [defaultModel] : []),
    ...aliasModels,
    ...Object.keys(config?.modelWindows ?? {}),
    ...Object.keys(exceptions),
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
    if (!Number.isFinite(reserve) || reserve < reserveFloor) {
      issues.push(`${model}: reserveTokens must be finite and at least ${reserveFloor}`);
      continue;
    }
    const trigger = window - reserve;
    triggers[model] = trigger;
    windows[model] = { providerWindow: window, reserveTokens: reserve, trigger };
    if (trigger > max) issues.push(`${model}: trigger ${trigger} exceeds ${max}`);
    if (trigger > window) issues.push(`${model}: trigger ${trigger} exceeds provider window ${window}`);

    const exception = Object.hasOwn(exceptions, model) ? exceptions[model] : null;
    if (window >= target) {
      if (exception) issues.push(`${model}: exception is not valid for provider window ${window}`);
      if (trigger < min) issues.push(`${model}: trigger ${trigger} is below ${min}`);
      if (trigger !== target) issues.push(`${model}: trigger ${trigger} differs from target ${target}`);
    } else {
      if (!exception) {
        issues.push(`${model}: missing documented exception for provider window ${window}`);
        continue;
      }
      const allowed = Number(exception.maxTriggerTokens);
      if (!Number.isFinite(allowed) || allowed < 0) {
        issues.push(`${model}: invalid exception maximum`);
        continue;
      }
      if (allowed > window) issues.push(`${model}: exception maximum ${allowed} exceeds provider window ${window}`);
      if (trigger !== allowed) issues.push(`${model}: trigger ${trigger} differs from exception maximum ${allowed}`);
    }
  }
  return {
    ok: issues.length === 0,
    issues,
    scope,
    policyCeiling: max,
    targetTrigger: target,
    reserveFloor,
    exceptionModels: Object.keys(exceptions).sort(),
    requiredModels: [...requiredModels].sort(),
    triggers,
    windows,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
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
