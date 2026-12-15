#!/bin/bash
# Runs the virtualUSB client the user installed, for the debug-device-over-vusb skill.
# Usage: bash <plugin-root>/skills/debug-device-over-vusb/scripts/vusb.sh [vusb args...]
#
# It finds the client (PATH, else the installer's own folder; see vusb-lib.sh)
# and exec's it with the arguments verbatim - the exit code is the client's own.
# Note that `vusb status` exits 0 even when it fails; callers parse its output.
#
# The client signs itself in: `vusb login` with no credential flags uses
# KOBITON_USER and KOBITON_API_KEY from the environment, else the profile in
# ~/.kobiton/.credentials. This script reads neither.
#
# Environment overrides (tests): see vusb-lib.sh.

set -euo pipefail

# Resolve symlinks so SCRIPT_DIR points to the real location, not the symlink
SOURCE="$0"
while [ -L "$SOURCE" ]; do
  DIR="$(cd "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
SCRIPT_DIR="$(cd "$(dirname "$SOURCE")" && pwd)"

# shellcheck source=vusb-lib.sh
. "$SCRIPT_DIR/vusb-lib.sh"

# --- Find the installed client ---
if [ -n "${KOBITON_VUSB_WRAPPER:-}" ]; then
  echo "Error: a vusb on PATH runs this plugin's wrapper again instead of the virtualUSB client. Remove it, then install the client: $VUSB_INSTALL_PAGE" >&2
  exit 127
fi
export KOBITON_VUSB_WRAPPER=1
BINARY="$(find_vusb "$(vusb_platform)" "$SCRIPT_DIR")"
if [ -z "$BINARY" ] || [ ! -x "$BINARY" ]; then
  echo "Error: the virtualUSB client is not installed (no vusb on PATH). Install it: $VUSB_INSTALL_PAGE" >&2
  exit 127
fi

# --- Run the client (its own exit code; `status` exits 0 even on failure) ---
exec "$BINARY" "$@"
