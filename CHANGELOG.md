# Changelog

## 1.21.0 - 2026-12-22

### Changed: `run-interactive-session` drives several sessions at once

The skill names the session on every kobiton command with `-s <session-id>`, so it can keep sessions open on several devices, drive each one and come back to an earlier one.
It needs a kobiton CLI that saves each session's token: with an older build only the session created last can be driven.
The skill still creates every session with `--hide` and handles no session token.

### Added: `run-interactive-session` lists what a session recorded

After it ends a session, the skill lists the session's video, device log and crash logs next to its Portal link, and offers to download them into `.kobiton/sessions/<session-id>/`.
It downloads and summarizes crash logs by itself.
The download links are valid for 15 minutes and are not saved.

### Changed: the Claude Code hook covers each session's saved token

The hook also refuses reading the files in `~/.kobiton/.sessions/`, where the kobiton CLI saves each session's token: with the Read tool, a search of the folder, or a command with a wildcard in the folder's name (`~/.kobiton/.s*/*`).

## 1.20.0 - 2026-12-15

### Changed: the credentials file is TOML, and the kobiton CLI and the virtualUSB client read it themselves

`/automate:setup` saves `~/.kobiton/.credentials` as TOML, one table per profile with quoted string values, which is the file the kobiton CLI and the virtualUSB client sign in from.
The skills no longer pass either program a username or an API key: `kobiton …` and `vusb login` sign in from the saved profile (`KOBITON_PROFILE` names another one).
Every plugin script that signs in (`monitor-test-run`'s poller, `drive-automation-session`'s Appium client, setup and doctor) reads the file through one module and picks the profile the way the CLIs do.
A `KOBITON_PORTAL` set in the environment is the portal they use, as given, as for the kobiton CLI.
`debug-device-over-vusb` sends you to `/automate:setup` when `vusb login` cannot read the saved profile.

### Changed: `run-interactive-session` runs `kobiton` directly, on Windows without Git Bash too

The skill runs the `kobiton` on your `PATH` and its instructions hold what the CLI's own help does not say; `kobiton long-help` lists the commands and `kobiton <command> <subcommand> --help` gives their flags.
It needs no `bash`: on Windows without Git Bash the agent runs the same commands in PowerShell.
`upload-app` probes and uploads with `kobiton` directly as well.
One session at a time: each `session create` replaces the saved session token, so the skill ends a session before it creates another.
The skill's device shell notes follow the CLI: `device shell` (still also `device adb-shell`), and on public cloud and trial devices the server refuses only commands that can take a device out of service.

### Changed: `debug-device-over-vusb` runs `vusb` directly, on Windows without Git Bash too

The skill runs the `vusb` on your `PATH` and no bundled script; its instructions hold only what `vusb --help` does not say.
It reads `vusb status --udid <udid>` by its exit status (attached, not attached, or no answer from the virtualUSB daemon), so it needs a virtualUSB client whose `vusb status` takes `--udid`.
It needs no `bash` and no Node: on Windows without Git Bash the agent runs the same commands in PowerShell.
The check before connecting is gone; a host the client does not support and a missing client are reported from the client's own output. On macOS, approving the administrator dialog of the first connect replaces a virtualUSB daemon from another install or version, and devices attached through that install are dropped: the skill says so when it asks you to approve.
`connect` still runs in the background until `disconnect`, and the skill stops it when it outlives the disconnect.

### Changed: sessions the plugin starts record Session Explorer data

`run-interactive-session` creates every session with `--hide --capture screenshots,view-trees,foreground-apps,video,logs,metrics,user-action,wait-for-idle`, so the session's Session Explorer in the Portal has screenshots, view trees, video, device logs, metrics and the actions run.
When the CLI cannot start the capture, the skill shows the CLI's error and stops; it never continues with a session that records nothing.

### Changed: the device view opens in a Chrome app window on Windows again, with no script

`run-automation-suite`, `drive-automation-session` and `monitor-test-run` open the device view with one command for your OS: `open` on macOS, `Start-Process` in PowerShell or `start` in cmd on Windows, and `google-chrome` on Linux.
On Windows the window needs neither Git Bash nor a script.
The page the command opens sizes the window (540×920 for a phone, 780×920 for a tablet, 880×920 for a fold, 1400×900 for live remediation), then loads the device view.
The window opens in your Chrome profile, so you stay signed in to the portal: the one Chrome used last, or the one you name (the last folder of Profile Path at `chrome://version`), which the skill remembers with your browser choice.
`monitor-test-run` follows your saved browser choice too.
When Chrome is not found, the skills open the device view in your default browser, on Windows included.
A device URL or profile name with characters outside a plain portal address is printed for you to open, and no command runs.

### Added: on Claude Code, a hook keeps the session token and the API key out of the conversation

Without `--hide` the CLI prints the session token into the conversation.
The Claude Code plugin now runs one hook, before a Bash or PowerShell command runs, that refuses such a command and asks for `--hide`.
It also refuses a `session create` whose log level is not `off`, `error`, `warn`, `info` or `debug`: at trace the CLI prints the response that carries the token.
The same hook refuses reading `~/.kobiton/.credentials` (the API key), `~/.kobiton/.setup-pending` (it redeems the setup token for the key) and `~/.kobiton/.session` (the session token): with the Read tool, a search of the folder, or a Bash or PowerShell command that reads one.
It reads the text of the call only, runs no other program and changes nothing.
No other host runs a hook; there the skills' own rules apply.

### Added: an icon for the Claude plugin directory

The Claude plugin ships `.claude-plugin/icon.png`, the Kobiton logo on a white square, for its listing in the Claude plugin directory.

### Added: Skills-over-MCP delivery for `upload-app` on Claude Code

The `upload-app` skill is now **also** served by the Kobiton MCP server at `https://api.kobiton.com/mcp` through the MCP Skills extension in addition to being bundled in the plugin. The bundled plugin copy remains primary on every host. On Claude Code (v2.1.331+) a session with the plugin installed will list both copies (`automate:upload-app` and `plugin_automate_kobiton:upload-app`). Either copy uploads with the kobiton CLI when it can run it, and with the MCP tools otherwise. Other hosts (Codex, Gemini, Copilot, Cursor) read the bundled copy, which is unchanged.

This is the first multi-file skill delivered over MCP: the catalog shape in `@kobiton/mcp-skills` adds a nested `files[]` per skill so a skill can ship `SKILL.md` plus `references/*.md` sibling files (`upload-app` ships three files; `create-test-run` remains one). See `CLAUDE.md` § "Skill catalog package" for details.

### Changed: `/automate:doctor` checks that both programs can use the saved profile

The kobiton CLI check, and the virtualUSB client check when the client is installed, fail for a build that does not sign in from the saved profile, and name the install page for a current build.
The credentials file check fails for a file that is not TOML, with the number of the first such line.
The virtualUSB client check also fails for a build whose `vusb status` does not take `--udid`, and names the client's path with a note when its folder is not on `PATH` in this shell yet.

### Removed: the kobiton CLI and virtualUSB wrapper scripts

`skills/run-interactive-session/scripts/run.sh` is gone, with its `KOBITON_CLI_BIN` override.
`debug-device-over-vusb`'s `vusb.sh`, `vusb-preflight.sh` and `vusb-lib.sh` are gone, with the `KOBITON_VUSB_BIN` override, and so is its `references/cli-reference.md`.

### Removed: the chromeless launcher scripts

The `chromeless-launcher` scripts are gone, and no skill pre-approves a command to open a browser: your agent asks before it opens one.
The app window opens in Google Chrome only; with Chromium, Brave or Chrome Canary, the skills open your default browser.
macOS no longer asks to let your terminal control Google Chrome.

### Upgrade note

- Update the kobiton CLI and the virtualUSB client first: a build that does not read the credentials file cannot sign in from it, and `debug-device-over-vusb` needs a virtualUSB client whose `vusb status` takes `--udid`. `/automate:doctor` says which one is too old.
- Run `/automate:setup` once: it rewrites a file that an earlier plugin version saved, and keeps every profile in it.
- The plugin's scripts use the profile `KOBITON_PROFILE` names, `[default]` otherwise. Earlier versions read the last value of each key in the file, whatever its profile, so with a second profile after `[default]` they used that one; set `KOBITON_PROFILE` to keep using it.
- Every AI host on the machine shares that file. After the rewrite, a plugin copy older than 1.20.0 on another host reads the quotes as part of each value and fails to sign in, so update the plugin on every host you use.
- Do not run `/automate:setup` or `/automate:doctor` from a copy older than 1.20.0 after the rewrite: that setup writes `KEY=value` lines back into the file, which then stops being TOML for the CLIs and for every updated copy until setup runs again from 1.20.0, and that doctor reports the rewritten file as healthy.
- On Gemini CLI, a session the skill starts can carry no AI tool name: the kobiton CLI names the tool from the host's environment, and the wrapper's fallback to the plugin's install path is gone.

