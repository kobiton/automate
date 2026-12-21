# Kobiton automate

Test mobile apps on real Kobiton devices from Claude Code.
The plugin connects Claude Code to the Kobiton MCP server and adds skills that reserve devices, drive a device toward a goal you describe in plain language, run your local Appium scripts, upload app builds, start and watch test runs, and attach a Kobiton device to your own machine for debugging over virtualUSB.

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
