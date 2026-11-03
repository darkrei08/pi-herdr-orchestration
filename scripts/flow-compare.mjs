#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { comparisonMarkdown, compareSkills, optionValue, printLine, writeAtomic } from "./flow-sources-lib.mjs";

const defaultDirectory = join(tmpdir(), "pi-herdr-orchestration");
const defaultSnapshot = join(defaultDirectory, "flow-sources-snapshot.json");
const date = new Date().toISOString().slice(0, 10);

const args = process.argv.slice(2);
const snapshotPath = optionValue(args, "--snapshot") ?? process.env.FLOW_SOURCES_SNAPSHOT ?? defaultSnapshot;
const markdownPath = optionValue(args, "--output") ?? process.env.FLOW_COMPARE_REPORT ?? join(defaultDirectory, `flow-compare-${date}.md`);
const jsonPath = optionValue(args, "--json-output") ?? process.env.FLOW_COMPARE_JSON ?? `${markdownPath}.json`;
const optionNames = new Set(["--snapshot", "--output", "--json-output"]);
const positional = [];
for (const [index, argument] of process.argv.slice(2).entries()) {
  if (optionNames.has(argument)) continue;
  if (index > 0 && optionNames.has(process.argv.slice(2)[index - 1])) continue;
  if (!argument.startsWith("-")) positional.push(argument);
}
const candidate = positional[0];

let report;
try {
  report = compareSkills(JSON.parse(readFileSync(snapshotPath, "utf8")), candidate && candidate !== "--all" ? { sourceId: candidate } : {});
} catch (error) {
  console.error(`Unable to compare source snapshot: ${error.message}`);
  process.exit(1);
}

writeAtomic(markdownPath, comparisonMarkdown(report));
writeAtomic(jsonPath, `${JSON.stringify(report, null, 2)}\n`);
printLine(`Flow comparison report: ${markdownPath}`);
printLine(`Machine-readable report: ${jsonPath}`);
printLine(`New upstream skills: ${report.newUpstream.length}`);
printLine(`Local-only skills: ${report.localOnly.length}`);
printLine(`Drifted installed skills: ${report.drifted.length}`);
for (const source of report.skippedSources) printLine(`- ${source.id}: skipped (${source.reason})`);
if (report.failedSources.length) {
  for (const source of report.failedSources) printLine(`- ${source.id}: failed (${source.reason})`);
  process.exitCode = 1;
}
