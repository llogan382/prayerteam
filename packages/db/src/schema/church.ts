// Churches, Teams and Members (#33); Prayer Requests and Blocks are in
// their own files. Nothing outside packages/db imports these: Team data is reached only through the
// viewer-scoped queries in ../queries (ADR 0004).
//
// Two invariants live in the query layer and the fixtures, not here, and
// later Church Admin screens must keep them:
// - a Team membership's Member and Team are in the same Church
// - a Block's two Members are in the same Church
import { sql } from "drizzle-orm";
import { retentionPeriods } from "@prayerteam/domain";
import { boolean, check, index, pgEnum, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { account } from "./auth.ts";
import { createdAt, id, timestamptz, updatedAt } from "./columns.ts";

// How long Archived Prayer Requests are kept (ADR 0008, #35).
export const retentionPeriod = pgEnum("retention_period", retentionPeriods);

export const church = pgTable("church", {
  id: id(),
  name: text("name").notNull(),
  // An IANA zone, such as America/Chicago: dates are shown in the Church's
  // time (ADR 0008).
  timeZone: text("time_zone").notNull(),
  retentionPeriod: retentionPeriod("retention_period").notNull().default("one_year"),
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
    uniqueIndex("team_one_default_per_church")
      .on(table.churchId)
      .where(sql`${table.isDefault}`),
  ],
);

// An Account's place in one Church (GLOSSARY.md). Its display name is the
// Account's. When the Member leaves, the row stays as the former-member
// identity (ADR 0010): no Account, no Teams, not a Church Admin, so their
// content reads as Former member and Blocks on them still hold.
export const member = pgTable(
  "member",
  {
    id: id(),
    // At most one Member per Account: one Church each. Null once departed.
    accountId: uuid("account_id")
      .unique()
      .references(() => account.id),
    churchId: uuid("church_id")
      .notNull()
      .references(() => church.id, { onDelete: "cascade" }),
    isChurchAdmin: boolean("is_church_admin").notNull().default(false),
    departedAt: timestamptz("departed_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index("member_church_id_idx").on(table.churchId),
    check("member_departed_has_no_account", sql`(${table.accountId} is null) = (${table.departedAt} is not null)`),
    check("member_departed_is_not_admin", sql`${table.departedAt} is null or not ${table.isChurchAdmin}`),
  ],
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
  (table) => [
    primaryKey({ columns: [table.memberId, table.teamId] }),
    index("team_membership_team_id_idx").on(table.teamId),
  ],
);
