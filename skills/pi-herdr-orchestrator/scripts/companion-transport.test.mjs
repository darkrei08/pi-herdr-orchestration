import assert from "node:assert/strict";
import { test } from "node:test";
import { runCli } from "./companion-controller.mjs";
import {
  buildAgentStartArgv,
  buildCloseArgv,
  buildPromptArgv,
  buildSplitArgv,
  executeTransport,
} from "./companion-transport.mjs";

const IDENTITY = "companion-example-aaaaaaaaaaaa";
const MODEL_OK = { role: "companion", model: "x/y", effort: "low", source: "pi-model-fit", evidenceFresh: true };
const MODEL_STALE = { role: "companion", model: "x/y", effort: "low", source: "pi-model-fit", evidenceFresh: false };

function baseArgs(overrides = {}) {
  return {
    leadPaneId: "lead-1",
    identity: IDENTITY,
    modelRecord: MODEL_OK,
    promptText: "where are we?",
    requestId: "req-1",
    ...overrides,
  };
}

//NOTE: fake runner records every argv and answers by prefix; mutation calls are everything except the version probe.
function fakeRunner(handler) {
  const calls = [];
  const runner = async (argv) => {
    calls.push([...argv]);
    return handler(argv);
  };
  return { calls, runner };
}

function happyHandler(splitStdout = JSON.stringify({ pane_id: "new-pane-9" })) {
  return (argv) => {
    if (argv[1] === "--version") return { stdout: "herdr 0.9.5", stderr: "", status: 0 };
    if (argv[2] === "split") return { stdout: splitStdout, stderr: "", status: 0 };
    return { stdout: "", stderr: "", status: 0 };
  };
}

const mutationsOf = (calls) => calls.filter((argv) => !(argv[1] === "--version"));

test("split builder carries --no-focus and the explicit lead pane, and refuses missing/whitespace lead panes", () => {
  //NOTE: --direction right is part of the argv because Herdr 0.9.5 rejects split without it (live-probe verified usage error); --no-focus and the explicit lead pane remain mandatory.
  assert.deepEqual(buildSplitArgv({ leadPaneId: "lead-1" }), ["herdr", "pane", "split", "lead-1", "--direction", "right", "--no-focus"]);
  for (const leadPaneId of [undefined, null, "", "   ", "a b", "a\tb"]) {
    const refused = buildSplitArgv({ leadPaneId });
    assert.equal(refused.status, "BLOCKED", JSON.stringify(leadPaneId));
    assert.equal(Array.isArray(refused), false);
  }
});

test("agent-start builder passes the gated model/effort to pi after -- and refuses a BLOCKED (stale) gate", () => {
  const argv = buildAgentStartArgv({ paneId: "new-pane-9", identity: IDENTITY, modelRecord: MODEL_OK });
  assert.deepEqual(argv.slice(0, 8), ["herdr", "agent", "start", IDENTITY, "--kind", "pi", "--pane", "new-pane-9"]);
  assert.equal(argv[8], "--");
  assert.ok(argv.includes("--model"));
  assert.ok(argv.includes("x/y"));
  assert.ok(argv.includes("--thinking"));
  assert.ok(argv.includes("low"));
  const refused = buildAgentStartArgv({ paneId: "new-pane-9", identity: IDENTITY, modelRecord: MODEL_STALE });
  assert.equal(refused.status, "BLOCKED");
  assert.match(refused.reason, /stale/);
  assert.equal(buildPromptArgv({ paneId: "p 1", requestId: "r1", identity: IDENTITY, text: "hi" }).status, "BLOCKED");
});

test("prompt and close builders embed request/identity markers and stay structured argv", () => {
  const prompt = buildPromptArgv({ paneId: "new-pane-9", requestId: "req-1", identity: IDENTITY, text: "where are we?" });
  assert.deepEqual(prompt.slice(0, 4), ["herdr", "agent", "prompt", "new-pane-9"]);
  assert.match(prompt[4], /companion-example-aaaaaaaaaaaa/);
  assert.match(prompt[4], /req-1/);
  assert.match(prompt[4], /where are we\?/);
  assert.deepEqual(buildCloseArgv({ paneId: "new-pane-9" }), ["herdr", "pane", "close", "new-pane-9"]);
  assert.equal(buildCloseArgv({ paneId: "" }).status, "BLOCKED");
});

