# Release cycle evidence (2026-12-03, 1.8.7)

Recorded evidence with selected command-output excerpts from this host on 2026-12-03 on branch
`docs/pi-1.7.0-compatibility`, based on `origin/dev` `fbc10eb`. The first evidence pass was
at `50e9564`; the review corrections and Pi 1.8.0 probe were run from the same
documentation-only branch without changing executable repository code. The five review
findings are resolved in the second pass: the delegated-child section now proves the
supported loadout with a recorded child run instead of inferring it, and the recipe asserts
values rather than printing them.

The requested host README path
`/root/.pi/agent/npm/node_modules/@earendil-works/pi-coding-agent/README.md` does not exist
(`ENOENT`). Runtime behavior was therefore checked against the actual managed 1.7.0 host at
`/root/.pi/agent/install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/README.md`
and its `docs/`, and against the isolated 1.8.0 package README and docs under the temporary
probe directory.

## Re-verify in one block

A shell-capable reviewer can reproduce the installed 1.7.0, package-resolution,
delegated-child and issue-state claims from the branch worktree. The block fails on every
unexpected value; output-only commands are not used as proofs.

```bash
set -euo pipefail
worktree=/root/.herdr/worktrees/pi-herdr-orchestration/pi-runtime-compat
help_log=$(mktemp)
probe_log=$(mktemp)
trap 'rm -f "$help_log" "$probe_log"' EXIT
cd "$worktree"
npm test
npm run lint
npm run check:strict
npm run flow:sources:check
npm run check:ticket-supervision

# Installed runtime and the two configured package scopes.
test "$(pi --agent-dir /root/.pi/agent --version)" = 1.7.0
test "$(cd /root/.pi/agent/npm && node --input-type=module -e \
  'console.log(import.meta.resolve("pi-herdr-orchestration"))')" = \
  file:///root/.pi/agent/npm/node_modules/pi-herdr-orchestration/skills/pi-herdr-orchestrator/scripts/check-environment.mjs
test "$(node -p "require('/root/.pi/agent/npm/node_modules/pi-herdr-orchestration/package.json').version")" = 1.8.7
test "$(cd /root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm && node --input-type=module -e \
  'console.log(import.meta.resolve("pi-herdr-orchestration"))')" = \
  file:///root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm/node_modules/pi-herdr-orchestration/skills/pi-herdr-orchestrator/scripts/check-environment.mjs
test "$(node -p "require('/root/.herdr/worktrees/pi-herdr-orchestration/dev/.pi/npm/node_modules/pi-herdr-orchestration/package.json').version")" = 1.8.7

# Alternate profile: declared at 1.8.1 and not installed (outstanding, unauthorized).
test "$(node -p "require('/root/git/personale/dotenv/pi/agent/settings.json').packages.find((p) => String(p).includes('pi-herdr-orchestration'))")" = npm:pi-herdr-orchestration@1.8.1
test ! -e /root/git/personale/dotenv/pi/agent/npm/node_modules/pi-herdr-orchestration

# Direct extension discovery asserted from Pi's own resolver.
node --input-type=module - <<'NODE'
import assert from "node:assert/strict";
import { DefaultPackageManager } from "/root/.pi/agent/install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/dist/core/package-manager.js";
import { SettingsManager } from "/root/.pi/agent/install/releases/1.7.0/node_modules/@earendil-works/pi-coding-agent/dist/core/settings-manager.js";
const cwd = "/root/.herdr/worktrees/pi-herdr-orchestration/pi-runtime-compat";
const agentDir = "/root/.pi/agent";
const settingsManager = SettingsManager.create(cwd, agentDir, { projectTrusted: false });
const pm = new DefaultPackageManager({ cwd, agentDir, settingsManager, builtinExtensions: [] });
const auto = (await pm.resolve()).extensions.filter((entry) => entry.metadata.source === "auto");
assert.equal(auto.filter((entry) => entry.metadata.scope === "user" && entry.enabled).length, 24);
assert.equal(auto.some((entry) => entry.metadata.scope === "project" && entry.enabled), false);
assert.equal(auto.some((entry) => entry.path.endsWith("workflow-intent.mjs")), false);
NODE

# Startup load of the configured packages and the direct extensions.
pi --agent-dir /root/.pi/agent --help >"$help_log" 2>&1
test "$(grep -c 'Failed to load extension' "$help_log")" = 0

# Delegated child with the documented supported loadout.
pi --agent-dir /root/.pi/agent --model opencode-go/deepseek-v4.1-flash \
  --tools workflow --no-session --print \
  'Call workflow exactly once with name "pi-170-supported-child-load-reverify", foreground true, and this script: const value = await agent("Return exactly CHILD_OK. Do not call tools.", { role: "scout", label: "#1 [CHIEF/SCOUT] supported loadout reverify", model: "opencode-go/deepseek-v4.1-flash:high", tools: ["!*"], skills: ["!*", "pi-herdr-orchestrator", "engineering-excellence"], extensions: ["!*", "builtin:codemode", "builtin:tool-search", "builtin:mcp"], contextFiles: [] }); return value; Then print exactly PROBE_RUN_ID=<runId>. Do not edit files or call another tool.' \
  >"$probe_log" 2>&1
run_id=$(node - "$probe_log" <<'NODE'
const text = require("node:fs").readFileSync(process.argv[2], "utf8");
const matches = [...text.matchAll(/PROBE_RUN_ID=([0-9a-f-]{36})/g)];
if (matches.length !== 1) process.exit(1);
process.stdout.write(matches[0][1]);
NODE
)
mapfile -t state_paths < <(find /root/.pi/workflows/projects -path "*/runs/$run_id/state.json" -print)
test "${#state_paths[@]}" = 1
node - "${state_paths[0]}" <<'NODE'
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const state = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
assert.equal(state.state, "completed");
assert.equal(state.agents.length, 1);
const resources = state.agents[0].attemptDetails[0].setup.resourceSelectors;
assert.deepEqual([...resources.extensions].sort(), ["builtin:codemode", "builtin:mcp", "builtin:tool-search"]);
assert.equal(resources.extensions.some((entry) => entry.includes("pi-herdr-orchestration")), false);
assert.deepEqual([...resources.skills].sort(), ["engineering-excellence", "pi-herdr-orchestrator"]);
const result = JSON.parse(fs.readFileSync(path.join(path.dirname(process.argv[2]), "result.json"), "utf8"));
assert.equal(result, "CHILD_OK");
NODE

# Installed content matches the branch.
diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/extensions extensions
diff -r --brief /root/.pi/agent/npm/node_modules/pi-herdr-orchestration/skills skills

test "$(gh issue view 191 --repo darkrei08/pi-herdr-orchestration --json state --jq .state)" = OPEN
test "$(gh issue view 202 --repo darkrei08/pi-herdr-orchestration --json state --jq .state)" = OPEN
test "$(gh issue view 189 --repo darkrei08/pi-herdr-orchestration --json state --jq .state)" = OPEN
```

