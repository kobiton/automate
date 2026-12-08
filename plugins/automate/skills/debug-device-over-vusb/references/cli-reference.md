# virtualUSB client reference

Everything here was captured from client build `2609.111336.0+master.a033b54` (the pin in `VUSB_VERSION`). Always call the client through the plugin's wrapper, written `$VUSB` here as in SKILL.md (§ How It Works gives the full command).

## Command surface

```
vusb --version                 # prints: virtualUSB <version>
vusb login [OPTIONS]           # --apibaseurl <url> --username <user-or-email> --apikey <uuid>
vusb logout
vusb connect --udid <udid>     # books the device and attaches it; stays running and holds the device until the process ends
vusb disconnect --udid <udid>  # detaches it and releases the device
vusb status                    # connection status of all devices attached by this machine
vusb clear-pairing             # forgets stored device pairing records
vusb export-logs [--out <dir>] [--days <n>]
```

- `connect` does not return while the device is attached: it prints "The device will remain connected while this process is running. Send SIGINT (Ctrl+C) or SIGTERM to release the device and exit." Run it in the background (Claude Code: `run_in_background: true`; elsewhere `nohup … &`); `disconnect --udid` (or ending the process) releases the device.
- `--udid` is required on `connect` and `disconnect`; omitting it prints `error: The following required arguments were not provided:` and the usage.
- `vusb <subcommand> --help` prints that subcommand's options. `vusb login --help` passes through the wrapper untouched (no credential injection).
- Sign-in is API-key only. Through the wrapper, plain `$VUSB login` is enough: it reads the active profile (`$KOBITON_PROFILE`, default `default`) of `~/.kobiton/.credentials` and injects `--apibaseurl`, `--username`, `--apikey`. Pass `--apikey` yourself to bypass the injection. The key never appears in the transcript.
- `connect` does the device booking itself: never call the `reserveDevice` MCP tool before it (the connect would then be refused as already retained), and never `terminateReservation` after — `disconnect --udid` is the release.
- First `connect` on macOS (and after every version bump) installs the client's background daemon through an **administrator dialog in the GUI session**. Approve it once; it cannot be answered over SSH.

## `status` output shapes to parse

The exit code is **not** a reliable success signal: the client has been observed exiting 0 on some failures and 1 on others. Parse stdout+stderr.

| Situation | Output |
|---|---|
| Daemon not running (fresh install, before the first `connect`) | `Failed to get status: DcbStatusError { message: "Unable to get connected device status: Failed to run command: Failed to connect to dcb app server: Connection refused (os error 61)" }` |
| Not signed in (`connect` / `disconnect` / `status`) | `… Authentication error: Authorization info not found. Please login to your Kobiton's account first!` — `connect` prefixes it with `Connecting device <udid>...` then `Connect failed:`; `disconnect` with `Disconnect failed:` |
| `login` succeeded | `Authenticating...` then `Login successfully`, exit 0 |
| `login` with a rejected key or user | `Login failed: Invalid username/email or API key`, exit 1 |
| `connect` right after a disconnect | `Connect failed: Failed to retain device: "The device you are trying to access is in clean up process. Please try again later."` — the platform is still releasing the device; the process exits |
| Nothing attached | no device lines (a "no devices" / empty listing) |
| Device attached | a line containing the UDID and a connected-state word (`Connected`) — treat the presence of the UDID as "attached" |

Decision rule for Step 7 / Step 9 of the skill: **connected** ⇔ the picked UDID appears in `status` output and no `Failed`/`error` line is present; **released** ⇔ the UDID no longer appears. Any `Failed to get status` line means the daemon is not up — go to the error map, do not loop.

## Preflight `key=value` contract

The Step 1 preflight (`scripts/vusb-preflight.sh`) prints, on stdout and in this order:

| Key | Value |
|---|---|
| `platform=` | `darwin` \| `windows` \| `linux` \| `unknown` |
| `pin=` | the version in `VUSB_VERSION`: the oldest client build this plugin release supports |
| `installed=` | the `--version` token of the installed client, or empty |
| `vusb=` | absolute path of the installed client (Windows paths as `/c/Program Files/virtualUSB/vusb.exe`), or empty |
| `outcome=` | last line: `no action needed` \| `handed off to human` \| `redirected (limitation)` |

Exit codes: `0` for every outcome above. `1` only when the plugin's `VUSB_VERSION` file is missing - then no `outcome=` line is printed and stderr carries the reason. Human-readable messages (install steps, warnings) always go to stderr. The preflight never downloads or installs anything.

| Situation | `outcome=` | stderr |
|---|---|---|
| Client installed, at or newer than the pin | `no action needed` | nothing |
| Client older than the pin | `no action needed` | one line naming the update page |
| No client | `handed off to human` | the [install page](https://docs.kobiton.com/debugging/set-up-virtualusb); on Windows also the `setup-adb` steps; on macOS a note when a daemon from another install is running |
| Windows client found, adb not set up for it | `handed off to human` | the `setup-adb` steps for an administrator terminal |
| A virtualUSB daemon (dcb) from another install is running (macOS) | `handed off to human` | which install to quit or remove |
| Host OS virtualUSB does not support | `redirected (limitation)` | where to go instead |

Wrapper resolution order (`scripts/vusb.sh`): the first `vusb` on `PATH` (`vusb.exe` on Windows), skipping `~/.kobiton/bin` and the wrapper's own folder; else where the installer puts it - `/Applications/virtualUSB.app/Contents/MacOS/vusb` (macOS), `/opt/kobiton/bin/vusb` (Linux), `C:\Program Files\virtualUSB\vusb.exe` (Windows). None → exit 127 with the install page. Older than the pin → `Warning: virtualUSB <v> is older than <pin> …` on stderr, then the command runs.
