#!/usr/bin/env bash
# Runs deploy.sh on the API instance through the deploy SSM document, waits
# for it, prints its output and fails if it failed (#34). Used by
# .github/workflows/deploy.yml.
#
#   run-deploy-command.sh <document> <instance-id> <sha>
#
# `aws ssm wait command-executed` gives up after about 100 seconds, and a
# deploy can take longer (the document allows 900), so this polls.
set -euo pipefail

document="${1:?document}" instance="${2:?instance id}" sha="${3:?sha}"

command_id="$(aws ssm send-command --document-name "$document" --instance-ids "$instance" \
  --parameters "sha=$sha" --comment "deploy $sha" --query Command.CommandId --output text)"
echo "SSM command $command_id: deploying $sha to $instance"

invocation() {
  aws ssm get-command-invocation --command-id "$command_id" --instance-id "$instance" --query "$1" --output text
}

status=Pending
deadline=$((SECONDS + 960))
while [[ "$status" =~ ^(Pending|InProgress|Delayed)$ ]]; do
  if ((SECONDS >= deadline)); then
    echo "::error::The deploy command did not finish in time (last status: $status)"
    exit 1
  fi
  sleep 10
  # Right after send-command the invocation may not exist yet.
  status="$(invocation Status 2> /dev/null || echo Pending)"
done

echo "::group::deploy.sh output"
invocation StandardOutputContent
invocation StandardErrorContent
echo "::endgroup::"

if [[ "$status" != Success ]]; then
  echo "::error::deploy.sh failed on the instance ($status); the previous release keeps serving"
  exit 1
fi
echo "Deployed $sha"
