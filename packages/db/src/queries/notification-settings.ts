// A Member's notification settings through the viewer (#22): three push
// switches, and the Teams whose new Prayer Requests don't push. Only the
// Member's own Teams can be muted: they hear about no others.
import type { NotificationSettings } from "@prayerteam/domain";
import { and, eq, inArray } from "drizzle-orm";
import type { Database } from "../database.ts";
import { mutedTeam, notificationSettings } from "../schema/notification.ts";
import type { MemberViewer } from "../viewer.ts";

export async function getNotificationSettings(db: Database, viewer: MemberViewer): Promise<NotificationSettings> {
  const { id, teamIds } = viewer.member;
  const [row] = await db.select().from(notificationSettings).where(eq(notificationSettings.memberId, id));
  const muted =
    teamIds.length === 0
      ? []
      : await db
          .select({ teamId: mutedTeam.teamId })
          .from(mutedTeam)
          .where(and(eq(mutedTeam.memberId, id), inArray(mutedTeam.teamId, [...teamIds])));
  return {
    push: {
      newPrayerRequests: row?.newPrayerRequestsPush ?? true,
      followedActivity: row?.followedActivityPush ?? true,
      prayersForMyRequests: row?.prayersForMyRequestsPush ?? true,
    },
    mutedTeamIds: muted.map((m) => m.teamId).sort(),
  };
}

// Replaces every setting at once.
export async function setNotificationSettings(
  db: Database,
  viewer: MemberViewer,
  input: NotificationSettings,
): Promise<NotificationSettings> {
  const memberId = viewer.member.id;
  const switches = {
    newPrayerRequestsPush: input.push.newPrayerRequests,
    followedActivityPush: input.push.followedActivity,
    prayersForMyRequestsPush: input.push.prayersForMyRequests,
  };
  const mutable = new Set(viewer.member.teamIds);
  const muted = [...new Set(input.mutedTeamIds)].filter((teamId) => mutable.has(teamId));
  await db.transaction(async (tx) => {
    await tx
      .insert(notificationSettings)
      .values({ memberId, ...switches })
      .onConflictDoUpdate({ target: notificationSettings.memberId, set: switches });
    await tx.delete(mutedTeam).where(eq(mutedTeam.memberId, memberId));
    if (muted.length > 0) await tx.insert(mutedTeam).values(muted.map((teamId) => ({ memberId, teamId })));
  });
  return getNotificationSettings(db, viewer);
}
