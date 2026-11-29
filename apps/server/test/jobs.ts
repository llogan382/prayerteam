import type { App } from "../src/app.ts";

// Runs every queued job that is due, by the app's clock, until none are
// left, and reports which completed and which failed for good (#34).
export function drainJobs(app: App) {
  return app.jobs.drain();
}
