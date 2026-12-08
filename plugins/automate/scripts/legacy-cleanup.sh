#!/bin/bash
# Removes what earlier versions of this plugin installed under ~/.kobiton: the
# ~/.kobiton/bin/kobiton and ~/.kobiton/bin/vusb links to the plugin's
# wrappers, and - only with --delete-caches - the CLI builds they downloaded
# into ~/.kobiton/cli and ~/.kobiton/vusb. Credentials and sessions under
# ~/.kobiton are never touched.
#
# Usage (run by /automate:setup and /automate:doctor):
#   bash <plugin-root>/scripts/legacy-cleanup.sh                  remove the old links; list the old caches
#   bash <plugin-root>/scripts/legacy-cleanup.sh --delete-caches  also delete the old caches
#
# stdout, one line per item:
#   removed=<path>               an old wrapper link, removed
#   kept=<path> (<reason>)       found at an old path but not the plugin's, or in use; left in place
#   cache=<dir> <size>           an old download cache, still on disk
#   deleted=<dir>                an old download cache, deleted (--delete-caches)
#   nothing to clean up          when there was none of the above
# exit 0 unless an argument is unknown.

set -euo pipefail

DELETE_CACHES=""
case "${1:-}" in
  "") ;;
  --delete-caches) DELETE_CACHES=1 ;;
  *) echo "usage: legacy-cleanup.sh [--delete-caches]" >&2; exit 2 ;;
esac

KDIR="$HOME/.kobiton"
FOUND=""

# old_wrapper <path> <wrapper-suffix> -> 0 when <path> is a link to, or the
# Windows exec shim for, a file ending in <wrapper-suffix>
old_wrapper() {
  local path="$1" suffix="$2"
  if [ -L "$path" ]; then
    case "$(readlink "$path")" in *"$suffix") return 0 ;; esac
    return 1
  fi
  [ -f "$path" ] || return 1
  [ "$(wc -c < "$path")" -lt 1024 ] || return 1
  grep -Eq "^exec bash \".*${suffix//./\\.}\" \"\\\$@\"\$" "$path"
}

for item in "kobiton:skills/run-interactive-session/scripts/run.sh" "vusb:skills/debug-device-over-vusb/scripts/vusb.sh"; do
  name="${item%%:*}"
  path="$KDIR/bin/$name"
  [ -e "$path" ] || [ -L "$path" ] || continue
  FOUND=1
  if old_wrapper "$path" "${item#*:}"; then
    rm -f "$path"
    echo "removed=$path"
  else
    echo "kept=$path (not a link to this plugin's wrapper)"
  fi
done
# The folder held only those two links.
rmdir "$KDIR/bin" 2>/dev/null || true

for dir in "$KDIR/cli" "$KDIR/vusb"; do
  [ -e "$dir" ] || [ -L "$dir" ] || continue
  FOUND=1
  if [ -z "$DELETE_CACHES" ]; then
    size="$(du -sh "$dir" 2>/dev/null | awk '{print $1}')"
    echo "cache=$dir ${size:-?}"
  elif pgrep -f "$dir/" >/dev/null 2>&1; then
    echo "kept=$dir (a running program was started from it; quit it and run this again)"
  else
    rm -rf "$dir"
    echo "deleted=$dir"
  fi
done

[ -n "$FOUND" ] || echo "nothing to clean up"
exit 0
