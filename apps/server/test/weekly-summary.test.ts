import type { PrayerRequestFixture } from "@prayerteam/db/fixtures";
import { TestClock } from "pg-boss";
import { describe, expect, it } from "vitest";
import { fixtures, testApp } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";

// A Team's Weekly Summary through the API (#52, ADR 0009).
const now = new Date("2026-11-29T18:00:00Z");
const hours = (n: number) => new Date(now.getTime() - n * 60 * 60 * 1000);
const summaryUrl = (teamId: string, query = "") => `/api/teams/${teamId}/weekly-summary${query}`;

async function churchWithAdmin() {
  const app = await testApp({ clock: new TestClock(now.toISOString()) });
  const church = await testChurch(app, {
    teams: ["Youth"],
    members: { ann: {}, bob: {}, pat: { churchAdmin: true, teams: [] }, yan: { teams: ["Youth"] } },
  });
  const builder = fixtures(app);
  type Extra = Omit<PrayerRequestFixture, "teamId" | "requesterMemberId" | "title"> & { teamId?: string; by?: string };
  const add = (title: string, { teamId, by, ...rest }: Extra = {}) =>
    builder.prayerRequest({
      teamId: teamId ?? church.teams.Everyone!,
      requesterMemberId: by ?? church.members.ann.id,
      title,
      createdAt: hours(1),
      ...rest,
    });
  return { church, add, builder };
}

describe("the Weekly Summary", () => {
  it("covers the seven days up to now: 6d23h ago is in, 7d1h ago is out", async () => {
    const { church, add } = await churchWithAdmin();
    await add("Just inside", { createdAt: hours(6 * 24 + 23) });
    await add("Just outside", { createdAt: hours(7 * 24 + 1) });
    await add("Old but answered this week", { createdAt: hours(30 * 24), answeredAt: hours(2) });
    await add("Old and answered long ago", { createdAt: hours(30 * 24), answeredAt: hours(8 * 24) });
    const response = await church.as.pat.get(summaryUrl(church.teams.Everyone!));
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toBe("text/plain; charset=utf-8");
    expect(response.headers["content-disposition"]).toBeUndefined();
    expect(response.body).toContain("Just inside");
    expect(response.body).toContain("ANSWERED: Old but answered this week");
    expect(response.body).not.toContain("Just outside");
    expect(response.body).not.toContain("answered long ago");
    // Answered first.
    expect(response.body.indexOf("Old but answered")).toBeLessThan(response.body.indexOf("Just inside"));
  });

  it("takes in an old request given an Update this week, and lists all its Updates, oldest first", async () => {
    const { church, add, builder } = await churchWithAdmin();
    const ann = church.members.ann.id;
    const updated = await add("Updated just inside", { createdAt: hours(30 * 24) });
    await builder.update({
      prayerRequestId: updated.id,
      authorMemberId: ann,
      body: "Surgery is booked.",
      createdAt: hours(20 * 24),
    });
    await builder.update({
      prayerRequestId: updated.id,
      authorMemberId: ann,
      body: "Home again.",
      createdAt: hours(6 * 24 + 23),
    });
    const stale = await add("Updated just outside", { createdAt: hours(30 * 24) });
    await builder.update({
      prayerRequestId: stale.id,
      authorMemberId: ann,
      body: "Old news.",
      createdAt: hours(7 * 24 + 1),
    });
    const archived = await add("Updated but Archived", { createdAt: hours(30 * 24), archivedAt: hours(1) });
    await builder.update({
      prayerRequestId: archived.id,
      authorMemberId: ann,
      body: "Hidden news.",
      createdAt: hours(2),
    });

    const body = (await church.as.pat.get(summaryUrl(church.teams.Everyone!))).body;
    expect(body).toContain("Updated just inside");
    expect(body).toMatch(/Surgery is booked\.[\s\S]*Home again\./);
    expect(body).not.toContain("Updated just outside");
    expect(body).not.toContain("Old news.");
    expect(body).not.toContain("Hidden news.");
  });

  it("leaves out Archived requests and other Teams'", async () => {
    const { church, add } = await churchWithAdmin();
    await add("Kept");
    await add("Archived", { archivedAt: hours(0.5) });
    await add("Youth's", { teamId: church.teams.Youth!, by: church.members.yan.id });
    const body = (await church.as.pat.get(summaryUrl(church.teams.Everyone!))).body;
    expect(body).toContain("Kept");
    expect(body).not.toContain("Archived");
    expect(body).not.toContain("Youth's");
  });

  it("ignores the Church Admin's own Blocks", async () => {
    const { church, add } = await churchWithAdmin();
    await add("Bob's request", { by: church.members.bob.id });
    expect((await church.as.pat.put(`/api/blocks/${church.members.bob.id}`)).statusCode).toBe(204);
    expect((await church.as.pat.get(summaryUrl(church.teams.Everyone!))).body).toContain("Bob's request");
  });

  it("never shows a Submitter's email", async () => {
    const { church, add } = await churchWithAdmin();
    await add("Pray for Ruth", { submitter: { name: "Ruth", email: "ruth@example.org" } });
    const body = (await church.as.pat.get(summaryUrl(church.teams.Everyone!))).body;
    expect(body).toContain("Posted by Ann for Ruth on");
    expect(body).not.toContain("ruth@example.org");
  });

  it("downloads as a .txt attachment", async () => {
    const { church } = await churchWithAdmin();
    const response = await church.as.pat.get(summaryUrl(church.teams.Everyone!, "?download=1"));
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-disposition"]).toBe(
      'attachment; filename="everyone-weekly-summary-2026-11-29.txt"',
    );
  });

  it("is refused to a Member who isn't a Church Admin, and hidden from one who can't see the Team", async () => {
    const { church } = await churchWithAdmin();
    expectProblem(await church.as.ann.get(summaryUrl(church.teams.Everyone!)), "not_church_admin");
    expectProblem(await church.as.ann.get(summaryUrl(church.teams.Youth!)), "not_found");
    expectProblem(await church.as.pat.get(summaryUrl(crypto.randomUUID())), "not_found");
  });
});
