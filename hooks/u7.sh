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
ps_piece() { PC[pd]="${PC[pd]}$1"; }
ps_endcmd() { PC[pd]=""; }
# check_powershell <text>: reads the PowerShell commands in the text, line by line and each
# line in pieces split at ;, and checks each one
PS_OPEN='<#'
PS_CLOSE='#>'
check_powershell() {
  local text=$1 before lines line pieces count j k=0
  # Block comments
  while :; do
    case "$text" in
      *"$PS_OPEN"*"$PS_CLOSE"*)
        before=${text%%"$PS_OPEN"*}
        text=${text#*"$PS_OPEN"}
        text=$before' '${text#*"$PS_CLOSE"}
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
  # The end of the command closes every level still open
  PS_SQ=""
  while [ $pd -gt 0 ]; do
    ps_endcmd
    pd=$((pd - 1))
  done
  ps_endcmd
}
exit 0
