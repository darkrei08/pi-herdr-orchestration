#!/usr/bin/env node
// IMP-07 (#333) runtime hook-order measurement probe.
// Loads three fixture extensions (A, B, C) in a known order into an isolated
// Pi process (--no-extensions, explicit -e paths only, temp cwd, no session)
// and records, per handler invocation: execution order, which earlier
// handlers' systemPrompt mutations were visible (chaining), and duplicate
// invocations. Runs one real short prompt; the model reply is discarded.
// Output: one JSON transcript on stdout. Exit 0 = probe ran; the transcript
// carries the observed order (compare against loadOrder yourself).
// This is a manual acceptance probe (needs a configured provider); the
// hermetic parser tests live in hook-order-probe.test.mjs.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const LOAD_ORDER = ["a", "b", "c"];

export function fixtureSource(id) {
  return [
    `import { appendFileSync } from "node:fs";`,
    `export default function (pi) {`,
    `  const log = (rec) => appendFileSync(process.env.HOOK_LOG, JSON.stringify({ ext: "${id}", ...rec }) + "\\n");`,
    `  pi.on("before_agent_start", (event, ctx) => {`,
    `    const tags = (s) => [...String(s).matchAll(/\\[HOOK-([a-c])\\]/g)].map((m) => m[1]);`,
    `    log({ event: "before_agent_start", seenTags: tags(event.systemPrompt), ctxSeenTags: tags(ctx.getSystemPrompt()) });`,
    `    return { systemPrompt: event.systemPrompt + "\\n[HOOK-${id.toUpperCase()}]" };`,
    `  });`,
    `  pi.on("turn_start", () => log({ event: "turn_start" }));`,
    `}`,
    ``,
  ].join("\n");
}

// Pure parser over HOOK_LOG lines: hermetically testable without launching Pi.
export function parseTranscript(logText, loadOrder = LOAD_ORDER) {
  const lines = String(logText).split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const before = lines.filter((l) => l.event === "before_agent_start");
  const order = before.map((l) => l.ext);
  const duplicates = order.filter((id, i) => order.indexOf(id) !== i);
  const chaining = before.map((l) => ({ ext: l.ext, seenTags: l.seenTags ?? [], ctxSeenTags: l.ctxSeenTags ?? [] }));
  const turnStarts = {};
  for (const l of lines) if (l.event === "turn_start") turnStarts[l.ext] = (turnStarts[l.ext] ?? 0) + 1;
  return {
    loadOrder,
    observedOrder: order,
    matchesLoadOrder: JSON.stringify(order) === JSON.stringify(loadOrder),
    duplicates,
    chaining,
    turnStartCounts: turnStarts,
    invocations: lines.length,
  };
}

export function main() {
  const dir = mkdtempSync(join(tmpdir(), "hook-order-"));
  const logPath = join(dir, "hook.log");
  try {
    writeFileSync(logPath, "");
    const extPaths = LOAD_ORDER.map((id) => {
      const p = join(dir, `ext-${id}.mjs`);
      writeFileSync(p, fixtureSource(id));
      return p;
    });
    const args = ["-p", "--mode", "json", "--no-extensions", "--no-session", "--no-approve", "--no-skills", "--no-context-files", "--tools", ""];
    for (const p of extPaths) args.push("-e", p);
    args.push("Reply with exactly: OK");
    const res = spawnSync("pi", args, {
      cwd: dir,
      encoding: "utf8",
      timeout: 180_000,
      env: { ...process.env, HOOK_LOG: logPath },
    });
    if (res.error) throw res.error;
    let logText = "";
    try { logText = readFileSync(logPath, "utf8"); } catch {}
    return { ...parseTranscript(logText), piExit: res.status, stderrTail: String(res.stderr ?? "").slice(-500) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    console.log(JSON.stringify(main(), null, 2));
  } catch (err) {
    console.log(JSON.stringify({ error: String(err?.message ?? err) }, null, 2));
    process.exit(1);
  }
}
