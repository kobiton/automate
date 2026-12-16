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
# check_files <words of one simple command>: refuses one that could read one of the files.
# CMD is its command word (check_simple). Sets IN_FOLDER after a cd into the folder, and
# HD_CODE when an interpreter or a shell reads this line's here-documents
check_files() {
  local w code="" folder="" named="" last="" name=${CMD##*/}
  name=${name##*\\}
  shopt -s nocasematch
  # Programs that print no file's contents
  case "$name" in
    ls|stat|test|\[|\[\[|chmod|rm)
      shopt -u nocasematch
      return 0
      ;;
  esac
  if is_code "$name"; then
    code=1
    [ $HD_COUNT -eq 0 ] || HD_CODE=1
  fi
  for w in "$@"; do
    # The word cd takes, past its redirections
    case "$w" in
      [\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*) ;;
      *) last=$w ;;
    esac
    case "$w" in
      *[[:space:]]*)
        if [ -z "$code" ]; then
          # Text with a space reads no file, unless it is a path with a space in a folder
          # name: its part after the last space is checked
          case "$w" in
            [/\~\$]*|[A-Za-z]:[/\\]*) w=${w##*[[:space:]]} ;;
            *) continue ;;
          esac
        fi
        ;;
    esac
    ! file_word "$w" || refuse "$NO_FILE"
    if is_folder "$w"; then
      folder=1
      continue
    fi
    if [ -z "$IN_FOLDER" ]; then
      case "$w" in .credentials*|.setup-pending*|.session*) named=1 ;; esac
      continue
    fi
    case "$w" in
      .|./) folder=1 ;;
      .credentials*|.setup-pending*|.session*|./.credentials*|./.setup-pending*|./.session*) refuse "$NO_FILE" ;;
      */*|*\\*) ;;
      *[\*\?\[]*) refuse "$NO_FILE" ;;
    esac
  done
  # The folder and a file's name apart: find ~/.kobiton -name .credentials
  [ -z "$folder" ] || [ -z "$named" ] || refuse "$NO_FILE"
  if [ -n "$folder" ]; then
    case "$name" in
      grep|egrep|fgrep|rg|ag|ack|tar|zip|7z|cp|rsync|scp) refuse "$NO_FILE" ;;
      find)
        for w in "$@"; do
          case "$w" in -exec|-execdir|-ok|-okdir) refuse "$NO_FILE" ;; esac
        done
        ;;
    esac
  fi
  case "$name" in
    cd|pushd) if is_folder "$last"; then IN_FOLDER=1; else IN_FOLDER=""; fi ;;
  esac
  shopt -u nocasematch
}

exit 0
