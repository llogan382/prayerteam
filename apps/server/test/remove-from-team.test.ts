import type { ChurchMemberList, PrayerRequest } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testApp } from "./app.ts";
import { comment, threadUrl, update } from "./comments.ts";
import { type Client, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post } from "./prayer-requests.ts";

// Removal from one Team by a Church Admin (#23, slice 4; ADR 0010): that
// Team's content turns Former member, the rest keeps the name.
const remove = (client: Client, memberId: string, teamId: string) =>
  client.delete(`/api/church/members/${memberId}/teams/${teamId}`);
const detail = async (client: Client, id: string): Promise<PrayerRequest> =>
  (await client.get(`/api/prayer-requests/${id}`)).json();

// Ann is in Everyone and Youth; bob in both too; cat only in Youth; pat is
// a Church Admin.
async function setUp() {
  const app = await testApp();
  const both = ["Everyone", "Youth"];
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: {
      ann: { teams: both },
      bob: { teams: both },
      cat: { teams: ["Youth"] },
      pat: { churchAdmin: true, teams: both },
    },
  });
  const youth = church.teams.Youth!;
  const everyone = church.teams.Everyone!;
  return { app, church, youth, everyone };
}

describe("Remove from Team", () => {
  it("credits their content in that Team to Former member, Archives it, and leaves their other Teams alone", async () => {
    const { church, youth, everyone } = await setUp();
    const inYouth = await post(church.as.ann, youth, "Youth camp");
    await update(church.as.ann, inYouth.id, "We leave Friday.");
    const inEveryone = await post(church.as.ann, everyone, "My exam");
    const bobsYouth = await post(church.as.bob, youth, "Bob's job");
    const bobsEveryone = await post(church.as.bob, everyone, "Bob's car");
    await comment(church.as.ann, bobsYouth.id, "Praying, Bob");
    await comment(church.as.ann, bobsEveryone.id, "Me too");
    await church.as.ann.post(`/api/prayer-requests/${bobsYouth.id}/prayed-marks`);
    await church.as.ann.post(`/api/prayer-requests/${bobsEveryone.id}/prayed-marks`);

    expect((await remove(church.as.pat, church.members.ann.id, youth)).statusCode).toBe(204);

    expect(await detail(church.as.cat, inYouth.id)).toMatchObject({
      requester: { kind: "former_member" },
      state: "archived",
    });
    expect((await church.as.cat.get(threadUrl(inYouth.id))).json().items).toEqual([
      expect.objectContaining({ kind: "update", author: { kind: "former_member" } }),
    ]);
    expect((await church.as.cat.get(threadUrl(bobsYouth.id))).json().items[0].author).toEqual({
      kind: "former_member",
    });
    expect(await detail(church.as.bob, bobsYouth.id)).toMatchObject({ prayers: { people: 1, prayedBy: [] } });
    expectProblem(
      await church.as.cat.post(`/api/prayer-requests/${inYouth.id}/comments`, { body: "Hi" }),
      "prayer_request_archived",
    );

    // Everyone still names them.
    const ann = { kind: "member", id: church.members.ann.id, displayName: "Ann" };
    expect(await detail(church.as.bob, inEveryone.id)).toMatchObject({ requester: ann, state: "active" });
    expect((await church.as.bob.get(threadUrl(bobsEveryone.id))).json().items[0].author).toEqual(ann);
    expect((await detail(church.as.bob, bobsEveryone.id)).prayers.prayedBy).toEqual(["Ann"]);

    // Ann no longer sees Youth, nor what she wrote there.
    expectProblem(await church.as.ann.get(feedUrl(youth)), "not_found");
    expectProblem(await church.as.ann.get(`/api/prayer-requests/${inYouth.id}`), "not_found");
    const members: ChurchMemberList = (await church.as.pat.get("/api/church/members")).json();
    expect(members.items.find((item) => item.id === church.members.ann.id)?.teams).toEqual([
      { id: everyone, name: "Everyone" },
    ]);
  });

  it("never returns their name or Member id on that Team's content", async () => {
    const { church, youth } = await setUp();
    const inYouth = await post(church.as.ann, youth, "Youth camp");
    await comment(church.as.ann, inYouth.id, "Thanks all");
    await remove(church.as.pat, church.members.ann.id, youth);
    for (const url of [feedUrl(youth, "?tab=archived"), `/api/prayer-requests/${inYouth.id}`, threadUrl(inYouth.id)]) {
      const body = (await church.as.cat.get(url)).body;
      expect(body).not.toContain("Ann");
      expect(body).not.toContain(church.members.ann.id);
    }
  });

  it("keeps Blocks on them hiding that Team's content, and keeps the Blocks they placed", async () => {
    const { church, youth, everyone } = await setUp();
    const inYouth = await post(church.as.ann, youth, "Youth camp");
    const catsYouth = await post(church.as.cat, youth, "Cat's exam");
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    await church.as.ann.put(`/api/blocks/${church.members.bob.id}`);
    await post(church.as.bob, everyone, "Bob's car");

    await remove(church.as.pat, church.members.ann.id, youth);

    expectProblem(await church.as.bob.get(`/api/prayer-requests/${inYouth.id}`), "not_found");
    expect(await detail(church.as.cat, catsYouth.id)).toMatchObject({ state: "active" });
    expect((await church.as.ann.get(feedUrl(everyone))).json().items).toEqual([]);
    expect((await church.as.bob.get("/api/blocks")).json().items).toEqual([
      { id: church.members.ann.id, displayName: "Ann" },
    ]);
  });

  it("leaves a request for a Submitter active, for the Church Admins to manage", async () => {
    const { church, youth } = await setUp();
    const response = await church.as.ann.post(feedUrl(youth), {
      title: "Ruth's surgery",
      submitter: { kind: "named", name: "Ruth" },
    });
    const forRuth: PrayerRequest = response.json();
    await remove(church.as.pat, church.members.ann.id, youth);
    expect(await detail(church.as.pat, forRuth.id)).toMatchObject({
      state: "active",
      requester: { kind: "former_member" },
      canManage: true,
    });
  });

  it("refuses their last Team, a Church Admin, and anyone outside the Church or the Team", async () => {
    const { app, church, youth, everyone } = await setUp();
    expectProblem(await remove(church.as.pat, church.members.cat.id, youth), "cannot_remove_from_last_team");
    expectProblem(await remove(church.as.pat, church.members.cat.id, everyone), "not_found");
    expectProblem(await remove(church.as.pat, church.members.pat.id, youth), "cannot_remove_church_admin");
    expectProblem(await remove(church.as.bob, church.members.ann.id, youth), "not_church_admin");
    const other = await testChurch(app, {
      name: "Elsewhere",
      teams: ["Choir"],
      members: { zed: { teams: ["Everyone", "Choir"] } },
    });
    expectProblem(await remove(church.as.pat, other.members.zed.id, other.teams.Choir!), "not_found");
    expectProblem(await remove(church.as.pat, randomUUID(), youth), "not_found");
    // Nothing changed.
    expect((await church.as.cat.get(feedUrl(youth))).statusCode).toBe(200);
  });
});
