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
LBRACE='{'
RBRACE='}'
# ps_piece <piece>: reads a piece of a line with no ; in it
ps_piece() {
  local rest=$1 text c
  while [ -n "$rest" ]; do
    if [ -n "$PS_SQ" ]; then
      case "$rest" in
        *"$QUOTE"*)
          text=${rest%%"$QUOTE"*}
          PC[pd]="${PC[pd]}$text"
          rest=${rest:$((${#text} + 1))}
          # Two single quotes inside single quotes are one
          if [ "${rest:0:1}" = "$QUOTE" ]; then
            PC[pd]="${PC[pd]}$QUOTE"
            rest=${rest:1}
          else
            PS_SQ=""
          fi
          ;;
        *)
          PC[pd]="${PC[pd]}$rest"
          return 0
          ;;
      esac
      continue
    fi
    if [ -n "${PQ[pd]}" ]; then
      text=${rest%%$PS_IN_QUOTES*}
      PC[pd]="${PC[pd]}$text"
      rest=${rest:${#text}}
      c=${rest:0:1}
      rest=${rest:1}
      case "$c" in
        '"')
          # Two double quotes inside double quotes are one
          if [ "${rest:0:1}" = '"' ]; then
            PC[pd]="${PC[pd]}\""
            rest=${rest:1}
          else
            PQ[pd]=""
          fi
          ;;
        '$')
          if [ "${rest:0:1}" = '(' ]; then
            rest=${rest:1}
            ps_push
          else
            PC[pd]="${PC[pd]}\$"
          fi
          ;;
        *)
          # A backtick escapes the next character
          PC[pd]="${PC[pd]}${rest:0:1}"
          rest=${rest:1}
          ;;
      esac
      continue
    fi
    text=${rest%%$PS_SYNTAX*}
    if [ -n "$text" ]; then
      PC[pd]="${PC[pd]}$text"
      PI[pd]=1
    fi
    rest=${rest:${#text}}
    c=${rest:0:1}
    [ -n "$c" ] || return 0
    rest=${rest:1}
    case "$c" in
      ' '|"$TAB") ps_endword ;;
      '|') ps_endcmd ;;
      '&')
        # 2>&1; the call operator at the start of a command; && and a job mark end one
        case "${PC[pd]}" in
          *'>') PC[pd]="${PC[pd]}&" ;;
          *) [ -z "${PW[pd]}${PI[pd]}" ] || ps_endcmd ;;
        esac
        ;;
      "$QUOTE")
        PS_SQ=1
        PI[pd]=1
        ;;
      '"')
        PQ[pd]=1
        PI[pd]=1
        ;;
      "$BACKTICK")
        # A backtick escapes the next character, a ; or the end of the line included
        if [ -z "$rest" ]; then
          PS_JOIN=1
        else
          PC[pd]="${PC[pd]}${rest:0:1}"
          PI[pd]=1
          rest=${rest:1}
        fi
        ;;
      '#')
        if [ -z "${PI[pd]}" ]; then
          PS_COMMENT=1
          return 0
        fi
        PC[pd]="${PC[pd]}#"
        ;;
      '$'|'@')
        if [ "${rest:0:1}" = "(" ]; then
          rest=${rest:1}
          PC[pd]="${PC[pd]}()"
          PI[pd]=1
          ps_push
        elif [ "${rest:0:1}" = "$LBRACE" ]; then
          if [ "$c" = "@" ]; then
            rest=${rest:1}
            PC[pd]="${PC[pd]}()"
            PI[pd]=1
            ps_push
          else
            # A variable name in braces
            text=${rest%%"$RBRACE"*}
            PC[pd]="${PC[pd]}$c$text"
            PI[pd]=1
            rest=${rest:$((${#text} + 1))}
          fi
        else
          PC[pd]="${PC[pd]}$c"
          PI[pd]=1
        fi
        ;;
      '('|'{')
        PC[pd]="${PC[pd]}()"
        PI[pd]=1
        ps_push
        ;;
      ')'|'}')
        ps_endcmd
        [ $pd -eq 0 ] || pd=$((pd - 1))
        ;;
    esac
  done
}

exit 0
