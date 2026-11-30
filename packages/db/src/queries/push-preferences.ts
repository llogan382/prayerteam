// Whether an event may push to a recipient (#22): their switches and Team
// mutes. Muting stops push only; the list entry is written regardless.
import type { NotificationEvent } from "@prayerteam/domain";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { prayerRequest } from "../schema/prayer-request.ts";
import { mutedTeam, notificationSettings } from "../schema/notification.ts";

export async function pushAllowed(db: Database, memberId: string, event: NotificationEvent): Promise<boolean> {
  // A Member joining is for the list only.
  if (event.kind === "member_joined") return false;
  const [settings] = await db.select().from(notificationSettings).where(eq(notificationSettings.memberId, memberId));
  switch (event.kind) {
    case "new_prayer_request": {
      if (settings && !settings.newPrayerRequestsPush) return false;
      const muted = await db
        .select({ teamId: mutedTeam.teamId })
        .from(mutedTeam)
        .where(
          and(
            eq(mutedTeam.memberId, memberId),
            sql`${mutedTeam.teamId} = (select ${prayerRequest.teamId} from ${prayerRequest} where ${prayerRequest.id} = ${event.prayerRequestId}::uuid)`,
          ),
        );
      return muted.length === 0;
    }
    case "update":
    case "comment":
    case "answered":
      return settings?.followedActivityPush ?? true;
    case "prayed":
      return settings?.prayersForMyRequestsPush ?? true;
  }
}
