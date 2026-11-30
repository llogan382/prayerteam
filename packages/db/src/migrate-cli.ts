// `pnpm db:migrate`: migrates DATABASE_URL (default: the Compose Postgres).
import { localDatabaseUrl } from "./database.ts";
import { migrateDatabase } from "./migrate.ts";

const url = process.env.DATABASE_URL ?? localDatabaseUrl("prayerteam");
await migrateDatabase({ connectionString: url });
// eslint-disable-next-line no-console -- a CLI: this is its output
console.log(`Migrated ${new URL(url).pathname.slice(1)}`);
