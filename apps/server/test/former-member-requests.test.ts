import type { PrayerRequest } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { threadUrl, update, updatesUrl } from "./comments.ts";
import { type Client, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post, requesterWrites, send } from "./prayer-requests.ts";
import { testApp } from "./app.ts";

// Church Admins manage a Former member's requests for Submitters (#23,
// slice 2; ADR 0006): Updates, Answered and Archive.
const leave = (client: Client) => client.delete("/api/church/membership");
const detail = async (client: Client, id: string): Promise<PrayerRequest> =>
  (await client.get(`/api/prayer-requests/${id}`)).json();
const url = (id: string, action: string) => `/api/prayer-requests/${id}/${action}`;

// Ann posts in Everyone; pat is a Church Admin who isn't in that Team, and
// amy is another Church Admin.
async function setUp() {
  const app = await testApp();
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: {}, bob: {}, pat: { churchAdmin: true, teams: ["Youth"] }, amy: { churchAdmin: true } },
  });
  const everyone = church.teams.Everyone!;
  const response = await church.as.ann.post(feedUrl(everyone), {
    title: "Ruth's surgery",
    submitter: { kind: "named", name: "Ruth" },
  });
  const forRuth: PrayerRequest = response.json();
  const own = await post(church.as.ann, everyone, "Ann's exam");
  return { church, everyone, forRuth, own };
}

describe("a Former member's request for a Submitter", () => {
  it("passes to the Church Admins, who add Updates, mark it Answered and archive it", async () => {
    const { church, forRuth } = await setUp();
    expect(await detail(church.as.pat, forRuth.id)).toMatchObject({ isRequester: false, canManage: false });
    await leave(church.as.ann);
    expect(await detail(church.as.pat, forRuth.id)).toMatchObject({
      isRequester: false,
      canManage: true,
      state: "active",
    });

    await update(church.as.pat, forRuth.id, "Ruth is home.");
    const thread = (await church.as.bob.get(threadUrl(forRuth.id))).json();
    expect(thread.items).toEqual([
      expect.objectContaining({
        kind: "update",
        author: { kind: "member", id: church.members.pat.id, displayName: "Pat" },
      }),
    ]);
    expect((await church.as.amy.put(url(forRuth.id, "answered"))).json()).toMatchObject({
      state: "answered",
      canManage: true,
    });
    expect((await church.as.pat.delete(url(forRuth.id, "answered"))).json()).toMatchObject({ state: "active" });
    expect((await church.as.pat.put(url(forRuth.id, "archived"))).json()).toMatchObject({ state: "archived" });
    // Archived: read-only, as for any requester, until un-archived.
    expectProblem(await church.as.pat.post(updatesUrl(forRuth.id), { body: "More" }), "prayer_request_archived");
    expectProblem(await church.as.pat.put(url(forRuth.id, "answered")), "prayer_request_archived");
    expect((await church.as.amy.delete(url(forRuth.id, "archived"))).json()).toMatchObject({ state: "active" });
  });

  it("stays not_found for a teammate who isn't a Church Admin", async () => {
    const { church, forRuth } = await setUp();
    await leave(church.as.ann);
    expect(await detail(church.as.bob, forRuth.id)).toMatchObject({ canManage: false });
    for (const [method, action] of requesterWrites)
      expectProblem(await send(church.as.bob, method, url(forRuth.id, action)), "not_found");
    expectProblem(await church.as.bob.post(updatesUrl(forRuth.id), { body: "News" }), "not_found");
  });

  it("stays with its requester while they are still a Member", async () => {
    const { church, forRuth } = await setUp();
    for (const [method, action] of requesterWrites)
      expectProblem(await send(church.as.pat, method, url(forRuth.id, action)), "not_found");
    expectProblem(await church.as.pat.post(updatesUrl(forRuth.id), { body: "News" }), "not_found");
  });

  it("is not_found for a Church Admin who Blocked the requester", async () => {
    const { church, forRuth } = await setUp();
    await church.as.pat.put(`/api/blocks/${church.members.ann.id}`);
    await leave(church.as.ann);
    expectProblem(await church.as.pat.put(url(forRuth.id, "answered")), "not_found");
    expectProblem(await church.as.pat.post(updatesUrl(forRuth.id), { body: "News" }), "not_found");
    expect((await church.as.amy.put(url(forRuth.id, "answered"))).statusCode).toBe(200);
  });
});

describe("a Former member's own request", () => {
  it("is managed by nobody", async () => {
    const { church, own } = await setUp();
    await leave(church.as.ann);
    expect(await detail(church.as.pat, own.id)).toMatchObject({ state: "archived", canManage: false });
    for (const [method, action] of requesterWrites)
      expectProblem(await send(church.as.pat, method, url(own.id, action)), "not_found");
    expectProblem(await church.as.pat.post(updatesUrl(own.id), { body: "News" }), "not_found");
  });
});
