#!/bin/bash
# Removes what earlier versions of this plugin installed under ~/.kobiton: the
# ~/.kobiton/bin/kobiton and ~/.kobiton/bin/vusb links to the plugin's
# wrappers, and - only with --delete-caches - the builds they downloaded into
# ~/.kobiton/cli/<version>/ and ~/.kobiton/vusb/<version>/ (and unfinished
# .download.* folders). Anything else there - credentials, sessions, a skill's
# .kobiton/vusb/<udid>/ artifacts when the workspace is the home folder - is
# never touched.
#
# Usage (run by /automate:setup and /automate:doctor):
#   bash <plugin-root>/scripts/legacy-cleanup.sh                  remove the old links; list the old caches
#   bash <plugin-root>/scripts/legacy-cleanup.sh --delete-caches  also delete the old caches
#
# stdout, one line per item:
#   removed=<path>               an old wrapper link, removed
#   kept=<path> (<reason>)       found at an old path but not the plugin's, or in use; left in place
#   cache=<dir> <size>           old downloads in <dir>, still on disk
#   deleted=<dir>                old downloads in <dir>, deleted (--delete-caches)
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

# old_downloads <dir> -> one line per folder an earlier version downloaded into <dir>
old_downloads() {
  local e
  for e in "$1"/*/ "$1"/.download.*/; do
    [ -d "$e" ] || continue
    e="${e%/}"
    case "${e##*/}" in [0-9]*.[0-9]*.[0-9]*|.download.*) printf '%s\n' "$e" ;; esac
  done
}

for dir in "$KDIR/cli" "$KDIR/vusb"; do
  entries="$(old_downloads "$dir")"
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
