import type { PrayerRequest, PrayerRequestCounts } from "@prayerteam/domain";
import { TestClock } from "pg-boss";
import { expect } from "vitest";
import type { App } from "../src/app.ts";
import type { ChurchSpec } from "../src/fixture-church.ts";
import { retentionPurgeJob } from "../src/retention/job.ts";
import { drainJobs, fixtures, testApp } from "./app.ts";
import { type Client, testChurch } from "./members.ts";

// Shared by the retention tests (#35): an app whose clock the test moves,
// and the purge run at a chosen time, observed only through the API.

export async function retentionApp(now = "2027-01-01T12:00:00Z") {
  const clock = new TestClock(now);
  const app = await testApp({ clock, jobs: true });
  return { app, clock };
}

// Ann and bob in Everyone; pat is a Church Admin.
export async function retentionChurch(app: App, spec: ChurchSpec = {}) {
  return testChurch(app, { ...spec, members: { ann: {}, bob: {}, pat: { churchAdmin: true } } });
}

// A Prayer Request of ann's, Archived at `archivedAt`.
export async function archived(app: App, church: Awaited<ReturnType<typeof retentionChurch>>, archivedAt: string) {
  return fixtures(app).prayerRequest({
    teamId: church.teams.Everyone!,
    requesterMemberId: church.members.ann.id,
    title: `Archived ${archivedAt}`,
    archivedAt: new Date(archivedAt),
  });
}

// Runs the daily purge as pg-boss would at `at`.
export async function purgeAt(app: App, clock: TestClock, at: string) {
  await clock.setTime(at);
  await app.jobs.enqueue(retentionPurgeJob, {});
  const { failed } = await drainJobs(app);
  expect(failed).toEqual([]);
}

export async function detail(client: Client, id: string): Promise<PrayerRequest | null> {
  const response = await client.get(`/api/prayer-requests/${id}`);
  if (response.statusCode === 404) return null;
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

export const deletesOn = async (client: Client, id: string) => (await detail(client, id))?.deletesOn;

export async function archivedCount(client: Client, teamId: string): Promise<number> {
  return (await client.get(`/api/teams/${teamId}/prayer-request-counts`)).json<PrayerRequestCounts>().archived;
}

export const setPeriod = (client: Client, retentionPeriod: string, confirmedDeletionCount?: number) =>
  client.put("/api/church/settings", {
    retentionPeriod,
    ...(confirmedDeletionCount !== undefined && { confirmedDeletionCount }),
  });
