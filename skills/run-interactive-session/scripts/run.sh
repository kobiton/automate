#!/bin/bash
# Runs the installed kobiton CLI with the user's Kobiton credentials and the
# AI tool name in its environment, and enforces --hide on `session create`.
# Usage: bash <plugin-root>/skills/run-interactive-session/scripts/run.sh [kobiton-cli args...]

set -euo pipefail

# --- Helper: trim leading and trailing whitespace (pure bash) ---
trim() { local v="$1"; v="${v#"${v%%[![:space:]]*}"}"; v="${v%"${v##*[![:space:]]}"}"; printf '%s' "$v"; }

# Resolve symlinks so SCRIPT_DIR points to the real location, not the symlink
SOURCE="$0"
while [ -L "$SOURCE" ]; do
  DIR="$(cd "$(dirname "$SOURCE")" && pwd)"
  SOURCE="$(readlink "$SOURCE")"
  [[ "$SOURCE" != /* ]] && SOURCE="$DIR/$SOURCE"
done
SCRIPT_DIR="$(cd "$(dirname "$SOURCE")" && pwd)"
SKILL_DIR="$SCRIPT_DIR/.."
PROJECT_ROOT="$SKILL_DIR/../.."

# shellcheck source=cli-lib.sh
. "$SCRIPT_DIR/cli-lib.sh"
INSTALL_PAGE="$KOBITON_CLI_INSTALL_PAGE"

# --- 1. Find the installed CLI (see cli-lib.sh for where it is looked up) ---
# A kobiton on PATH that leads back here would exec this wrapper forever.
if [ -n "${KOBITON_PLUGIN_WRAPPER:-}" ]; then
  echo "Error: a kobiton on PATH runs this plugin's wrapper again instead of the kobiton CLI. Remove it, then install the CLI: $INSTALL_PAGE" >&2
  exit 127
fi
export KOBITON_PLUGIN_WRAPPER=1
BINARY="$(find_kobiton "$SCRIPT_DIR")"
if [ -z "$BINARY" ] || [ ! -x "$BINARY" ]; then
  echo "Error: the kobiton CLI is not installed (no kobiton on PATH or in ~/.local/bin). Install it: $INSTALL_PAGE" >&2
  exit 127
fi
case "${BINARY##*/}" in
  kobiton|kobiton.exe) ;;
  *) echo "Error: $BINARY is not named kobiton. Install the kobiton CLI: $INSTALL_PAGE" >&2; exit 127 ;;
esac
# The CLI runs by its name, from the folder it was found in
PATH="${BINARY%/*}${PATH:+:$PATH}"
export PATH

# --- 2. Load credentials from ~/.kobiton/.credentials (INI profile format) ---
CRED_FILE="$HOME/.kobiton/.credentials"
if [ -z "${KOBITON_USER:-}" ] && [ -f "$CRED_FILE" ]; then
  PROFILE="${KOBITON_PROFILE:-default}"
  IN_PROFILE=false
  FOUND_PROFILE=false
  while IFS= read -r line || [ -n "$line" ]; do
    # Strip trailing whitespace from the raw line
    line="$(trim "$line")"
    # Skip blank lines and comments
    [[ -z "$line" || "$line" == \#* ]] && continue
    # Section header
    if [[ "$line" == \[*\] ]]; then
      section="${line#[}"
      section="${section%]}"
      section="$(trim "$section")"
      if [ "$section" = "$PROFILE" ]; then
        IN_PROFILE=true
        FOUND_PROFILE=true
      else
        # If we were in our profile, we've passed it — stop
        $IN_PROFILE && break
        IN_PROFILE=false
      fi
      continue
    fi
    # Key=Value inside our profile
    if $IN_PROFILE; then
      key="$(trim "${line%%=*}")"
      value="$(trim "${line#*=}")"
      case "$key" in
        KOBITON_USER)   KOBITON_USER="$value" ;;
        KOBITON_API_KEY) KOBITON_API_KEY="$value" ;;
        KOBITON_PORTAL)  KOBITON_PORTAL="$value" ;;
      esac
    fi
  done < "$CRED_FILE"

  if ! $FOUND_PROFILE; then
    echo "Error: Profile [$PROFILE] not found in $CRED_FILE" >&2
    exit 1
  fi

  export KOBITON_USER KOBITON_API_KEY
  [ -n "${KOBITON_PORTAL:-}" ] && export KOBITON_PORTAL
fi

# --- 3. Auto-derive portal URL from .mcp.json (fallback if not in credentials) ---
if [ -z "${KOBITON_PORTAL:-}" ]; then
  MCP_FILE="$PROJECT_ROOT/.mcp.json"
  if [ -f "$MCP_FILE" ]; then
    # The first "url" value in the file: the kobiton server's
    MCP_URL="$(sed -n 's/.*"url"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$MCP_FILE")"
    MCP_URL="${MCP_URL%%$'\n'*}"
    if [ -n "$MCP_URL" ]; then
      export KOBITON_PORTAL="${MCP_URL%/mcp}"
    fi
  fi
fi

