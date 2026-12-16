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
exit 0
