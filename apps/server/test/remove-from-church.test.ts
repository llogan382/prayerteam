import type { ChurchMemberList, MeResponse, PrayerRequest, RejoinBarList } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixtures, me, signIn, testApp } from "./app.ts";
import { sendInvite } from "./invites.ts";
import { type Client, signedIn, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { post } from "./prayer-requests.ts";

// Removal from the Church by a Church Admin (#23, slice 3): the
// Church-scope exit, sessions revoked, and the rejoin bar.
const remove = (client: Client, memberId: string) => client.delete(`/api/church/members/${memberId}`);
const bars = async (client: Client): Promise<RejoinBarList["items"]> =>
  (await client.get("/api/church/rejoin-bars")).json().items;
const accept = (client: Client, token: string) => client.post(`/api/email-invites/by-token/${token}/accept`);

async function setUp() {
  const app = await testApp({ jobs: true });
  const church = await testChurch(app, {
    members: { pat: { churchAdmin: true }, amy: { churchAdmin: true }, bob: {}, cat: {} },
  });
  return { app, church };
}

describe("the Members list", () => {
  it("names each Member with an Account, by name, without emails, for Church Admins only", async () => {
    const { church } = await setUp();
    await church.as.cat.delete("/api/church/membership");
    const response = await church.as.pat.get("/api/church/members");
    const teams = [{ id: church.teams.Everyone, name: "Everyone" }];
    expect((response.json() as ChurchMemberList).items).toEqual([
      { id: church.members.amy.id, displayName: "Amy", isChurchAdmin: true, teams },
      { id: church.members.bob.id, displayName: "Bob", isChurchAdmin: false, teams },
      { id: church.members.pat.id, displayName: "Pat", isChurchAdmin: true, teams },
    ]);
    expect(response.body).not.toContain("@");
    expectProblem(await church.as.bob.get("/api/church/members"), "not_church_admin");
  });
});

describe("Remove from Church", () => {
  it("runs the exit, signs them out everywhere, and bars their email", async () => {
    const { app, church } = await setUp();
    const request = await post(church.as.bob, church.teams.Everyone!, "Bob's job");
    const laptop = await signIn(app, church.members.bob.email, church.members.bob.password);

    expect((await remove(church.as.pat, church.members.bob.id)).statusCode).toBe(204);

    expectProblem(await church.as.bob.get("/api/me"), "unauthenticated");
    expectProblem(await me(app, laptop.cookie), "unauthenticated");
    const left: PrayerRequest = (await church.as.cat.get(`/api/prayer-requests/${request.id}`)).json();
    expect(left).toMatchObject({ requester: { kind: "former_member" }, state: "archived" });
    const members: ChurchMemberList = (await church.as.pat.get("/api/church/members")).json();
    expect(members.items.map((item) => item.displayName)).toEqual(["Amy", "Cat", "Pat"]);
    expect(await bars(church.as.amy)).toEqual([
      {
        id: expect.any(String),
        email: church.members.bob.email,
        removedBy: { kind: "member", id: church.members.pat.id, displayName: "Pat" },
        removedAt: expect.any(String),
      },
    ]);
    // The Account stays: Bob signs in again, with no Church.
    const bob = await signedIn(app, church.members.bob);
    expect(((await bob.get("/api/me")).json() as MeResponse).member).toBeNull();
  });

  it("is refused for a Church Admin, yourself included, and not_found outside the Church", async () => {
    const { app, church } = await setUp();
    expectProblem(await remove(church.as.pat, church.members.amy.id), "cannot_remove_church_admin");
    expectProblem(await remove(church.as.pat, church.members.pat.id), "cannot_remove_church_admin");
    const other = await testChurch(app, { name: "Elsewhere", members: { zed: {} } });
    expectProblem(await remove(church.as.pat, other.members.zed.id), "not_found");
    expectProblem(await remove(church.as.pat, randomUUID()), "not_found");
    await church.as.cat.delete("/api/church/membership");
    expectProblem(await remove(church.as.pat, church.members.cat.id), "not_found");
  });

  it("is not_church_admin for a Member, and changes nothing", async () => {
    const { church } = await setUp();
    expectProblem(await remove(church.as.bob, church.members.cat.id), "not_church_admin");
    expect(((await church.as.cat.get("/api/me")).json() as MeResponse).member).not.toBeNull();
  });
});

describe("the rejoin bar", () => {
  it("refuses joining by Email Invite and sending one to the address, until it is lifted", async () => {
    const { app, church } = await setUp();
    const sentBefore = await fixtures(app).emailInvite(church, { email: church.members.bob.email });
    await remove(church.as.pat, church.members.bob.id);
    const bob = await signedIn(app, church.members.bob);

    expectProblem(await accept(bob, sentBefore), "invite_cancelled");
    const sentAfter = await fixtures(app).emailInvite(church, { email: church.members.bob.email });
    expectProblem(await accept(bob, sentAfter), "rejoin_barred");
    expectProblem(
      await church.as.pat.post("/api/church/email-invites", { email: church.members.bob.email.toUpperCase() }),
      "rejoin_barred",
    );
    // Another Church is free to take them.
    const other = await testChurch(app, { name: "Elsewhere", members: { zed: { churchAdmin: true } } });
    expect((await accept(bob, await sendInvite(app, other.as.zed, church.members.bob.email))).statusCode).toBe(200);
    await bob.delete("/api/church/membership");

    const [bar] = await bars(church.as.pat);
    expectProblem(await church.as.bob.delete(`/api/church/rejoin-bars/${bar!.id}`), "unauthenticated");
    expectProblem(await church.as.cat.delete(`/api/church/rejoin-bars/${bar!.id}`), "not_church_admin");
    expectProblem(await other.as.zed.delete(`/api/church/rejoin-bars/${bar!.id}`), "not_found");
    expect((await church.as.pat.delete(`/api/church/rejoin-bars/${bar!.id}`)).statusCode).toBe(204);
    expect(await bars(church.as.pat)).toEqual([]);

    // Lifted: sending is refused only for the invite already waiting, and
    // that one lets them rejoin, as a new Member.
    expectProblem(
      await church.as.pat.post("/api/church/email-invites", { email: church.members.bob.email }),
      "invite_already_pending",
    );
    expect((await accept(bob, sentAfter)).statusCode).toBe(200);
    const rejoined: MeResponse = (await bob.get("/api/me")).json();
    expect(rejoined.member).toMatchObject({ church: { id: church.id } });
    expect(rejoined.member!.id).not.toBe(church.members.bob.id);
  });

  it("lists the remover as Former member once they have left", async () => {
    const { church } = await setUp();
    await remove(church.as.pat, church.members.bob.id);
    await church.as.pat.delete("/api/church/membership");
    expect((await bars(church.as.amy))[0]!.removedBy).toEqual({ kind: "former_member" });
    expectProblem(await church.as.bob.get("/api/church/rejoin-bars"), "unauthenticated");
    expectProblem(await church.as.cat.get("/api/church/rejoin-bars"), "not_church_admin");
  });
});
