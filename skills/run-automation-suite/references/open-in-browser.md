# Open a portal view in the user's browser

`run-automation-suite` (Step 5), `drive-automation-session` (Step 3b) and `monitor-test-run` (Step 4a) open a portal URL the same way.
The skill gives `<url>` and says which view it is; this page picks the browser, the window size and the command.

Run a command from this page (section 4 or 6) only when `<url>` starts with `https://` or `http://` and holds nothing but letters, digits and `. - _ : / ? = &`, and `<profile>` holds nothing but letters, digits and spaces.
Otherwise run no command from either section, and print the URL for the user to open.

## 1. Choose the browser

Check auto memory for a saved browser preference and Chrome profile (they are kept together).

- **No preference saved**, or **Google Chrome** → open a Chrome app window (sections 2–5).
- **Safari, Firefox or Default browser** → skip the app window and open `<url>` with that preference's row of the default-browser fallback (section 6). A Chrome window would override the user's choice.

## 2. Window size

The app window is Chrome in `--app` mode (no tab strip, URL bar or bookmarks bar), sized to the view.

**Device-only view** (`&view=device-only`): pick `<W>` and `<H>` from the reserved device's name.

| Device class | Name contains (case-insensitive) | Portrait `<W> × <H>` | Landscape `<W> × <H>` |
|---|---|---|---|
| Tablet | `iPad`, `Galaxy Tab`, `Pixel Tablet`, `Surface`, `MatePad`, or `Tab` / `Pad` in the model name | `780 × 920` | `920 × 780` |
| Fold (unfolded) | `Fold`, `Z Fold`, `Pixel Fold` | `880 × 920` | `920 × 880` |
| Phone (default: Galaxy, Pixel, iPhone, OnePlus, Xiaomi, …) | none of the above | `540 × 920` | `920 × 540` |

The three classes share the `920 px` height, so the window's vertical footprint stays the same.
Use the Landscape column when `getSession` or the rendered capabilities report `orientation=LANDSCAPE`; the default is portrait.

**Full view** (no `&view=device-only`, as live remediation opens it): `1400 × 900`, wide enough for the device beside the Kobi AI chat panel and the launch-view controls.

## 3. Chrome profile

The window opens in the user's existing Chrome profile, where they are already signed in to the portal.

- **Profile saved** → substitute it for `<profile>`.
- **None saved** → leave the `--profile-directory` argument out: Chrome opens the profile it used last. Once per session, after the window opens, tell the user it uses the Chrome profile used last, and that to pin another one they can open `chrome://version` in that profile and give you the last folder of **Profile Path** (for example `Default` or `Profile 1`).
- **The user names a profile** → save it to auto memory with the browser preference.

Never pass `--user-data-dir`: it opens a fresh profile that is signed out of the portal.

## 4. Run the command for the host OS

Run it in the foreground: it returns as soon as Chrome has the request, so the skill isn't held up.
The page in the command sizes the window, then loads `<url>`.
Substitute `<W>`, `<H>`, `<url>` and `<profile>` as literal text, not shell variables, and keep `%22` as written: it is a double quote inside the page.

| Host | Command |
|------|---------|
| macOS | `open -na "Google Chrome" --args --profile-directory="<profile>" "--app=data:text/html,<script>resizeTo(<W>,<H>);location.replace(%22<url>%22)</script>"` |
| Windows, PowerShell | ``Start-Process chrome "--profile-directory=`"<profile>`" --app=data:text/html,<script>resizeTo(<W>,<H>);location.replace(%22<url>%22)</script>"`` |
| Windows, cmd | `start "" chrome --profile-directory="<profile>" "--app=data:text/html,<script>resizeTo(<W>,<H>);location.replace(%22<url>%22)</script>"` |
| Linux | `command -v google-chrome`, then `google-chrome --profile-directory="<profile>" "--app=data:text/html,<script>resizeTo(<W>,<H>);location.replace(%22<url>%22)</script>" >/dev/null 2>&1 &` |

On Windows, run the PowerShell form in PowerShell (Claude Code: the `PowerShell` tool), or the cmd form where cmd is the shell — not through Git Bash, which hands the `--app` argument to cmd unquoted.
On a Windows host with neither, print the URL for the user to open.

## 5. When the command fails

Its result decides, right away:

- macOS: `open` exits non-zero (`Unable to find application named 'Google Chrome'`).
- Windows: `Start-Process` reports that it cannot find `chrome`, or `start` reports that Windows cannot find it.
- Linux: `command -v google-chrome` prints nothing — don't run the launch.

On failure, open `<url>` with the **Default browser** row of section 6, without asking.

## 6. Default-browser fallback

Used for a saved Safari, Firefox or Default browser preference, after a failed Chrome command, and for a URL a skill sends here without a Chrome window.
After a failed Chrome command, use the **Default browser** row without asking.
Otherwise use the saved preference's row; with none saved, ask the user which browser to use:

> "Which browser should I open the session in?"
> 1. Google Chrome
> 2. Safari
> 3. Firefox
> 4. Default browser

Save their choice to auto memory so they are not asked again in future sessions.

| Choice | Command |
|--------|---------|
| Google Chrome | `open -na "Google Chrome" --args --profile-directory="<profile>" --new-window "<url>"` (without `--profile-directory` when no profile is saved) |
| Safari | `open -a "Safari" "<url>"` |
| Firefox | `open -a "Firefox" "<url>"` |
| Default browser | `open "<url>"` |

On Linux, use `xdg-open "<url>"`.
On Windows, use PowerShell `Start-Process "<url>"` or cmd `start "" "<url>"`.
Both open the default browser (browser selection is not supported).
