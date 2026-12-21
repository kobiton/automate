---
name: doctor
description: Run read-only health checks on the Kobiton automate plugin (CLI, saved profile, vUSB client, and that both sign in from the profile).
---

<!-- Generated from commands/doctor.md by scripts/sync-codex-artifacts.js. Edit that file, then run `pnpm run build:codex`. -->

# Kobiton Automate Doctor

Check that the plugin can run: the kobiton CLI, the credentials file, the active profile, its required fields, the virtualUSB client, and that both programs sign in from the saved profile.

`<plugin-root>` is the folder this plugin is installed in: this file is `<plugin-root>/skills/doctor/SKILL.md`.

GitHub Copilot CLI loads this Claude-format `.md`; Gemini CLI loads the bundled TOML at `commands/automate/doctor.toml`. Cursor CLI registers the shared `.md` commands without the plugin namespace, so they appear as `/setup` and `/doctor` (distinguishable from Cursor's built-ins by their Kobiton descriptions). Codex CLI has no plugin slash commands: there this file ships as the plugin skill `automate:doctor`, and setup as the skill `automate:setup`. Read every `/automate:setup` / `/automate:doctor` mention in this file accordingly. On Windows, run the commands in Git Bash (Git for Windows' `bash.exe`, not WSL's).

## Rules for this command

- Never open, search or print the saved credentials; the checks script never prints the API key.
- Apart from Step 1, which removes the plugin's wrapper links from `~/.kobiton/bin/`, this command changes nothing.

## Step 1: Remove the plugin's links from `~/.kobiton/bin/`

```bash
bash <plugin-root>/scripts/legacy-cleanup.sh
```

It removes `~/.kobiton/bin/kobiton` and `~/.kobiton/bin/vusb` only when they are links to this plugin's wrappers (`removed=<path>`; anything else stays, with a `kept=<path> (<reason>)` line), and prints `cache=<dir> <size>` for each folder of downloaded kobiton CLI or virtualUSB builds under `~/.kobiton/`.

- **`removed=` or `kept=` lines**: mention them in one sentence after the report.
- **`cache=` lines**: after the report, ask the user once: "<dirs> hold kobiton CLI and virtualUSB builds (<sizes>) that the plugin does not use. Delete them?" If they agree, run `bash <plugin-root>/scripts/legacy-cleanup.sh --delete-caches` and relay its `deleted=` and `kept=` lines.
- **`nothing to clean up`**: say nothing about it.

## Step 2: Run the checks

```bash
bash <plugin-root>/scripts/doctor.sh
```

It runs five offline, read-only checks and prints one line per check (`✓` pass, `✗` fail, `-` skipped), an indented `→` hint under each failed or skipped check, and a closing `Summary: <passed>/5 checks passed.` line (`Summary: <passed>/5 checks passed, <n> skipped.` when a check was skipped):

1. **kobiton CLI**: on `PATH` or in `~/.local/bin`; its build is reported. Fails when the build does not sign in from the saved profile: its `--help` does not name `~/.kobiton/.credentials`.
2. **Credentials file**: `~/.kobiton/.credentials` exists and is the TOML file the CLIs read. A file that is not TOML fails with the number of the first such line; `/automate:setup` rewrites a file an earlier plugin version saved and keeps every profile. A file mode other than `600` is named (Windows may show `644` whatever the script set), and the check still passes.
3. **Active profile**: the `$KOBITON_PROFILE` profile (default `default`) exists.
4. **Required fields**: the profile has `KOBITON_USER`, `KOBITON_API_KEY` and `KOBITON_PORTAL`, each a quoted string.
5. **virtualUSB client**: on `PATH` or where its installer puts it; its build is reported, with a note when its folder is not on `PATH` in this shell yet. Fails when the build does not sign in from the saved profile (`vusb login --help` does not name the file) or does not report one device's status (`vusb status --help` does not name `--udid`). Skipped when no client is installed: only the `debug-device-over-vusb` skill needs it.

Checks 3 and 4 read the profile with Node.js and are skipped when `node` is not on `PATH`.

On Windows without Git Bash neither script runs. Check by hand, and report each result to the user:

```
kobiton --version
kobiton --help
node "<plugin-root>/scripts/profile-file.js" --check
vusb login --help
vusb status --help
```

The help of a build that signs in from the saved profile names `~/.kobiton/.credentials`, and `vusb status --help` of a current virtualUSB client names `--udid`. The `profile-file.js` command prints one word and never a value: `OK`, `NO_FILE`, `UNREADABLE <line>` (not TOML), `NO_PROFILE`, `MISSING <fields>` or `CANNOT_READ <reason>`.

Show the output to the user as-is, in a code block. Then name the next step for each `✗` or `-` line: the install page the hint names for a missing program or a build that does not sign in from the saved profile, or `/automate:setup` for the credentials checks.
