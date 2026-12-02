import { deletionDate } from "@prayerteam/domain";
import { describe, expect, it } from "vitest";
import { fixtures } from "./app.ts";
import { archived, deletesOn, purgeAt, retentionApp, retentionChurch, setPeriod } from "./retention.ts";

// "Will be deleted on <date>" (ADR 0008, #35): who sees it, and the date.
describe("the deletion date", () => {
  it("is shown to the requester and Church Admins only, on Archived requests only", async () => {
    const { app } = await retentionApp();
    const church = await retentionChurch(app);
    const { id } = await archived(app, church, "2027-03-05T12:00:00Z");
    const active = await fixtures(app).prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann.id,
      title: "Active",
    });

    expect(await deletesOn(church.as.ann, id)).toBe("2028-03-05");
    expect(await deletesOn(church.as.pat, id)).toBe("2028-03-05");
    expect(await deletesOn(church.as.bob, id)).toBeUndefined();
    expect(await deletesOn(church.as.ann, active.id)).toBeUndefined();
    const answered = await fixtures(app).prayerRequest({
      teamId: church.teams.Everyone!,
      requesterMemberId: church.members.ann.id,
      title: "Answered",
      answeredAt: new Date("2020-01-01"),
    });
    expect(await deletesOn(church.as.ann, answered.id)).toBeUndefined();
  });

  it("is hidden when the Church keeps Archived requests forever, and moves when the period changes", async () => {
    const { app } = await retentionApp();
    const church = await retentionChurch(app);
    const { id } = await archived(app, church, "2027-03-05T12:00:00Z");

    expect((await setPeriod(church.as.pat, "two_years")).statusCode).toBe(200);
    expect(await deletesOn(church.as.ann, id)).toBe("2029-03-05");
    expect((await setPeriod(church.as.pat, "never")).statusCode).toBe(200);
    expect(await deletesOn(church.as.ann, id)).toBeUndefined();
    expect(await deletesOn(church.as.pat, id)).toBeUndefined();
  });

  it("counts from the archived date in the Church's time zone, not UTC's", async () => {
    const { app, clock } = await retentionApp();
    // 00:30 on 1 February in Auckland is still 31 January, 11:30, in UTC.
    const church = await retentionChurch(app, { timeZone: "Pacific/Auckland" });
    const { id } = await archived(app, church, "2027-01-31T11:30:00Z");
    expect(await deletesOn(church.as.ann, id)).toBe("2028-02-01");

    // Gone from the first run on 1 February, Auckland time: 31 January,
    // 11:00, in UTC.
    await purgeAt(app, clock, "2028-01-31T10:59:00Z");
    expect(await deletesOn(church.as.ann, id)).toBe("2028-02-01");
    await purgeAt(app, clock, "2028-01-31T11:01:00Z");
    expect(await deletesOn(church.as.ann, id)).toBeUndefined();
  });

  it("falls on 28 February a year after 29 February, and the purge agrees", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app);
    const { id } = await archived(app, church, "2028-02-29T12:00:00Z");
    expect(await deletesOn(church.as.ann, id)).toBe("2029-02-28");

    await purgeAt(app, clock, "2029-02-27T23:59:00Z");
    expect(await deletesOn(church.as.ann, id)).toBe("2029-02-28");
    await purgeAt(app, clock, "2029-02-28T00:01:00Z");
    expect(await deletesOn(church.as.ann, id)).toBeUndefined();
  });

  it("goes only to Church Admins on a departed Member's request, counted from departure", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app);
    expect(
      (await church.as.ann.post(`/api/teams/${church.teams.Everyone!}/prayer-requests`, { title: "Exams" })).statusCode,
    ).toBe(201);
    const [{ id }] = (await church.as.bob.get(`/api/teams/${church.teams.Everyone!}/prayer-requests`)).json().items;
    // The database archives at its own now(), between these two instants.
    const before = new Date();
    expect((await church.as.ann.delete("/api/church/membership")).statusCode).toBe(204);
    const after = new Date();

    const date = await deletesOn(church.as.pat, id);
    expect([deletionDate(before, "UTC", "one_year"), deletionDate(after, "UTC", "one_year")]).toContain(date);
    expect(await deletesOn(church.as.bob, id)).toBeUndefined();

    await purgeAt(app, clock, `${date}T00:01:00Z`);
    expect(await deletesOn(church.as.pat, id)).toBeUndefined();
    expect((await church.as.pat.get(`/api/prayer-requests/${id}`)).statusCode).toBe(404);
  });
});