This block needs a model that the supported loadout can reach (`opencode-go` is a built-in
provider here), so it re-runs without the CLIProxyAPI extension. The Pi 1.8.0 rows below are
not in the block because they depend on the temporary `/tmp` install.

Recorded run of the block itself (2026-12-03, from a copy in `/tmp`):

```text
test-all: executed 368 tests, baseline 361
lint: 72 files clean
RECIPE_OK run_id=c9f36c00-e335-41e7-a40c-8b5575bd5902
exit=0
```

## Issue state

```text
$ gh issue view 191 --repo darkrei08/pi-herdr-orchestration --json number,state
{"number":191,"state":"OPEN"}

$ gh issue view 202 --repo darkrei08/pi-herdr-orchestration --json number,state
{"number":202,"state":"OPEN"}

$ gh issue view 189 --repo darkrei08/pi-herdr-orchestration --json number,state
{"number":189,"state":"OPEN"}
```

#191 stays open through its evidence PR and requires the explicit authorized closure
recorded below after reviewed integration; the acceptance output is recorded below.
#202 closes only when all eleven child decisions are recorded, and #189 is a decision record
under this map's acceptance criteria.

### Recorded next actions

Every open member of the wave has its own next-action comment; the umbrella #202 order is
in issuecomment-7386295568 and the #189 source decision is in issuecomment-7386296057.

