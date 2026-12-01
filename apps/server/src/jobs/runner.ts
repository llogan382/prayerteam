// The job runner (#34, ADR 0005): pg-boss inside the API process, queued in
// the app's Postgres. The rest of the server sees only this interface.
import { type Connection, type Database, poolConfig } from "@prayerteam/db";
import { sql } from "drizzle-orm";
import type { FastifyBaseLogger } from "fastify";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { AnyJob, Clock, Enqueue } from "./define.ts";
import { runAttempt, type JobRun } from "./attempt.ts";
import { drainJobs } from "./drain.ts";
import { registerQueue } from "./queues.ts";

// pg-boss's own pool, next to the app's (#34), on the same Connection.
export type JobRunnerConfig = Connection & {
  maxConnections?: number;
  // Workers poll for jobs, and cron schedules run. Off in tests, which run
  // jobs with drain().
  poll?: boolean;
  // How long in-flight jobs may run on close, in milliseconds.
  gracePeriodMs?: number;
};

export interface JobRunner {
  // Validates the payload, then queues the job, inside `tx` when given: it
  // commits or rolls back with the caller's write.
  enqueue: Enqueue;
  // Tests only: runs queued, due jobs until none are left.
  drain(): Promise<{ completed: JobRun[]; failed: JobRun[] }>;
  // False once stop() begins: readiness (GET /api/health/ready) fails, so
  // deploy.sh never switches traffic to a closing server. True while off.
  running(): boolean;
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
  const poll = config.poll ?? true;
  const boss = new PgBoss({
    ...poolConfig(config),
    max: config.maxConnections ?? 4,
    clock: deps.clock,
    migrate: false,
    createSchema: false,
    schedule: poll,
    supervise: poll,
  });
  boss.on("error", (err) => deps.log.error({ err }, "job runner error"));
  await boss.start().catch((cause: Error) => {
    throw new Error(`The job runner can't start on the pgboss schema (run db:migrate): ${cause.message}`, { cause });
  });
  const byName = new Map(deps.jobs.map((job) => [job.name, job]));

  const enqueue: Enqueue = async (job, payload, options = {}) => {
    if (!byName.has(job.name)) throw new Error(`Job ${job.name} is not registered with the runner`);
    const data = job.payload.parse(payload) as object;
    // Due from the app's clock, not the database's: a send inside the
    // caller's transaction doesn't see a test clock's time otherwise.
    const startAfter = new Date(deps.clock.now() + (options.delaySeconds ?? 0) * 1000);
    await boss.send(job.name, data, {
      startAfter,
      ...(job.singletonKey && { singletonKey: job.singletonKey(payload) }),
      ...(options.tx && { db: fromDrizzle(options.tx, sql) }),
    });
  };
  const runDeps = { ...deps, enqueue };

  // Schedules live in the database, so one dropped from the code would keep
  // firing; only the declared ones stay. First, so it fires as little as
  // possible.
  if (poll) {
    const declared = new Set(deps.jobs.filter((job) => job.cron).map((job) => job.name));
    for (const schedule of await boss.getSchedules()) {
      if (!declared.has(schedule.name)) await boss.unschedule(schedule.name, schedule.key);
    }
  }
  for (const job of deps.jobs) {
    await registerQueue(boss, job);
    if (!poll) continue;
    await boss.work(job.name, async (batch) => {
      for (const fetched of batch) {
        const outcome = await runAttempt(job, fetched, runDeps);
        if (outcome.error) throw outcome.error;
      }
    });
    if (job.cron) await boss.schedule(job.name, job.cron, {});
  }

  let running = true;
  return {
    enqueue,
    drain: () => drainJobs(boss, runDeps),
    running: () => running,
    async stop() {
      if (!running) return;
      running = false;
      await boss.stop({ graceful: true, timeout: config.gracePeriodMs ?? 20_000 });
    },
  };
}

// For an app with the runner switched off: enqueueing fails loudly.
export const stoppedJobRunner: JobRunner = {
  enqueue: (job) => Promise.reject(new Error(`The job runner is off, so ${job.name} cannot be enqueued`)),
  drain: () => Promise.reject(new Error("The job runner is off")),
  running: () => true,
  async stop() {},
};
