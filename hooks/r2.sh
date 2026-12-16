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
# read_bodies: reads the bodies of the here-documents the line opened. A body is code when
# an interpreter or a shell reads it; bash runs the substitutions in a body whose delimiter
# is not quoted
read_bodies() {
  local k=0 hd
  while [ $k -lt $HD_COUNT ]; do
    hd=""
    if [ -z "${HD_QUOTED[k]}" ]; then
      push h
      hd=$d
    fi
    while [ $i -lt $LINE_COUNT ]; do
      line=${LINES[i]}
      i=$((i + 1))
      [ -z "${HD_DASH[k]}" ] || line=${line#"${line%%[!	]*}"}
      [ "$line" != "${HD_DELIM[k]}" ] || break
      [ -z "$HD_CODE" ] || check_text "$line"
      [ -n "$hd" ] || continue
      if [ $d -eq $hd ]; then
        case "$line" in *'$'*|*"$BACKTICK"*) ;; *) continue ;; esac
      fi
      read_line
      if [ -n "$ESC" ]; then
        ESC=""
      elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
        CW[o]="${CW[o]}$NL"
      elif [ $d -gt $hd ]; then
        endcmd
      fi
      CW[hd]=""
    done
    if [ -n "$hd" ]; then
      # The body's end closes what it left open
      while [ $d -ge $hd ]; do
        [ "${M[d]}" = q ] || [ "${M[d]}" = h ] || endcmd
        pop
      done
      SQ=""
      ESC=""
    fi
    k=$((k + 1))
  done
  HD_COUNT=0
  HD_CODE=""
}
exit 0
