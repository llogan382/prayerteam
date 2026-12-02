// The retention purge (ADR 0008, #35): daily at 03:00 UTC, so late on the
// deletion date in the Americas and in its morning east of UTC. Each run
// deletes what is due by each Church's own local date, so nothing goes
// before the date shown. Logs counts only, never content.
import { purgeArchivedPrayerRequests } from "@prayerteam/db/system";
import { RetentionPurgeJobPayload } from "@prayerteam/domain";
import { defineJob } from "../jobs/define.ts";

export const retentionPurgeJob = defineJob({
  name: "retention-purge",
  payload: RetentionPurgeJobPayload,
  cron: "0 3 * * *",
  // One at a time: a run queued while another waits adds nothing.
  singletonKey: () => "retention-purge",
  async run(_payload, { db, clock, log }) {
    const purged = await purgeArchivedPrayerRequests(db, new Date(clock.now()));
    for (const { churchId, deleted } of purged) log.info({ churchId, deleted }, "archived prayer requests purged");
    if (purged.length === 0) log.info("no archived prayer requests due");
  },
});
