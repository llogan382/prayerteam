// The server's entry point (`serve` in the production image): builds the
// config, then the app, and listens. Nothing else listens; tests use
// buildApp directly.
import { createDatabase } from "@prayerteam/db";
import { systemClock } from "pg-boss";
import { buildApp } from "./app.ts";
import { productionConfig } from "./production/config.ts";
import { awsSettingsSource } from "./production/settings-source.ts";
import { localConfig, required } from "./server-config.ts";

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(`PORT must be a port number, got ${JSON.stringify(process.env.PORT)}`);
}
const host = process.env.HOST ?? "0.0.0.0";

// From SSM and Secrets Manager in production, from env vars with
// development defaults locally (#34). A missing setting stops startup here,
// naming it, so the deploy's readiness check fails.
const config =
  process.env.NODE_ENV === "production"
    ? await productionConfig(process.env, awsSettingsSource(required(process.env, "AWS_REGION")), systemClock)
    : localConfig(process.env);

const database = createDatabase(config.connection);
const app = await buildApp({
  logger: { level: process.env.LOG_LEVEL ?? "info" },
  database: database.db,
  clock: systemClock,
  // Jobs run in this process, locally too (ADR 0005).
  jobRunner: config.connection,
  ...config.app,
});

// Docker and `node --watch` stop the process with SIGTERM or SIGINT; close
// Fastify so in-flight requests and jobs finish first.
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
