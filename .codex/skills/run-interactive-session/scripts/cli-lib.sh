# Shared by run.sh and the plugin's doctor, which source it; not run on its own.
# Finds the kobiton CLI the user installed. Nothing here downloads or installs
# anything.
#
# Environment override (tests): KOBITON_CLI_BIN, the CLI to use, skipping the lookup.

KOBITON_CLI_INSTALL_PAGE="https://docs.kobiton.com/kobiton-cli/set-up-cli"

# find_kobiton <wrapper-dir> -> prints the CLI's path, or nothing.
# KOBITON_CLI_BIN, else the first kobiton on PATH, else the installer's own
# folder (~/.local/bin, for a shell whose PATH predates the install).
# ~/.kobiton/bin and the wrapper's own folder are skipped: earlier plugin
# versions linked kobiton there to the wrapper.
find_kobiton() {
  local self="$1" name=kobiton d
  if [ -n "${KOBITON_CLI_BIN:-}" ]; then
    if [ -f "$KOBITON_CLI_BIN" ] && [ -x "$KOBITON_CLI_BIN" ]; then printf '%s' "$KOBITON_CLI_BIN"; fi
    return 0
  fi
  case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) name=kobiton.exe ;; esac
  # Split PATH by hand: `read` would stop at a newline inside an entry.
  local rest="${PATH:-}:$HOME/.local/bin:"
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
  return 0
}

# kobiton_version <cli-path> -> the build `kobiton --version` prints ("kobiton <build>"), or nothing
kobiton_version() {
  "$1" --version 2>/dev/null | awk '{print $NF; exit}' || true
}

# is_older <a> <b> -> 0 when build <a> is older than <b> (numeric part before "+")
is_older() {
  local a="${1%%+*}" b="${2%%+*}"
  [ -n "$1" ] && [ -n "$2" ] && [ "$a" != "$b" ] \
    && [ "$(printf '%s\n%s\n' "$a" "$b" | sort -V | head -1)" = "$a" ]
}
