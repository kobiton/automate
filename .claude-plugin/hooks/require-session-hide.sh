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
# ; & | and newlines). A kobiton command is one whose command word is kobiton (any
# path, or kobiton.exe): at the start, after NAME=value words, after env, nohup,
# time, command, exec and timeout, after if, then, do and the like, and where a
# subshell or a command substitution opens. It is refused when its first command
# word is `session`, the next subcommand word is `create`, and it has no --hide and
# no help flag. A kobiton inside another program's arguments (bash -c "...", xargs)
# or behind a variable is not seen.
#
# Bash builtins only: it starts no other program. Every step over the whole text is
# one pass, because bash 3.2 (macOS) takes seconds to replace many matches in a
# long string.

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *kobiton*) ;; *) exit 0 ;; esac

refuse() {
  printf '%s\n' '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create."}}'
  exit 0
}

# is_kobiton <word>: the word, less its quotes and folders, is kobiton or kobiton.exe
is_kobiton() {
  local word=$1
  word=${word#[\"\']}
  word=${word%[\"\']}
  word=${word##*/}
  word=${word##*\\}
  case "$word" in kobiton|kobiton.exe) return 0 ;; esac
  return 1
}

# check_args <the words after kobiton>: refuses `session create` without --hide.
# The command is the first word that names one, so a value this script does not
# know (a new flag's, a `$(...)` in several words) is passed over.
check_args() {
  local w command="" sub="" allowed="" skip=""
  for w in "$@"; do
    if [ -n "$skip" ]; then skip=""; continue; fi
    # Less a quote before the word, and a quote or the end of a substitution after it
    w=${w#[\"\']}
    w=${w%%[\"\'\)\`\}]*}
    case "$w" in
      --hide|--help|-h) allowed=1 ;;
      # Flags that take a value in the next word
      -a|-u|-p|-s|-l|-t|--session-token|--udid|--portal|--username|--api-key|--session-id|--log-level|--timeout|--capture) skip=1 ;;
      -*) ;;
      *)
        if [ -z "$command" ]; then
          case "$w" in app|file|device|organization|reservation|session|test|webdriver|wd|help) command=$w ;; esac
        elif [ "$command" = session ] && [ -z "$sub" ]; then
          case "$w" in create|end|terminate|delete|ping|list-active|list|show|help) sub=$w ;; esac
        fi
        ;;
    esac
  done
  if [ "$command" = session ] && [ "$sub" = create ] && [ -z "$allowed" ]; then refuse; fi
  return 0
}

# check_line <one line of the command>: refuses when one of its simple commands is a
# `kobiton session create` without --hide.
check_line() {
  case "$1" in *kobiton*) ;; *) return 0 ;; esac
  local commands simple w opened start
  IFS=';&|' read -r -a commands <<< "$1"
  for simple in "${commands[@]}"; do
    case "$simple" in *kobiton*) ;; *) continue ;; esac
    set -f
    # shellcheck disable=SC2086
    set -- $simple
    set +f
    start=1
    while [ $# -gt 0 ]; do
      w=$1
      shift
      # A command also starts after `$(`, `(` or a backtick
      opened=${w##*[\(\`]}
      if [ "$opened" != "$w" ]; then
        start=1
        w=$opened
        [ -n "$w" ] || continue
      fi
      [ -n "$start" ] || continue
      case "$w" in
        # NAME=value words, and the words a command is run under
        [A-Za-z_]*=*|env|nohup|time|command|exec|if|then|else|elif|while|until|do|!|\{) continue ;;
        timeout|gtimeout)
          while [ $# -gt 0 ]; do
            case "$1" in
              -s|-k|--signal|--kill-after) shift; [ $# -eq 0 ] || shift ;;
              -*) shift ;;
              *) break ;;
            esac
          done
          # The duration
          [ $# -eq 0 ] || shift
          continue
          ;;
      esac
      start=""
      # A quoted path with spaces in it: the program's name is in the word that closes the quote
      case "$w" in
        \"*\"|\'*\') ;;
        \"*) while [ $# -gt 0 ]; do w=$1; shift; case "$w" in *\") break ;; esac; done ;;
        \'*) while [ $# -gt 0 ]; do w=$1; shift; case "$w" in *\') break ;; esac; done ;;
      esac
      if is_kobiton "$w"; then check_args "$@"; fi
    done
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
