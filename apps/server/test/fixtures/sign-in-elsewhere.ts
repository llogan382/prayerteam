// A second server process for test/rate-limits.test.ts: builds the app on
// the given database, signs in once from the given client address and
// prints the status code.
import { createDatabase } from "@prayerteam/db";
import { buildApp } from "../../src/app.ts";
import { noEmailSender } from "../../src/email.ts";
import { noMinimumVersions } from "../../src/version-check.ts";
import { systemClock } from "pg-boss";

const [databaseUrl, remoteAddress, email, password] = process.argv.slice(2) as [string, string, string, string];
const origin = "http://localhost:8081";
const database = createDatabase({ connectionString: databaseUrl, maxConnections: 1 });
const app = await buildApp({
  logger: false,
  trustProxy: 0,
  minimumVersions: noMinimumVersions,
  database: database.db,
  clock: systemClock,
  auth: {
    secret: "test-secret-at-least-32-characters-long",
    baseUrl: origin,
    trustedOrigins: [origin],
    email: noEmailSender,
    rateLimit: true,
  },
});
const response = await app.inject({
  method: "POST",
  url: "/api/auth/sign-in/email",
  remoteAddress,
  headers: { origin },
  payload: { email, password },
});
// eslint-disable-next-line no-console -- the parent test reads the status from stdout
console.log(response.statusCode);
await app.close();
await database.close();
