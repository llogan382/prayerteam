// The server's entry point: reads config from the environment, builds the
// app and listens. Nothing else listens; tests use buildApp directly.
import { createDatabase, localDatabaseUrl } from "@prayerteam/db";
import { MinimumVersions } from "@prayerteam/domain";
import { systemClock } from "pg-boss";
import { buildApp } from "./app.ts";
import { type EmailSender, sesEmailSender, smtpEmailSender } from "./email.ts";
import { expoPushSender, unconfiguredPushSender } from "./notifications/push-sender.ts";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`PORT must be a port number, got ${JSON.stringify(process.env.PORT)}`);
}
const host = process.env.HOST ?? "0.0.0.0";

// Fixed minimums from the environment for now; production reads them from
// SSM and refreshes them (#34). Invalid values stop startup.
const minimumVersions = MinimumVersions.parse({
  ios: process.env.MIN_VERSION_IOS ?? "0.0.0",
  android: process.env.MIN_VERSION_ANDROID ?? "0.0.0",
});

// Development defaults, so `pnpm dev` works with no setup: the Compose
// Postgres and the web app on the Expo dev server, which proxies /api. In
// production each is required (#34 builds this config from SSM).
const production = process.env.NODE_ENV === "production";
function setting(name: string, developmentDefault: string): string {
  const value = process.env[name];
  if (value) return value;
  if (production) throw new Error(`${name} must be set`);
  return developmentDefault;
}

const databaseUrl = setting("DATABASE_URL", localDatabaseUrl("prayerteam"));
const database = createDatabase({ connectionString: databaseUrl });
const baseUrl = setting("AUTH_BASE_URL", "http://localhost:8081");

// The proxies in front of the server: 2 in production (deploy/README.md).
function proxyHops(): number {
  const hops = Number(setting("TRUST_PROXY_HOPS", "0"));
  if (!Number.isInteger(hops) || hops < 0) throw new Error(`TRUST_PROXY_HOPS must be a whole number, got ${hops}`);
  return hops;
}

// SES in production (ADR 0005); SMTP to the Compose Mailpit in local dev
// and Playwright (#32).
function emailSender(): EmailSender {
  const transport = setting("EMAIL_TRANSPORT", "smtp");
  const from = setting("EMAIL_FROM", "Prayer Team <no-reply@prayerteam.example>");
  if (transport === "ses") return sesEmailSender({ region: setting("AWS_REGION", "us-east-1"), from });
  if (transport === "smtp") {
    return smtpEmailSender({
      host: setting("SMTP_HOST", "127.0.0.1"),
      port: Number(setting("SMTP_PORT", "1025")),
      from,
    });
  }
  throw new Error(`EMAIL_TRANSPORT must be "ses" or "smtp", got ${JSON.stringify(transport)}`);
}

// Expo Push Service's access token (#22). Local development and Playwright
// have none, so nothing is sent; the in-app list works the same.
const expoAccessToken = setting("EXPO_ACCESS_TOKEN", "");

const app = await buildApp({
  logger: { level: process.env.LOG_LEVEL ?? "info" },
  trustProxy: proxyHops(),
  minimumVersions: () => minimumVersions,
  database: database.db,
  clock: systemClock,
  // Jobs run in this process, locally too (ADR 0005).
  jobRunner: { connectionString: databaseUrl },
  push: expoAccessToken ? expoPushSender(expoAccessToken) : unconfiguredPushSender(),
  auth: {
    secret: setting("AUTH_SECRET", "development-only-secret-not-for-production"),
    baseUrl,
    trustedOrigins: setting("AUTH_TRUSTED_ORIGINS", baseUrl).split(","),
    email: emailSender(),
    rateLimit: true,
  },
});

// Docker and `node --watch` stop the process with SIGTERM or SIGINT; close
// Fastify so in-flight requests finish first.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    app.log.info({ signal }, "shutting down");
    void app
      .close()
      .then(() => database.close())
      .then(() => process.exit(0));
  });
}

await app.listen({ port, host });
