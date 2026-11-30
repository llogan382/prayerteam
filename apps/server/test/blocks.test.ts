import type { PrayerRequest, PrayerRequestPage } from "@prayerteam/domain";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixtures, testApp } from "./app.ts";
import { type Client, testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

async function setUp() {
  const app = await testApp();
  const church = await testChurch(app, { members: { ann: {}, bob: {}, cat: {}, pat: { churchAdmin: true } } });
  const team = church.teams.Everyone!;
  const post = async (client: Client, title: string): Promise<PrayerRequest> =>
    (await client.post(`/api/teams/${team}/prayer-requests`, { title })).json();
  const fromBob = await post(church.as.bob, "Bob's request");
  await post(church.as.ann, "Ann's request");
  const feed = async (client: Client, query = "") =>
    ((await client.get(`/api/teams/${team}/prayer-requests${query}`)).json() as PrayerRequestPage).items.map(
      (item) => item.title,
    );
  const counts = async (client: Client) => (await client.get(`/api/teams/${team}/prayer-request-counts`)).json();
  return { app, church, team, fromBob, feed, counts };
}

describe("Blocking a Member", () => {
  it("hides their requests from the blocker's feeds, counts and links, until unblocked", async () => {
    const { church, fromBob, feed, counts } = await setUp();
    const bob = church.members.bob.id;
    expect((await church.as.ann.put(`/api/blocks/${bob}`)).statusCode).toBe(204);

    expect(await feed(church.as.ann)).toEqual(["Ann's request"]);
    expect(await counts(church.as.ann)).toEqual({ active: 1, answered: 0, archived: 0 });
    expectProblem(await church.as.ann.get(`/api/prayer-requests/${fromBob.id}`), "not_found");

    // Silent: Bob still sees Ann's, and Cat sees both.
    expect(await feed(church.as.bob)).toEqual(["Ann's request", "Bob's request"]);
    expect(await feed(church.as.cat)).toEqual(["Ann's request", "Bob's request"]);

    expect((await church.as.ann.get("/api/blocks")).json()).toEqual({ items: [{ id: bob, displayName: "Bob" }] });
    expect((await church.as.ann.delete(`/api/blocks/${bob}`)).statusCode).toBe(204);
    expect(await feed(church.as.ann)).toEqual(["Ann's request", "Bob's request"]);
    expect((await church.as.ann.get("/api/blocks")).json()).toEqual({ items: [] });
  });

  it("filters every tab and every page", async () => {
    const { app, church, team, feed } = await setUp();
    const builder = fixtures(app);
    for (let i = 0; i < 6; i++) {
      await builder.prayerRequest({
        teamId: team,
        requesterMemberId: church.members.bob.id,
        title: `Bob ${i}`,
        archivedAt: new Date(),
      });
      await builder.prayerRequest({
        teamId: team,
        requesterMemberId: church.members.cat.id,
        title: `Cat ${i}`,
        archivedAt: new Date(),
      });
    }
    await church.as.ann.put(`/api/blocks/${church.members.bob.id}`);
    const walked: string[] = [];
    let cursor: string | null = null;
    do {
      const page: PrayerRequestPage = (
        await church.as.ann.get(
          `/api/teams/${team}/prayer-requests?tab=archived&limit=2${cursor ? `&cursor=${cursor}` : ""}`,
        )
      ).json();
      walked.push(...page.items.map((item) => item.title));
      cursor = page.nextCursor;
    } while (cursor);
    expect(walked.sort()).toEqual([0, 1, 2, 3, 4, 5].map((i) => `Cat ${i}`));
    expect(await feed(church.as.ann, "?tab=archived&limit=100")).toHaveLength(6);
  });

  it("applies to a Church Admin's view too", async () => {
    const { church, fromBob, feed } = await setUp();
    await church.as.pat.put(`/api/blocks/${church.members.bob.id}`);
    expect(await feed(church.as.pat)).toEqual(["Ann's request"]);
    expectProblem(await church.as.pat.get(`/api/prayer-requests/${fromBob.id}`), "not_found");
  });

  it("does nothing extra the second time", async () => {
    const { church } = await setUp();
    expect((await church.as.ann.put(`/api/blocks/${church.members.bob.id}`)).statusCode).toBe(204);
    expect((await church.as.ann.put(`/api/blocks/${church.members.bob.id}`)).statusCode).toBe(204);
    expect((await church.as.ann.get("/api/blocks")).json().items).toHaveLength(1);
  });

  it("refuses yourself, another Church's Member and an unknown id alike with cannot_block", async () => {
    const { app, church } = await setUp();
    const other = await testChurch(app, { members: { zed: {} } });
    for (const id of [church.members.ann.id, other.members.zed.id, randomUUID()]) {
      expectProblem(await church.as.ann.put(`/api/blocks/${id}`), "cannot_block");
    }
    expect((await church.as.ann.get("/api/blocks")).json()).toEqual({ items: [] });
  });

  it("answers unblocking someone not Blocked with not_found", async () => {
    const { church } = await setUp();
    expectProblem(await church.as.ann.delete(`/api/blocks/${church.members.bob.id}`), "not_found");
  });
});
