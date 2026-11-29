#!/usr/bin/env bash
# Prints a PATH with the repo's Node (.nvmrc, from nvm) and pnpm first.
# The machine's default node may be older than the repo needs (Vitest fails on 20).
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
want="$(tr -d '[:space:]v' < "$root/.nvmrc")"
node_bin="${NVM_DIR:-$HOME/.nvm}/versions/node/v$want/bin"
pnpm_bin="${PNPM_HOME:-$HOME/Library/pnpm}"
[ -d "$pnpm_bin/bin" ] && pnpm_bin="$pnpm_bin/bin"
prefix=""
[ -d "$pnpm_bin" ] && prefix="$pnpm_bin:"
[ -d "$node_bin" ] && prefix="$prefix$node_bin:"
printf '%s%s\n' "$prefix" "$PATH"