| Issue | State | Next-action comment | Recorded action |
| --- | --- | --- | --- |
| 191 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/191#issuecomment-7387761000 | push branch, dev-target PR with `Refs #191`, review, then explicitly close after authorized merge |
| 202 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/202#issuecomment-7386295568 | resolve the 9 open child decisions in leverage order |
| 189 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/189#issuecomment-7386296057 | map mailbox `checks` into SkillOpt tasks, re-run dry run |
| 192 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/192#issuecomment-7387754490 | record adopt/adapt/reject for pi-herdsman |
| 193 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/193#issuecomment-7387754876 | record adopt/adapt/reject for pi-subagentura |
| 194 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/194#issuecomment-7387755238 | record adopt/adapt/reject for sandcastle |
| 195 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/195#issuecomment-7387755630 | record adopt/adapt/reject for worktrunk |
| 196 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/196#issuecomment-7387756119 | record adopt/adapt/reject for paperclip |
| 198 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/198#issuecomment-7387756569 | record adopt/adapt/reject for open-code-review |
| 199 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/199#issuecomment-7387756960 | record adopt/adapt/reject for mex |
| 200 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/200#issuecomment-7387757302 | record adopt/adapt/reject for langfuse |
| 201 | OPEN | https://github.com/darkrei08/pi-herdr-orchestration/issues/201#issuecomment-7387757682 | record adopt/adapt/reject for herdr-sessions |

### Wave membership

`gh issue list --state open` returned 23 issues before #191 was reopened and 24 afterwards;
the table lists all 24.

| Issue | Label | Relation to the 1.8.7 release wave |
| --- | --- | --- |
| 191 | wayfinder:map | in the wave: improvement map, open until explicit authorized closure after its evidence PR merges |
| 202 | wayfinder:map | in the wave: external-reuse map, 2 of 11 decisions closed |
| 189 | wayfinder:research | in the wave: SkillOpt-Sleep decision record |
| 192, 193, 194, 195, 196, 198, 199, 200, 201 | wayfinder:research | open children of #202, each with its own next-action comment |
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

| Path | Version | Load state |
| --- | --- | --- |
| `/root/.pi/agent/npm/node_modules/pi-herdr-orchestration` | 1.8.7 | user scope, loaded in directories without a project pin |
| `<repo>/.pi/npm/node_modules/pi-herdr-orchestration` | 1.8.7 | project scope, wins dedupe and is the one copy loaded here |
| `/root/.pi/agent/node_modules/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/extensions/node_modules/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/packages/pi-herdr-orchestration` | absent | no |
| `/root/.pi/agent/git/github.com/darkrei08/pi-herdr-orchestration` | 1.8.0 | no, not in a `packages` list |

Pi builds the configured package list from `projectSettings.packages` and
`globalSettings.packages` (`dist/core/package-manager.js:750-762`) and dedupes npm sources
by package name (`getPackageIdentity`, `dedupePackages`; installed `docs/packages.md:149-151`).
The global and project pins therefore collapse to one configured copy, and the stale 1.8.0
git cache clone cannot shadow it. Direct user and trusted-project extensions are separate
auto-discovery sources (`dist/core/package-manager.js:2186-2231`; installed
`docs/extensions.md:123-134`) and are inventoried below.

Installed content matches `dev` (documentation files excluded by the directory choice):

```text
$ diff -r --brief <installed>/extensions extensions   exit 0
$ diff -r --brief <installed>/skills skills           exit 0
$ diff -r --brief <installed>/workflows workflows     exit 0
```

## Alternate profile gap

```text
$ node -p "require('/root/git/personale/dotenv/pi/agent/settings.json').packages.filter(p => String(p).includes('pi-herdr-orchestration'))"
[ 'npm:pi-herdr-orchestration@1.8.1' ]

$ node -p "require('/root/.pi/agent/settings.json').packages.filter(p => String(p).includes('pi-herdr-orchestration'))"
[ 'npm:pi-herdr-orchestration@1.8.7' ]

$ pi --agent-dir /root/git/personale/dotenv/pi/agent --version
1.7.0

$ pi --agent-dir /root/git/personale/dotenv/pi/agent list | grep -A1 pi-herdr-orchestration
  npm:pi-herdr-orchestration@1.8.1

$ test ! -e /root/git/personale/dotenv/pi/agent/npm/node_modules/pi-herdr-orchestration; echo $?
0
```

