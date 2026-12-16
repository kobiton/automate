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

# read_piece: reads rest, a piece of a line with no ; in it
exit 0
