import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { member, team } from "./church.ts";
import { createdAt, id, timestamptz, updatedAt } from "./columns.ts";

// Every table that references a Prayer Request cascades on its deletion,
// so the retention purge (ADR 0008, #35) leaves nothing behind. A Report's
// snapshot is the exception: it must not reference this row at all.
//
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
    // Posted for a Submitter (#51): someone outside the app, named or
    // anonymous (no name). Their email is optional and needs a name.
    forSubmitter: boolean("for_submitter").notNull().default(false),
    submitterName: text("submitter_name"),
    submitterEmail: text("submitter_email"),
    title: text("title").notNull(),
    details: text("details"),
    answeredAt: timestamptz("answered_at"),
    // When the retention clock starts (ADR 0008).
    archivedAt: timestamptz("archived_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // The feed's keyset order: newest first, id breaking ties (#9).
  (table) => [
    index("prayer_request_feed_idx").on(table.teamId, table.createdAt.desc(), table.id.desc()),
    // The retention purge's scan (#35).
    index("prayer_request_archived_at_idx")
      .on(table.archivedAt)
      .where(sql`${table.archivedAt} is not null`),
    check(
      "prayer_request_submitter",
      sql`(${table.forSubmitter} or (${table.submitterName} is null and ${table.submitterEmail} is null)) and (${table.submitterEmail} is null or ${table.submitterName} is not null)`,
    ),
  ],
);
