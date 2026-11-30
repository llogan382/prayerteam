import { describe, expect, it } from "vitest";
import type { App } from "../src/app.ts";
import { me, origin, sessionCookie, signIn, testAccount, testApp } from "./app.ts";
import { expectProblem } from "./problem.ts";

// What the settings screen sends. Better Auth's client can also send
// revokeOtherSessions, which must not matter.
function changePassword(
  app: App,
  cookie: string,
  body: { currentPassword: string; newPassword: string; revokeOtherSessions?: boolean },
) {
  return app.inject({ method: "POST", url: "/api/auth/change-password", headers: { origin, cookie }, payload: body });
}

const newPassword = "a brand new passphrase";

describe("changing the password", () => {
  it("keeps this device signed in, signs out every other one, and the new password signs in", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const here = await signIn(app, account.email, account.password);
    const elsewhere = await signIn(app, account.email, account.password);

    const response = await changePassword(app, here.cookie!, { currentPassword: account.password, newPassword });
    expect(response.statusCode).toBe(200);

    // This device carries on with the new session cookie the change answered with.
    const { cookie: stillHere } = sessionCookie(response);
    expect((await me(app, stillHere)).statusCode).toBe(200);
    expectProblem(await me(app, elsewhere.cookie), "unauthenticated");
    expect((await signIn(app, account.email, newPassword)).response.statusCode).toBe(200);
    expect((await signIn(app, account.email, account.password)).response.statusCode).toBe(401);
  });

  it("signs the other devices out even when the client asks it not to", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const here = await signIn(app, account.email, account.password);
    const elsewhere = await signIn(app, account.email, account.password);
    await changePassword(app, here.cookie!, {
      currentPassword: account.password,
      newPassword,
      revokeOtherSessions: false,
    });
    expectProblem(await me(app, elsewhere.cookie), "unauthenticated");
  });

  it("needs the current password: a wrong one changes nothing", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const here = await signIn(app, account.email, account.password);
    const elsewhere = await signIn(app, account.email, account.password);
    const response = await changePassword(app, here.cookie!, { currentPassword: "not the password", newPassword });
    expect(response.statusCode).toBe(400);
    expect((await me(app, here.cookie)).statusCode).toBe(200);
    expect((await me(app, elsewhere.cookie)).statusCode).toBe(200);
    expect((await signIn(app, account.email, account.password)).response.statusCode).toBe(200);
    expect((await signIn(app, account.email, newPassword)).response.statusCode).toBe(401);
  });
});