## 1.19.1 - 2026-12-16

### Added: Skills-over-MCP delivery for `create-test-run` on Claude Code

The `create-test-run` skill is now **also** served by the Kobiton MCP server at `https://api.kobiton.com/mcp` through the MCP Skills extension (`io.modelcontextprotocol/skills`, backed by the generic Resources primitive) in addition to being bundled in the plugin. The bundled plugin copy remains primary on every host. On Claude Code (v2.1.331+) a session with the plugin installed will list both copies (`automate:create-test-run` and `plugin_automate_kobiton:create-test-run`); the two SKILL.md bodies are byte-identical. Other hosts (Codex, Gemini, Copilot, Cursor) read the bundled copy. Skill behaviour is unchanged.

The SKILL.md body ships in a new sibling catalog package, `@kobiton/mcp-skills`, built from each shipped skill's `SKILL.md` at pack time. The package follows the same conventions as `@kobiton/mcp-tools` (no JS entry, no dependencies, OIDC trusted publish, independent versioning). See `CLAUDE.md` § "Skill catalog package" for details.

## 1.19.0 - 2026-12-08

### Changed: you install the kobiton CLI and the virtualUSB client; the plugin downloads nothing

The plugin no longer downloads, caches or installs a program.
Install the kobiton CLI from [Set up the Kobiton CLI](https://docs.kobiton.com/kobiton-cli/set-up-cli) for `run-interactive-session` (and, optionally, `upload-app`), and the virtualUSB client from [Set up virtualUSB](https://docs.kobiton.com/debugging/set-up-virtualusb) for `debug-device-over-vusb`.
The skills run the first `kobiton` on `PATH` (else `~/.local/bin/kobiton`) and the first `vusb` on `PATH` (else where its installer puts it).
When a program is missing, the skill stops and names its install page.
The plugin no longer compares builds against a minimum version (the `CLI_VERSION` and `VUSB_VERSION` files are gone): the kobiton CLI and the virtualUSB client say themselves, at most once a day, when a newer build is published (`KOBITON_UPDATE_CHECK=0` turns that off).
`debug-device-over-vusb` now runs on Linux hosts too.

### Removed: the SessionStart hook, `install-cli.sh` and the `~/.kobiton/bin` links

No host runs a plugin hook any more.
`/automate:setup` and `/automate:doctor` remove the `~/.kobiton/bin/kobiton` and `~/.kobiton/bin/vusb` links that earlier versions created, and offer to delete the downloads those versions left in `~/.kobiton/cli/` and `~/.kobiton/vusb/`; they delete them only when you agree.

### Changed: `/automate:doctor` checks offline

Doctor runs five read-only checks without network access: the kobiton CLI (installed, with its build), the credentials file, the active profile, required fields, and the virtualUSB client (skipped when it isn't installed).
It no longer compares against the newest published CLI build, and it ends with `Summary: <n>/5 checks passed.`, plus the number skipped when a check was skipped.

### Changed: Claude Code installs a release tag that holds only the plugin

The Claude Code marketplace entry now installs the tag `claude-plugin-v1.19.0` from GitHub instead of the repository root.
The tag holds only what the plugin runs: the manifest, a short README, the skills, the commands, their scripts, `.mcp.json` and `LICENSE`; no tests, lockfile or contributor files.
Its `package.json` only marks the scripts as ES modules and lists no dependencies, so installing the plugin runs no npm install.
Claude Code receives each plugin change with a new version, when its tag is pushed.
The manifest now carries the privacy policy link.

### Changed: skills pre-approve fewer tools

Each skill and command pre-approves only `Read`, `TaskStop`, a few narrow commands and its own plugin scripts, except the ones that run the kobiton CLI and the virtualUSB client.
Claude Code now asks you once before other calls, such as a kobiton CLI or virtualUSB command, `node`, `curl`, `open`, a script by path, or one skill handing off to another.
`run-interactive-session` and `debug-device-over-vusb` read and search their workspace files with the `Read` and `Grep` tools, so no skill pre-approves `cat`, `grep`, `head` or `tail`.

### Changed: the skills leave the credentials to their scripts

Skill and command text no longer names the credentials file or its keys: the scripts sign in with the profile `/automate:setup` saves and report missing credentials with the `/automate:setup` remedy.
`debug-device-over-vusb` signs the virtualUSB client in before it picks a device.
`run-interactive-session` builds the portal link from the MCP server's address.

### Fixed: `--hide` with global flags

The `run-interactive-session` wrapper adds `--hide` to `session create` wherever the CLI's global flags sit, so the session token is never printed.

### Removed: the chromeless window on Windows

On Windows the skills open the device view in your default browser; the PowerShell window launcher is gone.
macOS and Linux keep the chromeless Chrome window.

### Changed: no install commands in the docs

The README, `AGENTS.md` and the skills link to install pages and to files on GitHub instead of showing `curl` downloads or global npm installs.

### Changed: capability rendering without a template engine

`run-automation-suite` renders Appium capabilities without `ejs`, so the plugin has no runtime dependencies.
Values are written exactly as given; the old template HTML-escaped characters such as `&` and `<` in session names and descriptions.

### Upgrade note

Install the kobiton CLI and, if you use `debug-device-over-vusb`, the virtualUSB client from the pages above, then run `/automate:setup` or `/automate:doctor` once to remove the old links.
Your credentials file keeps working.

## 1.18.0 - 2026-11-30

### Changed: tool results trimmed to what agents use

The hosted server's tool results carry only the fields agents use:

- `getSession` returns the session summary and `scan_status`. It no longer returns `video_url`, `log_url`, `log_download_url` or `test_report_url`; get those links from `getSessionArtifacts`.
- `getSessionArtifacts` returns `sessionId`, `video` (`{url}` or null), `testReport` (`{url}` or null) and `logs`. `logs` carries `preview_url`, `preview_size`, `download_url`, the `appium_`, `ui_automator_`, `xcui_test_` and `xium_` `preview_url` / `preview_size` pairs, and `crash_logs` (`app_package_name`, `preview_url`, `preview_size`).
- `startNativeSession` no longer returns a test report link; get the report from `getSessionArtifacts` after the run.
- `listSessions` returns `sessions`, `current_page`, `current_size` and `total_items`. Its sessions no longer carry `is_cloud`: the session list has no such field, so it always read false. `getSession` returns it.

### Changed: link lifetimes

`uploadAppToStore`'s `upload_url`, every `getSessionArtifacts` link, the crash log and screenshot links from `listCrashValidations` and `listAccessibilityValidations`, the recorded step screen links from `listFlexCorrects`, and the app icon links from `getTestCase` and `getTestSuite` with `includeAppData` are valid for 15 minutes from the call (they were 12 or 24 hours); an upload must start within that time.
The tool descriptions (catalog `@kobiton/mcp-tools` 1.3.0), skills, `AGENTS.md` and README state these lifetimes and say not to keep the links in saved logs or evidence.
The "pre-signed URLs expire after 30 minutes" claim in the README and `run-automation-suite` was wrong and is removed.

### Changed: `uploadAppToStore` checks the upload before returning a link

`uploadAppToStore` returns an error instead of a link when the filename's extension is not .apk, .aab, .ipa, .app or .zip, or when the user's role can't upload apps.

### Added: `upload-app` skill

`upload-app` uploads a local build to the app repository and returns `kobiton-store:v<Version ID>` once parsing is `OK`.
It uses `kobiton app upload <path>` when `~/.kobiton/bin/kobiton --version` succeeds, reading `Parsing status`, `App ID` and `Version ID` from the output (a parsing failure still exits 0), and the four-step MCP flow otherwise; the CLI stays optional.
`run-automation-suite` and `drive-automation-session` upload through it, and `run-interactive-session` reads `app upload` output as it describes.

### Changed: skills fetch artifact links only when asked

`run-automation-suite` ends a run with the portal session link and fetches artifact links only when the user wants the files; the skills no longer list screenshots among the artifacts, which `getSessionArtifacts` never returned.
`run-interactive-session` reads the test report from `testReport.url`.

## 1.17.0 - 2026-11-30

### Added: Kobiton in the MCP Registry

The hosted server (`https://api.kobiton.com/mcp`) is listed in the official MCP Registry as `com.kobiton/mcp`, so registry-aware clients can find and install it without knowing the URL; sign-in stays Kobiton OAuth.
`server.json` describes the listing, and its `version` follows `package.json` through `pnpm run build:version`.
`pnpm run validate` now checks that `server.json` stays in the `com.kobiton/` namespace, keeps its description within the registry's 100-character limit, and lists the same URL as `.mcp.json`.
The `Publish MCP Registry listing` workflow publishes it on each stable release tag whose commit is on `main`, signing in with the kobiton.com DNS key (`CONTRIBUTING.md` § MCP Registry listing has the one-time setup).

## 1.16.0 - 2026-10-16

### Changed: `userIntent` is optional on every tool

No tool lists `userIntent` in `required` any more, so a call without it is no longer rejected; when it is sent, it is still recorded with the call for audit logging.
Its description is now one line on every tool, "A brief summary of why this call is being made.", which takes about 4,400 characters off the tool definitions a client loads (catalog `@kobiton/mcp-tools` 1.2.0).
`AGENTS.md` and the skills say to pass `userIntent` when a call's tool name and arguments show what it does but not why, and to omit it when the reason is obvious from the call; `/automate:setup` calls `getCredential` without it.

### Added: tool metadata checks in `pnpm run validate`

`scripts/validate.js` fails a tool that has no `title`, no boolean `readOnlyHint` or `destructiveHint`, does not declare `userIntent` as a string, lists it in `required`, or words its description differently.
`CONTRIBUTING.md` lists `title` and both hints as required.

## 1.15.0 - 2026-10-05

### Added: lean UI-tree view for the WebDriver skills

`drive-automation-session` and `run-interactive-session` now read a lean view of the page source instead of the whole tree.
A new shared filter, `skills/drive-automation-session/scripts/ui-tree.js` (Node, no dependencies; `node ui-tree.js <source-file>` prints the lean view), keeps only the elements an agent can target or read — ids, accessibility labels, text and hints, clickable / scrollable / checkable flags and the focused element — with their bounds, and preserves element tag names so selectors built from it resolve against the live session.
Native UiAutomator2 and XCUITest trees are filtered for the first time; on representative settings screens the lean view is about 77% (Android) and 71% (iOS) smaller than the raw source.
Webview pages keep the existing stripped DOM unchanged.
The shared WebDriver reference (below) carries the read rule for both skills: the lean view is the default read, the full source is the escape hatch (an unavoidable positional XPath, an expected element missing from the lean view, or `no such element` twice in a row), selectors come from identifying attributes rather than position, and the screenshot is read on demand.

### Changed: `screen` writes the lean view and always keeps the raw source

In `drive-automation-session`, `screen` now writes the lean view to `source-<ts>.xml` and the raw `/source` body to `source-<ts>.full.xml` on every turn that captures the source (previously only on webview turns; native trees were written raw to the XML file).
The new `--full` flag restores the previous XML output (stripped webview DOM, raw native tree) and combines with `--xml-only`.
The stdout / `response-<ts>.json` line adds `mode` (`lean` | `full`) and `fullXmlBytes`; the screen hash still covers `source-<ts>.xml` plus the screenshot.
The `--xml-only` / `--png-only` docs now describe what each captures.

### Changed: `run-interactive-session` page source

Step 4 saves `wd get source` to `source-<ts>.full.xml`, writes the lean view to `source-<ts>.xml` with the shared filter, and reads the lean file.
The skill now allows `Bash(node:*)`.

### Added: one WebDriver reference for both WebDriver skills

`skills/drive-automation-session/references/webdriver.md` is now the single WebDriver reference for `drive-automation-session` and `run-interactive-session`.
Both skills send the same W3C WebDriver / Appium calls — the CLI's `wd post <path> '<json>'` / `wd get <path>` is the same `POST` / `GET /session/{id}/<path>` that `appium.js` sends — so the reference describes each operation once, as a method, a path and a body, next to a short table of how each skill sends it.
It covers the operations (the union of both skills' previous command tables), selector rules, the find-then-act workflow and the coordinates fallback, web content and context switching, what to observe (lean view, full source, screenshot), and the response and error shapes.
`run-interactive-session` replaces its WebDriver command table, response-shape notes, web-content note and selector guidance with a short section that names its transport and links the reference; its `references/response-shapes.md` keeps a short table of what `wd` prints (the unwrapped result of every call: the element object for a find, `null` for a call with no result, a top-level `{"error","message"}` for a failure).
`drive-automation-session`'s `references/endpoint-reference.md` keeps only what is specific to that skill: how `appium.js` sends a call and reports its result, the scriptless-capture allowlist, the helpers, the session lifecycle, the endpoints the capture doesn't record, and the loop-control sentinels.

### Changed: `drive-automation-session` artifacts use timestamped names

`drive-automation-session` now names its session artifacts the way `run-interactive-session` does: `<kind>-<ts>.<ext>` under `.kobiton/sessions/<session-id>/`, with `<ts>` the call's epoch seconds.
Each `appium.js` call with `--session-dir` takes one timestamp, moving to the next free second when two calls land in the same second, so names stay unique and sort in call order.
`screen` writes `source-<ts>.xml` (lean view), `source-<ts>.full.xml` (raw source) and `screenshot-<ts>.png`; every screen and act call writes `request-<ts>.json` and then `response-<ts>.json` or `error-<ts>.json`; `control` writes `control-<ts>.json`.
These replace the `iter-NNN.*` files (`iter-NNN.xml`, `.full.xml`, `.png`, `.request.json`, `.response.json`, `.error.json`, `.control.json`).
`screen`'s stdout line adds `ts` and the names of the files it wrote (`source`, `fullSource`, `screenshot`), and `control`'s stdout adds `ts`; an act call's stdout is still the raw WebDriver response body, and a failure still prints to stderr.
The `--iter` flag and the `ITER` environment variable are removed, and `session.log` lines carry `ts=` instead of `iter=`.

### Changed: `drive-automation-session` warns on the turn count instead of capping iterations

`screen`'s stdout line adds `turns`, the number of screen and act calls in the session so far (the `request-<ts>.json` files on disk, this call included).
From 100 turns, and every 25 turns after, it also adds a `warning` that tells the host to check whether the flow is progressing and to end with `control --blocked` if it is not; a threshold reached by an act call is reported on the next `screen`.
The warning is a prompt, not a stop: an act call's stdout is unchanged, and nothing is written to stderr.
`appium.js` appends to `<session-dir>/session.log` itself: `ts=<ts> error` for every call that writes `error-<ts>.json`, `ts=<ts> turns=<n> warning` for every warning, and `ts=<ts> capture-warning=execute/sync url=<url>` (or `=execute`) for every script call, which the saved test case won't contain.
The `MAX_ITERS` iteration cap and the host-side per-turn bookkeeping snippet are removed; the platform's session-duration cap and `appium:newCommandTimeout` are the hard limits.

### Changed: validation reads say when a result may still be partial

- `getSession` documents `scan_status`: one entry per background validation scan (`accessibility`, `crash`, `response_time`, `flex_correct`), each `complete`, `in_progress` or `not_applicable`. A type reads `in_progress` for at most 24 hours after the session ends (accessibility can take several hours); check it before treating a validation list as final, and after a few checks minutes apart report the findings as partial instead of waiting longer.
- The six per-type validation list tools no longer call an empty result a normal answer: an empty or short result may be partial while the session's validation scan is still running.
  `listAccessibilityValidations`, `listCrashValidations`, `listResponseTimeValidations` and `listFlexCorrects` point to `getSession` `scan_status`; `listBlockerValidations` and `listElementSelectionValidations` point to `getTestRun` `is_processing` and the execution scanning statuses, and say to report a still-processing result as possibly partial after a few checks rather than wait.
- `getAccessibilityValidationsSummary` documents `scan_complete` (true when no more accessibility findings will arrive).
- `listCrashValidations` documents `pending_count` (crash logs still being processed; when above 0 the list is partial).
- `getTestRun` documents the per-execution `accessibility_scanning_status`, `crash_scanning_status` and `network_payload_scanning_status` next to `is_processing`.

### Changed: bounded pages on list tools

- `listTestCases`, `listTestSuites` and `listTestRuns` document `rowsPerPage` as default 10, max 20 (larger values are reduced to 20).
- `getUserInputEvents` `limit` is now documented as default 10, max 20 (was default 50, max 200); page forward by calling again with the newest event's timestamp as `sinceTimestamp` until a call returns fewer than `limit` events. The next page skips any other event with exactly that timestamp.
- `listDevices` documents `private_devices_total`, `cloud_devices_total` and `favorite_devices_total` (one per list returned, counted after the filters and before the limit) and the top-level effective `limit`; when a total exceeds `limit`, narrow with `platform`, `deviceName`, `udid` or `deviceGroup`.

## 1.14.2 - 2026-10-06

### Added: `@kobiton/mcp-tools` tool catalog package

`packages/mcp-tools` publishes the schemas in `tools/*.yaml` as one catalog file, `tool-definitions.yaml`, in the `@kobiton/mcp-tools` npm package.
A pull request that changes `tools/` bumps the package version (CI checks it), and the `Publish MCP tools` workflow publishes each new version.
Plugin behavior is unchanged.

## 1.14.1 - 2026-10-05

### Fixed: `/automate:setup` writes the canonical API URL

Setup in 1.14.0 could write a deployment-specific API host (for example `https://api-prod-blue.kobiton.com`) to `KOBITON_PORTAL` instead of `https://api.kobiton.com`. The setup script now writes the API URL that `getCredential` returned, the same host it redeems the setup token against. If you ran setup with 1.14.0, run `/automate:setup` again to switch your profile to the canonical URL; the existing profile keeps working in the meantime.

## 1.14.0 - 2026-10-02

### Changed: `/automate:setup` keeps your API key out of the assistant

Setup now works like a PKCE exchange:

- The new `scripts/write-credentials.js --init` creates a secret on disk and prints only its challenge.
- `getCredential` trades the challenge for a single-use setup token that expires within minutes.
- The script redeems the token together with the secret directly against the Kobiton API and writes `~/.kobiton/.credentials` itself.

The conversation only ever sees the challenge, the token, and the last 4 characters of the key. The script sends the token only to `https` Kobiton API hosts, unless you add your own host to `KOBITON_SETUP_TRUSTED_HOSTS`.

### Changed: setup writes a dedicated, reused API key

Setup now writes a key named `kobiton-mcp-<host>` (for example `kobiton-mcp-claude`) instead of your first API key. It is created the first time and reused on every later setup from the same assistant. No key is ever rotated. Setup now also works under API key auth.

### Changed: one masking format

Every place setup shows an API key now shows only its last 4 characters (`…abcd`). Previously the existing-profile check showed the first and last 4 characters and the confirmation summary showed the first 8.

### Upgrade note

Older plugin versions can no longer complete setup: `getCredential` now asks them to update. Credentials files written earlier keep working. Transcripts of setup sessions from earlier versions contain the full API key; if you shared one, rotate that key in the Kobiton portal (**Settings > API Keys**) and run `/automate:setup` again.

## 1.13.0 - 2026-09-23

### Added: debug-device-over-vusb skill

A sixth skill, `debug-device-over-vusb`, attaches a real Kobiton device to the user's own machine over virtualUSB so it shows up in local `adb` (Android) or Xcode (iOS), then drives the familiar debug loop from plain language — install a local build, reproduce the problem, capture logcat / device logs and screenshots — and always disconnects. It targets private devices only, found with the new `listDevices` filter below, and never calls `reserveDevice` / `terminateReservation`: `vusb connect --udid` books the device itself and `vusb disconnect --udid` is the release.

- **Pinned client, installed on first use.** The plugin pins one virtualUSB client build in `skills/debug-device-over-vusb/VUSB_VERSION`. `scripts/vusb-preflight.sh` (Step 1 of the skill — deliberately *not* run by the SessionStart hook or `/automate:setup`, so users who never invoke the skill download nothing) fetches that build from `https://public.kobiton.download/virtualusb/<version>/`, verifies its published sha256 and, on macOS, Kobiton's Developer ID signature on the package and the unpacked bundle (re-checked, with the version, on every cache hit), and on macOS unpacks the whole `virtualUSB.app` bundle into `~/.kobiton/vusb/<version>/` — the `.pkg` is universal, so Intel and Apple Silicon Macs both run it from the cache. On Windows the verified `.msi` is cached and the exact install steps (UAC, then `vusb setup-adb` in an administrator terminal) are handed to the user. Linux hosts are redirected. A cache hit performs no network I/O; a checksum mismatch discards the download and leaves any existing cache untouched; an existing `/Applications/virtualUSB.app` (or Windows install) at another version is used as-is with a drift warning instead of unpacking a second copy, and a running virtualUSB daemon whose version differs from the client in use stops the preflight (virtualUSB 1 and 2 cannot coexist). Output is a machine-readable `key=value` contract ending in `outcome=` (`no action needed` | `installed` | `updated` | `handed off to human` | `redirected (limitation)`).
- **`~/.kobiton/bin/vusb` wrapper.** `scripts/vusb.sh` resolves the client by absolute path (cached pin → system install at the pin → newest cached with a drift warning) and, on `login` without `--apikey`, injects `--apibaseurl`, `--username` and `--apikey` from `~/.kobiton/.credentials` — the API key never enters the transcript. Every other subcommand passes through verbatim.
- **References.** `references/limitations.md` is the pre-connect gate (iOS 17.0–17.3, iOS on a Windows host, Linux, public devices, device in use, `adb reverse`, coexisting versions, API-key-only sign-in, daemon left behind by uninstall); `references/error-map.md` maps each client message to a plain-language meaning and next step; `references/cli-reference.md` documents the command surface, the `status` output shapes to parse (its exit code is not a reliable signal), and the preflight contract.
- **`/automate:doctor` Check 6 — vUSB client (pinned vs installed; pin published).** Reports the pin, the installed client's version and whether the pinned folder is still published, in both the Markdown and TOML command files. No network request unless a client is present, then at most one HEAD; a machine without the client gets a skipped row, never a failure. The summary now counts six checks.
- **Docs.** README Skills table and platform note, `CLAUDE.md` routing / skills / compatibility-matrix rows and an accurate list of the skill test suites, and an `AGENTS.md` section for non-Claude hosts.

### Changed: listDevices virtualUsb filter

`listDevices` gains an optional boolean `virtualUsb` (no default). With `virtualUsb: true` the result is private devices only, each carrying `virtual_usb_ready`; ready devices only unless `udid` is given, in which case the named device is returned flagged with a `virtual_usb_reason` when it is not ready (or a top-level `virtual_usb_reason` when the UDID is unknown, public, or outside the caller's access). `applied_filters` is always present on this path — including `virtualUsb: true` and a non-empty list. `deviceGroup` must be `PRIVATE` or omitted; `CLOUD` and `ALL` are rejected. Callers that never pass `virtualUsb` see exactly the previous behaviour. The description now points organization admins at `listHostingMachines` for the reason a device is not ready.

### New tool: listHostingMachines

`listHostingMachines` is a new read-only tool for organization admins that lists the organization's host machines with their virtualUSB configuration (`enabled`, `network_routing`, `ip_address_configured`, `provisioning_status`) and a `virtual_usb_status` of `state` (`DISABLED`, `NO_NETWORK_ROUTE`, `ROUTING_PROVISIONING`, `ROUTING_PROVISIONING_FAILED` or `CONFIGURED`), `message` and `next_step`. The response carries a top-level `sku_active`, plus a `sku_note` when the organization lacks the virtualUSB add-on. An optional `udid` narrows the list to the host machine of one private device; when that device or its host is not visible to the caller, `machines` is empty and `reason` says why. A `udid` lookup also adds `device` (`udid`, `state`, `is_online`, `is_hidden`) to the machine; when the device is hidden or `UNPLUGGED` there, that machine is not where the device is connected and `reason` says so, so the skill never offers to configure it. Machines whose devices are all hidden in Portal → Device Management are left out, as the portal does, and `total_machines` counts only the machines shown. An optional `machineId` returns only that host machine (combinable with `udid`), and results page by cursor: machines come back in ascending id order with `total_machines` (all matching machines) and `next_after_id`, which is passed as `afterId` for the next page (null on the last page). Each machine also carries `max_parallel_tests` (`mode`, `limit`). `host_name` is null for Kobiton-hosted machines, IP addresses are never returned, and non-admins get the server's permission error unchanged. The `debug-device-over-vusb` skill calls it for a not-ready device when the user is an admin (or asks why), relays the status, and stops. The tool count goes from 39 to 40.

### New tool: configureHostingMachine

`configureHostingMachine` is a new tool for organization admins that changes the settings of one host machine (`machineId`, the `id` from `listHostingMachines`). Pass at least one of two sections; both are applied together in one save:

- `virtualUsb: {enabled, networkRouting?, ipAddress?}` — `enabled: true` needs `networkRouting`: `KOBITON` for Kobiton-managed routing, or `SELF_MANAGED` with the machine's `ipAddress`; `enabled: false` takes no routing and no address. virtualUSB settings need the organization's virtualUSB add-on.
- `maxParallelTests: {mode, limit?}` — `UNLIMITED`, or `CUSTOM` with a `limit` of 1–999; caps how many of the machine's devices can be in use at the same time.

A request that matches the current configuration changes nothing (`changed: false`). It returns `changed` and the `machine` in the `listHostingMachines` shape (now including `max_parallel_tests`), plus `sku_active` / `sku_note`. IP addresses are never returned. Session behaviour matches the Kobiton portal: turning virtualUSB off on, or moving off Kobiton-managed routing from, a Kobiton-routed machine ends the active virtualUSB sessions on its devices; turning virtualUSB off on a self-managed machine does not currently disconnect clients that are already connected; entering Kobiton-managed routing starts provisioning (`ROUTING_PROVISIONING`). The tool is annotated destructive for that reason, and its description tells the agent to confirm the exact change with the user first. The `debug-device-over-vusb` skill only offers to enable virtualUSB for an admin whose device's host is `DISABLED` or `NO_NETWORK_ROUTE`, after confirming the exact change; it never turns virtualUSB off, never moves a machine off Kobiton-managed routing and never changes max parallel tests. The tool count goes from 40 to 41.

## 1.12.0 - 2026-08-26

### Fixed: session-type enumeration now matches what the API returns

`AGENTS.md`, `CLAUDE.md`, and the README glossary listed session types as `AUTOMATION` / `CLI` / `MANUAL` / `MIXED` — a set written from expectation rather than observation; `AUTOMATION` is not a value the API emits and native instrumentation runs were missing entirely (issue #122). The enumeration is now the set `getSession` and `listSessions` actually return, verified live: `AUTO` (Appium, script- or agent-driven), `UIAUTOMATOR` / `XCUITEST` (native instrumentation via `startNativeSession` or the CLI's `test run`), `CLI`, `MANUAL`, `MIXED`, plus the rarer `SCRIPTLESS` and `GAMEDRIVER`. The docs also explain the separate `automation_type` field (`NORMAL` | `REVISIT`) and tell agents to treat an unfamiliar type as a valid session rather than an error.

### Added: CLI capabilities the bundled docs were missing

Closing the remaining gaps from issue #121 in `run-interactive-session`:

- **`test run` instrumentation** — a new "Instrumentation runs" section and command-table row document `kobiton test run --app <APP> --runner <TEST_RUNNER> <uiautomator|xcuitest>` with worked Android and iOS examples (`--follow` / `--stream`, `--test` / `--plan`, device targeting). Both surfaces that share the "test run" name now cross-reference each other: the CLI command runs your own compiled test bundle; the `createTestRun` MCP tool (README row and `create-test-run` skill) re-executes a recorded test case.
- **`device forward --mode mux|demux`** — the connection-mapping option is documented, along with the fact that transient network failures are retried for up to 5 minutes (a forward that looks stuck for a few minutes is retrying).
- **`session list`** — the new paged session listing (window, state, type, platform, keyword filters; `--all`) joins the command table alongside `session list-active` and `session show`.

### Changed: `session create --hide` everywhere, and a newer pinned CLI

Every `session create` example and the session-token notes now use `--hide`, which keeps the session JWT out of stdout — and therefore out of the agent transcript — while still saving it to `~/.kobiton/.session` for later commands. The pinned CLI (`skills/run-interactive-session/CLI_VERSION`) moves from `2608.70138.0+master.b0c2bc7` to `2608.191335.0+master.1e8f487`, the first published build that carries `--hide`, `session list`, and the `device forward --mode` option; a fresh install downloads it automatically.

The wrapper (`run.sh`) now enforces the flag rather than trusting the docs: `session create` without `--hide` gets it added, and when the resolved build is an older cached one that does not know the flag (offline upgrade, pruned pin), the wrapper refuses to create the session and points at `/automate:setup` instead of printing the token. `AGENTS.md` carries the `--hide` rule and the new command shapes for hosts that read it instead of the skill. `session list`'s two footers (`Page N (M items), T total` paged, `N of T sessions, P pages.` for multi-page `--all`) and its `No sessions found.` empty sentinel are documented in the response-shapes reference, and the README's bug-report links point at the new form.

### Changed: structured bug-report form

`.github/ISSUE_TEMPLATE/bug_report.md` is replaced by a GitHub issue form (`bug_report.yml`) that requires the details every triage starts with — plugin version, AI host and version, OS/architecture, the tool or skill involved, reproduction steps, expected and actual behavior — with optional fields for the Kobiton CLI version and `/automate:doctor` output.

## 1.11.0 - 2026-08-13

### New tool: `startNativeSession`

The Sessions domain gains `startNativeSession` — start a native automation session (XCUITest on iOS, UIAutomator on Android, or GameDriver) on a Kobiton device directly from an AI agent. Upload the app under test and the test-runner bundle with `uploadAppToStore`, then pass their store identifiers as `app` and `testRunner`. The tool returns the created session ID, the booked device UDID, and a test-report download URL. Only `userIntent` and `testFramework` are required; device targeting accepts an exact `udid` or `deviceName` / `platformVersion` matching.

The README Tools section now lists all 31 tools, adding the previously undocumented `getOrgSettings` row alongside the new tool.

## 1.10.1 - 2026-08-12

### Fixed: adb-shell guidance now carries the full restricted-session policy

1.10.0 introduced basic restricted-shell guidance (bare-command + local-filter, the forbidden-character rejection). This release replaces it with the complete policy for restricted sessions (public cloud and trial devices): the deny-by-default command whitelist by category, the full forbidden-character set (pipes **and quotes** — there is no on-device composition form at all), the file-path allowlist, the single permitted `settings` key (`secure enabled_accessibility_services`), the four rejection message shapes — incl. the settings-specific message, verified live on restricted devices — with the exit-0 gotcha (rejections print on stdout and exit 0, so scripts must string-match the first line rather than `$?`), and a pointer to `kobiton device adb-shell --help` as the always-current authority.

The quoted on-device form is scoped to dedicated (unrestricted) devices; the command table gains a **Restricted** column covering every row — including `ls`/`cat` path limits, the `input text` single-token limit, `wm size` → `wd get window/rect`, a new `screencap` row, and the accessibility-services settings key. `device forward` is documented as a foreground command that holds the local port until killed, and `references/response-shapes.md` and `AGENTS.md` carry the same facts so no host is left with the old guidance.

The whitelist entries describe the current deviceConnect sanitizer; on environments running an older deviceConnect a few expanded entries (`cat /proc/version`, `screencap`, `input`, the settings key) may still be rejected — the `--help` pointer is the always-current authority.

No binary change ships with this release: the CLI is downloaded per the 1.10.0 pin model, and the pinned build already carries the file-transfer status fix this branch originally bundled.

## 1.10.0 - 2026-08-11

### Changed: the CLI binary is downloaded on install, no longer committed to the repo

`skills/run-interactive-session/bin/kobiton` (an 11.8 MB x86_64 macOS binary that required a manual re-commit on every CLI release) is gone. Instead, the plugin pins a CLI build version in `skills/run-interactive-session/CLI_VERSION`, and `scripts/install-cli.sh` — the same script the SessionStart hook and `/automate:setup` already run — downloads that build from `public.kobiton.download` on first run, verifies its published sha256, and caches it under `~/.kobiton/cli/<version>/`. Cache hits perform no network I/O, so session start stays fast; offline sessions keep working from the cache. The pin advances with plugin releases, after the skill docs are validated against that build — the docs and the binary move in lockstep, the same guarantee bundling gave, without megabytes of binary in git history.

If the pinned build is no longer published (the download server prunes old versions), the installer keeps a cached build with a drift warning, or — with no cache at all — falls back to the newest published build with a loud warning telling the user to update the plugin (newer releases pin a validated build). A corrupted download (checksum mismatch) is discarded and never replaces a working cache. `run.sh` itself never touches the network: it resolves the pinned version from the cache, falls back to the newest cached build with a warning, and otherwise points at `/automate:setup`.

### New: `run-interactive-session` on Linux and Windows

The download model unlocks the other published CLI builds: the skill now runs on **macOS (Apple Silicon), Linux (x64), and Windows (x64 under Git Bash)**. On Windows, the installer writes a bash exec-shim at `~/.kobiton/bin/kobiton` instead of a symlink (MSYS `ln -sf` copies files, which would break the wrapper's path resolution). Apple Silicon Macs now get the native arm64 build instead of running x86_64 under Rosetta 2.

**Intel Macs are no longer supported** — no macos-x64 build is published. The previous release (1.9.0 and earlier) bundled an x86_64 binary that ran natively there; Intel-Mac users should stay on 1.9.0 or use `run-automation-suite` / `drive-automation-session`, which remain fully cross-platform.

### New: `/automate:doctor` reports CLI version drift

A fifth check reports the plugin's pinned version, the installed binary's version, the newest published build, and whether the pinned build is still downloadable — all via HEAD-only requests, nothing downloaded. Drift between installed and pinned is flagged with the remedy; a newer build existing upstream is informational, never a failure.

### Fixed: findings from live Windows (Git Bash) verification

- `/automate:setup` no longer requires Python: the credentials-file probe and atomic write now use Node, which every supported host CLI already runs on. Windows commonly has no Python — the Microsoft Store `python3` stub exits without running anything, which broke setup outright.
- `/automate:doctor` Check 2 tries GNU `stat -c` before BSD `stat -f` — on Git Bash/Linux the old order dumped a filesystem-info blob into the reported mode string (verdict was unaffected).
- `run-interactive-session` documents the restricted device shell honestly: on the common cloud-device policy the CLI rejects on-device pipes (`Input contains a forbidden character`) and URL arguments to `am`; the skill now teaches the bare-command + local-filter pattern and a UI-driven open-a-URL recipe instead of piped commands that fail there.
- Windows note added to setup: POSIX `0600` doesn't map onto NTFS ACLs, so the credentials file may report `644` there; doctor reports it informationally.

The compatibility matrix (`CLAUDE.md`), each affected skill's Prerequisites and `compatibility:` frontmatter, `AGENTS.md`, and README were updated together per the matrix's own update rule. No tool YAML or MCP server contract changed.

## 1.9.0 - 2026-07-29

### New: per-skill compatibility matrix

`CLAUDE.md` gains a **Skill compatibility matrix** — for each of the 5 skills: whether it needs a persistent local filesystem, whether it needs the `~/.kobiton/.credentials` file that `/automate:setup` writes, any local-binary/OS constraint, whether it needs a streamed-watch affordance, and whether it is pure MCP glue that runs with none of those. Every cell is checkable against that skill's `allowed-tools` **plus what its bundled scripts actually do** — `allowed-tools` grants a superset, so a declared tool is not proof the skill uses it. It sits under Cross-tool surface, extending the existing host→config table rather than replacing it. `AGENTS.md` carries a prose summary that links to the matrix instead of duplicating it, so the two cannot drift apart.

Columns are keyed on capabilities rather than product names, because "has a filesystem" is not the same as "can run this skill": a chat surface with code execution has both a filesystem and Node, yet still cannot run the credential-dependent skills, since nothing there can execute `/automate:setup`. Naming the specific missing capability tells a user what to do next in a way that naming a host class does not.

`create-test-run` is the only pure-MCP skill — it needs nothing but an authenticated MCP connection — and it now confirms it can actually monitor before offering to, since `monitor-test-run` runs a local poller that reads the credentials file.

Each skill's `compatibility:` frontmatter was brought in line with the matrix, so a skill file can no longer contradict itself about where it runs.

### Changed: each skill states its host, platform, and file-access requirements up front

All 5 `SKILL.md` files now open their existing `## Prerequisites` with the host/platform/file-access requirement and the route to take when it isn't met — instead of burying it mid-body (the CLI platform limit was ~43 lines in; the `Monitor` substitution ~169 lines in). One requirements list per skill, not a parallel block restating it.

### Fixed: the bundled CLI is x86_64, not "Apple Silicon only"

`bin/kobiton` is a single-slice **x86_64** Mach-O with no arm64 slice (`file` / `lipo -info`), so it runs **natively on Intel Macs** and on Apple Silicon **under Rosetta 2**. It had been documented as "macOS Apple Silicon only" — which both excluded Intel Macs, where it runs natively, and implied a native arm64 build that does not exist. Corrected in `CLAUDE.md`, `AGENTS.md`, and `README.md`. (The 1.8.0 entry below repeats the old wording; it is left as written for history.)

Also corrected: the setup command claimed binaries ship for "only macOS arm64 and Linux x64" — no Linux binary ships and the installer does no per-platform selection; and `drive-automation-session`'s `compatibility` field described MCP `getCredential` with the credentials file as a fallback, when `appium.js` reads `~/.kobiton/.credentials` directly and never calls that tool, making the file required.

Platform and credential enforcement remains in `scripts/run.sh`, which already reports a missing binary or missing credentials with the `/automate:setup` and `/automate:doctor` remedies; the skill docs state the constraint and route the user rather than re-implementing the check.

No tool YAML or MCP server contract changed.

## 1.8.0 - 2026-07-21

### Renamed: `run-interactive-cli-session` → `run-interactive-session`

The interactive testing skill is now named `run-interactive-session`. Behavior is unchanged — same CLI wrapper, same workflow, same macOS-Apple-Silicon binary. The skill directory, frontmatter, and every docs reference use the new name; only this changelog keeps the old one for history.

### New: Getting Started onboarding section

README's Getting Started now walks a first-time Kobiton user from install to a saved test case: a narrated first-session path, an intent-based skill-routing table covering all 5 skills, a concepts glossary (session, session type, test case, revisit, test run, suite, reservation, UDID, live remediation), and a prerequisites checklist with one copy-pasteable end-to-end example. `CLAUDE.md` carries a condensed version and `AGENTS.md` mirrors the substance for non-Claude hosts.

### New: ambiguous-prompt routing + Kobiton session model for agents

The agent context files (`AGENTS.md`, `CLAUDE.md`) now document how to route prompts that name a goal but not a method ("test the login screen of app ABC"): route by signal when one exists, otherwise ask one short question with `drive-automation-session` as the recommended default (its sessions stay saveable via `saveTestCase`). An intent-synonym table maps phrasing like "rerun / revisit / replay a test case" → `create-test-run`, "rerun a session" → save it as a test case first, and "replay the recording" → session artifacts, not a new run. A session-model section promotes cross-skill platform knowledge into one place: session types (`AUTOMATION` / `CLI` / `MANUAL`, and `MIXED` when a human interacts in the live view during an automation session), test cases being session-based, test runs as per-device revisit executions, `COMPLETE` vs `TERMINATED` end states, and rerun-scoped live-remediation resolutions.

## 1.7.1 - 2026-07-03

### Fix: `run-automation-suite` launches the chromeless launcher in the background

Step 5 now instructs the host to invoke the chromeless launcher in the background (Claude Code: `Bash` with `run_in_background: true`; other hosts: `&` + `disown`), matching `drive-automation-session`. Previously the synchronous invocation let the launcher's resize-polling loop block the skill from reaching Step 6 (session/result collection). Launcher exit codes now arrive in the background-task completion event rather than synchronously.

### `run-automation-suite` asks how to observe the run up front

The "open the live view or run in the background?" question now happens in Step 2 alongside device selection (mirroring `drive-automation-session`'s Step 0), instead of after the script has already launched in the old Step 5. Step 5 acts on the remembered choice without re-asking. `AGENTS.md` mirrors the reordering for non-Claude hosts.

## 1.7.0 - 2026-06-24

KOB-53297 (Epic): the `getOrgSettings` tool plus the `create-test-run` and `monitor-test-run` skills for creating and watching test runs with live remediation.

### New `getOrgSettings` tool (`tools/user.yaml`)

Read-only MCP tool that returns the calling user's organization settings block — org-level feature flags and preferences, including `live_remediation_enabled` (governs whether a blocked test-run execution pauses for interactive live remediation or auto-fails with `BLOCKER_ENCOUNTERED`). Resolves the org from the OAuth context; `userIntent`-only input. Full 4-hint annotation block (`readOnlyHint: true`, `destructiveHint: false`, `openWorldHint: false`); `getCredential` upgraded to the same 4-hint shape in passing. Server handler ships in `kobiton/api` (the MCP server) — see KOB-53298.

### New `create-test-run` skill (`skills/create-test-run/`)

`automate:create-test-run` turns a "run this" request into a created test run with minimal friction, then offers to watch it. When details are omitted it fills defaults from the `createTestRun` schema (1 device matching the target platform via `INDIVIDUAL_DEVICES`, latest test-case version, the case's app, `CROSS_DEVICE`), shows a one-screen summary, and asks to proceed or customize before creating. After creation it offers monitoring in a **single** prompt — monitor + auto-open live remediation (only when the org flag is ON), monitor only, or don't monitor — and delegates the watch to `monitor-test-run` (passing the auto-open choice so that skill doesn't re-ask). The summary shows human-readable allocation labels matching the Portal dropdown (`CROSS_DEVICE` → "All Permutations — run each test case on each device"; `SINGLE_DEVICE` → "Random Allocation — run each test case once, randomly chosen from the selected devices"), never the bare enum. Conversational glue over `createTestRun` / `getOrgSettings` / `listDevices`; no local runtime.

### `createTestRun` tool schema — exact enum values

`tools/test-management.yaml` now declares the real `enum`s for `createTestRun`, fixing a recurring first-call rejection where the model used the documented lower-case examples (`test_case`, `specific_devices`). Authoritative values: `testSelection.type` ∈ `TEST_CASE`/`TEST_SUITE`, `deviceSelection.type` ∈ `INDIVIDUAL_DEVICES`/`DEVICE_BUNDLE`, `deviceAllocationStrategy` ∈ `CROSS_DEVICE`/`SINGLE_DEVICE`.

### New `monitor-test-run` skill (`skills/monitor-test-run/`)

`automate:monitor-test-run` watches a running Kobiton test run and narrates it: reads the live-remediation flag once via `getOrgSettings`, watches the run via a bundled poller until every execution is terminal, surfaces the live-remediation URL the moment an execution is blocked, and post-mortems so a `COMPLETED` execution with `failure_type = BLOCKER_ENCOUNTERED` is never reported as passed. Quiet on passes, loud on blockers and the final summary; suite runs grouped by test case. Uses `getOrgSettings` (up front) and `terminateTestRun` (on request); the watch is the bundled script. See KOB-53299.

- **Execution-status model** follows the revisit-execution contract: terminal status is `COMPLETED`, with the outcome carried by `failure_type` (`NONE` = passed, `BLOCKER_ENCOUNTERED`, `TERMINATED_BY_USER`/`TERMINATED_BY_SYSTEM` = terminated, others = failed). The blocked moment is flag-dependent — with live remediation **on** the execution pauses in a blocked-waiting state and waits; with it **off** it ends immediately as `COMPLETED + BLOCKER_ENCOUNTERED`.
- **Device id + live-remediation window.** Reads `assigned_device_id` straight off each execution to build the live-remediation URL (paired with an `api` change that passes `assigned_device_id` through the `getTestRun` MCP response). The portal base is derived from the MCP server's env (`api-{env}` → `portal-{env}`), not hardcoded to production. When live remediation is on, the skill asks **up front** (before monitoring) whether to auto-open the live-remediation window on a blocker; if yes, it opens the view via the shared chromeless launcher when a blocker hits — full default view in a wider-than-phone 1400×900 window — falling back to the printed URL otherwise or if Chrome is absent.
- **Bundled emit-on-change poller** (`scripts/poll-test-run.js`). The watch loop is a Node script (no deps; reads `~/.kobiton/.credentials` for auth, skipping commented/INI lines) that polls run state over REST and prints a line **only when an execution's state changes** (dispatched / blocked / resumed / terminal), backing off during quiet stretches and exiting on `DONE`. (A background process can't call the MCP `getTestRun` tool, hence REST.) The host must **stream** the poller's stdout so each line re-engages it: on Claude Code via the `Monitor` tool (not `run_in_background`, which doesn't stream back — a real prior failure); other hosts use their native streamed-shell / watch / loop affordance, falling back to a foreground loop rather than a silent detached process.
- **Blocked-waiting is treated as an open ask of the user, not a passive watch.** A flag-ON blocker is on a resolution countdown, so the skill frames it urgently ("action needed now — will auto-fail on timeout") and the poller emits a throttled `WAITING blocked=<n>` heartbeat (default 60 s, `--waiting-heartbeat 0` disables) while executions stay blocked, so the host keeps nudging instead of going silent until the timeout. A blocked execution that ends `BLOCKER_ENCOUNTERED` is reported as **timed out / unresolved**, never as a pass.
- `.codex/` mirror included.

## 1.6.0 - 2026-06-12

### New `drive-automation-session` skill

`automate:drive-automation-session` drives an already-reserved Kobiton device from a natural-language intent. Opens an **automation-type** Appium session directly against the Kobiton WebDriver hub (the first direct-Appium-HTTP path in this plugin), runs a turn-based observe-act cycle, and returns a session id consumable by `getSession`, `getSessionArtifacts`, and `saveTestCase` unchanged. Complements `run-interactive-cli-session` (CLI session type) — does not replace it. Sessions open with `appium:newCommandTimeout: 1800` (30 min) so they survive human-in-the-loop pauses, and `kobiton:scriptlessCapture: true` so the result is `saveTestCase`-consumable.

- **`scripts/appium.js`** — Node `node:https`-only Appium HTTP client; no package dependencies. Generic mode (`--method`/`--url`/`--req-body`) for raw Appium calls, plus `screen` / `actions` / `touch-perform` / `control` helpers. Reads `~/.kobiton/.credentials` (written by `/automate:setup`) directly each invocation — credentials never appear in argv, env, or the AI host's transcript. `screen` captures both `iter-N.xml` and `iter-N.png` by default (`--xml-only` / `--png-only` to skip one); webview `/source` is stripped before write (see below). Exits 0 for every outcome and writes `iter-N.error.json` on failure, leaving recoverable-vs-fatal classification to the host.
- **`scripts/strip-webview-dom.js`** — pure-regex strip that drops `<script>`/`<style>`/`<head>`/`<noscript>` blocks, base64 `<img>`, and attributes outside an agent-driving whitelist. Cuts webview source ~10× (558KB → ~50KB on the pilot YouTube run) so the host can read `iter-N.xml` whole; the raw body is kept as `iter-N.full.xml` as an escape hatch.
- **Per-turn pattern (`SKILL.md`)** — each turn the host picks exactly one of three branches: `screen` (observe), an Appium call (act), or `control` (end). The script enforces no blocker thresholds; the host watches the screen-state hash and emits `control --blocked` when stuck. `MAX_ITERS=100` (overridable) is the only programmatic safety net.
- **Cleanup** — a Bash `trap` issues `DELETE /wd/hub/session/{id}` on exit, so Kobiton records the session `COMPLETE`. `terminateSession` is not called by default (it would mark the session `TERMINATED`); reserved for force-kill.
- **Live view** — Step 0 asks device + foreground/background preference before session create. Foreground reuses `run-automation-suite`'s chromeless-launcher; URL shape `<portal>/devices/launch?id=<deviceId>&view=device-only`.
- **`references/`** — `endpoint-reference.md` (allowlisted endpoints + selector-construction guide), `loop-discipline.md` (per-turn pattern + stuck patterns + reading errors), `capabilities.md` (desired-caps payload + credentials model).

### Renamed: `run-interactive-test` → `run-interactive-cli-session`

The CLI-session skill is renamed to make the `<verb>-<session-type>-session` naming consistent with the new `drive-automation-session` (automation session type). Skill behavior is unchanged. `/automate:setup`, `scripts/install-cli.sh`, `AGENTS.md`, `README.md`, and `CLAUDE.md` updated to the new path.

### Cross-skill: `run-automation-suite/scripts/render-capabilities.js`

Two new optional flags, both default-off (existing callers unaffected); `drive-automation-session` passes both:
- `--newCommandTimeout <seconds>` — emits `appium:newCommandTimeout`.
- `--scriptlessCapture` — emits `kobiton:scriptlessCapture: true` (KOB-41142), gating platform-side capture for `saveTestCase`.

The shared chromeless launcher's resize-polling budget is raised 10s → 30s (poll interval 0.5s → 1s) to cover Chrome cold starts.

### Test surface

176 vitest cases total (up from 105): `appium.test.js` (53 — generic mode + auto-wrap of flat caps on `POST /session` + `screen` modes + webview-strip/native detection + credentials file-source + injection safety), `strip-webview-dom.test.js` (14), and `render-capabilities.test.js` (+5).

## 1.5.0 - 2026-06-11

- New `getAppParsingStatus` MCP tool — checks the async parse status of an uploaded app version by `versionId`. After `confirmAppUpload` the app is created in state `PARSING`; poll this tool until the state is terminal (`OK` or a `FAILURE_*` value) before reserving devices or starting sessions. Also resolves the real `appId` when `confirmAppUpload` returned `appId: null` for a brand-new upload.
- `confirmAppUpload` description now documents the async parsing flow and points to `getAppParsingStatus` for polling.
- `docs/examples.md` gains an upload-then-poll example covering the new tool.

## 1.4.3 - 2026-06-02

- New `getUserInputEvents` MCP tool — surfaces the touch/swipe gestures a human makes on the device-only live view so an agent-driven session can be redirected mid-run. The user's tap reaches the device in real time AND is reported to the agent as an observation to react to ("the user just tapped Settings → pivot the test plan to Settings"). Keystroke / right-click / pinch / drag-off-canvas remain suppressed.
- `run-automation-suite` skill now polls `getUserInputEvents` between scripted commands.

## 1.4.2 - 2026-06-02

- **Fix Copilot CLI command loading:** the `name: "automate:setup"` / `name: "automate:doctor"` frontmatter in `commands/*.md` is now plain `name: "setup"` / `name: "doctor"` — Copilot CLI validates the `name` field and rejects colons ("Command name must contain only letters, numbers, hyphens, underscores, dot"), which broke command loading. Claude Code and Copilot CLI derive `/automate:setup` and `/automate:doctor` from the filename + plugin namespace as before; Gemini CLI (bundled TOML) and Codex CLI are unaffected.
- **Cursor CLI command names:** as a consequence, Cursor CLI now registers the commands as `/setup` and `/doctor` (Cursor applies no plugin namespace). They coexist with Cursor's built-in `/setup` — the plugin's entries are distinguishable by their Kobiton descriptions. README and command bodies updated accordingly.
- **Docs (Cursor CLI):** install steps describe the actual marketplace flow (repo parsing, Enter to install, restart `agent` so skills load), and a new Cursor CLI troubleshooting section covers stale/missing skills and commands, MCP disconnects, and the missing `~/.kobiton/bin/kobiton` wrapper.

## 1.4.1 - 2026-06-02

- **chromeless-launcher (mac):** detect Chrome / Chromium / Chrome Canary / Brave at their standard `/Applications/` paths instead of hardcoding only `Google Chrome.app`. Users running Chromium or Canary now get the chromeless window instead of silently falling through to the default-browser path. Linux already had this behaviour via `command -v` over a candidate list.
- **chromeless-launcher (all OSes):** validate `--width` / `--height` / `--x` / `--y` as positive integers at argument-parse time. Non-numeric, zero, or negative dimensions now exit `64` with a clear "must be a positive integer" message, instead of either tripping `set -e` on later arithmetic or producing an invalid window size.
- **Test surface:** 19 new vitest cases — numeric-validation rejection (9 cases across dispatcher / mac / linux shims), codex-mirror existence (5 cases), and codex-mirror byte-identity (5 cases). The new mirror-parity tests assert that `.codex/skills/run-automation-suite/scripts/` carries byte-identical copies of every launcher script — closing the gap where unit tests only covered the `skills/` tree.

## 1.4.0 - 2026-06-01

- New **chromeless launcher** for `run-automation-suite` Step 5: when the skill resolves the device-only view URL and the user's saved browser preference is Google Chrome (or no preference is saved), launch Chrome in `--app` window mode (no tab strip, no URL bar, no bookmarks bar) and resize the window to a device-shaped frame at runtime. Per-OS shims:
  - **macOS:** `osascript` resize loop with 10s poll, URL-substring window match, per-window `try`/`on error` so a stray window does not abort the iteration. Requires a one-time **Automation** grant for the host process to control Google Chrome (System Settings → Privacy & Security → Automation). Apple Events error `-1743` (Automation denied) is fail-open: the window opens at Chrome's default size, the launcher logs a hint, and the skill continues.
  - **Windows:** PowerShell + `Add-Type` `SetWindowPos`; matches the new window via a snapshot-before / diff-after over visible top-level Chrome windows (works whether Chrome was already running and `chrome.exe --app=` delegated to it, or started fresh).
  - **Linux:** launches Chrome `--app` + `--window-size` hint; no runtime resize (no portable cross-WM hook).
- **Device-class sizing heuristic** in `SKILL.md` Step 5. The skill picks launcher dimensions from the resolved device name (case-insensitive): tablet (`iPad`, `Galaxy Tab`, `Pixel Tablet`, `Surface`, `MatePad`, names containing `Tab` or `Pad`) → `780 × 920`; fold (`Fold`, `Z Fold`, `Pixel Fold`) → `880 × 920`; phone (default) → `540 × 920`. Landscape orientation swaps width and height. All three presets share the same `920 px` height so the chromeless window's vertical footprint stays consistent across device classes.
- Falls back gracefully when chromeless isn't appropriate: Chrome / Chromium not installed (launcher exits `2`), the URL branch is the manual-interaction form (no `?view=device-only`), or the user has explicitly saved Safari / Firefox / Default browser as their preference. In those cases the existing browser-preference open path is used (`open -a "Safari" <url>`, `xdg-open <url>`, etc.); Chrome is never spawned and no macOS Automation prompt appears.
- URL validation rejects bash-quoting-breaking metacharacters (`"`, backtick, `$`, `\`) and non-`http(s)` schemes at every launcher entry point. URL-syntax characters (`&`, `?`, `=`, `;`, `|`, `<`, `>`, single-quote) are accepted — Kobiton portal URLs need `&` between query params.
- `SKILL.md` Step 5 restructured: launcher invocation is the first action on the device-only branch when the gate allows; the existing "Which browser should I open the session in?" prompt + `open` / `xdg-open` table become the fallback path.
- `allowed-tools` extended to include `Bash(bash:*)`, `Bash(pwsh:*)`, `Bash(osascript:*)` (needed by the launcher shim invocations).
- 32 new vitest cases in `skills/run-automation-suite/scripts/chromeless-launcher.test.js` covering arg parsing, exit-code sentinels (`64` usage / `2` Chrome-absent fallback / `0` fail-open), URL metacharacter rejection, and positive-path acceptance for real `?id=…&view=device-only` URLs.
- `scripts/sync-version.js`: drive-by fix — the CHANGELOG regex `(\d+\.\d+\.\d+)\b` over-matched `1.4.0` against pre-release versions like `1.4.0-dev.0`. Now accepts SemVer 2.0 pre-release suffixes. Regression test added.

## 1.3.0 - 2026-05-28

- Multi-CLI support extended: install on [Cursor CLI](https://cursor.com/cli) in addition to the existing four hosts (Claude Code, GitHub Copilot CLI, Gemini CLI, Codex CLI)
- New `.cursor-plugin/plugin.json` + `.cursor-plugin/marketplace.json` following the [cursor/plugins](https://github.com/cursor/plugins) convention — install in-session with `/plugin marketplace add https://github.com/kobiton/automate`, or drop just `.cursor/mcp.json` into any project for an MCP-only setup
- New `.cursor/hooks/hooks.json` declaring a `sessionStart` event for the `~/.kobiton/bin/kobiton` CLI wrapper; Cursor CLI does not currently run plugin sessionStart hooks, so run `/automate:setup` once after install to create the wrapper (same as Copilot and Gemini)
- MCP requests originating from Cursor carry `X-AI-Tool-Name: Cursor` for adoption analytics (KOB-52724)
- Documented install paths for additional generic MCP clients — ChatGPT (Apps SDK) and Continue / Cline / other Streamable-HTTP clients — in a new "Other MCP Clients" README subsection (configs derived from each client's published documentation; not yet end-to-end validated)
- `/automate:setup` and `/automate:doctor` are now wired for Cursor CLI too — the `.cursor-plugin/plugin.json` `commands` field points at the shared `commands/*.md` set, which Cursor reads in the same Markdown + YAML-frontmatter format


## 1.2.2 - 2026-05-25

- Added 14 Test Case Management MCP tool schemas in `tools/test-management.yaml` — test cases (`saveTestCase`, `listTestCases`, `getTestCase`, `updateTestCase`, `deleteTestCase`), test runs (`createTestRun`, `listTestRuns`, `getTestRun`, `terminateTestRun`), and test suites (`listTestSuites`, `getTestSuite`, `createTestSuite`, `updateTestSuite`, `deleteTestSuite`)
- Updated bundled `kobiton` CLI binary in `run-interactive-test` skill to the latest version
- Expanded `run-interactive-test` adb-shell documentation for AI agents: quoting rules (local vs device shell parsing), platform guard (Android only), 22-row intent-to-command cookbook, big-output redirect pattern (to avoid 25k-token MCP overflow), long-running command guidance, and response parsing gotchas in `references/response-shapes.md` — notably that `adb` returns exit code 0 even when the inner command fails

## 1.2.1 - 2026-05-20

- `run-automation-suite` skill now defaults to the **device-only view URL** (`?view=device-only`) when surfacing the live session link, hiding the surrounding Kobiton UI for a cleaner watch-the-test experience. Falls back to the default-view URL only when the user explicitly asks to interact with the device.
- Portal URL mapping in the skill is now derivation-based (`api*.kobiton.com` → `portal*.kobiton.com`) instead of a hard-coded per-env table.


## 1.2.0 - 2026-05-18

- Multi-CLI support: install on GitHub Copilot CLI, Gemini CLI, and Codex CLI in addition to Claude Code
- New `run-interactive-test` skill — natural-language WebDriver/device/file commands powered by the bundled `kobiton` CLI wrapper (macOS Apple Silicon binary included)
- New `/automate:setup` command — bootstraps `~/.kobiton/.credentials` from the authenticated MCP session, no manual file editing
- New `/automate:doctor` command — read-only health checks for CLI install, credentials file, active profile, and required fields
- New `getCredential` MCP tool — backs `/automate:setup`; returns the OAuth user's username, API key (existing or freshly generated), and portal URL
- Session attribution: Appium sessions started via `run-automation-suite` now emit `kobiton:aiToolName`; MCP requests from Claude Code, Codex CLI, and Gemini CLI carry `X-AI-Tool-Name` (set to the originating tool) for adoption analytics (KOB-52724)
- Governance: CodeQL weekly scans + per-PR analysis, security issue routing template


## 1.1.0 - 2026-05-10

- Plugin now sends an `X-AI-Tool-Name: Claude` header on every MCP request so Kobiton can attribute sessions to Claude Code in adoption analytics. Set automatically in all three shipped configs (OAuth, API-key, dev-local) — no end-user action required (KOB-52724)


## 1.0.2 - 2026-04-02

- Improved the accuracy of fetching Appium capabilities supported by Kobiton
- Implemented a reliable method for correlating active sessions with their corresponding device IDs


## 1.0.1 - 2026-04-01

- Added a user confirmation prompt when selecting an app version for testing
- Enabled Claude to open active test sessions for live screen previews


## 1.0.0 - 2026-03-31

- Initial release with 12 MCP tools and 1 skill
- Authentication: OAuth 2.1 with automatic browser login (primary), API key auth for CI/headless (alternative)
- Device management: list, status, reserve, terminate reservation
- Session management: list, details, artifacts, terminate
- App management: list, details, upload to store, confirm to upload
- Skills: run-automation-suite to parse capabilities from local Appium scripts and execute them directly (supports Node.js, Python, .NET, Java)
