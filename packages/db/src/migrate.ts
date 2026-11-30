import { migrate } from "drizzle-orm/node-postgres/migrator";
import { fileURLToPath } from "node:url";
import { PgBoss } from "pg-boss";
import { type Connection, createDatabase, poolConfig } from "./database.ts";

// The committed SQL migrations (`pnpm --filter @prayerteam/db db:generate`).
const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));

// Applies every pending migration, then installs or upgrades pg-boss's
// schema for the pinned pg-boss version (#34); the server starts pg-boss
// with migrate: false. A separate step, never at app start
// (#9, #15): `db:migrate` locally, the image's `migrate` command in
// production (#34), the template database in tests. It uses drizzle-orm's
// migrator rather than the drizzle-kit CLI #9 mentions: it applies the same
// committed SQL, and the production image then needs no dev tooling.
export async function migrateDatabase(connection: Connection): Promise<void> {
  const database = createDatabase({ ...connection, maxConnections: 1 });
  try {
    await migrate(database.db, { migrationsFolder });
  } finally {
    await database.close();
  }
  const boss = new PgBoss({
    ...poolConfig(connection),
    max: 1,
    supervise: false,
    schedule: false,
    registerInstance: false,
  });
  await boss.start();
  await boss.stop({ graceful: false });
}
