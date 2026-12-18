# PowerShell forms of the shell steps

For Windows without Git Bash. The `vusb`, `adb` and MCP steps are the ones in [SKILL.md](../SKILL.md); only the shell around them changes.
Each row replaces the `bash` form on the left.

| Step | bash | PowerShell |
|------|------|------------|
| Client not found (Step 1) | `vusb: command not found` → `/automate:doctor` | `'vusb' is not recognized` → `& "C:\Program Files\virtualUSB\vusb.exe" status --help`; it prints the help → write the client as `& "C:\Program Files\virtualUSB\vusb.exe"` for the rest of the session; it is not there either → the install hand-off of Step 1 |
| Host OS (Step 4) | `uname -s` | Windows |
| Make the artifacts folder | `mkdir -p .kobiton/vusb/<udid>` | `New-Item -ItemType Directory -Force .kobiton\vusb\<udid> \| Out-Null` |
| Start `connect` (Step 5) | `vusb connect --udid <udid> > .kobiton/vusb/<udid>/connect.log 2>&1`, in the background | `$env:NoDefaultCurrentDirectoryInExePath = 1; cmd /c "vusb connect --udid <udid> > .kobiton\vusb\<udid>\connect.log 2>&1"`, with the PowerShell tool's `run_in_background: true`. When the client is not on `PATH`, start the line with `$env:Path = "C:\Program Files\virtualUSB;$env:Path"; ` as well |
| Read the exit status | `vusb status --udid <udid>; echo "exit=$?"` | `vusb status --udid <udid>; "exit=$LASTEXITCODE"` |
| Wait | `sleep 5` | `Start-Sleep 5` |
| Save a capture or a screenshot | `adb -s <serial> logcat -d -v time > <file>`, `adb -s <serial> exec-out screencap -p > <file>` | `$env:NoDefaultCurrentDirectoryInExePath = 1; cmd /c "adb -s <serial> logcat -d -v time > <file>"`, and the same for `exec-out screencap -p` |
| Stop a background command | `TaskStop` | the same |

Save output with `cmd /c "… > <file>"`, not PowerShell's own `>`, which re-encodes what a program prints and breaks a screenshot. `NoDefaultCurrentDirectoryInExePath` keeps `cmd` from running a program of the same name from the working folder.
