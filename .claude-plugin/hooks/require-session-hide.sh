#!/bin/bash
# PreToolUse hook (Bash): refuses `kobiton session create` without --hide, or with a
# log level other than off|error|warn|info|debug (the CLI takes any text as the level);
# either prints the session token into the conversation.
# stdin: the hook JSON. stdout: a deny decision or nothing. Exits 0: unreadable input runs.
# Reads quotes, backslashes, comments, here-documents, $( ), backticks and ( ) as bash
# does, and checks every simple command (split at ; & | and newlines outside quotes) whose
# command word is kobiton (any path, .exe), also after NAME=value, redirections,
# if/then/do/!/{ and env, nohup, time, nice, command, exec or timeout with their options.
# Not seen: kobiton in another program's arguments (bash -c, xargs) or behind a variable.
# Builtins only, no temporary file (bash 3.2 writes here-strings to one). Bash 3.2 copies
# a string at every step through it, so the command is read in lines, each line in pieces
# split at ;, and from one syntax character to the next.

LC_ALL=C
IFS= read -r -d '' input || true
case "$input" in *kobiton*session*create*) ;; *) exit 0 ;; esac

# refuse <reason, with no quote or backslash in it>
refuse() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"%s"}}\n' "$1"
  exit 0
}
NEEDS_HIDE='kobiton session create needs --hide: without it the CLI prints the session token into this conversation. Run the same command with --hide after create.'
NO_TRACE='kobiton session create at log level trace prints the response that carries the session token into this conversation, with --hide too. Run the same command at log level off, error, warn, info or debug, or with no log level option.'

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

# check_args <words after kobiton>: refuses `session create` without --hide or at an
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
# redirections, keywords and the programs a command is run under, and checks a kobiton
check_simple() {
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
        if is_kobiton "$1"; then
          shift
          check_args "$@"
        fi
        return 0
        ;;
    esac
  done
}

# The reader keeps one level per open $( ), ( ), backtick or double quote, in d. M holds a
# level's kind: c (the command), s ($( )), p (( ) of a subshell or a function), r (<( ) or
# >( )), b (backtick) or q (double quote). The
# words of a command level: W (done, each ended by an \x1f), CW (the one being read), IW
# (a word is open, set by "" too) and RD (it ends in a redirection, so a space keeps it
# open for the file). o is the command level that a character read now belongs to.
# SQ: inside single quotes. ESC: a backslash ended the piece read, outside quotes (c) or
# inside double quotes (q). COMMENT: the rest of the line is a comment.
SEP=$'\x1f'
NL=$'\n'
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
  case "${W[o]}" in
    *kobiton*)
      set -f
      IFS=$SEP
      # shellcheck disable=SC2206
      words=(${W[o]})
      IFS=$' \t\n'
      set +f
      check_simple "${words[@]}"
      ;;
  esac
  W[o]=""
}

# add_words: adds text with a space or a tab in it, read outside quotes, to the words. A
# space or a tab ends a word, unless the word is a redirection still waiting for its file
add_words() {
  local lead="" trail="" parts count i
  case "$text" in [\ \	]*) lead=1 ;; esac
  case "$text" in *[\ \	]) trail=1 ;; esac
  set -f
  IFS=$' \t'
  # shellcheck disable=SC2206
  parts=($text)
  IFS=$' \t\n'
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

