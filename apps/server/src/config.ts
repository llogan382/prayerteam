import type { Database } from "@prayerteam/db";
import type { FastifyPluginCallback, FastifyServerOptions } from "fastify";
import type { AuthConfig } from "./auth/accounts.ts";
import type { AnyJob, Clock } from "./jobs/define.ts";
import type { JobRunnerConfig } from "./jobs/runner.ts";
import type { PushSender } from "./notifications/push-sender.ts";
import type { MinimumVersionsProvider } from "./version-check.ts";

// Everything the app needs from outside, passed in so tests can build an
// instance with their own config. Only main.ts reads the environment.
export interface AppConfig {
  logger: FastifyServerOptions["logger"];
  // How many proxies in front of the server to trust in X-Forwarded-For,
  // so request.ip, which rate limits count by, is the client's address:
  // 2 in production (CloudFront, then Caddy: deploy/README.md), 0 when
  // clients connect directly.
  trustProxy: number;
  // The iOS and Android minimum app versions, read on every checked request.
  minimumVersions: MinimumVersionsProvider;
  // The app's Postgres (packages/db). Better Auth's tables live there too.
  database: Database;
  auth: AuthConfig;
  // The one clock (#34): pg-boss's systemClock in production, a TestClock
  // in tests. Everything time-based reads it.
  clock: Clock;
  // The background-job runner (#34). Absent, it is off, and enqueueing
  // throws: the OpenAPI generator, the seed and tests without jobs.
  jobRunner?: JobRunnerConfig;
  // Push notifications (#22): Expo in production. Absent, nothing is sent
  // (local development and Playwright, which have no Expo access token).
  push?: PushSender;
  // Email Invite sends and resends per sender per day (#43). Default 50.
  emailInviteDailyLimit?: number;
  // Extra jobs for tests only, next to the app's own.
  testJobs?: readonly AnyJob[];
  // Extra routes under /api for tests only, such as a handler that throws
  // or returns undeclared fields. Protected like every route unless they set
  // `config: { public: true }`. Production never sets it.
  testRoutes?: FastifyPluginCallback;
}
