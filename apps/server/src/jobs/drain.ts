// Tests' way to run jobs (#34): with polling off, fetch each due job, run it
// and settle it, until a full pass finds nothing.
import type { PgBoss } from "pg-boss";
import { type JobRun, runAttempt } from "./attempt.ts";
import type { Enqueue } from "./define.ts";
import type { Dependencies } from "./runner.ts";

export async function drainJobs(boss: PgBoss, deps: Dependencies & { enqueue: Enqueue }) {
  const completed: JobRun[] = [];
  const failed: JobRun[] = [];
  for (let ran = true; ran; ) {
    ran = false;
    for (const job of deps.jobs) {
      const [fetched] = await boss.fetch<unknown>(job.name);
      if (!fetched) continue;
      ran = true;
      const outcome = await runAttempt(job, fetched, deps);
      if (!outcome.error) {
        await boss.complete(job.name, fetched.id);
        completed.push(outcome.run);
      } else {
        await boss.fail(job.name, fetched.id, { message: outcome.error.message });
        if (outcome.final) failed.push(outcome.run);
      }
    }
  }
  return { completed, failed };
}
