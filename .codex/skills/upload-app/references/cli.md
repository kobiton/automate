# CLI Upload

Run `kobiton app upload <path>`, the command in [SKILL.md](../SKILL.md) Step 1. The CLI signs in from the profile `/automate:setup` saved.
It uploads the file, confirms it and waits until parsing ends, which can take several minutes.
Give the call a long timeout, or run it in the background and wait for it to exit.

| stdout line | Meaning |
|---|---|
| `Parsing status <STATE>.` | `OK`: the build is ready. `FAILURE_*`: parsing failed. **The CLI exits 0 either way**, so read this line, not the exit code |
| `App ID: <n>` | The app in the app repository |
| `Version ID: <n>` | The uploaded version; use `kobiton-store:v<n>` |

Never add `--log-level debug` or `--log-level trace` (`-l debug`, `-l trace`): those levels print the upload link.
At the default level the link appears only when the upload itself fails: the error ends with `for url (https://…)`, and that link stays valid for 12 hours.
Don't keep a failed upload's output in saved logs or evidence.
