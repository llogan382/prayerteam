import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { member } from "./church.ts";
import { createdAt, id } from "./columns.ts";
import { prayerRequest } from "./prayer-request.ts";

// A Comment on a Prayer Request (#57): any Member of its Team, the
// requester included, may write one. Deleting it is a hard delete. It goes
// with its Prayer Request (ADR 0008's purge relies on the cascade).
export const comment = pgTable(
  "comment",
  {
    id: id(),
    prayerRequestId: uuid("prayer_request_id")
      .notNull()
      .references(() => prayerRequest.id, { onDelete: "cascade" }),
    // Null once they are a Former member (ADR 0006).
    authorMemberId: uuid("author_member_id").references(() => member.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: createdAt(),
  },
  // The thread's keyset order: oldest first, id breaking ties.
  (table) => [index("comment_thread_idx").on(table.prayerRequestId, table.createdAt, table.id)],
);
