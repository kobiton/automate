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
# PowerShell commands: one level per ( ), $( ), @( ), { } and @{ }, in pd. PW holds a
# level's words (each ended by SEP), PC the word being read, PI that a word is open and
# PQ that the level reads double-quoted text. PS_SQ: inside single quotes. PS_JOIN: a
# backtick ended the piece read, outside quotes. PS_COMMENT: the rest of the line is a
# comment
PS_SYNTAX='[ ;|&#@(){}"$'"$QUOTE$BACKTICK$TAB$NL]"
PS_IN_QUOTES='["$'"$BACKTICK]"

ps_push() {
  pd=$((pd + 1))
  PW[pd]=""
  PC[pd]=""
  PI[pd]=""
  PQ[pd]=""
}

ps_endword() {
  if [ -n "${PI[pd]}" ]; then
    PW[pd]="${PW[pd]}${PC[pd]}$SEP"
    PC[pd]=""
    PI[pd]=""
  fi
}

# ps_endcmd: checks the command the level read, past an assignment ($x = kobiton ...)
ps_endcmd() {
  local words count i=0 w
  ps_endword
  [ -n "${PW[pd]}" ] || return 0
  set -f
  IFS=$SEP
  # shellcheck disable=SC2206
  words=(${PW[pd]})
  IFS=" $TAB$NL"
  set +f
  PW[pd]=""
  count=${#words[@]}
  w=${words[0]}
  case "$w" in
    '$'*=*)
      words[0]=${w#*=}
      [ -n "${words[0]}" ] || i=1
      ;;
    '$'*) case "${words[1]}" in *=) i=2 ;; esac ;;
  esac
  [ $i -lt $count ] || return 0
  ! is_kobiton "${words[i]}" || check_args "${words[@]:$((i + 1))}"
}

exit 0
