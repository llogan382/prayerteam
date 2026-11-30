// The fan-out (#22), for the notification job only: writes each recipient's
// list entry and says which of them get a push. Recipients are checked as
// viewers (ADR 0004), so nobody hears about something they can't see, or
// about anything done by a Member they've Blocked.
import type { NotificationEvent, NotificationKind } from "@prayerteam/domain";
import { and, eq, gt, sql } from "drizzle-orm";
import type { Database } from "../database.ts";
import { notification } from "../schema/notification.ts";
import { loadMemberViewers, type MemberViewer } from "../viewer.ts";
import { eventContext, recipientCandidates } from "./notification-recipients.ts";
import { unreadNotificationCount } from "./notifications.ts";
import { getPrayerRequest } from "./prayer-requests.ts";
import { pushAllowed } from "./push-preferences.ts";
import { one } from "./expect.ts";

export interface PushToSend {
  accountId: string;
  notificationId: string;
  kind: NotificationKind;
  actorName: string | null;
  teamName: string | null;
  people: number | null;
  prayerRequestId: string | null;
  // The recipient's unread count, for the app-icon badge.
  badge: number;
}

const prayedThrottleMs = 6 * 60 * 60 * 1000;

async function canSee(db: Database, viewer: MemberViewer, event: NotificationEvent): Promise<boolean> {
  if (viewer.member.blockedMemberIds.includes(event.actorMemberId)) return false;
  if (event.kind === "member_joined") return viewer.member.isChurchAdmin;
  return (await getPrayerRequest(db, viewer, event.prayerRequestId)) !== null;
}

// A Prayed Mark joins the recipient's unread entry for the request, counting
// each person once, or starts a new one.
async function writeEntry(db: Database, recipientMemberId: string, event: NotificationEvent, now: Date) {
  const base = { recipientMemberId, kind: event.kind, actorMemberId: event.actorMemberId, createdAt: now };
  const target = {
    prayerRequestId: "prayerRequestId" in event ? event.prayerRequestId : null,
    commentId: event.kind === "comment" ? event.commentId : null,
    updateId: event.kind === "update" ? event.updateId : null,
  };
  const insert = db
    .insert(notification)
    .values({ ...base, ...target, ...(event.kind === "prayed" && { prayedMemberIds: [event.actorMemberId] }) });
  const row = one(
    await (
      event.kind === "prayed"
        ? insert.onConflictDoUpdate({
            target: [notification.recipientMemberId, notification.prayerRequestId],
            targetWhere: sql`${notification.kind} = 'prayed' and ${notification.readAt} is null`,
            set: {
              actorMemberId: event.actorMemberId,
              createdAt: now,
              prayedMemberIds: sql`case when ${event.actorMemberId}::uuid = any(${notification.prayedMemberIds}) then ${notification.prayedMemberIds} else array_append(${notification.prayedMemberIds}, ${event.actorMemberId}::uuid) end`,
            },
          })
        : insert
    ).returning({ id: notification.id, people: sql<number>`cardinality(${notification.prayedMemberIds})` }),
  );
  return row;
}

// At most one Prayed Mark push per request every 6 hours.
async function prayedPushedRecently(
  db: Database,
  recipientMemberId: string,
  prayerRequestId: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .select({ id: notification.id })
    .from(notification)
    .where(
      and(
        eq(notification.recipientMemberId, recipientMemberId),
        eq(notification.prayerRequestId, prayerRequestId),
        eq(notification.kind, "prayed"),
        gt(notification.pushedAt, new Date(now.getTime() - prayedThrottleMs)),
      ),
    );
  return rows.length > 0;
}

// Run inside the job's transaction, with the job's clock.
export async function recordNotifications(db: Database, event: NotificationEvent, now: Date): Promise<PushToSend[]> {
  const context = await eventContext(db, event);
  if (!context) return [];
  const pushes: PushToSend[] = [];
  for (const viewer of await loadMemberViewers(db, await recipientCandidates(db, event))) {
    if (!(await canSee(db, viewer, event))) continue;
    const entry = await writeEntry(db, viewer.member.id, event, now);
    const prayerRequestId = "prayerRequestId" in event ? event.prayerRequestId : null;
    if (!(await pushAllowed(db, viewer.member.id, event))) continue;
    if (event.kind === "prayed") {
      if (await prayedPushedRecently(db, viewer.member.id, event.prayerRequestId, now)) continue;
      await db.update(notification).set({ pushedAt: now }).where(eq(notification.id, entry.id));
    }
    pushes.push({
      accountId: viewer.account.id,
      notificationId: entry.id,
      kind: event.kind,
      ...context,
      people: event.kind === "prayed" ? entry.people : null,
      prayerRequestId,
      badge: await unreadNotificationCount(db, viewer),
    });
  }
  return pushes;
}