test("dry-run is the default, never calls the runner, and carries paneEnv", async () => {
  const { calls, runner } = fakeRunner(() => { throw new Error("runner must not be called in dry-run"); });
  const result = await executeTransport(baseArgs({ runner }));
  assert.equal(result.status, "DRY_RUN");
  assert.deepEqual(result.executed, []);
  assert.deepEqual(calls, []);
  assert.equal(result.paneEnv.NODE_OPTIONS, "--max-old-space-size=1024");
  assert.equal(result.planned.length, 3);
  assert.deepEqual(result.planned[0].slice(0, 7), ["herdr", "pane", "split", "lead-1", "--direction", "right", "--no-focus"]);
  assert.ok(result.planned[0].includes("--env"));
  assert.ok(result.planned[0].includes("NODE_OPTIONS=--max-old-space-size=1024"));
});

test("missing lead pane is refused in dry-run and live mode without any runner call", async () => {
  const { calls, runner } = fakeRunner(happyHandler());
  const dry = await executeTransport(baseArgs({ leadPaneId: "", runner }));
  assert.equal(dry.status, "BLOCKED");
  const live = await executeTransport(baseArgs({ leadPaneId: "a b", runner, live: true }));
  assert.equal(live.status, "BLOCKED");
  const gated = await executeTransport(baseArgs({ modelRecord: MODEL_STALE, runner, live: true }));
  assert.equal(gated.status, "BLOCKED");
  assert.deepEqual(calls, []);
});

test("live happy path probes, splits, starts and prompts in order, parsing the new pane id from split JSON", async () => {
  const { calls, runner } = fakeRunner(happyHandler());
  const result = await executeTransport(baseArgs({ runner, live: true }));
  assert.equal(result.status, "OK", JSON.stringify(result));
  assert.equal(result.paneId, "new-pane-9");
  assert.equal(result.requestId, "req-1");
  assert.equal(result.paneEnv.NODE_OPTIONS, "--max-old-space-size=1024");
  const kinds = calls.map((argv) => argv.slice(1, 3).join(" "));
  assert.deepEqual(kinds, ["--version", "pane split", "agent start", "agent prompt"]);
  assert.ok(calls[2].includes("new-pane-9"));
  assert.ok(calls[3].includes("new-pane-9"));
});

test("live split envelope result.pane.pane_id is parsed, never the top-level request id", async () => {
  //NOTE: fixture is the exact Herdr 0.9.5 live-probe envelope shape; top-level id is the request id "cli:pane:split".
  const envelope = JSON.stringify({ id: "cli:pane:split", result: { pane: { pane_id: "w1GM:p5", focused: false }, type: "pane_info" } });
  const { calls, runner } = fakeRunner(happyHandler(envelope));
  const result = await executeTransport(baseArgs({ runner, live: true }));
  assert.equal(result.status, "OK", JSON.stringify(result));
  assert.equal(result.paneId, "w1GM:p5");
  assert.equal(calls.some((argv) => argv.includes("cli:pane:split")), false);
});

test("unparseable split stdout is UNKNOWN and aborts before agent start", async () => {
  const { calls, runner } = fakeRunner(happyHandler("not json at all"));
  const result = await executeTransport(baseArgs({ runner, live: true }));
  assert.equal(result.status, "UNKNOWN");
  assert.equal(result.failedStep, "split");
  assert.equal(result.cleanup, "not-needed");
  assert.deepEqual(mutationsOf(calls).map((argv) => argv[2]), ["split"]);
});

test("duplicate prompt is suppressed: split+start still run, prompt is not resent", async () => {
  const { calls, runner } = fakeRunner(happyHandler());
  const priorRequests = [{ requestId: "req-1", identityName: IDENTITY }];
  const result = await executeTransport(baseArgs({ runner, live: true, priorRequests }));
  assert.equal(result.status, "OK", JSON.stringify(result));
  assert.equal(result.duplicateSuppressed, true);
  assert.equal(calls.some((argv) => argv[2] === "prompt"), false);
});

test("agent-start failure after pane creation triggers owned cleanup close", async () => {
  const handler = (argv) => {
    if (argv[1] === "--version") return { stdout: "herdr 0.9.5", stderr: "", status: 0 };
    if (argv[2] === "split") return { stdout: JSON.stringify({ pane_id: "new-pane-9" }), stderr: "", status: 0 };
    if (argv[2] === "start") return { stdout: "", stderr: "boom", status: 1 };
    return { stdout: "", stderr: "", status: 0 };
  };
  const { calls, runner } = fakeRunner(handler);
  const ownedSessions = [{ name: IDENTITY, paneId: "new-pane-9", owned: true }];
  const result = await executeTransport(baseArgs({ runner, live: true, ownedSessions }));
  assert.equal(result.status, "UNKNOWN", JSON.stringify(result));
  assert.equal(result.failedStep, "agent-start");
  assert.equal(result.cleanup, "done");
  assert.deepEqual(calls.at(-1), ["herdr", "pane", "close", "new-pane-9"]);
});

