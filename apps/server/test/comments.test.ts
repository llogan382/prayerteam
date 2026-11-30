import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testDatabase } from "./app.ts";
import { bodies, churchWithRequest, comment, commentsUrl, threadUrl } from "./comments.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl } from "./prayer-requests.ts";

// Posting and deleting Comments (#57).
describe("Comments", () => {
  it("are posted by any Member of the Team, the requester too, and read oldest first", async () => {
    const { church, request } = await churchWithRequest();
    const bobs = await comment(church.as.bob, request.id, "  Praying for you!  ");
    expect(bobs).toEqual({
      kind: "comment",
      id: expect.any(String),
      author: { kind: "member", id: church.members.bob.id, displayName: "Bob" },
      body: "Praying for you!",
      createdAt: expect.any(String),
      isAuthor: true,
    });
    await comment(church.as.ann, request.id, "Thank you");

    const thread = await church.as.cat.get(threadUrl(request.id));
    expect(thread.statusCode, thread.body).toBe(200);
    expect(bodies(thread)).toEqual(["Praying for you!", "Thank you"]);
    expect(thread.json().items.map((entry: { isAuthor: boolean }) => entry.isAuthor)).toEqual([false, false]);
    expect(thread.json().nextCursor).toBeNull();
    expect((await church.as.cat.get(feedUrl(church.teams.Everyone!))).json().items[0].commentCount).toBe(2);
  });

  it("refuses an empty or over-long body", async () => {
    const { church, request } = await churchWithRequest();
    expectProblem(await church.as.bob.post(commentsUrl(request.id), { body: "   " }), "validation_failed");
    expectProblem(await church.as.bob.post(commentsUrl(request.id), { body: "x".repeat(2001) }), "validation_failed");
    expect((await church.as.bob.post(commentsUrl(request.id), { body: "x".repeat(2000) })).statusCode).toBe(201);
  });

  it("refuses a Church Admin outside the Team, and an Archived request", async () => {
    const { app, church, request } = await churchWithRequest();
    expectProblem(await church.as.pat.post(commentsUrl(request.id), { body: "Hi" }), "not_team_member");
    // They can still read the thread.
    expect((await church.as.pat.get(threadUrl(request.id))).statusCode).toBe(200);
    const archived = await fixtures(app).prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann.id,
      title: "Archived",
      archivedAt: new Date(),
    });
    expectProblem(await church.as.bob.post(commentsUrl(archived.id), { body: "Hi" }), "prayer_request_archived");
    expect(bodies(await church.as.ann.get(threadUrl(archived.id)))).toEqual([]);
  });

  it("can be deleted by its author only", async () => {
    const { church, request } = await churchWithRequest();
    const bobs = await comment(church.as.bob, request.id, "Oops");
    // The requester can't delete it either; that's for Reports (#20).
    expectProblem(await church.as.ann.delete(`/api/comments/${bobs.id}`), "not_found");
    expectProblem(await church.as.pat.delete(`/api/comments/${bobs.id}`), "not_found");
    expectProblem(await church.as.bob.delete(`/api/comments/${crypto.randomUUID()}`), "not_found");
    expect((await church.as.bob.delete(`/api/comments/${bobs.id}`)).statusCode).toBe(204);
    expect(bodies(await church.as.ann.get(threadUrl(request.id)))).toEqual([]);
    expectProblem(await church.as.bob.delete(`/api/comments/${bobs.id}`), "not_found");
  });

  it("can't be deleted while its request is Archived", async () => {
    const { church, request } = await churchWithRequest();
    const bobs = await comment(church.as.bob, request.id, "Keep me");
    await church.as.ann.put(`/api/prayer-requests/${request.id}/archived`);
    expectProblem(await church.as.bob.delete(`/api/comments/${bobs.id}`), "prayer_request_archived");
    await church.as.ann.delete(`/api/prayer-requests/${request.id}/archived`);
    expect((await church.as.bob.delete(`/api/comments/${bobs.id}`)).statusCode).toBe(204);
  });

  it("are deleted with their Prayer Request", async () => {
    const { church, request } = await churchWithRequest();
    await comment(church.as.bob, request.id, "Gone soon");
    await testDatabase.db.execute(sql`delete from prayer_request where id = ${request.id}`);
    const left = await testDatabase.db.execute<{ n: number }>(
      sql`select count(*)::int as n from comment where prayer_request_id = ${request.id}`,
    );
    expect(left.rows).toEqual([{ n: 0 }]);
  });
});
