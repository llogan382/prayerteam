import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appOrigin } from "../src/auth/accounts.ts";
import { me, signIn, testAccount, testApp } from "./app.ts";
import { expectProblem } from "./problem.ts";

describe("native apps", () => {
  it("authenticate with the session the Expo plugin stores and sends as a cookie header", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    // The Expo client sends no Origin; it names the app's scheme instead.
    const native = { "expo-origin": appOrigin };
    const { response, cookie } = await signIn(app, account.email, account.password, native);
    expect(response.statusCode).toBe(200);
    const result = await me(app, cookie, native);
    expect(result.statusCode).toBe(200);
    expect(result.json()).toMatchObject({ id: account.id });

    // A cookie-authenticated auth request from the app passes the origin check.
    const signOut = await app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { ...native, cookie: cookie! },
    });
    expect(signOut.statusCode).toBe(200);
    expectProblem(await me(app, cookie, native), "unauthenticated");
  });
});

describe("trusted origins", () => {
  it("include the app's own URL scheme, as app.json sets it", () => {
    const appConfig = JSON.parse(readFileSync(new URL("../../mobile/app.json", import.meta.url), "utf8"));
    expect(appOrigin).toBe(`${appConfig.expo.scheme}://`);
  });

  it("refuse a cookie-authenticated auth request from another site", async () => {
    const app = await testApp();
    const account = await testAccount(app);
    const { cookie } = await signIn(app, account.email, account.password);
    const response = await app.inject({
      method: "POST",
      url: "/api/auth/sign-out",
      headers: { origin: "https://attacker.example", cookie: cookie! },
    });
    expect(response.statusCode).toBe(403);
    expect((await me(app, cookie)).statusCode).toBe(200);
  });
});
