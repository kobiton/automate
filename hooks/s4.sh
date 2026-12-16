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
# check_text <text>: refuses text that names .kobiton with one of the files (a name that
# no letter, digit or _ comes before: requests.Session names none), a wildcard right
# inside it, or -Recurse; for PowerShell commands and here-documents run as code. A
# Kobiton host name (api.kobiton.com) is no folder
check_text() {
  local t=${1//.[Kk][Oo][Bb][Ii][Tt][Oo][Nn].[A-Za-z0-9]/ } w
  shopt -s nocasematch
  case "$t" in
    *.kobiton*)
      case "$t" in
        .credentials*|.setup-pending*|.session*|*-recurse*) refuse "$NO_FILE" ;;
        *[!A-Za-z0-9_].credentials*|*[!A-Za-z0-9_].setup-pending*|*[!A-Za-z0-9_].session*) refuse "$NO_FILE" ;;
      esac
      set -f
      IFS=" (),;|\"$QUOTE$TAB$NL"
      for w in $t; do
        ! file_word "$w" || refuse "$NO_FILE"
      done
      IFS=" $TAB$NL"
      set +f
      ;;
  esac
  shopt -u nocasematch
}

# The reader keeps one level per open $( ), ( ), backtick or double quote, in d. M holds a
# level's kind: c (the command), s ($( )), p (( ) of a subshell or a function), r (<( ) or
# >( )), b (backtick) or q (double quote). The
# words of a command level: W (done, each ended by SEP), CW (the one being read), IW
# (a word is open, set by "" too) and RD (it ends in a redirection, so a space keeps it
# open for the file). o is the command level that a character read now belongs to.
# SQ: inside single quotes. ESC: a backslash ended the piece read, outside quotes (c) or
# inside double quotes (q). COMMENT: the rest of the line is a comment.
exit 0