`/root/git/personale/dotenv/check-config.sh:145` and `pi/agent/pi-packages.txt:61` also
expect 1.8.1. Pi's installed CLI docs say `--agent-dir` selects that profile, replaces its
settings/auth/models/resources and overrides `PI_CODING_AGENT_DIR` (`docs/cli.md:100-101`).
No file in the dotenv repository was edited (`git status --porcelain` there is empty), and
`pi --agent-dir ... --version` above is the only action taken against it.

The reconciliation mechanism was verified on a throwaway profile instead of the dotenv one:

```text
$ pi --agent-dir /tmp/pi-alt-profile-probe install npm:pi-herdr-orchestration@1.8.7
Installing npm:pi-herdr-orchestration@1.8.7...
added 1 package in 741ms
Installed npm:pi-herdr-orchestration@1.8.7

$ node -p "require('/tmp/pi-alt-profile-probe/npm/node_modules/pi-herdr-orchestration/package.json').version"
1.8.7

$ pi --agent-dir /tmp/pi-alt-profile-probe list | grep -A1 pi-herdr-orchestration
  npm:pi-herdr-orchestration@1.8.7
    /tmp/pi-alt-profile-probe/npm/node_modules/pi-herdr-orchestration
```

The throwaway directory was removed afterwards. The dotenv pin change and the install there
remain an unauthorized outstanding action; owner and exact command are recorded in the
compatibility report.

## Direct extension sources

The installed Pi 1.7.0 `DefaultPackageManager.resolve()` result was asserted, not inferred
from the directory listing:

```text
user_auto_discovered=24
user_auto_enabled=24
project_auto_enabled=0
entries=agent-usage/index.ts,answer.ts,cli-anything/index.ts,command-artifacts.ts,compact-tools.ts,deep-think.ts,fork-out.ts,heeler-session.js,herdr-agent-state.ts,herdr-nvim-blocked/index.ts,learning-opportunities-auto.ts,light-web-search.ts,live-dashboard.ts,model-preflight.js,pi-ha-role-groups/fast.ts,pi-ha-role-groups/research.ts,pi-ha-role-groups/reviewer.ts,pi-ha-role-groups/scout.ts,pi-ha-role-groups/summary.ts,pi-ha-role-groups/testing.ts,questionnaire.ts,show-system-prompt.ts,tmux-progress.ts,vim-editor.ts
workflow_intent_discovered=0 enabled=0
ASSERTIONS_OK
```

`pi --agent-dir /root/.pi/agent --help` accepted all enabled startup registrations with
`failed_to_load_lines=0`. Hooks, command execution, tools and UI were not exercised.
`workflow-intent.mjs` is not even discovered: Pi 1.7.0 auto-discovery takes `*.ts`, `*.js`,
one-level `index.ts`/`index.js` and manifest entries (`docs/extensions.md:127-136`), so the
file has a "not loaded" verdict rather than an unearned compatibility verdict.

## Delegated child evidence

The supported routed-child loadout (`README.md:269,284,291`) was run with a model the loadout
can reach, and its recorded extension set was asserted:

```text
$ pi --agent-dir /root/.pi/agent --model opencode-go/deepseek-v4.1-flash --tools workflow --no-session --print '<workflow probe>'
PROBE_RUN_ID=f1f7c0d4-03d5-4d14-8a14-57a30c23bf02

run_id=f1f7c0d4-03d5-4d14-8a14-57a30c23bf02
state=completed
extensions=["builtin:codemode","builtin:tool-search","builtin:mcp"]
skills=["engineering-excellence","pi-herdr-orchestrator"]
result="CHILD_OK"
ASSERTIONS_OK
```

So the supported child loadout does **not** load `pi-herdr-orchestration@1.8.7`; the parent
module resolution cannot be attributed to a routed child, and that exclusion is intentional.

