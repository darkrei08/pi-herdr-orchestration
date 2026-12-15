// Skill Fit planner (CAME-07, issue #400): advisory pi-skill-fit ranking merged
// into the legacy default loadout. Ranked skills may ADD to the loadout, never
// drop the legacy defaults (routing.md default loadout). Any runner failure
// (throw, non-zero exit, malformed JSON) falls back to the legacy loadout
// unchanged and records skillFit "NOT RUN"; an explicitly absent runner
// (runner: null) records "absent→legacy". No spawning here: the runner is
// injected; defaultRunner (below, mirroring companion-transport.mjs) is the
// only spawn site and is unused by tests.
//
// Real CLI shape verified against the installed pi-skill-fit 1.1.0
// (bin/pi-skill-fit.js -> src/cli.js parseArgs):
//   pi-skill-fit "<task text>" [--role <name>] [--limit <n>] [--json] [--roots <dir>]...
// JSON output: {task, role, limit, selected: [{name, score, path, matches}], dropped, candidates}.
// Exit codes: 0 success, 2 invalid input, 1 internal error.
import { execFile } from "node:child_process";

export const DEFAULT_LEGACY_LOADOUT = ["pi-herdr-orchestrator", "engineering-excellence"];

//NOTE: default runner mirrors companion-transport defaultRunner hygiene:
//structured execFile with shell:false and bounded output; it resolves (never
//rejects) with an integer status so callers have one failure shape.
export function defaultRunner(argv) {
  const [file, ...args] = argv;
  return new Promise((resolvePromise) => {
    execFile(file, args, { encoding: "utf8", maxBuffer: 1024 * 1024, shell: false }, (error, stdout, stderr) => {
      if (error === null || error === undefined) {
        resolvePromise({ stdout: stdout ?? "", stderr: stderr ?? "", status: 0 });
        return;
      }
      const status = Number.isInteger(error.code) ? error.code : 1;
      resolvePromise({ stdout: error.stdout ?? "", stderr: error.stderr ?? String(stderr ?? ""), status, code: error.code });
    });
  });
}

function buildArgv({ taskText, role, limit, roots }) {
  const argv = ["pi-skill-fit", taskText];
  if (role) argv.push("--role", role);
  argv.push("--limit", String(limit), "--json");
  for (const root of [].concat(roots ?? [])) {
    if (root) argv.push("--roots", root);
  }
  return argv;
}

// Runner contract: async or sync function (argv) => string JSON |
// { stdout: string, status?: number } | parsed object with selected[].
function parseRunnerResult(result) {
  if (typeof result === "string") return JSON.parse(result);
  if (result !== null && typeof result === "object") {
    if (Number.isInteger(result.status) && result.status !== 0) throw new Error(`pi-skill-fit exit ${result.status}`);
    if (typeof result.stdout === "string") return JSON.parse(result.stdout);
    if (typeof result.stdout === "object" && result.stdout !== null) return result.stdout;
    return result;
  }
  throw new Error("runner returned a malformed result");
}

export async function planSkillLoadout({
  taskText,
  role,
  limit = 5,
  roots,
  availableSkills,
  legacyLoadout = DEFAULT_LEGACY_LOADOUT,
  runner,
} = {}) {
  const legacy = [...new Set((legacyLoadout ?? []).filter((name) => typeof name === "string" && name.length > 0 && name !== "!*"))];
  const legacyResult = (skillFit) => ({ skills: ["!*", ...legacy], skillFit });

  if (runner === null) return legacyResult("absent→legacy");
  if (typeof taskText !== "string" || taskText.trim() === "") return legacyResult("NOT RUN");

  let parsed;
  try {
    parsed = parseRunnerResult(await (runner ?? defaultRunner)(buildArgv({ taskText, role, limit, roots })));
  } catch {
    return legacyResult("NOT RUN");
  }
  if (parsed === null || typeof parsed !== "object" || !Array.isArray(parsed.selected)) {
    return legacyResult("NOT RUN");
  }

  const available = availableSkills ? new Set(availableSkills) : null;
  const seen = new Set(legacy);
  const ranked = [];
  for (const entry of parsed.selected) {
    const name = entry?.name;
    //NOTE: reject reset/negation selectors ("!*", "!foo"): appended after the
    //legacy loadout they would clear it, violating the never-drop invariant.
    if (typeof name !== "string" || name === "" || name.startsWith("!") || seen.has(name)) continue;
    if (available && !available.has(name)) continue;
    seen.add(name);
    ranked.push(name);
  }
  return { skills: ["!*", ...legacy, ...ranked], skillFit: "OK" };
}
