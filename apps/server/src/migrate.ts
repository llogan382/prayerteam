// The production image's `migrate` command (#34): applies the Drizzle
// migrations, then the pg-boss schema, to the same database `serve` uses,
// and exits non-zero on any failure. deploy.sh runs it as a one-off
// container before starting a new slot.
import { migrateDatabase } from "@prayerteam/db";
import { productionConnection } from "./production/config.ts";
import { awsSettingsSource } from "./production/settings-source.ts";
import { localConfig, required } from "./server-config.ts";

const connection =
  process.env.NODE_ENV === "production"
    ? await productionConnection(process.env, awsSettingsSource(required(process.env, "AWS_REGION")))
    : localConfig(process.env).connection;

await migrateDatabase(connection);
// eslint-disable-next-line no-console -- a command: this is its output
console.log("Migrated the database and the pg-boss schema");
