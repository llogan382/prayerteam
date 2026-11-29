import { setTimeout as sleep } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { origin, sentEmails, testAccount, testApp, testAuthConfig } from "./app.ts";
import { requestReset } from "./password-reset.ts";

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
