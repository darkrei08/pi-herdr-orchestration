#!/usr/bin/env node
// ORCH-08 prototype sketch: compact native Pi panel over a mailbox record
// plus journal-derived fields, from prototype/orch-08/SPEC.md sections 1-3.
// Input is one fixture JSON object (see README for the exact shape):
// mailbox records, and the bound PEW journal + snapshot fields the local
// pew-run-reader would expose. Fields the sketch must never render
// (SPEC rows 24-25: prompt and payload text, summary and next free text,
// pending-ask question text) are never read into the display projection,
// and the expected-role hint is never read either (SPEC row 6: the role
// comes only from the supervisor stamp, or it is unverified).
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

export const MIN_INTERVAL_MS = 250
export const UNKNOWN = "unknown"
const DEFAULT_STALE_MS = 600000
const DROP_ORDER = ["phase", "elapsed", "branch", "agent"]

function isNum(value) {
  return typeof value === "number" && Number.isFinite(value)
}

function disp(value) {
  if (value === null || value === undefined || value === "") return UNKNOWN
  return String(value)
}

function strOrNull(value) {
  if (typeof value !== "string" || value === "") return null
  return value
}

export function formatElapsedMs(ms) {
  if (!isNum(ms)) return UNKNOWN
  if (ms < 60000) return `${Math.round(ms / 1000)}s`
  if (ms < 3600000) return `${Math.round(ms / 60000)}m`
  return `${(ms / 3600000).toFixed(1)}h`
}

function journalAvailable(fixture, record) {
  if (fixture.journalError) return false
  if (!fixture.journal) return false
  const bound = record.pew_binding?.runId
  if (bound && fixture.journal.id !== bound) return false
  return true
}

function journalAgents(fixture) {
  if (!Array.isArray(fixture.journal?.agents)) return []
  return fixture.journal.agents
}

function joinedAgent(fixture, record) {
  const agents = journalAgents(fixture)
  const label = record.agent
  const byLabel = agents.find((agent) => agent.name === label || agent.label === label || agent.id === label)
  if (byLabel) return byLabel
  if (agents.length === 1) return agents[0]
  return null
}

function depthOf(agent, agents) {
  if (!agent) return null
  const byId = new Map(agents.map((entry) => [entry.id, entry]))
  let depth = 1
  let current = agent
  const seen = new Set([agent.id])
  while (current.parentId) {
    if (seen.has(current.parentId)) return null
    const parent = byId.get(current.parentId)
    if (!parent) return null
    seen.add(parent.id)
    depth += 1
    current = parent
  }
  return depth
}

function configFor(fixture, agentId) {
  if (!agentId) return null
  const configs = fixture.snapshot?.agentConfigurations
  if (!Array.isArray(configs)) return null
  return configs.find((entry) => entry.agentId === agentId || entry.id === agentId) ?? null
}

function stampedRole(fixture, agentId) {
  const config = configFor(fixture, agentId)
  if (!config) return null
  const nested = config.settings?.["pi-herdr-orchestrator"]?.role
  return strOrNull(config.settingsRole) ?? strOrNull(nested)
}

function modelString(model) {
  if (!model) return null
  if (typeof model === "string") return model === "" ? null : model
  if (!model.provider && !model.model) return null
  return `${model.provider ?? UNKNOWN}/${model.model ?? UNKNOWN}`
}

function aliasFor(fixture, model) {
  const target = modelString(model)
  if (!target) return UNKNOWN
  const aliases = fixture.snapshot?.modelAliases
  if (!aliases || typeof aliases !== "object") return UNKNOWN
  for (const [name, value] of Object.entries(aliases)) {
    if (value === target) return name
  }
  return UNKNOWN
}

function accountingTotals(fixture) {
  let tokens = null
  let cost = null
  for (const agent of journalAgents(fixture)) {
    const acc = agent.accounting
    if (!acc) continue
    const parts = [acc.input, acc.output, acc.cacheRead, acc.cacheWrite]
    if (parts.some(isNum)) {
      const sum = parts.filter(isNum).reduce((total, value) => total + value, 0)
      tokens = (tokens ?? 0) + sum
    }
    if (isNum(acc.cost)) cost = (cost ?? 0) + acc.cost
  }
  return { tokens, cost }
}