The production combination (`cliproxyapi/gpt-5.6-sol`, whose provider lives in an extension
the loadout does not select) failed at child setup before extension resolution, which is why
its recorded extension list is empty:

```text
run_id=132ef3a3-83c8-4ebe-9493-2b6d444f5fcb
state=failed
selected_extensions=[]
error_code=UNKNOWN_MODEL
error_message=Unknown model: cliproxyapi/gpt-5.6-sol
```

Adding only the CLIProxyAPI provider path to the same loadout made it start and complete:

```text
run_id=cfb8751f-f3b0-4ce0-ab0b-988c72849aaf
state=completed
child_result=CHILD_OK
child_extensions=/root/.pi/agent/npm/node_modules/@router-for-me/pi-cliproxyapi-provider/extensions/index.ts,builtin:codemode,builtin:tool-search,builtin:mcp
```

All three runs are persisted under `/root/.pi/workflows/projects/pi-runtime-compat-09d99bc0d2a6/`.

## Pi 1.8.0 isolated probe

Pi 1.8.0 was installed under `/tmp/pi-agent-1.8.0.he0Xi6` with lifecycle scripts disabled;
the managed `/root/.pi/agent/install/releases` directory was not changed.

```text
$ pnpm add --dir /tmp/pi-agent-1.8.0.he0Xi6 --ignore-scripts @earendil-works/pi-coding-agent@1.8.0
Packages: +129
@earendil-works/pi-coding-agent 1.8.0
Done in 1.8s using pnpm v12.23.0

$ /tmp/pi-agent-1.8.0.he0Xi6/node_modules/.bin/pi --agent-dir /root/.pi/agent --version
version_exit=0
version=1.8.0

$ <Pi 1.8.0 binary> --agent-dir /root/.pi/agent --help
help_exit=0
failed_to_load_lines=0
settings_unchanged=true
```

`settings_unchanged` compares the SHA-256 of `/root/.pi/agent/settings.json` before and
after both invocations.

The 1.8.0 changelog breaking-change scan over this repository, active models/settings and
the 90 enabled extension files returned:

```text
enabled_extension_files_scanned=90
getShellConfig_matches=0
session_manager_open_calls=18
session_manager_files=4
openrouter_images_matches=0
session_manager_path=/root/.pi/agent/npm/node_modules/pi-extensible-workflows/dist/src/index.js
session_manager_path=/root/.pi/agent/npm/node_modules/pi-companion/extensions/companion.ts
session_manager_path=/root/git/fork/boadij/pi-herdsman/dist/index.js
session_manager_path=/root/.pi/agent/npm/node_modules/@piewf/herdr/dist/index.js
```

The first two callers pass an explicit session directory. The latter two omit it (`@piewf/herdr`
passes `undefined`), so the 1.8.0 change to later `/new`, `/fork` and `/clone` storage is not
fully covered.
The supported delegated-child loadout also ran under 1.8.0 and loaded only the built-ins:

```text
$ <Pi 1.8.0 binary> --agent-dir /root/.pi/agent --model opencode-go/deepseek-v4.1-flash --tools workflow --no-session --print '<workflow probe>'
PROBE_RUN_ID=d421608b-223d-4238-b0d2-66be853aa915

run_id=d421608b-223d-4238-b0d2-66be853aa915
state=completed
extensions=["builtin:codemode","builtin:tool-search","builtin:mcp"]
result="CHILD_OK"
ASSERTIONS_OK
```

A diagnostic child that added only the CLIProxyAPI provider extension to the same loadout
passed:

```text
run_id=b6a7cb65-67f0-44f2-9f8a-1fedd68cea2e
state=completed
child_result=CHILD_OK
child_extensions=/root/.pi/agent/npm/node_modules/@router-for-me/pi-cliproxyapi-provider/extensions/index.ts,builtin:codemode,builtin:tool-search,builtin:mcp
```

The production combination whose provider lives in an unselected extension reproduced the
same setup failure as 1.7.0:

```text
run_id=9d17710e-e7f6-4000-9f92-14886594b182
state=failed
selected_extensions=[]
error_code=UNKNOWN_MODEL
error_message=Unknown model: cliproxyapi/gpt-5.6-sol
```

No Pi 1.8.0 upgrade or production workflow was performed.

