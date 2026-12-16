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
LT="<"
GT=">"
HASH="#"
PS_OPEN=$LT$HASH
PS_CLOSE=$HASH$GT
# check_powershell <text>: reads the PowerShell commands in the text, line by line and each
# line in pieces split at ;, and checks each one
check_powershell() {
  local text=$1 head lines line pieces count j k=0
  # Block comments
  while :; do
    case "$text" in
      *"$PS_OPEN"*"$PS_CLOSE"*)
        head=${text%%"$PS_OPEN"*}
        text=${text#*"$PS_OPEN"}
        text="$head ${text#*"$PS_CLOSE"}"
        ;;
      *"$PS_OPEN"*)
        text=${text%%"$PS_OPEN"*}
        break
        ;;
      *) break ;;
    esac
  done
  pd=0
  PW[0]=""
  PC[0]=""
  PI[0]=""
  PQ[0]=""
  PS_SQ=""
  PS_JOIN=""
  PS_COMMENT=""
  set -f
  IFS=$NL
  # shellcheck disable=SC2206
  lines=($text)
  IFS=" $TAB$NL"
  set +f
  while [ $k -lt ${#lines[@]} ]; do
    line=${lines[k]}
    k=$((k + 1))
    set -f
    IFS=';'
    # shellcheck disable=SC2206
    pieces=($line)
    IFS=" $TAB$NL"
    set +f
    count=${#pieces[@]}
    case "$line" in *\;) pieces[count]=""; count=$((count + 1)) ;; esac
    j=0
    while [ $j -lt $count ] && [ -z "$PS_COMMENT" ]; do
      if [ $j -gt 0 ]; then
        # The ; between two pieces
        if [ -n "$PS_JOIN" ] || [ -n "$PS_SQ${PQ[pd]}" ]; then
          PC[pd]="${PC[pd]};"
          PI[pd]=1
          PS_JOIN=""
        else
          ps_endcmd
        fi
      fi
      ps_piece "${pieces[j]}"
      j=$((j + 1))
    done
    PS_COMMENT=""
    # The newline at the end of the line
    if [ -n "$PS_JOIN" ]; then
      PS_JOIN=""
    elif [ -n "$PS_SQ${PQ[pd]}" ]; then
      PC[pd]="${PC[pd]}$NL"
    else
      ps_endcmd
    fi
  done
  # The end of the command closes every level still open
  PS_SQ=""
  while [ $pd -gt 0 ]; do
    ps_endcmd
    pd=$((pd - 1))
  done
  ps_endcmd
}

if [ "$tool" = PowerShell ]; then
  text=""
  i=0
  while [ $i -lt $LINE_COUNT ]; do
    text="$text${LINES[i]}$NL"
    i=$((i + 1))
  done
  check_text "$text"
  case "$text" in *[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) check_powershell "$text" ;; esac
  exit 0
fi

# read_line: reads line, one line of the command, piece by piece
exit 0
