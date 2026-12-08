#!/bin/bash
# Health report for the automate plugin, run by /automate:doctor. Read-only and
# offline: it changes no file and makes no network request.
#
# Usage: bash <plugin-root>/scripts/doctor.sh
#
# stdout: one line per check - `✓` passed, `✗` failed, `-` skipped (not counted) -
# with the next step on an indented `→` line, then `Summary: <passed>/5 checks passed.`
# and a closing line. Exit 0.

set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLI_SKILL="$ROOT/skills/run-interactive-session"
VUSB_SKILL="$ROOT/skills/debug-device-over-vusb"
# shellcheck source=../skills/run-interactive-session/scripts/cli-lib.sh
. "$CLI_SKILL/scripts/cli-lib.sh"
# shellcheck source=../skills/debug-device-over-vusb/scripts/vusb-lib.sh
. "$VUSB_SKILL/scripts/vusb-lib.sh"

PASSED=0
FAILED=0
ok()   { echo "✓ $1"; PASSED=$((PASSED + 1)); }
fail() { echo "✗ $1"; echo "    → $2"; FAILED=$((FAILED + 1)); }
skip() { echo "- $1"; [ -z "${2:-}" ] || echo "    → $2"; }
pin_of() { [ -f "$1" ] && tr -d '[:space:]' < "$1"; }

# --- 1. kobiton CLI -----------------------------------------------------------
CLI_PIN="$(pin_of "$CLI_SKILL/CLI_VERSION")"
CLI="$(find_kobiton "$CLI_SKILL/scripts")"
if [ -z "$CLI" ]; then
  fail "kobiton CLI (not installed)" "Install it: $KOBITON_CLI_INSTALL_PAGE - run-interactive-session needs it; upload-app uses it when present."
else
  CLI_VER="$(kobiton_version "$CLI")"
  if is_older "$CLI_VER" "$CLI_PIN"; then
    fail "kobiton CLI $CLI_VER ($CLI) is older than $CLI_PIN" "Update it: $KOBITON_CLI_INSTALL_PAGE"
  else
    ok "kobiton CLI ${CLI_VER:-(unknown version)} ($CLI)"
    if ! command -v kobiton >/dev/null 2>&1 && [ -z "${KOBITON_CLI_BIN:-}" ]; then
      echo "    → Its folder is not on PATH in this shell yet; open a new terminal to run kobiton yourself. The plugin finds it anyway."
    fi
  fi
fi

# --- 2. Credentials file ------------------------------------------------------
F="$HOME/.kobiton/.credentials"
CRED_OK=""
if [ -L "$F" ]; then
  fail "Credentials file (is a symlink, not a regular file)" "Replace ~/.kobiton/.credentials with a regular file. Run /automate:setup."
elif [ -d "$F" ]; then
  fail "Credentials file (is a directory)" "Remove the directory at ~/.kobiton/.credentials and run /automate:setup."
elif [ -f "$F" ]; then
  # GNU stat first (-c), BSD stat as fallback (-f is "filesystem status" on GNU).
  MODE="$(stat -c '%a' "$F" 2>/dev/null || stat -f '%A' "$F" 2>/dev/null)"
  if [ "$MODE" = "600" ]; then ok "Credentials file"; else ok "Credentials file (mode is $MODE, expected 600)"; fi
  CRED_OK=1
else
  fail "Credentials file" "~/.kobiton/.credentials does not exist. Run /automate:setup to create it."
fi

# --- 3 and 4. Active profile and its required fields -------------------------
PROFILE="${KOBITON_PROFILE:-default}"
if [ -z "$CRED_OK" ]; then
  skip "Active profile (skipped - credentials file missing)"
  skip "Required fields (skipped - earlier check failed)"
else
  RESULT="$(PROFILE="$PROFILE" awk '
    function trim(s) { sub(/^[[:space:]]+/, "", s); sub(/[[:space:]]+$/, "", s); return s }
    BEGIN { found = 0; in_p = 0 }
    /^[[:space:]]*\[[[:space:]]*[^]]+[[:space:]]*\]/ {
      n = $0; sub(/^[[:space:]]*\[[[:space:]]*/, "", n); sub(/[[:space:]]*\][[:space:]]*$/, "", n)
      if (n == ENVIRON["PROFILE"]) { in_p = 1; found = 1 } else { if (in_p) exit 0; in_p = 0 }
      next
    }
    in_p && /=/ {
      k = trim(substr($0, 1, index($0, "=") - 1))
      v = trim(substr($0, index($0, "=") + 1))
      if (v != "") seen[k] = 1
    }
    END {
      if (!found) { print "MISSING_PROFILE"; exit 0 }
      miss = ""
      n = split("KOBITON_USER KOBITON_API_KEY KOBITON_PORTAL", reqs, " ")
      for (i = 1; i <= n; i++) if (!(reqs[i] in seen)) miss = miss " " reqs[i]
      print (miss == "" ? "PASS" : "FAIL:" miss)
    }
  ' "$F")"
  if [ "$RESULT" = "MISSING_PROFILE" ]; then
    fail "Active profile [$PROFILE]" "Profile [$PROFILE] not found in ~/.kobiton/.credentials. Run /automate:setup to create it, or unset KOBITON_PROFILE to use [default]."
    skip "Required fields (skipped - earlier check failed)"
  else
    ok "Active profile [$PROFILE]"
    if [ "$RESULT" = "PASS" ]; then
      ok "Required fields (KOBITON_USER, KOBITON_API_KEY, KOBITON_PORTAL)"
    else
      fail "Required fields (missing:${RESULT#FAIL:})" "Run /automate:setup to refresh, or edit ~/.kobiton/.credentials to add the missing field(s)."
    fi
  fi
fi

# --- 5. virtualUSB client (only debug-device-over-vusb needs it) --------------
VUSB_PIN="$(pin_of "$VUSB_SKILL/VUSB_VERSION")"
PLATFORM="$(vusb_platform)"
if [ "$PLATFORM" = "unknown" ]; then
  skip "vUSB client (skipped - virtualUSB has no build for this platform)"
else
  VUSB="$(find_vusb "$PLATFORM" "$VUSB_SKILL/scripts")"
  if [ -z "$VUSB" ]; then
    skip "vUSB client (skipped - not installed; only debug-device-over-vusb needs it)" "To debug on a real device over virtualUSB, install it: $VUSB_INSTALL_PAGE"
  else
    VUSB_VER="$(version_token "$VUSB")"
    if [ "$(version_relation "$VUSB_VER" "$VUSB_PIN")" = "older" ]; then
      fail "vUSB client $VUSB_VER ($VUSB) is older than $VUSB_PIN" "Update it: $VUSB_INSTALL_PAGE"
    else
      ok "vUSB client ${VUSB_VER:-(unknown version)} ($VUSB)"
    fi
  fi
fi

echo
echo "Summary: $PASSED/5 checks passed."
if [ "$FAILED" -gt 0 ]; then
  echo "Fix the issues above and rerun /automate:doctor."
else
  echo "All checks passed. You're ready to use the plugin."
fi
exit 0
