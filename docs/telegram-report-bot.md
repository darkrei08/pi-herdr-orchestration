# Telegram evidence report bot

`scripts/telegram-report.mjs` sends a compact, human-actionable status report to Telegram.

## Input

Create a JSON file with these fields:

```json
{
  "title": "Evidence update",
  "sessions": [{ "name": "lead", "status": "working", "pane": "wK0:p4" }],
  "evidence": ["git diff --check exit 0"],
  "blockers": ["gentle-ai doctor degraded"],
  "waiting": ["CI runner"],
  "next": ["approve npm update"],
  "tasks": ["T1 research"],
  "coulomb": "NOT FOUND in repository",
  "text": "No managed files changed"
}
```

Each section shows at most five items. The message starts with a stable `sha256` key so repeated updates can be reconciled.

## Commands

```bash
npm run telegram:report -- --input report.json --dry-run
herdr agent list > /tmp/herdr-agents.json
npm run telegram:report -- --input report.json --herdr-json /tmp/herdr-agents.json --dry-run
npm run telegram:report -- --input report.json --herdr-json /tmp/herdr-agents.json --send
```

`--dry-run` prints the formatted message only. `--send` loads the shared local config and posts to Telegram.

## Local configuration

The default config is outside the repository so every Pi session can use it:

```text
/root/.config/pi-herdr-orchestration/telegram.env
```

Format:

```text
TELEGRAM_BOT_TOKEN=<token>
TELEGRAM_CHAT_ID=<chat-id>
```

Keep it mode `600`. Use `--config <path>` only for an isolated test config. Do not pass either value on the command line. The script never prints the token, the request URL, or response bodies.

## Formatting and reliability

- HTML parse mode with escaping of `&`, `<` and `>`.
- Long messages are split below the 4096-character Bot API limit using `part n/N` labels.
- HTTP 429 errors report `retry_after` without exposing the URL.
- A stable content key is included in the message header; Telegram has no native `sendMessage` idempotency key, so the key supports human and downstream dedup.

## Sources

- Telegram Bot API `sendMessage`, formatting options and error handling: https://core.telegram.org/bots/api
- Telegram `editMessageText`: https://core.telegram.org/bots/api#editmessagetext
- Telegram bot token handling: https://core.telegram.org/bots/features
- Google SRE incident communications: https://sre.google/workbook/incident-response/
- Atlassian incident communication guidance: https://www.atlassian.com/incident-management/incident-communication
- OWASP secrets management: https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
- OWASP logging guidance: https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html
