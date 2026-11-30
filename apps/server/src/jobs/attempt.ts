// One attempt at a job: the payload checked again, the handler run with its
// context, and a failure logged without the payload (#34).
import type { Database } from "@prayerteam/db";
import type { FastifyBaseLogger } from "fastify";
import type { Job as FetchedJob } from "pg-boss";
import type { AnyJob, Clock, Enqueue } from "./define.ts";

export interface JobRun {
  name: string;
  id: string;
  attempt: number;
}

interface Dependencies {
  clock: Clock;
  log: FastifyBaseLogger;
  db: Database;
  enqueue: Enqueue;
}

export async function runAttempt(job: AnyJob, fetched: FetchedJob<unknown>, deps: Dependencies) {
  const run: JobRun = { name: job.name, id: fetched.id, attempt: fetched.retryCount + 1 };
  const log = deps.log.child({ job: run });
  // The last attempt: no retries left after this one fails.
  const final = fetched.retryCount >= (job.retryLimit ?? 3);
  try {
    const payload: unknown = job.payload.parse(fetched.data);
    await job.run(payload, {
      jobId: run.id,
      attempt: run.attempt,
      log,
      clock: deps.clock,
      db: deps.db,
      enqueue: deps.enqueue,
    });
    return { run, final, error: undefined };
  } catch (cause) {
    const error = cause instanceof Error ? cause : new Error(String(cause));
    // Only the error's name and message: a stack or a Zod issue could echo
    // the payload.
    const err = { name: error.name, message: error.message };
    if (final) log.error({ err }, "job failed");
    else log.warn({ err }, "job attempt failed, will retry");
    return { run, final, error };
  }
}
