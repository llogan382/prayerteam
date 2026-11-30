#!/usr/bin/env bash
# The deploy smoke test (#34, seam 3): the real deploy.sh, compose.yaml and
# Caddyfile against local Docker, with ECR login stubbed and Caddy in plain
# HTTP. CI runs it on a freshly built server image:
#
#   deploy/smoke/run.sh <server image>
#
# The slots run with local config (server.env here), since there is no SSM
# or Secrets Manager. It checks:
#   1. a first deploy migrates and serves through Caddy, which refuses
#      requests without the origin secret;
#   2. a second deploy switches slots while requests keep succeeding;
#   3. an image that never becomes ready leaves the old slot serving;
#   4. a failing migration stops before a slot starts, old slot serving;
#   5. serve against a database migrate never ran on does not become ready.
set -euo pipefail

base_image="${1:?usage: run.sh <server image>}"
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
cp -R "$here/.." "$work/deploy"
cd "$work/deploy"

export IMAGE_REPOSITORY=prayerteam-smoke
export AWS_REGION=us-east-1
export SKIP_ECR_LOGIN=1
export ORIGIN_SECRET=smoke-origin-secret
export COMPOSE_OVERRIDE=smoke/compose.smoke.yaml
export SERVER_ENV_FILE="$work/deploy/smoke/server.env"
export READY_TIMEOUT=60
export SMOKE_PORT="${SMOKE_PORT:-8480}"
# compose.yaml requires these; deploy.sh sets them for its own calls.
export SERVER_PORT=3000 BLUE_IMAGE=unset GREEN_IMAGE=unset

compose() { docker compose -f compose.yaml -f "$COMPOSE_OVERRIDE" "$@"; }
log() { echo "smoke: $*" >&2; }
fail() {
  log "FAILED: $*"
  exit 1
}

cleanup() {
  [[ -n "${load_pid:-}" ]] && kill "$load_pid" 2> /dev/null || true
  docker rm --force prayerteam-smoke-unmigrated > /dev/null 2>&1 || true
  compose --profile tools down --volumes --remove-orphans > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

# Through Caddy, as CloudFront would call it.
status() { curl --silent --output /dev/null --write-out '%{http_code}' --max-time 5 "$@" || true; }
through_caddy() { status -H "X-Origin-Secret: $ORIGIN_SECRET" "http://127.0.0.1:$SMOKE_PORT$1"; }
running() { [[ "$(docker inspect --format '{{.State.Running}}' "prayerteam-$1-1" 2> /dev/null)" == true ]]; }
deploy() { ./deploy.sh "$1"; }

# --- images: two good builds, one that never gets ready, one whose migration fails
docker tag "$base_image" "$IMAGE_REPOSITORY:aaaaaaa"
docker tag "$base_image" "$IMAGE_REPOSITORY:bbbbbbb"
# `serve` in production mode with nothing set: it stops at startup, naming
# the first missing setting. `migrate` is unchanged.
printf '%s\n' "FROM $base_image" \
  'ENTRYPOINT ["sh", "-c", "if [ \"$0\" = migrate ]; then exec prayerteam migrate; fi; NODE_ENV=production exec prayerteam serve"]' |
  docker build --quiet --tag "$IMAGE_REPOSITORY:ccccccc" - > /dev/null
printf '%s\n' "FROM $base_image" \
  'ENTRYPOINT ["sh", "-c", "if [ \"$0\" = migrate ]; then echo \"migration failed on purpose\" >&2; exit 1; fi; exec prayerteam serve"]' |
  docker build --quiet --tag "$IMAGE_REPOSITORY:ddddddd" - > /dev/null

compose up --detach --wait postgres

# --- 1. first deploy ----------------------------------------------------------------
log "1. first deploy"
deploy aaaaaaa
[[ "$(through_caddy /api/health/ready)" == 200 ]] || fail "slot A is not ready through Caddy"
[[ "$(status "http://127.0.0.1:$SMOKE_PORT/api/health")" == 403 ]] || fail "Caddy served a request without the origin secret"
first="$(cat state/active-slot)"

# --- 2. zero-downtime switch --------------------------------------------------------
log "2. switching slots under load"
results="$work/results"
(
  while true; do
    through_caddy /api/health >> "$results"
    echo >> "$results"
    sleep 0.05
  done
) &
load_pid=$!
deploy bbbbbbb
sleep 1
kill "$load_pid"
wait "$load_pid" 2> /dev/null || true
load_pid=
total="$(grep -c . "$results")"
failed="$(grep -vc '^200$' "$results" || true)"
log "$total requests during the switch, $failed failed"
((total > 10)) || fail "too few requests ran during the switch"
((failed == 0)) || fail "requests failed during the switch: $(sort "$results" | uniq -c | tr '\n' ' ')"
second="$(cat state/active-slot)"
[[ "$second" != "$first" ]] || fail "the active slot did not change"
[[ "$(cat "state/$second.image")" == "$IMAGE_REPOSITORY:bbbbbbb" ]] || fail "slot $second does not run B"
running "$first" && fail "the old slot $first is still running"

# --- 3. a new image that never gets ready ----------------------------------------
log "3. deploying an image that never gets ready"
deploy ccccccc && fail "deploy.sh succeeded with an image that never gets ready"
[[ "$(cat state/active-slot)" == "$second" ]] || fail "the active slot changed"
[[ "$(through_caddy /api/health/ready)" == 200 ]] || fail "B stopped serving"
running "$first" && fail "the unready slot was left running"

# --- 4. a failing migration ---------------------------------------------------------
log "4. deploying an image whose migration fails"
deploy ddddddd && fail "deploy.sh succeeded with a failing migration"
running "$first" && fail "a slot started after the migration failed"
[[ "$(cat state/active-slot)" == "$second" ]] || fail "the active slot changed"
[[ "$(through_caddy /api/health/ready)" == 200 ]] || fail "B stopped serving"

# --- 5. the startup guard in the real image ------------------------------------------
log "5. serve against a database migrate never ran on"
compose exec -T postgres createdb -U prayerteam unmigrated
docker run --detach --name prayerteam-smoke-unmigrated --network prayerteam_default \
  -e NODE_ENV=development -e DATABASE_URL=postgres://prayerteam:prayerteam@postgres:5432/unmigrated \
  "$base_image" > /dev/null
probe="fetch('http://127.0.0.1:3000/api/health/ready').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
for _ in $(seq 1 10); do
  if docker exec prayerteam-smoke-unmigrated node -e "$probe" > /dev/null 2>&1; then
    fail "serve became ready without the pg-boss schema"
  fi
  sleep 1
done
# Captured first: with pipefail, `grep -q` exiting early would fail the pipe.
logs="$(docker logs prayerteam-smoke-unmigrated 2>&1)"
grep -q "pgboss schema (run db:migrate)" <<< "$logs" || fail "serve did not name the missing schema"

log "all checks passed"
