// A background job (#34): its name, the Zod schema its payload must match,
// and its handler. Features define jobs with defineJob and enqueue them
// through the runner (runner.ts); nothing else touches pg-boss.
import type { Database } from "@prayerteam/db";
import type { FastifyBaseLogger } from "fastify";
import type { Clock } from "pg-boss";
import type { z } from "zod";

export type { Clock } from "pg-boss";

export interface JobContext {
  jobId: string;
  // 1 for the first try, 2 for the first retry, and so on.
  attempt: number;
  // Tagged with the job's name, id and attempt. Never log the payload: it
  // may reference Prayer Request content.
  log: FastifyBaseLogger;
  // The app's clock: real in production, controllable in tests.
  clock: Clock;
  // Church-wide access outside viewer scope, for `@prayerteam/db/system`
  // (ADR 0004). Request handlers never get it.
  db: Database;
  // Queues a follow-up job, inside `tx` when given, as JobRunner.enqueue.
  enqueue: Enqueue;
}

export type Enqueue = <Payload>(job: Job<Payload>, payload: Payload, options?: EnqueueOptions) => Promise<void>;

export interface EnqueueOptions {
  // Commits or rolls back with the caller's write.
  tx?: Database;
  // Due this long after now, by the app's clock.
  delaySeconds?: number;
}

export interface Job<Payload = unknown> {
  name: string;
  payload: z.ZodType<Payload>;
  run(payload: Payload, context: JobContext): Promise<void>;
  // Retries after the first failure before the job is marked failed.
  // Default 3.
  retryLimit?: number;
  // Seconds before the first retry, default 5, doubled each time while
  // retryBackoff is on, which it is by default (#34).
  retryDelaySeconds?: number;
  retryBackoff?: boolean;
  // Seconds an attempt may run before it counts as failed. Default 15 min.
  expireInSeconds?: number;
  // A singleton per key: while a job with this payload's key is queued,
  // enqueueing another with the same key adds nothing.
  singletonKey?: (payload: Payload) => string;
  // A cron expression (UTC): pg-boss enqueues the job with an empty payload
  // on this schedule, while the runner polls. Tests enqueue it themselves.
  cron?: string;
}

// A job of any payload, for lists of definitions; each checks its own.
// Job is invariant in Payload (its schema produces one, singletonKey takes
// one), so neither unknown nor never admits every job.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- see above
export type AnyJob = Job<any>;

export function defineJob<Payload>(job: Job<Payload>): Job<Payload> {
  return job;
}
