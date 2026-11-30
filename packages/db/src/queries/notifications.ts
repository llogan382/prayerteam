// A Member's notification list through the viewer (ADR 0004, #22).
import type { Notification } from "@prayerteam/domain";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { notification } from "../schema/notification.ts";
import type { MemberViewer } from "../viewer.ts";
import { one } from "./expect.ts";
import { refused, type Written } from "./outcome.ts";
import type { FeedPosition } from "./prayer-request-rows.ts";
import { toNotification, visibleEntries } from "./notification-rows.ts";

// Newest first, `limit` entries after `after`.
export async function listNotifications(
  db: Database,
  viewer: MemberViewer,
  input: { after: FeedPosition | undefined; limit: number },
): Promise<{ item: Notification; position: FeedPosition }[]> {
  const after = input.after
    ? sql`(${notification.createdAt}, ${notification.id}) < (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`
    : undefined;
  const rows = await visibleEntries(db, viewer, after)
    .orderBy(desc(notification.createdAt), desc(notification.id))
    .limit(input.limit);
  return rows.map((row) => ({ item: toNotification(row), position: { createdAt: row.position, id: row.id } }));
}

// The bell's number, and the app-icon badge's: unread entries the viewer
// can see.
export async function unreadNotificationCount(db: Database, viewer: MemberViewer): Promise<number> {
  const unread = visibleEntries(db, viewer, isNull(notification.readAt)).as("unread");
  return one(await db.select({ count: sql<number>`count(*)::int` }).from(unread)).count;
}

// Idempotent: an entry already read stays as it was. Anyone else's, or one
// the viewer can no longer see, is not_found.
export async function markNotificationRead(db: Database, viewer: MemberViewer, id: string): Promise<Written<null>> {
  const visible = visibleEntries(db, viewer, eq(notification.id, id));
  const updated = await db
    .update(notification)
    .set({ readAt: sql`now()` })
    .where(and(eq(notification.id, id), isNull(notification.readAt), sql`exists (${visible})`))
    .returning({ id: notification.id });
  if (updated.length > 0) return { ok: true, value: null };
  // Zero rows: already read, or not the viewer's to see.
  return (await visible).length > 0 ? { ok: true, value: null } : refused("not_found");
}

export async function markAllNotificationsRead(db: Database, viewer: MemberViewer): Promise<void> {
  await db
    .update(notification)
    .set({ readAt: sql`now()` })
    .where(and(eq(notification.recipientMemberId, viewer.member.id), isNull(notification.readAt)));
}
