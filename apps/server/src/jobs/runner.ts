// The job runner (#34, ADR 0005): pg-boss inside the API process, queued in
// the app's Postgres. The rest of the server sees only this interface.
import type { Database } from "@prayerteam/db";
import { sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { AnyJob, Clock, Job } from "./define.ts";
import { runAttempt, type JobRun } from "./attempt.ts";
import { drainJobs } from "./drain.ts";

export interface JobRunnerConfig {
  // pg-boss's own pool, next to the app's (#34).
  connectionString: string;
  maxConnections?: number;
  // Workers poll for jobs. Off in tests, which run jobs with drain().
  poll?: boolean;
  // How long in-flight jobs may run on close, in milliseconds.
  gracePeriodMs?: number;
}

// A Drizzle transaction to enqueue inside.
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface JobRunner {
  // Validates the payload, then queues the job, inside `tx` when given: it
  // commits or rolls back with the caller's write.
  enqueue<Payload>(job: Job<Payload>, payload: Payload, options?: { tx?: Transaction }): Promise<void>;
  // Tests only: runs queued, due jobs until none are left.
  drain(): Promise<{ completed: JobRun[]; failed: JobRun[] }>;
  stop(): Promise<void>;
}

export interface Dependencies {
  jobs: readonly AnyJob[];
  clock: Clock;
  log: FastifyBaseLogger;
  db: Database;
}

// Starts pg-boss with migrate: false: a missing or outdated pg-boss schema
// stops startup (`db:migrate` installs it).
export async function startJobRunner(config: JobRunnerConfig, deps: Dependencies): Promise<JobRunner> {
  const boss = new PgBoss({
    connectionString: config.connectionString,
    max: config.maxConnections ?? 4,
    clock: deps.clock,
    migrate: false,
    createSchema: false,
    schedule: false,
    supervise: config.poll ?? true,
  });
  boss.on("error", (err) => deps.log.error({ err }, "job runner error"));
  await boss.start().catch((cause: Error) => {
    throw new Error(`The job runner can't start on the pgboss schema (run db:migrate): ${cause.message}`, { cause });
  });
  const byName = new Map(deps.jobs.map((job) => [job.name, job]));
  for (const job of deps.jobs) {
    const options = { retryLimit: job.retryLimit ?? 3, retryDelay: job.retryDelaySeconds ?? 0, retryBackoff: job.retryBackoff ?? false };
    if (await boss.getQueue(job.name)) await boss.updateQueue(job.name, options);
    else await boss.createQueue(job.name, options);
    if (config.poll ?? true) {
      await boss.work(job.name, async ([fetched]) => {
        const outcome = await runAttempt(job, fetched!, deps);
        if (outcome.error) throw outcome.error;
      });
    }
  }

  return {
    async enqueue(job, payload, options = {}) {
      if (!byName.has(job.name)) throw new Error(`Job ${job.name} is not registered with the runner`);
      const data = job.payload.parse(payload) as object;
      // Due from the app's clock, not the database's: a send inside the
      // caller's transaction doesn't see a test clock's time otherwise.
      const startAfter = new Date(deps.clock.now());
      await boss.send(job.name, data, { startAfter, ...(options.tx && { db: fromDrizzle(options.tx, sql) }) });
    },
    drain: () => drainJobs(boss, deps),
    stop: () => boss.stop({ graceful: true, timeout: config.gracePeriodMs ?? 20_000 }),
  };
}

// For an app with the runner switched off: enqueueing fails loudly.
export const stoppedJobRunner: JobRunner = {
  async enqueue(job) {
    throw new Error(`The job runner is off, so ${job.name} cannot be enqueued`);
  },
  async drain() {
    throw new Error("The job runner is off");
  },
  async stop() {},
};
