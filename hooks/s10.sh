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
        *$IN_COMMAND*|*[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) ;;
        *) continue ;;
      esac
    fi
    read_piece
  done
  COMMENT=""
}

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
        case "$line" in *$IN_SUBST*) ;; *) continue ;; esac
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
