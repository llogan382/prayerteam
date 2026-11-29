import { index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { member } from "./church.ts";
import { createdAt, id } from "./columns.ts";
import { prayerRequest } from "./prayer-request.ts";

// An Update on a Prayer Request (#57): news its requester posts. A table of
// its own, apart from Comments, because only the requester may write one
// and Reports (#20) target each separately. Deleting it is a hard delete. It
// goes with its Prayer Request (ADR 0008's purge relies on the cascade).
export const prayerRequestUpdate = pgTable(
  "prayer_request_update",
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
  // The thread's keyset order, and the newest for the feed card.
  (table) => [index("prayer_request_update_thread_idx").on(table.prayerRequestId, table.createdAt, table.id)],
);
