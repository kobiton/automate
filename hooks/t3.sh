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
check_text() { :; }
check_powershell() { :; }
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
exit 0
