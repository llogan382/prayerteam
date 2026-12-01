// The notification list's upkeep (#22).
import { cleanUpNotifications } from "@prayerteam/db/system";
import { z } from "zod";
import { defineJob } from "../jobs/define.ts";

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
