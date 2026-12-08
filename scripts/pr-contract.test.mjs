import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CONTRACT_PATH = ".github/pr-contract.json";
const TEMPLATE_PATH = ".github/pull_request_template.md";
const CONTRIBUTING_PATH = "CONTRIBUTING.md";

function readText(relativePath) {
  return readFileSync(join(ROOT, relativePath), "utf8");
}

function readJson(relativePath) {
  return JSON.parse(readText(relativePath));
}

const contract = readJson(CONTRACT_PATH);

function scriptNameFor(command) {
  const match = /^npm (?:run )?(\S+)$/.exec(command);
  return match === null ? null : match[1];
}

function isGitCommand(command) {
  if (!command.startsWith("git ")) return false;
  return spawnSync("git", ["--version"], { encoding: "utf8" }).status === 0;
}

test("the contract parses and carries every required key", () => {
  assert.equal(typeof contract.baseBranch, "string");
  assert.equal(typeof contract.branchPattern, "string");
  assert.ok(Array.isArray(contract.gate.commands));
  assert.ok(Array.isArray(contract.evidence.required));
  assert.equal(typeof contract.labels, "object");
  assert.equal(typeof contract.review.config, "string");
  assert.equal(typeof contract.review.configOptional, "boolean");
  assert.equal(typeof contract.review.rulesFile, "string");
});

test("every gate command resolves to a package.json script or the git binary", () => {
  const { scripts } = readJson("package.json");
  assert.ok(contract.gate.commands.length > 0);
  for (const command of contract.gate.commands) {
    assert.equal(typeof command, "string");
    const script = scriptNameFor(command);
    if (script !== null) {
      assert.equal(typeof scripts[script], "string", `${command}: package.json has no "${script}" script`);
      continue;
    }
    assert.ok(isGitCommand(command), `${command}: neither a package.json script nor a git command`);
  }
});

test("the base branch and branch pattern match the documented branch model", () => {
  assert.equal(contract.baseBranch, "dev");
  assert.equal(contract.branchPattern, "<type>/<short-description>");
  const contributing = readText(CONTRIBUTING_PATH);
  assert.ok(contributing.includes(`origin/${contract.baseBranch}`));
  assert.ok(contributing.includes(contract.branchPattern));
  for (const type of contract.branchTypes) {
    assert.ok(contributing.includes(`${type}/`), `${CONTRIBUTING_PATH} does not document the ${type}/ branch type`);
  }
});

test("labels require exactly one type label and the AFK label", () => {
  assert.ok(contract.labels.typeLabel.endsWith(":*"));
  assert.equal(contract.labels.exactlyOneTypeLabel, true);
  assert.ok(typeof contract.labels.afk === "string" && contract.labels.afk.length > 0);
});

test("every required path the contract references exists", () => {
  const required = [contract.review.rulesFile, contract.codeowners];
  for (const relativePath of required) {
    assert.ok(typeof relativePath === "string" && relativePath.length > 0);
    assert.ok(existsSync(join(ROOT, relativePath)), `${CONTRACT_PATH} references the missing file ${relativePath}`);
  }
});

test("an optional path is either absent or a regular file", () => {
  // The review hook sources .gga only when it exists; the provider lives in the
  // machine-local global config, so a fresh clone may legitimately lack it.
  assert.equal(contract.review.configOptional, true);
  const target = join(ROOT, contract.review.config);
  if (!existsSync(target)) return;
  assert.ok(statSync(target).isFile(), `${contract.review.config}: present but not a regular file`);
});

test("CODEOWNERS names an owner for every path", () => {
  const owners = readText(contract.codeowners)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  assert.equal(owners.length, 1);
  assert.match(owners[0], /^\*\s+[^\s/]+$/);
});

test("the contributing guide and the pull request template point at the contract", () => {
  for (const relativePath of [CONTRIBUTING_PATH, TEMPLATE_PATH]) {
    assert.ok(readText(relativePath).includes("pr-contract.json"), `${relativePath} does not point at ${CONTRACT_PATH}`);
  }
});
