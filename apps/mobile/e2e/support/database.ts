import { testDatabaseUrl } from "@prayerteam/db/testing";

// The API under test has a database of its own, recreated and migrated
// before it starts (prepare-database.mts), so each run begins empty and
// never touches the `pnpm dev` database.
export const e2eDatabaseName = "prayerteam_e2e";
export const e2eDatabaseUrl = testDatabaseUrl(e2eDatabaseName);
