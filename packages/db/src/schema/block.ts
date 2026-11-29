// The second same-Church invariant (church.ts) applies: a Block's two
// Members are in the same Church.
import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, uuid } from "drizzle-orm/pg-core";
import { member } from "./church.ts";
import { createdAt } from "./columns.ts";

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
