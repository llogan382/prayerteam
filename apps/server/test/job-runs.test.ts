import { createTestDatabase } from "@prayerteam/db/testing";
import type { FastifyPluginCallback } from "fastify";
import { TestClock } from "pg-boss";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { defineJob, type Job } from "../src/jobs/define.ts";
import { drainJobs, testApp } from "./app.ts";
import { captureLogs } from "./logs.ts";

const secret = "a payload that must never be logged";

// A job that throws `failures` times, then records the clock's time.
function flakyJob(failures: number) {
  const seen: number[] = [];
  const job = defineJob({
    name: "test-flaky",
    payload: z.object({ secret: z.string() }),
    retryLimit: 2,
    // Immediate retries: these tests count attempts (job-options.test.ts
    // covers the default backoff).
    retryDelaySeconds: 0,
    retryBackoff: false,
    run(_payload, { clock }) {
      seen.push(clock.now());
      return seen.length <= failures ? Promise.reject(new Error("not this time")) : Promise.resolve();
    },
  });
  return { job, seen };
}

const enqueueOnce =
  (job: Job<{ secret: string }>): FastifyPluginCallback =>
  (api, _options, done) => {
    api.post("/test/enqueue", { config: { public: true } }, async () => {
      await api.jobs.enqueue(job, { secret });
      return { ok: true };
    });
    done();
  };

describe("job attempts", () => {
  test("a job that fails twice then succeeds completes on its third attempt", async () => {
    const { job, seen } = flakyJob(2);
    const app = await testApp({ jobs: [job], testRoutes: enqueueOnce(job) });
    await app.inject({ method: "POST", url: "/api/test/enqueue" });

    const drained = await drainJobs(app);

    expect(seen).toHaveLength(3);
    expect(drained.completed.map((run) => run.attempt)).toEqual([3]);
    expect(drained.failed).toEqual([]);
  });

  test("a job that always fails ends failed and is logged without its payload", async () => {
    const { job } = flakyJob(Infinity);
    const { lines, logger } = captureLogs();
    const app = await testApp({ jobs: [job], testRoutes: enqueueOnce(job), logger });
    await app.inject({ method: "POST", url: "/api/test/enqueue" });

    const drained = await drainJobs(app);

    expect(drained.failed).toHaveLength(1);
    const failure = lines.find((line) => line.msg === "job failed");
    expect(failure).toMatchObject({ job: { name: "test-flaky", id: drained.failed[0]!.id } });
    expect(JSON.stringify(lines)).not.toContain(secret);
  });

  test("a handler sees the app's clock", async () => {
    const { job, seen } = flakyJob(0);
    const clock = new TestClock("2027-03-01T09:00:00Z");
    const app = await testApp({ jobs: [job], testRoutes: enqueueOnce(job), clock });
    await app.inject({ method: "POST", url: "/api/test/enqueue" });

    await drainJobs(app);

    expect(seen).toEqual([Date.parse("2027-03-01T09:00:00Z")]);
  });
});

describe("the runner switch", () => {
  test("with the runner off, enqueueing fails loudly", async () => {
    const { job } = flakyJob(0);
    const app = await testApp({ testRoutes: enqueueOnce(job) });

    const response = await app.inject({ method: "POST", url: "/api/test/enqueue" });

    expect(response.statusCode).toBe(500);
  });

  test("with the runner on, a database without the pg-boss schema stops startup", async () => {
    const bare = await createTestDatabase();
    try {
      await bare.pool.query("drop schema pgboss cascade");
      const start = testApp({ jobs: true, jobRunner: { connectionString: bare.connectionString, poll: false } });
      await expect(start).rejects.toThrow(/pgboss/i);
    } finally {
      await bare.close();
    }
  });
});
