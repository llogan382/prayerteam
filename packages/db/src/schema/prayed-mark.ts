import { sql } from "drizzle-orm";
import { check, integer, pgTable, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { member } from "./church.ts";
import { createdAt, id, timestamptz } from "./columns.ts";
import { prayerRequest } from "./prayer-request.ts";

// A Member's Prayed Marks on one Prayer Request (#57): one row per person,
// counting every mark they've left. None is ever taken back. Counting rows
// counts people, also after a Member leaves: the row stays, anonymous, so
// totals never drop (#23).
export const prayedMark = pgTable(
  "prayed_mark",
  {
    id: id(),
    prayerRequestId: uuid("prayer_request_id")
      .notNull()
      .references(() => prayerRequest.id, { onDelete: "cascade" }),
    // Null once they are a Former member (ADR 0006).
    memberId: uuid("member_id").references(() => member.id, { onDelete: "set null" }),
    markCount: integer("mark_count").notNull().default(1),
    // The first mark is created_at.
    lastMarkedAt: timestamptz("last_marked_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (table) => [
    // Nulls are distinct, so Former members' rows never collide.
    uniqueIndex("prayed_mark_one_per_member").on(table.prayerRequestId, table.memberId),
    check("prayed_mark_count_positive", sql`${table.markCount} > 0`),
  ],
);
