# Production hosting (ADR 0005)

Two parts, from issue #34:

- `infra/`: every AWS resource, in CDK v2. `PrayerTeamData` holds the VPC, RDS, the certificate and the SES identity, and is termination protected. `PrayerTeamApp` holds the instance, ECR, the web bucket, CloudFront, the GitHub deploy role, logs and patching.
- `deploy/` (this folder): the files that run on the API instance. They are uploaded to the deploy bucket on every deploy and copied to `/opt/prayerteam/` by the deploy SSM document, which then runs `deploy.sh <sha>`.

```
infra:   pnpm --filter @prayerteam/infra test         # CDK assertions, no AWS access
         pnpm --filter @prayerteam/infra typecheck
         pnpm --filter @prayerteam/infra synth -c domain=… -c originDomain=… -c hostedZoneId=… -c hostedZoneName=…
```

Put `domain`, `originDomain`, `hostedZoneId` and `hostedZoneName` in `infra/cdk.json` once the domain is chosen. CI runs `synth:check`, which synthesizes with placeholder values and no AWS access.

## The server image contract

`apps/server/Dockerfile` builds the image from the repo root (`docker buildx build --platform linux/arm64 -f apps/server/Dockerfile .`). `deploy.sh` and `compose.yaml` expect this from it (#31, #32, #34):

|             |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commands    | `serve` (default) starts the server with the job runner on. `migrate` applies Drizzle migrations, then the pg-boss schema, and exits non-zero on failure.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Port        | Listens on `$PORT` inside the container (`SERVER_PORT` in `deploy.sh`). Nothing publishes it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Readiness   | `GET /api/health/ready` gives 200 only when the database answers and the job runner has started. `deploy.sh` probes it with `node -e fetch(...)` inside the container, so the image must have `node` on `PATH`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Shutdown    | On SIGTERM, finish in-flight requests and jobs within `stop_grace_period` in `compose.yaml`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Environment | `serverEnvironment` in `infra/src/app/deploy-document.ts`, written to `/opt/prayerteam/server.env` by the deploy document. `DATABASE_SECRET_ARN` is the RDS-managed secret holding `username` and `password`; the login is re-read after a refused connection, so rotation needs no restart. The Better Auth secret, the Expo access token and the minimum versions (re-read every 5 minutes) come from SSM under `SSM_PREFIX`. The image sets `DATABASE_CA_FILE` to the RDS CA bundle. A missing setting stops startup, naming it (`apps/server/src/production/config.ts`). With `NODE_ENV` other than `production` the server reads local env vars instead, as the smoke test does. |
| Push        | Expo Push Service's access token, with enhanced push security on (#22), is the SSM SecureString `/prayerteam/prod/expo-access-token`, required in production. Locally and in Playwright `EXPO_ACCESS_TOKEN` is optional: without it no push is sent and the in-app notification list works the same.                                                                                                                                                                                                                                                                                                                                                                                  |
| Client IP   | Requests pass through two proxies: CloudFront, then Caddy. Both append to `X-Forwarded-For`, so the server needs `TRUST_PROXY_HOPS=2` (Fastify's `trustProxy`; required in production). The client IP is then the entry CloudFront wrote, not whatever the client sent first.                                                                                                                                                                                                                                                                                                                                                                                                         |
| Memory      | Each slot is capped at 320 MB, with `--max-old-space-size=224`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## First deploy (manual, once)

1. Create these parameters by hand. The stacks only reference their names: CloudFormation can't create `SecureString`s, and a stack-owned minimum version would be reset by a later stack update.
   - `SecureString`s: `/prayerteam/prod/better-auth-secret`, `/prayerteam/prod/expo-access-token`, `/prayerteam/prod/vapid-public-key`, `/prayerteam/prod/vapid-private-key`, and `/prayerteam/prod/cloudfront-origin-secret` (for example `openssl rand -hex 32`).
   - `String`s: `/prayerteam/prod/min-version/ios` and `/prayerteam/prod/min-version/android`, both `0.0.0` to start.
2. `cdk bootstrap aws://<account>/us-east-1`, then `cdk deploy --all` with admin credentials. This creates the GitHub OIDC provider and the `prayerteam-github-deploy` role. It fails if the account already has a GitHub OIDC provider; import or remove that one first. Then set the repository variable `AWS_ACCOUNT_ID` (Settings → Secrets and variables → Actions → Variables), which the deploy workflow uses to name the role.
3. Confirm the ACM certificate validated and the SES DKIM records verified.
4. Run the first `deploy.sh` (the deploy workflow, or `aws ssm send-command` with the deploy document and a pushed SHA).
5. Load the web domain on a phone and a desktop, and sign in once through CloudFront.
6. Check that a Session Manager shell works, and that SSH (port 22) is refused.
7. Switch the CloudFront distribution to the flat-rate free plan in the console. CDK can't set it, so the stack creates it on the standard pay-as-you-go plan.

## Deploying and rolling back

`deploy.sh <sha>` runs blue/green on one box: migrate, start the idle slot, wait for readiness, reload Caddy, stop the old slot, then record the new one. Any failure before the Caddy switch leaves the old slot serving, and the script exits non-zero. Rollback is `deploy.sh <previous-sha>`. On-instance state (the active slot, each slot's image, `upstream.caddy` and `server.env`) lives in `/opt/prayerteam/state/`, which the deploy file copy never touches.

The deploy workflow (`.github/workflows/deploy.yml`) runs on every push to `main`, one at a time. It runs `cdk deploy` if `infra/` changed, builds and pushes the arm64 image tagged with the commit SHA, uploads these files, and runs the deploy document through `.github/scripts/run-deploy-command.sh`, which fails the workflow with `deploy.sh`'s output if it fails. Then it uploads the web build and invalidates CloudFront. It finds the bucket names, distribution ID, instance ID and deploy document from the `PrayerTeamApp` stack outputs. It reads them through the CDK bootstrap lookup role, so the deploy role has no read permissions of its own.

## The smoke test

`deploy/smoke/run.sh <image>` runs the real `deploy.sh`, `compose.yaml` and Caddyfile against local Docker, with Caddy in plain HTTP and a Postgres in place of RDS. It checks a first deploy, a slot switch with no failed requests, an image that never gets ready, a failing migration, and `serve` on a database `migrate` never ran on. CI's `deploy-smoke` job runs it on every PR. It needs Linux (`deploy.sh` uses `flock`).

## Rotating the CloudFront origin secret

CloudFront sends a pinned version of `/prayerteam/prod/cloudfront-origin-secret`, read at `cdk deploy` time. Caddy checks the latest version, read on every `deploy.sh`.

1. `aws ssm put-parameter --overwrite --type SecureString` with a new value, and note its version.
2. Set `originSecretVersion` to that version in `infra/cdk.json` and merge. `cdk deploy` runs, and then `deploy.sh` restarts Caddy with the new value.

`/api/*` gets 403s for the minute or so between the CloudFront update and the Caddy restart.

## Logs

Containers log JSON lines through Docker's `json-file` driver, rotated at 3 × 10 MB, and each line is tagged with its container name. The CloudWatch agent ships them to `/prayerteam/prod/containers`, and ships system logs (through rsyslog, because AL2023 keeps only the journal) to `/prayerteam/prod/system`. Both log groups keep 14 days. The spec asked for Docker's `local` driver, but its files are binary and the agent can't read them.
