#!/bin/bash
# PreToolUse hook (Bash, PowerShell, Read, Grep): keeps Kobiton secrets out of the
# conversation. It refuses
# - kobiton session create without --hide, or with a log level other than
#   off|error|warn|info|debug (the CLI takes any text as the level): either prints the
#   session token;
# - reading ~/.kobiton/.credentials (the API key), ~/.kobiton/.setup-pending (its verifier
#   redeems the exchange token that setup shows in the conversation for the key),
#   ~/.kobiton/.session (the newest session's token) or a file in ~/.kobiton/.sessions/
#   (each session's token), in any letter case.
# stdin: the hook JSON. stdout: a deny decision or nothing. Exits 0: unreadable input runs.
# Read and Grep: a path naming one of the files (Grep: or a folder of them). PowerShell: the
# command read as text for the files, and its commands (split at ; | & and newlines outside
# quotes, one level per ( ), $( ), @( ), { } and @{ }) for a kobiton command word, also
# after the call operator and an assignment. Bash: reads quotes, backslashes, comments,
# here-documents, $( ),
# backticks and ( ) as bash does, and checks every simple command (split at ; & | and
# newlines outside quotes) for
# - a kobiton command word (any path, .exe), also after NAME=value, redirections,
#   if/then/do/!/{ and env, nohup, time, nice, command, exec or timeout with their options;
# - a word naming one of the files or holding a wildcard right inside the folder, the folder
#   given to a program that reads what it holds, and after cd into the folder, a file's
#   name, a wildcard or the folder itself. The folder is a .kobiton that a path leads to
#   (~/.kobiton): a bare .kobiton is the skills' folder in the workspace. Quoted text with a
#   space in it, and here-document bodies, count only where an interpreter or a shell runs
#   them (python, node, bash, eval); a path with a space in a folder name counts. ls, stat,
#   test, chmod and rm print no file's contents.
# Not seen: a name behind a variable or in a file a program reads, and kobiton in another
# program's arguments (bash -c, xargs).
# Builtins only, no temporary file (bash 3.2 writes here-strings to one). Bash 3.2 copies
# a string at every step through it, so the command is read in lines, each line in pieces
# split at ;, and from one syntax character to the next.

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*session*create*|*.[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) ;; *) exit 0 ;; esac

# refuse <reason, with no quote or backslash in it>
refuse() {
  echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"$1\"}}"
  exit 0
}
NEEDS_HIDE='kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create.'
NO_TRACE='kobiton session create at log level trace prints the response that carries the session token into this conversation, with --hide too. Run the same command at log level off, error, warn, info or debug, or with no log level option.'
NO_FILE='This could read ~/.kobiton/.credentials (the Kobiton API key), ~/.kobiton/.setup-pending (it redeems a setup token for the key) or a session token in ~/.kobiton/.session or ~/.kobiton/.sessions/ into this conversation. Leave these files to the kobiton CLI, the virtualUSB client and the plugin scripts, which read them themselves; /automate:doctor checks the saved profile.'

