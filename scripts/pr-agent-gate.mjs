#!/usr/bin/env node
// Deterministic SHA-bound PR-Agent gate (#328): a pure evaluator over
// GitHub check-run objects. Eligible only when the most recent completed
// check named `requiredContext` for the exact head SHA succeeded within
// maxAgeMs. A later success after a failure is eligible; a later failure
// after a success is not. Neutral/skipped/cancelled never pass.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_REQUIRED_CONTEXT = "PR-Agent Review";
export const DEFAULT_MAX_AGE_MS = 86400000;
const QUOTA_PATTERN = /quota|rate.?limit|429/i;

function timeMs(value) {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  if (typeof value === "string") return Date.parse(value);
  return Number.NaN;
}

function completedMs(checkRun) {
  const value = timeMs(checkRun?.completed_at);
  return Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY;
}

function startedMs(checkRun) {
  const value = timeMs(checkRun?.started_at);
  return Number.isFinite(value) ? value : Number.NEGATIVE_INFINITY;
}

// Most recent by timestamp; ties keep the later array entry.
function mostRecent(entries, stamp) {
  let best = null;
  for (const entry of entries) {
    if (best === null || stamp(entry.checkRun) >= stamp(best.checkRun)) best = entry;
  }
  return best?.checkRun ?? null;
}

function isQuotaFailure(checkRun) {
  if (checkRun?.conclusion !== "failure") return false;
  const title = typeof checkRun?.output?.title === "string" ? checkRun.output.title : "";
  const summary = typeof checkRun?.output?.summary === "string" ? checkRun.output.summary : "";
  return QUOTA_PATTERN.test(title) || QUOTA_PATTERN.test(summary);
}

export function evaluatePrAgentGate({ headSha, checks, requiredContext = DEFAULT_REQUIRED_CONTEXT, now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  if (!Array.isArray(checks)) throw new TypeError("checks must be an array of check-run objects");
  //NOTE: trust-boundary validation for programmatic callers: an absent/malformed headSha or maxAgeMs must fail closed, never compare equal to a check_run missing its own fields.
  if (typeof headSha !== "string" || !/^[0-9a-f]{40}$/i.test(headSha)) return { eligible: false, reasons: ["INVALID_HEAD_SHA"], matched: null };
  if (!Number.isFinite(maxAgeMs) || maxAgeMs < 0) return { eligible: false, reasons: ["INVALID_MAX_AGE"], matched: null };
  const nowMs = timeMs(now);
  const named = checks
    .map((checkRun, index) => ({ checkRun, index }))
    .filter((entry) => entry.checkRun?.name === requiredContext);
  if (named.length === 0) return { eligible: false, reasons: ["MISSING"], matched: null };
  const forSha = named.filter((entry) => entry.checkRun?.head_sha === headSha);
  if (forSha.length === 0) return { eligible: false, reasons: ["WRONG_SHA"], matched: null };
  const completed = forSha.filter((entry) => entry.checkRun?.status === "completed");
  if (completed.length === 0) {
    return { eligible: false, reasons: ["PENDING"], matched: mostRecent(forSha, (c) => startedMs(c)) };
  }
  const matched = mostRecent(completed, (c) => completedMs(c));
  const blocked = (reason) => ({ eligible: false, reasons: [reason], matched });
  const conclusion = matched?.conclusion;
  if (conclusion === "success") {
    const age = nowMs - completedMs(matched);
    if (!Number.isFinite(nowMs) || !Number.isFinite(age) || age > maxAgeMs || age < 0) return blocked("STALE");
    return { eligible: true, reasons: ["OK"], matched };
  }
  if (conclusion === "failure") return blocked(isQuotaFailure(matched) ? "PROVIDER_QUOTA" : "FAILED");
  if (conclusion === "timed_out") return blocked("TIMED_OUT");
  if (conclusion === "cancelled" || conclusion === "canceled") return blocked("CANCELLED");
  if (conclusion === "neutral") return blocked("NEUTRAL_NOT_ELIGIBLE");
  if (conclusion === "skipped") return blocked("SKIPPED_NOT_ELIGIBLE");
  if (conclusion === "stale") return blocked("STALE");
  return blocked("FAILED");
}

function parseArgs(argv) {
  const opts = { headSha: null, requiredContext: DEFAULT_REQUIRED_CONTEXT, maxAgeMs: DEFAULT_MAX_AGE_MS, input: null };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--head-sha" || flag === "--context" || flag === "--max-age-ms") {
      const value = argv[i + 1];
      if (value === undefined) throw new Error(`missing value for ${flag}`);
      i += 1;
      if (flag === "--head-sha") opts.headSha = value;
      else if (flag === "--context") opts.requiredContext = value;
      else {
        opts.maxAgeMs = Number(value);
        if (!Number.isInteger(opts.maxAgeMs) || opts.maxAgeMs < 0) throw new Error("--max-age-ms must be a non-negative integer");
      }
    } else if (flag.startsWith("-") && flag !== "-") {
      throw new Error(`unknown option ${flag}`);
    } else if (opts.input === null) {
      opts.input = flag;
    } else {
      throw new Error(`unexpected argument ${flag}`);
    }
  }
  if (!opts.headSha) throw new Error("--head-sha is required");
  if (!opts.input) throw new Error("a checks JSON file (or - for stdin) is required");
  return opts;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const raw = opts.input === "-" ? readFileSync(0, "utf8") : readFileSync(opts.input, "utf8");
    const parsed = JSON.parse(raw);
    const checks = Array.isArray(parsed) ? parsed : parsed?.check_runs;
    if (!Array.isArray(checks)) throw new Error("checks JSON must be an array (or an object with a check_runs array)");
    const verdict = evaluatePrAgentGate({ headSha: opts.headSha, checks, requiredContext: opts.requiredContext, maxAgeMs: opts.maxAgeMs });
    process.stdout.write(`${JSON.stringify(verdict, null, 2)}\n`);
    process.exitCode = verdict.eligible ? 0 : 1;
  } catch (error) {
    process.stderr.write(`pr-agent-gate: ${error.message}\n`);
    process.exitCode = 2;
  }
}
