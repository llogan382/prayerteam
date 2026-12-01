import { sql } from "drizzle-orm";
import { TestClock } from "pg-boss";
import { describe, expect, it } from "vitest";
import { fixtures, testApp, testDatabase, testDatabaseUrl } from "./app.ts";
import { tickUntil } from "./jobs.ts";
import { inbox, settle } from "./notifications.ts";
import { feedUrl, post, titles } from "./prayer-requests.ts";
import { archived, archivedCount, deletesOn, detail, purgeAt, retentionApp, retentionChurch } from "./retention.ts";

// The retention purge (ADR 0008, #35), run with a chosen "now".
describe("the retention purge", () => {
  it("deletes an Archived Prayer Request on its date, not the day before", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app);
    const everyone = church.teams.Everyone!;
    const { id } = await archived(app, church, "2027-01-10T12:00:00Z");
    expect(await deletesOn(church.as.ann, id)).toBe("2028-01-10");

    await purgeAt(app, clock, "2028-01-09T23:59:00Z");
    expect(await detail(church.as.ann, id)).not.toBeNull();
    expect(await archivedCount(church.as.ann, everyone)).toBe(1);

    await purgeAt(app, clock, "2028-01-10T00:01:00Z");
    expect(await detail(church.as.ann, id)).toBeNull();
    expect(await archivedCount(church.as.ann, everyone)).toBe(0);
    expect(titles(await church.as.ann.get(feedUrl(everyone, "?tab=archived")))).toEqual([]);
  });

  it("never deletes Active or Answered Prayer Requests, however old", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app);
    const old = { teamId: church.teams.Everyone!, requesterMemberId: church.members.ann.id };
    const active = await fixtures(app).prayerRequest({ ...old, title: "Active", createdAt: new Date("2020-01-01") });
    const answered = await fixtures(app).prayerRequest({
      ...old,
      title: "Answered",
      createdAt: new Date("2020-01-01"),
      answeredAt: new Date("2020-02-01"),
    });

    await purgeAt(app, clock, "2030-01-01T03:00:00Z");

    expect(await detail(church.as.bob, active.id)).toMatchObject({ state: "active" });
    expect(await detail(church.as.bob, answered.id)).toMatchObject({ state: "answered" });
  });

  // Every table hanging off a Prayer Request cascades (packages/db/README.md):
  // a later spec adding one adds it here.
  it("takes the Updates, Comments, Prayed Marks, Following and notifications with it", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app);
    const request = await post(church.as.ann, church.teams.Everyone!, "Surgery");
    const on = (path: string) => `/api/prayer-requests/${request.id}/${path}`;
    expect((await church.as.bob.post(on("prayed-marks"))).statusCode).toBeLessThan(300);
    expect((await church.as.bob.put(on("following"))).statusCode).toBeLessThan(300);
    expect((await church.as.bob.post(on("comments"), { body: "Praying" })).statusCode).toBe(201);
    expect((await church.as.ann.post(on("updates"), { body: "Went well" })).statusCode).toBe(201);
    await settle(app);
    expect((await inbox(church.as.bob)).length).toBeGreaterThan(0);
    expect((await church.as.ann.put(on("archived"))).statusCode).toBe(200);
    const date = await deletesOn(church.as.ann, request.id);

    await purgeAt(app, clock, `${date}T03:00:00Z`);

    expect(await detail(church.as.ann, request.id)).toBeNull();
    expect((await church.as.bob.get(on("thread"))).statusCode).toBe(404);
    expect(await inbox(church.as.bob)).toEqual([]);
    expect(await inbox(church.as.ann)).toEqual([]);
  });

  // The smoke test: the schedule is registered, and fires the purge at
  // 03:00 UTC on the clock, as in production.
  it("runs from its daily 03:00 UTC schedule while the runner polls", { timeout: 60_000 }, async () => {
    const clock = new TestClock("2027-01-10T12:00:00Z");
    const app = await testApp({ clock, jobRunner: { connectionString: testDatabaseUrl, maxConnections: 2 } });
    const schedules = await testDatabase.db.execute<{ cron: string }>(
      sql`select cron from pgboss.schedule where name = 'retention-purge'`,
    );
    expect(schedules.rows).toEqual([{ cron: "0 3 * * *" }]);
    const church = await retentionChurch(app);
    const { id } = await archived(app, church, "2027-01-10T12:00:00Z");

    await clock.setTime("2028-01-10T02:59:30Z");
    await tickUntil(clock, async () => (await detail(church.as.ann, id)) === null);

    expect(await detail(church.as.ann, id)).toBeNull();
    expect(clock.now()).toBeGreaterThanOrEqual(Date.parse("2028-01-10T03:00:00Z"));
  });

  it("can run twice at the same time, and clears a backlog bigger than one batch", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app);
    const backlog = Array.from({ length: 501 }, (_, i) => `2027-01-01T00:${String(i % 60).padStart(2, "0")}:00Z`);
    for (let i = 0; i < backlog.length; i += 50) {
      await Promise.all(backlog.slice(i, i + 50).map((at) => archived(app, church, at)));
    }
    const kept = await archived(app, church, "2027-06-01T12:00:00Z");

    await purgeAt(app, clock, "2028-01-02T03:00:00Z");
    await purgeAt(app, clock, "2028-01-02T03:00:00Z");

    expect(await archivedCount(church.as.ann, church.teams.Everyone!)).toBe(1);
    expect(await detail(church.as.ann, kept.id)).not.toBeNull();
  });
});
