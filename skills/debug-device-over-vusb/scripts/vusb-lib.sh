# Shared by vusb.sh and vusb-preflight.sh, which source it; not run on its own.
# Finds the virtualUSB client the user installed. Nothing here downloads or
# installs anything.
#
# Environment overrides (tests):
#   KOBITON_VUSB_BIN                the client to use, skipping the lookup
#   KOBITON_VUSB_SYSTEM_APP         macOS app bundle to fall back to (default /Applications/virtualUSB.app)
#   KOBITON_VUSB_PLATFORM_OVERRIDE  value used instead of `uname -s`

VUSB_INSTALL_PAGE="https://docs.kobiton.com/debugging/set-up-virtualusb"

# vusb_platform -> darwin | windows | linux | unknown
vusb_platform() {
  case "${KOBITON_VUSB_PLATFORM_OVERRIDE:-$(uname -s)}" in
    Darwin)               echo darwin ;;
    MINGW*|MSYS*|CYGWIN*) echo windows ;;
    Linux)                echo linux ;;
    *)                    echo unknown ;;
  esac
}

# find_vusb <platform> <wrapper-dir> -> prints the client's path, or nothing.
# KOBITON_VUSB_BIN, else the first vusb on PATH, else where the installer puts
# it when its folder is not on PATH yet. ~/.kobiton/bin and the wrapper's own
# folder are skipped: earlier plugin versions linked vusb there to the wrapper.
find_vusb() {
  local platform="$1" self="$2" name=vusb d c
  if [ -n "${KOBITON_VUSB_BIN:-}" ]; then
    if [ -f "$KOBITON_VUSB_BIN" ] && [ -x "$KOBITON_VUSB_BIN" ]; then printf '%s' "$KOBITON_VUSB_BIN"; fi
    return 0
  fi
  [ "$platform" = windows ] && name=vusb.exe
  # Split PATH by hand: `read` would stop at a newline inside an entry.
  local rest="${PATH:-}:"
  while [ -n "$rest" ]; do
    d="${rest%%:*}"
    rest="${rest#*:}"
    # Only absolute folders: a relative entry would resolve against the working directory.
    case "$d" in "~/"*) d="$HOME/${d#\~/}" ;; /*) ;; *) continue ;; esac
    case "${d%/}" in "$HOME/.kobiton/bin"|"$self") continue ;; esac
    if [ -f "$d/$name" ] && [ -x "$d/$name" ]; then
      printf '%s' "$d/$name"
      return 0
    fi
  done
  case "$platform" in
    darwin)  c="${KOBITON_VUSB_SYSTEM_APP:-/Applications/virtualUSB.app}/Contents/MacOS/vusb" ;;
    linux)   c="/opt/kobiton/bin/vusb" ;;
    windows) c="/c/Program Files/virtualUSB/vusb.exe" ;;
    *)       c="" ;;
  esac
  if [ -n "$c" ] && [ -f "$c" ] && [ -x "$c" ]; then printf '%s' "$c"; fi
  return 0
}

# version_token <vusb-path> -> the token after the word "virtualUSB" in
# `vusb --version` ("virtualUSB 2609.111336.0+master.a033b54"), or nothing
version_token() {
  "$1" --version 2>/dev/null | awk '{for (i = 1; i <= NF; i++) if ($i == "virtualUSB") {print $(i + 1); exit}}' || true
}

# version_relation <a> <b> -> "newer", "older" or "the same build" for <a>
# relative to <b> (compares the numeric part before "+"), or "of unknown
# version" when <a> is empty
version_relation() {
  local a="${1%%+*}" b="${2%%+*}"
  if [ -z "$1" ]; then echo "of unknown version"; return; fi
  if [ "$a" = "$b" ]; then echo "the same build"; return; fi
  if [ "$(printf '%s\n%s\n' "$a" "$b" | sort -V | tail -1)" = "$a" ]; then echo "newer"; else echo "older"; fi
}
