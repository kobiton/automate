#!/bin/bash
# PreToolUse hook (Bash, PowerShell, Read, Grep): keeps Kobiton secrets out of the
# conversation. It refuses
# - kobiton session create without --hide, or with a log level other than
#   off|error|warn|info|debug (the CLI takes any text as the level): either prints the
#   session token;
# - reading ~/.kobiton/.credentials (the API key), ~/.kobiton/.setup-pending (its verifier
#   redeems the exchange token that setup shows in the conversation for the key) or
#   ~/.kobiton/.session (the session token), in any letter case.
# stdin: the hook JSON. stdout: a deny decision or nothing. Exits 0: unreadable input runs.
# Read and Grep: a path naming one of the files (Grep: or the folder). PowerShell: the
# command, read as text. Bash: reads quotes, backslashes, comments, here-documents, $( ),
# backticks and ( ) as bash does, and checks every simple command (split at ; & | and
# newlines outside quotes) for
# - a kobiton command word (any path, .exe), also after NAME=value, redirections,
#   if/then/do/!/{ and env, nohup, time, nice, command, exec or timeout with their options;
# - a word naming one of the files or holding a wildcard right inside the folder, the folder
#   given to a program that reads what it holds, and after cd into the folder, a file's
#   name, a wildcard or the folder itself. The folder is a .kobiton that a path leads to
#   (~/.kobiton): a bare .kobiton is the skills' folder in the workspace. Quoted text with a
#   space in it, and here-document bodies, count only where an interpreter or a shell runs
#   them (python, node, bash, eval).
# Not seen: a name behind a variable or in a file a program reads, and kobiton in another
# program's arguments (bash -c, xargs).
# Builtins only, no temporary file (bash 3.2 writes here-strings to one). Bash 3.2 copies
# a string at every step through it, so the command is read in lines, each line in pieces
# split at ;, and from one syntax character to the next.

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *kobiton*session*create*|*.[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) ;; *) exit 0 ;; esac

# refuse <reason, with no quote or backslash in it>
refuse() {
  echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"$1\"}}"
  exit 0
}
NEEDS_HIDE='kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create.'
NO_TRACE='kobiton session create at log level trace prints the response that carries the session token into this conversation, with --hide too. Run the same command at log level off, error, warn, info or debug, or with no log level option.'
NO_FILE='This could read ~/.kobiton/.credentials (the Kobiton API key), ~/.kobiton/.setup-pending (it redeems a setup token for the key) or ~/.kobiton/.session (the session token) into this conversation. Leave these files to the kobiton CLI, the virtualUSB client and the plugin scripts, which read them themselves; /automate:doctor checks the saved profile.'

# is_kobiton <word>: the word, less its folders, is kobiton or kobiton.exe
is_kobiton() {
  local word=${1##*/}
  word=${word##*\\}
  case "$word" in kobiton|kobiton.exe) return 0 ;; esac
  return 1
}

# safe_level <level>: 0 for off|error|warn|info|debug, any case
safe_level() {
  local v=$1
  [ ${#v} -le 32 ] || return 1
  case "$v" in
    [Oo][Ff][Ff]|[Ee][Rr][Rr][Oo][Rr]|[Ww][Aa][Rr][Nn]|[Ii][Nn][Ff][Oo]|[Dd][Ee][Bb][Uu][Gg]) return 0 ;;
  esac
  return 1
}

# check_args <words after kobiton>: refuses session create without --hide or at an
# unsafe log level; the command is the first word naming one, so unknown values pass over
check_args() {
  local w command="" sub="" hide="" help="" loud="" skip=""
  for w in "$@"; do
    if [ "$skip" = level ]; then
      safe_level "$w" || loud=1
      skip=""
      continue
    fi
    if [ -n "$skip" ]; then
      skip=""
      continue
    fi
    case "$w" in
      # The log level written in one word: --log-level=<v>, -l=<v>, -l<v>
      --log-level=*) safe_level "${w#--log-level=}" || loud=1 ;;
      -l=*) safe_level "${w#-l=}" || loud=1 ;;
      -l?*) safe_level "${w#-l}" || loud=1 ;;
      --hide) hide=1 ;;
      --help|-h) help=1 ;;
      # Flags that take a value in the next word
      -l|--log-level) skip=level ;;
      -a|-u|-p|-s|-t|--session-token|--udid|--portal|--username|--api-key|--deviceconnect|--session-id|--timeout|--capture) skip=1 ;;
      # Other flags, and redirections with their file
      -*|[\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*) ;;
      *)
        if [ -z "$command" ]; then
          case "$w" in app|file|device|organization|reservation|session|test|webdriver|wd|help) command=$w ;; esac
        elif [ "$command" = session ] && [ -z "$sub" ]; then
          case "$w" in create|end|terminate|delete|ping|list-active|list|show|help) sub=$w ;; esac
        fi
        ;;
    esac
  done
  [ "$command" = session ] && [ "$sub" = create ] && [ -z "$help" ] || return 0
  [ -n "$hide" ] || refuse "$NEEDS_HIDE"
  [ -z "$loud" ] || refuse "$NO_TRACE"
  return 0
}

