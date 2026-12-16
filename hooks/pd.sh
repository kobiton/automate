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
exit 0
