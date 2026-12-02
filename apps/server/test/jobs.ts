import type { TestClock } from "pg-boss";
import type { App } from "../src/app.ts";

// Runs every queued job that is due, by the app's clock, until none are
// left, and reports which completed and which failed for good (#34).
export function drainJobs(app: App) {
  return app.jobs.drain();
}

// Moves the clock in 10-second steps until `done`, for up to 5 minutes:
// tick() fires pg-boss's cron passes and worker polls but doesn't wait for
// handlers.
export async function tickUntil(clock: TestClock, done: () => boolean | Promise<boolean>) {
  for (let step = 0; step < 30 && !(await done()); step++) {
    await clock.tick(10_000);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
