import { notificationKinds } from "@prayerteam/domain";
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { account, session } from "./auth.ts";
import { member, team } from "./church.ts";
import { comment } from "./comment.ts";
import { createdAt, id, timestamptz, updatedAt } from "./columns.ts";
import { prayerRequest } from "./prayer-request.ts";
import { prayerRequestUpdate } from "./prayer-request-update.ts";

// An entry in a Member's notification list (#22). It names what happened
// and points at its target; the snippet is read from the target when the
// list is read, so edits and removals show. A hard-deleted target takes its
// entries with it. The daily cleanup deletes entries after 30 days.
export const notification = pgTable(
  "notification",
  {
    id: id(),
    recipientMemberId: uuid("recipient_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: notificationKinds }).notNull(),
    // Who acted. For combined Prayed Marks, the latest to pray.
    actorMemberId: uuid("actor_member_id").references(() => member.id, { onDelete: "set null" }),
    prayerRequestId: uuid("prayer_request_id").references(() => prayerRequest.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => comment.id, { onDelete: "cascade" }),
    updateId: uuid("update_id").references(() => prayerRequestUpdate.id, { onDelete: "cascade" }),
    // Prayed Marks: the people counted in this entry, each once.
    prayedMemberIds: uuid("prayed_member_ids")
      .array()
      .notNull()
      .default(sql`'{}'`),
    // When a push went out for this entry, for the Prayed Mark throttle.
    pushedAt: timestamptz("pushed_at"),
    // The latest activity: a combined Prayed Mark entry moves forward.
    createdAt: timestamptz("created_at").notNull(),
    readAt: timestamptz("read_at"),
  },
  (table) => [
    // The list's keyset order: newest first, id breaking ties.
    index("notification_list_idx").on(table.recipientMemberId, table.createdAt.desc(), table.id.desc()),
    index("notification_created_at_idx").on(table.createdAt),
    // Prayed Marks combine into the one unread entry per request; once it
    // is read, the next mark starts a new one.
    uniqueIndex("notification_one_unread_prayed")
      .on(table.recipientMemberId, table.prayerRequestId)
      .where(sql`${table.kind} = 'prayed' and ${table.readAt} is null`),
    check("notification_target", sql`(${table.kind} = 'member_joined') = (${table.prayerRequestId} is null)`),
  ],
);

// A Member's push switches (#22). No row means every switch is on. They
// affect push only: list entries are always written.
export const notificationSettings = pgTable("notification_settings", {
  memberId: uuid("member_id")
    .primaryKey()
    .references(() => member.id, { onDelete: "cascade" }),
  newPrayerRequestsPush: boolean("new_prayer_requests_push").notNull().default(true),
  followedActivityPush: boolean("followed_activity_push").notNull().default(true),
  prayersForMyRequestsPush: boolean("prayers_for_my_requests_push").notNull().default(true),
  updatedAt: updatedAt(),
});

// A Team whose new Prayer Requests the Member hears about in the list only.
export const mutedTeam = pgTable(
  "muted_team",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.teamId] })],
);

// An Expo push token (#22): one device, registered by the signed-in app.
// It belongs to the session that registered it, so signing out there, or
// any revocation of the Account's sessions, deletes it. A token registered
// again by another Account moves to it. Pruned after 30 days unseen.
export const pushToken = pgTable(
  "push_token",
  {
    token: text("token").primaryKey(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => account.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => session.id, { onDelete: "cascade" }),
    lastSeenAt: timestamptz("last_seen_at").notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("push_token_account_id_idx").on(table.accountId),
    index("push_token_session_id_idx").on(table.sessionId),
  ],
);