# --- 4. Validate minimum requirements ---
MISSING=()
[ -z "${KOBITON_PORTAL:-}" ]  && MISSING+=("KOBITON_PORTAL")
[ -z "${KOBITON_USER:-}" ]    && MISSING+=("KOBITON_USER")
[ -z "${KOBITON_API_KEY:-}" ] && MISSING+=("KOBITON_API_KEY")
if [ ${#MISSING[@]} -gt 0 ]; then
  echo "Error: Missing ${MISSING[*]}." >&2
  echo "Run /automate:doctor to diagnose, or /automate:setup to fetch fresh credentials." >&2
  exit 1
fi

# --- 5. KOB-52724: declare the AI workspace identity so kobiton-cli's
#       resolve_ai_tool_name() includes it in the POST /v2/sessions body.
#
#       Every host the plugin supports (Claude Code, Copilot CLI, Gemini
#       CLI, Codex CLI, …) runs this wrapper, not just Claude Code. We MUST
#       NOT hard-default to "Claude" or we mis-attribute every non-Claude
#       caller's session.
#
#       Priority (mirrors kobiton-cli's resolve_ai_tool_name() in the k
#       repo — keep these in lock-step):
#         1. KOBITON_AI_TOOL_NAME already exported by the caller — pass
#            through unchanged.
#         2. CLAUDECODE=1     → "Claude"  (Anthropic Claude Code; set on
#            every spawned subprocess).
#         3. COPILOT_CLI=1    → "Copilot" (GitHub Copilot CLI; verified
#            by inspecting the bundled binary's subprocess env-builder;
#            analog of CLAUDECODE=1).
#         4. GEMINI_CLI=1     → "Gemini"  (speculative — Google's
#            `@google/gemini-cli` v0.x does NOT set this on spawned
#            subprocesses today. Kept as a forward-compat path + manual
#            opt-in. The install-path fallback below is the actual
#            mechanism that catches Gemini today.)
#         5. CODEX_THREAD_ID  → "Codex"   (OpenAI Codex CLI; verified
#            in the @openai/codex native binary — set per-invocation
#            during an active Codex thread.) Also accepts CODEX_CLI=1
#            for convention parity.
#         6. Install-path fallback — when no env-var marker fires, infer
#            the host from THIS script's resolved install location:
#                ~/.claude/plugins/...        → Claude Code
#                ~/.copilot/installed-plugins → Copilot CLI
#                ~/.gemini/extensions/...     → Gemini CLI
#                ~/.codex/...                 → Codex CLI (path TBD)
#            Each AI host installs the plugin under its own directory,
#            so $SCRIPT_DIR (symlink-resolved earlier in this script)
#            reflects which install the caller went through. Rescues
#            Gemini CLI today and is robust to future AI hosts that
#            don't expose a clean subprocess env marker.
#         7. Still nothing — leave unset and let kobiton-cli's own
#            resolve_ai_tool_name() fall through to None (session row's
#            aiToolName ends up null). Better than guessing.
if [ -z "${KOBITON_AI_TOOL_NAME:-}" ]; then
  if [ "${CLAUDECODE:-}" = "1" ]; then
    export KOBITON_AI_TOOL_NAME=Claude
  elif [ "${COPILOT_CLI:-}" = "1" ]; then
    export KOBITON_AI_TOOL_NAME=Copilot
  elif [ "${GEMINI_CLI:-}" = "1" ]; then
    export KOBITON_AI_TOOL_NAME=Gemini
  elif [ "${CODEX_CLI:-}" = "1" ] || [ -n "${CODEX_THREAD_ID:-}" ]; then
    export KOBITON_AI_TOOL_NAME=Codex
  else
    case "$SCRIPT_DIR" in
      */.gemini/extensions/*)         export KOBITON_AI_TOOL_NAME=Gemini ;;
      */.copilot/installed-plugins/*) export KOBITON_AI_TOOL_NAME=Copilot ;;
      */.claude/plugins/*)            export KOBITON_AI_TOOL_NAME=Claude ;;
      */.codex/*)                     export KOBITON_AI_TOOL_NAME=Codex ;;
    esac
  fi
fi

# --- 6. Enforce --hide on `session create` -----------------------------------
# Without --hide the CLI prints the session bearer token, which would land in
# the agent transcript, so the wrapper adds the flag instead of trusting the
# agent to, and refuses when the installed CLI does not know it.
# Global flags may sit before or after the command (`session -u <udid> create`).
# The values of the CLI's global flags are skipped; the command is the first word
# that names one of the CLI's commands, and `create` anywhere after `session`
# counts.
POSITIONAL=()
skip=""
for a in "$@"; do
  if [ -n "$skip" ]; then skip=""; continue; fi
  case "$a" in
    -a|-u|-p|-s|-l|--session-token|--udid|--portal|--session-id|--log-level) skip=1 ;;
    -*) ;;
    *) POSITIONAL+=("$a") ;;
  esac
done
IS_CREATE=""
COMMAND=""
for a in ${POSITIONAL[@]+"${POSITIONAL[@]}"}; do
  if [ -z "$COMMAND" ]; then
    case "$a" in
      app|file|device|organization|org|reservation|session|test|webdriver|wd|long-help) COMMAND="$a" ;;
    esac
  elif [ "$COMMAND" = "session" ] && [ "$a" = "create" ]; then
    IS_CREATE=1
  fi
done
if [ -n "$IS_CREATE" ]; then
  HAS_HIDE=""
  for a in "$@"; do [ "$a" = "--hide" ] && HAS_HIDE=1; done
  if ! kobiton session create --help 2>/dev/null | grep -q -- '--hide'; then
    echo "Error: refusing to run 'session create' - the installed kobiton CLI ($BINARY) does not support --hide, so it would print the session bearer token." >&2
    echo "Update it ($INSTALL_PAGE), then retry." >&2
    exit 1
  fi
  [ -z "$HAS_HIDE" ] && set -- "$@" --hide
fi

# --- 7. Run the CLI (JWT at ~/.kobiton/.session is loaded by CLI itself) ---
exec kobiton "$@"
