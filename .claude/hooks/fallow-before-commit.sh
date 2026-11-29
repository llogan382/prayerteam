#!/usr/bin/env bash
# PreToolUse on `git commit`: run fallow and block the commit if it fails.
# Review findings and fix them narrowly; never run `fallow fix` unattended
# (it once removed real dependencies). See docs/research/fallow-ruleset.md.
cd "$(dirname "$0")/../.." || exit 0
export PATH="$("$(dirname "$0")/node-path.sh")"
if ! out="$(pnpm fallow 2>&1)"; then
  printf 'fallow failed, so the commit was blocked. Fix the findings, then commit again.\n' >&2
  printf 'The "CRITICAL" label can mislead: find the real error with `pnpm exec fallow health --format json` (effective_severity "error"), often maxFileLines.\n\n%s\n' "$out" | tail -60 >&2
  exit 2
fi