# is_kobiton <word>: the word, less its folders, is kobiton or kobiton.exe, in any letter
# case (the file systems of macOS and Windows ignore it)
is_kobiton() {
  local word=${1##*/}
  word=${word##*\\}
  case "$word" in [Kk][Oo][Bb][Ii][Tt][Oo][Nn]|[Kk][Oo][Bb][Ii][Tt][Oo][Nn].[Ee][Xx][Ee]) return 0 ;; esac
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

# file_word <word>: the word names one of the files, or holds a wildcard or a brace in the
# name right inside a .kobiton/ that a path leads to (~/.kobiton/*, ~/.kobiton/.s*/1: a bare
# .kobiton/ is the skills' folder in the workspace)
file_word() {
  local tail
  squeeze "$1"
  case "$SQUEEZED" in
    *.kobiton/.credentials*|*.kobiton/.setup-pending*|*.kobiton/.session*) return 0 ;;
    */.kobiton/*)
      tail=${SQUEEZED##*.[Kk][Oo][Bb][Ii][Tt][Oo][Nn]/}
      case "${tail%%/*}" in *[\*\?\[\{]*) return 0 ;; esac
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

# check_files <words of one simple command>: refuses one that could read one of the files.
# CMD is its command word (check_simple). Sets IN_FOLDER after a cd into the folder, and
# HD_CODE when an interpreter or a shell reads this line's here-documents
check_files() {
  local w code="" folder="" named="" last="" pat="" seen="" name=${CMD##*/}
  name=${name##*\\}
  # A search program's first operand is its pattern, unless -e or -f gives one
  case "$name" in
    grep|egrep|fgrep|rg|ag|ack)
      pat=1
      shopt -u nocasematch
      for w in "$@"; do
        case "$w" in
          --) break ;;
          --regexp|--regexp=*|--file|--file=*|-[ef]*|-[!-]*[ef]*) pat="" ;;
        esac
      done
      ;;
  esac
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
    if [ -n "$pat" ]; then
      if [ -n "$seen" ]; then
        case "$w" in
          -*|[\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*) ;;
          *)
            pat=""
            continue
            ;;
        esac
      fi
      [ "$w" != "$CMD" ] || seen=1
    fi
    # The word cd takes, past its redirections
    case "$w" in
      [\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*) ;;
      *) last=$w ;;
    esac
    case "$w" in
      [\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*)
        # A redirection: its target
        w=${w#[0-9]}
        w=${w#[0-9]}
        while :; do
          case "$w" in
            [\<\>\&[:space:]]*) w=${w:1} ;;
            *) break ;;
          esac
        done
        ;;
    esac
    case "$w" in
      *[[:space:]]*)
        if [ -z "$code" ]; then
          # Text with a space reads no file, unless it is a path with a space in a folder
          # name: a path whose parts after a space start no other path. Its part after the
          # last space is checked
          case "$w" in
            *[[:space:]][/\\\~\$.]*|*[[:space:]][A-Za-z]:[/\\]*) continue ;;
            [/\\\~\$]*|[A-Za-z]:[/\\]*) w=${w##*[[:space:]]} ;;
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
    esac
    squeeze "$w"
    SQUEEZED=${SQUEEZED#./}
    case "${SQUEEZED%%/*}" in *[\*\?\[]*) refuse "$NO_FILE" ;; esac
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

# check_text <text>: refuses text that names .kobiton with one of the files (a name that
# no letter, digit or _ comes before: requests.Session names none), a wildcard right
# inside it, or -Recurse; for PowerShell commands and here-documents run as code. A
# Kobiton host name (api.kobiton.com) is no folder, and neither is a .kobiton folder with a
# plain folder in it (the skills' workspace, .kobiton/sessions)
check_text() {
  local t=${1//.[Kk][Oo][Bb][Ii][Tt][Oo][Nn].[A-Za-z0-9]/ } w
  t=${t//.[Kk][Oo][Bb][Ii][Tt][Oo][Nn][\/\\][A-Za-z0-9]/ }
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

# path_value <name>: the tool_input field <name>, a JSON string, in value, with / for each
# \\ and \/ and with no // or /./
path_value() {
  local v=${input#*\"tool_input\"}
  value=""
  case "$v" in *\"$1\":*) ;; *) return ;; esac
  v=${v#*\"$1\":}
  v=${v#"${v%%[! ]*}"}
  case "$v" in \"*) v=${v:1} ;; *) return ;; esac
  v=${v%%\"*}
  v=${v//\\\\//}
  v=${v//\\\//\/}
  squeeze "$v"
  value=$SQUEEZED
}

tool=${input#*\"tool_name\":}
[ "$tool" != "$input" ] || exit 0
tool=${tool#"${tool%%[! ]*}"}
tool=${tool#\"}
tool=${tool%%\"*}
case "$tool" in
  Read|Grep)
    if [ "$tool" = Read ]; then path_value file_path; else path_value path; fi
    shopt -s nocasematch
    case "$value" in
      */.kobiton/.credentials|*/.kobiton/.setup-pending|*/.kobiton/.session) refuse "$NO_FILE" ;;
      .kobiton/.credentials|.kobiton/.setup-pending|.kobiton/.session) refuse "$NO_FILE" ;;
      */.kobiton/.sessions|*/.kobiton/.sessions/*|.kobiton/.sessions|.kobiton/.sessions/*) refuse "$NO_FILE" ;;
    esac
    [ "$tool" = Read ] || ! is_folder "$value" || refuse "$NO_FILE"
    exit 0
    ;;
  Bash|PowerShell) ;;
  *) exit 0 ;;
esac

# tool_input.command as JSON wrote it: the text after the command key, escapes included.
head=${input%%\"command\":*}
[ "$head" != "$input" ] || exit 0
rest=${input:$((${#head} + 10))}
rest=${rest#"${rest%%[! ]*}"}
case "$rest" in \"*) rest=${rest:1} ;; *) exit 0 ;; esac

# The command, unescaped, in LINES. Split at every backslash: a piece starts with the
# escaped character; an empty one is half of an escaped backslash
set -f
IFS="\\"
# shellcheck disable=SC2206
pieces=($rest)
IFS=" $TAB$NL"
set +f
LINE_COUNT=0
line=""
first=1
after_backslash=""
for piece in "${pieces[@]}"; do
  if [ -n "$first" ]; then
    first=""
    text=$piece
  elif [ -n "$after_backslash" ]; then
    after_backslash=""
    text=$piece
  elif [ -z "$piece" ]; then
    line="$line\\"
    after_backslash=1
    continue
  else
    text=${piece:1}
    case "${piece:0:1}" in
      n)
        LINES[LINE_COUNT]=$line
        LINE_COUNT=$((LINE_COUNT + 1))
        line=""
        ;;
      t) line="$line$TAB" ;;
      \") line="$line\"" ;;
      /) line="$line/" ;;
      # \r \b \f \uXXXX: a character the shell reads as no syntax
      *) line="$line " ;;
    esac
  fi
  case "$text" in
    *\"*)
      # The quote that closes the JSON string
      line="$line${text%%\"*}"
      break
      ;;
  esac
  line="$line$text"
done
LINES[LINE_COUNT]=$line
LINE_COUNT=$((LINE_COUNT + 1))

# PowerShell commands: one level per ( ), $( ), @( ), { } and @{ }, in pd. PW holds a
# level's words (each ended by SEP), PC the word being read, PI that a word is open and
# PQ that the level reads double-quoted text (h: the text of an @" here-string). PS_SQ:
# inside single quotes. PS_JOIN: a backtick ended the piece read, outside quotes.
# PS_COMMENT: the rest of the line is a comment. PS_BLOCK: inside a block comment. PS_HERE:
# the mark that ends the here-string being read ('@ or "@), PS_HERE_PD its level. PS_LAST:
# the piece read ends its line
PS_SYNTAX='[ ;|&#@(){}<"$'"$QUOTE$BACKTICK$TAB$NL]"
PS_IN_QUOTES='["$'"$BACKTICK]"

ps_push() {
  pd=$((pd + 1))
  PW[pd]=""
  PC[pd]=""
  PI[pd]=""
  PQ[pd]=""
}

ps_endword() {
  if [ -n "${PI[pd]}" ]; then
    PW[pd]="${PW[pd]}${PC[pd]}$SEP"
    PC[pd]=""
    PI[pd]=""
  fi
}

# ps_endcmd: checks the command the level read, past an assignment ($x = kobiton ...,
# [string]$x = ..., $a, $b = ..., $x += ...), return and the dot operator
ps_endcmd() {
  local words count i=0 j=0 w
  ps_endword
  [ -n "${PW[pd]}" ] || return 0
  set -f
  IFS=$SEP
  # shellcheck disable=SC2206
  words=(${PW[pd]})
  IFS=" $TAB$NL"
  set +f
  PW[pd]=""
  count=${#words[@]}
  case "${words[0]}" in
    '$'*|'['*)
      # The targets, up to the word that holds the operator
      while [ $j -lt $count ]; do
        w=${words[j]}
        case "$w" in
          *=)
            i=$((j + 1))
            break
            ;;
          *=*)
            words[j]=${w#*=}
            i=$j
            break
            ;;
          '$'*|'['*|,) ;;
          *) break ;;
        esac
        j=$((j + 1))
      done
      ;;
  esac
  while [ $i -lt $count ]; do
    case "${words[i]}" in
      [Rr][Ee][Tt][Uu][Rr][Nn]) ;;
      *) [ "${words[i]}" = . ] || break ;;
    esac
    i=$((i + 1))
  done
  [ $i -lt $count ] || return 0
  ! is_kobiton "${words[i]}" || check_args "${words[@]:$((i + 1))}"
}

# ps_piece <piece>: reads a piece of a line with no ; in it
ps_piece() {
  local rest=$1 text c
  while [ -n "$rest" ]; do
    if [ -n "$PS_BLOCK" ]; then
      # A block comment runs to #>, on this line or a later one, and ends a word
      case "$rest" in
        *'#>'*)
          rest=${rest#*'#>'}
          PS_BLOCK=""
          ps_endword
          ;;
        *) return 0 ;;
      esac
      continue
    fi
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
          if [ "${PQ[pd]}" = h ]; then
            # A double quote in the text of an @" here-string is text
            PC[pd]="${PC[pd]}\""
          elif [ "${rest:0:1}" = '"' ]; then
            # Two double quotes inside double quotes are one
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
      '<')
        if [ "${rest:0:1}" = '#' ]; then
          rest=${rest:1}
          PS_BLOCK=1
        else
          PC[pd]="${PC[pd]}<"
          PI[pd]=1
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
        case "$c${rest:0:1}" in
          '$('|'@('|'@{')
            rest=${rest:1}
            PC[pd]="${PC[pd]}()"
            PI[pd]=1
            ps_push
            ;;
          '${')
            # A variable name in braces: ${env:HOME}
            text=${rest%%\}*}
            PC[pd]="${PC[pd]}\$$text"
            PI[pd]=1
            rest=${rest:$((${#text} + 1))}
            ;;
          *)
            PC[pd]="${PC[pd]}$c"
            PI[pd]=1
            # @' or @" at the end of a line starts a here-string, whose text runs to a line
            # that starts with '@ or "@
            text=${rest:1}
            if [ "$c" = @ ] && [ -n "$PS_LAST" ] && [ -z "${text//[[:space:]]/}" ]; then
              case "${rest:0:1}" in
                '"')
                  PS_HERE='"@'
                  PS_HERE_PD=$pd
                  PQ[pd]=h
                  return 0
                  ;;
                "$QUOTE")
                  PS_HERE=$QUOTE@
                  PS_HERE_PD=$pd
                  return 0
                  ;;
              esac
            fi
            ;;
        esac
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

# check_powershell <text>: reads the PowerShell commands in the text, line by line and each
# line in pieces split at ;, and checks each one
check_powershell() {
  local text=$1 lines line pieces count j k=0
  pd=0
  PW[0]=""
  PC[0]=""
  PI[0]=""
  PQ[0]=""
  PS_SQ=""
  PS_JOIN=""
  PS_COMMENT=""
  PS_BLOCK=""
  PS_HERE=""
  PS_HERE_PD=0
  PS_LAST=""
  set -f
  IFS=$NL
  # shellcheck disable=SC2206
  lines=($text)
  IFS=" $TAB$NL"
  set +f
  while [ $k -lt ${#lines[@]} ]; do
    line=${lines[k]}
    k=$((k + 1))
    if [ -n "$PS_HERE" ]; then
      if [ "${line:0:2}" = "$PS_HERE" ]; then
        # The line that ends the here-string: read on after its mark
        while [ $pd -gt $PS_HERE_PD ]; do
          ps_endcmd
          pd=$((pd - 1))
        done
        PQ[pd]=""
        PS_HERE=""
        line=${line:2}
      elif [ "$PS_HERE" != '"@' ]; then
        # A line of an @' here-string is text
        continue
      fi
    fi
    set -f
    IFS=';'
    # shellcheck disable=SC2206
    pieces=($line)
    IFS=" $TAB$NL"
    set +f
    count=${#pieces[@]}
    case "$line" in *\;) pieces[count]=""; count=$((count + 1)) ;; esac
    j=0
    while [ $j -lt $count ] && [ -z "$PS_COMMENT" ]; do
      if [ $j -gt 0 ] && [ -z "$PS_BLOCK" ]; then
        # The ; between two pieces
        if [ -n "$PS_JOIN" ] || [ -n "$PS_SQ${PQ[pd]}" ]; then
          PC[pd]="${PC[pd]};"
          PI[pd]=1
          PS_JOIN=""
        else
          ps_endcmd
        fi
      fi
      PS_LAST=""
      [ $((j + 1)) -lt $count ] || PS_LAST=1
      ps_piece "${pieces[j]}"
      j=$((j + 1))
    done
    PS_COMMENT=""
    # The newline at the end of the line
    if [ -n "$PS_JOIN" ]; then
      PS_JOIN=""
    elif [ -n "$PS_BLOCK" ]; then
      :
    elif [ -n "$PS_SQ${PQ[pd]}$PS_HERE" ]; then
      PC[pd]="${PC[pd]}$NL"
    else
      ps_endcmd
    fi
  done
  # The end of the command closes every level still open
  PS_SQ=""
  PS_BLOCK=""
  PS_HERE=""
  while [ $pd -gt 0 ]; do
    ps_endcmd
    pd=$((pd - 1))
  done
  ps_endcmd
}

if [ "$tool" = PowerShell ]; then
  text=""
  i=0
  while [ $i -lt $LINE_COUNT ]; do
    text="$text${LINES[i]}$NL"
    i=$((i + 1))
  done
  check_text "$text"
  case "$text" in *[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) check_powershell "$text" ;; esac
  exit 0
fi

# read_line: reads line, one line of the command, piece by piece
read_line() {
  local semis count j=0
  set -f
  IFS=';'
  # shellcheck disable=SC2206
  semis=($line)
  IFS=" $TAB$NL"
  set +f
  count=${#semis[@]}
  case "$line" in *\;) semis[count]=""; count=$((count + 1)) ;; esac
  while [ $j -lt $count ] && [ -z "$COMMENT" ]; do
    if [ $j -gt 0 ]; then
      # The ; between two pieces
      if [ "$ESC" = c ]; then
        CW[o]="${CW[o]};"
        IW[o]=1
      elif [ "$ESC" = q ]; then
        CW[o]="${CW[o]}\;"
      elif [ -n "$SQ" ] || [ "${M[d]}" = q ] || [ "${M[d]}" = h ]; then
        CW[o]="${CW[o]};"
      else
        endcmd
      fi
      ESC=""
    fi
    rest=${semis[j]}
    j=$((j + 1))
    # A piece with no syntax character and no kobiton, at the start of a command and
    # outside the folder, is a simple command that runs no kobiton and reads no file
    if [ $d -eq 0 ] && [ -z "$SQ$ESC${IW[0]}${W[0]}$IN_FOLDER" ]; then
      case "$rest" in
        *$IN_COMMAND*|*[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) ;;
        *) continue ;;
      esac
    fi
    read_piece
  done
  COMMENT=""
}

# read_bodies: reads the bodies of the here-documents the line opened. A body is code when
# an interpreter or a shell reads it; bash runs the substitutions in a body whose delimiter
# is not quoted
read_bodies() {
  local k=0 hd
  while [ $k -lt $HD_COUNT ]; do
    hd=""
    if [ -z "${HD_QUOTED[k]}" ]; then
      push h
      hd=$d
    fi
    while [ $i -lt $LINE_COUNT ]; do
      line=${LINES[i]}
      i=$((i + 1))
      [ -z "${HD_DASH[k]}" ] || line=${line#"${line%%[!	]*}"}
      [ "$line" != "${HD_DELIM[k]}" ] || break
      [ -z "$HD_CODE" ] || check_text "$line"
      [ -n "$hd" ] || continue
      if [ $d -eq $hd ]; then
        case "$line" in *$IN_SUBST*) ;; *) continue ;; esac
      fi
      read_line
      if [ -n "$ESC" ]; then
        ESC=""
      elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
        CW[o]="${CW[o]}$NL"
      elif [ $d -gt $hd ]; then
        endcmd
      fi
      CW[hd]=""
    done
    if [ -n "$hd" ]; then
      # The body's end closes what it left open
      while [ $d -ge $hd ]; do
        [ "${M[d]}" = q ] || [ "${M[d]}" = h ] || endcmd
        pop
      done
      SQ=""
      ESC=""
    fi
    k=$((k + 1))
  done
  HD_COUNT=0
  HD_CODE=""
}

i=0
while [ $i -lt $LINE_COUNT ]; do
  line=${LINES[i]}
  i=$((i + 1))
  read_line
  # The newline at the end of the line
  if [ -n "$ESC" ]; then
    # A backslash that ends a line: the command goes on in the next line
    ESC=""
  elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
    CW[o]="${CW[o]}$NL"
  else
    endcmd
    read_bodies
  fi
done

# The end of the command closes every level still open
while [ $d -gt 0 ]; do
  [ "${M[d]}" = q ] || endcmd
  pop
done
endcmd
exit 0
