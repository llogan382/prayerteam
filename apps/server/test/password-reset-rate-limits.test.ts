import { afterEach, describe, expect, it, vi } from "vitest";
import { origin, testAccount } from "./app.ts";
import { clientAddress, rateLimitedApp, untilRefused } from "./rate-limits.ts";

afterEach(() => vi.useRealTimers());

describe("password reset rate limits", () => {
  it("allow 3 reset requests in 15 minutes, so nobody can flood an inbox", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T09:00:00Z") });
    const app = await rateLimitedApp();
    const account = await testAccount(app);
    const address = clientAddress();
    const request = () =>
      app.inject({
        method: "POST",
        url: "/api/auth/request-password-reset",
        remoteAddress: address,
        headers: { origin },
        payload: { email: account.email },
      });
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
