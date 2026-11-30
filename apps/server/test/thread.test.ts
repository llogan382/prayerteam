import type { ThreadPage } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { fixtures } from "./app.ts";
import { bodies, churchWithRequest, comment, commentsUrl, threadUrl } from "./comments.ts";
import { expectProblem } from "./problem.ts";
import { post } from "./prayer-requests.ts";

// Reading a Prayer Request's thread (#57).
describe("the thread", () => {
  it("walks the thread exactly once, oldest first, by cursor, with tied timestamps", async () => {
    const { app, church, request } = await churchWithRequest();
    const builder = fixtures(app);
    // Five share one timestamp, so the id must break the tie.
    const same = new Date("2026-03-01T12:00:00.123456Z");
    for (let i = 0; i < 12; i++) {
      const createdAt = i < 5 ? same : new Date(Date.UTC(2026, 2, 2 + i));
      await builder.comment({
        prayerRequestId: request.id,
        authorMemberId: church.members.bob.id,
        body: `Comment ${i}`,
        createdAt,
      });
    }
    const all = bodies(await church.as.ann.get(threadUrl(request.id, "?limit=100")));
    expect(all).toHaveLength(12);
    expect(all.slice(5)).toEqual([5, 6, 7, 8, 9, 10, 11].map((i) => `Comment ${i}`));

    const walked: string[] = [];
    let cursor: string | null = null;
    do {
      const page: ThreadPage = (
        await church.as.ann.get(threadUrl(request.id, `?limit=4${cursor ? `&cursor=${cursor}` : ""}`))
      ).json();
      walked.push(...page.items.map((entry) => entry.body));
      cursor = page.nextCursor;
    } while (cursor);
    expect(walked).toEqual(all);
  });

  it("interleaves Updates and Comments by time, with tied timestamps, across pages", async () => {
    const { app, church, request } = await churchWithRequest();
    const builder = fixtures(app);
    const same = new Date("2026-03-01T12:00:00.123456Z");
    const by = { prayerRequestId: request.id };
    for (let i = 0; i < 8; i++) {
      const createdAt = i < 4 ? same : new Date(Date.UTC(2026, 2, 2 + i));
      if (i % 2 === 0)
        await builder.update({ ...by, authorMemberId: church.members.ann.id, body: `Entry ${i}`, createdAt });
      else await builder.comment({ ...by, authorMemberId: church.members.bob.id, body: `Entry ${i}`, createdAt });
    }
    const all: ThreadPage = (await church.as.cat.get(threadUrl(request.id, "?limit=100"))).json();
    expect(all.items.slice(4).map((entry) => entry.body)).toEqual(["Entry 4", "Entry 5", "Entry 6", "Entry 7"]);
    expect(all.items.slice(4).map((entry) => entry.kind)).toEqual(["update", "comment", "update", "comment"]);

    const walked: string[] = [];
    let cursor: string | null = null;
    do {
      const page: ThreadPage = (
        await church.as.cat.get(threadUrl(request.id, `?limit=3${cursor ? `&cursor=${cursor}` : ""}`))
      ).json();
      walked.push(...page.items.map((entry) => entry.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(walked).toEqual(all.items.map((entry) => entry.id));
  });

  it("hides a Blocked Member's Comments from the thread and the count", async () => {
    const { church, request } = await churchWithRequest();
    await comment(church.as.bob, request.id, "From Bob");
    await comment(church.as.cat, request.id, "From Cat");
    await church.as.ann.put(`/api/blocks/${church.members.bob.id}`);
    expect(bodies(await church.as.ann.get(threadUrl(request.id)))).toEqual(["From Cat"]);
    expect((await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json().commentCount).toBe(1);
    expect((await church.as.cat.get(`/api/prayer-requests/${request.id}`)).json().commentCount).toBe(2);
  });

  it("credits a Former member's Comment to no one", async () => {
    const { app, church, request } = await churchWithRequest();
    await comment(church.as.bob, request.id, "From Bob");
    await fixtures(app).removeMember(church.members.bob.id);
    expect((await church.as.ann.get(threadUrl(request.id))).json().items).toEqual([
      expect.objectContaining({ author: { kind: "former_member" }, body: "From Bob", isAuthor: false }),
    ]);
    expect((await church.as.ann.get(`/api/prayer-requests/${request.id}`)).json().commentCount).toBe(1);
  });

  it("hides the thread of a request the viewer can't see, or that doesn't exist", async () => {
    const { church, request } = await churchWithRequest();
    const youth = await post(church.as.pat, church.teams.Youth!, "Youth retreat");
    for (const id of [youth.id, crypto.randomUUID()]) {
      expectProblem(await church.as.bob.get(threadUrl(id)), "not_found");
      expectProblem(await church.as.bob.post(commentsUrl(id), { body: "Hi" }), "not_found");
    }
    // A Block hides the requester's requests, threads included.
    await church.as.bob.put(`/api/blocks/${church.members.ann.id}`);
    expectProblem(await church.as.bob.get(threadUrl(request.id)), "not_found");
    expectProblem(await church.as.bob.post(commentsUrl(request.id), { body: "Hi" }), "not_found");
  });
});
