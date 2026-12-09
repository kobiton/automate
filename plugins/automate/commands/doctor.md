---
name: doctor
description: Run read-only health checks on the Kobiton automate plugin (CLI, credentials, profile, vUSB client).
allowed-tools: Read, Bash(bash ${CLAUDE_PLUGIN_ROOT}/scripts/doctor.sh), Bash(bash ${CLAUDE_PLUGIN_ROOT}/scripts/legacy-cleanup.sh)
---

# Kobiton Automate Doctor

Check that the plugin can run: the kobiton CLI, the credentials file, the active profile, its required fields, and the virtualUSB client.

`${CLAUDE_PLUGIN_ROOT}` is the folder this plugin is installed in: this file is `${CLAUDE_PLUGIN_ROOT}/commands/doctor.md`.

GitHub Copilot CLI loads this Claude-format `.md`; Gemini CLI loads the bundled TOML at `commands/automate/doctor.toml`. Cursor CLI registers the shared `.md` commands without the plugin namespace, so they appear as `/setup` and `/doctor` (distinguishable from Cursor's built-ins by their Kobiton descriptions). Codex CLI has no plugin slash commands: there this file ships as the plugin skill `automate:doctor`, and setup as the skill `automate:setup`. Read every `/automate:setup` / `/automate:doctor` mention in this file accordingly. On Windows, run the commands in Git Bash (Git for Windows' `bash.exe`, not WSL's).

## Rules for this command

- Never read, `cat`, `grep`, or print `~/.kobiton/.credentials`; the checks script reads it and never prints the API key.
- Apart from Step 1, which removes the plugin's wrapper links from `~/.kobiton/bin/`, this command changes nothing.

## Step 1: Remove the plugin's links from `~/.kobiton/bin/`

```bash
bash ${CLAUDE_PLUGIN_ROOT}/scripts/legacy-cleanup.sh
```

It removes `~/.kobiton/bin/kobiton` and `~/.kobiton/bin/vusb` only when they are links to this plugin's wrappers (`removed=<path>`; anything else stays, with a `kept=<path> (<reason>)` line), and prints `cache=<dir> <size>` for each folder of downloaded kobiton CLI or virtualUSB builds under `~/.kobiton/`.

- **`removed=` or `kept=` lines**: mention them in one sentence after the report.
- **`cache=` lines**: after the report, ask the user once: "<dirs> hold kobiton CLI and virtualUSB builds (<sizes>) that the plugin does not use. Delete them?" If they agree, run `bash ${CLAUDE_PLUGIN_ROOT}/scripts/legacy-cleanup.sh --delete-caches` and relay its `deleted=` and `kept=` lines.
- **`nothing to clean up`**: say nothing about it.

## Step 2: Run the checks

```bash
bash ${CLAUDE_PLUGIN_ROOT}/scripts/doctor.sh
```

It runs five offline, read-only checks and prints one line per check (`✓` pass, `✗` fail, `-` skipped), an indented `→` hint under each failed or skipped check, and a closing `Summary: <passed>/5 checks passed.` line (`Summary: <passed>/5 checks passed, <n> skipped.` when a check was skipped):

1. **kobiton CLI**: on `PATH` or in `~/.local/bin`; its build is reported.
2. **Credentials file**: `~/.kobiton/.credentials` exists; a file mode other than `600` is named (Windows may show `644` whatever the script set), and the check still passes.
3. **Active profile**: the `$KOBITON_PROFILE` section (default `default`) exists.
4. **Required fields**: `KOBITON_USER`, `KOBITON_API_KEY` and `KOBITON_PORTAL` are set.
5. **virtualUSB client**: on `PATH` or where its installer puts it; its build is reported. Skipped when no client is installed: only the `debug-device-over-vusb` skill needs it.

Show the output to the user as-is, in a code block. Then name the next step for each `✗` or `-` line: the install page the hint names for a missing program, or `/automate:setup` for the credentials checks.
