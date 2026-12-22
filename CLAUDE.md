# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Getting started

The user journey the plugin serves, end to end: `/automate:setup` → list/reserve a device → drive it (one skill, below) → save the session as a test case (`saveTestCase`) → optionally create and monitor a test run.
Every skill is a step on that path; route by intent:

| Reach for this when the user wants… | Skill |
|---|---|
| to run local Appium scripts (Node.js/Python/.NET/Java) on Kobiton devices | `run-automation-suite` |
| a clean hands-off run of a described flow, saveable as a test case | `drive-automation-session` |
| quick inspection / troubleshooting — poke at a device, pull logs, push files | `run-interactive-session` |
| to kick off a test run from a test case or suite | `create-test-run` |
| to watch a running test run and catch blockers | `monitor-test-run` |
| to debug their app on a real device attached to their own machine — see it in `adb` / Xcode, install a local build, read logcat ("virtualUSB", "vusb", "plug the Kobiton device into my machine") | `debug-device-over-vusb` |
| to upload an app build to the Kobiton app repository | `upload-app` |

Vocabulary the skills assume: **session** (one recorded device connection), **test case** (saved replayable steps, usually from a session), **test run** (execution of a case/suite across devices), **test suite** (ordered collection of cases), **reservation** (exclusive device hold), **device UDID** (unique device identifier), **live remediation** (browser takeover to fix a blocked execution mid-run).

**Ambiguous prompts** (*"test the login screen of app ABC"* — goal named, method not): route by signal — script files mentioned → `run-automation-suite`; flow described / wants it repeatable → `drive-automation-session`; diagnostic verbs (explore, poke, logs, adb, push/pull) → `run-interactive-session`; names an existing case/suite → `create-test-run`; run already in flight → `monitor-test-run`.
With no deciding signal, ask ONE question (scripts / agent-driven / hands-on) and recommend `drive-automation-session` — any platform, plain-language goal, and the session stays saveable via `saveTestCase`.
Never silently pick `run-interactive-session` for a "test X" goal: CLI sessions don't feed `saveTestCase`, so that route forfeits the saveable outcome.

