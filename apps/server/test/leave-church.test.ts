import type { PrayerRequest } from "@prayerteam/domain";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testDatabase } from "./app.ts";
import { comment, threadUrl, update } from "./comments.ts";
import { churchWithAnn, detail, leave } from "./leave-church.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post } from "./prayer-requests.ts";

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
    expect(left).toMatchObject({
      requester: { kind: "former_member" },
      state: "archived",
      isRequester: false,
      commentCount: 1,
    });
    expect(left.prayers.people).toBe(1);
    expect((await church.as.bob.get(threadUrl(request.id))).json().items).toEqual([
      expect.objectContaining({ kind: "update", author: { kind: "former_member" }, body: "It's on Tuesday." }),
      expect.objectContaining({
        kind: "comment",
        author: { kind: "member", id: church.members.bob.id, displayName: "Bob" },
      }),
    ]);
    // Their Comment and Prayed Mark on Bob's request stay, unnamed.
    const onBobs = await detail(church.as.cat, bobs.id);
    expect(onBobs).toMatchObject({ state: "active", commentCount: 1, prayers: { people: 1, prayedBy: [] } });
    const thread = await church.as.cat.get(threadUrl(bobs.id));
    expect(thread.json().items[0].author).toEqual({ kind: "former_member" });
    // Archived: no more Prayed Marks or Comments.
    expectProblem(
      await church.as.bob.post(`/api/prayer-requests/${request.id}/prayed-marks`),
      "prayer_request_archived",
    );
    expectProblem(
      await church.as.bob.post(`/api/prayer-requests/${request.id}/comments`, { body: "Hi" }),
      "prayer_request_archived",
    );
    expect(
      (await church.as.bob.get(feedUrl(everyone, "?tab=archived"))).json().items.map((item: PrayerRequest) => item.id),
    ).toEqual([request.id]);
  });

  it("never returns their name or Member id anywhere", async () => {
    const { church, everyone, request } = await churchWithAnn();
    await comment(church.as.ann, request.id, "Me again");
    await leave(church.as.ann);
    for (const url of [
      feedUrl(everyone, "?tab=archived"),
      `/api/prayer-requests/${request.id}`,
      threadUrl(request.id),
    ]) {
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
    const forRuth = await church.as.ann.post(feedUrl(everyone), {
      title: "Ruth's surgery",
      submitter: { kind: "named", name: "Ruth" },
    });
    await leave(church.as.ann);
    expect(await detail(church.as.bob, forRuth.json().id)).toMatchObject({
      state: "active",
      requester: { kind: "former_member" },
    });
  });
});
