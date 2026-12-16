import assert from "node:assert/strict";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import test from "node:test";
import {
  buildReport,
  chunkMessage,
  formatTelegramMessage,
  loadConfig,
  redactSecrets,
  sendMessage,
} from "./telegram-report.mjs";

const input = {
  title: "Evidence update",
  sessions: [
    { name: "lead", status: "working", pane: "wK0:p4" },
    { name: "cron", status: "idle", pane: "wS2:p9" },
  ],
  evidence: ["git diff --check exit 0", "herdr 0.9.5"],
  blockers: ["gentle-ai doctor degraded"],
  waiting: ["CI runner"],
  next: ["approve npm update"],
  tasks: ["T1 research", "T2 report model", "T3 Telegram sender"],
  coulomb: "NOT FOUND in repository",
  text: "No managed files changed",
};

test("buildReport keeps date, sessions, coulomb, text and task list", () => {
  const report = buildReport(input, new Date("2026-11-28T09:30:00.000Z"));
  assert.equal(report.date, "2026-11-28T09:30:00.000Z");
  assert.equal(report.sessions.length, 2);
  assert.equal(report.coulomb, "NOT FOUND in repository");
  assert.equal(report.text, "No managed files changed");
  assert.equal(report.tasks.length, 3);
});

test("formatTelegramMessage escapes HTML, adds stable key and caps sections", () => {
  const report = buildReport({
    ...input,
    text: "<token> & secrets",
    tasks: Array.from({ length: 8 }, (_, i) => `T${i + 1}`),
  }, new Date("2026-11-28T09:30:00.000Z"));
  const message = formatTelegramMessage(report);
  assert.match(message, /<b>REPORT Evidence update<\/b>/);
  assert.match(message, /key: sha256:[a-f0-9]{12}/);
  assert.match(message, /&lt;token&gt; &amp; secrets/);
  assert.match(message, /T5/);
  assert.equal(message.includes("T6"), false);
});

test("redactSecrets masks a bot token without echoing it", () => {
  const token = "123456:ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefgh";
  const redacted = redactSecrets(`call https://api.telegram.org/bot${token}/sendMessage`, token);
  assert.equal(redacted, "call https://api.telegram.org/bot***/sendMessage");
  assert.equal(redacted.includes(token), false);
});

test("chunkMessage labels parts and stays under the limit", () => {
  const chunks = chunkMessage("line one\nline two\nline three", 22);
  assert.equal(chunks.length > 1, true);
  assert.match(chunks[0], /part 1\/\d/);
  for (const chunk of chunks) assert.equal(chunk.length <= 22, true);
});

test("loadConfig reads key=value and rejects missing fields without echoing values", () => {
  const path = new URL("./fixtures/.env.telegram.test", import.meta.url);
  mkdirSync(new URL("./fixtures/", import.meta.url), { recursive: true });
  writeFileSync(path, "TELEGRAM_BOT_TOKEN=fake-token\nTELEGRAM_CHAT_ID=123\n");
  assert.deepEqual(loadConfig(path.pathname), { token: "fake-token", chatId: "123" });
  writeFileSync(path, "\n");
  assert.throws(() => loadConfig(path.pathname), /Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID/);
  unlinkSync(path);
});

test("sendMessage posts HTML and handles 429 without leaking the URL", async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return { status: 429, ok: false, json: async () => ({ parameters: { retry_after: 3 } }) };
  };
  let error;
  try {
    await sendMessage({ config: { token: "123:fake", chatId: "42" }, text: "hello", fetchImpl });
  } catch (caught) {
    error = caught;
  }
  assert.match(error?.message ?? "", /retry after 3 seconds/i);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.body.includes('"parse_mode":"HTML"'), true);
  assert.equal(error.message.includes("123:fake"), false);
  assert.equal(error.message.includes("api.telegram.org"), false);
});
