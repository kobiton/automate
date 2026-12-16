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
i=0
while [ $i -lt $LINE_COUNT ]; do
  line=${LINES[i]}
  i=$((i + 1))
  read_line
  # The newline at the end of the line
  if [ -n "$ESC" ]; then
    # A backslash that ends a line: the command goes on in the next line
    ESC=""
  elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
    CW[o]="${CW[o]}$NL"
  else
    endcmd
    read_bodies
  fi
done

# The end of the command closes every level still open
while [ $d -gt 0 ]; do
  [ "${M[d]}" = q ] || endcmd
  pop
done
endcmd
exit 0
exit 0
