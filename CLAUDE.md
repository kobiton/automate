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
`run-interactive-session`'s CLI is downloaded on install (pinned version, sha256-verified) and runs on macOS (Apple Silicon), Linux (x64), and Windows (x64 under Git Bash) — on Intel Macs and other unsupported architectures route to `run-automation-suite` or `drive-automation-session`.
README's [Getting Started](README.md#getting-started) carries the full narrated path and a copy-pasteable worked example.

## Commands

```bash
pnpm install                     # CI runs Node 20 / pnpm 9; older versions untested
pnpm run validate                # validate.js + sync-codex-artifacts.js --check + sync-version.js --check
pnpm test                        # vitest run
pnpm run test:watch              # vitest watch mode

pnpm run build                   # = build:tools && build:codex && build:version
pnpm run build:tools             # concatenate tools/*.yaml into dist/tool-definitions.yaml
pnpm run build:codex             # build .codex/: mirror skills/ assets/ scripts/ hooks/, render commands/*.md as Codex skills
pnpm run build:version           # propagate package.json `version` into all host manifests

# Single test file
pnpm exec vitest run scripts/validate.test.js
pnpm exec vitest run skills/run-automation-suite/scripts/render-capabilities.test.js
```

CI runs `pnpm install --frozen-lockfile && pnpm run validate && pnpm test` on every push/PR to `main` (`.github/workflows/ci.yml`), then checks the `packages/mcp-tools` pack contents and, on PRs, that a `tools/` change bumps the package version. CodeQL runs in `.github/workflows/codeql.yml`; `.github/workflows/publish-mcp-tools.yml` publishes the catalog package (see Tool catalog package); `.github/workflows/publish-mcp-registry.yml` publishes `server.json` to the MCP Registry on stable release tags (see `CONTRIBUTING.md` § MCP Registry listing). No lint step.

**Test files** — six suites under `scripts/`, one package suite under `packages/mcp-tools/`, plus one suite per bundled skill runtime under `skills/*/scripts/`. The `.codex/` mirror copies of the skill tests are excluded by `vitest.config.js` (`exclude: ['.codex/**']`) so the same suites don't run twice.

| File | Covers |
|---|---|
| `scripts/validate.test.js` | structural validation across manifests, tool YAMLs, skill frontmatter, README tool parity |
| `scripts/build-tool-definitions.test.js` | tool-definition YAML concatenation, `--out` path resolution |
| `scripts/mcp-tools-dist-tag.test.js` | npm dist-tag for a `packages/mcp-tools` version; stable versions only from `main` |
| `packages/mcp-tools/package.test.js` | catalog package shape (`files`, `exports`, no dependencies) and that its pack-time build equals a fresh build of `tools/*.yaml` |
| `scripts/sync-codex-artifacts.test.js` | `.codex/` mirror sync + `--check` parity, commands rendered as Codex skills, `.codex/package.json`, the `<plugin-root>` reference guard |
| `scripts/sync-version.test.js` | version field sync across host manifests + `CHANGELOG.md` top-entry match |
| `scripts/write-credentials.test.js` | `/automate:setup` credential script: `--init` challenge, `--token` redemption and file write, `--show-profile`, helpers |
| `skills/run-automation-suite/scripts/render-capabilities.test.js` | Appium capability renderer |
| `skills/run-automation-suite/scripts/chromeless-launcher.test.js` | chromeless-launcher dispatcher: argument parsing, per-OS shim layout (forces an unsupported `OSTYPE` to exit before touching Chrome) |
| `skills/drive-automation-session/scripts/appium.test.js` | `node:https` Appium client: request shaping, credentials loading, error envelopes, `screen`'s turn count and warning, `session.log` lines |
| `skills/drive-automation-session/scripts/strip-webview-dom.test.js` | webview DOM reducer |
| `skills/drive-automation-session/scripts/ui-tree.test.js` | shared lean UI-tree view: source-kind detection, native Android / iOS filter (size floor, every targetable element kept with bounds, hoisting, entity passthrough), webview delegation, CLI |
| `skills/monitor-test-run/scripts/poll-test-run.test.js` | test-run poller: state-change emission, terminal detection, line protocol |
| `skills/debug-device-over-vusb/scripts/vusb-preflight.test.js` | vUSB preflight + wrapper: Linux / unknown-host redirect (nothing cached, no download), system-install detection via the `--version` token, cache hit + symlink install, offline hand-off, Windows hand-off steps (adb folder named for the administrator terminal, or an install-adb step when adb is missing), wrapper binary resolution and `login` credential injection — all with a sandboxed `$HOME`, `KOBITON_VUSB_PLATFORM_OVERRIDE`, and a closed-port `KOBITON_VUSB_BASE_URL` so it runs on any OS |

