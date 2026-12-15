# Kobiton automate

Test mobile apps on real Kobiton devices from Claude Code.
The plugin connects Claude Code to the Kobiton MCP server and adds skills that reserve devices, drive a device toward a goal you describe in plain language, run your local Appium scripts, upload app builds, start and watch test runs, and attach a Kobiton device to your own machine for debugging over virtualUSB.

## Skills

| Skill | Use it to |
|---|---|
| `run-automation-suite` | run your local Appium test scripts against Kobiton devices |
| `drive-automation-session` | drive a reserved device toward a goal and keep the session as a test case |
| `run-interactive-session` | inspect and operate a device with the kobiton CLI |
| `create-test-run` | start a test run from a test case or a test suite |
| `monitor-test-run` | watch a test run and surface blocked executions |
| `debug-device-over-vusb` | attach a Kobiton device to your machine for `adb` or Xcode |
| `upload-app` | upload an app build to the Kobiton app repository |

## Commands

- `/automate:setup` saves the profile that the kobiton CLI, the virtualUSB client and the plugin's scripts sign in from. Run it once on each machine.
- `/automate:doctor` checks the setup without changing anything.

## Hook

The plugin runs one hook, before a Bash command runs: it refuses a `kobiton session create` command that lacks `--hide` or sets a log level other than `off`, `error`, `warn`, `info` or `debug`, so the CLI never prints a session token into the conversation.
The hook reads the command text only. It runs no other program, sends nothing anywhere and changes no file.

## Requirements

- A Kobiton account. The MCP server signs you in through your browser.
- Node.js 18 or later for the bundled scripts.
- For `run-interactive-session`, the kobiton CLI: see [Set up the Kobiton CLI](https://docs.kobiton.com/kobiton-cli/set-up-cli).
- For `debug-device-over-vusb`, the virtualUSB client: see [Set up virtualUSB](https://docs.kobiton.com/debugging/set-up-virtualusb).

## Links

- Source and documentation: [github.com/kobiton/automate](https://github.com/kobiton/automate)
- Privacy policy: [kobiton.com/privacy-policy](https://kobiton.com/privacy-policy/)
- Support: support@kobiton.com
- License: MIT, in `LICENSE`
