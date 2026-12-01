#!/bin/sh
# The production image's commands (deploy/README.md):
#   serve    the server with the job runner on (the default)
#   migrate  Drizzle migrations, then the pg-boss schema; non-zero on failure
# Anything else runs as given, for a shell in Session Manager.
set -eu
case "${1:-serve}" in
  serve) exec node src/main.ts ;;
  migrate) exec node src/migrate.ts ;;
  *) exec "$@" ;;
esac