## pi-model-fit worktree

```text
$ cd /root/git/personale/pi.dev/pi-model-fit && git switch dev
fatal: 'dev' is already used by worktree at '/root/.herdr/worktrees/pi-model-fit/dev'
exit=128

$ cat .git/HEAD
ref: refs/heads/main

$ cat .git/worktrees/dev/HEAD
ref: refs/heads/dev

$ cat .git/worktrees/dev/gitdir
/root/.herdr/worktrees/pi-model-fit/dev/.git

$ git -C /root/.herdr/worktrees/pi-model-fit/dev status --porcelain
 M .pi/pi-extensible-workflows/settings.json
?? .pi/workflow-owner.json
```

The per-repository command in the compatibility report therefore targets the existing dev
worktree. Its cleanliness guard stops the chain while that worktree is dirty, which it is at
audit time.

## Integration gate (deferred)

Publication and integration were not authorized for this task. The audit and this evidence
file live only on branch `docs/pi-1.7.0-compatibility` (five commits ahead of `origin/dev`:
`75ce49f`, `50e9564`, `1e2c569`, `19aa830`, `52e4010`, plus the uncommitted documentation
corrections in this working tree). Local `dev` is unchanged at `origin/dev` `fbc10eb`; the
shared checkout was not integrated.

The next action requires a later explicit publication decision. Only then:

```bash
git push origin docs/pi-1.7.0-compatibility
gh pr create --base dev --head docs/pi-1.7.0-compatibility \
  --title "docs(compat): record the Pi 1.7.0 runtime and 1.8.7 install evidence" \
  --body "Refs #191"
```

GitHub reports `main` as the default branch. A closing keyword in a PR targeting `dev` does
not close #191. After the reviewed PR is integrated, explicit closure is a separate
authorized action owned by the operator/repository maintainer:

```bash
pr_url=$(gh pr list --repo darkrei08/pi-herdr-orchestration \
  --base dev --head docs/pi-1.7.0-compatibility --state merged --json url --jq '.[0].url')
test -n "$pr_url"
gh issue close 191 --repo darkrei08/pi-herdr-orchestration --reason completed \
  --comment "Reviewed documentation integrated into dev via $pr_url; closing explicitly because main is the default branch."
```

The release baseline also needs separate reconciliation. GitHub's `dev...main` comparison
returned `status=ahead`, `ahead_by=1`, with release merge `2cd6db1` present on `main` and
absent from `dev`; `git merge-base --is-ancestor origin/main origin/dev` exited 1. Owner:
operator for authorization, then repository maintainer for execution. The exact local
back-merge preparation and checks, still without publication, are:

```bash
git -C /root/.herdr/worktrees/pi-herdr-orchestration/dev fetch origin
git -C /root/.herdr/worktrees/pi-herdr-orchestration/dev worktree add \
  /root/.herdr/worktrees/pi-herdr-orchestration/back-merge-1.8.7 \
  -b chore/back-merge-main-1.8.7 origin/dev
cd /root/.herdr/worktrees/pi-herdr-orchestration/back-merge-1.8.7
git merge --no-ff origin/main -m "chore: merge main back into dev"
git merge-base --is-ancestor origin/main HEAD
npm test
npm run lint
```

Pushing that branch and opening its `dev` PR require another explicit publication decision.
Leaving this task branch unpublished is not itself a defect.

## Not verified

- No interactive TUI session: extension startup was checked, not rendering.
- The supported child loadout completed with only the three built-ins on 1.7.0 and 1.8.0; the
  production combination failed before inference and a diagnostic child with the provider
  extension added completed.
- Direct operator-extension hooks, commands, tools and UI were not exercised.
- Runtime UI of `pi-tool-display` and `pi-omplike-advisor` was not exercised.
- Windows and macOS were not tested.
- Pi 1.8.0 implicit-directory session creation/fork/clone/resume paths in `pi-herdsman` and
  `@piewf/herdr` were not tested.
- The dotenv profile was not edited and its pin was not reconciled; the verified install
  mechanism was only exercised on a throwaway profile.
- No external profile edit, managed Pi upgrade, push, PR, issue closure, merge or release
  was performed.
