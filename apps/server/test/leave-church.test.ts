import type { MeResponse, PrayerRequest } from "@prayerteam/domain";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testApp, testDatabase } from "./app.ts";
import { comment, threadUrl, update } from "./comments.ts";
import { viewInvite } from "./invites.ts";
import { type Client, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post } from "./prayer-requests.ts";

// Leaving a Church (#23, slice 1; ADR 0006, ADR 0010).
const leave = (client: Client) => client.delete("/api/church/membership");
const detail = async (client: Client, id: string): Promise<PrayerRequest> => (await client.get(`/api/prayer-requests/${id}`)).json();

async function churchWithAnn() {
  const app = await testApp();
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: { teams: ["Everyone", "Youth"] }, bob: {}, cat: {}, pat: { churchAdmin: true } },
  });
  const everyone = church.teams.Everyone!;
  const request = await post(church.as.ann, everyone, "Pray for my exam");
  return { app, church, everyone, request };
}

describe("leaving the Church", () => {
  it("keeps their content with the Team, credited to Former member, and Archives their requests", async () => {
    const { church, everyone, request } = await churchWithAnn();
    await update(church.as.ann, request.id, "It's on Tuesday.");
    await comment(church.as.bob, request.id, "Praying!");
    const bobs = await post(church.as.bob, everyone, "Bob's job");
    await comment(church.as.ann, bobs.id, "Good luck, Bob");
    await church.as.ann.post(`/api/prayer-requests/${bobs.id}/prayed-marks`);
    await church.as.cat.post(`/api/prayer-requests/${request.id}/prayed-marks`);

    expect((await leave(church.as.ann)).statusCode).toBe(204);

    const left = await detail(church.as.bob, request.id);
    expect(left).toMatchObject({ requester: { kind: "former_member" }, state: "archived", isRequester: false, commentCount: 1 });
    expect(left.prayers.people).toBe(1);
    expect((await church.as.bob.get(threadUrl(request.id))).json().items).toEqual([
      expect.objectContaining({ kind: "update", author: { kind: "former_member" }, body: "It's on Tuesday." }),
      expect.objectContaining({ kind: "comment", author: { kind: "member", id: church.members.bob.id, displayName: "Bob" } }),
    ]);
    // Their Comment and Prayed Mark on Bob's request stay, unnamed.
    const onBobs = await detail(church.as.cat, bobs.id);
    expect(onBobs).toMatchObject({ state: "active", commentCount: 1, prayers: { people: 1, prayedBy: [] } });
    const thread = await church.as.cat.get(threadUrl(bobs.id));
    expect(thread.json().items[0].author).toEqual({ kind: "former_member" });
    // Archived: no more Prayed Marks or Comments.
    expectProblem(await church.as.bob.post(`/api/prayer-requests/${request.id}/prayed-marks`), "prayer_request_archived");
    expectProblem(await church.as.bob.post(`/api/prayer-requests/${request.id}/comments`, { body: "Hi" }), "prayer_request_archived");
    expect((await church.as.bob.get(feedUrl(everyone, "?tab=archived"))).json().items.map((item: PrayerRequest) => item.id)).toEqual([request.id]);
  });

  it("never returns their name or Member id anywhere", async () => {
    const { church, everyone, request } = await churchWithAnn();
    await comment(church.as.ann, request.id, "Me again");
    await leave(church.as.ann);
    for (const url of [feedUrl(everyone, "?tab=archived"), `/api/prayer-requests/${request.id}`, threadUrl(request.id)]) {
      const body = (await church.as.bob.get(url)).body;
      expect(body).not.toContain("Ann");
      expect(body).not.toContain(church.members.ann.id);
    }
  });

  it("restarts the Archived clock at the departure, also for requests already Archived", async () => {
    const { app, church, everyone, request } = await churchWithAnn();
    const old = await fixtures(app).prayerRequest({
      teamId: everyone,
      requesterMemberId: church.members.ann.id,
      title: "Long Archived",
      archivedAt: new Date("2026-01-01T00:00:00Z"),
    });
    await leave(church.as.ann);
    const rows = await testDatabase.db.execute<{ same: boolean }>(sql`
      select pr.archived_at = m.departed_at as same from prayer_request pr join member m on m.id = pr.requester_member_id
      where pr.id in (${request.id}, ${old.id})`);
    expect(rows.rows).toEqual([{ same: true }, { same: true }]);
  });

  it("leaves a request posted for a Submitter active", async () => {
    const { church, everyone } = await churchWithAnn();
    const forRuth = await church.as.ann.post(feedUrl(everyone), { title: "Ruth's surgery", submitter: { kind: "named", name: "Ruth" } });
    await leave(church.as.ann);
    expect(await detail(church.as.bob, forRuth.json().id)).toMatchObject({ state: "active", requester: { kind: "former_member" } });
  });

  it("keeps the Account signed in, with no Church, and ends the Church Admin role", async () => {
    const { church, everyone } = await churchWithAnn();
    expect((await leave(church.as.pat)).statusCode).toBe(204);
    const me: MeResponse = (await church.as.pat.get("/api/me")).json();
    expect(me.member).toBeNull();
    expectProblem(await church.as.pat.get(feedUrl(everyone)), "not_a_member");
    expectProblem(await leave(church.as.pat), "not_a_member");
  });

  it("keeps Blocks on them hiding their content, and drops the Blocks they placed", async () => {
    const { app, church, everyone, request } = await churchWithAnn();
    const bobs = await post(church.as.bob, everyone, "Bob's job");
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    await church.as.ann.put(`/api/blocks/${church.members.cat.id}`);
    await comment(church.as.ann, bobs.id, "From Ann");
    await leave(church.as.ann);

    expectProblem(await church.as.bob.get(`/api/prayer-requests/${request.id}`), "not_found");
    expect((await detail(church.as.bob, bobs.id)).commentCount).toBe(0);
    expect((await detail(church.as.cat, bobs.id)).commentCount).toBe(1);
    // Nobody can Block the departed row.
    expectProblem(await church.as.cat.put(`/api/blocks/${church.members.ann.id}`), "cannot_block");

    const token = await fixtures(app).emailInvite(church, { email: church.members.ann.email });
    await church.as.ann.post(`/api/email-invites/by-token/${token}/accept`);
    expect((await church.as.ann.get("/api/blocks")).json().items).toEqual([]);
  });

  it("cancels the Email Invites they sent", async () => {
    const { app, church } = await churchWithAnn();
    const token = await fixtures(app).emailInvite(church, { email: "zed@example.org", senderMemberId: church.members.pat.id });
    await leave(church.as.pat);
    expectProblem(await viewInvite(app, token), "invite_cancelled");
  });

  it("lets them rejoin as a new Member, never linked to their old content", async () => {
    const { app, church, everyone, request } = await churchWithAnn();
    await leave(church.as.ann);
    const token = await fixtures(app).emailInvite(church, { email: church.members.ann.email });
    expect((await church.as.ann.post(`/api/email-invites/by-token/${token}/accept`)).statusCode).toBe(200);
    const me: MeResponse = (await church.as.ann.get("/api/me")).json();
    expect(me.member?.id).not.toBe(church.members.ann.id);
    expect(await detail(church.as.ann, request.id)).toMatchObject({ isRequester: false, requester: { kind: "former_member" } });
    expect((await church.as.ann.get(feedUrl(everyone, "?tab=archived"))).statusCode).toBe(200);
  });
});
