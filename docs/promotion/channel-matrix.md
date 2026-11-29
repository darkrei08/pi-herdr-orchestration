# Promotion channel matrix (issue #130)

Status: **preparation only**. This file records candidate destinations and gates; it does not authorize a send, post, publication, account login, sponsorship, or deployment. Delivery decisions stay with the operator ([README delivery boundaries](../../README.md#delivery-boundaries)).

Sources are the corrected [README](../../README.md), [attribution and integration sources](../attribution.md), [release procedure](../releasing.md), [publish workflow](../../.github/workflows/publish.yml), and the owner verdict on [#124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124) supplied by the operator for this work unit. External URLs are canonical identifiers recorded from repository evidence or the supplied #124 verdict; none were re-fetched or verified here.

## Owner verdicts carried forward from #124

- npm/GitHub route: **PASS** for the publishing path only ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124); [README release section](../../README.md#release)).
- Official agent store: **BLOCKED**, with no verified submission path; no store URL or submission route is invented ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).
- External promotion and official-site promotion: **BLOCKED**, with no channel account, official-site repository/path, or sponsorship approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).
- Research unblocking of #126-#131 permits preparation of isolated work units only; it is not permission to send, publish, or deploy ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124); [README delivery boundaries](../../README.md#delivery-boundaries)).

## Candidate channels

| Channel | Canonical URL | Route evidence | Posting or submission rules | Approval state |
| --- | --- | --- | --- | --- |
| npm package page | [npmjs.com/package/pi-herdr-orchestration](https://www.npmjs.com/package/pi-herdr-orchestration) | README package badge ([README](../../README.md)); npm/GitHub route PASS ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) | Package publication follows tag/version validation and GitHub OIDC Trusted Publishing; one-time bootstrap and `npm login` need separate approval ([releasing](../releasing.md), [workflow](../../.github/workflows/publish.yml)). No credential use or publish occurs in this work unit ([README delivery boundaries](../../README.md#delivery-boundaries)). | **BLOCKED** — no per-channel or final-copy approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| GitHub Releases | [github.com/darkrei08/pi-herdr-orchestration/releases](https://github.com/darkrei08/pi-herdr-orchestration/releases) | README release badge ([README](../../README.md)); npm/GitHub route PASS ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) | Tag must match `package.json`; the workflow creates or updates the release, and publication requires separate authorization ([README release](../../README.md#release), [releasing](../releasing.md), [workflow](../../.github/workflows/publish.yml)). | **BLOCKED** — no per-channel or final-copy approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| GitHub repository (README and docs) | [github.com/darkrei08/pi-herdr-orchestration](https://github.com/darkrei08/pi-herdr-orchestration) | Repository identity ([attribution](../attribution.md)); npm/GitHub route PASS ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) | Content changes go through reviewed commits and explicit merge authorization; this work unit adds only local draft files ([README delivery boundaries](../../README.md#delivery-boundaries)). | **BLOCKED** for promotion publication; draft only ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| Official agent store | **NOT VERIFIED** — no canonical submission URL recorded | No verified submission path ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) | Rules are unknown because no submission path is evidenced; do not invent an account, store, or route ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)). | **BLOCKED** ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| External social/community channels | **NOT VERIFIED** — no channel account or account URL recorded | No channel account or sponsorship approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) | No unsolicited messages, paid sponsorship, or account access without separate approval ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124); [README delivery boundaries](../../README.md#delivery-boundaries)). | **BLOCKED** ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |
| Official website | **NOT VERIFIED** — no official-site repository or path recorded | No official-site repository/path ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) | Draft stored locally in [official-site.md](official-site.md); no live site change or credential use without explicit approval ([official-site.md](official-site.md#hard-gate)). | **BLOCKED** ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)) |

## Hard gate and send record

- **No send is authorized until per-channel approval and final-copy approval are both recorded.** The current state is per-channel approval **NONE** and final-copy approval **NONE** ([README delivery boundaries](../../README.md#delivery-boundaries); [owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).
- `approved_sends: NONE`. No approved send exists, so no URL, timestamp, or exact sent text can be recorded ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).

| Channel | Send URL | Timestamp (UTC) | Exact text sent | Approval |
| --- | --- | --- | --- | --- |
| NONE | NONE | NONE | NONE | NONE |

- No unsolicited messages, paid sponsorship, or account access was performed or approved ([owner comment on #124](https://github.com/darkrei08/pi-herdr-orchestration/issues/124)).
