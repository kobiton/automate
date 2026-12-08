#!/bin/bash
# Checks that this machine can run the debug-device-over-vusb skill: the
# virtualUSB client is installed (see vusb-lib.sh for where it is looked up),
# it is not older than skills/debug-device-over-vusb/VUSB_VERSION, and no
# virtualUSB daemon from another install is running. It never downloads or
# installs anything: a missing or outdated client is handed to the user with
# the install page.
#
# Invoked by Step 1 of the skill, or by hand:
#   bash <plugin-root>/skills/debug-device-over-vusb/scripts/vusb-preflight.sh
#
# Output contract:
#   stdout - machine-readable `key=value` lines, in order:
#              platform=<darwin|windows|linux|unknown>
#              pin=<oldest supported version>
#              installed=<version token of the client, or empty>
#              vusb=<absolute path of the client, or empty>
#              outcome=<label>             (always the last line on exit 0)
#            labels: no action needed | handed off to human | redirected (limitation)
#   stderr - human-readable messages (install steps, warnings).
#   exit   - 0 on every outcome; 1 only when the VUSB_VERSION pin file is missing.
#
# Environment overrides (tests): see vusb-lib.sh. pgrep and ps are resolved
# through PATH (tests put shims first).

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
PIN_FILE="$SKILL_DIR/VUSB_VERSION"

# shellcheck source=vusb-lib.sh
. "$SCRIPT_DIR/vusb-lib.sh"

PIN=""
[ -f "$PIN_FILE" ] && PIN="$(tr -d '[:space:]' < "$PIN_FILE")"
PLATFORM="$(vusb_platform)"

echo "platform=$PLATFORM"
echo "pin=$PIN"

if [ "$PLATFORM" = "unknown" ]; then
  echo "virtualUSB client: unsupported platform '${KOBITON_VUSB_PLATFORM_OVERRIDE:-$(uname -s)}'." >&2
  echo "Use a macOS, Windows or Linux host for virtualUSB debugging, or the run-interactive-session skill for device access from this host." >&2
  echo "installed="
  echo "vusb="
  echo "outcome=redirected (limitation)"
  exit 0
fi

if [ -z "$PIN" ]; then
  echo "virtualUSB client: no VUSB_VERSION pin found at $PIN_FILE - re-install the automate plugin; the pin file ships with it." >&2
  exit 1
fi

# running_dcb_version -> version of a running virtualUSB daemon (dcb), or
# nothing. Always returns 0. `dcb --version` prints "deviceBridge <version>".
running_dcb_version() {
  local pid bin
  pid="$(pgrep -x dcb 2>/dev/null | head -1)" || true
  [ -n "$pid" ] || return 0
  bin="$(ps -o comm= -p "$pid" 2>/dev/null | head -1)" || true
  [ -x "$bin" ] || bin="/usr/local/bin/dcb"
  [ -x "$bin" ] || return 0
  "$bin" --version 2>/dev/null | awk '$1 == "deviceBridge" {print $2; exit}' || true
}

# win_path <path> -> the Windows spelling of a Git Bash path, for hand-off text
win_path() {
  cygpath -w "$1" 2>/dev/null || printf '%s' "$1"
}

# windows_setup_adb_steps <first-step-number>
# `setup-adb` needs adb on the administrator terminal's PATH. When UAC elevates
# to a different account, that terminal doesn't inherit the user's PATH, so the
# steps name adb's folder.
windows_setup_adb_steps() {
  local n="$1" adb_path adb_dir=""
  adb_path="$(command -v adb 2>/dev/null || true)"
  [ -n "$adb_path" ] && adb_dir="$(win_path "$(dirname "$adb_path")")"
  if [ -z "$adb_dir" ]; then
    echo "  $n. Install Android SDK Platform-Tools and add its folder to your PATH - setup-adb needs adb, and adb is not on this machine's PATH." >&2
    adb_dir="<platform-tools folder>"
    n=$((n + 1))
  fi
  echo "  $n. Open an administrator terminal (cmd). If it runs as a different account than yours, first run: set \"PATH=%PATH%;$adb_dir\"" >&2
  echo "     Then run: \"C:\\Program Files\\virtualUSB\\vusb.exe\" setup-adb" >&2
  echo "  $((n + 1)). Re-run this preflight." >&2
}

VUSB="$(find_vusb "$PLATFORM" "$SCRIPT_DIR")"
INSTALLED=""
OUTCOME="no action needed"

if [ -z "$VUSB" ]; then
  echo "virtualUSB is not installed on this machine (no vusb on PATH)." >&2
  if [ "$PLATFORM" = "windows" ]; then
    echo "Finish the install by hand (it needs administrator rights):" >&2
    echo "  1. Install virtualUSB for Windows - accept the UAC prompt, it installs the USB driver: $VUSB_INSTALL_PAGE" >&2
    windows_setup_adb_steps 2
  else
    echo "Install virtualUSB ($VUSB_INSTALL_PAGE), open a new terminal so vusb is on PATH, then re-run this preflight." >&2
  fi
  if [ "$PLATFORM" = "darwin" ] && pgrep -x dcb >/dev/null 2>&1; then
    echo "A virtualUSB daemon (dcb) is already running; it may belong to another virtualUSB install (virtualUSB 1 and 2 cannot coexist). Quit that virtualUSB app or uninstall the other client first." >&2
  fi
  OUTCOME="handed off to human"
else
  INSTALLED="$(version_token "$VUSB")"
  if [ "$(version_relation "$INSTALLED" "$PIN")" = "older" ]; then
    echo "virtualUSB $INSTALLED ($VUSB) is older than $PIN, the oldest build this plugin supports. Continuing with it - update it for the supported build: $VUSB_INSTALL_PAGE" >&2
  fi
  # A running daemon must belong to the client in use: two virtualUSB installs cannot coexist.
  if [ "$PLATFORM" = "darwin" ] && [ -n "$INSTALLED" ]; then
    DCB_VERSION="$(running_dcb_version)"
    if [ -n "$DCB_VERSION" ] && [ "$DCB_VERSION" != "$INSTALLED" ]; then
      echo "virtualUSB client: a virtualUSB daemon from another install is running (dcb $DCB_VERSION), but this machine's client is virtualUSB $INSTALLED - virtualUSB 1 and 2 cannot coexist. Quit that virtualUSB app or uninstall the other client, then re-run this preflight." >&2
      OUTCOME="handed off to human"
    fi
  fi
fi

echo "installed=$INSTALLED"
echo "vusb=$VUSB"
echo "outcome=$OUTCOME"
exit 0
