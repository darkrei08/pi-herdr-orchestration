import assert from "node:assert/strict";
import { test } from "node:test";
import { planSkillLoadout } from "./skill-fit-plan.mjs";

const legacyLoadout = ["pi-herdr-orchestrator", "engineering-excellence"];
const legacySkills = ["!*", ...legacyLoadout];
const canned = (selected) => JSON.stringify({ task: "t", role: null, limit: 5, selected, dropped: 0, candidates: 3 });

test("ranked skills are appended after legacy defaults, order preserved", async () => {
  const runner = async () => canned([{ name: "tdd" }, { name: "code-review" }]);
  const plan = await planSkillLoadout({ taskText: "N02 #400 fix", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd", "code-review"]);
  assert.equal(plan.skillFit, "OK");
});

test("ranked skill not in availableSkills is dropped, not an error", async () => {
  const runner = async () => canned([{ name: "tdd" }, { name: "ghost-skill" }]);
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, availableSkills: ["tdd", ...legacyLoadout], runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd"]);
  assert.equal(plan.skillFit, "OK");
});

test("runner throw falls back to legacy unchanged with NOT RUN", async () => {
  const runner = async () => { throw new Error("spawn pi-skill-fit ENOENT"); };
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, legacySkills);
  assert.equal(plan.skillFit, "NOT RUN");
});

test("non-zero exit falls back to legacy with NOT RUN", async () => {
  const runner = async () => ({ stdout: "pi-skill-fit: bad usage", stderr: "", status: 2 });
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, legacySkills);
  assert.equal(plan.skillFit, "NOT RUN");
});

test("malformed JSON falls back to legacy with NOT RUN", async () => {
  const runner = async () => "not json at all";
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, legacySkills);
  assert.equal(plan.skillFit, "NOT RUN");
});

test("missing selected array falls back to legacy with NOT RUN", async () => {
  const runner = async () => JSON.stringify({ task: "t" });
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, legacySkills);
  assert.equal(plan.skillFit, "NOT RUN");
});

test("empty selected returns legacy loadout", async () => {
  const runner = async () => canned([]);
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, legacySkills);
  assert.equal(plan.skillFit, "OK");
});

test("explicit null runner records absent->legacy without calling anything", async () => {
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner: null });
  assert.deepEqual(plan.skills, legacySkills);
  assert.equal(plan.skillFit, "absent→legacy");
});

test("limit and roots are passed through to runner argv (real CLI shape)", async () => {
  let captured;
  const runner = async (argv) => {
    captured = argv;
    return canned([{ name: "tdd" }]);
  };
  await planSkillLoadout({ taskText: "N02 #400", role: "developer", limit: 3, roots: "/fixture/skills", legacyLoadout, runner });
  assert.deepEqual(captured, ["pi-skill-fit", "N02 #400", "--role", "developer", "--limit", "3", "--json", "--roots", "/fixture/skills"]);
});

test("array roots repeat --roots per entry", async () => {
  let captured;
  const runner = async (argv) => {
    captured = argv;
    return canned([]);
  };
  await planSkillLoadout({ taskText: "t", role: "reviewer", roots: ["/a", "/b"], legacyLoadout, runner });
  assert.deepEqual(captured.slice(-4), ["--roots", "/a", "--roots", "/b"]);
});

test("default limit is 5 and role flag omitted when no role", async () => {
  let captured;
  const runner = async (argv) => {
    captured = argv;
    return canned([]);
  };
  await planSkillLoadout({ taskText: "t", legacyLoadout, runner });
  assert.deepEqual(captured, ["pi-skill-fit", "t", "--limit", "5", "--json"]);
});

test("legacy defaults are never dropped even when ranked omits or repeats them", async () => {
  const runner = async () => canned([
    { name: "engineering-excellence" },
    { name: "tdd" },
    { name: "tdd" },
    { name: "pi-herdr-orchestrator" },
  ]);
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd"]);
});

test("legacyLoadout containing the !* reset is not duplicated", async () => {
  const runner = async () => canned([{ name: "tdd" }]);
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout: legacySkills, runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd"]);
});

test("runner returning a parsed object is accepted", async () => {
  const runner = async () => ({ selected: [{ name: "tdd" }] });
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd"]);
  assert.equal(plan.skillFit, "OK");
});

test("ranked reset/negation selectors never clear the legacy loadout", async () => {
  const runner = async () => canned([{ name: "!*" }, { name: "!tdd" }, { name: "tdd" }]);
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd"]);
});

test("sync runner is accepted", async () => {
  const runner = () => canned([{ name: "tdd" }]);
  const plan = await planSkillLoadout({ taskText: "t", role: "developer", legacyLoadout, runner });
  assert.deepEqual(plan.skills, [...legacySkills, "tdd"]);
});
