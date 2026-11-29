import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { member, team } from "./church.ts";
import { createdAt, id, timestamptz, updatedAt } from "./columns.ts";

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
