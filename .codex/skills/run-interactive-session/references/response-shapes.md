# Per-Command Response Shapes

Reference material for the `run-interactive-session` skill. The skill drives a Kobiton device by translating natural-language intent into CLI commands; this file holds the parsing guidance for every command's response so the skill knows how to extract values, detect success, and surface results to the user.

WebDriver commands (`wd post` / `wd get`) print the unwrapped `<result>` of the hub's `{"value": <result>}` envelope for every call, never the envelope itself. Non-WebDriver commands (`session`, `device`, `file`, `app`, `test`) typically emit plain text and signal failure through exit code.

## WebDriver commands

Result shapes, element-ID extraction and error values are shared with `drive-automation-session` in [`webdriver.md` § Responses and errors](../../drive-automation-session/references/webdriver.md#responses-and-errors).
A WebDriver error exits 0, so read the output; a transport failure (plain text on stderr, nothing on stdout) exits non-zero, so check `$?` too:

| Command | Response on stdout | How to read |
|---|---|---|
| `wd post element` | The element object `{"ELEMENT":"<id>","element-6066-11e4-a52e-4f735466cecf":"<id>"}` | Take the id with the extractor in [`webdriver.md` § Transports](../../drive-automation-session/references/webdriver.md#transports) |
| A call with no result (`click`, `value`, `clear`, `actions`, …) | `null` | Success; nothing to parse |
| A call with a result (`element/<el>/text`, `url`, `window/rect`, …) | The result itself: a string or an object | Read directly, or `jq` a field out of an object |
| Any failed `wd` call | A top-level `{"error":"<error>","message":"…"}` | Check `.error`; the next move per error is in [`webdriver.md` § Responses and errors](../../drive-automation-session/references/webdriver.md#responses-and-errors) |
| `wd get screenshot` | Base64-encoded PNG | Pipe through `base64 -d` straight into a `screenshot-<ts>.png` file, with the same `<ts>` as the observation's source files (SKILL.md Step 4) |
| `wd get source` | Raw XML / hierarchy markup | Redirect straight into a `source-<ts>.full.xml` file, then write and read the lean view (SKILL.md Step 4) |

## Session lifecycle

| Command | Response on stdout | How to read |
|---|---|---|
| `session create --hide --capture <kinds>` | `Session <id> created for device <udid>.`, then `Capturing <kinds>.` with the kinds separated by `, `; the session token is **not** printed (the CLI saves it) | Take the number after `Session`: the later commands take it as `-s <id>`. No `Capturing` line means the session records nothing for Session Explorer - follow SKILL.md Step 2. Without `--hide` a line `Session token <jwt>` appears - always pass the flag, and never echo that line if you see it |
| `session ping` | `Session <id> pinged.`; exit code 0 = alive, non-zero = expired | Trust exit status; read stdout only for the ID, when you ran it without `-s` |
| `session list` | Comma-separated table: header `ID, State, Type, Device, Platform, Created, Ended`, one session per row (`Ended` is `active` for running sessions), then a footer. Paged (default 20 rows): `Page N (M items), T total`. With `--all` spanning several pages: `N of T sessions, P pages.` (a single-page `--all` keeps the paged footer; on the current build the `T` in that footer can read `0` - count the rows instead). **No matches print the single line `No sessions found.` with no header row** - treat it as an empty result, not a failed call | Read directly or `grep` for an id / device name; narrow with `--state`, `--type`, `--platform`, `--keyword`, `--from` / `--to` rather than parsing a large dump. Check for `No sessions found.` before looking for the header; accept either footer. The `Type` column carries the same values as `getSession` (`CLI`, `AUTO`, `MANUAL`, `UIAUTOMATOR`, ...) |
| `session show` | Key/value lines: session name, `Created:`, `Device <udid>: <platform> <version>`, `Status:` | Read directly |
| `session end` | `Session <id> ended.` | No parsing needed |

## Device / file / app / test

| Command | Response on stdout | How to read |
|---|---|---|
| `device shell <cmd>` | Raw stdout from the on-device shell. Shape depends on `<cmd>` - KV pairs (`dumpsys battery`), single line (`getprop`), multi-line table (`pm list`, `ps`), or free text (`logcat`) | (a) For single-value extractions, `grep` or `awk` the line. (b) For multi-line output, save to artifact then parse. (c) **Gotcha:** exit code 0 does NOT mean the inner command succeeded - adb returns 0 as long as it could deliver the command; check stderr or look for error strings in stdout. (d) On public cloud and trial devices a command the server refuses prints one line in place of its output, such as `Command is denied: '<name>'.` or `Argument is denied: '<token>'.` - check the first line before trusting empty or short output (see SKILL.md § Device shell). |
| `device screen` | JPEG image bytes - check `--help` for output flag (e.g., `--out`) | Redirect or use the documented output flag |
| `device forward [--mode mux\|demux]` | `Listening on <addr>.` then blocks - the command runs in the foreground for the lifetime of the forward and holds the local port. Output shape is the same for both modes | A non-returning invocation is normal, not a hang; launch with `run_in_background: true` and kill explicitly to release the port. Transient network failures are retried for up to 5 minutes - during a retry the process is silent, so give it that long before concluding it is stuck |
| `device ps`, `file list` | Plain text on stdout | Read directly |
| `file push`, `file pull` | Text confirmation; non-zero exit on failure | Surface failures by exit code |
| `app run <app-id>` | Text confirmation; the app launches on the device | Continue interacting after launch |
| `app upload <path>` | Runs until parsing ends, then prints `Parsing status <STATE>.`, `App ID: <n>` and `Version ID: <n>` | Read the `Parsing status` line, not the exit code: a `FAILURE_*` state still exits 0. Use `kobiton-store:v<Version ID>` when it is `OK`. Never add `--log-level debug` / `trace` - those print the upload link. Details in [`upload-app/references/cli.md`](../../upload-app/references/cli.md) |
| `test run --app … --runner … <uiautomator\|xcuitest>` | Progress lines while the device is booked and the bundles install; with `--follow` a final summary block with the pass/fail result; with `--stream` the raw test-runner log as it is emitted (no session report afterwards) | Run with `run_in_background: true`; parse the final summary block (`--follow`) or grep the streamed log. Fetch the report link afterwards with the `getSessionArtifacts` MCP tool (`testReport.url`). Unrelated to the `createTestRun` MCP tool, which replays a recorded test case |

## See also

- [`../SKILL.md`](../SKILL.md) - the orchestration skill that consumes this reference.
- [`../SKILL.md#command-reference`](../SKILL.md#command-reference) - the inverse lookup (intent -> command shape) that complements this file (command -> response shape); WebDriver operations live in [`webdriver.md`](../../drive-automation-session/references/webdriver.md#operations).
- [Appium 2.x documentation](https://appium.io/docs/en/2.0/) - canonical W3C WebDriver / Appium endpoint response schemas the CLI thinly wraps.
