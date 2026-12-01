// When an Archived Prayer Request is due for deletion (ADR 0008, #35), in
// SQL: the same date as deletionDate in packages/domain, which the API shows
// as `deletesOn`. The tests check that the two agree.
import { type RetentionPeriod, retentionMonths } from "@prayerteam/domain";
import { and, count, eq, isNotNull, sql, type SQL } from "drizzle-orm";
import type { Database } from "../database.ts";
import { church, team } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { allOf, one } from "./expect.ts";

// The Church's own period in months, null for Never.
export const churchRetentionMonths = sql<number | null>`(case ${church.retentionPeriod}
  ${sql.join(
    Object.entries(retentionMonths).map(([period, months]) => sql`when ${period} then ${months}::int`),
    sql` `,
  )} end)`;

// Archived, and its deletion date, in the Church's time zone, is on or
// before the Church's local date at `now`, plus `daysAhead`. Needs `team`
// and `church` joined. Never (null months) is never due.
export function deletionDue(months: SQL | number, now: Date, daysAhead = 0): SQL {
  const deletesOn = sql`((${prayerRequest.archivedAt} at time zone ${church.timeZone})::date + make_interval(months => ${months}))::date`;
  const lastDay = sql`((${now.toISOString()}::timestamptz at time zone ${church.timeZone})::date + ${daysAhead}::int)`;
  return allOf(isNotNull(prayerRequest.archivedAt), sql`${deletesOn} <= ${lastDay}`);
}

// The Prayer Requests in one Church matching `where`.
export function inChurch(db: Database, churchId: string, where: SQL) {
  return db
    .select({ id: prayerRequest.id })
    .from(prayerRequest)
    .innerJoin(team, eq(team.id, prayerRequest.teamId))
    .innerJoin(church, eq(church.id, team.churchId))
    .where(and(eq(church.id, churchId), where));
}

// "Within a day" (#35): what the purge runs between now and the end of the
// Church's next local day would delete, were `period` in force.
export async function dueWithinADay(
  db: Database,
  churchId: string,
  period: RetentionPeriod,
  now: Date,
): Promise<number> {
  const months = retentionMonths[period];
  if (months === null) return 0;
  const due = inChurch(db, churchId, deletionDue(months, now, 1)).as("due");
  return one(await db.select({ n: count() }).from(due)).n;
}

// The Church's time zone and period, for showing `deletesOn`.
export async function churchRetention(db: Database, churchId: string) {
  const [row] = await db
    .select({ timeZone: church.timeZone, retentionPeriod: church.retentionPeriod })
    .from(church)
    .where(eq(church.id, churchId));
  return row ?? null;
}
