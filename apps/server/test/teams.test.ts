import { describe, expect, it } from "vitest";
import { fixtures, me, signIn, testApp } from "./app.ts";
import { signedIn, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

const names = (response: { json(): { items: { name: string }[] } }) => response.json().items.map((team) => team.name);

describe("GET /api/teams", () => {
  it("lists only a Member's own Teams, the default Team first", async () => {
    const app = await testApp();
    const church = await testChurch(app, {
      teams: ["Youth", "Men", "Choir"],
      members: { ann: { teams: ["Youth", "Everyone", "Choir"] } },
    });
    const response = await church.as.ann.get("/api/teams");
    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([
      { id: church.teams.Everyone, name: "Everyone", isDefault: true, isMember: true },
      { id: church.teams.Choir, name: "Choir", isDefault: false, isMember: true },
      { id: church.teams.Youth, name: "Youth", isDefault: false, isMember: true },
    ]);
  });

  it("lists every Team in the Church for a Church Admin, marking the ones they're in", async () => {
    const app = await testApp();
    const church = await testChurch(app, {
      teams: ["Youth", "Men"],
      members: { pat: { churchAdmin: true, teams: ["Men"] } },
    });
    const response = await church.as.pat.get("/api/teams");
    expect(response.json().items).toEqual([
      { id: church.teams.Everyone, name: "Everyone", isDefault: true, isMember: false },
      { id: church.teams.Men, name: "Men", isDefault: false, isMember: true },
      { id: church.teams.Youth, name: "Youth", isDefault: false, isMember: false },
    ]);
  });

  it("never lists another Church's Teams, for a Member or a Church Admin", async () => {
    const app = await testApp();
    await testChurch(app, { name: "Other", teams: ["Elsewhere"], members: { zed: {} } });
    const church = await testChurch(app, { members: { ann: {}, pat: { churchAdmin: true } } });
    expect(names(await church.as.ann.get("/api/teams"))).toEqual(["Everyone"]);
    expect(names(await church.as.pat.get("/api/teams"))).toEqual(["Everyone"]);
  });

  it("refuses an Account with no Church with 403 not_a_member", async () => {
    const app = await testApp();
    const account = await fixtures(app).account();
    const client = await signedIn(app, account);
    expectProblem(await client.get("/api/teams"), "not_a_member");
  });

  it("needs a session", async () => {
    const app = await testApp();
    expectProblem(await app.inject({ method: "GET", url: "/api/teams" }), "unauthenticated");
  });
});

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

describe("the viewer", () => {
  it("is loaded fresh on every request: Team and Church Admin changes apply on the next one", async () => {
    const app = await testApp();
    const church = await testChurch(app, { teams: ["Youth"], members: { ann: {} } });
    const builder = fixtures(app);
    expect(names(await church.as.ann.get("/api/teams"))).toEqual(["Everyone"]);

    await builder.setTeams(church, church.members.ann.id, ["Youth"]);
    expect(names(await church.as.ann.get("/api/teams"))).toEqual(["Youth"]);

    await builder.setChurchAdmin(church.members.ann.id, true);
    expect(names(await church.as.ann.get("/api/teams"))).toEqual(["Everyone", "Youth"]);

    await builder.setChurchAdmin(church.members.ann.id, false);
    expect(names(await church.as.ann.get("/api/teams"))).toEqual(["Youth"]);
  });
});
