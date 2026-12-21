# Finds the kobiton CLI and the virtualUSB client the user installed. Sourced by
# the plugin's doctor.
#
# Environment overrides (tests):
#   KOBITON_VUSB_SYSTEM_APP         macOS app bundle to look in (default /Applications/virtualUSB.app)
#   KOBITON_VUSB_PLATFORM_OVERRIDE  value used instead of `uname -s` for the virtualUSB client

KOBITON_CLI_INSTALL_PAGE="https://docs.kobiton.com/kobiton-cli/set-up-cli"

# find_kobiton -> prints the CLI's path, or nothing.
# The first kobiton on PATH, else the installer's own folder (~/.local/bin, for a
# shell whose PATH predates the install).
# ~/.kobiton/bin is skipped: a kobiton there can be a link an earlier plugin
# version left (see scripts/legacy-cleanup.sh).
find_kobiton() {
  local name=kobiton d
  case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) name=kobiton.exe ;; esac
  # Split PATH by hand: `read` would stop at a newline inside an entry.
  local rest="${PATH:-}:$HOME/.local/bin:"
  while [ -n "$rest" ]; do
    d="${rest%%:*}"
    rest="${rest#*:}"
    # Only absolute folders: a relative entry would resolve against the working directory.
    case "$d" in "~/"*) d="$HOME/${d#\~/}" ;; /*) ;; *) continue ;; esac
    case "${d%/}" in "$HOME/.kobiton/bin") continue ;; esac
    if [ -f "$d/$name" ] && [ -x "$d/$name" ]; then
      printf '%s' "$d/$name"
      return 0
    fi
  done
  return 0
}

# kobiton_version <cli-path> -> the build `kobiton --version` prints ("kobiton <build>"), or nothing
kobiton_version() {
  "$1" --version 2>/dev/null | awk '{print $NF; exit}' || true
}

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

# find_vusb <platform> -> prints the client's path, or nothing.
# The first vusb on PATH, else where the installer puts it, for a shell whose PATH
# predates the install. ~/.kobiton/bin is skipped: a vusb there can be a link to a
# plugin wrapper script (see scripts/legacy-cleanup.sh).
find_vusb() {
  local platform="$1" name=vusb d c
  [ "$platform" = windows ] && name=vusb.exe
  # Split PATH by hand: `read` would stop at a newline inside an entry.
  local rest="${PATH:-}:"
  while [ -n "$rest" ]; do
    d="${rest%%:*}"
    rest="${rest#*:}"
    # Only absolute folders: a relative entry would resolve against the working directory.
    case "$d" in "~/"*) d="$HOME/${d#\~/}" ;; /*) ;; *) continue ;; esac
    case "${d%/}" in "$HOME/.kobiton/bin") continue ;; esac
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
