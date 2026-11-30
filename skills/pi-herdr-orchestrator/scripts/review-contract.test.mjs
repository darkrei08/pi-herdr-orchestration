import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolveTicketSupervision, thinkingLevel } from "./resolve-ticket-supervision.mjs";

const protocol = readFileSync(new URL("../references/state-protocol.md", import.meta.url), "utf8");

test("state protocol documents the portable reviewer-profile digest", () => {
  assert.match(protocol, /recomputes the configuration digest from candidate `AGENTS\.md` and the tracked `skills\/pi-herdr-orchestrator\/reviewer-profile\.gga`/);
  assert.match(protocol, /machine-local `\.gga` bytes are intentionally excluded/);
  assert.doesNotMatch(protocol, /candidate `AGENTS\.md` plus the current project `\.gga` bytes/);
});

function readJson(relativePath) {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8"));
}

test("ticket supervision config references pi-ext-roles aliases without duplicating models", () => {
  const config = readJson("../../../config/ticket-supervision.json");
  assert.equal(config.schema, "pi-herdr-orchestration/ticket-supervision/v1");
  assert.equal(config.aliasSource, "pi-ext-roles.modelAliases");
  assert.notEqual(config.producer.role, config.supervisor.role);
  assert.notEqual(config.producer.alias, config.supervisor.alias);
  assert.doesNotMatch(JSON.stringify(config), /opencode-go|cliproxyapi|deepseek|gemini|claude/);
  assert.equal(thinkingLevel("provider/model:high"), "high");
  assert.equal(thinkingLevel("provider/model"), null);
});

