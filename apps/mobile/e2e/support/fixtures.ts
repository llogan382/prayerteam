// Fixtures for the signed-in flows (#32, #33). Each test gets its own Account,
// made through Create Account (the Accounts module), as the seed and the
// joining flows make them, or builds its own Church with the server's
// fixture builder, as the server's own tests do. Each test also gets its own
// client address, so Better Auth's sign-in rate limits never trip across
// tests.
import { type BrowserContext, type Page, expect, test as base } from "@playwright/test";
import { createDatabase } from "@prayerteam/db";
import { type Accounts, createAccounts, offlineAuthConfig } from "@prayerteam/server/src/auth/accounts.ts";
import { createFixtureBuilder } from "@prayerteam/server/src/fixtures.ts";
import { e2eDatabaseUrl } from "./database.ts";

export interface TestAccount {
  email: string;
  password: string;
  displayName: string;
}

// Rate limits count per client address (apps/server/src/auth/rate-limits.ts).
// The e2e API trusts one proxy hop (playwright.config.mts), so like
// CloudFront in production, the X-Forwarded-For a browser sends is its
// address.
function clientAddressHeaders(): Record<string, string> {
  const octet = () => Math.floor(Math.random() * 256);
  return { "x-forwarded-for": `10.${octet()}.${octet()}.${octet()}` };
}

export type FixtureBuilder = ReturnType<typeof createFixtureBuilder>;

export const test = base.extend<
  { account: TestAccount; otherDevice: () => Promise<Page> },
  { accounts: Accounts; fixtures: FixtureBuilder }
>({
  accounts: [
    async ({}, use) => {
      const database = createDatabase({ connectionString: e2eDatabaseUrl, maxConnections: 2 });
      await use(createAccounts(database.db, offlineAuthConfig));
      await database.close();
    },
    { scope: "worker" },
  ],
  // Churches, Teams, Members and Prayer Requests on the e2e API's database.
  fixtures: [
    async ({}, use) => {
      const database = createDatabase({ connectionString: e2eDatabaseUrl, maxConnections: 2 });
      await use(createFixtureBuilder(database.db, createAccounts(database.db, offlineAuthConfig)));
      await database.close();
    },
    { scope: "worker" },
  ],
  account: async ({ accounts }, use) => {
    const id = crypto.randomUUID().slice(0, 8);
    const account = {
      email: `ann-${id}@example.org`,
      password: "correct horse battery",
      displayName: `Ann ${id}`,
    };
    await accounts.create(account);
    await use(account);
  },
  // A second browser, as a second device would be: its own cookies and its
  // own client address. Closed when the test ends: WebKit slows to a crawl
  // with signed-in pages left open, so leaking them across a worker's tests
  // timed later tests out.
  otherDevice: async ({ browser, baseURL }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async () => {
      const context = await browser.newContext({ baseURL, extraHTTPHeaders: clientAddressHeaders() });
      contexts.push(context);
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
  extraHTTPHeaders: async ({ extraHTTPHeaders }, use) => {
    await use({ ...extraHTTPHeaders, ...clientAddressHeaders() });
  },
});

export { expect };

// Signs in and waits for the Team feed.
export async function signInToFeed(page: Page, who: { email: string; password: string }): Promise<void> {
  await signIn(page, who.email, who.password);
  await expect(page.getByTestId("feed")).toBeVisible();
}

export async function signIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/sign-in");
  await page.getByTestId("sign-in-email").fill(email);
  await page.getByTestId("sign-in-password").fill(password);
  await page.getByTestId("sign-in-submit").click();
}
