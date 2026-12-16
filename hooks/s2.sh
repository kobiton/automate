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
# squeeze <path>: the path in SQUEEZED, with / for each \ and one / for each // and /./
squeeze() {
  SQUEEZED=${1//\\//}
  while :; do
    case "$SQUEEZED" in
      *//*) SQUEEZED=${SQUEEZED//\/\///} ;;
      */./*) SQUEEZED=${SQUEEZED//\/.\///} ;;
      *) return 0 ;;
    esac
  done
}

# file_word <word>: the word names one of the files, or holds a wildcard or a brace right
# inside a .kobiton/ that a path leads to (~/.kobiton/*: a bare .kobiton/ is the skills'
# folder in the workspace)
file_word() {
  local tail
  squeeze "$1"
  case "$SQUEEZED" in
    *.kobiton/.credentials*|*.kobiton/.setup-pending*|*.kobiton/.session*) return 0 ;;
    */.kobiton/*)
      tail=${SQUEEZED##*.[Kk][Oo][Bb][Ii][Tt][Oo][Nn]/}
      case "$tail" in */*) ;; *[\*\?\[\{]*) return 0 ;; esac
      ;;
  esac
  return 1
}

# is_folder <word>: the word is a .kobiton folder that a path leads to
is_folder() {
  squeeze "$1"
  case "$SQUEEZED" in */.kobiton|*/.kobiton/|*/.kobiton/.) return 0 ;; esac
  return 1
}

exit 0
