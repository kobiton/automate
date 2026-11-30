# App Upload

The upload flow for every skill that uploads an app build: `run-automation-suite` (Step 1), `drive-automation-session` (Step 0) and `run-interactive-session` (`test run` bundles).
Upload only after the user has chosen to upload a new build.
The upload yields an App ID and a Version ID; a session installs the build as `kobiton-store:v<Version ID>`.

## 1. CLI path (preferred)

Check that the kobiton CLI is set up:

    ~/.kobiton/bin/kobiton --version

- Exit 0: use the CLI.
- Any other result: use the [MCP path](#2-mcp-path-fallback).
  The wrapper exits non-zero when no CLI build is cached or the login details that `/automate:setup` writes are missing, so this one check covers both.

Upload:

    ~/.kobiton/bin/kobiton app upload <path>

It uploads the file, confirms it and waits until parsing ends, so it can take several minutes.
Give the call a long timeout, or run it in the background and wait for it to exit.

Read its stdout:

| Line | Meaning |
|---|---|
| `Parsing status <STATE>.` | `OK`: the build is ready. `FAILURE_*`: parsing failed; report the state to the user and stop - don't reserve a device or start a session with this build. **The CLI exits 0 when parsing fails**, so read this line, not the exit code |
| `App ID: <n>` | The app's ID in the app repository |
| `Version ID: <n>` | The uploaded version; use `kobiton-store:v<n>` |

- Never add `--log-level debug` or `--log-level trace` (`-l debug`, `-l trace`): those levels print the upload link. The default level, `info`, does not.
- Non-zero exit and no `Version ID:` line: use the MCP path. If the error says the login details are missing or were rejected, also suggest `/automate:setup` to the user.

## 2. MCP path (fallback)

1. Call `uploadAppToStore` with the filename and platform immediately before the PUT. `upload_url` is valid for 15 minutes, and the PUT must start within that time.
2. PUT the file to `upload_url` with exactly the returned `upload_headers`.
3. Call `confirmAppUpload` with `app_path` and the filename. Without it the file is orphaned.
4. Poll `getAppParsingStatus` with the returned `versionId` until the state is terminal. `OK`: use `kobiton-store:v<versionId>`. `FAILURE_*`: report the state to the user and stop. `confirmAppUpload` may return `appId: null` for a brand-new upload; `getAppParsingStatus` resolves the real `appId`.

- The PUT returns HTTP 403 "Request has expired": call `uploadAppToStore` again and PUT to the new link.
- Never echo `upload_url` or write it into notes, logs or evidence.
