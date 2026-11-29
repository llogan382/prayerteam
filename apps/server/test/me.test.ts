import { describe, expect, it } from "vitest";
import { fixtures, me, signIn, testApp } from "./app.ts";
import { testChurch } from "./members.ts";

describe("GET /api/me", () => {
  it("gives an Account with no Church member: null", async () => {
    const app = await testApp();
    const account = await fixtures(app).account();
    const { cookie } = await signIn(app, account.email, account.password);
    expect((await me(app, cookie)).json()).toEqual({
      id: account.id,
      email: account.email,
      displayName: account.displayName,
      member: null,
    });
  });

  it("gives a Member their Church, Church Admin flag and Teams", async () => {
    const app = await testApp();
    const church = await testChurch(app, {
      name: "Grace Fellowship",
      teams: ["Youth"],
      members: { pat: { churchAdmin: true, teams: ["Youth"] } },
    });
    const response = await church.as.pat.get("/api/me");
    expect(response.json()).toEqual({
      id: church.members.pat.accountId,
      email: church.members.pat.email,
      displayName: "Pat",
      member: {
        id: church.members.pat.id,
        church: { id: church.id, name: "Grace Fellowship" },
        isChurchAdmin: true,
        teams: [
          { id: church.teams.Everyone, name: "Everyone", isDefault: true, isMember: false },
          { id: church.teams.Youth, name: "Youth", isDefault: false, isMember: true },
        ],
      },
    });
  });
});
