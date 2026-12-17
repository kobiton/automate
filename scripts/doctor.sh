#!/bin/bash
# Health report for the automate plugin, run by /automate:doctor. Read-only and
# offline: it changes no file and makes no network request. It runs each
# installed CLI for its version and its help, and reads the saved profile
# through scripts/profile-file.js, which prints no value.
#
# Usage: bash <plugin-root>/scripts/doctor.sh
#
# stdout: one line per check - `✓` passed, `✗` failed, `-` skipped - with the next
# step on an indented `→` line, then `Summary: <passed>/5 checks passed[, <n> skipped].`
# and a closing line. Exit 0.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=cli-lib.sh
. "$ROOT/scripts/cli-lib.sh"

# Keeps the kobiton CLI from looking for a newer build while this script runs it.
export KOBITON_UPDATE_CHECK=0

PASSED=0
FAILED=0
SKIPPED=0
ok()   { echo "✓ $1"; PASSED=$((PASSED + 1)); }
fail() { echo "✗ $1"; echo "    → $2"; FAILED=$((FAILED + 1)); }
skip() { echo "- $1"; [ -z "${2:-}" ] || echo "    → $2"; SKIPPED=$((SKIPPED + 1)); }

# reads_profile <program> [args...] -> success when the program's help names the
# credentials file, which a build that signs in from the saved profile prints.
reads_profile() {
  local help
  help="$("$@" --help 2>/dev/null)" || true
  case "$help" in *.credentials*) return 0 ;; esac
  return 1
}

# reports_one_device <vusb> -> success when `vusb status --help` names --udid, which
# a build that reports one device by its exit status prints.
reports_one_device() {
  local help
  help="$("$1" status --help 2>/dev/null)" || true
  case "$help" in *--udid*) return 0 ;; esac
  return 1
}

# --- 1. kobiton CLI -----------------------------------------------------------
CLI="$(find_kobiton)"
if [ -z "$CLI" ]; then
  fail "kobiton CLI (not installed)" "Install it: $KOBITON_CLI_INSTALL_PAGE - run-interactive-session needs it; upload-app uses it when present."
else
  CLI_VER="$(kobiton_version "$CLI")"
  if reads_profile "$CLI"; then
    ok "kobiton CLI ${CLI_VER:-(unknown version)} ($CLI)"
    if ! command -v kobiton >/dev/null 2>&1; then
      echo "    → Its folder is not on PATH in this shell yet; open a new terminal, or run it by the path above."
    fi
  else
    fail "kobiton CLI ${CLI_VER:-(unknown version)} ($CLI) does not sign in from the saved profile" "Install a current build: $KOBITON_CLI_INSTALL_PAGE"
  fi
fi