When adding a new tool YAML or skill that hits a new validation path, extend `setupValidProject` in `scripts/validate.test.js`. Pure additions to an existing pattern don't require a fixture update.

## Architecture

Hosts (Claude Code, Copilot CLI, Gemini CLI, Codex CLI, Cursor CLI) read a host-specific MCP config from this repo, then open an MCP connection to `https://api.kobiton.com/mcp` where the actual tools live. **This repo ships manifests, schemas, skills, slash commands, and one SessionStart hook — none of the tool logic is local.** `tools/*.yaml` are the source of the tool catalog the MCP server serves and validates tool arguments against: they are published as the `@kobiton/mcp-tools` package (`packages/mcp-tools/`), so a YAML edit reaches users once a new package version is published and the server deploys it.

A subset of skills follows the same path over the MCP **Skills extension** (`io.modelcontextprotocol/skills`, backed by the generic **Resources** primitive): the `create-test-run` SKILL.md ships in `@kobiton/mcp-skills` (`packages/mcp-skills/`), and the server advertises it on `skills/list` / `skills/get` (plus `resources/list` / `resources/read` as the generic file-bytes surface). On Claude Code, these skills reach the agent from the server through the Skills extension; on other hosts (Codex, Gemini, Copilot, Cursor) the bundled copy in `skills/` is used. Skills with bundled scripts, references, or templates stay plugin-only.

**Double-serving during the beta.** The bundled copy under `skills/create-test-run/SKILL.md` is **not removed** on Claude Code — it stays as the primary copy while Anthropic's Skills-over-MCP is in public beta, for three reasons recorded in Anthropic's `/docs/en/mcp.md`:
- Claude Code does not dedup by name — a skill present in both a plugin and an MCP server appears twice, named `automate:create-test-run` (plugin) and `plugin_automate_kobiton:create-test-run` (MCP, under the plugin's own MCP server).
- Claude Code **ignores `allowed-tools` on MCP skills**. The bundled SKILL.md's `allowed-tools: Read, Skill` only applies to the plugin copy.
- MCP skills from a plugin's own server are **off by default on Team/Enterprise logins** until an admin sets `disableDirectMcpSkills: false` in managed settings (see "Turn on MCP skills for organizations" in Anthropic's `/docs/en/mcp.md`), and **do not load in `claude -p` or the Agent SDK** — users on those paths need the bundled copy.
A Claude Code user with the plugin installed therefore sees both copies, and the two can drift when the plugin's `version` differs from `@kobiton/mcp-skills`'s. The matching version for a given `@kobiton/mcp-skills` release is recorded in that package's `CHANGELOG.md`. **Keep the bundled SKILL.md and `@kobiton/mcp-skills` body byte-identical** (the pack-time build reads directly from `skills/<name>/SKILL.md` so this is automatic — do not edit the yaml output by hand).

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
| `run-automation-suite` | `scripts/render-capabilities.js` parses Appium test scripts and reconciles capabilities against the selected device | refs: `references/capabilities.md`, `references/templates/appium.ejs` |
| `run-interactive-session` | `scripts/run.sh` wraps the kobiton CLI (downloaded by `scripts/install-cli.sh` per the `CLI_VERSION` pin, cached at `~/.kobiton/cli/<version>/`) for natural-language WebDriver / device / file commands | binary is **downloaded, not bundled**; runs on macOS arm64, Linux x64, Windows x64 (Git Bash). Intel Macs unsupported — use `run-automation-suite` instead |
| `drive-automation-session` | `scripts/appium.js` (`node:https`-only Appium HTTP client) drives an automation-type session from a natural-language intent; `scripts/ui-tree.js` writes the lean UI-tree view (webview via `scripts/strip-webview-dom.js`, native trees filtered) that both WebDriver skills read | refs: `references/webdriver.md` (the WebDriver reference shared with `run-interactive-session`: operations, selectors, observe rules, response shapes), `references/endpoint-reference.md` (`appium.js` helpers, capture allowlist), `references/loop-discipline.md`, `references/capabilities.md` |
| `create-test-run` | Conversational glue over the `createTestRun` MCP tool (no local runtime): fills defaults from the createTestRun schema, confirms a summary, creates the run, then offers monitoring in one prompt and delegates to `monitor-test-run` | uses `Skill` to delegate; no `scripts/`. On Claude Code, reached over MCP via `@kobiton/mcp-skills` (Resources primitive) — see "Skill catalog package" below. Other hosts read the bundled copy. |
| `monitor-test-run` | `scripts/poll-test-run.js` (`node:https`-only; reads `~/.kobiton/.credentials`) polls run state over REST and emits only on change; host streams it (Claude Code: `Monitor` tool). Surfaces blockers + the live-remediation URL; auto-opens the window via the shared chromeless launcher when opted in | refs: the bundled poller; reuses `run-automation-suite`'s `chromeless-launcher.*` |
| `debug-device-over-vusb` | `scripts/vusb-preflight.sh` installs the virtualUSB client pinned in `VUSB_VERSION` on first use (macOS: sha256- and Developer-ID-verified `macos.pkg` unpacked to `~/.kobiton/vusb/<version>/virtualUSB.app`; Windows: verified `windows.msi` cached and handed to the user) and installs the `~/.kobiton/bin/vusb` wrapper; `scripts/vusb.sh` resolves the binary by absolute path and injects credentials on `login`. The skill then connects a vUSB-ready private device (`listDevices({virtualUsb: true})`) with `vusb connect --udid`, drives `adb` / `xcrun`, and always `vusb disconnect`s | client is **downloaded on first use of this skill only** (not by the hook); refs: `references/limitations.md`, `references/error-map.md`, `references/cli-reference.md` |
| `upload-app` | Conversational glue: probes `~/.kobiton/bin/kobiton --version`, then uploads with `kobiton app upload` or, without the CLI, with `uploadAppToStore` → PUT (`curl`) → `confirmAppUpload` → `getAppParsingStatus`. `run-automation-suite` and `drive-automation-session` delegate uploads to it with `Skill` | refs: `references/cli.md`, `references/mcp.md`; no `scripts/` |

