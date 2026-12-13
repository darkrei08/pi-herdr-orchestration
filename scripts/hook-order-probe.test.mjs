import assert from "node:assert/strict";
import { test } from "node:test";
import { fixtureSource, parseTranscript } from "./hook-order-probe.mjs";

const line = (rec) => JSON.stringify(rec);

test("parseTranscript: observed order, chaining visibility, duplicates, turn counts", () => {
  const log = [
    line({ ext: "a", event: "before_agent_start", seenTags: [] }),
    line({ ext: "b", event: "before_agent_start", seenTags: ["A"] }),
    line({ ext: "c", event: "before_agent_start", seenTags: ["A", "B"] }),
    line({ ext: "a", event: "turn_start" }),
    line({ ext: "b", event: "turn_start" }),
    line({ ext: "c", event: "turn_start" }),
  ].join("\n");
  const t = parseTranscript(log);
  assert.deepEqual(t.observedOrder, ["a", "b", "c"]);
  assert.equal(t.matchesLoadOrder, true);
  assert.deepEqual(t.duplicates, []);
  assert.deepEqual(t.chaining[1].seenTags, ["A"]);
  assert.deepEqual(t.chaining[2].seenTags, ["A", "B"]);
  assert.deepEqual(t.turnStartCounts, { a: 1, b: 1, c: 1 });
  assert.equal(t.invocations, 6);
});

test("parseTranscript: reordered + duplicated handlers are reported, not hidden", () => {
  const log = [
    line({ ext: "b", event: "before_agent_start", seenTags: [] }),
    line({ ext: "a", event: "before_agent_start", seenTags: ["B"] }),
    line({ ext: "b", event: "before_agent_start", seenTags: ["B", "A"] }),
  ].join("\n");
  const t = parseTranscript(log);
  assert.equal(t.matchesLoadOrder, false);
  assert.deepEqual(t.duplicates, ["b"]);
});

test("fixtureSource: registers before_agent_start with chained tag rewrite", () => {
  const src = fixtureSource("b");
  assert.match(src, /pi\.on\("before_agent_start"/);
  assert.match(src, /\[HOOK-B\]/);
  assert.match(src, /pi\.on\("turn_start"/);
});