function metric(journalValue, accountingValue, mailboxValue) {
  if (isNum(journalValue)) return { value: journalValue, reported: false }
  if (isNum(accountingValue)) return { value: accountingValue, reported: false }
  if (isNum(mailboxValue)) return { value: mailboxValue, reported: true }
  return { value: null, reported: false }
}

function blockerToken(record, status) {
  if (record.pending_ask) return `ask:${disp(record.pending_ask.message_id)}`
  if (record.budget_block) return `budget:${disp(record.budget_block.dimension)}`
  if (record.evidence_binding?.status === "blocked") return "blocked:evidence"
  if (status === "BLOCKED") return null
  return null
}

function statusOf(record) {
  const raw = strOrNull(record.lifecycle) ?? strOrNull(record.state)
  if (!raw) return UNKNOWN
  return raw.toUpperCase()
}

function nowMsOf(fixture, options) {
  const raw = options.now ?? fixture.now
  if (raw) {
    const parsed = Date.parse(raw)
    if (Number.isFinite(parsed)) return parsed
  }
  return Date.now()
}

function isStale(record, nowMs, staleMs, journalFailed) {
  if (journalFailed) return true
  const updated = Date.parse(record.updated_at ?? "")
  if (!Number.isFinite(updated)) return false
  return nowMs - updated > staleMs
}

export function projectRecord(fixture, record, options = {}) {
  const staleMs = isNum(options.staleMs) ? options.staleMs : (isNum(fixture.staleMs) ? fixture.staleMs : DEFAULT_STALE_MS)
  const nowMs = isNum(options.nowMs) ? options.nowMs : nowMsOf(fixture, options)
  const journalOk = journalAvailable(fixture, record)
  const journal = journalOk ? fixture.journal : null
  const agents = journal ? journalAgents(fixture) : []
  const agent = journalOk ? joinedAgent(fixture, record) : null
  const config = journalOk ? configFor(fixture, agent?.id) : null
  const binding = record.pew_binding ?? {}
  const status = statusOf(record)
  const totals = accountingTotals(journalOk ? fixture : {})
  const journalUsage = journal?.usage ?? {}
  const mailboxUsage = record.usage ?? {}
  const tokens = metric(journalUsage.tokens, totals.tokens, mailboxUsage.tokens)
  const cost = metric(journalUsage.costUsd, totals.cost, mailboxUsage.cost_usd)
  const durationMs = isNum(journalUsage.durationMs) ? journalUsage.durationMs : mailboxUsage.wall_ms
  const model = agent?.model ?? config?.model ?? null
  const sessionRaw = agent?.sessionId ?? record.identity?.session ?? null
  const checks = Array.isArray(record.checks)
    ? record.checks.filter((entry) => entry && strOrNull(entry.name)).map((entry) => `${entry.name}=${disp(entry.status)}`)
    : []
  return {
    ticket: disp(record.task ?? record.ticket),
    status,
    agentLabel: disp(record.agent),
    journalAgentId: disp(agent?.id),
    journalAgentLabel: disp(agent?.name ?? agent?.label),
    journalState: disp(agent?.state ?? binding.state),
    role: journalOk ? stampedRole(fixture, agent?.id) : null,
    runId: disp(binding.runId),
    parentRunId: disp(binding.parentRunId ?? journal?.retry?.sourceRunId),
    sourceRunId: disp(binding.sourceRunId ?? journal?.retry?.sourceRunId),
    lineageRootRunId: disp(binding.lineageRootRunId ?? journal?.retry?.lineageRootRunId),
    workflow: disp(journal?.workflowName),
    model: disp(modelString(model)),
    thinking: disp(typeof model === "object" && model ? model.thinking : null),
    alias: journalOk ? aliasFor(fixture, model) : UNKNOWN,
    phaseJournal: disp(journal?.phase),
    phaseMailbox: disp(record.phase),
    phase: journal?.phase ? disp(journal.phase) : disp(record.phase),
    elapsedMs: isNum(durationMs) ? durationMs : null,
    elapsedText: formatElapsedMs(durationMs),
    asOf: disp(record.updated_at),
    tokens,
    cost,
    attempts: isNum(agent?.attempts) ? agent.attempts : null,
    retries: isNum(agent?.attempts) ? agent.attempts - 1 : null,
    worktreePath: disp(binding.worktreePath ?? journal?.worktrees?.[0]?.path),
    branch: disp(binding.branch ?? record.branch),
    reviewStatus: disp(record.evidence_binding?.review?.status),
    reviewProvider: disp(record.evidence_binding?.review?.provider),
    bindingStatus: disp(record.evidence_binding?.status),
    blocker: blockerToken(record, status),
    stale: isStale(record, nowMs, staleMs, Boolean(binding.runId) && !journalOk),
    staleJournal: Boolean(binding.runId) && !journalOk,
    session: sessionRaw ? `${String(sessionRaw).slice(0, 8)}...` : UNKNOWN,
    depth: depthOf(agent, agents),
    checks,
    askId: record.pending_ask ? disp(record.pending_ask.message_id) : null,
    askAt: record.pending_ask ? disp(record.pending_ask.asked_at) : null,
    runAgents: journalOk ? agents : []
  }
}