test("unowned close is refused on step failure: cleanup refused and no close argv is sent", async () => {
  const handler = (argv) => {
    if (argv[1] === "--version") return { stdout: "herdr 0.9.5", stderr: "", status: 0 };
    if (argv[2] === "split") return { stdout: JSON.stringify({ pane_id: "new-pane-9" }), stderr: "", status: 0 };
    if (argv[2] === "start") return { stdout: "", stderr: "boom", status: 1 };
    return { stdout: "", stderr: "", status: 0 };
  };
  const { calls, runner } = fakeRunner(handler);
  const result = await executeTransport(baseArgs({ runner, live: true, ownedSessions: [] }));
  assert.equal(result.status, "UNKNOWN", JSON.stringify(result));
  assert.equal(result.failedStep, "agent-start");
  assert.equal(result.cleanup, "refused");
  assert.equal(calls.some((argv) => argv[2] === "close"), false);
});

test("failing cleanup close is reported as cleanup failed, never claimed done", async () => {
  const handler = (argv) => {
    if (argv[1] === "--version") return { stdout: "herdr 0.9.5", stderr: "", status: 0 };
    if (argv[2] === "split") return { stdout: JSON.stringify({ pane_id: "new-pane-9" }), stderr: "", status: 0 };
    if (argv[2] === "start") return { stdout: "", stderr: "boom", status: 1 };
    if (argv[2] === "close") return { stdout: "", stderr: "close boom", status: 1 };
    return { stdout: "", stderr: "", status: 0 };
  };
  const { runner } = fakeRunner(handler);
  const ownedSessions = [{ name: IDENTITY, paneId: "new-pane-9", owned: true }];
  const result = await executeTransport(baseArgs({ runner, live: true, ownedSessions }));
  assert.equal(result.status, "UNKNOWN", JSON.stringify(result));
  assert.equal(result.failedStep, "agent-start");
  assert.equal(result.cleanup, "failed");
  assert.match(result.cleanupReason, /cleanup close failed/);
});

test("split stdout carrying only a top-level request id is UNKNOWN, never adopted as pane id", async () => {
  const { calls, runner } = fakeRunner(happyHandler(JSON.stringify({ id: "cli:pane:split" })));
  const result = await executeTransport(baseArgs({ runner, live: true }));
  assert.equal(result.status, "UNKNOWN", JSON.stringify(result));
  assert.equal(result.failedStep, "split");
  assert.equal(calls.some((argv) => argv[2] === "start"), false);
});

test("non-ENOENT probe failure is UNKNOWN (present but broken herdr), zero mutations", async () => {
  const { calls, runner } = fakeRunner(() => { throw new Error("probe boom"); });
  const result = await executeTransport(baseArgs({ runner, live: true }));
  assert.equal(result.status, "UNKNOWN", JSON.stringify(result));
  assert.deepEqual(mutationsOf(calls), []);
});

test("ENOENT on the version probe is NOT_APPLICABLE with zero mutation calls", async () => {
  const enoent = new Error("spawn herdr ENOENT");
  enoent.code = "ENOENT";
  const { calls, runner } = fakeRunner(() => { throw enoent; });
  const result = await executeTransport(baseArgs({ runner, live: true }));
  assert.equal(result.status, "NOT_APPLICABLE");
  assert.deepEqual(mutationsOf(calls), []);
});

test("controller CLI transport: dry-run exits 0 with planned argv, live without lead pane is BLOCKED exit 2", () => {
  const modelJson = JSON.stringify(MODEL_OK);
  const dry = runCli(["transport", "--lead-pane", "lead-1", "--identity", IDENTITY, "--model-json", modelJson, "--request-id", "req-1", "--prompt-text", "where are we?"]);
  assert.equal(dry.exitCode, 0, JSON.stringify(dry));
  assert.equal(dry.payload.status, "DRY_RUN");
  assert.equal(dry.payload.planned[0][2], "split");
  const liveNoLead = runCli(["transport", "--execute-live", "--identity", IDENTITY, "--model-json", modelJson, "--request-id", "req-1", "--prompt-text", "hi"]);
  assert.equal(liveNoLead.exitCode, 2);
  assert.equal(liveNoLead.payload.status, "BLOCKED");
  const dryNoLead = runCli(["transport", "--identity", IDENTITY, "--model-json", modelJson, "--request-id", "req-1", "--prompt-text", "hi"]);
  assert.equal(dryNoLead.exitCode, 2);
  assert.equal(dryNoLead.payload.status, "BLOCKED");
});
