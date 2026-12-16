#!/bin/bash

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*session*create*|*.[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*) ;; *) exit 0 ;; esac

refuse() {
  echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"$1\"}}"
  exit 0
}
NEEDS_HIDE='kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create.'
NO_TRACE='kobiton session create at log level trace prints the response that carries the session token into this conversation, with --hide too. Run the same command at log level off, error, warn, info or debug, or with no log level option.'
NO_FILE='This could read ~/.kobiton/.credentials (the Kobiton API key), ~/.kobiton/.setup-pending (it redeems a setup token for the key) or ~/.kobiton/.session (the session token) into this conversation. Leave these files to the kobiton CLI, the virtualUSB client and the plugin scripts, which read them themselves; /automate:doctor checks the saved profile.'

is_kobiton() {
  local word=${1##*/}
  word=${word##*\\}
  case "$word" in [Kk][Oo][Bb][Ii][Tt][Oo][Nn]|[Kk][Oo][Bb][Ii][Tt][Oo][Nn].[Ee][Xx][Ee]) return 0 ;; esac
  return 1
}

safe_level() {
  local v=$1
  [ ${#v} -le 32 ] || return 1
  case "$v" in
    [Oo][Ff][Ff]|[Ee][Rr][Rr][Oo][Rr]|[Ww][Aa][Rr][Nn]|[Ii][Nn][Ff][Oo]|[Dd][Ee][Bb][Uu][Gg]) return 0 ;;
  esac
  return 1
}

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
      --log-level=*) safe_level "${w#--log-level=}" || loud=1 ;;
      -l=*) safe_level "${w#-l=}" || loud=1 ;;
      -l?*) safe_level "${w#-l}" || loud=1 ;;
      --hide) hide=1 ;;
      --help|-h) help=1 ;;
      -l|--log-level) skip=level ;;
      -a|-u|-p|-s|-t|--session-token|--udid|--portal|--username|--api-key|--deviceconnect|--session-id|--timeout|--capture) skip=1 ;;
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


is_code() {
  local name=${1##*/}
  name=${name##*\\}
  case "$name" in
    python*|node|node.exe|nodejs|ruby|perl|php|bash|sh|zsh|dash|ksh|fish|pwsh|pwsh.exe|powershell|powershell.exe|osascript|awk|gawk|mawk|nawk|eval) return 0 ;;
  esac
  return 1
}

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

is_folder() {
  squeeze "$1"
  case "$SQUEEZED" in */.kobiton|*/.kobiton/|*/.kobiton/.) return 0 ;; esac
  return 1
}

check_files() {
  local w code="" folder="" named="" last="" name=${CMD##*/}
  name=${name##*\\}
  shopt -s nocasematch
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
    case "$w" in
      [\<\>]*|\&[\<\>]*|[0-9][\<\>]*|[0-9][0-9][\<\>]*) ;;
      *) last=$w ;;
    esac
    case "$w" in
      *[[:space:]]*)
        if [ -z "$code" ]; then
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

SEP=$'\x1f'
NL=$'\n'
TAB=$'\t'
QUOTE="'"
BACKTICK='`'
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
    case "$IN_FOLDER$HD_COUNT${W[o]}" in
      1*|0*[Kk][Oo][Bb][Ii][Tt][Oo][Nn]*|[1-9]*)
        set -f
        IFS=$SEP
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

add_words() {
  local lead="" trail="" parts count i
  case "$text" in [\ \	]*) lead=1 ;; esac
  case "$text" in *[\ \	]) trail=1 ;; esac
  set -f
  IFS=" $TAB"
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

skip_arith() {
  case "$rest" in
    *'))'*) rest=${rest#*'))'} ;;
    *) rest="" ;;
  esac
}

IN_COMMAND='[<>&|()#"\\$'"$QUOTE$BACKTICK]"
IN_QUOTES='["\\$'"$BACKTICK]"
IN_BODY='[\\$'"$BACKTICK]"
IN_SUBST="[\$$BACKTICK]"

read_piece() {
  local n c kind
  while [ -n "$rest" ]; do
    if [ "$SQ" = a ]; then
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
          CW[o]="${CW[o]}&"
          IW[o]=1
        elif [ "${rest:0:1}" = '>' ]; then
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
            rest=${rest:2}
          else
            endword
            rest=${rest:1}
            read_heredoc
            continue
          fi
        fi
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
    esac
    [ "$tool" = Read ] || ! is_folder "$value" || refuse "$NO_FILE"
    exit 0
    ;;
  Bash|PowerShell) ;;
  *) exit 0 ;;
esac

