#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

export const REQUIRED_GROUPS = Object.freeze([
  "development",
  "fast",
  "research",
  "summary",
  "testing",
  "reviewer",
  "scout",
]);

export function parseArguments(argv) {
  let json = false;
  let fixture;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--json") {
      json = true;
      continue;
    }
    if (arg === "--fixture") {
      fixture = argv[index + 1];
      if (!fixture) throw new Error("--fixture requires a path");
      index += 1;
      continue;
    }
    throw new Error(`unknown option: ${arg}`);
  }
  return { json, fixture };
}

export function simulateQuotaFailover(models, failures = 1) {
  if (!Array.isArray(models) || models.length < failures + 1 || failures < 1) {
    return { status: "BLOCKED", attempted: [], failed: null, next: null };
  }
  const attempted = models.slice(0, failures + 1);
  return {
    failed: attempted[0],
    next: attempted.at(-1),
    attempted,
    status: "PASS",
  };
}

export function inspectHaStatus(status, requiredGroups = REQUIRED_GROUPS) {
  const findings = [];
  const groups = status && typeof status.groups === "object" && status.groups !== null ? status.groups : {};
  const fallbackExamples = [];
  for (const name of requiredGroups) {
    const models = groups[name];
    if (!Array.isArray(models) || models.length < 2) {
      findings.push(`${name} must expose at least one fallback model`);
      continue;
    }
    if (models.some((model) => typeof model !== "string" || model.length === 0)) {
      findings.push(`${name} contains an invalid model route`);
      continue;
    }
    if (new Set(models).size !== models.length) findings.push(`${name} contains duplicate model routes`);
    const simulation = simulateQuotaFailover(models);
    if (simulation.status !== "PASS") findings.push(`${name} cannot select a next model after quota failure`);
    else fallbackExamples.push({ group: name, failed: simulation.failed, next: simulation.next });
  }
  return {
    schema: "pi-herdr-orchestrator/ha-check-v1",
    source: "local-pi-ha",
    activeGroup: status?.activeGroup ?? null,
    status: findings.length === 0 ? "PASS" : "BLOCKED",
    groups: requiredGroups.map((name) => ({ name, models: Array.isArray(groups[name]) ? groups[name] : [] })),
    fallback: {
      status: findings.length === 0 ? "PASS" : "BLOCKED",
      mode: "deterministic-local-simulation",
      examples: fallbackExamples,
    },
    providerProbe: {
      status: "NOT RUN",
      reason: "No provider request or quota-consuming inference is performed by this check.",
    },
    findings,
  };
}

function readStatus(fixture) {
  if (fixture) return JSON.parse(readFileSync(fixture, "utf8"));
  const result = spawnSync("pi-ha", ["--json", "status"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  if (result.error || result.status !== 0) return null;
  return JSON.parse(result.stdout);
}

function unavailableReport(reason) {
  return {
    schema: "pi-herdr-orchestrator/ha-check-v1",
    source: "local-pi-ha",
    status: "NOT RUN",
    groups: [],
    fallback: { status: "NOT RUN", mode: "deterministic-local-simulation", examples: [] },
    providerProbe: { status: "NOT RUN", reason },
    findings: [reason],
  };
}

export function main(argv = process.argv.slice(2)) {
  const options = parseArguments(argv);
  let report;
  try {
    const status = readStatus(options.fixture);
    report = status ? inspectHaStatus(status) : unavailableReport("pi-ha is not available in this local environment");
  } catch (error) {
    report = unavailableReport(`Unable to read local pi-ha status: ${error.message}`);
  }
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`HA status: ${report.status}`);
    console.log(`Fallback simulation: ${report.fallback.status}`);
    console.log(`Provider probe: ${report.providerProbe.status}`);
    for (const finding of report.findings) console.log(`- ${finding}`);
  }
  return report.status === "BLOCKED" ? 1 : 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.exitCode = main();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
