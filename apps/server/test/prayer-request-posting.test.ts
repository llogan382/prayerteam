import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { testApp } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { feedUrl, post, titles } from "./prayer-requests.ts";

describe("posting a Prayer Request", () => {
  it("puts it at the top of the Team's Active tab, for every Member of the Team", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {}, bob: {} } });
    const team = church.teams.Everyone!;
    await post(church.as.bob, team, "Older request");
    const posted = await post(church.as.ann, team, "  Pray for our move  ", "We move on Friday.");
    expect(posted).toEqual({
      id: expect.any(String),
      teamId: team,
      requester: { kind: "member", id: church.members.ann.id, displayName: "Ann" },
      submitter: null,
      isRequester: true,
      canManage: true,
      title: "Pray for our move",
      details: "We move on Friday.",
      state: "active",
      prayers: { people: 0, prayedBy: [], viewerHasPrayed: false },
      commentCount: 0,
      latestUpdate: null,
      isFollowing: true,
      createdAt: expect.any(String),
    });
    const bobsFeed = await church.as.bob.get(feedUrl(team));
    expect(bobsFeed.statusCode).toBe(200);
    expect(titles(bobsFeed)).toEqual(["Pray for our move", "Older request"]);
    expect(bobsFeed.json().items[0]).toEqual({ ...posted, isRequester: false, canManage: false, isFollowing: false });
    expect((await church.as.bob.get(`/api/prayer-requests/${posted.id}`)).json()).toEqual({
      ...posted,
      isRequester: false,
      canManage: false,
      isFollowing: false,
    });
  });

  it("treats empty details as none", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });
    expect((await post(church.as.ann, church.teams.Everyone!, "Title", "   ")).details).toBeNull();
  });

  it.each([
    ["a missing title", {}],
    ["an empty title", { title: "   " }],
    ["an over-long title", { title: "x".repeat(121) }],
    ["over-long details", { title: "Fine", details: "x".repeat(4001) }],
  ])("refuses %s with validation_failed naming the field", async (_, payload) => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });
    const problem = expectProblem(
      await church.as.ann.post(feedUrl(church.teams.Everyone!), payload),
      "validation_failed",
    );
    const field = "details" in payload ? "details" : "title";
    expect(problem.errors?.map((error) => error.path)).toEqual([field]);
  });

  it("refuses a Team the viewer can see but isn't in with not_team_member, and one they can't see with not_found", async () => {
    const app = await testApp();
    const other = await testChurch(app, { members: { zed: {} } });
    const church = await testChurch(app, {
      teams: ["Youth"],
      members: { ann: {}, pat: { churchAdmin: true, teams: ["Everyone"] } },
    });
    expectProblem(await church.as.pat.post(feedUrl(church.teams.Youth!), { title: "Hi" }), "not_team_member");
    expectProblem(await church.as.ann.post(feedUrl(church.teams.Youth!), { title: "Hi" }), "not_found");
    expectProblem(await church.as.pat.post(feedUrl(other.teams.Everyone!), { title: "Hi" }), "not_found");
    expectProblem(await church.as.ann.post(feedUrl(randomUUID()), { title: "Hi" }), "not_found");
    expect(titles(await church.as.pat.get(feedUrl(church.teams.Youth!)))).toEqual([]);
  });
});
