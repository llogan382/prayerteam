import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { origin, testAccount, testApp, testAuthConfig, testDatabaseUrl } from "./app.ts";
import { clientAddress, exhaustSignIn, rateLimitedApp, signInFrom, untilRefused } from "./rate-limits.ts";

describe("sign-in rate limit", () => {
  it("allows 10 tries in 15 minutes, then refuses with 429, even the right password", async () => {
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    const address = clientAddress();
    expect(await exhaustSignIn(app, address, account.email)).toBe(11);
    expect((await signInFrom(app, address, account.email, account.password)).statusCode).toBe(429);
  });

  it("is per client: another address can still sign in", async () => {
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    await exhaustSignIn(app, clientAddress(), account.email);
    expect((await signInFrom(app, clientAddress(), account.email, account.password)).statusCode).toBe(200);
  });

  it("can't be escaped by claiming another address in X-Forwarded-For", async () => {
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    const address = clientAddress();
    await exhaustSignIn(app, address, account.email);
    const spoofed = await signInFrom(app, address, account.email, account.password, {
      "x-forwarded-for": clientAddress(),
    });
    expect(spoofed.statusCode).toBe(429);
  });

  it("behind CloudFront and Caddy, counts each client by the address CloudFront saw", async () => {
    // deploy/README.md: two proxies, each appending to X-Forwarded-For.
    const app = await testApp({ auth: { ...testAuthConfig(origin), rateLimit: true }, trustProxy: 2 });
    const account = await testAccount(app);
    const caddy = "172.18.0.2";
    const viaProxies = (client: string, claimed?: string) => ({
      "x-forwarded-for": [...(claimed ? [claimed] : []), client, "130.176.0.1"].join(", "),
    });
    const client = clientAddress();
    await untilRefused(() => signInFrom(app, caddy, account.email, "not the password", viaProxies(client)), 401);
    // Another client through the same proxies is unaffected...
    expect(
      (await signInFrom(app, caddy, account.email, account.password, viaProxies(clientAddress()))).statusCode,
    ).toBe(200);
    // ...and the limited one can't escape by claiming another address first.
    const claimed = viaProxies(client, clientAddress());
    expect((await signInFrom(app, caddy, account.email, account.password, claimed)).statusCode).toBe(429);
  });

  it("is stored in Postgres: a separate server process on the same database refuses too", async () => {
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    const address = clientAddress();
    await exhaustSignIn(app, address, account.email);
    // Better Auth's memory store is per process, so only the database can
    // tell the other process about the limit.
    const { stdout } = await promisify(execFile)(process.execPath, [
      new URL("./fixtures/sign-in-elsewhere.ts", import.meta.url).pathname,
      testDatabaseUrl,
      address,
      account.email,
      account.password,
    ]);
    expect(stdout.trim()).toBe("429");
  });
});
