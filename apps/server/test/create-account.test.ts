import { describe, expect, it } from "vitest";
import { AccountEmailTakenError } from "../src/auth/accounts.ts";
import { origin, signIn, testAccount, testApp } from "./app.ts";

describe("open sign-up", () => {
  it("is closed: the sign-up endpoint refuses and creates no Account", async () => {
    const app = await testApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-up/email",
      headers: { origin },
      payload: { email: "walk-in@example.org", password: "correct horse battery", name: "Walk In" },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    expect((await signIn(app, "walk-in@example.org", "correct horse battery")).response.statusCode).toBe(401);
  });
});

describe("Create Account", () => {
  it("refuses an email that is already taken, whatever its case", async () => {
    const app = await testApp();
    await testAccount(app, { email: "taken@example.org" });
    await expect(testAccount(app, { email: " Taken@Example.org" })).rejects.toThrow(/already/i);
  });

  it("lets only one of two simultaneous creates for the same email succeed", async () => {
    const app = await testApp();
    const results = await Promise.allSettled([
      testAccount(app, { email: "race@example.org" }),
      testAccount(app, { email: "race@example.org" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [rejected] = results.filter((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(AccountEmailTakenError);
  });
});
