import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { CoalescingRenderer, renderCompact, renderExpanded } from "./slice.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const SENSITIVE = "sk-FAKEfixture0credentialLikeTokenDoNotRender000"
const WORKTREE = "/root/git/personale/pi.dev/pi-herdr-orchestration/.worktrees/orch08-proto"

function loadFixture(name) {
  return JSON.parse(readFileSync(join(here, "fixtures", name), "utf8"))
}

function runCli(args) {
  return execFileSync(process.execPath, [join(here, "slice.mjs"), ...args], { encoding: "utf8" })
}

const main = loadFixture("main.json")
const compact = renderCompact(main)
const expanded291 = renderExpanded(main, { ticket: "#291" })

test("compact keeps only kept-compact fields", () => {
  assert.match(compact, /^orch run=run-2026-12-11-a tickets: 2 active 1 blocked$/m)
  assert.match(compact, /#291 WORKING role:product-designer run:pew-fix-1/)
  assert.match(compact, /agent:master-1 branch:prototype\/orch-08 phase:spec elapsed:12m review:PASS/)
  assert.match(compact, /#288 BLOCKED role:unverified run:pew-fix-1/)
  assert.match(compact, /review:unknown ask:msg-3f9a/)
  assert.doesNotMatch(compact, /#100/)
})

test("compact omits every expanded-only field value", () => {
  for (const forbidden of ["prototype-spec", "anthropic/claude-x", "thinking:", "alias:", "48210", "0.4123", "1111", "0.1111", WORKTREE, "pew-80aa", "pew-10bb", "mailbox=PASS", "3f9a2b1c", "sess291", "depth:", "retries", "attempts:"]) {
    assert.equal(compact.includes(forbidden), false, `compact leaked expanded-only value: ${forbidden}`)
  }
})

test("expanded contains the expanded-only fields", () => {
  assert.match(expanded291, /workflow: prototype-spec/)
  assert.match(expanded291, /run: pew-fix-1 \(parent: pew-80aa source: pew-80aa lineage: pew-10bb\)/)
  assert.match(expanded291, /agent: master-1 journal:agent-1 state:running depth:1/)
  assert.match(expanded291, /role: product-designer \(stamp: pi-herdr-orchestrator\)/)
  assert.match(expanded291, /model: anthropic\/claude-x thinking:high alias:fast/)
  assert.match(expanded291, /phase: spec \(mailbox: design\)/)
  assert.match(expanded291, /elapsed: 12m as of 2026-12-11T10:04:31Z tokens: 48210 cost: 0\.4123/)
  assert.match(expanded291, /retries: 0 attempts: 1/)
  assert.match(expanded291, new RegExp(`worktree: ${WORKTREE.replaceAll("/", "\\/")} branch: prototype/orch-08`))
  assert.match(expanded291, /review: provider=gga status=PASS binding=verified/)
  assert.match(expanded291, /liveness: unknown session: 3f9a2b1c\.\.\./)
  assert.match(expanded291, /checks: mailbox=PASS binding=PASS/)
  assert.match(expanded291, /ask: none pending/)
})

test("expanded shows the depth-2 child indented with its stamped role", () => {
  assert.match(expanded291, /^ {4}agent: dev-1 journal:agent-2 role:developer depth:2$/m)
  assert.equal(expanded291.includes("3f9a2b1c4d5e6f7a"), false)
  assert.equal(expanded291.includes("sess291aaaa1111"), false)
})

test("sensitive and CUT text never renders in compact or expanded", () => {
  const outputs = [compact, renderExpanded(main), runCli([]), runCli(["--expanded"])]
  for (const output of outputs) {
    assert.equal(output.includes(SENSITIVE), false)
    assert.equal(output.includes("summary-planted-text-do-not-render"), false)
    assert.equal(output.includes("next-planted-do-not-render"), false)
    assert.equal(output.includes("prompt-planted"), false)
    assert.equal(output.includes("checkpoint-planted"), false)
    assert.equal(output.includes("expected-ghost"), false)
    assert.equal(output.includes("expectedRole"), false)
  }
})

test("unstamped role stays unverified and the expectation is never the role", () => {
  const narrow = renderCompact(main, { width: 40 })
  assert.match(compact, /#288 BLOCKED role:unverified/)
  assert.match(narrow, /role:unverified/)
  assert.match(renderExpanded(main, { ticket: "#288" }), /^ {2}role: unverified$/m)
  assert.equal(compact.includes("expected-ghost-role-288"), false)
})

test("empty run renders the header only", () => {
  const empty = loadFixture("empty.json")
  assert.equal(renderCompact(empty), "orch run=run-empty tickets: 0 active 0 blocked")
  assert.equal(renderExpanded(empty), "orch run=run-empty tickets: 0 active 0 blocked")
})

test("unknown journal renders unknown plus stale, then recovers", () => {
  const unknown = loadFixture("unknown.json")
  for (const error of ["absent", "ambiguous"]) {
    const broken = structuredClone(unknown)
    broken.journalError = error
    const out = renderCompact(broken)
    assert.match(out, /role:unverified run:pew-missing-1/)
    assert.match(out, /phase:unknown elapsed:unknown review:unknown \[stale\]/)
    assert.doesNotMatch(out, /ask:|budget:|blocked:evidence/)
    assert.equal(out.includes("expected-ghost"), false)
    assert.equal(out.includes("restored-workflow"), false)
  }
  const recovered = structuredClone(unknown)
  recovered.journalError = null
  assert.match(renderCompact(recovered), /role:developer/)
  assert.match(renderCompact(recovered), /phase:recovered elapsed:1m/)
  assert.equal(renderCompact(recovered).includes("[stale]"), false)
  assert.match(renderExpanded(recovered), /workflow: restored-workflow/)
})

test("narrow widths drop whole tokens in SPEC order, never the role", () => {
  const line288 = renderCompact(main, { width: 40 }).split("\n").find((line) => line.includes("#288"))
  assert.equal(line288.includes("phase:"), false)
  assert.equal(line288.includes("elapsed:"), false)
  assert.equal(line288.includes("branch:"), false)
  assert.equal(line288.includes("agent:"), false)
  assert.match(line288, /role:unverified run:pew\.\.\./)
  assert.match(line288, /review:unknown ask:msg-3f9a/)
  assert.match(renderCompact(main, { width: 30 }), /^narrow: expand for detail$/m)
})

test("invisible-field changes do not change the projection", () => {
  const mutated = structuredClone(main)
  mutated.records[0].summary = "a different invisible summary"
  mutated.records[1].pending_ask.question = "a different invisible question"
  mutated.journal.agents[0].prompt = "a different invisible prompt"
  mutated.journal.checkpointPrompt = "a different invisible checkpoint prompt"
  assert.equal(renderCompact(mutated), compact)
  assert.equal(renderExpanded(mutated), renderExpanded(main))
})

test("dirty-check: identical repeated projections render once", () => {
  const seen = []
  const renderer = new CoalescingRenderer((text) => seen.push(text))
  for (let i = 0; i < 5; i += 1) renderer.push("same-frame", i * 1000)
  assert.equal(renderer.emitted, 1)
  assert.equal(renderer.dirtySkips, 4)
  assert.deepEqual(seen, ["same-frame"])
})

test("burst respects the 4 renders per second bound with a trailing render", () => {
  const seen = []
  const renderer = new CoalescingRenderer((text) => seen.push(text))
  for (let i = 0; i < 200; i += 1) {
    renderer.push(`frame-${i}`, i * 10)
    renderer.flush(i * 10)
  }
  renderer.flushTrailing(1990)
  assert.equal(renderer.attempted, 200)
  assert.equal(seen.at(-1), "frame-199")
  assert.ok(renderer.emitted <= 9, `emitted ${renderer.emitted} renders in a simulated 2s burst`)
  assert.ok(renderer.emitted < 200)
  for (let i = 1; i < renderer.renderTimes.length; i += 1) {
    assert.ok(renderer.renderTimes[i] - renderer.renderTimes[i - 1] >= 250)
  }
  const spanSeconds = Math.max(1, (renderer.renderTimes.at(-1) - renderer.renderTimes[0]) / 1000)
  assert.ok(renderer.emitted / spanSeconds <= 4.5)
})

test("watch-sim CLI coalesces the burst fixture and leaks nothing", () => {
  const out = runCli(["--watch-sim", join(here, "fixtures", "burst-events.jsonl")])
  assert.match(out, /watch-sim: events=20 renders=2 attempted=20 dirtySkips=18 coalesced=0 elapsed=1900ms bound:4\/s/)
  assert.match(out, /phase:build/)
  assert.equal(out.includes(SENSITIVE), false)
  assert.equal(out.includes("expected-ghost"), false)
})
