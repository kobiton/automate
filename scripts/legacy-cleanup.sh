#!/bin/bash
# Removes the ~/.kobiton/bin/kobiton and ~/.kobiton/bin/vusb links to this
# plugin's wrappers and lists the CLI builds downloaded into
# ~/.kobiton/cli/<version>/ and ~/.kobiton/vusb/<version>/ (and unfinished
# .download.* folders); --delete-caches deletes those builds. Everything else
# under ~/.kobiton stays: credentials, sessions, and a skill's
# .kobiton/vusb/<udid>/ artifacts when the workspace is the home folder.
#
# Usage (run by /automate:setup and /automate:doctor):
#   bash <plugin-root>/scripts/legacy-cleanup.sh                  remove the links; list the downloads
#   bash <plugin-root>/scripts/legacy-cleanup.sh --delete-caches  also delete the downloads
#
# stdout, one line per item:
#   removed=<path>               a wrapper link, removed
#   kept=<path> (<reason>)       not a link to the plugin's wrapper, or in use; left in place
#   cache=<dir> <size>           downloaded builds in <dir>
#   deleted=<dir>                downloaded builds in <dir>, deleted (--delete-caches)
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

# is_wrapper_link <path> <wrapper-suffix> -> 0 when <path> is a link to, or the
# Windows exec shim for, a file ending in <wrapper-suffix>
is_wrapper_link() {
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
  if is_wrapper_link "$path" "${item#*:}"; then
    rm -f "$path"
    echo "removed=$path"
  else
    echo "kept=$path (not a link to this plugin's wrapper)"
  fi
done
rmdir "$KDIR/bin" 2>/dev/null || true

# downloaded_builds <dir> -> one line per downloaded build (`<n>.<n>.<n>[+<tag>]`) or
# unfinished download in <dir>; other folders, such as a device's
# `192.168.1.5:5555` artifacts, are not listed.
downloaded_builds() {
  local e name
  for e in "$1"/*/ "$1"/.download.*/; do
    [ -d "$e" ] || continue
    e="${e%/}"
    name="${e##*/}"
    if [[ "$name" =~ ^[0-9]+\.[0-9]+\.[0-9]+(\+[A-Za-z0-9._-]+)?$ || "$name" == .download.* ]]; then
      printf '%s\n' "$e"
    fi
  done
}

for dir in "$KDIR/cli" "$KDIR/vusb"; do
  entries="$(downloaded_builds "$dir")"
  [ -n "$entries" ] || continue
  FOUND=1
  if [ -z "$DELETE_CACHES" ]; then
    kb=0
    while IFS= read -r e; do
      k="$(du -sk "$e" 2>/dev/null | awk '{print $1}')"
      kb=$((kb + ${k:-0}))
    done <<< "$entries"
    echo "cache=$dir $(awk -v k="$kb" 'BEGIN { if (k >= 1048576) printf "%.1fG", k / 1048576; else if (k >= 1024) printf "%.1fM", k / 1024; else printf "%dK", k }')"
  elif command -v pgrep >/dev/null 2>&1 && pgrep -f "$dir/" >/dev/null 2>&1; then
    echo "kept=$dir (a running program was started from it; quit it and run this again)"
  else
    failed=""
    while IFS= read -r e; do
      rm -rf "$e" 2>/dev/null || failed=1
    done <<< "$entries"
    if [ -n "$failed" ]; then
      echo "kept=$dir (some files could not be deleted; quit any program started from it and run this again)"
    else
      rm -f "$dir/.DS_Store"
      rmdir "$dir" 2>/dev/null || true
      echo "deleted=$dir"
    fi
  fi
done

[ -n "$FOUND" ] || echo "nothing to clean up"
exit 0
