# Prayer Team

One Expo app for iOS, Android and the web (ADR 0001), a Fastify API (ADR 0002) and AWS hosting defined in CDK (ADR 0005), in one pnpm + Turborepo workspace.

Needs Node 24 (`.nvmrc`), pnpm 12 (`packageManager`; run `corepack enable` once) and Docker, for the local Postgres (port 54320) and Mailpit in `compose.yaml`. Every email the API sends locally, such as a password reset, lands in Mailpit at http://localhost:8025.

## Commands

Run from the repository root.

| Command           | What it does                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm install`    | Install every workspace package.                                                                                                                                                                                                                                                                                                                                             |
| `pnpm dev`        | Start Postgres and Mailpit (Docker Compose), then the API (`node --watch`, port 3000) and the Expo dev server together. The web app reaches `/api` through the dev server's proxy.                                                                                                                                                                                           |
| `pnpm db:migrate` | Apply the committed migrations in `packages/db/migrations` to the local database.                                                                                                                                                                                                                                                                                            |
| `pnpm db:seed`    | Create the demo Church in the local database: two Teams, the Church Admin "Sam Demo" (`demo@prayerteam.example`), three Members and sample Prayer Requests, all with the password `pray-for-one-another`. Safe to run again: it does nothing once `demo@prayerteam.example` exists, so a database seeded before the demo Church needs `docker compose down --volumes` first. |
| `pnpm generate`   | Write `apps/server/openapi.json` from the routes, then the typed client in `packages/api-client`. Commit both; CI fails if they are stale.                                                                                                                                                                                                                                   |
| `pnpm typecheck`  | Type-check every package that has a `typecheck` script.                                                                                                                                                                                                                                                                                                                      |
| `pnpm test`       | Unit and integration tests: the API through `inject()` and `packages/db`, both against real Postgres (start it with `docker compose up -d`), and the CDK assertions.                                                                                                                                                                                                         |
| `pnpm export:web` | Build the static web app into `apps/mobile/dist`.                                                                                                                                                                                                                                                                                                                            |
| `pnpm test:e2e`   | Build the web app, start the API on a freshly migrated `prayerteam_e2e` database and a CloudFront-like static server, and run Playwright in Chromium and WebKit. Needs the Compose Postgres and Mailpit running; the password reset tests read their email from Mailpit.                                                                                                     |
| `pnpm run ci`     | Everything CI runs: `typecheck`, `test`, `db:check` (`drizzle-kit check`), `synth:check` (CDK synth with no AWS access) and `test:e2e`.                                                                                                                                                                                                                                      |

`lint`, `format` and `format:check` arrive with #29.

## Packages

| Path                  | Package                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| `apps/mobile`         | The Expo app (`expo start`; EAS profiles in `eas.json`).                                        |
| `apps/server`         | The API. Runs its TypeScript directly on Node, with no build step.                              |
| `packages/domain`     | Zod schemas and types shared by the app and the API.                                            |
| `packages/api-client` | The typed API client generated from `openapi.json`.                                             |
| `packages/db`         | The Drizzle schema, the committed SQL migrations and the real-Postgres test harness.            |
| `infra`               | AWS CDK stacks. `deploy/` holds the files that run on the API instance; see `deploy/README.md`. |
