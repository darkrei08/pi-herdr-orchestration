#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { optionValue, printLine, syncSources, writeAtomic } from "./flow-sources-lib.mjs";

const root = join(import.meta.dirname, "..");
const poolPath = process.env.FLOW_SOURCES_FILE ?? join(root, "scripts", "flow-sources.json");
const defaultSnapshot = join(tmpdir(), "pi-herdr-orchestration", "flow-sources-snapshot.json");

let pool;
try {
  pool = JSON.parse(readFileSync(poolPath, "utf8"));
} catch (error) {
  console.error(`Unable to read source pool: ${error.message}`);
  process.exit(1);
}

const output = optionValue(process.argv.slice(2), "--output") ?? process.env.FLOW_SOURCES_SNAPSHOT ?? defaultSnapshot;
const snapshot = await syncSources({ pool });
writeAtomic(output, `${JSON.stringify(snapshot, null, 2)}\n`);

const counts = { ok: 0, skipped: 0, disabled: 0, failed: 0 };
for (const source of snapshot.sources) counts[source.status] = (counts[source.status] ?? 0) + 1;
printLine(`Source sync snapshot: ${output}`);
printLine(`Sources: ${snapshot.sources.length} total, ${counts.ok} fetched, ${counts.skipped} skipped, ${counts.disabled} disabled, ${counts.failed} failed`);
for (const source of snapshot.sources.filter((entry) => entry.status === "skipped" || entry.status === "failed")) {
  printLine(`- ${source.id}: ${source.status} (${source.reason})`);
}
if (counts.failed) process.exitCode = 1;
