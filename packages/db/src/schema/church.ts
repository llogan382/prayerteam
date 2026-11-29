// Churches, Teams, Members, Prayer Requests and Blocks (#33). Nothing
// outside packages/db imports these: Team data is reached only through the
// viewer-scoped queries in ../queries (ADR 0004).
//
// Two invariants live in the query layer and the fixtures, not here, and
// later Church Admin screens must keep them:
// - a Team membership's Member and Team are in the same Church
// - a Block's two Members are in the same Church
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { account } from "./auth.ts";
import { createdAt, id, timestamptz, updatedAt } from "./columns.ts";

export const church = pgTable("church", {
  id: id(),
  name: text("name").notNull(),
  // An IANA zone, such as America/Chicago: dates are shown in the Church's
  // time (ADR 0008).
  timeZone: text("time_zone").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const team = pgTable(
  "team",
  {
    id: id(),
    churchId: uuid("church_id")
      .notNull()
      .references(() => church.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Exactly one per Church: where Invite Links land new Members.
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("team_church_id_idx").on(table.churchId),
    uniqueIndex("team_one_default_per_church").on(table.churchId).where(sql`${table.isDefault}`),
  ],
);

// An Account's place in one Church (GLOSSARY.md). Its display name is the
// Account's.
export const member = pgTable(
  "member",
  {
    id: id(),
    // At most one Member per Account: one Church each.
    accountId: uuid("account_id")
      .notNull()
      .unique()
      .references(() => account.id),
    churchId: uuid("church_id")
      .notNull()
      .references(() => church.id, { onDelete: "cascade" }),
    isChurchAdmin: boolean("is_church_admin").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [index("member_church_id_idx").on(table.churchId)],
);

export const teamMembership = pgTable(
  "team_membership",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.teamId] }), index("team_membership_team_id_idx").on(table.teamId)],
);

// State is derived, never stored (#33): Archived if archived_at is set,
// else Answered if answered_at is set, else Active. Archiving keeps
// answered_at, so un-archiving restores the right tab.
export const prayerRequest = pgTable(
  "prayer_request",
  {
    id: id(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => team.id, { onDelete: "cascade" }),
    // Null once the requester is a Former member (ADR 0006, #23).
    requesterMemberId: uuid("requester_member_id").references(() => member.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    details: text("details"),
    answeredAt: timestamptz("answered_at"),
    // When the retention clock starts (ADR 0008).
    archivedAt: timestamptz("archived_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // The feed's keyset order: newest first, id breaking ties (#9).
  (table) => [index("prayer_request_feed_idx").on(table.teamId, table.createdAt.desc(), table.id.desc())],
);

// The blocker no longer sees the blocked Member's content (#20). Silent:
// the blocked Member still sees the blocker's.
export const block = pgTable(
  "block",
  {
    blockerMemberId: uuid("blocker_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    blockedMemberId: uuid("blocked_member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.blockerMemberId, table.blockedMemberId] }),
    check("block_not_self", sql`${table.blockerMemberId} <> ${table.blockedMemberId}`),
  ],
);
