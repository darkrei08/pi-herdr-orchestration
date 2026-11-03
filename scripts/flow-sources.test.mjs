import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { join } from "node:path";
import { compareSkills, parseSnapshot, syncSources } from "./flow-sources-lib.mjs";

const root = join(import.meta.dirname, "fixtures", "flow-sources");
const fixture = JSON.parse(readFileSync(join(root, "snapshot.json"), "utf8"));

test("parses a source snapshot and preserves provenance", () => {
  const snapshot = parseSnapshot(fixture);
  assert.equal(snapshot.sources[0].id, "upstream-fixture");
  assert.equal(snapshot.sources[0].skills[0].source, "upstream-fixture");
  assert.match(snapshot.sources[0].skills[0].sha256, /^[a-f0-9]{64}$/);
});

test("compares upstream skills with the installed baseline", () => {
  const report = compareSkills(fixture);
  assert.deepEqual(report.newUpstream, ["new-skill"]);
  assert.deepEqual(report.localOnly, ["local-only"]);
  assert.deepEqual(report.drifted.map((entry) => entry.name), ["shared-skill"]);
});

test("records token-protected sources as skipped without fetching them", async () => {
  const snapshot = await syncSources({
    pool: {
      schema: "pi-herdr-orchestration/skill-sources/v1",
      sources: [{
        id: "skills-sh",
        kind: "registry",
        url: "https://skills.sh",
        paths: [],
        enabled: true,
      }],
    },
    fetchSource: async () => {
      throw new Error("network must not be called");
    },
  });
  assert.equal(snapshot.sources[0].status, "skipped");
  assert.match(snapshot.sources[0].reason, /token|OIDC/i);
});
