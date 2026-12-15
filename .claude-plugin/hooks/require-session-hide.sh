#!/bin/bash
# Claude Code PreToolUse hook for the Bash tool: refuses `kobiton ... session create`
# without --hide. Without that flag the CLI prints the session token, which would
# land in the conversation.
#
# stdin:  the hook's JSON input.
# stdout: a deny decision, or nothing (the command runs).
# Exit 0 always: a command this script cannot read is allowed.
#
# It reads tool_input.command and looks at each simple command in it (split at
# ; & | and newlines, and where a subshell or command substitution opens). One is
# refused when its command word is kobiton (any path, or kobiton.exe), its first
# two subcommand words are `session create`, and it has no --hide and no help flag.
#
# Bash builtins only: it starts no other program. Every step is one pass over the
# text, because bash 3.2 (macOS) takes seconds to replace many matches in a long string.

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *kobiton*) ;; *) exit 0 ;; esac

refuse() {
  printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create."}}'
  exit 0
}

# check_line <one line of the command>: refuses when one of its simple commands is a
# `kobiton session create` without --hide.
check_line() {
  case "$1" in *kobiton*) ;; *) return 0 ;; esac
  local commands simple word w position other allowed skip
  IFS=';&|(`{' read -r -a commands <<< "$1"
  for simple in "${commands[@]}"; do
    case "$simple" in *kobiton*) ;; *) continue ;; esac
    set -f
    # shellcheck disable=SC2086
    set -- $simple
    set +f
    # Leading NAME=value assignments
    while [ $# -gt 0 ]; do
      case "$1" in [A-Za-z_]*=*) shift ;; *) break ;; esac
    done
    [ $# -gt 0 ] || continue
    word=${1#[\"\']}
    word=${word%[\"\']}
    word=${word##*/}
    word=${word##*\\}
    case "$word" in kobiton|kobiton.exe) ;; *) continue ;; esac
    shift

    position=0
    other=""
    allowed=""
    skip=""
    for w in "$@"; do
      if [ -n "$skip" ]; then skip=""; continue; fi
      case "$w" in
        --hide|--help|-h) allowed=1 ;;
        # Flags that take a value in the next word
        -a|-u|-p|-s|-l|-t|--session-token|--udid|--portal|--session-id|--log-level|--timeout|--capture) skip=1 ;;
        -*) ;;
        *)
          position=$((position + 1))
          case "$position:$w" in
            1:session|2:create) ;;
            1:help|2:help) allowed=1 ;;
            1:*|2:*) other=1 ;;
          esac
          ;;
      esac
    done
    if [ "$position" -ge 2 ] && [ -z "$other" ] && [ -z "$allowed" ]; then refuse; fi
  done
  return 0
}

# tool_input.command as JSON wrote it: the text after `"command":"`, escapes included.
head=${input%%\"command\":*}
[ "$head" != "$input" ] || exit 0
rest=${input:$((${#head} + 10))}
rest=${rest#"${rest%%[! ]*}"}
case "$rest" in \"*) rest=${rest:1} ;; *) exit 0 ;; esac

# Split at every backslash: each piece after the first starts with the character
# an escape names (n, ", t, ...); an empty piece is the first half of `\\`.
IFS='\' read -r -d '' -a pieces <<< "$rest" || true

line=""
first=1
after_backslash=""
for piece in "${pieces[@]}"; do
  if [ -n "$first" ]; then
    first=""
    text=$piece
  elif [ -n "$after_backslash" ]; then
    after_backslash=""
    text=$piece
  elif [ -z "$piece" ]; then
    line="$line\\"
    after_backslash=1
    continue
  else
    text=${piece:1}
    case "${piece:0:1}" in
      n) check_line "$line"; line="" ;;
      \") line="$line\"" ;;
      *) line="$line " ;;
    esac
  fi
  case "$text" in
    *\"*)
      # The quote that closes the JSON string
      line="$line${text%%\"*}"
      break
      ;;
  esac
  line="$line$text"
done
check_line "$line"
exit 0
