import { boolean, index, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { member } from "./church.ts";
import { createdAt, updatedAt } from "./columns.ts";
import { prayerRequest } from "./prayer-request.ts";

// Following (GLOSSARY.md, #22): a Member's interest in a Prayer Request.
// Posting it, leaving a Prayed Mark or Commenting adds a row only when there
// is none, so an unfollow (`is_following` false) sticks until the Member
// follows again by hand.
export const following = pgTable(
  "following",
  {
    memberId: uuid("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" }),
    prayerRequestId: uuid("prayer_request_id")
      .notNull()
      .references(() => prayerRequest.id, { onDelete: "cascade" }),
    isFollowing: boolean("is_following").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    primaryKey({ columns: [table.memberId, table.prayerRequestId] }),
    index("following_prayer_request_id_idx").on(table.prayerRequestId),
  ],
);
