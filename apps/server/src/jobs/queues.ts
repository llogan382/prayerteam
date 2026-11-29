// Each job's pg-boss queue, with the job's options and the defaults (#34):
// three retries, exponential backoff from 5 seconds, and 15 minutes an
// attempt.
import type { PgBoss } from "pg-boss";
import type { AnyJob } from "./define.ts";

export async function registerQueue(boss: PgBoss, job: AnyJob): Promise<void> {
  const options = {
    retryLimit: job.retryLimit ?? 3,
    retryDelay: job.retryDelaySeconds ?? 5,
    retryBackoff: job.retryBackoff ?? true,
    expireInSeconds: job.expireInSeconds ?? 15 * 60,
  };
  // A queue's policy is fixed when it is created: "short" keeps one queued
  // job per singleton key.
  if (await boss.getQueue(job.name)) await boss.updateQueue(job.name, options);
  else await boss.createQueue(job.name, { ...options, policy: job.singletonKey ? "short" : "standard" });
}
