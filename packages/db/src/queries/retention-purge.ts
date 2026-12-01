// The retention purge (ADR 0008, #35): Church-wide and outside viewer scope
// (ADR 0004), so it is reached only through the system entry (system.ts)
// by the retention-purge job.
import { inArray, ne } from "drizzle-orm";
import type { Database } from "../database.ts";
import { church } from "../schema/church.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { churchRetentionMonths, deletionDue, inChurch } from "./retention-due.ts";

export interface PurgedChurch {
  churchId: string;
  deleted: number;
}

// Hard-deletes every Archived Prayer Request whose deletion date, in its
// Church's time zone, is on or before that Church's local date at `now`,
// with everything that cascades from it. Each batch is its own statement,
// so its own transaction, and reads the Church's period afresh. Running it
// again deletes nothing more. Returns a count per Church that lost any.
export async function purgeArchivedPrayerRequests(
  db: Database,
  now: Date,
  { batchSize = 500 }: { batchSize?: number } = {},
): Promise<PurgedChurch[]> {
  const churches = await db.select({ id: church.id }).from(church).where(ne(church.retentionPeriod, "never"));
  const purged: PurgedChurch[] = [];
  for (const { id: churchId } of churches) {
    let deleted = 0;
    for (;;) {
      const batch = inChurch(db, churchId, deletionDue(churchRetentionMonths, now)).limit(batchSize);
      const rows = await db
        .delete(prayerRequest)
        .where(inArray(prayerRequest.id, batch))
        .returning({ id: prayerRequest.id });
      deleted += rows.length;
      if (rows.length < batchSize) break;
    }
    if (deleted > 0) purged.push({ churchId, deleted });
  }
  return purged;
}
