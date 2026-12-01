import type { FastifyPluginCallback } from "fastify";
import { TestClock } from "pg-boss";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { type AnyJob, defineJob } from "../src/jobs/define.ts";
import { drainJobs, testApp, testDatabaseUrl } from "./app.ts";

const minute = 60_000;

function countingJob(options: { cron?: string; name?: string } = {}) {
  const runs: number[] = [];
  const job = defineJob({
    name: options.name ?? "test-timed",
    payload: z.object({}),
    ...(options.cron && { cron: options.cron }),
    run(_payload, { clock }) {
      runs.push(clock.now());
      return Promise.resolve();
    },
  });
  return { job, runs };
}

const enqueueDelayed =
  (job: AnyJob, delaySeconds: number): FastifyPluginCallback =>
  (api, _options, done) => {
    api.post("/test/enqueue", { config: { public: true } }, async () => {
      await api.jobs.enqueue(job, {}, { delaySeconds });
      return { ok: true };
    });
    done();
  };

// An app whose runner polls and runs cron schedules, as in production, on
// the test's clock: time moves only through clock.tick().
function pollingApp(jobs: AnyJob[], clock: TestClock) {
  return testApp({ clock, testJobs: jobs, jobRunner: { connectionString: testDatabaseUrl, maxConnections: 2 } });
}

// Moves the clock in 10-second steps until `done`, for up to 5 minutes:
// tick() fires pg-boss's cron passes and worker polls but doesn't wait for
// handlers.
async function tickUntil(clock: TestClock, done: () => boolean) {
  for (let step = 0; step < 30 && !done(); step++) {
    await clock.tick(10_000);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("delayed jobs", () => {
  test("a job delayed by 15 minutes runs only once the clock passes its start time", async () => {
    const { job, runs } = countingJob();
    const clock = new TestClock("2027-04-01T09:00:00Z");
    const app = await testApp({ jobs: [job], testRoutes: enqueueDelayed(job, 15 * 60), clock });
    await app.inject({ method: "POST", url: "/api/test/enqueue" });

    await clock.setTime("2027-04-01T09:14:00Z");
    expect((await drainJobs(app)).completed).toEqual([]);

    await clock.setTime("2027-04-01T09:16:00Z");
    expect((await drainJobs(app)).completed).toHaveLength(1);
    expect(runs).toEqual([Date.parse("2027-04-01T09:16:00Z")]);
  });
});

// Each test names its own jobs: one left queued by an earlier test would
// otherwise run in a later one, on the same database. Up to 30 clock ticks
// need more than the default timeout under load.
describe("cron schedules", { timeout: 60_000 }, () => {
  test("two instances with the same schedule run it once per tick", async () => {
    const { job, runs } = countingJob({ cron: "* * * * *", name: "test-cron-shared" });
    const clock = new TestClock("2027-04-01T09:00:30Z");
    await pollingApp([job], clock);
    await pollingApp([job], clock);

    await tickUntil(clock, () => runs.length >= 3);

    expect(runs.length).toBeGreaterThanOrEqual(3);
    const minutes = runs.map((at) => Math.floor(at / minute));
    expect(new Set(minutes).size).toBe(minutes.length);
  });

  test("a schedule no longer declared is not run after a restart", async () => {
    const clock = new TestClock("2027-04-01T09:00:30Z");
    const everyMinute = { cron: "* * * * *" };
    const first = await pollingApp(
      [
        countingJob({ ...everyMinute, name: "test-cron-removed" }).job,
        countingJob({ ...everyMinute, name: "test-cron-kept" }).job,
      ],
      clock,
    );
    await first.close();

    const removed = countingJob({ name: "test-cron-removed" });
    const kept = countingJob({ ...everyMinute, name: "test-cron-kept" });
    await pollingApp([removed.job, kept.job], clock);
    await tickUntil(clock, () => kept.runs.length >= 3);
    expect(kept.runs.length).toBeGreaterThanOrEqual(3);

    expect(removed.runs).toEqual([]);
  });
});
