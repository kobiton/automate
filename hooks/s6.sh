#!/bin/bash
SEP=$'\x1f'
NL=$'\n'
TAB=$'\t'
QUOTE="'"
BACKTICK='`'
# Bracket patterns: a double quote, a single quote or a backslash; a backslash or a
# single quote
QUOTE_CLASS="[\"$QUOTE\\\\]"
ANSI_CLASS="[\\\\$QUOTE]"
IN_COMMAND='[<>&|()#"\\$'"$QUOTE$BACKTICK]"
IN_QUOTES='["\\$'"$BACKTICK]"
IN_BODY='[\\$'"$BACKTICK]"
# A $ or a backtick: a substitution may start there
IN_SUBST="[\$$BACKTICK]"
# path_value <name>: the tool_input field <name>, a JSON string, in value, with / for each
# \\ and \/ and with no // or /./
path_value() {
  local v=${input#*\"tool_input\"}
  value=""
  case "$v" in *\"$1\":*) ;; *) return ;; esac
  v=${v#*\"$1\":}
  v=${v#"${v%%[! ]*}"}
  case "$v" in \"*) v=${v:1} ;; *) return ;; esac
  v=${v%%\"*}
  v=${v//\\\\//}
  v=${v//\\\//\/}
  squeeze "$v"
  value=$SQUEEZED
}

tool=${input#*\"tool_name\":}
[ "$tool" != "$input" ] || exit 0
tool=${tool#"${tool%%[! ]*}"}
tool=${tool#\"}
tool=${tool%%\"*}
case "$tool" in
  Read|Grep)
    if [ "$tool" = Read ]; then path_value file_path; else path_value path; fi
    shopt -s nocasematch
    case "$value" in
      */.kobiton/.credentials|*/.kobiton/.setup-pending|*/.kobiton/.session) refuse "$NO_FILE" ;;
      .kobiton/.credentials|.kobiton/.setup-pending|.kobiton/.session) refuse "$NO_FILE" ;;
    esac
    [ "$tool" = Read ] || ! is_folder "$value" || refuse "$NO_FILE"
    exit 0
    ;;
  Bash|PowerShell) ;;
  *) exit 0 ;;
esac

# tool_input.command as JSON wrote it: the text after the command key, escapes included.
head=${input%%\"command\":*}
[ "$head" != "$input" ] || exit 0
rest=${input:$((${#head} + 10))}
rest=${rest#"${rest%%[! ]*}"}
case "$rest" in \"*) rest=${rest:1} ;; *) exit 0 ;; esac

# The command, unescaped, in LINES. Split at every backslash: a piece starts with the
# escaped character; an empty one is half of an escaped backslash
set -f
IFS="\\"
# shellcheck disable=SC2206
pieces=($rest)
IFS=" $TAB$NL"
set +f
LINE_COUNT=0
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
        LINES[LINE_COUNT]=$line
        LINE_COUNT=$((LINE_COUNT + 1))
        line=""
        ;;
      t) line="$line$TAB" ;;
      \") line="$line\"" ;;
      /) line="$line/" ;;
      # \r \b \f \uXXXX: a character the shell reads as no syntax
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
LINES[LINE_COUNT]=$line
LINE_COUNT=$((LINE_COUNT + 1))

exit 0
