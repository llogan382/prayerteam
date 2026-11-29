import type { PrayerRequest, PrayerRequestPage } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixtures, testApp } from "./app.ts";
import { type Client, signedIn, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

const feedUrl = (teamId: string, query = "") => `/api/teams/${teamId}/prayer-requests${query}`;
const titles = (response: { json(): PrayerRequestPage }) => response.json().items.map((item) => item.title);

async function post(client: Client, teamId: string, title: string, details?: string): Promise<PrayerRequest> {
  const response = await client.post(feedUrl(teamId), { title, ...(details !== undefined && { details }) });
  expect(response.statusCode, response.body).toBe(201);
  return response.json();
}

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
      isRequester: true,
      title: "Pray for our move",
      details: "We move on Friday.",
      state: "active",
      createdAt: expect.any(String),
    });
    const bobsFeed = await church.as.bob.get(feedUrl(team));
    expect(bobsFeed.statusCode).toBe(200);
    expect(titles(bobsFeed)).toEqual(["Pray for our move", "Older request"]);
    expect(bobsFeed.json().items[0]).toEqual({ ...posted, isRequester: false });
    expect((await church.as.bob.get(`/api/prayer-requests/${posted.id}`)).json()).toEqual({ ...posted, isRequester: false });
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
    const problem = expectProblem(await church.as.ann.post(feedUrl(church.teams.Everyone!), payload), "validation_failed");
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

describe("visibility", () => {
  async function twoTeams() {
    const app = await testApp();
    const church = await testChurch(app, {
      teams: ["A", "B"],
      members: { amy: { teams: ["A"] }, ben: { teams: ["B"] }, pat: { churchAdmin: true, teams: [] } },
    });
    const inB = await post(church.as.ben, church.teams.B!, "Team B's request");
    return { app, church, inB };
  }

  it("hides another Team's Prayer Request exactly as if it didn't exist", async () => {
    const { church, inB } = await twoTeams();
    const hidden = await church.as.amy.get(`/api/prayer-requests/${inB.id}`);
    const missing = await church.as.amy.get(`/api/prayer-requests/${randomUUID()}`);
    expectProblem(hidden, "not_found");
    expect(hidden.json()).toEqual(missing.json());
    expectProblem(await church.as.amy.get(feedUrl(church.teams.B!)), "not_found");
    expectProblem(await church.as.amy.get(`/api/teams/${church.teams.B}/prayer-request-counts`), "not_found");
  });

  it("lets a Church Admin read every Team in their Church", async () => {
    const { church, inB } = await twoTeams();
    expect(titles(await church.as.pat.get(feedUrl(church.teams.B!)))).toEqual(["Team B's request"]);
    expect((await church.as.pat.get(`/api/prayer-requests/${inB.id}`)).json()).toMatchObject({ id: inB.id, isRequester: false });
  });

  it("keeps Churches apart, for Members and Church Admins", async () => {
    const { app, church, inB } = await twoTeams();
    const other = await testChurch(app, { members: { zed: {}, ada: { churchAdmin: true } } });
    for (const client of [other.as.zed, other.as.ada]) {
      expectProblem(await client.get(`/api/prayer-requests/${inB.id}`), "not_found");
      expectProblem(await client.get(feedUrl(church.teams.B!)), "not_found");
      expectProblem(await client.get(`/api/teams/${church.teams.B}/prayer-request-counts`), "not_found");
    }
  });

  it("follows Team changes on the next request", async () => {
    const { app, church, inB } = await twoTeams();
    await fixtures(app).setTeams(church, church.members.amy.id, ["A", "B"]);
    expect((await church.as.amy.get(`/api/prayer-requests/${inB.id}`)).statusCode).toBe(200);
    await fixtures(app).setTeams(church, church.members.ben.id, ["A"]);
    expectProblem(await church.as.ben.get(`/api/prayer-requests/${inB.id}`), "not_found");
  });

  it("refuses every Team route to an Account with no Church with not_a_member", async () => {
    const { app, church, inB } = await twoTeams();
    const client = await signedIn(app, await fixtures(app).account());
    const team = church.teams.B!;
    const request = `/api/prayer-requests/${inB.id}`;
    const block = `/api/blocks/${church.members.ben.id}`;
    for (const response of [
      await client.get("/api/teams"),
      await client.get(feedUrl(team)),
      await client.get(`/api/teams/${team}/prayer-request-counts`),
      await client.post(feedUrl(team), { title: "Hi" }),
      await client.get(request),
      await client.put(`${request}/answered`),
      await client.delete(`${request}/answered`),
      await client.put(`${request}/archived`),
      await client.delete(`${request}/archived`),
      await client.get("/api/blocks"),
      await client.put(block),
      await client.delete(block),
    ]) {
      expectProblem(response, "not_a_member");
    }
  });
});

