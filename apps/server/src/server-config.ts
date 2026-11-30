// What main.ts needs to start the server: where the database is, and the
// app factory's settings that differ between local and production. Built
// from env vars locally (localConfig) and from SSM and Secrets Manager in
// production (production/config.ts, #34).
import { type Connection, localDatabaseUrl } from "@prayerteam/db";
import { MinimumVersions } from "@prayerteam/domain";
import type { AppConfig } from "./config.ts";
import { type EmailSender, smtpEmailSender } from "./email.ts";
import { expoPushSender, unconfiguredPushSender } from "./notifications/push-sender.ts";

export interface ServerConfig {
  // The app's pool and the job runner's both use it.
  connection: Connection;
  app: Pick<AppConfig, "trustProxy" | "minimumVersions" | "auth" | "push">;
}

export type Environment = Record<string, string | undefined>;

// A required environment variable: missing, startup stops naming it.
export function required(env: Environment, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

// How many proxies to trust in X-Forwarded-For (AppConfig.trustProxy).
export function proxyHops(value: string): number {
  const hops = Number(value);
  if (!Number.isInteger(hops) || hops < 0) throw new Error(`TRUST_PROXY_HOPS must be a whole number, got ${value}`);
  return hops;
}

// Development defaults, so `pnpm dev` works with no setup: the Compose
// Postgres, Mailpit and the web app on the Expo dev server, which proxies
// /api. Playwright overrides some of them.
export function localConfig(env: Environment): ServerConfig {
  const baseUrl = env.AUTH_BASE_URL ?? "http://localhost:8081";
  const email: EmailSender = smtpEmailSender({
    host: env.SMTP_HOST ?? "127.0.0.1",
    port: Number(env.SMTP_PORT ?? "1025"),
    from: env.EMAIL_FROM ?? "Prayer Team <no-reply@prayerteam.example>",
  });
  const minimumVersions = MinimumVersions.parse({
    ios: env.MIN_VERSION_IOS ?? "0.0.0",
    android: env.MIN_VERSION_ANDROID ?? "0.0.0",
  });
  return {
    connection: { connectionString: env.DATABASE_URL ?? localDatabaseUrl("prayerteam") },
    app: {
      trustProxy: proxyHops(env.TRUST_PROXY_HOPS ?? "0"),
      minimumVersions: () => minimumVersions,
      // Expo's access token (#22): without one, nothing is sent and the
      // in-app list works the same.
      push: env.EXPO_ACCESS_TOKEN ? expoPushSender(env.EXPO_ACCESS_TOKEN) : unconfiguredPushSender(),
      auth: {
        secret: env.AUTH_SECRET ?? "development-only-secret-not-for-production",
        baseUrl,
        trustedOrigins: (env.AUTH_TRUSTED_ORIGINS ?? baseUrl).split(","),
        email,
        rateLimit: true,
      },
    },
  };
}