function activeRecords(fixture, options) {
  const records = Array.isArray(fixture.records) ? fixture.records : []
  if (options.ticket) return records.filter((record) => disp(record.task ?? record.ticket) === options.ticket)
  return records.filter((record) => statusOf(record) !== "CLOSED")
}

function rankOf(projection) {
  if (projection.status === "BLOCKED" || projection.askId) return 0
  if (projection.status === "WORKING" || projection.status === "DEVELOPMENT") return 1
  if (projection.status === "ASSIGNED") return 2
  if (projection.status === "READY") return 3
  return 4
}

function compactTokens(projection) {
  return [
    { key: "ticket", text: projection.ticket, always: true },
    { key: "status", text: projection.status, always: true },
    { key: "role", text: `role:${projection.role ?? "unverified"}`, always: true },
    { key: "run", text: `run:${projection.runId}`, always: true },
    { key: "agent", text: `agent:${projection.agentLabel}` },
    { key: "branch", text: `branch:${projection.branch}` },
    { key: "phase", text: `phase:${projection.phase}` },
    { key: "elapsed", text: `elapsed:${projection.elapsedText}` },
    { key: "review", text: `review:${projection.reviewStatus}`, always: true },
    { key: "blocker", text: projection.blocker, always: true, absent: !projection.blocker }
  ]
}

function truncateToken(text, excess) {
  const colon = text.indexOf(":")
  const prefix = colon >= 0 ? text.slice(0, colon + 1) : ""
  const value = colon >= 0 ? text.slice(colon + 1) : text
  const keep = Math.max(3, value.length - excess - 3)
  return `${prefix}${value.slice(0, keep)}...`
}

function compactLine(projection, width) {
  let tokens = compactTokens(projection).filter((token) => !token.absent)
  const render = () => tokens.map((token) => token.text).join(" ") + (projection.stale ? " [stale]" : "")
  if (!width || width <= 0) return render()
  for (const key of DROP_ORDER) {
    if (render().length <= width) break
    tokens = tokens.filter((token) => token.always || token.key !== key)
  }
  if (render().length > width) {
    const runIndex = tokens.findIndex((token) => token.key === "run")
    if (runIndex >= 0) tokens[runIndex] = { ...tokens[runIndex], text: truncateToken(tokens[runIndex].text, render().length - width) }
  }
  return render()
}

