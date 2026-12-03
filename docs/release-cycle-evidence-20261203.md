# Release cycle evidence (2026-12-03, 1.8.7)

Command output captured on this host on 2026-12-03 on branch `docs/pi-1.7.0-compatibility`
at `50e9564`, based on `origin/dev` `fbc10eb`. This file is documentation only; the
commands below were run before it was added, so the executed code tree is identical.

## Issue state

```text
$ gh issue view 191 --repo darkrei08/pi-herdr-orchestration --json number,state,closedAt
{"closedAt":"2026-12-03T17:18:26Z","number":191,"state":"CLOSED"}

$ gh issue view 202 --repo darkrei08/pi-herdr-orchestration --json number,state
{"number":202,"state":"OPEN"}

$ gh issue view 189 --repo darkrei08/pi-herdr-orchestration --json number,state
{"number":189,"state":"OPEN"}
```

#191 was closed with the acceptance output recorded in the next section. #202 and #189 carry
a next-action comment and stay open; #202 closes only when all eleven child decisions are
recorded, and #189 is a decision record under this map's acceptance criteria.

### Wave membership

`gh issue list --state open` returned exactly these 23 issues:

| Issue | Label | Relation to the 1.8.7 release wave |
| --- | --- | --- |
| 202 | wayfinder:map | in the wave: external-reuse map, 2 of 11 decisions closed |
| 189 | wayfinder:research | in the wave: SkillOpt-Sleep decision record |
| 192, 193, 194, 195, 196, 198, 199, 200, 201 | wayfinder:research | open children of #202 |
| 151 | wayfinder:research | older reviewLoop ticket, not release work |
| 143, 142, 138 | grilling, prototype, map | lifecycle map, not release work |
| 134, 133, 131, 130, 126, 112, 111, 90 | wayfinder:task / map | older feature and promotion tickets, not release work |

#191, #202 and #189 are the complete release/improvement wave. Issues #209, #219 and #153
were closed before this cycle with their own evidence.

## #191 acceptance output

```text
$ npm test
test-all: executed 368 tests, baseline 361           exit 0

$ npm run lint                                       exit 0
$ npm run check:strict                               exit 0
$ npm run flow:sources:check                         exit 0
$ npm run check:ticket-supervision                   exit 0

$ node --test '**/*.test.mjs'
# tests 368
# pass 368
# fail 0

$ rg -n 'v6\.3\.0|v0\.2\.0' README.md
(no match, exit 1)

README.md:23 -> #piworkflow-pi-extensible-workflows-v640
README.md:265 -> ### PiWorkflow (`pi-extensible-workflows` v6.4.0)
README.md:24 -> #pi-extensible-roles-piewfpi-ext-roles-v021
README.md:300 -> ### Pi Extensible Roles (`@piewf/pi-ext-roles` v0.2.1)
```

Untracked-test probe: created `scripts/tmp-discovery-probe.test.mjs`, ran `npm test`, got
`discovery probe` executed and `test-all: executed 369 tests, baseline 361`, exit 0, then
removed the probe without editing `package.json`.

## Global install of 1.8.7

```text
$ pi --version
1.7.0

$ pi --help
exit 0
failed_to_load_lines=0

$ cd /root/.pi/agent/npm && node --input-type=module -e 'console.log(import.meta.resolve("pi-herdr-orchestration"))'
file:///root/.pi/agent/npm/node_modules/pi-herdr-orchestration/skills/pi-herdr-orchestrator/scripts/check-environment.mjs

$ npm ls pi-herdr-orchestration --prefix /root/.pi/agent/npm
pi-extensions@ /root/.pi/agent/npm
└── pi-herdr-orchestration@1.8.7

$ node -p "require('/root/.pi/agent/npm/node_modules/pi-herdr-orchestration/package.json').version"
1.8.7
```

Scope scan (path, version, loaded by Pi):

| Path | Version | Loaded |
| --- | --- | --- |
| `/root/.pi/agent/npm/node_modules/pi-herdr-orchestration` | 1.8.7 | yes, user scope |
| `<repo>/.pi/npm/node_modules/pi-herdr-orchestration` | 1.8.7 | yes, project scope |
| `/root/.pi/agent/node_modules/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/extensions/node_modules/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/packages/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/git/github.com/darkrei08/pi-herdr-orchestration` | 1.8.0 | no, not in a `packages` list |

Pi builds the load list only from `projectSettings.packages` and `globalSettings.packages`
(`dist/core/package-manager.js:750-762`) and dedupes npm sources by `npm:<name>`
(`getPackageIdentity`, 1533-1546; `dedupePackages`, 1553-1573), keeping the project entry.
The global and project pins therefore collapse to one loaded copy, and the stale 1.8.0 git
cache clone cannot shadow it.

Installed content matches `dev` (documentation files excluded by the directory choice):

```text
$ diff -r --brief <installed>/extensions extensions   exit 0
$ diff -r --brief <installed>/skills skills           exit 0
$ diff -r --brief <installed>/workflows workflows     exit 0
```

## Integration gate (deferred)

Publication and integration were not authorized for this task. The audit and this evidence
file live only on branch `docs/pi-1.7.0-compatibility` (three commits ahead of `origin/dev`:
`75ce49f`, `50e9564`, and the evidence commit). Local `dev` is unchanged at `origin/dev`
`fbc10eb`; the shared checkout was not integrated.

The next action requires a later explicit publication decision. Only then:

```bash
git push origin docs/pi-1.7.0-compatibility
gh pr create --base dev --head docs/pi-1.7.0-compatibility \
  --title "docs(compat): record the Pi 1.7.0 runtime and 1.8.7 install evidence" \
  --body "Refs #191"
```

`dev` is never pushed directly: it reaches `origin/dev` only through the reviewed PR and
the protected-branch checks. The PR body references #191 with `Refs` because the issue is
already closed with its own acceptance evidence; a `Fixes` keyword would close nothing new.
Human approval and the review gate apply before any merge to `main`.

## Not verified

- No interactive TUI session: extension loading was checked, not rendering.
- No live subagent or workflow run on Pi 1.7.0.
- Runtime UI of `pi-tool-display` and `pi-omplike-advisor` was not exercised.
- Windows and macOS were not tested.
- No push, PR or merge was performed.