head=${input%%\"command\":*}
[ "$head" != "$input" ] || exit 0
rest=${input:$((${#head} + 10))}
rest=${rest#"${rest%%[! ]*}"}
case "$rest" in \"*) rest=${rest:1} ;; *) exit 0 ;; esac

set -f
IFS="\\"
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
      *) line="$line " ;;
    esac
  fi
  case "$text" in
    *\"*)
      line="$line${text%%\"*}"
      break
      ;;
  esac
  line="$line$text"
done
LINES[LINE_COUNT]=$line
LINE_COUNT=$((LINE_COUNT + 1))

PS_SYNTAX='[ ;|&#@(){}"$'"$QUOTE$BACKTICK$TAB$NL]"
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

ps_endcmd() {
  local words count i=0 w
  ps_endword
  [ -n "${PW[pd]}" ] || return 0
  set -f
  IFS=$SEP
  words=(${PW[pd]})
  IFS=" $TAB$NL"
  set +f
  PW[pd]=""
  count=${#words[@]}
  w=${words[0]}
  case "$w" in
    '$'*=*)
      words[0]=${w#*=}
      [ -n "${words[0]}" ] || i=1
      ;;
    '$'*) case "${words[1]}" in *=) i=2 ;; esac ;;
  esac
  [ $i -lt $count ] || return 0
  ! is_kobiton "${words[i]}" || check_args "${words[@]:$((i + 1))}"
}

ps_piece() {
  local rest=$1 text c
  while [ -n "$rest" ]; do
    if [ -n "$PS_SQ" ]; then
      case "$rest" in
        *"$QUOTE"*)
          text=${rest%%"$QUOTE"*}
          PC[pd]="${PC[pd]}$text"
          rest=${rest:$((${#text} + 1))}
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
        case "$c${rest:0:1}" in
          '$('|'@('|'@{')
            rest=${rest:1}
            PC[pd]="${PC[pd]}()"
            PI[pd]=1
            ps_push
            ;;
          '${')
            text=${rest%%\}*}
            PC[pd]="${PC[pd]}\$$text"
            PI[pd]=1
            rest=${rest:$((${#text} + 1))}
            ;;
          *)
            PC[pd]="${PC[pd]}$c"
            PI[pd]=1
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

check_powershell() {
  local text=$1 head lines line pieces count j k=0
  while :; do
    case "$text" in
      *'<#'*'#>'*)
        head=${text%%'<#'*}
        text=${text#*'<#'}
        text="$head ${text#*'#>'}"
        ;;
      *'<#'*)
        text=${text%%'<#'*}
        break
        ;;
      *) break ;;
    esac
  done
  pd=0
  PW[0]=""
  PC[0]=""
  PI[0]=""
  PQ[0]=""
  PS_SQ=""
  PS_JOIN=""
  PS_COMMENT=""
  set -f
  IFS=$NL
  lines=($text)
  IFS=" $TAB$NL"
  set +f
  while [ $k -lt ${#lines[@]} ]; do
    line=${lines[k]}
    k=$((k + 1))
    set -f
    IFS=';'
    pieces=($line)
    IFS=" $TAB$NL"
    set +f
    count=${#pieces[@]}
    case "$line" in *\;) pieces[count]=""; count=$((count + 1)) ;; esac
    j=0
    while [ $j -lt $count ] && [ -z "$PS_COMMENT" ]; do
      if [ $j -gt 0 ]; then
        if [ -n "$PS_JOIN" ] || [ -n "$PS_SQ${PQ[pd]}" ]; then
          PC[pd]="${PC[pd]};"
          PI[pd]=1
          PS_JOIN=""
        else
          ps_endcmd
        fi
      fi
      ps_piece "${pieces[j]}"
      j=$((j + 1))
    done
    PS_COMMENT=""
    if [ -n "$PS_JOIN" ]; then
      PS_JOIN=""
    elif [ -n "$PS_SQ${PQ[pd]}" ]; then
      PC[pd]="${PC[pd]}$NL"
    else
      ps_endcmd
    fi
  done
  PS_SQ=""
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

read_line() {
  local semis count j=0
  set -f
  IFS=';'
  semis=($line)
  IFS=" $TAB$NL"
  set +f
  count=${#semis[@]}
  case "$line" in *\;) semis[count]=""; count=$((count + 1)) ;; esac
  while [ $j -lt $count ] && [ -z "$COMMENT" ]; do
    if [ $j -gt 0 ]; then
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
  if [ -n "$ESC" ]; then
    ESC=""
  elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
    CW[o]="${CW[o]}$NL"
  else
    endcmd
    read_bodies
  fi
done

while [ $d -gt 0 ]; do
  [ "${M[d]}" = q ] || endcmd
  pop
done
endcmd
exit 0