# --- 2, 3 and 4. Credentials file, active profile, required fields -------------
# The profile is read as the CLIs read it: TOML, the table KOBITON_PROFILE names,
# in ~/.kobiton/.credentials only.
F="$HOME/.kobiton/.credentials"
# KOBITON_PROFILE less the blanks around it, or `default`
PROFILE="${KOBITON_PROFILE:-}"
PROFILE="${PROFILE#"${PROFILE%%[![:space:]]*}"}"
PROFILE="${PROFILE%"${PROFILE##*[![:space:]]}"}"
[ -n "$PROFILE" ] || PROFILE=default
file_ok() {
  # GNU stat first (-c), BSD stat as fallback (-f is "filesystem status" on GNU).
  local mode
  mode="$(stat -c '%a' "$F" 2>/dev/null || stat -f '%A' "$F" 2>/dev/null)"
  if [ "$mode" = "600" ]; then ok "Credentials file"; else ok "Credentials file (mode is $mode, expected 600)"; fi
}
CHECK=""
if [ -L "$F" ]; then
  fail "Credentials file (is a symlink, not a regular file)" "Replace ~/.kobiton/.credentials with a regular file. Run /automate:setup."
  CHECK=NO_FILE
elif [ -d "$F" ]; then
  fail "Credentials file (is a directory)" "Remove the directory at ~/.kobiton/.credentials and run /automate:setup."
  CHECK=NO_FILE
elif [ ! -f "$F" ]; then
  fail "Credentials file" "~/.kobiton/.credentials does not exist. Run /automate:setup to create it."
  CHECK=NO_FILE
elif command -v node >/dev/null 2>&1; then
  CHECK="$(KOBITON_CREDENTIALS_FILE='' node "$ROOT/scripts/profile-file.js" --check --profile "$PROFILE" 2>/dev/null)" || CHECK=""
fi
case "$CHECK" in
  NO_FILE)
    skip "Active profile (skipped - credentials file missing)"
    skip "Required fields (skipped - earlier check failed)"
    ;;
  CANNOT_READ\ *)
    fail "Credentials file (cannot be read: ${CHECK#CANNOT_READ })" "Make ~/.kobiton/.credentials readable by your user (mode 600), or run /automate:setup."
    skip "Active profile (skipped - earlier check failed)"
    skip "Required fields (skipped - earlier check failed)"
    ;;
  UNREADABLE\ *)
    fail "Credentials file (line ${CHECK#UNREADABLE } is not a KEY = \"value\" line)" "Run /automate:setup: it rewrites a file that an earlier plugin version saved, and keeps every profile."
    skip "Active profile (skipped - earlier check failed)"
    skip "Required fields (skipped - earlier check failed)"
    ;;
  NO_PROFILE)
    file_ok
    fail "Active profile [$PROFILE]" "Profile [$PROFILE] not found in ~/.kobiton/.credentials. Run /automate:setup to create it, or unset KOBITON_PROFILE to use [default]."
    skip "Required fields (skipped - earlier check failed)"
    ;;
  MISSING\ *)
    file_ok
    ok "Active profile [$PROFILE]"
    fail "Required fields (missing: ${CHECK#MISSING })" "Run /automate:setup to refresh, or edit ~/.kobiton/.credentials to add the missing field(s) as quoted strings."
    ;;
  OK)
    file_ok
    ok "Active profile [$PROFILE]"
    ok "Required fields (KOBITON_USER, KOBITON_API_KEY, KOBITON_PORTAL)"
    ;;
  *)
    file_ok
    skip "Active profile (skipped - the profile was not read: Node.js 18 or later is not on PATH)" "Install Node.js; /automate:setup needs it too."
    skip "Required fields (skipped - earlier check did not run)"
    ;;
esac

# --- 5. virtualUSB client (only debug-device-over-vusb needs it) --------------
PLATFORM="$(vusb_platform)"
if [ "$PLATFORM" = "unknown" ]; then
  skip "vUSB client (skipped - virtualUSB has no build for this platform)"
else
  VUSB="$(find_vusb "$PLATFORM")"
  if [ -z "$VUSB" ]; then
    skip "vUSB client (skipped - not installed; only debug-device-over-vusb needs it)" "To debug on a real device over virtualUSB, install it: $VUSB_INSTALL_PAGE"
  else
    VUSB_VER="$(version_token "$VUSB")"
    if ! reads_profile "$VUSB" login; then
      fail "vUSB client ${VUSB_VER:-(unknown version)} ($VUSB) does not sign in from the saved profile" "Install a current build: $VUSB_INSTALL_PAGE"
    elif ! reports_one_device "$VUSB"; then
      fail "vUSB client ${VUSB_VER:-(unknown version)} ($VUSB) does not report one device's status (vusb status --udid)" "Install a current build: $VUSB_INSTALL_PAGE"
    else
      ok "vUSB client ${VUSB_VER:-(unknown version)} ($VUSB)"
      if ! command -v vusb >/dev/null 2>&1 && ! command -v vusb.exe >/dev/null 2>&1; then
        echo "    → Its folder is not on PATH in this shell yet; open a new terminal, or run it by the path above."
      fi
    fi
  fi
fi

echo
if [ "$SKIPPED" -gt 0 ]; then
  echo "Summary: $PASSED/5 checks passed, $SKIPPED skipped."
else
  echo "Summary: $PASSED/5 checks passed."
fi
if [ "$FAILED" -gt 0 ]; then
  echo "Fix the issues above and rerun /automate:doctor."
elif [ "$SKIPPED" -gt 0 ]; then
  echo "No check failed. You're ready to use the plugin; a skipped check matters only for the skill it names."
else
  echo "All checks passed. You're ready to use the plugin."
fi
exit 0
