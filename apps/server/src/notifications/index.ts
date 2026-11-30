// Notifications (#22): the jobs, the routes, and the notifier the routes
// that cause events call, wired from the app's config.
import { cleanUpNotifications } from "@prayerteam/db/system";
import type { NotificationEvent } from "@prayerteam/domain";
import type { Database } from "@prayerteam/db";
import { z } from "zod";
import type { AppConfig } from "../config.ts";
import { defineJob } from "../jobs/define.ts";
import type { JobRunner } from "../jobs/runner.ts";
import { fanOutJob } from "./fan-out-job.ts";
import { pushJobs } from "./push-jobs.ts";
import { unconfiguredPushSender } from "./push-sender.ts";

// Records an event in the caller's transaction: its fan-out runs once that
// commits, and never if it rolls back.
export type Notify = (tx: Database, event: NotificationEvent) => Promise<void>;

// Daily: entries older than 30 days, and push tokens unseen for as long.
export const cleanUpJob = defineJob({
  name: "clean-up-notifications",
  payload: z.object({}),
  cron: "15 3 * * *",
  async run(_payload, { db, clock, log }) {
    const removed = await cleanUpNotifications(db, new Date(clock.now()));
    log.info(removed, "notifications cleaned up");
  },
});

export function notifications(config: AppConfig) {
  const { sendPushes, checkReceipts } = pushJobs(config.push ?? unconfiguredPushSender());
  const fanOut = fanOutJob(sendPushes);
  // With the runner off (the OpenAPI generator, and tests that don't run
  // jobs) nothing would ever run a fan-out, so events are dropped.
  const notifier =
    (jobs: JobRunner): Notify =>
    (tx, event) =>
      config.jobRunner ? jobs.enqueue(fanOut, event, { tx }) : Promise.resolve();
  return { jobs: [fanOut, sendPushes, checkReceipts, cleanUpJob], notifier };
}