# check_simple <words of one simple command>: finds its command word, past assignments,
# redirections, keywords and the programs a command is run under, keeps it in CMD, and
# checks a kobiton
check_simple() {
  CMD=""
  while [ $# -gt 0 ]; do
    case "$1" in
      [A-Za-z_]*=*|[\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*|if|then|else|elif|while|until|do|!|\{|nohup) shift ;;
      env)
        shift
        while [ $# -gt 0 ]; do
          case "$1" in
            -u|--unset|-C|--chdir|-S|--split-string|-P) shift; [ $# -eq 0 ] || shift ;;
            -*|[A-Za-z_]*=*) shift ;;
            *) break ;;
          esac
        done
        ;;
      time|nice|exec)
        shift
        while [ $# -gt 0 ]; do
          case "$1" in
            -o|--output|-f|--format|-n|--adjustment|-a) shift; [ $# -eq 0 ] || shift ;;
            -*) shift ;;
            *) break ;;
          esac
        done
        ;;
      command)
        shift
        while [ $# -gt 0 ]; do
          case "$1" in
            # command -v and -V name a program and run nothing
            -v|-V) return 0 ;;
            -*) shift ;;
            *) break ;;
          esac
        done
        ;;
      timeout|gtimeout)
        shift
        while [ $# -gt 0 ]; do
          case "$1" in
            -s|-k|--signal|--kill-after) shift; [ $# -eq 0 ] || shift ;;
            -*) shift ;;
            *) break ;;
          esac
        done
        # The duration
        [ $# -eq 0 ] || shift
        ;;
      *)
        CMD=$1
        if is_kobiton "$1"; then
          shift
          check_args "$@"
        fi
        return 0
        ;;
    esac
  done
}

# The checks below run with nocasematch on: the file systems of macOS and Windows ignore
# letter case.

# is_code <word>: the word, less its folders, is an interpreter or a shell, whose quoted
# text and here-documents are code
is_code() {
  local name=${1##*/}
  name=${name##*\\}
  case "$name" in
    python*|node|node.exe|nodejs|ruby|perl|php|bash|sh|zsh|dash|ksh|fish|pwsh|pwsh.exe|powershell|powershell.exe|osascript|awk|gawk|mawk|nawk|eval) return 0 ;;
  esac
  return 1
}

# file_word <word>: the word names one of the files, or holds a wildcard right inside a
# .kobiton/ that a path leads to (~/.kobiton/*: a bare .kobiton/ is the skills' folder in
# the workspace)
file_word() {
  local tail
  case "$1" in
    *.kobiton[/\\].credentials*|*.kobiton[/\\].setup-pending*|*.kobiton[/\\].session*) return 0 ;;
    *[/\\].kobiton[/\\]*)
      tail=${1##*.[Kk][Oo][Bb][Ii][Tt][Oo][Nn][/\\]}
      case "$tail" in *[/\\]*) ;; *[\*\?\[]*) return 0 ;; esac
      ;;
  esac
  return 1
}

# is_folder <word>: the word is a .kobiton folder that a path leads to
is_folder() {
  case "$1" in *[/\\].kobiton|*[/\\].kobiton[/\\]|*[/\\].kobiton[/\\].) return 0 ;; esac
  return 1
}

# check_files <words of one simple command>: refuses one that could read one of the files.
# CMD is its command word (check_simple). Sets IN_FOLDER after a cd into the folder, and
# HD_CODE when an interpreter or a shell reads this line's here-documents
check_files() {
  local w code="" folder="" named="" last="" name=${CMD##*/}
  name=${name##*\\}
  shopt -s nocasematch
  if is_code "$name"; then
    code=1
    [ $HD_COUNT -eq 0 ] || HD_CODE=1
  fi
  for w in "$@"; do
    last=$w
    case "$w" in *[[:space:]]*) [ -n "$code" ] || continue ;; esac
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

# check_text <text>: refuses text that names .kobiton with one of the files, a wildcard
# right inside it, or -Recurse; for PowerShell commands and here-documents run as code
exit 0
