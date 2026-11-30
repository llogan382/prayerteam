import type { MeResponse } from "@prayerteam/domain";
import { describe, expect, test } from "vitest";
import type { App } from "../src/app.ts";
import { fixtures, testApp } from "./app.ts";
import { viewInvite } from "./invites.ts";
import { type Client, signedIn, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

async function setUp() {
  const app = await testApp();
  const church = await testChurch(app, {
    name: "Grace Fellowship",
    teams: ["Youth"],
    members: { pat: { churchAdmin: true }, ann: { teams: ["Youth"] } },
  });
  const invite = (email: string, carriesChurchAdmin = false) =>
    fixtures(app).emailInvite(church, { email, carriesChurchAdmin });
  return { app, church, invite };
}

const accept = (client: Client, token: string) => client.post(`/api/email-invites/by-token/${token}/accept`);
const memberOf = async (client: Client) => ((await client.get("/api/me")).json() as MeResponse).member;

async function accountClient(app: App) {
  const account = await fixtures(app).account();
  return { account, client: await signedIn(app, account) };
}

describe("accepting with an existing Account", () => {
  test("the invited Account, signed in, joins the default Team; a repeat changes nothing", async () => {
    const { app, church, invite } = await setUp();
    const { account, client } = await accountClient(app);
    const token = await invite(account.email);

    expect((await accept(client, token)).json()).toEqual({
      church: { id: church.id, name: "Grace Fellowship" },
      defaultTeamId: church.teams.Everyone,
    });
    expect((await accept(client, token)).statusCode).toBe(200);

    const member = await memberOf(client);
    expect(member!.church.id).toBe(church.id);
    expect(member!.teams.filter((team) => team.isMember).map((team) => team.name)).toEqual(["Everyone"]);
  });

  test("another Account gets invite_for_another_account, and no session gets 401", async () => {
    const { app, invite } = await setUp();
    const { client } = await accountClient(app);
    const token = await invite("someone-else@example.org");

    expectProblem(await accept(client, token), "invite_for_another_account");
    expectProblem(
      await app.inject({ method: "POST", url: `/api/email-invites/by-token/${token}/accept` }),
      "unauthenticated",
    );
  });

  test("a Member of another Church is refused, and the invite waits until they've left", async () => {
    const { app, invite } = await setUp();
    const other = await testChurch(app, { name: "Elsewhere", members: { zed: {} } });
    const token = await invite(other.members.zed.email);

    expectProblem(await accept(other.as.zed, token), "already_in_another_church");
    expect((await viewInvite(app, token)).statusCode).toBe(200);

    await fixtures(app).removeMember(other.members.zed.id);
    expect((await accept(other.as.zed, token)).statusCode).toBe(200);
  });

  test("a Member of the same Church accepting an ordinary invite keeps everything as it was", async () => {
    const { church, invite } = await setUp();
    const token = await invite(church.members.ann.email);

    expect((await accept(church.as.ann, token)).statusCode).toBe(200);

    const member = await memberOf(church.as.ann);
    expect(member!.isChurchAdmin).toBe(false);
    expect(member!.teams.filter((team) => team.isMember).map((team) => team.name)).toEqual(["Youth"]);
  });

  test("a used invite can't make a new Member after its Account has left", async () => {
    const { app, invite } = await setUp();
    const { account, client } = await accountClient(app);
    const token = await invite(account.email);
    await accept(client, token);

    await fixtures(app).removeMember((await memberOf(client))!.id);

    expectProblem(await accept(client, token), "invite_used");
    expect(await memberOf(client)).toBeNull();
  });

  test("two accepts at once make one Member", async () => {
    const { app, invite } = await setUp();
    const { account, client } = await accountClient(app);
    const token = await invite(account.email);

    const responses = await Promise.all([accept(client, token), accept(client, token)]);

    expect(responses.map((response) => response.statusCode)).toEqual([200, 200]);
    expect((await memberOf(client))!.teams.filter((team) => team.isMember)).toHaveLength(1);
  });
});