**Intent synonyms**: "rerun / run again / revisit / replay a **test case**" → `create-test-run`; "rerun a **session**" → `saveTestCase` first, then `create-test-run` (sessions aren't rerun directly); "replay / review the **recording**" → `getSessionArtifacts` / session portal page, not a new run; "watch / follow / track" → `monitor-test-run`.

**Session model** (the UX facts routing relies on): every session has a `type` as returned by `getSession` / `listSessions` — `AUTO` (script/agent Appium), `UIAUTOMATOR` / `XCUITEST` (native instrumentation: `startNativeSession`, CLI `test run`), `CLI` (bundled CLI wrapper), `MANUAL` (human in the portal live view), `MIXED` (human interacted in the live view during an automation session); rarer: `SCRIPTLESS`, `GAMEDRIVER`. There is no `AUTOMATION` value. `automation_type` (`NORMAL` | `REVISIT`) distinguishes a direct run from a test-run revisit.
Test cases are session-based (`saveTestCase` on a completed session; requires `kobiton:scriptlessCapture` + allowlisted endpoints — see `skills/drive-automation-session/references/endpoint-reference.md`).
A test run **revisits** a case's steps per device (`getTestRun.revisit_executions[]`).
Clean Appium session end (`DELETE /wd/hub/session/{id}`) records `COMPLETE` (what `saveTestCase` expects); `terminateSession` records `TERMINATED`.
Live remediation is flag-dependent: flag ON → a blocked execution pauses (`BLOCKED_WAITING`), the human fixes it live, and the **same** run resumes; flag OFF → the execution fails and a portal-submitted resolution applies on the **next** rerun.

Prerequisites: a Kobiton account, credentials via `/automate:setup`, and a supported host.
`run-interactive-session` and `debug-device-over-vusb` run the kobiton CLI and the virtualUSB client the user installs ([Set up the Kobiton CLI](https://docs.kobiton.com/kobiton-cli/set-up-cli), [Set up virtualUSB](https://docs.kobiton.com/debugging/set-up-virtualusb)). Where the kobiton CLI has no build for the machine, route to `run-automation-suite` or `drive-automation-session`.
README's [Getting Started](README.md#getting-started) carries the full narrated path and a copy-pasteable worked example.

## Commands

```bash
pnpm install                     # CI runs Node 20 / pnpm 9; older versions untested
pnpm run validate                # validate.js + sync-codex-artifacts.js --check + build-claude-plugin.js --check + sync-version.js --check
pnpm test                        # vitest run
pnpm run test:watch              # vitest watch mode

pnpm run build                   # = build:tools && build:skills && build:codex && build:claude && build:version
pnpm run build:tools             # concatenate tools/*.yaml into dist/tool-definitions.yaml
pnpm run build:codex             # build .codex/: mirror skills/ assets/ and the runtime scripts, render commands/*.md as Codex skills
pnpm run build:claude            # build dist/claude-plugin/, the folder a Claude plugin release tag holds
pnpm run build:version           # propagate package.json `version` into all host manifests

# Single test file
pnpm exec vitest run scripts/validate.test.js
pnpm exec vitest run skills/run-automation-suite/scripts/render-capabilities.test.js
```

CI runs `pnpm install --frozen-lockfile && pnpm run validate && pnpm test` on every push/PR to `main` (`.github/workflows/ci.yml`), then checks the `packages/mcp-tools` pack contents and, on PRs, that a `tools/` change bumps the package version. CodeQL runs in `.github/workflows/codeql.yml`; `.github/workflows/publish-mcp-tools.yml` publishes the catalog package (see Tool catalog package); `.github/workflows/publish-mcp-registry.yml` publishes `server.json` to the MCP Registry on stable release tags (see `CONTRIBUTING.md` § MCP Registry listing); `.github/workflows/publish-claude-plugin.yml` tags the Claude plugin (see Claude plugin release tag). No lint step.

**Test files** — twelve suites under `scripts/`, one package suite under `packages/mcp-tools/`, plus one suite per bundled skill runtime under `skills/*/scripts/`. The `.codex/` mirror copies of the skill tests are excluded by `vitest.config.js` (`exclude: ['.codex/**']`) so the same suites don't run twice; the Claude plugin build leaves tests out. `vitest.config.js` also blanks `KOBITON_PORTAL` and `KOBITON_PROFILE` for every test, so a shell that exports them changes no result.

| File | Covers |
|---|---|
| `scripts/validate.test.js` | structural validation across manifests, tool YAMLs, README tool parity; one-line skill and command frontmatter and the `allowed-tools` policy; the shape of the Claude plugin's hook and no hook anywhere else (manifests, marketplace entries, other hosts' folders); the Claude manifest's `privacyPolicyUrl`; no install or download commands in shipped Markdown |
| `scripts/build-tool-definitions.test.js` | tool-definition YAML concatenation, `--out` path resolution |
| `scripts/mcp-tools-dist-tag.test.js` | npm dist-tag for a `packages/mcp-tools` version; stable versions only from `main` |
| `packages/mcp-tools/package.test.js` | catalog package shape (`files`, `exports`, no dependencies) and that its pack-time build equals a fresh build of `tools/*.yaml` |
| `scripts/sync-codex-artifacts.test.js` | `.codex/` mirror sync + `--check` parity, commands rendered as Codex skills, `.codex/package.json`, the `<plugin-root>` reference guard, the script-import guard |
| `scripts/build-claude-plugin.test.js` | Claude plugin folder build: only the plugin (no tests, fixtures, Gemini TOML or dev scripts); the icon copied byte for byte; the manifest version and `--prerelease` id; the README and its 40-word minimum; the 500 KiB non-image limit; `<plugin-root>` → `${CLAUDE_PLUGIN_ROOT}` in SKILL.md and commands only; `package.json`; the hook folder built as `hooks/`; the `<plugin-root>` reference guard; the script-import guard; the output-folder guard |
| `scripts/tag-claude-plugin.test.js` | release tag: a commit holding the built folder alone, on top of the source commit, tagged `claude-plugin-v<version>`; the checkout untouched; an existing tag refused |
| `scripts/doctor.test.js` | `doctor.sh` (five offline checks, CLI on `PATH` / `~/.local/bin` with relative and `~/` entries, a CLI or vUSB client whose help does not name the profile file, a vUSB client without `status --udid` or only in its installer's folder, the TOML profile file read through `profile-file.js`, a file that is a link, a folder or readable by others, a blank value, a padded `KOBITON_PROFILE`, vUSB skip, the skipped count in the summary, nothing changed on disk) and `legacy-cleanup.sh` (removes only links to the plugin's wrappers from `~/.kobiton/bin`, lists and on request deletes the downloaded builds, keeps other folders) |
| `scripts/sync-version.test.js` | version field sync across host manifests, the Claude marketplace release tag + `CHANGELOG.md` top-entry match |
| `scripts/write-credentials.test.js` | `/automate:setup` credential script: `--init` challenge and its rewrite of a file an earlier version saved, `--token` redemption and the TOML file write, `--show-profile`, helpers |
| `scripts/profile-file.test.js` | the TOML profile file module: parse and serialize, profile lookup as the CLIs do it (a table, then a dotted path), `KOBITON_PROFILE`, `KOBITON_PORTAL` from the environment taken as given, the `KEY=value` format of earlier versions, `loadProfile` statuses and their messages, the `--check` mode `doctor.sh` runs |
| `scripts/session-hide-hook.test.js` | the Claude plugin's hook, its `kobiton session create` rule: refuses `kobiton session create` without `--hide` (paths, any letter case, assignments with quoted spaces, redirections, wrappers such as `env -i`, `time -p` and `timeout` with their options, substitutions, subshells, functions, chained, multi-line and backslash-continued commands, a command after a here-string or a `$'…'` string with `\'` in it, a substitution in a here-document whose delimiter is not quoted, a `--hide` only in a comment; in PowerShell after the call operator, the dot operator, `return` or any assignment (`[string]$x =`, `$a, $b =`, `+=`), in a subexpression, a script block, a double-quoted `$( )` or an `@"` here-string's `$( )`, after a here-string, across a backtick line break or a block comment's `;` or line break, after a `<#` in quotes or a here-string, with a `--hide` only in a comment) or with a log level other than `off`, `error`, `warn`, `info` or `debug` (every spelling of the option), allows every other command, including the text of quoted arguments, comments, here-documents and PowerShell here-strings, lets the command through on input it cannot read, uses shell builtins only and no temporary file, stays fast on a large command; the shape of `hooks.json` |
| `scripts/kobiton-files-hook.test.js` | the hook's file rule: refuses a Read, Grep, Bash or PowerShell call that reads `~/.kobiton/.credentials`, `.setup-pending`, `.session` or a file in `.sessions/` (a path in any letter case, with a backslash, `//`, `/./` or a space in a folder name, also as a redirection's target, a wildcard or a brace right inside the folder, a recursive reader given the folder, `cd` into it, also with a redirection, then a redirected read, quoted code for an interpreter or a shell, a here-document fed to one), allows the same names in a commit message, a here-document for another program, a comment or a search pattern (also the first operand of `grep`, `rg`, `ag` or `ack` without `-e` or `-f`), quoted text that starts with a path or has one after a space, a Kobiton host name (`api.kobiton.com`), the skills' workspace folder (`.kobiton\sessions`) in PowerShell and `ls`, `stat`, `test`, `chmod` and `rm` on a file, lets other tools through, stays fast on a large command |
| `skills/run-automation-suite/scripts/render-capabilities.test.js` | Appium capability renderer, including key order and unescaped values |
| `skills/drive-automation-session/scripts/appium.test.js` | `node:https` Appium client: request shaping, credentials loading, error envelopes, `screen`'s turn count and warning, `session.log` lines |
| `skills/drive-automation-session/scripts/strip-webview-dom.test.js` | webview DOM reducer |
| `skills/drive-automation-session/scripts/ui-tree.test.js` | shared lean UI-tree view: source-kind detection, native Android / iOS filter (size floor, every targetable element kept with bounds, hoisting, entity passthrough), webview delegation, CLI |
| `skills/monitor-test-run/scripts/poll-test-run.test.js` | test-run poller: state-change emission, terminal detection, line protocol |

When adding a new tool YAML or skill that hits a new validation path, extend `setupValidProject` in `scripts/validate.test.js`. Pure additions to an existing pattern don't require a fixture update.

## Architecture

Hosts (Claude Code, Copilot CLI, Gemini CLI, Codex CLI, Cursor CLI) read a host-specific MCP config from this repo, then open an MCP connection to `https://api.kobiton.com/mcp` where the actual tools live. **This repo ships manifests, schemas, skills and slash commands — none of the tool logic is local.** Claude Code runs the plugin's one hook; no other host runs a hook. `tools/*.yaml` are the source of the tool catalog the MCP server serves and validates tool arguments against: they are published as the `@kobiton/mcp-tools` package (`packages/mcp-tools/`), so a YAML edit reaches users once a new package version is published and the server deploys it.

A subset of skills follows the same path over the MCP **Skills extension** (`io.modelcontextprotocol/skills`, backed by the generic **Resources** primitive): `create-test-run` and `upload-app` ship in `@kobiton/mcp-skills` (`packages/mcp-skills/`), and the server advertises them on `skills/list` / `skills/get` (plus `resources/list` / `resources/read` as the generic file-bytes surface). On Claude Code, these skills reach the agent from the server through the Skills extension; on other hosts (Codex, Gemini, Copilot, Cursor) the bundled copy in `skills/` is used. Skills with bundled scripts or templates stay plugin-only.

**Double-serving during the beta.** The bundled copies under `skills/` are **not removed** on Claude Code — they stay the primary copies while Anthropic's Skills-over-MCP is in public beta, for three reasons recorded in Anthropic's `/docs/en/mcp.md`:
- Claude Code does not dedup by name — a skill present in both a plugin and an MCP server appears twice, for example `automate:create-test-run` (plugin) and `plugin_automate_kobiton:create-test-run` (MCP, under the plugin's own MCP server).
- Claude Code **ignores `allowed-tools` on MCP skills**. A SKILL.md's `allowed-tools` only applies to the plugin copy.
- MCP skills from a plugin's own server are **off by default on Team/Enterprise logins** until an admin sets `disableDirectMcpSkills: false` in managed settings (see "Turn on MCP skills for organizations" in Anthropic's `/docs/en/mcp.md`), and **do not load in `claude -p` or the Agent SDK** — users on those paths need the bundled copy.
A Claude Code user with the plugin installed therefore sees both copies, and the two can drift when the plugin's `version` differs from `@kobiton/mcp-skills`'s. **`@kobiton/mcp-skills` holds the exact text of `skills/<name>/`** (the pack-time build reads the files directly — do not edit the yaml output by hand). The installed Claude plugin can still differ: `build:claude` fills in `<plugin-root>`, and a skill served over MCP has no plugin folder at all, so a step that runs a plugin script can't work in the served copy and needs a fallback.

There is no local way to test that a new tool YAML matches a deployed server-side tool. Schema changes are validated structurally by `pnpm run validate`; functional verification happens after Kobiton deploys the corresponding server change. Coordinate via an issue before adding new tool YAMLs.

### Tool inventory

`tools/` holds 5 YAML files auto-discovered by `scripts/validate.js` (no manual array maintenance):

| File | Tools |
|---|---|
| `tools/devices.yaml` | `listDevices`, `listHostingMachines`, `configureHostingMachine`, `getDeviceStatus`, `reserveDevice`, `terminateReservation` |
| `tools/sessions.yaml` | `listSessions`, `getSession`, `getSessionArtifacts`, `getUserInputEvents`, `terminateSession`, `startNativeSession`, `listAccessibilityValidations`, `listCrashValidations`, `listResponseTimeValidations`, `listBlockerValidations`, `listElementSelectionValidations`, `listFlexCorrects`, `getAccessibilityValidationsSummary` |
| `tools/apps.yaml` | `listApps`, `uploadAppToStore`, `confirmAppUpload`, `getAppParsingStatus`, `getApp` |
| `tools/user.yaml` | `getCredential`, `listTeams`, `getOrgSettings` |
| `tools/test-management.yaml` | 14 test-case / test-run / test-suite CRUD tools |

All five tool YAMLs set the full annotation block (`readOnlyHint`, `destructiveHint`, `idempotentHint` where meaningful, `openWorldHint: false`).

### Skills

`skills/` is auto-discovered by `scripts/validate.js`:

| Skill | Runtime | Notes |
|---|---|---|
| `run-automation-suite` | `scripts/render-capabilities.js` parses Appium test scripts and reconciles capabilities against the selected device | refs: `references/capabilities.md`, `references/open-in-browser.md` (how `run-automation-suite`, `drive-automation-session` and `monitor-test-run` open a portal URL: browser choice, window size, Chrome profile, the command per OS, default-browser fallback) |
| `run-interactive-session` | No local runtime: the skill runs `kobiton` from `PATH` for natural-language WebDriver / device / file commands, creates sessions with `--hide --capture <every kind>`, names the session on every command with `-s <session-id>`, and lists what `getSessionArtifacts` returns after it ends one | the CLI is **installed by the user** and signs in from the saved profile; refs: `references/response-shapes.md`, `references/powershell.md` (the shell steps on Windows without Git Bash) |
| `drive-automation-session` | `scripts/appium.js` (`node:https`-only Appium HTTP client) drives an automation-type session from a natural-language intent; `scripts/ui-tree.js` writes the lean UI-tree view (webview via `scripts/strip-webview-dom.js`, native trees filtered) that both WebDriver skills read | refs: `references/webdriver.md` (the WebDriver reference shared with `run-interactive-session`: operations, selectors, observe rules, response shapes), `references/endpoint-reference.md` (`appium.js` helpers, capture allowlist), `references/loop-discipline.md`, `references/capabilities.md` |
| `create-test-run` | Conversational glue over the `createTestRun` MCP tool (no local runtime): fills defaults from the createTestRun schema, confirms a summary, creates the run, then offers monitoring in one prompt and delegates to `monitor-test-run` | uses `Skill` to delegate; no `scripts/`. On Claude Code, also reached over MCP via `@kobiton/mcp-skills` (Skills extension + Resources primitive) — see "Skill catalog package" below. Other hosts read the bundled copy. |
| `monitor-test-run` | `scripts/poll-test-run.js` (`node:https`-only; reads the saved profile through `scripts/profile-file.js`) polls run state over REST and emits only on change; host streams it (Claude Code: `Monitor` tool). Surfaces blockers + the live-remediation URL; auto-opens the view in a Chrome app window when opted in (`run-automation-suite`'s `references/open-in-browser.md`) | refs: the bundled poller |
| `debug-device-over-vusb` | No local runtime: the skill runs `vusb` from `PATH` (`vusb login` signs in from the saved profile), connects a vUSB-ready private device (`listDevices({virtualUsb: true})`) with `vusb connect --udid` in the background, reads `vusb status --udid` by its exit status, drives `adb` / `xcrun`, and always `vusb disconnect`s | the client is **installed by the user**; refs: `references/limitations.md`, `references/error-map.md`, `references/powershell.md` (the shell steps on Windows without Git Bash) |
| `upload-app` | Conversational glue: probes `kobiton --version`, then uploads with `kobiton app upload` or, without the CLI, with `uploadAppToStore` → PUT (`curl`) → `confirmAppUpload` → `getAppParsingStatus`. `run-automation-suite` and `drive-automation-session` delegate uploads to it with `Skill` | refs: `references/cli.md`, `references/mcp.md`; no `scripts/`. On Claude Code, also reached over MCP via `@kobiton/mcp-skills`: SKILL.md and both references are served as separate MCP resources. Other hosts read the bundled copy. |

### Build pipeline

`pnpm run build` runs five sub-steps. Each but `build:skills` has a corresponding `--check` mode wired into `pnpm run validate`:

1. `build:tools` (`scripts/build-tool-definitions.js`) — concatenates `tools/*.yaml` into `dist/tool-definitions.yaml` (gitignored). `--out <path>` writes the catalog elsewhere; `packages/mcp-tools` uses it to build its `tool-definitions.yaml` at pack time.
2. `build:skills` (`scripts/build-skill-definitions.js`) — reads each shipped skill's `SKILL.md` (plus any `references/*.md` sibling files) from `skills/<name>/` and emits `dist/skill-definitions.yaml` with the shape `{skills: [{name, uri, mimeType, text, files: [{uri, mimeType, text}, ...]}]}` (gitignored). `--out <path>` writes elsewhere; `packages/mcp-skills` uses it at pack time. The shipped set is the `MCP_SHIPPED_SKILLS` constant inside the script — a skill with other sibling kinds (`scripts/`, `templates/`, `bin/`, non-`.md` files under `references/`) is rejected until it is cleaned up for server delivery.
3. `build:codex` (`scripts/sync-codex-artifacts.js`) — mirrors `skills/`, `assets/` and the runtime scripts in `scripts/` (`write-credentials.js`, `profile-file.js`, `doctor.sh`, `cli-lib.sh`, `legacy-cleanup.sh`) into `.codex/`. Codex CLI's plugin installer silently skips symlinks, so the mirror must ship real files. It also renders each top-level `commands/*.md` as the Codex skill `.codex/skills/<name>/SKILL.md` (Codex has no plugin slash commands), writes `.codex/package.json` (`"type": "module"`, so the bundled `.js` scripts load as ES modules on an installed copy), and fails when a Codex skill references a `<plugin-root>/…` file, or a mirrored script imports a file, that the bundle doesn't ship. **`.cursor/mcp.json` is NOT mirrored** — Cursor reads MCP config natively at install time.
4. `build:claude` (`scripts/build-claude-plugin.js`) — builds `dist/claude-plugin/` (gitignored; `--out <dir>` builds elsewhere), the folder Claude Code installs: the root `.claude-plugin/plugin.json` with the version from `package.json` (plus a `--prerelease` id), `.claude-plugin/icon.png` (the plugin directory's icon: the Kobiton logo from `assets/logo.svg` on a white 1024 px square), `.claude-plugin/README.md` as `README.md`, `skills/` without `*.test.js` and `__fixtures__/`, the top-level `commands/*.md`, the same runtime scripts, `.claude-plugin/hooks/` as `hooks/`, and copies of `.mcp.json` and `LICENSE`. It writes `<plugin-root>` as `${CLAUDE_PLUGIN_ROOT}` in SKILL.md and command files, the only files where Claude Code fills the variable in, and a `package.json` holding only `"type": "module"` (no dependencies, so nothing is npm-installed). The build fails on a README under 40 words, on non-image files over 500 KiB, and on a `<plugin-root>/…` path or a script import the folder doesn't ship; `--check` builds into a temporary folder. Shared mirroring code lives in `scripts/bundle.js`.
5. `build:version` (`scripts/sync-version.js`) — writes `package.json`'s `version` into every host manifest (`.claude-plugin/plugin.json`, `.codex/.codex-plugin/plugin.json`, `.cursor-plugin/plugin.json`, `gemini-extension.json`, plus the plugin entry in both `.claude-plugin/marketplace.json` and `.cursor-plugin/marketplace.json`) and into the MCP Registry listing `server.json`, points the Claude marketplace entry at the release tag `claude-plugin-v<version>`, and verifies the top `## X.Y.Z` entry in `CHANGELOG.md` matches.

`package.json` is the single source of truth for `version`; never hand-edit a manifest's `version` field. `dist/` is gitignored.

### Tool catalog package (`packages/mcp-tools`)

`@kobiton/mcp-tools` ships one file, `tool-definitions.yaml`, built from `tools/*.yaml` by its `prepack` script (gitignored, never committed). It has no JavaScript entry and no dependencies; consumers resolve `@kobiton/mcp-tools/tool-definitions.yaml` by path and pin an exact version. Its `version` is independent of the plugin version.

- Any change under `tools/` bumps `packages/mcp-tools/package.json` `version` in the same PR — CI fails otherwise.
- `.github/workflows/publish-mcp-tools.yml` publishes it: on push to `main` for a stable `X.Y.Z` (dist-tag `latest`), or by a manual run on a branch for a pre-release `X.Y.Z-<channel>.N` (dist-tag `<channel>`, via `scripts/mcp-tools-dist-tag.js`). A stable version off `main` fails; a push to `main` publishes only when it changed the version. A credential-free `build` job installs, tests and packs; the `publish` job (environment `npm-publish`) publishes that tarball with npm trusted publishing (OIDC) and `--ignore-scripts` — no npm token is stored. The workflow never runs on pull requests.

### Skill catalog package (`packages/mcp-skills`)

`@kobiton/mcp-skills` ships one file, `skill-definitions.yaml`, built from each shipped skill's `SKILL.md` and `references/*.md` by its `prepack` script (gitignored, never committed). It has no JavaScript entry and no dependencies; consumers resolve `@kobiton/mcp-skills/skill-definitions.yaml` by path and pin an exact version. Its `version` is independent of the plugin version and from `@kobiton/mcp-tools`'s version.

The shipped set is the `MCP_SHIPPED_SKILLS` constant in `scripts/build-skill-definitions.js`. A skill may ship `SKILL.md` plus an optional `references/` subdirectory of `.md` files; other sibling kinds (`scripts/`, `templates/`, `bin/`, non-`.md` files under `references/`) are rejected at build time. SKILL.md URIs follow `kobiton://skills/<name>/SKILL.md`; reference URIs follow `kobiton://skills/<name>/references/<file>.md`.

- A change to any file of a shipped skill, or to `scripts/build-skill-definitions.js`, bumps `packages/mcp-skills/package.json` `version` in the same PR — CI fails otherwise.
- `.github/workflows/publish-mcp-skills.yml` mirrors the tools' publish workflow: on push to `main` for a stable `X.Y.Z` (dist-tag `latest`), or by a manual run on a branch for a pre-release `X.Y.Z-<channel>.N` (dist-tag `<channel>`). Trusted publishing via OIDC, environment `npm-publish`, no long-lived tokens.

### Claude plugin release tag

Claude Code and the Claude plugin directory install a tag, not a branch: `.claude-plugin/marketplace.json` installs `{"source": "github", "repo": "kobiton/automate", "ref": "claude-plugin-v<version>"}`, and the tag's commit holds the built plugin folder at its root and nothing else (no tests, lockfile, `.github/` or contributor docs).
`scripts/tag-claude-plugin.js --dir <built folder>` makes that commit on top of the source commit and tags it with the version in the folder's manifest; it pushes nothing.
`.github/workflows/publish-claude-plugin.yml` runs both scripts: after a push to `main` that changes `package.json`, it tags a version that has no tag yet; run manually on a branch with a pre-release id (`beta.1`), it tags `claude-plugin-v<version>-<id>` for checking a build before release. A stable tag off `main` fails. The tag job installs no dependencies.

## Cross-tool surface

The plugin ships configs for five AI CLI hosts. Source-of-truth is the root files; `.codex/` is generated by `build:codex` except its hand-written `.codex/.codex-plugin/plugin.json` and `.codex/.mcp.json`, the Claude plugin folder is built by `build:claude` from the root files and released as a tag, while `.cursor/mcp.json` and the `.cursor-plugin/` manifests are hand-authored.

| Host | MCP config | Plugin manifest | Context file |
|---|---|---|---|
| Claude Code | `.mcp.json` (OAuth) + `.mcp.apikey-example.json` (API key) | `.claude-plugin/plugin.json` + `.claude-plugin/marketplace.json` (source: the `claude-plugin-v<version>` tag) | `skills/*/SKILL.md`, built into the tag with `${CLAUDE_PLUGIN_ROOT}` |
| GitHub Copilot CLI | `.mcp.json` (shared) | `.agents/plugins/marketplace.json` (reuses `.codex/` as source) | `AGENTS.md` |
| Gemini CLI | `gemini-extension.json` (inlines `mcpServers`) | extension descriptor IS the manifest | `AGENTS.md` (via `contextFileName`) |
| Codex CLI | `.codex/.mcp.json` | `.codex/.codex-plugin/plugin.json` | `.codex/skills/*/SKILL.md` (mirror, plus the `setup` / `doctor` skills rendered from `commands/*.md`) |
| Cursor CLI / IDE | `.cursor/mcp.json` | `.cursor-plugin/plugin.json` + `.cursor-plugin/marketplace.json` | `AGENTS.md` |

**Header field-name differs by host.** Claude / Copilot / Gemini / Cursor use `headers` in MCP config; Codex uses `http_headers` (snake_case wrapper). The `X-AI-Tool-Name` value also differs per host (`Claude` / `Codex` / `Gemini` / `Cursor`). When adding a new host config, copy from the closest existing one — don't mix idioms across hosts.

`AGENTS.md` is the cross-tool brief read by every non-Claude-Code host. When extending a skill's workflow or known-limitations list, mirror substantive changes into `AGENTS.md` so non-Claude hosts stay current. `AGENTS.md` currently covers `run-automation-suite`, `run-interactive-session`, `drive-automation-session`, `create-test-run`, `monitor-test-run`, `debug-device-over-vusb`, and `upload-app`. Note `create-test-run`/`monitor-test-run` reference Claude Code's `Monitor` tool for streaming the poller; non-Claude hosts must substitute their own streamed-shell / watch / loop affordance (see the `monitor-test-run` SKILL.md host table).

### Skill compatibility matrix

The table above answers *where config lives*. This one answers *whether a given skill can run here at all* — what each skill needs from its host. Every cell is checkable against the skill's `allowed-tools` frontmatter **plus what its bundled scripts actually do** — both halves are needed: `allowed-tools` grants a superset, so a declared tool isn't proof the skill uses it (`create-test-run` declares `Read` but bundles no files and reads none, which is why its file-access cell is "no"). **This matrix is the single source of truth** — `AGENTS.md` carries a prose summary that links here rather than a second copy, and each skill states its own requirements at the top of its `## Prerequisites`. If a skill's host support changes, update this table, that skill's Prerequisites, and its `compatibility:` frontmatter together.

Columns are keyed on **capabilities**, not on product names. "Has a filesystem" is not the same as "can run this skill": a chat surface with code execution has a filesystem and Node, yet still can't run the credential-dependent skills, because nothing there can execute `/automate:setup` to write `~/.kobiton/.credentials`. Check the capability, not the brand.

| Skill | Needs a persistent local FS | Needs `~/.kobiton/.credentials` (written by `/automate:setup`) | Local binary / OS constraint | Needs a streamed-watch affordance | Pure MCP — runs with none of the above |
|---|---|---|---|---|---|
| `create-test-run` | no | no — auth comes from the host's MCP connection | no | no — delegates the watch | **yes.** The only such skill. Caveat: opting into monitoring hands off to `monitor-test-run`, which needs the three columns to its left — so where those are unavailable, create the run and report its id instead of offering to watch |
| `monitor-test-run` | **yes** — runs the bundled `scripts/poll-test-run.js` | **yes** — the poller reads it directly and has no MCP fallback | Node 18+ | **preferred, not required** — Claude Code's `Monitor`, or another host's streamed shell / watch / loop; a host with none degrades to a foreground loop rather than refusing (see the host table in the skill) | no |
| `drive-automation-session` | **yes** — the observe-decide-act loop passes state through timestamped turn files (`request-<ts>.json`, `source-<ts>.xml`, …) | **yes** — `scripts/appium.js` reads it directly and never calls MCP `getCredential` | Node 18+; otherwise cross-platform (`node:https` only, no native binary) | no | no |
| `run-automation-suite` | **yes** — reads the user's own Appium script directory and runs it | **no** — the skill never reads that file; the user's script carries its own Kobiton credentials in its capabilities / hub URL | Node 18+ for the capability renderer, Appium 2.x, plus the script's own language runtime (npm / python / java / dotnet / ruby) | no | no |
| `upload-app` | **yes** — reads the build from local disk | **no** for the MCP path; on the optional CLI path the kobiton CLI reads it, and without the CLI the skill uploads with the MCP tools | no — the kobiton CLI is optional; the MCP path PUTs with `curl` | no | no |
| `run-interactive-session` | **yes** — runs the kobiton CLI the user installed | **yes** — the kobiton CLI signs in from it | **Wherever the kobiton CLI is installed** (macOS, Linux, Windows); the user installs it from [Set up the Kobiton CLI](https://docs.kobiton.com/kobiton-cli/set-up-cli). Where the CLI has no build, route to `run-automation-suite` or `drive-automation-session`. Node 18+ for the lean page-source view (`drive-automation-session/scripts/ui-tree.js`) | no | no |
| `debug-device-over-vusb` | **yes** — runs the virtualUSB client the user installed, hands the device to local `adb` / `xcrun`, writes artifacts under the workspace | **yes** — `vusb login` signs the client in from it | **macOS** (the first connect needs one administrator dialog in a GUI session), **Windows** (x64, in PowerShell or Git Bash; installed once with administrator rights, then `vusb setup-adb`) and **Linux**; the user installs the client from [Set up virtualUSB](https://docs.kobiton.com/debugging/set-up-virtualusb). iOS devices are list-only on Windows hosts. No Node | no | no |

**In one line:** `create-test-run` is the plugin's only pure-MCP skill, so it is the only one that works when the host provides nothing but an authenticated MCP connection — a chat surface, or the MCP-only entries at the bottom of `AGENTS.md`'s Cross-host install table. Every other skill needs a persistent local filesystem *and*, in most cases, a credentials file that only `/automate:setup` writes; those requirements are what a CLI host (Claude Code, Codex CLI, Gemini CLI, Copilot CLI, Cursor) supplies. When a capability is missing, name the specific missing one and the alternative — "needs `/automate:setup` run once on this machine" tells the user what to do; "needs a CLI host" does not.

## Slash commands

Two commands ship in two file formats so each host can read its preferred one. Markdown is the format Claude Code historically reads (and what Copilot CLI and Cursor read today); TOML is Gemini CLI's native format. Codex CLI has no plugin slash commands, so `build:codex` renders each Markdown command as a Codex skill, which Codex namespaces as `automate:setup` / `automate:doctor`. Cursor reads the Markdown commands but registers them **without the `automate` namespace** — they surface as `/setup` and `/doctor` (disambiguate from Cursor's built-ins by the Kobiton description).

| Command | Claude Code / Copilot CLI | Gemini CLI | Codex CLI (skill, generated) |
|---|---|---|---|
| `/automate:setup` | `commands/setup.md` | `commands/automate/setup.toml` | `.codex/skills/setup/SKILL.md` (`automate:setup`) |
| `/automate:doctor` | `commands/doctor.md` | `commands/automate/doctor.toml` | `.codex/skills/doctor/SKILL.md` (`automate:doctor`) |

- `/automate:setup` — first runs `scripts/legacy-cleanup.sh`, which removes `~/.kobiton/bin/kobiton` and `~/.kobiton/bin/vusb` when they are links to the plugin's wrappers and lists the builds downloaded into `~/.kobiton/cli/` and `~/.kobiton/vusb/` (deleted only when the user agrees, with `--delete-caches`). Then it bootstraps `~/.kobiton/.credentials`: `scripts/write-credentials.js --init` prints a challenge, the `getCredential` tool trades it for a single-use exchange token, and the script redeems the token directly against the Kobiton API and writes the file. The file is TOML with one table per profile, read by the kobiton CLI, the virtualUSB client and the plugin's scripts (through `scripts/profile-file.js`); `--init` first rewrites a file that an earlier plugin version saved as `KEY=value` lines, keeping every profile. The API key never appears in a tool result, a command line, or the transcript; every display of it is masked to the last 4 characters. Setup installs no CLI; every host runs it once.
- `/automate:doctor` — runs the same cleanup, then `scripts/doctor.sh`: five offline, read-only checks — kobiton CLI (on `PATH` or in `~/.local/bin`, and a build whose help names the profile file), credentials file (TOML), active profile, required fields, virtualUSB client (skipped, not failed, when not installed; failed when its `login` help does not name the profile file or its `status` help does not name `--udid`; a note when its folder is not on `PATH` yet). The summary counts skipped checks apart from failed ones.

Gemini CLI derives `/automate:setup` from the directory path `commands/automate/setup.toml`. Claude Code and Copilot CLI read `commands/setup.md` with the plugin name (`automate`) supplying the namespace. When changing one command's behavior, change both file formats so cross-host parity holds; run `pnpm run build` to regenerate the Codex skill and the Claude plugin folder from the Markdown.

## Plugin scripts and pre-approved tools

The plugin downloads nothing: the user installs the kobiton CLI and the virtualUSB client, and skills run `kobiton` and `vusb` from `PATH`.

Claude Code runs one hook, `.claude-plugin/hooks/kobiton-guard.sh` (`PreToolUse` on `Bash`, `PowerShell`, `Read` and `Grep`). It refuses a `kobiton session create` without `--hide` or with a log level other than `off`, `error`, `warn`, `info` or `debug`, because the CLI would print the session token into the transcript. It also refuses reading `~/.kobiton/.credentials`, `~/.kobiton/.setup-pending`, `~/.kobiton/.session` and the files in `~/.kobiton/.sessions/`, which hold the API key, the verifier that redeems a setup token for it, and the session tokens: a `Read` or `Grep` of one, and a Bash or PowerShell command that reads one. It reads quotes, comments, here-documents, substitutions and subshells as bash does, and quotes, here-strings, comments and subexpressions as PowerShell does, so a command that only mentions `kobiton session create` or one of the files in its text runs; quoted text and here-documents that an interpreter or a shell runs are read as code. The names of the hook and its test files leave out `secret` and `credentials`, words that security hooks of other plugins refuse to read. The hook is one bash 3.2 script that uses shell builtins only, writes no file, and lets the command through when it cannot read its input. `build:claude` ships the folder as the plugin's `hooks/`, where Claude Code loads `hooks.json` without a manifest field. No other host runs a hook, so each skill still tells the agent to pass `--hide`. `scripts/validate.js` fails on a `hooks` field in a manifest or a marketplace entry, on a `hooks/hooks.json` at the repository root, in `.codex/` or in `.cursor/`, and on a hook command that is not `bash "${CLAUDE_PLUGIN_ROOT}/hooks/<script>.sh"` for a script in `.claude-plugin/hooks/`.

Skill and command text runs a plugin script as `bash <plugin-root>/<path>.sh <args>` (Node scripts as `node "<plugin-root>/<path>.js"`), and each file that uses it says once that `<plugin-root>` is the folder the plugin is installed in. Cursor, Gemini, Copilot and Codex read that text as written; `build:claude` writes `${CLAUDE_PLUGIN_ROOT}` in SKILL.md and command files, which Claude Code fills in, and `pnpm run validate` fails on `${CLAUDE_PLUGIN_ROOT}` in the sources. Reference files are not filled in by Claude Code, so a command that names `<plugin-root>` lives in SKILL.md and the reference points back to it.

`allowed-tools` pre-approves only `Read`, `Glob`, `Grep`, `TaskStop` and narrow `Bash(...)` entries: a plugin script as `Bash(bash <plugin-root>/<path>.sh)`, optionally with fixed plain arguments and a final ` *`, for a path that exists; otherwise one command from `ALLOWED_COMMANDS` in `scripts/validate.js` (read, list, wait, make a folder, `adb`, `xcrun devicectl`, the libimobiledevice tools), with no shell operator. Everything else is rejected — shells, interpreters (`node`, `pwsh`, …), wrappers (`timeout`, `nohup`, …), package managers, build tools, openers (`open`, `xdg-open`), network clients (`curl`), paths to executables, `Edit`, `Skill`, `Monitor` and bare `Bash`: Claude Code asks the user once for those calls. Frontmatter is one-line `key: value` that YAML reads back unchanged.

Never pre-approve `kobiton`, `vusb` or another command that runs a program the user installed: the Claude plugin directory refuses a plugin that does.

When modifying a script under `scripts/` or `skills/`, run `pnpm run build` to refresh `.codex/` — the `--check` modes in `pnpm run validate` fail CI otherwise, and the Claude plugin build fails on what it can't ship. A new script that a command step runs or a shipped script imports goes in the `include` lists of both `scripts/sync-codex-artifacts.js` and `scripts/build-claude-plugin.js`; the builds fail while shipped text references, or a shipped script imports, a file a bundle leaves out.

## Tool schema conventions

`scripts/validate.js` auto-discovers tool YAMLs. To add a tool: drop a YAML in `tools/`, add its row to the README `## Tools` table and bump the "N MCP tools" count (validate fails otherwise), bump `version` in `packages/mcp-tools/package.json` (CI fails otherwise), and run `pnpm run validate`. No `validate.js` edit required.

**Annotation hints currently in use** — pattern by tool verb (matches the as-of-today YAML, not aspiration):

| Tool verb | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` |
|---|:-:|:-:|:-:|:-:|
| `list*`, `get*` (read-only) | true | false | *omit* | false |
| `reserve*`, `upload*` (creates resource) | false | false | false | false |
| `confirm*` (idempotent finalize) | false | false | true | false |
| `terminate*` (destructive but idempotent) | false | true | true | false |

`idempotentHint` is omitted on `readOnlyHint: true` tools per MCP 2025-06-18 — the field is defined as meaningful only for non-read-only operations, so an explicit value adds noise. `terminate*` carries `idempotentHint: true` because a repeat-terminate against an already-terminated resource is a no-op (HTTP DELETE pattern).

Tool response payloads must stay under 25,000 tokens — trim in the backend handler, not the schema.

Other YAML conventions: tool `name` is camelCase ≤ 64 chars; each tool needs `description`, `title`, `annotations` with boolean `readOnlyHint` / `destructiveHint`, and `inputSchema` (JSON Schema). Every tool declares an optional `userIntent` string property with the description pinned in `scripts/validate.js` (`USER_INTENT_DESCRIPTION`); `validate.js` fails a tool that doesn't declare it, lists it in `required` or words it differently, or that lacks `title` or either hint. `CONTRIBUTING.md` § Tool Schema Conventions has the broader contract — note that its "add to `toolFiles` / `skillDirs` array" guidance under "Adding New Tools or Skills to Validation" is stale (the validator auto-discovers; only the fixture update in `setupValidProject` is still relevant).

## Skill conventions

Skill directories under `skills/` are auto-discovered. To add a skill:

1. Create `skills/<name>/SKILL.md` with one-line `key: value` frontmatter (`name`, `description`, a narrow `allowed-tools`, plus standard skill fields) — see [Plugin scripts and pre-approved tools](#plugin-scripts-and-pre-approved-tools). Body is numbered `### N. Step` blocks, imperative tone written for the AI host (not the end user), end with an error-handling section and a summary step.
2. Co-locate runtime under `skills/<name>/scripts/` and references under `skills/<name>/references/`.
3. Run `pnpm run build` to populate the `.codex/skills/<name>/` copy. A skill can't share its name with a command in `commands/` — the build renders each command as a Codex skill of that name and fails on a clash.

## Commits & PRs

- **DCO sign-off required.** `git commit -s`. PRs without `Signed-off-by:` won't be merged.
- **Conventional Commits.** `feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`. Use a `BREAKING CHANGE:` footer for any change requiring a major version bump (tool removed, required input added).
- **Branches.** `feat/…`, `fix/…`, `docs/…`, `chore/…` (kebab-case).
- **Style.** YAML 2-space; JS no-semicolons, single-quotes, Stroustrup braces; Markdown one-sentence-per-line where practical.
- **Review.** 1 maintainer approval; 3-business-day initial review SLA; stale after 14 days inactive.
- **Releases.** Maintainers only. See `CONTRIBUTING.md` § Release Process. Contributors do not hand-edit any manifest `version` field — `package.json` is the single source of truth; `pnpm run build:version` propagates it.
- **CHANGELOG.md.** Maintainers manage. They keep a single `## Unreleased` section between releases and rename it to `## X.Y.Z - YYYY-MM-DD` at release cut. Contributors should not add new version sections in PRs.

## Surfaces owned by maintainers / build scripts (don't hand-edit)

- `.codex/**` — regenerated by `pnpm run build:codex`, except the hand-written `.codex/.codex-plugin/plugin.json` and `.codex/.mcp.json`
- `dist/**` — build output, gitignored
- `packages/mcp-tools/tool-definitions.yaml` — built at pack time, gitignored
- `packages/mcp-skills/skill-definitions.yaml` — built at pack time, gitignored
- `CHANGELOG.md` — maintainer-managed at release cut
- Every host manifest's `version` field — `pnpm run build:version` propagates from `package.json`

## Security

Vulnerabilities — plugin or platform — go to `security@kobiton.com`. See `SECURITY.md`. Never file as a public GitHub issue.
