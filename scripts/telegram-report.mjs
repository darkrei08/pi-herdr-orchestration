import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const DEFAULT_CHUNK_LIMIT = 3000;
const MAX_ITEMS_PER_SECTION = 5;
const DEFAULT_CONFIG_PATH = "/root/.config/pi-herdr-orchestration/telegram.env";

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function redactSecrets(text, token) {
  let out = String(text ?? "");
  if (token) {
    out = out.split(`bot${token}`).join("bot***");
    out = out.split(token).join("***");
  }
  return out.replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}\b/g, "bot***");
}

function stableKey(text) {
  return createHash("sha256").update(redactSecrets(text)).digest("hex").slice(0, 12);
}

function list(value) {
  return Array.isArray(value) ? value : value ? [value] : [];
}

export function buildReport(input, now = new Date()) {
  return {
    title: input.title ?? "Evidence report",
    date: now.toISOString(),
    sessions: list(input.sessions),
    evidence: list(input.evidence),
    blockers: list(input.blockers),
    waiting: list(input.waiting),
    next: list(input.next),
    tasks: list(input.tasks),
    coulomb: input.coulomb ?? "NOT FOUND in repository",
    text: input.text ?? "",
  };
}

function section(title, items, marker = "-") {
  const rows = list(items).slice(0, MAX_ITEMS_PER_SECTION).map((item) => `${marker} ${escapeHtml(item)}`);
  return [`<b>${title}</b>`, ...(rows.length ? rows : ["none"]), ""].join("\n");
}

export function formatTelegramMessage(report) {
  const canonical = JSON.stringify(report);
  const key = stableKey(canonical);
  return [
    `<b>REPORT ${escapeHtml(report.title)}</b>`,
    `Date: ${escapeHtml(report.date)} | key: sha256:${key}`,
    "",
    section("Sessions", report.sessions.map((s) => `${s.name ?? s.pane ?? "session"} [${s.status ?? "unknown"}] ${s.pane ?? ""}`.trim())),
    section("Blocking evidence", report.blockers),
    section("Waiting", report.waiting),
    section("Next actions", report.next, "[ ]"),
    section("Task list", report.tasks, "[ ]"),
    section("Coulomb", [report.coulomb]),
    section("Text", [report.text]),
  ].join("\n");
}

export function chunkMessage(text, limit = DEFAULT_CHUNK_LIMIT) {
  const bodyLimit = Math.max(10, limit - 40);
  const parts = [];
  let current = "";
  for (const line of String(text).split("\n")) {
    let remaining = line;
    while (remaining.length > bodyLimit) {
      if (current) {
        parts.push(current);
        current = "";
      }
      parts.push(remaining.slice(0, bodyLimit));
      remaining = remaining.slice(bodyLimit);
    }
    const candidate = current ? `${current}\n${remaining}` : remaining;
    if (candidate.length > bodyLimit) {
      parts.push(current);
      current = remaining;
    } else {
      current = candidate;
    }
  }
  if (current) parts.push(current);
  if (!parts.length) parts.push("");
  return parts.map((part, index) => `${part}\n(part ${index + 1}/${parts.length})`);
}

export function loadConfig(path) {
  const raw = readFileSync(path, "utf8");
  const values = {};
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator < 0) continue;
    values[trimmed.slice(0, separator).trim()] = trimmed.slice(separator + 1).trim().replace(/^["']|["']$/g, "");
  }
  const token = values.TELEGRAM_BOT_TOKEN;
  const chatId = values.TELEGRAM_CHAT_ID;
  if (!token || !chatId) throw new Error("Missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID");
  return { token, chatId };
}

export function herdrSessions(json) {
  return list(json?.result?.agents).map((agent) => ({
    name: agent.name ?? agent.pane_id ?? "session",
    status: agent.agent_status ?? "unknown",
    pane: agent.pane_id ?? "",
  }));
}

export async function sendMessage({ config, text, fetchImpl = fetch, chunkLimit = DEFAULT_CHUNK_LIMIT }) {
  if (!config?.token || !config?.chatId) throw new Error("Missing Telegram configuration");
  const chunks = chunkMessage(text, chunkLimit);
  const endpoint = `https://api.telegram.org/bot${config.token}/sendMessage`;
  const sent = [];
  for (const [index, chunk] of chunks.entries()) {
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: config.chatId,
        text: chunk,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
    });
    if (response.status === 429) {
      let retryAfter = 1;
      try {
        const body = await response.json();
        retryAfter = Number(body?.parameters?.retry_after) || 1;
      } catch {
        retryAfter = 1;
      }
      throw new Error(`Telegram rate limit: retry after ${retryAfter} seconds`);
    }
    if (!response.ok) throw new Error(`Telegram API error ${response.status}`);
    let messageId = null;
    try {
      const body = await response.json();
      messageId = body?.result?.message_id ?? null;
    } catch {
      messageId = null;
    }
    sent.push({ part: index + 1, message_id: messageId });
  }
  return sent;
}

function parseArgs(argv) {
  const args = { send: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--send") args.send = true;
    else if (arg === "--dry-run") args.send = false;
    else if (arg === "--help") args.help = true;
    else if (["--input", "--config", "--herdr-json"].includes(arg)) {
      args[arg.slice(2)] = argv[++i];
    } else throw new Error(`unknown argument ${arg}`);
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    process.stdout.write(`usage: telegram-report.mjs [--input report.json] [--herdr-json herdr.json] [--config ${DEFAULT_CONFIG_PATH}] [--dry-run|--send]\n`);
    return;
  }
  const source = args.input ?? "-";
  const raw = source === "-" ? readFileSync(0, "utf8") : readFileSync(source, "utf8");
  const input = JSON.parse(raw);
  if (args.herdrJson) {
    input.sessions = [...list(input.sessions), ...herdrSessions(JSON.parse(readFileSync(args.herdrJson, "utf8")))];
  }
  const message = formatTelegramMessage(buildReport(input));
  if (!args.send) {
    process.stdout.write(`${message}\n`);
    return;
  }
  const config = loadConfig(args.config ?? DEFAULT_CONFIG_PATH);
  const sent = await sendMessage({ config, text: message });
  process.stdout.write(`Sent ${sent.length} Telegram message(s)\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