describe("the Team feed", () => {
  it("walks every visible request exactly once, newest first, by cursor", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });
    const team = church.teams.Everyone!;
    const builder = fixtures(app);
    // Five share one timestamp, so the id must break the tie.
    const same = new Date("2026-03-01T12:00:00.123456Z");
    const expected: string[] = [];
    for (let i = 0; i < 12; i++) {
      const createdAt = i < 5 ? same : new Date(Date.UTC(2026, 2, 2 + i));
      await builder.prayerRequest({ teamId: team, requesterMemberId: church.members.ann.id, title: `Request ${i}`, createdAt });
    }
    const all = titles(await church.as.ann.get(feedUrl(team, "?limit=100")));
    expected.push(...all);
    expect(all).toHaveLength(12);
    expect(all.slice(0, 7)).toEqual([11, 10, 9, 8, 7, 6, 5].map((i) => `Request ${i}`));

    const walked: string[] = [];
    let cursor: string | null = null;
    do {
      const page: PrayerRequestPage = (
        await church.as.ann.get(feedUrl(team, `?limit=4${cursor ? `&cursor=${cursor}` : ""}`))
      ).json();
      walked.push(...page.items.map((item) => item.title));
      cursor = page.nextCursor;
    } while (cursor);
    expect(walked).toEqual(expected);
  });

  it("splits requests into Active, Answered and Archived tabs, with matching counts", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });
    const team = church.teams.Everyone!;
    const builder = fixtures(app);
    const requester = church.members.ann.id;
    const now = new Date();
    await builder.prayerRequest({ teamId: team, requesterMemberId: requester, title: "Active" });
    await builder.prayerRequest({ teamId: team, requesterMemberId: requester, title: "Answered", answeredAt: now });
    await builder.prayerRequest({ teamId: team, requesterMemberId: requester, title: "Archived", archivedAt: now });
    await builder.prayerRequest({
      teamId: team,
      requesterMemberId: requester,
      title: "Answered, then Archived",
      answeredAt: now,
      archivedAt: now,
    });
    expect(titles(await church.as.ann.get(feedUrl(team, "?tab=active")))).toEqual(["Active"]);
    expect(titles(await church.as.ann.get(feedUrl(team, "?tab=answered")))).toEqual(["Answered"]);
    expect(titles(await church.as.ann.get(feedUrl(team, "?tab=archived")))).toEqual(["Answered, then Archived", "Archived"]);
    expect((await church.as.ann.get(`/api/teams/${team}/prayer-request-counts`)).json()).toEqual({
      active: 1,
      answered: 1,
      archived: 2,
    });
  });

  it("shows a Former member's request as theirs, with no name", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });
    const { id } = await fixtures(app).prayerRequest({ teamId: church.teams.Everyone!, requesterMemberId: null, title: "From someone who left" });
    expect((await church.as.ann.get(`/api/prayer-requests/${id}`)).json()).toMatchObject({
      requester: { kind: "former_member" },
      isRequester: false,
    });
  });
});
