import { defineConfig, devices } from "@playwright/test";
import { e2eDatabaseName, e2eDatabaseUrl } from "./e2e/support/database.ts";

const port = 4173;
const apiPort = 4174;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${port}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: [
    // The real API, started from source like production (no build step),
    // on a freshly migrated database of its own. Both native minimums are
    // far above any app version, which the web must ignore
    // (e2e/app-version.spec.ts).
    {
      command: `node e2e/support/prepare-database.mts ${e2eDatabaseName} && node ../server/src/main.ts`,
      env: {
        DATABASE_URL: e2eDatabaseUrl,
        PORT: String(apiPort),
        HOST: "127.0.0.1",
        LOG_LEVEL: "warn",
        MIN_VERSION_IOS: "99.0.0",
        MIN_VERSION_ANDROID: "99.0.0",
        // The web origin the app is served on, which Better Auth trusts.
        AUTH_BASE_URL: `http://localhost:${port}`,
        // The static server stands in for CloudFront, so the X-Forwarded-For
        // a test sends is its client address, as rate limits see it
        // (e2e/support/fixtures.ts). Email goes to Mailpit, the default.
        TRUST_PROXY_HOPS: "1",
      },
      url: `http://127.0.0.1:${apiPort}/api/health`,
      // Never reused: an API left running would skip preparing the database,
      // and could be reading a different one from the fixtures.
      reuseExistingServer: false,
    },
    // Serves the static export the way CloudFront will: every path falls
    // back to index.html, and /api/* goes to the API (ADR 0005).
    {
      command: `node e2e/serve.mts dist ${port} http://127.0.0.1:${apiPort}`,
      url: `http://localhost:${port}`,
      reuseExistingServer: !process.env.CI,
    },
  ],
});
