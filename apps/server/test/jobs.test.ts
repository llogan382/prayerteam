import { sql } from "drizzle-orm";
import type { FastifyPluginCallback } from "fastify";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { defineJob } from "../src/jobs/define.ts";
import { drainJobs, testApp, testDatabase } from "./app.ts";

// A test-only job that records every payload it ran with.
function recordingJob(name = "test-record") {
  const ran: unknown[] = [];
  const job = defineJob({
    name,
    payload: z.object({ value: z.string() }),
    run(payload) {
      ran.push(payload);
      return Promise.resolve();
    },
  });
  return { job, ran };
}

// Enqueues inside a transaction that writes, then commits or rolls back.
function enqueueRoute(job: ReturnType<typeof recordingJob>["job"]): FastifyPluginCallback {
  return (api, _options, done) => {
    api.post<{ Body: { value: unknown; rollback?: boolean } }>(
      "/test/enqueue",
      { config: { public: true } },
      async (request) => {
        await testDatabase.db
          .transaction(async (tx) => {
            await tx.execute(sql`select 1`);
            await api.jobs.enqueue(job, { value: request.body.value as string }, { tx });
            if (request.body.rollback) throw new Error("rolled back on purpose");
          })
          .catch((error: Error) => {
            if (error.message !== "rolled back on purpose") throw error;
          });
        return { ok: true };
      },
    );
    done();
  };
}

describe("transactional enqueue", () => {
  test("a committed transaction's job runs once with its payload", async () => {
    const { job, ran } = recordingJob();
    const app = await testApp({ jobs: [job], testRoutes: enqueueRoute(job) });
    await app.inject({ method: "POST", url: "/api/test/enqueue", payload: { value: "hello" } });

    const drained = await drainJobs(app);

    expect(ran).toEqual([{ value: "hello" }]);
    expect(drained.completed).toHaveLength(1);
  });

  test("a rolled-back transaction's job never runs", async () => {
    const { job, ran } = recordingJob();
    const app = await testApp({ jobs: [job], testRoutes: enqueueRoute(job) });
    await app.inject({ method: "POST", url: "/api/test/enqueue", payload: { value: "hello", rollback: true } });

    await drainJobs(app);

    expect(ran).toEqual([]);
  });

  test("an invalid payload throws on enqueue and queues nothing", async () => {
    const { job, ran } = recordingJob();
    const app = await testApp({ jobs: [job], testRoutes: enqueueRoute(job) });
    const response = await app.inject({ method: "POST", url: "/api/test/enqueue", payload: { value: 42 } });

    expect(response.statusCode).toBe(500);
    await drainJobs(app);
    expect(ran).toEqual([]);
  });
});