export function renderCompact(fixture, options = {}) {
  const width = isNum(options.width) ? options.width : 0
  const projections = activeRecords(fixture, options)
    .map((record) => projectRecord(fixture, record, options))
    .sort((a, b) => rankOf(a) - rankOf(b))
  const blocked = projections.filter((entry) => entry.status === "BLOCKED").length
  const header = `orch run=${disp(fixture.run)} tickets: ${projections.length} active ${blocked} blocked`
  if (width > 0 && width < 40) return `${header}\nnarrow: expand for detail`
  if (projections.length === 0) return header
  const showAll = projections.length <= 4
  const shown = showAll ? projections : projections.slice(0, 3)
  const lines = [header, ...shown.map((entry) => compactLine(entry, width))]
  if (!showAll) lines.push(`+${projections.length - shown.length} more`)
  return lines.join("\n")
}

function metricText(metricValue, digits) {
  if (!isNum(metricValue.value)) return UNKNOWN
  const suffix = metricValue.reported ? " (reported)" : ""
  if (digits === null) return `${metricValue.value}${suffix}`
  return `${metricValue.value.toFixed(digits)}${suffix}`
}

function siblingLines(fixture, projection) {
  const agents = projection.runAgents
  const lines = []
  for (const agent of agents) {
    if (agent.id === projection.journalAgentId) continue
    const depth = depthOf(agent, agents)
    const indent = depth === null ? "  " : "  " + "  ".repeat(Math.max(0, depth - 1))
    const role = stampedRole(fixture, agent.id) ?? "unverified"
    lines.push(`${indent}agent: ${disp(agent.name ?? agent.label)} journal:${disp(agent.id)} role:${role} depth:${depth ?? UNKNOWN}`)
  }
  return lines
}

export function renderExpanded(fixture, options = {}) {
  const records = activeRecords(fixture, options)
  if (records.length === 0) return `orch run=${disp(fixture.run)} tickets: 0 active 0 blocked`
  const blocks = records.map((record) => {
    const p = projectRecord(fixture, record, options)
    const lines = []
    lines.push(`${p.ticket} ${p.status} state:${p.journalState}`)
    lines.push(`  run: ${p.runId} (parent: ${p.parentRunId} source: ${p.sourceRunId} lineage: ${p.lineageRootRunId})`)
    lines.push(`  workflow: ${p.workflow}${p.staleJournal ? " [stale]" : ""}`)
    lines.push(`  agent: ${p.agentLabel} journal:${p.journalAgentId} state:${p.journalState} depth:${p.depth ?? UNKNOWN}`)
    lines.push(p.role ? `  role: ${p.role} (stamp: pi-herdr-orchestrator)` : "  role: unverified")
    lines.push(`  model: ${p.model} thinking:${p.thinking} alias:${p.alias}`)
    lines.push(p.phaseMailbox === UNKNOWN ? `  phase: ${p.phase}` : `  phase: ${p.phase} (mailbox: ${p.phaseMailbox})`)
    lines.push(`  elapsed: ${p.elapsedText} as of ${p.asOf} tokens: ${metricText(p.tokens, null)} cost: ${metricText(p.cost, 4)}${p.staleJournal ? " [stale]" : ""}`)
    lines.push(`  retries: ${p.retries ?? UNKNOWN} attempts: ${p.attempts ?? UNKNOWN}`)
    lines.push(`  worktree: ${p.worktreePath} branch: ${p.branch}`)
    lines.push(`  review: provider=${p.reviewProvider} status=${p.reviewStatus} binding=${p.bindingStatus}`)
    lines.push(`  liveness: unknown${p.stale ? " [stale]" : ""} session: ${p.session}`)
    lines.push(...siblingLines(fixture, p))
    lines.push(p.checks.length > 0 ? `  checks: ${p.checks.join(" ")}` : "  checks: unknown")
    lines.push(p.askId ? `  ask: ${p.askId} asked:${p.askAt}` : "  ask: none pending")
    return lines.join("\n")
  })
  return blocks.join("\n\n")
}

export class CoalescingRenderer {
  constructor(render, options = {}) {
    this.render = render
    this.minIntervalMs = isNum(options.minIntervalMs) ? options.minIntervalMs : MIN_INTERVAL_MS
    this.lastRendered = null
    this.lastRenderAt = null
    this.pending = null
    this.attempted = 0
    this.emitted = 0
    this.dirtySkips = 0
    this.coalesced = 0
    this.renderTimes = []
  }