### Build pipeline

`pnpm run build` runs four sub-steps. Each has a corresponding `--check` mode wired into `pnpm run validate`:

1. `build:tools` (`scripts/build-tool-definitions.js`) — concatenates `tools/*.yaml` into `dist/tool-definitions.yaml` (gitignored). `--out <path>` writes the catalog elsewhere; `packages/mcp-tools` uses it to build its `tool-definitions.yaml` at pack time.
2. `build:skills` (`scripts/build-skill-definitions.js`) — reads each shipped skill's `SKILL.md` from `skills/<name>/SKILL.md` and emits `dist/skill-definitions.yaml` with the shape `{skills: [{name, uri, mimeType, text}]}` (gitignored). `--out <path>` writes elsewhere; `packages/mcp-skills` uses it at pack time. The shipped set is the `MCP_SHIPPED_SKILLS` constant inside the script — a skill with sibling files (scripts, references, templates) is rejected until it is cleaned up for server delivery.
3. `build:codex` (`scripts/sync-codex-artifacts.js`) — mirrors `skills/`, `assets/`, `hooks/` and the runtime scripts in `scripts/` (`install-cli.sh`, `write-credentials.js`) into `.codex/`. Codex CLI's plugin installer silently skips symlinks, so the mirror must ship real files. It also renders each top-level `commands/*.md` as the Codex skill `.codex/skills/<name>/SKILL.md` (Codex has no plugin slash commands), writes `.codex/package.json` (`"type": "module"`, so the bundled `.js` scripts load as ES modules on an installed copy), and fails when a Codex skill or the Codex hook references a `<plugin-root>/…` file the bundle doesn't ship. **`.cursor/mcp.json` is NOT mirrored** — Cursor reads MCP config natively at install time.
4. `build:version` (`scripts/sync-version.js`) — writes `package.json`'s `version` into every host manifest (`.claude-plugin/plugin.json`, `.codex/.codex-plugin/plugin.json`, `.cursor-plugin/plugin.json`, `gemini-extension.json`, plus the plugin entry in both `.claude-plugin/marketplace.json` and `.cursor-plugin/marketplace.json`) and into the MCP Registry listing `server.json`, and verifies the top `## X.Y.Z` entry in `CHANGELOG.md` matches.

`package.json` is the single source of truth for `version`; never hand-edit a manifest's `version` field. `dist/` is gitignored.

### Tool catalog package (`packages/mcp-tools`)

`@kobiton/mcp-tools` ships one file, `tool-definitions.yaml`, built from `tools/*.yaml` by its `prepack` script (gitignored, never committed). It has no JavaScript entry and no dependencies; consumers resolve `@kobiton/mcp-tools/tool-definitions.yaml` by path and pin an exact version. Its `version` is independent of the plugin version.

