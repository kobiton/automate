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
read_line() {
  local semis count j=0
  set -f
  IFS=';'
  # shellcheck disable=SC2206
  semis=($line)
  IFS=" $TAB$NL"
  set +f
  count=${#semis[@]}
  case "$line" in *\;) semis[count]=""; count=$((count + 1)) ;; esac
  while [ $j -lt $count ] && [ -z "$COMMENT" ]; do
    if [ $j -gt 0 ]; then
      # The ; between two pieces
      if [ "$ESC" = c ]; then
        CW[o]="${CW[o]};"
        IW[o]=1
      elif [ "$ESC" = q ]; then
        CW[o]="${CW[o]}\;"
      elif [ -n "$SQ" ] || [ "${M[d]}" = q ] || [ "${M[d]}" = h ]; then
        CW[o]="${CW[o]};"
      else
        endcmd
      fi
      ESC=""
    fi
    rest=${semis[j]}
    j=$((j + 1))
    # A piece with no syntax character and no kobiton, at the start of a command and
    # outside the folder, is a simple command that runs no kobiton and reads no file
    if [ $d -eq 0 ] && [ -z "$SQ$ESC${IW[0]}${W[0]}$IN_FOLDER" ]; then
      case "$rest" in
        *[\<\>\&\|\(\)\#\"\\\$]*|*"$QUOTE"*|*"$BACKTICK"*|*[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) ;;
        *) continue ;;
      esac
    fi
    read_piece
  done
  COMMENT=""
}
exit 0
