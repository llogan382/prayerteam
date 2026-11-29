import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { fixtures, testDatabase } from "./app.ts";
import { bodies, churchWithRequest, comment, threadUrl, update, updatesUrl } from "./comments.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl } from "./prayer-requests.ts";

const kinds = (response: { json(): { items: { kind: string }[] } }) => response.json().items.map((entry) => entry.kind);

// The requester's Updates (#57).
describe("Updates", () => {
  it("are posted by the requester, sit in the thread with Comments, and the latest is on the card", async () => {
    const { church, request } = await churchWithRequest();
    const first = await update(church.as.ann, request.id, "  Exam is Tuesday.  ");
    expect(first).toEqual({
      kind: "update",
      id: expect.any(String),
      author: { kind: "member", id: church.members.ann.id, displayName: "Ann" },
      body: "Exam is Tuesday.",
      createdAt: expect.any(String),
      isAuthor: true,
    });
    await comment(church.as.bob, request.id, "Praying!");
    const second = await update(church.as.ann, request.id, "I passed!");

    const thread = await church.as.cat.get(threadUrl(request.id));
    expect(bodies(thread)).toEqual(["Exam is Tuesday.", "Praying!", "I passed!"]);
    expect(kinds(thread)).toEqual(["update", "comment", "update"]);
    const card = (await church.as.cat.get(feedUrl(church.teams.Everyone!))).json().items[0];
    expect(card.latestUpdate).toEqual({ body: "I passed!", createdAt: second.createdAt });
    // Updates aren't Comments.
    expect(card.commentCount).toBe(1);
  });

  it("are for the requester only: anyone else, a Church Admin included, gets not_found", async () => {
    const { church, request } = await churchWithRequest();
    for (const client of [church.as.bob, church.as.pat]) {
      expectProblem(await client.post(updatesUrl(request.id), { body: "News" }), "not_found");
    }
    expectProblem(await church.as.ann.post(updatesUrl(crypto.randomUUID()), { body: "News" }), "not_found");
    expect((await church.as.bob.get(`/api/prayer-requests/${request.id}`)).json().latestUpdate).toBeNull();
  });

  it("refuses an empty or over-long body", async () => {
    const { church, request } = await churchWithRequest();
    expectProblem(await church.as.ann.post(updatesUrl(request.id), { body: "   " }), "validation_failed");
    expectProblem(await church.as.ann.post(updatesUrl(request.id), { body: "x".repeat(4001) }), "validation_failed");
    expect((await church.as.ann.post(updatesUrl(request.id), { body: "x".repeat(4000) })).statusCode).toBe(201);
  });

  it("are refused on an Archived request, which can't lose them either", async () => {
    const { church, request } = await churchWithRequest();
    const kept = await update(church.as.ann, request.id, "Keep me");
    await church.as.ann.put(`/api/prayer-requests/${request.id}/archived`);
    expectProblem(await church.as.ann.post(updatesUrl(request.id), { body: "More" }), "prayer_request_archived");
    // Only the requester learns it's Archived.
    expectProblem(await church.as.bob.post(updatesUrl(request.id), { body: "More" }), "not_found");
    expectProblem(await church.as.ann.delete(`/api/updates/${kept.id}`), "prayer_request_archived");
    await church.as.ann.delete(`/api/prayer-requests/${request.id}/archived`);
    expect((await church.as.ann.delete(`/api/updates/${kept.id}`)).statusCode).toBe(204);
  });

  it("can be deleted by their author only", async () => {
    const { church, request } = await churchWithRequest();
    const anns = await update(church.as.ann, request.id, "Oops");
    expectProblem(await church.as.bob.delete(`/api/updates/${anns.id}`), "not_found");
    expectProblem(await church.as.pat.delete(`/api/updates/${anns.id}`), "not_found");
    // A Comment's id isn't an Update's.
    const bobs = await comment(church.as.bob, request.id, "Hi");
    expectProblem(await church.as.bob.delete(`/api/updates/${bobs.id}`), "not_found");
    expect((await church.as.ann.delete(`/api/updates/${anns.id}`)).statusCode).toBe(204);
    expect(bodies(await church.as.ann.get(threadUrl(request.id)))).toEqual(["Hi"]);
    expect((await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json().latestUpdate).toBeNull();
    expectProblem(await church.as.ann.delete(`/api/updates/${anns.id}`), "not_found");
  });

  it("stay, credited to a Former member, once the requester leaves", async () => {
    const { app, church, request } = await churchWithRequest();
    await update(church.as.ann, request.id, "News");
    await fixtures(app).removeMember(church.members.ann.id);
    expect((await church.as.bob.get(threadUrl(request.id))).json().items).toEqual([
      expect.objectContaining({ kind: "update", author: { kind: "former_member" }, body: "News", isAuthor: false }),
    ]);
  });

  it("are deleted with their Prayer Request, as are its Comments and Prayed Marks", async () => {
    const { church, request } = await churchWithRequest();
    await update(church.as.ann, request.id, "Gone soon");
    await comment(church.as.bob, request.id, "Gone too");
    await church.as.bob.post(`/api/prayer-requests/${request.id}/prayed-marks`);
    await testDatabase.db.execute(sql`delete from prayer_request where id = ${request.id}`);
    const left = await testDatabase.db.execute<{ n: number }>(sql`
      select ((select count(*) from prayer_request_update where prayer_request_id = ${request.id})
        + (select count(*) from comment where prayer_request_id = ${request.id})
        + (select count(*) from prayed_mark where prayer_request_id = ${request.id}))::int as n`);
    expect(left.rows).toEqual([{ n: 0 }]);
  });
});
