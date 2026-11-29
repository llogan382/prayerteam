#!/usr/bin/env bash
# SessionStart: put the repo's Node and pnpm first on PATH for every Bash call.
[ -n "$CLAUDE_ENV_FILE" ] || exit 0
p="$("$(dirname "$0")/node-path.sh")"
printf 'export PATH=%q\n' "$p" >> "$CLAUDE_ENV_FILE"