test("ticket supervision resolves roles from pi-ext-roles settings and blocks identical models", () => {
  const dir = mkdtempSync(join(tmpdir(), "ticket-supervision-"));
  const configPath = join(dir, "config.json");
  const settingsPath = join(dir, "settings.json");
  const config = {
    schema: "pi-herdr-orchestration/ticket-supervision/v1",
    aliasSource: "pi-ext-roles.modelAliases",
    producer: { role: "developer", alias: "developer-model" },
    supervisor: { role: "reviewer", alias: "reviewer-model" },
  };

  try {
    writeFileSync(configPath, JSON.stringify(config));
    writeFileSync(settingsPath, JSON.stringify({
      modelAliases: {
        "developer-model": "opencode-go/deepseek-v4.1-flash:high",
        "reviewer-model": "cliproxyapi/gemini-4-hydrogen-xhigh",
      },
    }));

    const resolved = resolveTicketSupervision(configPath, settingsPath);
    assert.equal(resolved.producer.model, "opencode-go/deepseek-v4.1-flash:high");
    assert.equal(resolved.producer.effort, "high");
    assert.equal(resolved.supervisor.model, "cliproxyapi/gemini-4-hydrogen-xhigh");
    assert.equal(resolved.supervisor.effort, null);
    assert.notEqual(resolved.producer.model, resolved.supervisor.model);

    writeFileSync(settingsPath, JSON.stringify({
      modelAliases: {
        "developer-model": "shared/model:high",
        "reviewer-model": "shared/model:high",
      },
    }));
    assert.throws(() => resolveTicketSupervision(configPath, settingsPath), /TICKET_SUPERVISION_NOT_DISTINCT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("ticket supervision blocks partial alias targets that share a model or effort", () => {
  const dir = mkdtempSync(join(tmpdir(), "ticket-supervision-distinct-"));
  const configPath = join(dir, "config.json");
  const settingsPath = join(dir, "settings.json");
  const config = {
    schema: "pi-herdr-orchestration/ticket-supervision/v1",
    aliasSource: "pi-ext-roles.modelAliases",
    producer: { role: "developer", alias: "developer-model" },
    supervisor: { role: "reviewer", alias: "reviewer-model" },
  };
  writeFileSync(configPath, JSON.stringify(config));

  const cases = [
    {
      name: "same physical model with different effort",
      aliases: {
        "developer-model": "shared/model:high",
        "reviewer-model": "shared/model:low",
      },
    },
    {
      name: "different physical models with the same effort",
      aliases: {
        "developer-model": "provider/a:high",
        "reviewer-model": "provider/b:high",
      },
    },
  ];

  try {
    for (const { aliases } of cases) {
      writeFileSync(settingsPath, JSON.stringify({ modelAliases: aliases }));
      assert.throws(
        () => resolveTicketSupervision(configPath, settingsPath),
        /TICKET_SUPERVISION_NOT_DISTINCT/,
      );
    }

    writeFileSync(configPath, JSON.stringify({
      ...config,
      supervisor: { role: "reviewer", alias: "developer-model" },
    }));
    writeFileSync(settingsPath, JSON.stringify({
      modelAliases: { "developer-model": "provider/a:high" },
    }));
    assert.throws(
      () => resolveTicketSupervision(configPath, settingsPath),
      /TICKET_SUPERVISION_NOT_DISTINCT/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("flow phases place supervise between spec and implement", () => {
  const phases = readJson("../../../scripts/flow-phases.json");
  const ids = phases.phases.map((phase) => phase.id);
  assert.equal(ids[ids.indexOf("spec") + 1], "supervise");
  assert.equal(ids[ids.indexOf("supervise") + 1], "implement");
});

test("reviewer profile points at the supervisor alias", () => {
  const profile = readFileSync(new URL("../reviewer-profile.gga", import.meta.url), "utf8");
  assert.match(profile, /^PROVIDER="kilo:reviewer-model"$/m);
});

test("ticket supervision resolves the default settings from HOME", () => {
  const dir = mkdtempSync(join(tmpdir(), "ticket-supervision-home-"));
  const home = join(dir, "home");
  const settingsPath = join(home, ".pi", "agent", "pi-ext-roles", "settings.json");
  const configPath = join(dir, "config.json");
  mkdirSync(dirname(settingsPath), { recursive: true });
  writeFileSync(configPath, JSON.stringify({
    schema: "pi-herdr-orchestration/ticket-supervision/v1",
    aliasSource: "pi-ext-roles.modelAliases",
    producer: { role: "developer", alias: "producer-model" },
    supervisor: { role: "reviewer", alias: "supervisor-model" },
  }));
  writeFileSync(settingsPath, JSON.stringify({
    modelAliases: { "producer-model": "provider/a:high", "supervisor-model": "provider/b" },
  }));
  const resolverPath = fileURLToPath(new URL("./resolve-ticket-supervision.mjs", import.meta.url));

  try {
    const result = spawnSync(process.execPath, [resolverPath, configPath], {
      cwd: dir,
      env: { ...process.env, HOME: home, USERPROFILE: home },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    const resolved = JSON.parse(result.stdout);
    assert.equal(resolved.producer.alias, "producer-model");
    assert.equal(resolved.supervisor.alias, "supervisor-model");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("role configuration delegates to pi-ext-roles without duplicate definitions", () => {
  const routing = readFileSync(new URL("../references/routing.md", import.meta.url), "utf8");
  const readme = readFileSync(new URL("../../../README.md", import.meta.url), "utf8");
  const stateProtocol = readFileSync(new URL("../references/state-protocol.md", import.meta.url), "utf8");
  assert.doesNotMatch(routing, /Canonical PiWorkflow role-to-model matrix/);
  assert.doesNotMatch(routing, /cliproxyapi\/|opencode-go\//);
  assert.match(routing, /pi-ext-roles/);
  assert.match(routing, /pi-role --identify/);
  assert.doesNotMatch(readme, /"role": "implementer"/);
  assert.doesNotMatch(stateProtocol, /"role": "implementer"/);
});

test("reviewer loadout always combines bug hunt skills with GGA", () => {
  const routing = readFileSync(new URL("../references/routing.md", import.meta.url), "utf8");
  const skill = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
  for (const required of ["bug-bounty", "bb-methodology", "triage-validation", "evidence-hygiene", "regression-hunting", "gga"]) {
    assert.ok(routing.includes(required), `routing must include ${required}`);
    assert.ok(skill.includes(required), `SKILL.md must include ${required}`);
  }
  assert.match(routing, /gga run --no-cache/);
  assert.match(skill, /gga run --no-cache/);
});
