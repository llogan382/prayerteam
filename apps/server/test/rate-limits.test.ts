import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { App } from "../src/app.ts";
import { origin, testAccount, testApp, testAuthConfig, testDatabaseUrl } from "./app.ts";

afterEach(() => vi.useRealTimers());

// Rate limiting is off in the other test files, which sign in many times
// from one address; here it is on, as in production.
const rateLimitedApp = () => testApp({ auth: { ...testAuthConfig(origin), rateLimit: true } });

// Each test is its own client address, so their limits never meet.
const clientAddress = () => `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

function signInFrom(app: App, remoteAddress: string, email: string, password: string, headers: Record<string, string> = {}) {
  return app.inject({ method: "POST", url: "/api/auth/sign-in/email", remoteAddress, headers: { origin, ...headers }, payload: { email, password } });
}

// Sends until refused with 429, at most 100 times; returns the attempt that
// was refused. Every earlier answer must be `expected`.
async function untilRefused(send: (attempt: number) => Promise<{ statusCode: number }>, expected: number): Promise<number> {
  for (let attempt = 1; attempt <= 100; attempt++) {
    const { statusCode } = await send(attempt);
    if (statusCode === 429) return attempt;
    expect(statusCode, `attempt ${attempt}`).toBe(expected);
  }
  throw new Error("Never rate limited");
}

const exhaustSignIn = (app: App, address: string, email: string) =>
  untilRefused(() => signInFrom(app, address, email, "not the password"), 401);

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
    const spoofed = await signInFrom(app, address, account.email, account.password, { "x-forwarded-for": clientAddress() });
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
    expect((await signInFrom(app, caddy, account.email, account.password, viaProxies(clientAddress()))).statusCode).toBe(200);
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

describe("password reset rate limits", () => {
  it("allow 3 reset requests in 15 minutes, so nobody can flood an inbox", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T09:00:00Z") });
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    const address = clientAddress();
    const request = () =>
      app.inject({ method: "POST", url: "/api/auth/request-password-reset", remoteAddress: address, headers: { origin }, payload: { email: account.email } });
    expect(await untilRefused(request, 200)).toBe(4);
    vi.setSystemTime(Date.now() + 14 * 60 * 1000);
    expect((await request()).statusCode, "14 minutes later").toBe(429);
    vi.setSystemTime(Date.now() + 2 * 60 * 1000);
    expect((await request()).statusCode, "16 minutes later").toBe(200);
  });

  it("allow 10 reset submissions in 15 minutes, so tokens can't be guessed", async () => {
    const app = await rateLimitedApp();
    const address = clientAddress();
    const submit = (attempt: number) =>
      app.inject({
        method: "POST",
        url: "/api/auth/reset-password",
        remoteAddress: address,
        headers: { origin },
        payload: { token: `guess-${attempt}`, newPassword: "a brand new passphrase" },
      });
    expect(await untilRefused(submit, 400)).toBe(11);
  });
});
