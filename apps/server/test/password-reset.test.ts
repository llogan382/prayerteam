import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { App } from "../src/app.ts";
import { me, origin, sentEmails, signIn, testAccount, testApp, testAuthConfig } from "./app.ts";
import { expectProblem } from "./problem.ts";

afterEach(() => vi.useRealTimers());

function requestReset(app: App, email: string) {
  return app.inject({ method: "POST", url: "/api/auth/request-password-reset", headers: { origin }, payload: { email } });
}

// Asks for a reset and reads the token from the link in the latest email,
// as the reset page does from its URL.
async function emailedToken(app: App, email: string): Promise<string> {
  await requestReset(app, email);
  const link = sentEmails(app).at(-1)!.text.match(/https?:\/\/\S+/)![0];
  return new URL(link).searchParams.get("token")!;
}

function resetPassword(app: App, token: string, newPassword: string) {
  return app.inject({ method: "POST", url: "/api/auth/reset-password", headers: { origin }, payload: { token, newPassword } });
}

describe("password reset request", () => {
  it("emails a known address one link to the web app's reset page", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const response = await requestReset(app, account.email);
    expect(response.statusCode).toBe(200);
    const emails = sentEmails(app);
    expect(emails).toHaveLength(1);
    expect(emails[0]).toMatchObject({ to: account.email, subject: "Reset your Prayer Team password" });
    const links = emails[0]!.text.match(/https?:\/\/\S+/g);
    expect(links).toHaveLength(1);
    expect(links![0]).toMatch(new RegExp(`^${origin}/reset-password\\?token=\\w+$`));
    expect(emails[0]!.html).toContain(links![0]);
  });

  it("sends nothing for an unknown email, and answers exactly as for a known one", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const known = await requestReset(app, account.email);
    const unknown = await requestReset(app, "nobody@example.org");
    expect(unknown.statusCode).toBe(known.statusCode);
    expect(unknown.json()).toEqual(known.json());
    expect(sentEmails(app).map((email) => email.to)).toEqual([account.email]);
  });

  it("answers a known email without waiting for the email to send", async () => {
    // A known email that waited on SES would take visibly longer than an
    // unknown one, and show who has an Account.
    let finishSending!: () => void;
    const slow = { send: () => new Promise<void>((resolve) => (finishSending = resolve)) };
    const app = await testApp({ auth: { ...testAuthConfig(origin), email: slow } });
    const account = await testAccount(app);
    const known = await Promise.race([requestReset(app, account.email), sleep(1000).then(() => "still waiting")]);
    expect(known).not.toBe("still waiting");
    finishSending();
  });

  it("gives the same answer when the email fails to send", async () => {
    const failing = { send: () => Promise.reject(new Error("SES is down")) };
    const app = await testApp({ auth: { ...testAuthConfig(origin), email: failing } });
    const account = await testAccount(app);
    const known = await requestReset(app, account.email);
    const unknown = await requestReset(app, "nobody@example.org");
    expect(known.statusCode).toBe(200);
    expect(known.json()).toEqual(unknown.json());
  });
});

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
