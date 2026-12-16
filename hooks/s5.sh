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
d=0
o=0
M[0]=c
W[0]=""
CW[0]=""
IW[0]=""
RD[0]=""
SQ=""
ESC=""
COMMENT=""
HD_COUNT=0
HD_CODE=""
IN_FOLDER=""
CMD=""

push() {
  d=$((d + 1))
  M[d]=$1
  W[d]=""
  CW[d]=""
  IW[d]=""
  RD[d]=""
  o=$d
  [ "$1" != q ] || o=$((d - 1))
}

pop() {
  d=$((d - 1))
  o=$d
  [ "${M[d]}" != q ] || o=$((d - 1))
}

endword() {
  if [ -n "${IW[o]}" ]; then
    W[o]="${W[o]}${CW[o]}$SEP"
    CW[o]=""
    IW[o]=""
  fi
  RD[o]=""
}

endcmd() {
  local words
  endword
  if [ -n "${W[o]}" ]; then
    # After a cd into the folder (1), with a here-document open (1-9), or with kobiton in
    # a word (0, then the words)
    case "$IN_FOLDER$HD_COUNT${W[o]}" in
      1*|0*[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*|[1-9]*)
        set -f
        IFS=$SEP
        # shellcheck disable=SC2206
        words=(${W[o]})
        IFS=" $TAB$NL"
        set +f
        check_simple "${words[@]}"
        check_files "${words[@]}"
        ;;
    esac
  fi
  W[o]=""
}

# add_words: adds text with a space or a tab in it, read outside quotes, to the words. A
# space or a tab ends a word, unless the word is a redirection still waiting for its file
add_words() {
  local lead="" trail="" parts count i
  case "$text" in [\ \	]*) lead=1 ;; esac
  case "$text" in *[\ \	]) trail=1 ;; esac
  set -f
  IFS=" $TAB"
  # shellcheck disable=SC2206
  parts=($text)
  IFS=" $TAB$NL"
  set +f
  count=${#parts[@]}
  if [ $count -eq 0 ]; then
    [ -n "${RD[o]}" ] || endword
    return
  fi
  [ -z "$lead" ] || [ -n "${RD[o]}" ] || endword
  CW[o]="${CW[o]}${parts[0]}"
  IW[o]=1
  RD[o]=""
  i=1
  while [ $i -lt $count ]; do
    endword
    CW[o]=${parts[i]}
    IW[o]=1
    i=$((i + 1))
  done
  [ -z "$trail" ] || endword
}

# read_heredoc: after the here-document operator, takes the - and the delimiter word,
# whose body is read at the end of the line. A quote or a backslash in the word quotes the body
read_heredoc() {
  local dash="" delim quoted=""
  case "$rest" in -*) dash=1; rest=${rest:1} ;; esac
  rest=${rest#"${rest%%[! 	]*}"}
  case "$rest" in
    "$QUOTE"*)
      rest=${rest:1}
      delim=${rest%%"$QUOTE"*}
      rest=${rest:$((${#delim} + 1))}
      quoted=1
      ;;
    \"*)
      rest=${rest:1}
      delim=${rest%%\"*}
      rest=${rest:$((${#delim} + 1))}
      quoted=1
      ;;
    *)
      case "$rest" in \\*) quoted=1; rest=${rest:1} ;; esac
      delim=${rest%%[	 \&\|\(\)\<\>]*}
      rest=${rest:${#delim}}
      case "$delim" in *$QUOTE_CLASS*) quoted=1; delim=${delim//$QUOTE_CLASS/} ;; esac
      ;;
  esac
  HD_DASH[HD_COUNT]=$dash
  HD_DELIM[HD_COUNT]=$delim
  HD_QUOTED[HD_COUNT]=$quoted
  HD_COUNT=$((HD_COUNT + 1))
}

# skip_arith: past (( or $((, skips to the )) that closes it
skip_arith() {
  case "$rest" in
    *'))'*) rest=${rest#*'))'} ;;
    *) rest="" ;;
  esac
}

# The characters a level reads as syntax. Levels: c the command, s $( ), r <( ) and >( ),
# p ( ), b backticks, q double quotes, h the body of a here-document whose delimiter is
# not quoted, which bash reads as double-quoted text with no closing quote
IN_COMMAND='[<>&|()#"\\$'"$QUOTE$BACKTICK]"
IN_QUOTES='["\\$'"$BACKTICK]"
IN_BODY='[\\$'"$BACKTICK]"
# A $ or a backtick: a substitution may start there
IN_SUBST="[\$$BACKTICK]"

# read_piece: reads rest, a piece of a line with no ; in it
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

exit 0
