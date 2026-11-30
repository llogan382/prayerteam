import type { FastifyPluginCallback } from "fastify";
import { TestClock } from "pg-boss";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { defineJob, type Job } from "../src/jobs/define.ts";
import { drainJobs, testApp } from "./app.ts";

const Payload = z.object({ key: z.string() });

const enqueue =
  (job: Job<{ key: string }>): FastifyPluginCallback =>
  (api, _options, done) => {
    api.post<{ Body: { key: string } }>("/test/enqueue", { config: { public: true } }, async (request) => {
      await api.jobs.enqueue(job, { key: request.body.key });
      return { ok: true };
    });
    done();
  };

describe("job options", () => {
  test("by default a failed job is retried after a delay, not straight away", async () => {
    let attempts = 0;
    const job = defineJob({
      name: "test-backoff",
      payload: Payload,
      run() {
        attempts++;
        return attempts === 1 ? Promise.reject(new Error("not this time")) : Promise.resolve();
      },
    });
    const clock = new TestClock("2027-02-01T08:00:00Z");
    const app = await testApp({ jobs: [job], testRoutes: enqueue(job), clock });
    await app.inject({ method: "POST", url: "/api/test/enqueue", payload: { key: "a" } });

    const first = await drainJobs(app);
    expect(first.completed).toEqual([]);
    expect(attempts).toBe(1);

    await clock.setTime("2027-02-01T09:00:00Z");
    const second = await drainJobs(app);
    expect(second.completed.map((run) => run.attempt)).toEqual([2]);
  });

  test("a singleton job is queued once per key", async () => {
    const ran: string[] = [];
    const job = defineJob({
      name: "test-singleton",
      payload: Payload,
      singletonKey: (payload) => payload.key,
      run(payload) {
        ran.push(payload.key);
        return Promise.resolve();
      },
    });
    const app = await testApp({ jobs: [job], testRoutes: enqueue(job) });
    for (const key of ["a", "a", "b"]) await app.inject({ method: "POST", url: "/api/test/enqueue", payload: { key } });

    await drainJobs(app);

    expect(ran.sort()).toEqual(["a", "b"]);
  });
});
