import { z } from "zod";
import { Page } from "./pagination.ts";
import { PrayerRequestAuthor } from "./prayer-request.ts";

// Notifications (#22). Every one lands in the Member's in-app list; push is
// an extra layer the Member controls. Kinds arrive with the features that
// produce them (Reports, moderation, Team assignment, auto-archive): adding
// one is additive.
export const notificationKinds = [
  "new_prayer_request",
  "update",
  "comment",
  "answered",
  "prayed",
  "member_joined",
] as const;
export const NotificationKind = z.enum(notificationKinds);
export type NotificationKind = z.infer<typeof NotificationKind>;

// One entry in GET /api/notifications. `snippet` is a few words of the
// target's own text, read when the list is: the request's title, or the
// Update's or Comment's body. Push never carries it.
export const Notification = z.object({
  id: z.uuid(),
  kind: NotificationKind,
  // Who acted: a Former member once they've left. Null for combined Prayed
  // Marks, which count people instead.
  actor: PrayerRequestAuthor.nullable(),
  team: z.object({ id: z.uuid(), name: z.string() }).nullable(),
  // What a tap opens. Null for member_joined, which opens the Members list.
  prayerRequestId: z.uuid().nullable(),
  snippet: z.string().nullable(),
  // Prayed Marks: how many people this entry counts.
  people: z.int().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  readAt: z.iso.datetime({ offset: true }).nullable(),
});
export type Notification = z.infer<typeof Notification>;

export const NotificationPage = Page(Notification);
export type NotificationPage = z.infer<typeof NotificationPage>;

// GET /api/notifications/unread-count: the bell's number, and the badge's.
export const UnreadCount = z.object({ count: z.int() });
export type UnreadCount = z.infer<typeof UnreadCount>;

// GET and PUT /api/me/notification-settings. Everything is on until the
// Member turns it off. Each switch and mute stops push only.
export const NotificationSettings = z.object({
  push: z.object({
    newPrayerRequests: z.boolean(),
    followedActivity: z.boolean(),
    prayersForMyRequests: z.boolean(),
  }),
  // Teams whose new Prayer Requests don't push. Only the Member's own Teams
  // count; any other id is ignored.
  mutedTeamIds: z.array(z.uuid()),
});
export type NotificationSettings = z.infer<typeof NotificationSettings>;

// What happened, as the request that caused it records it, in the same
// transaction, for the fan-out job (#22). Ids only: the job reads
// everything else, so the queue never holds Prayer Request text.
const actorMemberId = z.uuid();
const prayerRequestId = z.uuid();
export const NotificationEvent = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("new_prayer_request"), actorMemberId, prayerRequestId }),
  z.object({ kind: z.literal("update"), actorMemberId, prayerRequestId, updateId: z.uuid() }),
  z.object({ kind: z.literal("comment"), actorMemberId, prayerRequestId, commentId: z.uuid() }),
  z.object({ kind: z.literal("answered"), actorMemberId, prayerRequestId }),
  z.object({ kind: z.literal("prayed"), actorMemberId, prayerRequestId }),
  z.object({ kind: z.literal("member_joined"), actorMemberId }),
]);
export type NotificationEvent = z.infer<typeof NotificationEvent>;

// An Expo push token, as expo-notifications gives it.
export const PushToken = z.string().regex(/^Expo(nent)?PushToken\[[^\]]{1,200}\]$/, "Not an Expo push token.");

// What a notification says, without the target's text (#22): who did what
// and where. Push sends exactly this; the list shows it with the snippet.
// A null actor is a Former member.
export function notificationText(entry: {
  kind: NotificationKind;
  actorName: string | null;
  teamName: string | null;
  people: number | null;
}): string {
  const actor = entry.actorName ?? "Former member";
  const team = entry.teamName ?? "your Team";
  switch (entry.kind) {
    case "new_prayer_request":
      return `${actor} shared a prayer request with ${team}`;
    case "update":
      return `${actor} posted an update on a prayer request in ${team}`;
    case "comment":
      return `${actor} commented on a prayer request in ${team}`;
    case "answered":
      return `${actor} marked a prayer request answered in ${team}`;
    case "prayed": {
      const people = entry.people ?? 1;
      return people === 1 ? "1 person prayed for your request" : `${people} people prayed for your request`;
    }
    case "member_joined":
      return `${actor} joined your Church`;
  }
}
