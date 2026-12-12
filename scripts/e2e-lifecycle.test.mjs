import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// The maintained E2E lifecycle suite is hermetic and fast (<120s budget:
// measured ~2s), so it is wired into test-all via this wrapper. The
// scenario body lives in scripts/e2e-lifecycle.mjs (one command:
// `npm run test:e2e`); this test only proves that entry runs green and
// prints its per-scenario wall-clock / launch-count lines.
test("e2e lifecycle suite runs green against the packed artifact", { timeout: 120000 }, () => {
  const r = spawnSync(process.execPath, [join(ROOT, "scripts/e2e-lifecycle.mjs")], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, `e2e harness failed:\n${r.stdout}\n${r.stderr}`);
  assert.match(r.stdout, /E2E PASS all scenarios green \(packed artifact\)/);
  assert.match(r.stdout, /negative-stripped-provenance .*refused=true/);
  assert.match(r.stdout, /verifier\+closure\(CLOSED\)/);
});