- Any change under `tools/` bumps `packages/mcp-tools/package.json` `version` in the same PR — CI fails otherwise.
- `.github/workflows/publish-mcp-tools.yml` publishes it: on push to `main` for a stable `X.Y.Z` (dist-tag `latest`), or by a manual run on a branch for a pre-release `X.Y.Z-<channel>.N` (dist-tag `<channel>`, via `scripts/mcp-tools-dist-tag.js`). A stable version off `main` fails; a push to `main` publishes only when it changed the version. A credential-free `build` job installs, tests and packs; the `publish` job (environment `npm-publish`) publishes that tarball with npm trusted publishing (OIDC) and `--ignore-scripts` — no npm token is stored. The workflow never runs on pull requests.

### Skill catalog package (`packages/mcp-skills`)

`@kobiton/mcp-skills` ships one file, `skill-definitions.yaml`, built from each shipped skill's `SKILL.md` by its `prepack` script (gitignored, never committed). It has no JavaScript entry and no dependencies; consumers resolve `@kobiton/mcp-skills/skill-definitions.yaml` by path and pin an exact version. Its `version` is independent of the plugin version and from `@kobiton/mcp-tools`'s version.

The shipped set is the `MCP_SHIPPED_SKILLS` constant in `scripts/build-skill-definitions.js`. A skill with sibling files (scripts, references, templates) is rejected at build time — the server only accepts single-file skills today. Resource URIs follow the scheme `kobiton://skills/<name>/SKILL.md`.

- A change to any shipped skill's `SKILL.md` bumps `packages/mcp-skills/package.json` `version` in the same PR — the publish workflow fails otherwise.
- `.github/workflows/publish-mcp-skills.yml` mirrors the tools' publish workflow: on push to `main` for a stable `X.Y.Z` (dist-tag `latest`), or by a manual run on a branch for a pre-release `X.Y.Z-<channel>.N` (dist-tag `<channel>`). Trusted publishing via OIDC, environment `npm-publish`, no long-lived tokens.

## Cross-tool surface

The plugin ships configs for five AI CLI hosts. Source-of-truth is the root files; `.codex/` is generated by `build:codex` except its hand-written `.codex/.codex-plugin/plugin.json` and `.codex/.mcp.json`, while `.cursor/mcp.json` and the `.cursor-plugin/` manifests are hand-authored.

| Host | MCP config | Plugin manifest | Context file |
|---|---|---|---|
| Claude Code | `.mcp.json` (OAuth) + `.mcp.apikey-example.json` (API key) | `.claude-plugin/plugin.json` + `.claude-plugin/marketplace.json` | `skills/*/SKILL.md` |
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
| `run-automation-suite` | **yes** — reads the user's own Appium script directory and runs it | **no** — the skill never reads that file; the user's script carries its own Kobiton credentials in its capabilities / hub URL | Node 18+, Appium 2.x, plus the script's own language runtime (npm / python / java / dotnet / ruby) | no | no |
| `upload-app` | **yes** — reads the build from local disk | **no** for the MCP path; the optional CLI path reads it through the `~/.kobiton/bin/kobiton` wrapper, and without it the skill uploads with the MCP tools | no — the kobiton CLI is optional; the MCP path PUTs with `curl` | no | no |
| `run-interactive-session` | **yes** — executes the downloaded CLI binary cached under `~/.kobiton/cli/` | **yes** — `run.sh` loads it before invoking the binary | **macOS (Apple Silicon), Linux (x64), Windows (x64 under Git Bash).** The CLI is downloaded by `install-cli.sh` per the `CLI_VERSION` pin (sha256-verified; first run needs network once). **Intel Macs unsupported** (no macos-x64 build published) — route to `run-automation-suite` or `drive-automation-session`. Node 18+ for the lean page-source view (`drive-automation-session/scripts/ui-tree.js`) | no | no |
| `debug-device-over-vusb` | **yes** — runs the cached virtualUSB client under `~/.kobiton/vusb/` (or the system install), hands the device to local `adb` / `xcrun`, writes artifacts under the workspace | **yes** — `vusb.sh login` reads it to sign the client in with the API key | **macOS (any architecture** — the pinned `.pkg` is universal; downloaded on first use of the skill by `vusb-preflight.sh`, sha256-verified, cached; the first connect needs one administrator dialog in a GUI session**), Windows (x64** — the verified `.msi` is installed once by the user with administrator rights, then `vusb setup-adb`**). Linux: no** (the preflight redirects). iOS devices are list-only on Windows hosts | no | no |

**In one line:** `create-test-run` is the plugin's only pure-MCP skill, so it is the only one that works when the host provides nothing but an authenticated MCP connection — a chat surface, or the MCP-only entries at the bottom of `AGENTS.md`'s Cross-host install table. Every other skill needs a persistent local filesystem *and*, in most cases, a credentials file that only `/automate:setup` writes; those requirements are what a CLI host (Claude Code, Codex CLI, Gemini CLI, Copilot CLI, Cursor) supplies. When a capability is missing, name the specific missing one and the alternative — "needs the credentials file `/automate:setup` writes" tells the user what to do; "needs a CLI host" does not.

