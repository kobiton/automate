#!/bin/bash
# Claude Code PreToolUse hook for the Bash tool: refuses `kobiton ... session create`
# without --hide, or at log level trace. Without that flag the CLI prints the session
# token, and at trace it prints the response that carries it; either would land in
# the conversation. A log level passes only when it reads as off, error, warn, info
# or debug: the CLI takes any text as the level, and other text can turn trace on.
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
# word is `session`, the next subcommand word is `create`, it has no help flag, and
# it has no --hide or sets a log level other than those five. A kobiton inside
# another program's arguments (bash -c "...", xargs) or behind a variable is not seen.
#
# Bash builtins only: it starts no other program and writes no file (no here-string,
# which bash 3.2 keeps in a temporary file). Every step over the whole text is one
# pass, because bash 3.2 (macOS) takes seconds to replace many matches in a long string.

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *kobiton*) ;; *) exit 0 ;; esac

# refuse <reason, with no quote or backslash in it>
refuse() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$1"
  exit 0
}
NEEDS_HIDE='kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create.'
NO_TRACE='kobiton session create at log level trace prints the response that carries the session token into this conversation, with --hide too. Run the same command at log level off, error, warn, info or debug, or with no log level option.'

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

# safe_level <the log level as written>: 0 when it is off, error, warn, info or
# debug, in any case, with or without quotes around it.
safe_level() {
  local v=$1
  [ ${#v} -le 32 ] || return 1
  # Less what closes a substitution after the value
  while :; do
    case "$v" in *[\)\`\}]) v=${v%?} ;; *) break ;; esac
  done
  v=${v//[\"\']/}
  case "$v" in
    [Oo][Ff][Ff]|[Ee][Rr][Rr][Oo][Rr]|[Ww][Aa][Rr][Nn]|[Ii][Nn][Ff][Oo]|[Dd][Ee][Bb][Uu][Gg]) return 0 ;;
  esac
  return 1
}

# check_args <the words after kobiton>: refuses `session create` without --hide or
# at a log level that is not safe. The command is the first word that names one, so
# a value this script does not know (a new flag's, a `$(...)` in several words) is
# passed over.
check_args() {
  local w command="" sub="" hide="" help="" loud="" skip=""
  for w in "$@"; do
    # Less a quote before the word
    w=${w#[\"\']}
    if [ "$skip" = level ]; then
      safe_level "$w" || loud=1
      skip=""
      continue
    fi
    # The log level written in one word: --log-level=<v>, -l=<v>, -l<v>
    case "$w" in
      --log-level=*) safe_level "${w#--log-level=}" || loud=1; continue ;;
      -l=*) safe_level "${w#-l=}" || loud=1; continue ;;
      -l?*) safe_level "${w#-l}" || loud=1; continue ;;
    esac
    # Less a quote or the end of a substitution after the word
    w=${w%%[\"\'\)\`\}]*}
    if [ -n "$skip" ]; then
      skip=""
      continue
    fi
    case "$w" in
      --hide) hide=1 ;;
      --help|-h) help=1 ;;
      # Flags that take a value in the next word
      -l|--log-level) skip=level ;;
      -a|-u|-p|-s|-t|--session-token|--udid|--portal|--username|--api-key|--deviceconnect|--session-id|--timeout|--capture) skip=1 ;;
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
  [ "$command" = session ] && [ "$sub" = create ] && [ -z "$help" ] || return 0
  [ -n "$hide" ] || refuse "$NEEDS_HIDE"
  [ -z "$loud" ] || refuse "$NO_TRACE"
  return 0
}

# check_line <one line of the command>: refuses when one of its simple commands is a
# `kobiton session create` without --hide.
check_line() {
  case "$1" in *kobiton*) ;; *) return 0 ;; esac
  local commands simple w opened start
  set -f
  IFS=';&|'
  # shellcheck disable=SC2206
  commands=($1)
  IFS=$' \t\n'
  set +f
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
set -f
IFS='\'
# shellcheck disable=SC2206
pieces=($rest)
IFS=$' \t\n'
set +f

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
      n)
        case "$line" in
          *\\\\) check_line "$line"; line="" ;;
          # A backslash that ends the line: the command goes on in the next line,
          # unless the line is a comment, which ends at the newline
          *\\)
            case "${line#"${line%%[!	 ]*}"}" in
              \#*) line="" ;;
              *) line="${line%\\} " ;;
            esac
            ;;
          *) check_line "$line"; line="" ;;
        esac
        ;;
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
