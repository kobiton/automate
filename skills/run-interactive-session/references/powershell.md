# PowerShell forms of the shell steps

For Windows without Git Bash. The `kobiton` commands are the ones in [SKILL.md](../SKILL.md); only the shell around them changes.
Each row replaces the `bash` form on the left.

| Step | bash | PowerShell |
|------|------|------------|
| Make the artifacts folder | `mkdir -p .kobiton/sessions/<session-id>` | `New-Item -ItemType Directory -Force .kobiton\sessions\<session-id> \| Out-Null` |
| Timestamp for one observation | `TS=$(date +%s)` | `$TS = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()` |
| Save a command's output to a file | `kobiton <args> > <file>` | `cmd /c "kobiton <args> > <file>"` |
| Decode a screenshot | `kobiton -s <session-id> wd get screenshot \| base64 -d > <file>.png` | `[IO.File]::WriteAllBytes("$PWD\<file>.png", [Convert]::FromBase64String(-join (kobiton -s <session-id> wd get screenshot)))` |
| Check a file is not empty | `test -s <file>` | `(Get-Item <file>).Length -gt 0` |
| Read a field of a JSON result | `… \| jq -r '.ELEMENT'` | `(… \| ConvertFrom-Json).ELEMENT` |
| Run in the background, then stop | `run_in_background: true`, `TaskStop` | the same options of the PowerShell tool |

## Saving output

Save output with `cmd /c "… > <file>"`, not PowerShell's own `>`: PowerShell re-encodes what a program prints, and `ui-tree.js` needs the page source byte for byte.
`cmd` does not expand `$TS`, so PowerShell fills it in before `cmd` runs - keep the command in double quotes:

    $TS = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    cmd /c "kobiton -s <session-id> wd get source > .kobiton\sessions\<session-id>\source-$TS.full.xml"

Then write the lean view with the `node …ui-tree.js` command of SKILL.md Step 4, saved the same way.

## JSON bodies

PowerShell removes the double quotes of an argument before a program sees it.
Put the stop-parsing token `--%` after `kobiton`, write the body in double quotes and escape each inner quote as `\"`:

    kobiton --% -s <session-id> wd post element "{\"using\":\"id\",\"value\":\"com.app:id/etName\"}"
    kobiton --% -s <session-id> wd post element/<ELEMENT_ID>/value "{\"text\":\"Hello\"}"

Everything after `--%` up to a `|` reaches the CLI as written, so PowerShell variables are not filled in there: substitute their values into the command yourself.

## Device shell

A quoted remote command needs the same token when it holds a pipe or a quote:

    kobiton --% -s <session-id> device shell "dumpsys window | grep mCurrentFocus"