## Slash commands

Two commands ship in two file formats so each host can read its preferred one. Markdown is the format Claude Code historically reads (and what Copilot CLI and Cursor read today); TOML is Gemini CLI's native format. Codex CLI has no plugin slash commands, so `build:codex` renders each Markdown command as a Codex skill, which Codex namespaces as `automate:setup` / `automate:doctor`. Cursor reads the Markdown commands but registers them **without the `automate` namespace** — they surface as `/setup` and `/doctor` (disambiguate from Cursor's built-ins by the Kobiton description).

| Command | Claude Code / Copilot CLI | Gemini CLI | Codex CLI (skill, generated) |
|---|---|---|---|
| `/automate:setup` | `commands/setup.md` | `commands/automate/setup.toml` | `.codex/skills/setup/SKILL.md` (`automate:setup`) |
| `/automate:doctor` | `commands/doctor.md` | `commands/automate/doctor.toml` | `.codex/skills/doctor/SKILL.md` (`automate:doctor`) |

- `/automate:setup` — bootstraps `~/.kobiton/.credentials`: `scripts/write-credentials.js --init` prints a challenge, the `getCredential` tool trades it for a single-use exchange token, and the script redeems the token directly against the Kobiton API and writes the file. The API key never appears in a tool result, a command line, or the transcript; every display of it is masked to the last 4 characters. Also re-runs `install-cli.sh`, which downloads the pinned CLI build on first run and installs the `~/.kobiton/bin/kobiton` wrapper the `run-interactive-session` skill depends on (Claude Code and Codex CLI also install it via SessionStart). The hook writes no credentials, so every host runs setup once.
- `/automate:doctor` — read-only health check: CLI install, credentials file, active profile, required fields, CLI version drift (pinned vs installed vs latest published), and the vUSB client pin (Check 6: pinned vs installed, and whether the pin is still published — skipped, not failed, when no client is installed; at most one HEAD request and only when a client exists).

Gemini CLI derives `/automate:setup` from the directory path `commands/automate/setup.toml`. Claude Code and Copilot CLI read `commands/setup.md` with the plugin name (`automate`) supplying the namespace. When changing one command's behavior, change both file formats so cross-host parity holds; run `pnpm run build:codex` to regenerate the Codex skill from the Markdown.

## Hooks

`hooks/hooks.json` ships a single `SessionStart` command hook that runs `bash ${CLAUDE_PLUGIN_ROOT}/scripts/install-cli.sh` to ensure the pinned CLI build is cached (download on first run, no network on cache hits) and install the `~/.kobiton/bin/kobiton` wrapper. The Codex mirror at `.codex/hooks/hooks.json` carries the same hook, and `.cursor/hooks/hooks.json` carries a `sessionStart` equivalent (`${CURSOR_PLUGIN_ROOT}` interpolation). On Codex, the user trusts the hook once via `/hooks`; subsequent sessions run it silently. On Claude Code it runs every session. Cursor ships the hook but does not currently execute SessionStart hooks for plugins — Cursor users run `/setup` once instead.

The virtualUSB preflight (`skills/debug-device-over-vusb/scripts/vusb-preflight.sh`) is deliberately **not** hooked: it downloads a ~30 MB client, so it runs only from Step 1 of the `debug-device-over-vusb` skill (or by hand). Users who never invoke that skill never download it, and `/automate:setup` does not run it either.

When modifying `scripts/install-cli.sh` or `scripts/write-credentials.js`, run `pnpm run build:codex` to refresh the `.codex/scripts/` mirror — the `--check` mode in `pnpm run validate` will otherwise fail CI. A new script that a hook or a command step runs goes in the `scripts` entry's `include` list in `scripts/sync-codex-artifacts.js`; the build fails while a Codex skill or the Codex hook references a file the mirror leaves out. Hook scripts should be idempotent.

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

1. Create `skills/<name>/SKILL.md` with frontmatter (`name`, `description`, plus standard skill fields). Body is numbered `### N. Step` blocks, imperative tone written for the AI host (not the end user), end with an error-handling section and a summary step.
2. Co-locate runtime under `skills/<name>/scripts/` and references under `skills/<name>/references/`.
3. Run `pnpm run build:codex` to populate the `.codex/skills/<name>/` mirror. A skill can't share its name with a command in `commands/` — the build renders each command as a Codex skill of that name and fails on a clash.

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
