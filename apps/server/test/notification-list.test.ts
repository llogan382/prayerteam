import { TestClock } from "pg-boss";
import { describe, expect, it } from "vitest";
import { cleanUpJob } from "../src/notifications/clean-up-job.ts";
import { drainJobs } from "./app.ts";
import { testChurch } from "./members.ts";
import { expectProblem } from "./problem.ts";
import { inbox, notificationsApp, registerToken, settle, unread } from "./notifications.ts";
import { post } from "./prayer-requests.ts";

async function setUp(clock = new TestClock()) {
  const { app, push } = await notificationsApp({ clock });
  const church = await testChurch(app, { members: { ann: {}, bob: {} } });
  return { app, push, church, clock };
}

// The in-app list (#22): newest first, read one by one or all at once, and
// gone after 30 days.
describe("the notification list", () => {
  it("is marked read one entry at a time, or all at once", async () => {
    const { app, church } = await setUp();
    for (const title of ["One", "Two", "Three"]) await post(church.as.ann, church.teams.Everyone!, title);
    await settle(app);
    const entries = await inbox(church.as.bob);
    expect(entries.map((e) => e.snippet)).toEqual(["Three", "Two", "One"]);
    expect(await unread(church.as.bob)).toBe(3);

    expect((await church.as.bob.put(`/api/notifications/${entries[1]!.id}/read`)).statusCode).toBe(204);
    expect((await church.as.bob.put(`/api/notifications/${entries[1]!.id}/read`)).statusCode).toBe(204);
    expect((await inbox(church.as.bob)).map((e) => e.readAt !== null)).toEqual([false, true, false]);
    expect(await unread(church.as.bob)).toBe(2);
    expectProblem(await church.as.ann.put(`/api/notifications/${entries[0]!.id}/read`), "not_found");

    expect((await church.as.bob.put("/api/notifications/read")).statusCode).toBe(204);
    expect(await unread(church.as.bob)).toBe(0);
  });

  it("pages newest first", async () => {
    const { app, church } = await setUp();
    for (const title of ["One", "Two", "Three"]) await post(church.as.ann, church.teams.Everyone!, title);
    await settle(app);
    const first = (await church.as.bob.get("/api/notifications?limit=2")).json();
    expect(first.items.map((e: { snippet: string }) => e.snippet)).toEqual(["Three", "Two"]);
    const second = (await church.as.bob.get(`/api/notifications?limit=2&cursor=${first.nextCursor}`)).json();
    expect(second.items.map((e: { snippet: string }) => e.snippet)).toEqual(["One"]);
    expect(second.nextCursor).toBeNull();
  });

  it("forgets entries after 30 days, and tokens unseen for as long", async () => {
    const { app, push, church, clock } = await setUp(new TestClock("2027-05-01T08:00:00Z"));
    await registerToken(church.as.bob);
    await post(church.as.ann, church.teams.Everyone!, "Old");
    await settle(app);
    await clock.setTime("2027-05-20T08:00:00Z");
    await post(church.as.ann, church.teams.Everyone!, "Newer");
    await settle(app);
    await clock.setTime("2027-05-31T09:00:00Z");
    await app.jobs.enqueue(cleanUpJob, {});
    await drainJobs(app);
    expect((await inbox(church.as.bob)).map((e) => e.snippet)).toEqual(["Newer"]);

    push.sent.length = 0;
    await post(church.as.ann, church.teams.Everyone!, "Latest");
    await settle(app);
    expect(push.sent).toEqual([]);
  });
});
