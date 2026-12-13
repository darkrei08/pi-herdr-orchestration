#!/usr/bin/env node
import { pathToFileURL } from "node:url";

export const RUNTIME_PROBE_SCHEMA = "runtime-probe/1";

export function probeRuntime({ now } = {}) {
  const instant = now === undefined ? new Date() : now instanceof Date ? now : new Date(now);
  return {
    schema: RUNTIME_PROBE_SCHEMA,
    generatedAt: instant.toISOString(),
    nodeVersionKnown: typeof process.version === "string" && process.version.startsWith("v"),
    platform: process.platform,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(probeRuntime()));
}
