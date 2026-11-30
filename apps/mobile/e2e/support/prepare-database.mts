// Recreates and migrates the e2e database before the API starts
// (playwright.config.mts). On the Compose Postgres locally, the service
// container in CI (DATABASE_ADMIN_URL).
//
//   node e2e/support/prepare-database.mts <database>
import { prepareDatabase } from "@prayerteam/db/testing";

const database = process.argv[2];
if (!database) throw new Error("Pass the database name");
await prepareDatabase(database);
// eslint-disable-next-line no-console -- a CLI: this is its output
console.log(`Prepared ${database}`);
