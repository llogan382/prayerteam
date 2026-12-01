import { TestClock } from "pg-boss";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { defineJob } from "../src/jobs/define.ts";
import { testApp, testDatabaseUrl } from "./app.ts";

// A job whose handler waits until the test lets it finish.
function heldJob() {
  const started: string[] = [];
  const finished: string[] = [];
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  const job = defineJob({
    name: "test-held",
    payload: z.object({ id: z.string() }),
    async run({ id }) {
      started.push(id);
      await released;
      finished.push(id);
    },
  });
  return { job, started, finished, release };
}

describe("graceful shutdown", () => {
  test("closing waits for an in-flight job, and starts no new one", async () => {
    const { job, started, finished, release } = heldJob();
    const clock = new TestClock("2027-05-01T09:00:00Z");
    const app = await testApp({
      clock,
      testJobs: [job],
      jobRunner: { connectionString: testDatabaseUrl, maxConnections: 2, gracePeriodMs: 10_000 },
    });
    await app.jobs.enqueue(job, { id: "first" });
    for (let step = 0; step < 30 && started.length === 0; step++) await clock.tick(1_000);
    expect(started).toEqual(["first"]);

    await app.jobs.enqueue(job, { id: "second" });
    let closedAt: string[] | undefined;
    const closed = app.close().then(() => (closedAt = [...finished]));
    await clock.tick(5_000);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(closedAt).toBeUndefined();

    release();
    await closed;
    expect(closedAt).toEqual(["first"]);
    expect(started).toEqual(["first"]);
  });
});
