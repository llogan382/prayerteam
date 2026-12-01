import { describe, expect, it } from "vitest";
import { deletionDate } from "@prayerteam/domain";
import { expectProblem } from "./problem.ts";
import { archived, archivedCount, detail, purgeAt, retentionApp, retentionChurch, setPeriod } from "./retention.ts";

const preview = async (client: Parameters<typeof setPeriod>[0], period: string) =>
  (await client.get(`/api/church/retention-preview?period=${period}`)).json().deletionCount;

// Changing the retention period (ADR 0008, #35): it applies at once to
// every Archived Prayer Request, and shortening it asks first.
describe("changing the retention period", () => {
  it("asks to confirm a shortening that deletes within a day, and refuses a stale count", async () => {
    // Noon on 9 July: a six-month period would delete what was archived up
    // to 10 January by the end of tomorrow.
    const { app, clock } = await retentionApp("2027-07-09T12:00:00Z");
    const church = await retentionChurch(app);
    const due = await archived(app, church, "2027-01-10T12:00:00Z");
    const later = await archived(app, church, "2027-01-12T12:00:00Z");

    expect(await preview(church.as.pat, "six_months")).toBe(1);
    expect(
      expectProblem(await setPeriod(church.as.pat, "six_months"), "retention_change_needs_confirmation").deletionCount,
    ).toBe(1);

    const another = await archived(app, church, "2027-01-09T12:00:00Z");
    const stale = expectProblem(await setPeriod(church.as.pat, "six_months", 1), "retention_change_needs_confirmation");
    expect(stale.deletionCount).toBe(2);
    expect((await church.as.pat.get("/api/church/settings")).json()).toEqual({ retentionPeriod: "one_year" });

    expect((await setPeriod(church.as.pat, "six_months", 2)).json()).toEqual({ retentionPeriod: "six_months" });
    await purgeAt(app, clock, "2027-07-10T03:00:00Z");
    expect(await detail(church.as.ann, due.id)).toBeNull();
    expect(await detail(church.as.ann, another.id)).toBeNull();
    expect(await detail(church.as.ann, later.id)).not.toBeNull();
  });

  it("saves a shortening that deletes nothing within a day without asking", async () => {
    const { app } = await retentionApp("2027-07-01T12:00:00Z");
    const church = await retentionChurch(app);
    await archived(app, church, "2027-03-01T12:00:00Z");

    expect(await preview(church.as.pat, "six_months")).toBe(0);
    expect((await setPeriod(church.as.pat, "six_months")).statusCode).toBe(200);
  });

  it("saves requests that were due when lengthened or set to Never, without asking", async () => {
    const { app, clock } = await retentionApp("2027-07-01T12:00:00Z");
    const church = await retentionChurch(app);
    expect((await setPeriod(church.as.pat, "six_months")).statusCode).toBe(200);
    const first = await archived(app, church, "2027-01-01T12:00:00Z");

    expect((await setPeriod(church.as.pat, "two_years")).statusCode).toBe(200);
    await purgeAt(app, clock, "2027-07-02T03:00:00Z");
    expect(await detail(church.as.ann, first.id)).not.toBeNull();

    expect((await setPeriod(church.as.pat, "never")).statusCode).toBe(200);
    await purgeAt(app, clock, "2040-01-01T03:00:00Z");
    expect(await detail(church.as.ann, first.id)).not.toBeNull();
  });

  it("stops the clock on un-archiving, and restarts it from zero on re-archiving", async () => {
    const { app, clock } = await retentionApp();
    const church = await retentionChurch(app, { timeZone: "America/Chicago" });
    const { id } = await archived(app, church, "2020-01-01T12:00:00Z");
    expect((await church.as.ann.delete(`/api/prayer-requests/${id}/archived`)).statusCode).toBe(200);
    await purgeAt(app, clock, "2030-01-01T03:00:00Z");
    expect(await detail(church.as.ann, id)).toMatchObject({ state: "active" });

    // Re-archived now, by the database's clock: a year from the Church's
    // local date then, which may change during the request.
    const before = new Date();
    expect((await church.as.ann.put(`/api/prayer-requests/${id}/archived`)).statusCode).toBe(200);
    const after = new Date();
    const deletesOn = (await detail(church.as.ann, id))?.deletesOn;
    const expected = [before, after].map((at) => deletionDate(at, "America/Chicago", "one_year"));
    expect(expected).toContain(deletesOn);
    // In Chicago, 03:00 UTC on that date is still the evening before; the
    // next day's run is the first on the date.
    await purgeAt(app, clock, `${deletesOn}T03:00:00Z`);
    expect(await detail(church.as.ann, id)).not.toBeNull();
    const nextRun = new Date(Date.parse(`${deletesOn}T03:00:00Z`) + 86_400_000).toISOString();
    await purgeAt(app, clock, nextRun);
    expect(await detail(church.as.ann, id)).toBeNull();
  });
});

describe("each Church's purge", () => {
  it("follows its own period and time zone at the 03:00 UTC run", async () => {
    const { app, clock } = await retentionApp();
    // 03:00 UTC on 11 January 2028 is the evening of 10 January in Chicago
    // and the afternoon of 11 January in Auckland.
    const west = await retentionChurch(app, { timeZone: "America/Chicago" });
    const east = await retentionChurch(app, { timeZone: "Pacific/Auckland" });
    const never = await retentionChurch(app);
    // East keeps Archived requests for 2 years, west for the default 1.
    expect((await setPeriod(east.as.pat, "two_years")).statusCode).toBe(200);
    expect((await setPeriod(never.as.pat, "never")).statusCode).toBe(200);
    const today = await archived(app, west, "2027-01-10T18:00:00Z");
    const tomorrow = await archived(app, east, "2026-01-11T12:00:00Z");
    const westOld = await archived(app, west, "2026-06-01T12:00:00Z");
    const forever = await archived(app, never, "2020-01-01T12:00:00Z");
    expect((await detail(west.as.ann, today.id))?.deletesOn).toBe("2028-01-10");
    expect((await detail(east.as.ann, tomorrow.id))?.deletesOn).toBe("2028-01-12");

    await purgeAt(app, clock, "2028-01-11T03:00:00Z");

    expect(await archivedCount(west.as.ann, west.teams.Everyone!)).toBe(0);
    expect(await detail(west.as.ann, westOld.id)).toBeNull();
    expect(await detail(east.as.ann, tomorrow.id)).not.toBeNull();
    expect(await detail(never.as.ann, forever.id)).not.toBeNull();
  });
});
