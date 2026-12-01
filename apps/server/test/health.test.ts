import { createDatabase } from "@prayerteam/db";
import { afterAll, describe, expect, it } from "vitest";
import { expectProblem } from "./problem.ts";
import { testApp } from "./app.ts";

describe("GET /api/health", () => {
  it("answers 200", async () => {
    const app = await testApp();
    const response = await app.inject({ method: "GET", url: "/api/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});

// Nothing listens on port 1, so every query fails to connect.
const unreachable = createDatabase({ connectionString: "postgres://nobody:nothing@127.0.0.1:1/none" });
afterAll(() => unreachable.close());

describe("GET /api/health/ready", () => {
  it("answers 200 when the database answers and the job runner has started", async () => {
    const app = await testApp({ jobs: true });
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ready" });
  });

  it("answers 200 with the job runner switched off", async () => {
    const app = await testApp();
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expect(response.statusCode).toBe(200);
  });

  it("answers 503 not_ready when the database is unreachable, while liveness still answers", async () => {
    const app = await testApp({ database: unreachable.db });

    const ready = await app.inject({ method: "GET", url: "/api/health/ready" });
    expectProblem(ready, "not_ready");

    const live = await app.inject({ method: "GET", url: "/api/health" });
    expect(live.statusCode).toBe(200);
  });

  it("answers 503 not_ready once the app is closing", async () => {
    const app = await testApp({ jobs: true });
    await app.jobs.stop();
    const response = await app.inject({ method: "GET", url: "/api/health/ready" });
    expectProblem(response, "not_ready");
  });
});
