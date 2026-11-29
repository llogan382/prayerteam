import { afterEach, describe, expect, it, vi } from "vitest";
import { me, signIn, testAccount, testApp } from "./app.ts";
import { emailedToken, resetPassword } from "./password-reset.ts";
import { expectProblem } from "./problem.ts";

afterEach(() => vi.useRealTimers());

describe("resetting the password with the emailed token", () => {
  const newPassword = "a brand new passphrase";

  it("sets the new password: it signs in and the old one no longer does", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const token = await emailedToken(app, account.email);
    expect((await resetPassword(app, token, newPassword)).statusCode).toBe(200);
    expect((await signIn(app, account.email, newPassword)).response.statusCode).toBe(200);
    expect((await signIn(app, account.email, account.password)).response.statusCode).toBe(401);
  });

  it("signs out every device that was signed in", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const phone = await signIn(app, account.email, account.password);
    const laptop = await signIn(app, account.email, account.password);
    await resetPassword(app, await emailedToken(app, account.email), newPassword);
    expectProblem(await me(app, phone.cookie), "unauthenticated");
    expectProblem(await me(app, laptop.cookie), "unauthenticated");
  });

  it("works only once", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const token = await emailedToken(app, account.email);
    expect((await resetPassword(app, token, newPassword)).statusCode).toBe(200);
    expect((await resetPassword(app, token, "yet another passphrase")).statusCode).toBe(400);
    expect((await signIn(app, account.email, newPassword)).response.statusCode).toBe(200);
  });

  it("stops working after an hour", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T09:00:00Z") });
    const app = await testApp();
    const account = await testAccount(app);
    const token = await emailedToken(app, account.email);
    vi.setSystemTime(Date.now() + 61 * 60 * 1000);
    expect((await resetPassword(app, token, newPassword)).statusCode).toBe(400);
    expect((await signIn(app, account.email, account.password)).response.statusCode).toBe(200);
  });

  it("refuses a new password shorter than 8 characters, and keeps the old one", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const token = await emailedToken(app, account.email);
    expect((await resetPassword(app, token, "short")).statusCode).toBe(400);
    expect((await signIn(app, account.email, account.password)).response.statusCode).toBe(200);
  });
});
