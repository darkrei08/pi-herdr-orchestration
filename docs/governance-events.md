# Governance events (SSG initial catalog)

Pure, schema-first catalog and validator in
`skills/pi-herdr-orchestrator/scripts/governance-events.mjs`
(schema `governance-events/1`). Read-only access is exposed through
`scripts/pi-harness-governance.mjs` as `events` and `events validate <file.json>`.

An event is a plain object:

```json
{
  "name": "governance.ticket.opened",
  "actor": "master",
  "occurredAt": "2026-01-01T12:00:00.000Z",
  "evidence": { "ticketRef": "#42" }
}
```

Evidence fields may also be carried at the top level instead of under
`evidence`; `occurredAt` is optional. When present it must parse as a date
and must not be more than five minutes in the future relative to `now`
(the validator's second argument, defaulting to the current time).

## Catalog

| Event | Owner (eligible actor) | Required evidence |
| --- | --- | --- |
| `governance.ticket.opened` | `master` | `ticketRef` |
| `governance.ticket.claimed` | `developer` | `ticketRef`, `runId` |
| `governance.candidate.ready` | `developer` | `ticketRef`, `commitSha`, `evidenceRef` |
| `governance.ticket.unblocked` | `master` | `ticketRef`, `evidenceRef` |
| `governance.review.passed` | `reviewer` | `ticketRef`, `commitSha`, `evidenceRef` |
| `governance.review.failed` | `reviewer` | `ticketRef`, `commitSha`, `evidenceRef` |
| `governance.verification.completed` | `verifier` | `ticketRef`, `commitSha`, `evidenceRef` |
| `governance.gate.blocked` | `controller` | `ticketRef`, `freeText` |
| `governance.integration.merged` | `master` | `ticketRef`, `commitSha` |
| `governance.release.published` | `master` | `versionTag`, `commitSha` |
| `governance.companion.opened` | `lead` | `paneId`, `evidenceRef` |
| `governance.companion.closed` | `lead` | `paneId` |

Each definition carries `name`, `owner`, `eligibleActors` (currently the
owner alone; the owner is always eligible), `requiredEvidence` entries of
`{field, kind}`, and a `description`. Actors are drawn from `master`,
`lead`, `developer`, `reviewer`, `verifier`, and `controller`.
`listGovernanceEvents()` returns a deep copy; mutating it never affects
the catalog.

## Evidence kinds and validation errors

| Kind | Format |
| --- | --- |
| `commitSha` | `/^[0-9a-f]{40}$/` |
| `evidenceRef` | `/^ref:sha256:[0-9a-f]{64}$/` |
| `runId` | non-empty string |
| `paneId` | non-empty string without whitespace |
| `ticketRef` | `#<n>`, `I#<n>`, or `PR#<n>` |
| `versionTag` | `/^v\d+\.\d+\.\d+$/` |
| `freeText` | non-empty string |

`validateGovernanceEvent(event, { now } = {})` returns
`{ valid, errors }` with distinct coded errors: `UNKNOWN_EVENT` (name is
not in the catalog, or the event is not an object), `INELIGIBLE_ACTOR`
(actor missing or not eligible for the event), `MISSING_EVIDENCE:<field>`
(undefined or null), `BAD_FORMAT:<field>:<kind>`, and `BAD_TIMESTAMP`
(unparseable, or more than five minutes in the future).

## CLI

- `node scripts/pi-harness-governance.mjs events` prints
  `{command, schema, events}` on stdout, exit 0.
- `node scripts/pi-harness-governance.mjs events validate <file.json>` prints
  `{command, valid, errors}` on stdout: exit 0 when valid, 1 when invalid,
  and 2 for usage or unreadable/unparseable input (JSON error on stderr,
  following the existing CLI conventions).

Paths resolve relative to `--repo` (default cwd) when not absolute.

## Non-goals (this slice)

- No event engine: nothing dispatches, persists, or routes events.
- No emitter side effects: emitting an event changes no state.
- No cascade and no recursive triggers: an event never causes another event.
- No auto-authorization: a valid event shape grants no permission; gates
  and authorization stay with their existing owners.
