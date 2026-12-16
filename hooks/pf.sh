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
read_piece() {
  local n c kind
  while [ -n "$rest" ]; do
    if [ "$SQ" = a ]; then
      # ANSI-C quoting, where a backslash escapes the next character, a quote included
      text=${rest%%$ANSI_CLASS*}
      CW[o]="${CW[o]}$text"
      rest=${rest:${#text}}
      case "$rest" in
        '') return ;;
        "$QUOTE"*) rest=${rest:1}; SQ="" ;;
        *) CW[o]="${CW[o]}${rest:1:1}"; rest=${rest:2} ;;
      esac
      continue
    fi
    if [ -n "$SQ" ]; then
      case "$rest" in
        *"$QUOTE"*)
          text=${rest%%"$QUOTE"*}
          CW[o]="${CW[o]}$text"
          rest=${rest:$((${#text} + 1))}
          SQ=""
          continue
          ;;
        *)
          CW[o]="${CW[o]}$rest"
          return
          ;;
      esac
    fi
    case "${M[d]}" in
      q) text=${rest%%$IN_QUOTES*} ;;
      h) text=${rest%%$IN_BODY*} ;;
      *) text=${rest%%$IN_COMMAND*} ;;
    esac
    n=${#text}
    if [ $n -gt 0 ]; then
      case "${M[d]}:$text" in
        [cspbr]:*[\ \	]*) add_words ;;
        *)
          CW[o]="${CW[o]}$text"
          IW[o]=1
          RD[o]=""
          ;;
      esac
    fi
    c=${rest:$n:1}
    [ -n "$c" ] || return
    rest=${rest:$((n + 1))}

    if [ "${M[d]}" = q ] || [ "${M[d]}" = h ]; then
      case "$c" in
        \") pop ;;
        \\)
          case "${rest:0:1}" in
            '') ESC=q ;;
            '$'|"$BACKTICK"|'"'|"\\") CW[o]="${CW[o]}${rest:0:1}"; rest=${rest:1} ;;
            *) CW[o]="${CW[o]}\\" ;;
          esac
          ;;
        \$)
          case "$rest" in
            '(('*) CW[o]="${CW[o]}\$()"; skip_arith ;;
            '('*) rest=${rest:1}; push s ;;
            *) CW[o]="${CW[o]}\$" ;;
          esac
          ;;
        "$BACKTICK") push b ;;
      esac
      continue
    fi

    case "$c" in
      \|)
        endcmd
        ;;
      \&)
        if [ -n "${RD[o]}" ]; then
          # >&2, 2>&1
          CW[o]="${CW[o]}&"
          IW[o]=1
        elif [ "${rest:0:1}" = '>' ]; then
          # &> file
          endword
          CW[o]="&"
          IW[o]=1
          RD[o]=1
        else
          endcmd
        fi
        ;;
      \<|\>)
        if [ "$c" = '<' ] && [ "${rest:0:1}" = '<' ]; then
          if [ "${rest:1:1}" = '<' ]; then
            # A here-string redirects like one <
            rest=${rest:2}
          else
            # A here-document
            endword
            rest=${rest:1}
            read_heredoc
            continue
          fi
        fi
        # A word of digits or & before it names what is redirected; any other ends here
        case "${RD[o]}:${CW[o]}" in
          1:*|:|:\&|:[0-9]|:[0-9][0-9]) ;;
          *) endword ;;
        esac
        CW[o]="${CW[o]}$c"
        IW[o]=1
        RD[o]=1
        ;;
      \()
        if [ -n "${RD[o]}" ]; then
          push r
        else
          case "$rest" in
            '('*) skip_arith ;;
            *) endword; push p ;;
          esac
        fi
        ;;
      \))
        kind=${M[d]}
        endcmd
        case "$kind" in
          s|r)
            pop
            CW[o]="${CW[o]}\$()"
            IW[o]=1
            RD[o]=""
            ;;
          # A command starts after a subshell, and a function's body after its ()
          p)
            pop
            endcmd
            ;;
        esac
        ;;
      "$BACKTICK")
        if [ "${M[d]}" = b ]; then
          endcmd
          pop
          CW[o]="${CW[o]}\$()"
          IW[o]=1
          RD[o]=""
        else
          push b
        fi
        ;;
      \")
        IW[o]=1
        RD[o]=""
        push q
        ;;
      "$QUOTE")
        IW[o]=1
        RD[o]=""
        SQ=1
        ;;
      \\)
        case "${rest:0:1}" in
          '') ESC=c ;;
          *)
            CW[o]="${CW[o]}${rest:0:1}"
            IW[o]=1
            RD[o]=""
            rest=${rest:1}
            ;;
        esac
        ;;
      \$)
        case "$rest" in
          '(('*) CW[o]="${CW[o]}\$()"; IW[o]=1; RD[o]=""; skip_arith ;;
          '('*) rest=${rest:1}; push s ;;
          "$QUOTE"*) rest=${rest:1}; IW[o]=1; RD[o]=""; SQ=a ;;
          *) CW[o]="${CW[o]}\$"; IW[o]=1; RD[o]="" ;;
        esac
        ;;
      \#)
        if [ -z "${IW[o]}" ]; then
          COMMENT=1
          return
        fi
        CW[o]="${CW[o]}#"
        RD[o]=""
        ;;
    esac
  done
}

# path_value <name>: the tool_input field <name>, a JSON string, in value, with / for each
# \\ and \/ and with no /./
exit 0
