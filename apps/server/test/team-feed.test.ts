import type { PrayerRequestPage } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { fixtures, testApp } from "./app.ts";
import { testChurch } from "./members.ts";
import { feedUrl, titles } from "./prayer-requests.ts";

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
      await builder.prayerRequest({
        teamId: team,
        requesterMemberId: church.members.ann.id,
        title: `Request ${i}`,
        createdAt,
      });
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
    expect(titles(await church.as.ann.get(feedUrl(team, "?tab=archived")))).toEqual([
      "Answered, then Archived",
      "Archived",
    ]);
    expect((await church.as.ann.get(`/api/teams/${team}/prayer-request-counts`)).json()).toEqual({
      active: 1,
      answered: 1,
      archived: 2,
    });
  });

  it("shows a Former member's request as theirs, with no name", async () => {
    const app = await testApp();
    const church = await testChurch(app, { members: { ann: {} } });
    const { id } = await fixtures(app).prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: null,
      title: "From someone who left",
    });
    expect((await church.as.ann.get(`/api/prayer-requests/${id}`)).json()).toMatchObject({
      requester: { kind: "former_member" },
      isRequester: false,
      canManage: false,
    });
  });
});