  emit(projection, nowMs) {
    this.lastRendered = projection
    this.lastRenderAt = nowMs
    this.pending = null
    this.emitted += 1
    this.renderTimes.push(nowMs)
    this.render(projection)
  }

  push(projection, nowMs) {
    this.attempted += 1
    if (projection === this.lastRendered) {
      this.dirtySkips += 1
      this.pending = null
      return false
    }
    if (this.lastRenderAt === null || nowMs - this.lastRenderAt >= this.minIntervalMs) {
      this.emit(projection, nowMs)
      return true
    }
    if (this.pending !== null) this.coalesced += 1
    this.pending = projection
    return false
  }

  flush(nowMs) {
    if (this.pending === null) return false
    if (this.lastRenderAt !== null && nowMs - this.lastRenderAt < this.minIntervalMs) return false
    this.emit(this.pending, nowMs)
    return true
  }

  flushTrailing(nowMs) {
    if (this.pending === null) return false
    const at = this.lastRenderAt === null ? nowMs : Math.max(nowMs, this.lastRenderAt + this.minIntervalMs)
    this.emit(this.pending, at)
    return at
  }
}

function readJsonFile(path) {
  return JSON.parse(readFileSync(path, "utf8"))
}

function parseArgs(argv) {
  const options = { expanded: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === "--expanded") options.expanded = true
    else if (arg === "--fixture") options.fixture = argv[i += 1]
    else if (arg === "--ticket") options.ticket = argv[i += 1]
    else if (arg === "--width") options.width = Number(argv[i += 1])
    else if (arg === "--now") options.now = argv[i += 1]
    else if (arg === "--watch-sim") options.watchSim = argv[i += 1]
    else if (arg === "--help" || arg === "-h") options.help = true
    else throw new Error(`unknown argument: ${arg}`)
  }
  return options
}

function usage() {
  return [
    "usage: node slice.mjs [--fixture path] [--expanded] [--ticket #291] [--width 80] [--now ISO]",
    "       node slice.mjs --watch-sim events.jsonl [--expanded] [--width 80]",
    "default fixture: fixtures/main.json next to this file"
  ].join("\n")
}

function renderFixture(fixture, options) {
  if (options.expanded) return renderExpanded(fixture, options)
  return renderCompact(fixture, options)
}

function runWatchSim(path, options) {
  const text = readFileSync(path, "utf8")
  const events = text.split("\n").filter((line) => line.trim() !== "").map((line) => JSON.parse(line))
  let frames = 0
  const renderer = new CoalescingRenderer((projection) => {
    frames += 1
    process.stdout.write(`--- render ${frames} ---\n${projection}\n`)
  })
  let lastAt = 0
  events.forEach((event, index) => {
    const atMs = isNum(event.atMs) ? event.atMs : index * 10
    lastAt = atMs
    const fixture = event.fixture ?? event
    renderer.push(renderFixture(fixture, options), atMs)
    renderer.flush(atMs)
  })
  renderer.flushTrailing(lastAt)
  process.stdout.write(`watch-sim: events=${events.length} renders=${renderer.emitted} attempted=${renderer.attempted} dirtySkips=${renderer.dirtySkips} coalesced=${renderer.coalesced} elapsed=${lastAt}ms bound:4/s\n`)
}

function main(argv) {
  const options = parseArgs(argv)
  if (options.help) {
    process.stdout.write(`${usage()}\n`)
    return
  }
  if (options.watchSim) {
    runWatchSim(options.watchSim, options)
    return
  }
  const here = dirname(fileURLToPath(import.meta.url))
  const fixturePath = options.fixture ?? join(here, "fixtures", "main.json")
  if (!isNum(options.width) && process.stdout.isTTY && process.stdout.columns) {
    options.width = process.stdout.columns
  }
  process.stdout.write(`${renderFixture(readJsonFile(fixturePath), options)}\n`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2))
}