# read_heredoc: after <<, takes the - and the delimiter word, whose body is skipped at the
# end of the line
read_heredoc() {
  local dash="" delim
  case "$rest" in -*) dash=1; rest=${rest:1} ;; esac
  rest=${rest#"${rest%%[! 	]*}"}
  case "$rest" in
    \'*)
      rest=${rest:1}
      delim=${rest%%\'*}
      rest=${rest:$((${#delim} + 1))}
      ;;
    \"*)
      rest=${rest:1}
      delim=${rest%%\"*}
      rest=${rest:$((${#delim} + 1))}
      ;;
    *)
      rest=${rest#\\}
      delim=${rest%%[	 \&\|\(\)\<\>]*}
      rest=${rest:${#delim}}
      delim=${delim//[\"\'\\]/}
      ;;
  esac
  HD_DASH[HD_COUNT]=$dash
  HD_DELIM[HD_COUNT]=$delim
  HD_COUNT=$((HD_COUNT + 1))
}

# skip_arith: past (( or $((, skips to the )) that closes it
skip_arith() {
  case "$rest" in
    *'))'*) rest=${rest#*'))'} ;;
    *) rest="" ;;
  esac
}

# The characters a level reads as syntax
IN_COMMAND=$'[&|()`"\'\\\\$#<>]'
IN_QUOTES=$'["\\\\$`]'

# read_piece: reads rest, a piece of a line with no ; in it
read_piece() {
  local n c kind
  while [ -n "$rest" ]; do
    if [ -n "$SQ" ]; then
      case "$rest" in
        *\'*)
          text=${rest%%\'*}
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
    if [ "${M[d]}" = q ]; then
      text=${rest%%$IN_QUOTES*}
    else
      text=${rest%%$IN_COMMAND*}
    fi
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

    if [ "${M[d]}" = q ]; then
      case "$c" in
        \") pop ;;
        \\)
          case "${rest:0:1}" in
            '') ESC=q ;;
            \$|\`|\"|\\) CW[o]="${CW[o]}${rest:0:1}"; rest=${rest:1} ;;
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
        \`) push b ;;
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
        case "$c$rest" in
          '<<<'*) ;;
          '<<'*)
            endword
            rest=${rest:1}
            read_heredoc
            continue
            ;;
        esac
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
      \`)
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
      \')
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

# tool_input.command as JSON wrote it: the text after `"command":"`, escapes included.
head=${input%%\"command\":*}
[ "$head" != "$input" ] || exit 0
rest=${input:$((${#head} + 10))}
rest=${rest#"${rest%%[! ]*}"}
case "$rest" in \"*) rest=${rest:1} ;; *) exit 0 ;; esac

# The command, unescaped, in LINES. Split at every backslash: a piece starts with the
# escaped character; an empty one is half of `\\`
set -f
IFS='\'
# shellcheck disable=SC2206
pieces=($rest)
IFS=$' \t\n'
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
      t) line="$line"$'\t' ;;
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

i=0
while [ $i -lt $LINE_COUNT ]; do
  line=${LINES[i]}
  i=$((i + 1))
  set -f
  IFS=';'
  # shellcheck disable=SC2206
  semis=($line)
  IFS=$' \t\n'
  set +f
  count=${#semis[@]}
  case "$line" in *\;) semis[count]=""; count=$((count + 1)) ;; esac
  j=0
  while [ $j -lt $count ] && [ -z "$COMMENT" ]; do
    if [ $j -gt 0 ]; then
      # The ; between two pieces
      if [ "$ESC" = c ]; then
        CW[o]="${CW[o]};"
        IW[o]=1
      elif [ "$ESC" = q ]; then
        CW[o]="${CW[o]}\\;"
      elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
        CW[o]="${CW[o]};"
      else
        endcmd
      fi
      ESC=""
    fi
    rest=${semis[j]}
    j=$((j + 1))
    # A piece with no syntax character and no kobiton, at the start of a command, is a
    # simple command that runs no kobiton
    if [ $d -eq 0 ] && [ -z "$SQ$ESC${IW[0]}${W[0]}" ]; then
      case "$rest" in
        *$IN_COMMAND*|*kobiton*) ;;
        *) continue ;;
      esac
    fi
    read_piece
  done
  COMMENT=""
  # The newline at the end of the line
  if [ -n "$ESC" ]; then
    # A backslash that ends a line: the command goes on in the next line
    ESC=""
  elif [ -n "$SQ" ] || [ "${M[d]}" = q ]; then
    CW[o]="${CW[o]}$NL"
  else
    endcmd
    # The bodies of the here-documents this line opened
    k=0
    while [ $k -lt $HD_COUNT ]; do
      while [ $i -lt $LINE_COUNT ]; do
        line=${LINES[i]}
        i=$((i + 1))
        [ -z "${HD_DASH[k]}" ] || line=${line#"${line%%[!	]*}"}
        [ "$line" != "${HD_DELIM[k]}" ] || break
      done
      k=$((k + 1))
    done
    HD_COUNT=0
  fi
done

# The end of the command closes every level still open
while [ $d -gt 0 ]; do
  [ "${M[d]}" = q ] || endcmd
  pop
done
endcmd
exit 0
