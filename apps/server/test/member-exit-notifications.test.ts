import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testDatabase } from "./app.ts";
import { testChurch } from "./members.ts";
import { comment } from "./comments.ts";
import { inbox, notificationsApp, registerToken, settle } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

// The exit steps that touch notifications (#23, as set out in #22):
// Following and push tokens go, and exits notify nobody.
async function setUp() {
  const { app, push } = await notificationsApp();
  const both = ["Everyone", "Youth"];
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: { teams: both }, bob: { teams: both }, cat: {}, pat: { churchAdmin: true, teams: both } },
  });
  return { app, push, church, everyone: church.teams.Everyone!, youth: church.teams.Youth! };
}

describe("a Member's exit and notifications", () => {
  it("leaving deletes their push tokens, so a device isn't brought back by rejoining", async () => {
    const { app, push, church, everyone } = await setUp();
    const oldPhone = await registerToken(church.as.ann);
    expect((await church.as.ann.delete("/api/church/membership")).statusCode).toBe(204);
    const token = await fixtures(app).emailInvite(church, { email: church.members.ann.email });
    expect((await church.as.ann.post(`/api/email-invites/by-token/${token}/accept`)).statusCode).toBe(200);
    await post(church.as.bob, everyone, "Bob's job");
    await settle(app);
    expect(push.sent.map((message) => message.to)).not.toContain(oldPhone);
  });

  it("removal from a Team credits list entries about that Team to Former member, and keeps the name elsewhere", async () => {
    const { app, church, everyone, youth } = await setUp();
    const inYouth = await post(church.as.bob, youth, "Bob's camp");
    const inEveryone = await post(church.as.bob, everyone, "Bob's job");
    await comment(church.as.ann, inYouth.id, "Praying, Bob");
    await comment(church.as.ann, inEveryone.id, "Me too");
    await settle(app);
    expect((await church.as.pat.delete(`/api/church/members/${church.members.ann.id}/teams/${youth}`)).statusCode).toBe(
      204,
    );
    const actors = Object.fromEntries(
      (await inbox(church.as.bob))
        .filter((entry) => entry.kind === "comment")
        .map((entry) => [entry.prayerRequestId, entry.actor]),
    );
    expect(actors).toEqual({
      [inYouth.id]: { kind: "former_member" },
      [inEveryone.id]: { kind: "member", id: church.members.ann.id, displayName: "Ann" },
    });
  });

  it("notify nobody: leaving, removal from a Team or the Church, and deleting an Account", async () => {
    const { app, push, church, youth } = await setUp();
    const phones = [await registerToken(church.as.pat), await registerToken(church.as.bob)];
    await settle(app);
    // Pat is the only Member left to ask.
    const before = await inbox(church.as.pat);
    const exits = [
      await church.as.pat.delete(`/api/church/members/${church.members.ann.id}/teams/${youth}`),
      await church.as.pat.delete(`/api/church/members/${church.members.ann.id}`),
      await church.as.cat.delete("/api/church/membership"),
      await church.as.bob.post("/api/me/deletion", { password: church.members.bob.password }),
    ];
    expect(exits.map((response) => response.statusCode)).toEqual([204, 204, 204, 204]);
    await settle(app);
    expect(await inbox(church.as.pat)).toEqual(before);
    expect(push.sent.filter((message) => phones.includes(message.to))).toEqual([]);
  });

  it("a notification queued before they leave doesn't reach them", async () => {
    const { app, push, church, everyone } = await setUp();
    const request = await post(church.as.ann, everyone, "My exam");
    await settle(app);
    const phone = await registerToken(church.as.ann);
    await comment(church.as.bob, request.id, "Praying for you");
    await church.as.ann.delete("/api/church/membership");
    await settle(app);
    expect(push.sent.map((message) => message.to)).not.toContain(phone);
  });

  it("ends their Following: all of it on leaving, that Team's on removal from a Team", async () => {
    // Not visible through the API: neither scope leaves a viewer who can
    // see these requests, and no route adds a Member back to a Team.
    const { church, everyone, youth } = await setUp();
    const followedRequestIds = async (memberId: string) =>
      (
        await testDatabase.db.execute<{ prayer_request_id: string }>(
          sql`select prayer_request_id from following where member_id = ${memberId} order by prayer_request_id`,
        )
      ).rows.map((row) => row.prayer_request_id);
    const inYouth = await post(church.as.pat, youth, "Pat's camp");
    const inEveryone = await post(church.as.pat, everyone, "Pat's job");
    for (const id of [inYouth.id, inEveryone.id]) {
      await comment(church.as.ann, id, "Praying");
      await comment(church.as.bob, id, "Praying");
    }
    await church.as.pat.delete(`/api/church/members/${church.members.ann.id}/teams/${youth}`);
    expect(await followedRequestIds(church.members.ann.id)).toEqual([inEveryone.id]);
    await church.as.bob.delete("/api/church/membership");
    expect(await followedRequestIds(church.members.bob.id)).toEqual([]);
  });
});
